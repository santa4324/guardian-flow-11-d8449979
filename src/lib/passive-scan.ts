/**
 * Coverage-aware passive scanner behind `/scan-instant`.
 *
 * Everything this module does is something a normal visitor's browser could do:
 * it reads the public page, downloads the scripts that page references, asks for
 * two well-known paths, and sends one CORS probe. It never probes databases,
 * never uses a discovered key or token, never talks to a detected backend, and
 * never sends exploit payloads.
 *
 * Every outbound request goes through `./ssrf-guard.ts`.
 *
 * Framework-free and dependency-injected so `node --test` can drive it with
 * fixtures.
 */
import {
  checkSecurityHeaders,
  findSecretFindings,
  isPlatformHost,
  type Finding,
  type Severity,
} from "./instant-scan-core.ts";
import {
  SsrfError,
  fetchPublicPage,
  isIpLiteral,
  type PassiveFetchResult,
  type Resolver,
} from "./ssrf-guard.ts";

/* -------------------------------------------------------------------------- */
/*  Limits                                                                    */
/* -------------------------------------------------------------------------- */

/**
 * Temporary comment to trigger deployment after Polar env vars were configured in Cloudflare.
 * Secrets (POLAR_PRODUCT_STARTER, POLAR_PRODUCT_PRO, POLAR_ENV) are now set in the Cloudflare dashboard,
 * and this comment change will force a new build to snapshot them at runtime. [v2]
 */

export const MAX_SCRIPTS = 15;
export const MAX_SCRIPT_BYTES = 2 * 1024 * 1024; // 2 MB per bundle
export const MAX_TOTAL_SCRIPT_BYTES = 10 * 1024 * 1024; // 10 MB of bundles
export const MAX_HTML_BYTES = 2 * 1024 * 1024;
export const MAX_REQUESTS_PER_SCAN = 40;

/** Fake origin used for the single CORS probe. Never reachable. */
export const PROBE_ORIGIN = "https://example.invalid";

export const LEVEL_LABELS = {
  issues: "Issues found",
  review: "Review recommended",
  none: "No issues found in passive checks",
  notPerformed: "Scan not performed",
} as const;

export type ScanLevel = keyof typeof LEVEL_LABELS;

/** Things a passive, unauthenticated scan can never see. */
export const ALWAYS_NOT_CHECKED = [
  "Database access rules (RLS)",
  "Login and authentication logic",
  "Server-side code",
  "Anything behind a login",
];

/* -------------------------------------------------------------------------- */
/*  Result types                                                              */
/* -------------------------------------------------------------------------- */

export type PassiveScanResult = {
  ok: true;
  url: string;
  level: ScanLevel;
  levelLabel: string;
  summaryLine: string;
  summary: Record<Severity, number>;
  findings: Finding[];
  checked: string[];
  notChecked: string[];
  endpoints: string[];
  badge: { text: string } | null;
  /** Set when `level` is `notPerformed`: why nothing could be scanned. */
  message?: string;
  requestsMade: number;
  scannedAt: string;
};

export type PassiveScanOutcome = PassiveScanResult | { ok: false; error: string };

export type ScanDeps = {
  fetchImpl?: typeof fetch;
  resolver?: Resolver;
  now?: Date;
};

type DraftFinding = Omit<Finding, "id" | "fileUrl">;

/* -------------------------------------------------------------------------- */
/*  Small helpers                                                             */
/* -------------------------------------------------------------------------- */

const MULTI_PART_SUFFIXES = new Set(["co.uk", "com.au", "co.jp", "co.nz", "com.br", "co.in"]);

/** Best-effort registrable domain ("app.shop.co.uk" → "shop.co.uk"). */
export function registrableDomain(hostname: string): string {
  const host = hostname.toLowerCase();
  const parts = host.split(".");
  if (parts.length <= 2) return host;
  const lastTwo = parts.slice(-2).join(".");
  if (MULTI_PART_SUFFIXES.has(lastTwo)) return parts.slice(-3).join(".");
  return lastTwo;
}

/**
 * Same site = same origin or same registrable domain. IP literals always pass
 * through so the SSRF guard (not this filter) rejects them.
 */
export function isSameSite(candidate: string, baseUrl: string): boolean {
  try {
    const a = new URL(candidate);
    const b = new URL(baseUrl);
    if (a.origin === b.origin) return true;
    if (isIpLiteral(a.hostname) || isIpLiteral(b.hostname)) return true;
    if (a.hostname === "localhost" || b.hostname === "localhost") return true;
    return registrableDomain(a.hostname) === registrableDomain(b.hostname);
  } catch {
    return false;
  }
}

/** `<script src>` and `<link rel="modulepreload">`, resolved and de-duplicated. */
export function extractScriptUrls(html: string, baseUrl: string): string[] {
  const raw: string[] = [];

  for (const m of html.matchAll(/<script\b[^>]*\bsrc\s*=\s*["']([^"']+)["'][^>]*>/gi)) {
    raw.push(m[1]);
  }
  for (const m of html.matchAll(/<link\b[^>]*>/gi)) {
    const tag = m[0];
    if (!/\brel\s*=\s*["']modulepreload["']/i.test(tag)) continue;
    const href = tag.match(/\bhref\s*=\s*["']([^"']+)["']/i);
    if (href) raw.push(href[1]);
  }

  const resolved: string[] = [];
  for (const candidate of raw) {
    try {
      const url = new URL(candidate, baseUrl);
      if (url.protocol !== "http:" && url.protocol !== "https:") continue;
      resolved.push(url.toString());
    } catch {
      // ignore unparseable references
    }
  }
  return [...new Set(resolved)];
}

/** A dotenv file is KEY=value lines and nothing else. */
export function looksLikeDotenv(body: string): boolean {
  if (!body || /<html|<!doctype|<script|<body/i.test(body)) return false;
  const lines = body
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith("#"));
  if (lines.length === 0 || lines.length > 200) return false;
  return lines.every((l) => /^(?:export\s+)?[A-Za-z_][A-Za-z0-9_.]*\s*=/.test(l));
}

export function looksLikeGitHead(body: string): boolean {
  return /^ref:\s+refs\//.test(body.trim());
}

export function looksLikeSourceMap(body: string): boolean {
  try {
    const parsed: unknown = JSON.parse(body);
    if (!parsed || typeof parsed !== "object") return false;
    const sources = (parsed as { sources?: unknown }).sources;
    return Array.isArray(sources) && sources.length > 0;
  } catch {
    return false;
  }
}

const ASSET_EXTENSION_RE =
  /\.(?:js|mjs|css|map|png|jpe?g|gif|svg|webp|avif|ico|woff2?|ttf|eot)(?:\?|$)/i;

/**
 * Documentation, CDN fonts, social profiles and local dev URLs are not API
 * endpoints. Listing them made the section noise, so they are filtered out.
 * A bare `github.com` entry covers github.com/<org>/<repo> documentation links.
 */
const IGNORED_ENDPOINT_HOSTS = [
  "nextjs.org",
  "react.dev",
  "stackoverflow.com",
  "github.com",
  "fonts.googleapis.com",
  "fonts.gstatic.com",
  "localhost",
  "127.0.0.1",
  "0.0.0.0",
  "x.com",
  "twitter.com",
  "linkedin.com",
  "instagram.com",
  "youtube.com",
  "tiktok.com",
  "facebook.com",
  "schema.org",
  "w3.org",
];

function isIgnoredEndpointHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return IGNORED_ENDPOINT_HOSTS.some((h) => host === h || host.endsWith(`.${h}`));
}

/**
 * Characters that cannot appear inside a URL. They end the match, so a URL
 * quoted or wrapped in code stops cleanly instead of swallowing the trailing
 * junk (`https://api…/items');fetch('https://…`).
 */
const URL_CANDIDATE_RE = /https?:\/\/[^\s"'`<>\\,;()[\]{}]+/g;

export const MAX_ENDPOINTS = 20;

/**
 * True when the candidate really ended there, rather than being cut short by
 * source punctuation. `,` and `;` are legal URL characters, so a comma reached
 * in `https://a/b(foo)` or a template hole in `https://a/${id}` means the rest
 * of the URL is unknown: listing the prefix would be a guess.
 */
function isCleanlyTerminated(text: string, index: number, length: number): boolean {
  const next = text[index + length] ?? "";
  if (!next) return true; // end of the text
  if (/\s/.test(next)) return true; // whitespace, attribute boundary, markup
  if (next === "<" || next === ">" || next === '"' || next === "`") return true;
  if (next === ")" || next === "]" || next === "}") return true; // enclosing code
  // A single quote only ends a URL when it closes the literal the URL is in.
  if (next === "'") return text[index - 1] === "'";
  return false; // , ; ( [ { — truncated, so not listed
}

/**
 * Absolute URLs mentioned in a bundle, minus documentation, assets and noise.
 *
 * Query strings are kept — `?page=2&sort=asc` is where most API endpoints
 * actually differ — and a URL that the source cut at a comma, semicolon or
 * bracket is dropped instead of being reported as a shortened guess.
 */
export function extractEndpoints(text: string): string[] {
  const found: string[] = [];
  const seen = new Set<string>();
  for (const m of text.matchAll(URL_CANDIDATE_RE)) {
    if (!isCleanlyTerminated(text, m.index, m[0].length)) continue;
    // Trailing sentence punctuation is not part of the URL.
    const raw = m[0].replace(/[.,;:!?]+$/, "");
    let url: URL;
    try {
      url = new URL(raw);
    } catch {
      continue;
    }
    if (url.protocol !== "http:" && url.protocol !== "https:") continue;
    if (isIgnoredEndpointHost(url.hostname)) continue;
    if (ASSET_EXTENSION_RE.test(url.pathname)) continue;
    if (url.pathname === "/" && !url.search && !/^api\./i.test(url.hostname)) continue;
    const value = `${url.origin}${url.pathname}${url.search}`;
    if (seen.has(value)) continue;
    seen.add(value);
    found.push(value);
    if (found.length >= MAX_ENDPOINTS) break;
  }
  return found;
}

const SUPABASE_URL_RE = /https:\/\/([a-z0-9-]+)\.supabase\.co/gi;
const FIREBASE_URL_RE = /https:\/\/([a-z0-9-]+)(?:-default-rtdb)?\.firebase(?:io|app)\.com/gi;

/**
 * Preview/editor hosts that are public only after the app is published. Naming
 * them lets the failure message tell a beginner what to do instead of "make it
 * publicly accessible", which is not actionable on a hosted builder.
 */
export function isPreviewHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return (
    host.startsWith("id-preview--") ||
    host === "lovableproject.com" ||
    host.endsWith(".lovableproject.com") ||
    host === "replit.dev" ||
    host.endsWith(".replit.dev") ||
    host === "base44.app" ||
    host.endsWith(".base44.app")
  );
}

/** Text a visitor would actually see, with markup and scripts removed. */
function visibleText(html: string): string {
  return html
    .replace(/<(script|style|template)\b[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/&[a-z#0-9]+;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Phrases that only appear on an authentication screen. */
const LOGIN_PHRASE_RE =
  /(?:sign[\s-]?in|log[\s-]?in|single sign-on|continue with (?:google|github|vercel|microsoft|email)|enter your password|forgot (?:your )?password|verify your identity|deployment protection)/i;

/**
 * Login/SSO detection, used to avoid scoring an authentication screen.
 *
 * 1. A login-ish path is decisive.
 * 2. A password field on a page with no application shell is a login form.
 * 3. A thin page (no shell, few links, little text) whose visible text asks the
 *    visitor to sign in covers the walls that render the form client-side or
 *    hand off to an identity provider.
 *
 * A page that has the app shell (`<main>`, `<nav>`, `#root`, `#app`) is never
 * treated as a login wall, so a sign-in modal inside a real app stays scannable.
 */
export function looksLikeLoginPage(html: string, finalUrl: string): boolean {
  let path = "";
  try {
    path = new URL(finalUrl).pathname.toLowerCase();
  } catch {
    path = "";
  }
  if (/(?:^|\/)(?:login|signin|sign-in|sign_in|sso|auth)(?:\/|$|\.)/.test(path)) return true;

  // "No other app content": no application shell and very few links.
  const hasAppShell = /<main\b|<nav\b|id\s*=\s*["'](?:root|app)["']/i.test(html);
  if (hasAppShell) return false;
  const linkCount = (html.match(/<a\s/gi) ?? []).length;
  if (linkCount > 3) return false;

  if (/<input\b[^>]*\btype\s*=\s*["']?password/i.test(html)) return true;

  const text = visibleText(html);
  return text.length > 0 && text.length <= 600 && LOGIN_PHRASE_RE.test(text);
}

const SESSION_COOKIE_RE = /(?:sess|sid|auth|token|jwt|login|remember|csrf|^sb-|supabase)/i;

/** Session cookies missing recommended attributes. */
export function checkCookies(setCookie: string[], platformHost: boolean): DraftFinding[] {
  const findings: DraftFinding[] = [];
  for (const raw of setCookie) {
    const name = raw.split("=")[0]?.trim();
    if (!name || !SESSION_COOKIE_RE.test(name)) continue;

    const missing: string[] = [];
    if (!/;\s*httponly\b/i.test(raw)) missing.push("HttpOnly");
    if (!/;\s*samesite=/i.test(raw)) missing.push("SameSite");
    if (!/;\s*secure\b/i.test(raw)) missing.push("HTTPS-only");
    if (missing.length === 0) continue;

    findings.push({
      severity: platformHost ? "info" : "medium",
      confidence: "high",
      category: "config",
      ruleId: "cookies.session_flags",
      message: `Session cookie "${name}" is missing recommended flags`,
      detail: `${missing.join(", ")} not set on this cookie.`,
    });
  }
  return findings;
}

function formatDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/* -------------------------------------------------------------------------- */
/*  Request budget                                                            */
/* -------------------------------------------------------------------------- */

type Context = {
  fetchImpl: typeof fetch;
  resolver?: Resolver;
  used: number;
  checked: string[];
  notChecked: string[];
};

async function safeGet(
  ctx: Context,
  url: string,
  maxBytes: number,
  headers?: Record<string, string>,
): Promise<PassiveFetchResult> {
  if (ctx.used >= MAX_REQUESTS_PER_SCAN) {
    throw new SsrfError("Scan request budget exhausted.");
  }
  const res = await fetchPublicPage(url, {
    resolver: ctx.resolver,
    fetchImpl: ctx.fetchImpl,
    maxBytes,
    headers,
  });
  ctx.used += res.requests;
  return res;
}

/* -------------------------------------------------------------------------- */
/*  The scan                                                                  */
/* -------------------------------------------------------------------------- */

export async function runPassiveScan(
  rawUrl: string,
  deps: ScanDeps = {},
): Promise<PassiveScanOutcome> {
  const now = deps.now ?? new Date();
  const ctx: Context = {
    fetchImpl: deps.fetchImpl ?? fetch,
    resolver: deps.resolver,
    used: 0,
    checked: [],
    notChecked: [...ALWAYS_NOT_CHECKED],
  };

  const findings: Finding[] = [];
  const endpoints = new Set<string>();
  const supabaseRefs = new Set<string>();
  const firebaseRefs = new Set<string>();
  let nextId = 0;

  const add = (draft: DraftFinding, fileUrl: string) => {
    findings.push({ id: `f-${++nextId}`, fileUrl, ...draft });
  };

  /* ---- main page -------------------------------------------------------- */

  let page: PassiveFetchResult;
  try {
    page = await safeGet(ctx, rawUrl, MAX_HTML_BYTES);
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Could not fetch the target." };
  }

  if (page.status >= 400) {
    return {
      ok: false,
      error: `The target returned HTTP ${page.status}. Only publicly reachable pages can be scanned.`,
    };
  }

  /* ---- redirects and login walls --------------------------------------- */

  const finalHost = new URL(page.finalUrl).hostname;
  let submittedHost = finalHost;
  try {
    submittedHost = new URL(rawUrl).hostname;
  } catch {
    submittedHost = finalHost;
  }

  const crossDomain = registrableDomain(submittedHost) !== registrableDomain(finalHost);
  const loginWall = !crossDomain && looksLikeLoginPage(page.html, page.finalUrl);

  if (crossDomain || loginWall) {
    const finalPath = new URL(page.finalUrl).pathname;
    const previewHint = isPreviewHost(submittedHost)
      ? " This looks like an unpublished preview link: publish the app, then scan the published URL or your custom domain."
      : "";
    return {
      ok: true,
      url: page.finalUrl,
      level: "notPerformed",
      levelLabel: LEVEL_LABELS.notPerformed,
      message: `The URL you submitted ${crossDomain ? `redirected to ${finalHost}` : `led to a login page at ${finalHost}${finalPath === "/" ? "" : finalPath}`}, so your page could not be scanned. If your site requires a login or has deployment protection enabled, make it publicly accessible or verify ownership to scan it.${previewHint}`,
      summaryLine: "",
      summary: { critical: 0, high: 0, medium: 0, low: 0, info: 0 },
      findings: [],
      checked: [],
      notChecked: [],
      endpoints: [],
      badge: null,
      requestsMade: ctx.used,
      scannedAt: now.toISOString(),
    };
  }

  const hostname = finalHost;
  const platformHost = isPlatformHost(hostname);

  ctx.checked.push("HTML source");
  ctx.checked.push("Response headers");

  for (const draft of findSecretFindings(page.html)) add(draft, page.finalUrl);
  for (const draft of checkSecurityHeaders(page.headers, hostname)) add(draft, page.finalUrl);
  for (const endpoint of extractEndpoints(page.html)) endpoints.add(endpoint);
  for (const m of page.html.matchAll(SUPABASE_URL_RE)) supabaseRefs.add(m[1]);
  for (const m of page.html.matchAll(FIREBASE_URL_RE)) firebaseRefs.add(m[1]);

  /* ---- JavaScript bundles ---------------------------------------------- */

  const discoveredScripts = extractScriptUrls(page.html, page.finalUrl);
  const localScripts: string[] = [];
  let thirdPartyScripts = 0;
  for (const scriptUrl of discoveredScripts) {
    if (isSameSite(scriptUrl, page.finalUrl)) localScripts.push(scriptUrl);
    else thirdPartyScripts += 1;
  }
  if (thirdPartyScripts > 0) {
    ctx.notChecked.push(`${thirdPartyScripts} third-party script(s) were not downloaded`);
  }
  if (localScripts.length > MAX_SCRIPTS) {
    ctx.notChecked.push(
      `${localScripts.length - MAX_SCRIPTS} same-site script(s) were skipped (limit ${MAX_SCRIPTS})`,
    );
  }

  const bundles: Array<{ url: string; text: string }> = [];
  const plannedScripts = localScripts.slice(0, MAX_SCRIPTS);
  let bundleFailures = 0;
  let totalBytes = 0;

  for (const scriptUrl of plannedScripts) {
    try {
      const res = await safeGet(ctx, scriptUrl, MAX_SCRIPT_BYTES);
      if (res.status >= 400) {
        bundleFailures += 1;
        ctx.notChecked.push(`Bundle ${scriptUrl} returned HTTP ${res.status}`);
        continue;
      }

      const declared = Number(res.headers["content-length"] ?? 0);
      if ((declared && declared > MAX_SCRIPT_BYTES) || res.html.length >= MAX_SCRIPT_BYTES) {
        bundleFailures += 1;
        ctx.notChecked.push(`Bundle ${scriptUrl} was skipped (larger than the 2 MB size limit)`);
        continue;
      }
      if (totalBytes + res.html.length > MAX_TOTAL_SCRIPT_BYTES) {
        bundleFailures += 1;
        ctx.notChecked.push(`Bundle ${scriptUrl} was skipped (10 MB total bundle limit reached)`);
        continue;
      }

      totalBytes += res.html.length;
      bundles.push({ url: scriptUrl, text: res.html });

      for (const draft of findSecretFindings(res.html)) add(draft, scriptUrl);
      for (const endpoint of extractEndpoints(res.html)) endpoints.add(endpoint);
      for (const m of res.html.matchAll(SUPABASE_URL_RE)) supabaseRefs.add(m[1]);
      for (const m of res.html.matchAll(FIREBASE_URL_RE)) firebaseRefs.add(m[1]);
    } catch (e) {
      bundleFailures += 1;
      const blocked = e instanceof SsrfError && /block|internal|metadata/i.test(e.message);
      ctx.notChecked.push(
        blocked
          ? `Bundle ${scriptUrl} was blocked (internal address)`
          : `Bundle ${scriptUrl} could not be fetched`,
      );
    }
  }

  if (plannedScripts.length === 0) {
    ctx.checked.push("JavaScript bundles (none referenced)");
  } else if (bundleFailures === 0) {
    ctx.checked.push(`JavaScript bundles (${bundles.length} of ${plannedScripts.length})`);
  }

  /* ---- source maps (one request at most) ------------------------------- */

  const mapReference = bundles
    .map((b) => {
      const m = b.text.match(/\/\/#\s*sourceMappingURL=([^\s'"]+)/);
      if (!m || m[1].startsWith("data:")) return null;
      try {
        return new URL(m[1], b.url).toString();
      } catch {
        return null;
      }
    })
    .find((u): u is string => u !== null);

  if (!mapReference) {
    ctx.checked.push("Source maps: none referenced");
  } else if (!isSameSite(mapReference, page.finalUrl)) {
    ctx.notChecked.push("Source maps (the referenced map is hosted on another domain)");
  } else {
    try {
      const res = await safeGet(ctx, mapReference, MAX_SCRIPT_BYTES);
      if (res.status < 400 && looksLikeSourceMap(res.html)) {
        add(
          {
            severity: "medium",
            confidence: "high",
            category: "exposure",
            ruleId: "bundle.source_map",
            message: "Source code is publicly readable",
            detail: `A valid source map is served at ${mapReference}.`,
          },
          mapReference,
        );
      }
      ctx.checked.push("Source maps");
    } catch {
      ctx.notChecked.push("Source maps (the referenced map could not be fetched)");
    }
  }

  /* ---- two well-known sensitive paths ---------------------------------- */

  const origin = new URL(page.finalUrl).origin;
  let envRequested = false;
  let gitRequested = false;

  try {
    const res = await safeGet(ctx, `${origin}/.env`, MAX_SCRIPT_BYTES);
    envRequested = true;
    if (res.status < 400 && looksLikeDotenv(res.html)) {
      const credentialLike = /(SECRET|TOKEN|PASSWORD|PRIVATE|SERVICE_ROLE|DATABASE_URL)/i.test(
        res.html,
      );
      add(
        {
          severity: credentialLike ? "critical" : "high",
          confidence: "high",
          category: "exposure",
          ruleId: "exposure.dotenv",
          message: "/.env is publicly readable",
          detail: "Environment files often hold credentials. Remove it from the web root.",
        },
        `${origin}/.env`,
      );
    }
  } catch {
    ctx.notChecked.push("/.env (the request was blocked or failed)");
  }

  try {
    const res = await safeGet(ctx, `${origin}/.git/HEAD`, MAX_SCRIPT_BYTES);
    gitRequested = true;
    if (res.status < 400 && looksLikeGitHead(res.html)) {
      add(
        {
          severity: "medium",
          confidence: "high",
          category: "exposure",
          ruleId: "exposure.git_head",
          message: "/.git/HEAD is publicly readable",
          detail: "Repository metadata is served from the web root. Block the .git directory.",
        },
        `${origin}/.git/HEAD`,
      );
    }
  } catch {
    ctx.notChecked.push("/.git/HEAD (the request was blocked or failed)");
  }

  if (envRequested && gitRequested) ctx.checked.push("/.env and /.git/HEAD");

  /* ---- managed backend usage (detected, never contacted) ---------------- */

  if (supabaseRefs.size > 0) {
    add(
      {
        severity: "info",
        confidence: "high",
        category: "config",
        ruleId: "info.supabase_usage",
        message:
          "Uses Supabase. Database access rules (RLS) cannot be checked without owner permission.",
        detail: `Found ${supabaseRefs.size} Supabase project URL(s) in public files. Nothing was requested from them.`,
      },
      page.finalUrl,
    );
  }

  // Instant scan only: the authenticated and GitHub scanners deliberately do
  // not do backend detection, so this stays inside runPassiveScan.
  if (firebaseRefs.size > 0) {
    add(
      {
        severity: "info",
        confidence: "high",
        category: "config",
        ruleId: "info.firebase_usage",
        message:
          "Uses Firebase. Database access rules (Security Rules) cannot be checked without owner permission.",
        detail: `Found ${firebaseRefs.size} Firebase URL(s) in public files. Nothing was requested from them.`,
      },
      page.finalUrl,
    );
  }

  /* ---- HTTPS redirect -------------------------------------------------- */

  const finalUrl = new URL(page.finalUrl);
  if (finalUrl.protocol === "https:") {
    const httpUrl = new URL(finalUrl);
    httpUrl.protocol = "http:";
    try {
      const res = await safeGet(ctx, httpUrl.toString(), MAX_HTML_BYTES);
      if (res.finalUrl.startsWith("https://")) {
        ctx.checked.push("HTTPS redirect");
      } else {
        add(
          {
            severity: "medium",
            confidence: "high",
            category: "config",
            ruleId: "tls.no_https_redirect",
            message: "http:// is served without redirecting to https://",
            detail:
              "Serve an HTTP redirect to the https:// origin so traffic is never sent in clear.",
          },
          page.finalUrl,
        );
      }
    } catch {
      ctx.notChecked.push("HTTPS redirect (the http:// version could not be fetched)");
    }
  } else {
    add(
      {
        severity: "medium",
        confidence: "high",
        category: "config",
        ruleId: "tls.no_https_redirect",
        message: "The scanned page is served over http://",
        detail: "Serve the site over https://.",
      },
      page.finalUrl,
    );
  }

  // TODO(tls): certificate validity and days-until-expiry are not exposed to the
  // scanner runtime (Workers fetch does not surface peer certificates). Report
  // them once a TLS-inspection service is wired in.
  ctx.notChecked.push("TLS certificate validity and expiry (not exposed to the scanner runtime)");

  /* ---- cookies --------------------------------------------------------- */

  for (const draft of checkCookies(page.setCookie, platformHost)) add(draft, page.finalUrl);
  ctx.checked.push("Cookie attributes");

  /* ---- one CORS probe -------------------------------------------------- */

  // A wildcard alone is informational (reported from the page headers by the
  // header check). Reflecting an arbitrary origin is only medium when it is
  // paired with Access-Control-Allow-Credentials: true; high is never used.
  try {
    const probe = await safeGet(ctx, `${finalUrl.origin}${finalUrl.pathname}`, MAX_HTML_BYTES, {
      origin: PROBE_ORIGIN,
    });
    const allowOrigin = probe.headers["access-control-allow-origin"];
    const allowCredentials =
      probe.headers["access-control-allow-credentials"]?.toLowerCase() === "true";
    if (allowOrigin === PROBE_ORIGIN) {
      add(
        allowCredentials
          ? {
              severity: "medium",
              confidence: "high",
              category: "config",
              ruleId: "cors.reflected_origin_credentials",
              message: "CORS reflects any origin and allows credentials",
              detail: `A request with Origin ${PROBE_ORIGIN} was reflected back together with Access-Control-Allow-Credentials: true. That lets any site read authenticated responses.`,
            }
          : {
              severity: "info",
              confidence: "high",
              category: "config",
              ruleId: "cors.reflected_origin",
              message: "CORS reflects an arbitrary origin",
              detail: `A request with Origin ${PROBE_ORIGIN} was reflected back. Any origin can read this response; only a concern if the endpoint returns private data.`,
            },
        page.finalUrl,
      );
    }
    ctx.checked.push("CORS policy response");
  } catch {
    ctx.notChecked.push("CORS policy response (the probe could not be sent)");
  }

  /* ---- coverage-aware result ------------------------------------------- */

  const summary: Record<Severity, number> = {
    critical: 0,
    high: 0,
    medium: 0,
    low: 0,
    info: 0,
  };
  for (const f of findings) summary[f.severity] += 1;

  const hasConfirmedRisk = findings.some(
    (f) => (f.severity === "critical" || f.severity === "high") && f.confidence !== "low",
  );
  const needsReview = findings.some((f) => f.severity === "medium" || f.confidence === "low");
  const coverageIncomplete = bundleFailures > 0;

  const level: ScanLevel = hasConfirmedRisk
    ? "issues"
    : needsReview || coverageIncomplete
      ? "review"
      : "none";

  let summaryLine = `Passive scan: ${summary.critical} critical, ${summary.high} high, ${summary.medium} medium, ${summary.info} informational`;
  if (summary.low > 0) summaryLine += `, ${summary.low} low`;

  // A managed backend means database access rules were never verified, so a
  // blanket "no issues" headline and badge would be dishonest.
  const unverifiedBackend =
    supabaseRefs.size > 0 ? "Supabase" : firebaseRefs.size > 0 ? "Firebase" : null;

  const levelLabel =
    level === "none" && unverifiedBackend
      ? `${LEVEL_LABELS.none}. Database rules not verified.`
      : LEVEL_LABELS[level];

  const keyChecksRan = bundleFailures === 0;
  const badge =
    level === "none" && keyChecksRan && !unverifiedBackend
      ? { text: `No exposed secrets found in passive scan - ${formatDate(now)}` }
      : null;

  return {
    ok: true,
    url: page.finalUrl,
    level,
    levelLabel,
    summaryLine,
    summary,
    findings,
    checked: ctx.checked,
    notChecked: ctx.notChecked,
    endpoints: [...endpoints],
    badge,
    requestsMade: ctx.used,
    scannedAt: now.toISOString(),
  };
}
