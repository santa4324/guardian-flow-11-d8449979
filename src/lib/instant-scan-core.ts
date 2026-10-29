/**
 * Pure analysis engine for the public `/scan-instant` scanner.
 *
 * Kept free of framework imports so `node --test` can exercise it directly.
 *
 * Design rules (these came from real false positives):
 *
 * 1. A JWT is never "critical" just because it looks like a JWT. Decode the
 *    payload and classify it: `service_role` is critical, `anon`/`authenticated`
 *    is public by design (info), and payloads carrying only platform metadata
 *    are ignored outright. Unknown tokens are low-confidence, manual review.
 * 2. Hosting platforms inject tokens into attributes like
 *    `data-context-token="v1.eyJ…"` on every project. Those attributes are
 *    allowlisted and never scanned.
 * 3. Real secrets are recognised by known provider formats, not by "long
 *    string after an equals sign".
 * 4. Header/config problems are weighted lightly and can never, on their own,
 *    produce an F.
 */

export type Severity = "critical" | "high" | "medium" | "low" | "info";
export type Confidence = "high" | "medium" | "low";

export type Finding = {
  id: string;
  severity: Severity;
  confidence: Confidence;
  category: "secret" | "header" | "config" | "exposure";
  message: string;
  detail: string;
  /** Stable rule identifier, e.g. `secret.stripe_live_key`. */
  ruleId?: string;
  /** URL of the file the finding came from (page or bundle). */
  fileUrl?: string;
};

type DraftFinding = Omit<Finding, "id">;

export type PageScanResult = {
  grade: string;
  findings: Finding[];
  summary: Record<Severity, number>;
};

/* -------------------------------------------------------------------------- */
/*  Platform-injected attributes                                              */
/* -------------------------------------------------------------------------- */

/**
 * Attributes written by hosting platforms (Lovable, and the `data-platform-*`
 * convention). Extend this list when a new platform starts injecting tokens.
 */
export const PLATFORM_INJECTED_ATTRIBUTES = [
  "data-context-token",
  "data-lovable-token",
  "data-lovable-context-token",
] as const;

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const IGNORED_ATTRIBUTE_RE = new RegExp(
  `(?:${PLATFORM_INJECTED_ATTRIBUTES.map(escapeRegExp).join("|")}|data-lovable-[a-z0-9-]*|data-platform-[a-z0-9-]*)\\s*=\\s*(?:"[^"]*"|'[^']*'|[^\\s>]+)`,
  "gi",
);

/** Byte spans of platform-injected attribute values that must not be scanned. */
function ignoredAttributeSpans(html: string): Array<[number, number]> {
  const spans: Array<[number, number]> = [];
  // Fresh copy: the shared regex keeps `lastIndex` state between `exec` calls.
  const re = new RegExp(IGNORED_ATTRIBUTE_RE.source, IGNORED_ATTRIBUTE_RE.flags);
  for (let m = re.exec(html); m !== null; m = re.exec(html)) {
    spans.push([m.index, m.index + m[0].length]);
  }
  return spans;
}

function insideSpans(index: number, length: number, spans: Array<[number, number]>): boolean {
  return spans.some(([start, end]) => index >= start && index + length <= end);
}

/* -------------------------------------------------------------------------- */
/*  Redaction                                                                 */
/* -------------------------------------------------------------------------- */

/**
 * Show enough of a suspected secret to locate it, never enough to use it:
 * first 6 and last 4 characters.
 */
export function redactSecret(value: string): string {
  if (value.length <= 12) return `${value.slice(0, 2)}…${value.slice(-2)}`;
  return `${value.slice(0, 6)}…${value.slice(-4)}`;
}

/* -------------------------------------------------------------------------- */
/*  JWT classification                                                        */
/* -------------------------------------------------------------------------- */

const JWT_RE = /eyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}(?:\.[A-Za-z0-9_-]*)?/g;

const PRIVILEGED_ROLES = new Set(["service_role", "supabase_admin", "postgres", "authenticator"]);
const PUBLIC_ROLES = new Set(["anon", "authenticated", "authenticated_test"]);

/** Claims Lovable's `data-context-token` (and similar platform tokens) carry. */
const METADATA_CLAIMS = new Set([
  "project_id",
  "artifact_kind",
  "artifact_id",
  "commit_sha",
  "exp",
  "iat",
  "nbf",
  "iss",
  "aud",
  "sub",
  "jti",
  "ref",
  "role",
  "aal",
  "amr",
  "session_id",
  "app_id",
  "env",
  "environment",
  "version",
  "nonce",
]);

/** Decode a JWT payload without verifying it. Returns null on malformed input. */
export function decodeJwtPayload(token: string): Record<string, unknown> | null {
  const parts = token.split(".");
  if (parts.length < 2) return null;
  try {
    let payload = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    while (payload.length % 4 !== 0) payload += "=";
    const json: unknown = JSON.parse(atob(payload));
    if (!json || typeof json !== "object" || Array.isArray(json)) return null;
    return json as Record<string, unknown>;
  } catch {
    return null;
  }
}

/**
 * Classify one JWT string. Returns null when the token is harmless (platform
 * metadata only) or undecodable in a way that is not worth reporting.
 */
export function classifyJwtToken(token: string): DraftFinding | null {
  const payload = decodeJwtPayload(token);
  const shown = redactSecret(token);

  if (!payload) {
    return null; // undecodable garbage — not evidence of a leaked secret
  }

  const role = typeof payload.role === "string" ? payload.role : null;

  if (role && PRIVILEGED_ROLES.has(role)) {
    return {
      severity: "critical",
      confidence: "high",
      category: "secret",
      ruleId: "secret.jwt_service_role",
      message: `Supabase ${role} key found in page source`,
      detail: `Decoded token claims role "${role}" (value ${shown}). Rotate this key immediately.`,
    };
  }

  if (role && PUBLIC_ROLES.has(role)) {
    return {
      severity: "info",
      confidence: "high",
      category: "secret",
      ruleId: "secret.jwt_public",
      message: `Public ${role} token in page source`,
      detail: `This key is public by design (value ${shown}); verify RLS is enabled on every table it can reach.`,
    };
  }

  const keys = Object.keys(payload);
  if (keys.length > 0 && keys.every((k) => METADATA_CLAIMS.has(k))) {
    return null; // platform metadata, not a credential
  }

  return {
    severity: "low",
    confidence: "low",
    category: "secret",
    ruleId: "secret.jwt_unverified",
    message: "Unclassified token in page source — needs manual review",
    detail: `Could not map this token to a known credential type (value ${shown}).`,
  };
}

/* -------------------------------------------------------------------------- */
/*  Known-format secret detection                                             */
/* -------------------------------------------------------------------------- */

const SECRET_SIGNATURES: Array<{
  name: string;
  ruleId: string;
  re: RegExp;
  severity: Severity;
  confidence: Confidence;
}> = [
  {
    name: "Stripe Live Secret Key",
    ruleId: "secret.stripe_live_key",
    re: /sk_live_[0-9a-zA-Z]{16,}/g,
    severity: "critical",
    confidence: "high",
  },
  {
    name: "Stripe Restricted Live Key",
    ruleId: "secret.stripe_restricted_key",
    re: /rk_live_[0-9a-zA-Z]{16,}/g,
    severity: "critical",
    confidence: "high",
  },
  {
    name: "AWS Access Key ID",
    ruleId: "secret.aws_access_key",
    re: /(?:AKIA|ASIA)[0-9A-Z]{16}/g,
    severity: "critical",
    confidence: "high",
  },
  {
    name: "Private Key Block",
    ruleId: "secret.private_key",
    re: /-----BEGIN (?:RSA |EC |OPENSSH |DSA |PGP )?PRIVATE KEY-----/g,
    severity: "critical",
    confidence: "high",
  },
  {
    name: "GitHub Token",
    ruleId: "secret.github_token",
    re: /(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{20,})/g,
    severity: "critical",
    confidence: "high",
  },
  {
    name: "Supabase Personal Access Token",
    ruleId: "secret.supabase_pat",
    re: /sbp_[A-Za-z0-9]{40,}/g,
    severity: "critical",
    confidence: "high",
  },
  {
    name: "Anthropic API Key",
    ruleId: "secret.anthropic_key",
    re: /sk-ant-[A-Za-z0-9_-]{20,}/g,
    severity: "critical",
    confidence: "high",
  },
  {
    name: "OpenAI API Key",
    ruleId: "secret.openai_key",
    re: /\bsk-(?:proj-)?[A-Za-z0-9]{32,}/g,
    severity: "critical",
    confidence: "high",
  },
  {
    name: "database connection string with a password",
    ruleId: "secret.database_url",
    re: /(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis|amqp):\/\/[^\s"'`:<>]+:[^\s"'`@<>]+@[^\s"'`<>]+/g,
    severity: "critical",
    confidence: "high",
  },
  // Google API keys are commonly shipped in front-end bundles on purpose.
  {
    name: "Google API Key",
    ruleId: "secret.google_api_key",
    re: /AIza[0-9A-Za-z_-]{35}/g,
    severity: "low",
    confidence: "low",
  },
  // A named api-key field proves a client-side key exists, not that it is a
  // secret. Publishable keys live in exactly this shape (PostHog `phc_`, Mapbox
  // `pk_`, partner keys), so this is informational: an assignment we cannot
  // verify must never turn into "Issues found" for a site that shipped a public
  // key on purpose. Real secrets are caught above by their provider format.
  {
    name: "Client-side API key",
    ruleId: "secret.api_key_assignment",
    re: /(?:api[_-]?key|apikey)\s*[:=]\s*["']([A-Za-z0-9_-]{20,})["']/gi,
    severity: "info",
    confidence: "high",
  },
  {
    name: "Hardcoded Password",
    ruleId: "secret.password_assignment",
    re: /(?:password|passwd|pwd)\s*[:=]\s*["'][^"'\s]{8,}["']/gi,
    severity: "medium",
    confidence: "low",
  },
];

/** All secret findings in a page's source. Never returns the full secret. */
export function findSecretFindings(html: string): DraftFinding[] {
  const findings: DraftFinding[] = [];
  const seen = new Set<string>();
  const ignored = ignoredAttributeSpans(html);

  // 1) JWTs, classified by their decoded payload.
  for (const m of html.matchAll(JWT_RE)) {
    const index = m.index ?? 0;
    if (insideSpans(index, m[0].length, ignored)) continue;
    const finding = classifyJwtToken(m[0]);
    if (!finding) continue;
    const key = `jwt:${m[0]}`;
    if (seen.has(key)) continue;
    seen.add(key);
    findings.push(finding);
  }

  // 2) Known provider formats.
  for (const sig of SECRET_SIGNATURES) {
    const isAssignment = sig.ruleId === "secret.api_key_assignment";
    const re = new RegExp(sig.re.source, sig.re.flags);
    for (const m of html.matchAll(re)) {
      const index = m.index ?? 0;
      if (insideSpans(index, m[0].length, ignored)) continue;

      // Do not add a second, weaker claim about a value a stronger rule already
      // reported (or about a JWT that was classified).
      const value = isAssignment ? m[1] : undefined;
      if (value && (seen.has(`sig:${value}`) || seen.has(`jwt:${value}`))) continue;

      const key = `sig:${m[0]}`;
      if (seen.has(key)) continue;
      seen.add(key);
      findings.push({
        severity: sig.severity,
        confidence: sig.confidence,
        category: "secret",
        ruleId: sig.ruleId,
        message: isAssignment
          ? "Client-side API key in a public file — confirm it is publishable"
          : `${sig.name} found in page source`,
        detail: isAssignment
          ? `An apiKey field holds ${redactSecret(value ?? m[0])}. If this is a publishable key this is expected; confirm it is not a secret key.`
          : `Matched the ${sig.name} format (value ${redactSecret(m[0])}).`,
      });
    }
  }

  return findings;
}

/* -------------------------------------------------------------------------- */
/*  Security headers                                                          */
/* -------------------------------------------------------------------------- */

/**
 * Hosts where the platform, not the customer, controls response headers.
 *
 * App-builder subdomains belong here too: most people shipping with these tools
 * never attach a custom domain, so their only site is `<name>.lovable.app` (or
 * the Bolt/Replit/Base44 equivalents) and reporting a missing HSTS as a
 * *high-severity* problem on a host they cannot configure would be noise.
 */
export const PLATFORM_HOST_SUFFIXES = [
  ".lovable.app",
  ".lovableproject.com",
  ".bolt.host",
  ".replit.app",
  ".replit.dev",
  ".base44.app",
  ".vercel.app",
  ".netlify.app",
  ".pages.dev",
  ".github.io",
];

export function isPlatformHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return PLATFORM_HOST_SUFFIXES.some((suffix) => host === suffix.slice(1) || host.endsWith(suffix));
}

/** Header checks. X-XSS-Protection was removed: it is deprecated and ignored by browsers. */
const HEADER_CHECKS: Array<{ header: string; name: string; severity: Severity }> = [
  { header: "content-security-policy", name: "Content-Security-Policy", severity: "medium" },
  { header: "x-frame-options", name: "X-Frame-Options", severity: "medium" },
  { header: "x-content-type-options", name: "X-Content-Type-Options", severity: "medium" },
  { header: "strict-transport-security", name: "Strict-Transport-Security", severity: "high" },
  { header: "referrer-policy", name: "Referrer-Policy", severity: "low" },
];

/** `nginx/1.18.0` exposes a version; `cloudflare` does not. */
const SERVER_VERSION_RE = /[A-Za-z][A-Za-z-]*\/\d+(?:\.\d+)+/;

const PLATFORM_HEADER_DETAIL =
  "Headers on this host are set by the platform and may not be changeable without a custom domain.";

/**
 * Platform subdomains do not let the site owner set response headers, and the
 * place where they *can* set them differs per platform. Say what to do instead
 * of just reporting the header as missing.
 */
export function platformHeaderDetail(hostname: string): string {
  const host = hostname.toLowerCase();
  if (host === "lovable.app" || host.endsWith(".lovable.app")) return PLATFORM_HEADER_DETAIL;
  if (host === "vercel.app" || host.endsWith(".vercel.app")) {
    return "Not set. You can add this in vercel.json under headers.";
  }
  if (host === "netlify.app" || host.endsWith(".netlify.app")) {
    return "Not set. You can add this in netlify.toml or a _headers file.";
  }
  return PLATFORM_HEADER_DETAIL;
}

export function checkSecurityHeaders(
  headers: Record<string, string>,
  hostname: string,
): DraftFinding[] {
  const findings: DraftFinding[] = [];
  const platform = isPlatformHost(hostname);

  for (const { header, name, severity } of HEADER_CHECKS) {
    if (headers[header]) continue;
    findings.push(
      platform
        ? {
            severity: "info",
            confidence: "medium",
            category: "header",
            ruleId: `header.missing.${header}`,
            message: `Missing ${name} header (platform-managed host)`,
            detail: platformHeaderDetail(hostname),
          }
        : {
            severity,
            confidence: "high",
            category: "header",
            ruleId: `header.missing.${header}`,
            message: `Missing ${name} header`,
            detail: `The ${name} header should be set to protect against common attacks.`,
          },
    );
  }

  const cors = headers["access-control-allow-origin"];
  if (cors === "*") {
    findings.push({
      severity: "info",
      confidence: "high",
      category: "config",
      ruleId: "config.cors_wildcard",
      message: "Open CORS policy (Access-Control-Allow-Origin: *)",
      detail:
        "Any origin can read this response. This is normal for public static content; only a concern if the endpoint returns private data. Reported from the page response headers.",
    });
  }

  const server = headers["server"];
  if (server && SERVER_VERSION_RE.test(server)) {
    findings.push({
      severity: "low",
      confidence: "high",
      category: "config",
      ruleId: "config.server_version",
      message: `Server header exposes a version: ${server}`,
      detail: "Remove or obfuscate the version from the Server header to avoid fingerprinting.",
    });
  }

  const poweredBy = headers["x-powered-by"];
  if (poweredBy) {
    findings.push({
      severity: platform ? "info" : "low",
      confidence: "medium",
      category: "config",
      ruleId: "config.powered_by",
      message: `X-Powered-By header exposes: ${poweredBy}`,
      detail: platform
        ? platformHeaderDetail(hostname)
        : "Remove the X-Powered-By header to avoid fingerprinting.",
    });
  }

  return findings;
}

/* -------------------------------------------------------------------------- */
/*  Grading                                                                   */
/* -------------------------------------------------------------------------- */

const WEIGHT: Record<Severity, number> = {
  critical: 40,
  high: 15,
  medium: 7,
  low: 2,
  info: 0,
};

/** Header/config findings alone can cost at most this many points (→ grade C). */
const CONFIG_PENALTY_CAP = 30;

const isRealRisk = (f: Finding) => f.category === "secret";
const isConfirmed = (f: Finding) => f.confidence !== "low";

/**
 * Grade a set of findings.
 *
 * - A confirmed critical secret (or exposed data) is an F.
 * - A high-severity secret caps the grade at D.
 * - Everything else is a weighted score, with header/config penalties capped so
 *   they can never, by themselves, produce an F.
 */
export function calculateGrade(findings: Finding[]): string {
  if (findings.some((f) => isRealRisk(f) && f.severity === "critical" && isConfirmed(f))) {
    return "F";
  }
  if (findings.some((f) => isRealRisk(f) && f.severity === "high" && isConfirmed(f))) {
    return "D";
  }

  let realRisk = 0;
  let configRisk = 0;
  for (const f of findings) {
    const points = WEIGHT[f.severity] * (f.confidence === "low" ? 0.5 : 1);
    if (f.category === "secret") realRisk += points;
    else configRisk += points;
  }

  const score = 100 - realRisk - Math.min(configRisk, CONFIG_PENALTY_CAP);
  if (score >= 95) return "A";
  if (score >= 85) return "B+";
  if (score >= 75) return "B";
  if (score >= 65) return "C";
  if (score >= 50) return "D";
  return "C"; // config/info findings alone never reach F
}

/* -------------------------------------------------------------------------- */
/*  Entry point                                                               */
/* -------------------------------------------------------------------------- */

export function analyzePage(input: {
  url: string;
  html: string;
  headers: Record<string, string>;
}): PageScanResult {
  let hostname = "";
  try {
    hostname = new URL(input.url).hostname;
  } catch {
    hostname = "";
  }

  const drafts = [
    ...findSecretFindings(input.html),
    ...checkSecurityHeaders(input.headers, hostname),
  ];

  const findings: Finding[] = drafts.map((f, i) => ({ id: `f-${i + 1}`, ...f }));

  const summary: Record<Severity, number> = {
    critical: 0,
    high: 0,
    medium: 0,
    low: 0,
    info: 0,
  };
  for (const f of findings) summary[f.severity] += 1;

  return { grade: calculateGrade(findings), findings, summary };
}
