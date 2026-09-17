/**
 * Secret detection primitives shared by the GitHub scanner, auto-fix, and MCP
 * fix paths. Kept free of framework imports so `node --test` can exercise it
 * directly.
 *
 * Design goals (learned from dogfooding — scanning StackShield with
 * StackShield surfaced 2 critical false positives and 2 missed secrets):
 *
 * 1. Never claim a JWT is a Supabase service_role key without decoding its
 *    payload. Supabase JWTs carry a `role` claim: `service_role` (critical,
 *    verified) vs `anon` / `authenticated` (public by design — do not report).
 * 2. Committed .env files are scanned by variable NAME as well as value
 *    shape, so credentials like OAUTH_TOKEN_ENCRYPTION_KEY or
 *    POLAR_WEBHOOK_SECRET_SANDBOX are caught even when no provider-specific
 *    pattern matches.
 * 3. One finding per line (strongest match wins) so duplicated patterns never
 *    inflate a report.
 */

export type SecretSeverity = "critical" | "high";

export type SecretMatch = {
  /** Human-readable pattern name shown in scan reports. */
  pattern: string;
  severity: SecretSeverity;
  /** Inclusive start offset of the span to redact within the line. */
  start: number;
  /** Exclusive end offset of the span to redact within the line. */
  end: number;
  /** How the match was found — drives the report message. */
  kind: "pattern" | "jwt_service_role" | "jwt_unverified" | "env_credential";
};

export const SECRET_PATTERNS: {
  name: string;
  severity: SecretSeverity;
  re: RegExp;
}[] = [
  { name: "AWS Access Key", severity: "critical", re: /AKIA[0-9A-Z]{16}/ },
  { name: "Stripe Secret Key", severity: "critical", re: /sk_live_[0-9a-zA-Z]{24,}/ },
  { name: "Stripe Restricted Key", severity: "critical", re: /rk_live_[0-9a-zA-Z]{24,}/ },
  { name: "OpenAI API Key", severity: "high", re: /sk-[A-Za-z0-9_-]{20,}/ },
  // Any-JWT fallback. Supabase tokens are classified first via their role
  // claim; this pattern only fires when the payload cannot be verified.
  { name: "GitHub PAT", severity: "critical", re: /gh[pousr]_[A-Za-z0-9]{36,}/ },
  { name: "Google API Key", severity: "high", re: /AIza[0-9A-Za-z_-]{35}/ },
  {
    name: "Private Key Block",
    severity: "critical",
    re: /-----BEGIN (RSA |EC |OPENSSH |DSA |PGP )?PRIVATE KEY-----/,
  },
  { name: "Slack Token", severity: "high", re: /xox[abprs]-[A-Za-z0-9-]{10,}/ },
  // Generic assignment heuristics — catch naive patterns (e.g. sk_test_ keys,
  // raw API keys) that don't match any named provider format.
  {
    name: "Hardcoded API Key",
    severity: "high",
    re: /(?:api[_-]?key|apikey|secret[_-]?key|api[_-]?secret)\s*[:=]\s*['"][A-Za-z0-9+/=_-]{16,}['"]/gi,
  },
  {
    name: "Hardcoded Password",
    severity: "high",
    re: /(?:password|passwd|pwd)\s*[:=]\s*['"][^'"]{8,}['"]/gi,
  },
  {
    name: "Hardcoded Token",
    severity: "high",
    re: /(?:token|auth[_-]?token|access[_-]?token)\s*[:=]\s*['"][A-Za-z0-9+/=_-]{16,}['"]/gi,
  },
];

const JWT_RE = /eyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g;
const JWT_UNVERIFIED_RE = /eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}/g;

/**
 * Decode a JWT payload and return its `role` claim, or null when the token
 * is not decodable / has no role claim. Only the (unsigned) payload is read —
 * signature verification is intentionally out of scope: for classification we
 * only need the claim the issuer embedded.
 */
export function decodeJwtRole(token: string): string | null {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  try {
    let payload = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    while (payload.length % 4 !== 0) payload += "=";
    const json = JSON.parse(atob(payload));
    return typeof json?.role === "string" ? json.role : null;
  } catch {
    return null;
  }
}

// Values/variables that are public by design and must never be reported.
const PUBLIC_NAME_RE =
  /(?:PUBLISHABLE|ANON(?:_KEY)?|SITE_?KEY|NEXT_PUBLIC|PUBLIC_?KEY|EXAMPLE|PLACEHOLDER|SAMPLE|TEST_?KEY)/i;
const PUBLIC_ROLE_RE = /^(?:anon|authenticated|authenticated_test)$/;

// A committed env var whose NAME says "credential" — catches values that no
// provider pattern knows about (encryption keys, webhook secrets, …).
const CREDENTIAL_NAME_RE =
  /(?:CLIENT_?SECRET|WEBHOOK_?SECRET|SECRET_?KEY|API_?SECRET|API_?KEY|ACCESS_?TOKEN|AUTH_?TOKEN|_TOKEN|_SECRET|PRIVATE_?KEY|ENCRYPTION_?KEY|SIGNING_?KEY|SERVICE_?ROLE|PASSWORD|PASSWD|PWD)/;

// Names that end in TOKEN/SECRET but are identifiers, not credentials.
const HARMLESS_NAME_RE =
  /(?:TOKEN_?ID|SECRET_?NAME|TOKEN_?TYPE|SECRET_?ID|_VERSION|_URL|_ENDPOINT|_EXPIRY|_EXPIRES|_LIFETIME)$/i;

const PLACEHOLDER_VALUE_RE =
  /^(?:<[^>]*>|\$\{[^}]*\}|your[_-]?|changeme|change[_-]?me|redacted|xxxx+|example|test|dummy|placeholder)/i;
const MIN_SECRET_LENGTH = 12;

const SEVERITY_RANK: Record<SecretSeverity, number> = { critical: 0, high: 1 };

function extractEnvAssignment(line: string): { name: string; value: string } | null {
  const m = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_.-]*)\s*[:=]\s*(.*)$/);
  if (!m) return null;
  let value = m[2].trim();
  const q = value[0];
  if ((q === '"' || q === "'") && value.endsWith(q)) value = value.slice(1, -1);
  return { name: m[1], value };
}

function looksLikeLiveSecret(value: string): boolean {
  return value.length >= MIN_SECRET_LENGTH && !PLACEHOLDER_VALUE_RE.test(value);
}

/**
 * All secret matches on a single line, strongest first. Callers that want at
 * most one finding per line can take the first entry; the redaction helper
 * consumes every entry.
 *
 * `isEnvFile` enables the variable-name heuristic for committed .env-style
 * files. Outside .env files the heuristic is disabled to avoid flagging
 * ordinary code identifiers.
 */
export function findSecretMatches(line: string, isEnvFile: boolean): SecretMatch[] {
  const matches: SecretMatch[] = [];

  // 1) JWTs are classified by their decoded role claim first so a Supabase
  //    anon key is never reported and a service_role key is reported once,
  //    with certainty, instead of twice under two speculative patterns.
  JWT_RE.lastIndex = 0;
  for (let m = JWT_RE.exec(line); m !== null; m = JWT_RE.exec(line)) {
    const role = decodeJwtRole(m[0]);
    if (role && PUBLIC_ROLE_RE.test(role)) continue; // public by design
    if (role === "service_role") {
      matches.push({
        pattern: "Supabase Service Role (verified)",
        severity: "critical",
        start: m.index,
        end: m.index + m[0].length,
        kind: "jwt_service_role",
      });
    } else {
      matches.push({
        pattern: "Exposed JWT",
        severity: "high",
        start: m.index,
        end: m.index + m[0].length,
        kind: "jwt_unverified",
      });
    }
  }

  // 2) Named provider patterns.
  for (const p of SECRET_PATTERNS) {
    const flags = p.re.flags.includes("g") ? p.re.flags : `${p.re.flags}g`;
    const re = new RegExp(p.re.source, flags);
    for (let m = re.exec(line); m !== null; m = re.exec(line)) {
      matches.push({
        pattern: p.name,
        severity: p.severity,
        start: m.index,
        end: m.index + m[0].length,
        kind: "pattern",
      });
      if (!p.re.flags.includes("g")) break;
    }
  }

  // 3) Env-var lines: keep only evidence inside the VALUE span. Generic
  //    patterns can start inside the variable name (the "TOKEN" in
  //    POLAR_SANDBOX_TOKEN="…") — redacting such a span corrupts the
  //    assignment, so those matches are dropped and, when the name itself
  //    looks credential-ish, replaced by a value-only match.
  if (isEnvFile) {
    const env = extractEnvAssignment(line);
    if (env && looksLikeLiveSecret(env.value)) {
      const valueStart = line.indexOf(env.value);
      if (valueStart >= 0) {
        const valueEnd = valueStart + env.value.length;
        const inValue = matches.filter((m) => m.start >= valueStart && m.end <= valueEnd);
        matches.length = 0;
        matches.push(...inValue);
        const nameBased =
          !PUBLIC_NAME_RE.test(env.name) &&
          !HARMLESS_NAME_RE.test(env.name) &&
          CREDENTIAL_NAME_RE.test(env.name);
        if (matches.length === 0 && nameBased) {
          const isPrivateKey = /PRIVATE_?KEY|ENCRYPTION_?KEY|SERVICE_?ROLE/i.test(env.name);
          matches.push({
            pattern: `Credential in env var (${env.name})`,
            severity: isPrivateKey ? "critical" : "high",
            start: valueStart,
            end: valueEnd,
            kind: "env_credential",
          });
        }
      }
    }
  }

  // 4) Unverifiable short JWT shape (header.payload without signature) — kept
  //    from the legacy scanner as a high-severity heads-up.
  JWT_UNVERIFIED_RE.lastIndex = 0;
  JWT_RE.lastIndex = 0;
  if (!JWT_RE.test(line)) {
    for (let m = JWT_UNVERIFIED_RE.exec(line); m !== null; m = JWT_UNVERIFIED_RE.exec(line)) {
      matches.push({
        pattern: "Exposed JWT",
        severity: "high",
        start: m.index,
        end: m.index + m[0].length,
        kind: "jwt_unverified",
      });
    }
  }

  // Collapse overlapping evidence into one match per secret: a span fully
  // contained in a stronger match (e.g. a JWT also caught by the env-var
  // heuristic, or a Stripe key inside an api_key="…" assignment) is redundant.
  const rank = (m: SecretMatch) => SEVERITY_RANK[m.severity];
  const kept: SecretMatch[] = [];
  const byStrength = [...matches].sort(
    (a, b) => rank(a) - rank(b) || b.end - b.start - (a.end - a.start),
  );
  for (const m of byStrength) {
    if (kept.some((k) => k.start <= m.start && k.end >= m.end)) continue;
    kept.push(m);
  }

  // Strongest first; equal severities keep positional order for stability.
  return kept.sort((a, b) => rank(a) - rank(b) || a.start - b.start);
}

export const REDACT_PLACEHOLDER = "REDACTED_BY_STACKSHIELD";

/**
 * Replace every detected secret span on a line with a placeholder, keeping the
 * surrounding text (variable names, quotes, code) intact so the file still
 * parses. Returns the original line unchanged when nothing matched (caller
 * falls back to a whole-line comment).
 */
export function redactSecretsOnLine(line: string): string {
  const matches = findSecretMatches(line, true);
  if (matches.length === 0) return line;
  let out = line;
  // Redact right-to-left so earlier offsets stay valid, skipping spans that
  // overlap one already redacted (e.g. a JWT matched both by its role claim
  // and by the env-var heuristic share the same span).
  let minStart = Infinity;
  const ordered = [...matches].sort((a, b) => b.start - a.start || b.end - a.end);
  for (const m of ordered) {
    if (m.end > minStart) continue;
    out = out.slice(0, m.start) + REDACT_PLACEHOLDER + out.slice(m.end);
    minStart = m.start;
  }
  return out;
}
