/**
 * Deep, read-only scanner behind `/scan-instant`.
 *
 * It reads the public pages a visitor can see, the scripts those pages load,
 * source maps, a small set of well-known sensitive paths, security headers,
 * cookies, CORS, DNS email records, domain expiry, search/AI findability, and
 * — when the page ships a Supabase URL and publishable key — a read-only row
 * count of publicly readable tables (no row is downloaded, no table name is
 * shown without ownership proof). It never sends exploit payloads and never
 * changes anything on the target.
 *
 * Every outbound request goes through `./ssrf-guard.ts`.
 *
 * Framework-free and dependency-injected so `node --test` can drive it with
 * fixtures.
 */
import {
  checkSecurityHeaders,
  decodeJwtPayload,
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
export const MAX_REQUESTS_PER_SCAN = 60;
/** Maximum pages read in one scan (the first page plus same-site links). */
export const MAX_PAGES = 6;
/** Maximum publicly readable tables counted in the Supabase check. */
export const MAX_SUPABASE_TABLES = 8;

/** Extra sensitive paths checked besides `/.env` and `/.git/HEAD`. */
const EXTRA_PATHS: Array<{
  path: string;
  kind: "git_config" | "dotenv" | "api_spec" | "sql_dump";
}> = [
  { path: "/.git/config", kind: "git_config" },
  { path: "/.env.local", kind: "dotenv" },
  { path: "/.env.production", kind: "dotenv" },
  { path: "/.env.development", kind: "dotenv" },
  { path: "/swagger.json", kind: "api_spec" },
  { path: "/openapi.json", kind: "api_spec" },
  { path: "/api-docs", kind: "api_spec" },
  { path: "/backup.sql", kind: "sql_dump" },
];

/** Crawlers whose block in robots.txt can hide a site from AI search. */
const AI_BOT_NAMES = [
  "GPTBot",
  "ClaudeBot",
  "CCBot",
  "Google-Extended",
  "anthropic-ai",
  "meta-externalagent",
  "PerplexityBot",
  "Bytespider",
  "Applebot-Extended",
];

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

export type VisibilityInfo = {
  robotsTxt: boolean;
  robotsBlocksAi: string[];
  sitemap: boolean;
  noindex: boolean;
  title: string | null;
  description: string | null;
};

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
  /** 0–100 health score from the findings. */
  score: number;
  /** Letter grade for the score (A–F). */
  grade: string;
  /** One-line verdict shown next to the score. */
  verdict: string;
  /** Search and AI crawler view of the page. Null when not measured. */
  visibility: VisibilityInfo | null;
  /** Set when `level` is `notPerformed`: why nothing could be scanned. */
  message?: string;
  requestsMade: number;
  scannedAt: string;
};

/** Score and grade from the findings. Info findings never cost points. */
export function scoreFindings(findings: Finding[]): { score: number; grade: string } {
  const weights: Record<Severity, number> = { critical: 25, high: 10, medium: 4, low: 2, info: 0 };
  let penalty = 0;
  for (const f of findings) {
    if (f.severity === "info") continue;
    let w = weights[f.severity];
    if (f.confidence === "low") w = w / 2;
    penalty += w;
  }
  const score = Math.max(0, Math.min(100, Math.round(100 - penalty)));
  const hasConfirmedCritical = findings.some(
    (f) => f.severity === "critical" && f.confidence !== "low",
  );
  let grade = "F";
  if (hasConfirmedCritical) grade = "F";
  else if (score >= 90) grade = "A";
  else if (score >= 75) grade = "B";
  else if (score >= 60) grade = "C";
  else if (score >= 40) grade = "D";
  return { score, grade };
}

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
/*  Deep-check helpers                                                        */
/* -------------------------------------------------------------------------- */

const SKIP_LINK_RE =
  /\.(?:js|mjs|css|map|png|jpe?g|gif|svg|webp|avif|ico|woff2?|ttf|eot|pdf|zip|mp4|mp3|webm)(?:\?|$)/i;
const LOGIN_PATH_RE = /(?:^|\/)(?:login|signin|sign-in|sign_up|signup|logout|auth|sso)(?:\/|$)/i;

/** Same-origin page links worth a quick read (cap by caller). */
export function extractLinkUrls(html: string, baseUrl: string): string[] {
  let base: URL;
  try {
    base = new URL(baseUrl);
  } catch {
    return [];
  }
  const out: string[] = [];
  const seen = new Set<string>();
  for (const m of html.matchAll(/<a\b[^>]*\bhref\s*=\s*["']([^"']+)["'][^>]*>/gi)) {
    const raw = m[1].trim();
    if (!raw || raw.startsWith("#") || /^(?:mailto|tel|javascript):/i.test(raw)) continue;
    let url: URL;
    try {
      url = new URL(raw, base);
    } catch {
      continue;
    }
    if (url.protocol !== "http:" && url.protocol !== "https:") continue;
    if (url.origin !== base.origin) continue;
    if (SKIP_LINK_RE.test(url.pathname)) continue;
    if (LOGIN_PATH_RE.test(url.pathname)) continue;
    url.hash = "";
    const value = url.toString();
    if (value === baseUrl) continue;
    if (seen.has(value)) continue;
    seen.add(value);
    out.push(value);
  }
  return out;
}

export function looksLikeGitConfig(body: string): boolean {
  return /\[core\]/i.test(body) && /repositoryformatversion/i.test(body) && !/<html/i.test(body);
}

export function looksLikeSqlDump(body: string): boolean {
  if (!body || body.length > 500_000 || /<html|<!doctype/i.test(body)) return false;
  return /CREATE TABLE/i.test(body) && /INSERT INTO/i.test(body);
}

export function looksLikeApiSpec(body: string): boolean {
  const text = body.trim();
  if (!text) return false;
  try {
    const parsed: unknown = JSON.parse(text);
    if (parsed && typeof parsed === "object" && ("openapi" in parsed || "swagger" in parsed)) {
      return true;
    }
  } catch {
    // not JSON; fall through to the HTML check
  }
  return /<html/i.test(text) && /swagger-ui|redoc/i.test(text) && text.length < 400_000;
}

/** Names of crawler groups that get `Disallow: /` in a robots.txt. */
export function parseRobotsBlockedAgents(robots: string): string[] {
  const blocked = new Set<string>();
  let agents: string[] = [];
  let disallowAll = false;
  let allowAll = false;
  const flush = () => {
    if (disallowAll && !allowAll) for (const a of agents) blocked.add(a);
    agents = [];
    disallowAll = false;
    allowAll = false;
  };
  for (const raw of robots.split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, "").trim();
    if (!line) {
      if (agents.length > 0) flush();
      continue;
    }
    const m = line.match(/^([A-Za-z-]+)\s*:\s*(.*)$/);
    if (!m) continue;
    const key = m[1].toLowerCase();
    const value = m[2].trim();
    if (key === "user-agent") {
      if (disallowAll || allowAll) flush();
      agents.push(value);
    } else if (key === "disallow") {
      if (value === "/") disallowAll = true;
    } else if (key === "allow") {
      if (value === "/") allowAll = true;
    }
  }
  if (agents.length > 0) flush();
  return [...blocked];
}

/** DNS TXT records through DNS-over-HTTPS. Null means the lookup failed. */
async function dohTxtRecords(ctx: Context, hostname: string): Promise<string[] | null> {
  try {
    const url = `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(hostname)}&type=TXT`;
    const res = await safeGet(ctx, url, 64 * 1024, { accept: "application/dns-json" });
    if (res.status >= 400) return null;
    const parsed = JSON.parse(res.html) as {
      Status?: number;
      Answer?: Array<{ type?: number; data?: string }>;
    };
    if (parsed.Status === 3) return []; // NXDOMAIN: no record exists
    if (parsed.Status !== undefined && parsed.Status !== 0) return null;
    return (parsed.Answer ?? [])
      .filter((a) => a.type === 16 && typeof a.data === "string")
      .map((a) =>
        a
          .data!.replace(/^"|"$/g, "")
          .replace(/"\s+"/g, "")
          .trim(),
      );
  } catch {
    return null;
  }
}

/** Domain registration expiry through RDAP. Null means the lookup failed. */
async function fetchDomainExpiry(ctx: Context, domain: string): Promise<Date | null> {
  try {
    const res = await safeGet(
      ctx,
      `https://rdap.org/domain/${encodeURIComponent(domain)}`,
      256 * 1024,
      { accept: "application/rdap+json, application/json" },
    );
    if (res.status >= 400) return null;
    const parsed = JSON.parse(res.html) as {
      events?: Array<{ eventAction?: string; eventDate?: string }>;
    };
    const ev = (parsed.events ?? []).find(
      (e) => (e.eventAction ?? "").toLowerCase() === "expiration" && e.eventDate,
    );
    if (!ev?.eventDate) return null;
    const date = new Date(ev.eventDate);
    return Number.isNaN(date.getTime()) ? null : date;
  } catch {
    return null;
  }
}

const SUPABASE_PUBLISHABLE_RE = /\bsb_publishable_[A-Za-z0-9_-]{16,}/g;
const JWT_CANDIDATE_RE = /eyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]*/g;

/** Public Supabase key shipped in the page or its bundles (publishable or anon). */
export function findSupabasePublishableKey(texts: string[]): string | null {
  for (const text of texts) {
    const m = text.match(SUPABASE_PUBLISHABLE_RE);
    if (m && m[0]) return m[0];
  }
  for (const text of texts) {
    for (const m of text.matchAll(JWT_CANDIDATE_RE)) {
      const payload = decodeJwtPayload(m[0]);
      const role = typeof payload?.role === "string" ? payload.role : "";
      if ((role === "anon" || role === "authenticated") && payload?.iss === "supabase") return m[0];
    }
  }
  return null;
}

/**
 * Read-only Supabase check: list public tables and ask for a row count with
 * `limit=0`, so no row is downloaded. Table names are never returned here.
 */
async function checkSupabasePublicAccess(
  ctx: Context,
  refs: Set<string>,
  key: string | null,
): Promise<{ tablesTested: number; openTables: number } | null> {
  if (refs.size === 0 || !key) return null;
  let queried = false;
  let tablesTested = 0;
  let openTables = 0;
  for (const ref of [...refs].slice(0, 1)) {
    const base = `https://${ref}.supabase.co/rest/v1`;
    let tables: string[] = [];
    try {
      const res = await safeGet(ctx, `${base}/`, MAX_SCRIPT_BYTES, {
        apikey: key,
        authorization: `Bearer ${key}`,
        accept: "application/openapi+json, application/json",
      });
      if (res.status >= 400) continue;
      const parsed = JSON.parse(res.html) as { paths?: Record<string, unknown> };
      tables = Object.keys(parsed.paths ?? {})
        .filter((p) => /^\/[A-Za-z0-9_]+$/.test(p))
        .map((p) => p.slice(1))
        .slice(0, MAX_SUPABASE_TABLES);
      queried = true;
    } catch {
      continue;
    }
    for (const table of tables) {
      try {
        const res = await safeGet(
          ctx,
          `${base}/${encodeURIComponent(table)}?select=id&limit=0`,
          16 * 1024,
          {
            apikey: key,
            authorization: `Bearer ${key}`,
            prefer: "count=exact",
            accept: "application/json",
          },
        );
        if (res.status >= 400) continue;
        tablesTested += 1;
        const range = res.headers["content-range"] ?? "";
        const countPart = range.includes("/") ? range.split("/")[1] : "";
        const count = Number(countPart);
        if (Number.isFinite(count) && count > 0) openTables += 1;
      } catch {
        continue;
      }
    }
  }
  if (!queried) return null;
  return { tablesTested, openTables };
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
      score: 0,
      grade: "—",
      verdict: "Scan not performed",
      visibility: null,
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

  /* ---- linked pages (multi-page crawl) --------------------------------- */

  const pages: Array<{ url: string; html: string }> = [{ url: page.finalUrl, html: page.html }];
  const seenPages = new Set<string>([page.finalUrl]);

  const crawlTargets: string[] = [];
  for (const link of extractLinkUrls(page.html, page.finalUrl)) {
    if (seenPages.has(link) || crawlTargets.includes(link)) continue;
    crawlTargets.push(link);
    if (crawlTargets.length >= MAX_PAGES - 1) break;
  }

  let pageFailures = 0;
  for (const link of crawlTargets) {
    try {
      const res = await safeGet(ctx, link, MAX_HTML_BYTES);
      if (res.status >= 400) {
        pageFailures += 1;
        continue;
      }
      if (seenPages.has(res.finalUrl) || !isSameSite(res.finalUrl, page.finalUrl)) continue;
      seenPages.add(res.finalUrl);
      pages.push({ url: res.finalUrl, html: res.html });
      for (const draft of findSecretFindings(res.html)) add(draft, res.finalUrl);
      for (const endpoint of extractEndpoints(res.html)) endpoints.add(endpoint);
      for (const m of res.html.matchAll(SUPABASE_URL_RE)) supabaseRefs.add(m[1]);
      for (const m of res.html.matchAll(FIREBASE_URL_RE)) firebaseRefs.add(m[1]);
    } catch {
      pageFailures += 1;
    }
  }
  if (pages.length > 1) {
    ctx.checked.push(`Pages scanned (${pages.length})`);
  }
  if (pageFailures > 0) {
    ctx.notChecked.push(`${pageFailures} linked page(s) could not be fetched`);
  }
  if (pages.length >= MAX_PAGES) {
    ctx.notChecked.push(`Linked pages beyond ${MAX_PAGES} were not read`);
  }

  /* ---- JavaScript bundles ---------------------------------------------- */

  const discoveredScripts: string[] = [];
  const seenScripts = new Set<string>();
  for (const p of pages) {
    for (const scriptUrl of extractScriptUrls(p.html, p.url)) {
      if (seenScripts.has(scriptUrl)) continue;
      seenScripts.add(scriptUrl);
      discoveredScripts.push(scriptUrl);
    }
  }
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
  const fetchedBundleUrls = new Set<string>();
  const plannedScripts = localScripts.slice(0, MAX_SCRIPTS);
  const lazyQueue: string[] = [];
  const MAX_LAZY_CHUNKS = 5;
  let bundleFailures = 0;
  let totalBytes = 0;

  const fetchBundle = async (scriptUrl: string): Promise<string | null> => {
    if (fetchedBundleUrls.has(scriptUrl)) return null;
    fetchedBundleUrls.add(scriptUrl);
    try {
      const res = await safeGet(ctx, scriptUrl, MAX_SCRIPT_BYTES);
      if (res.status >= 400) {
        bundleFailures += 1;
        ctx.notChecked.push(`Bundle ${scriptUrl} returned HTTP ${res.status}`);
        return null;
      }

      const declared = Number(res.headers["content-length"] ?? 0);
      if ((declared && declared > MAX_SCRIPT_BYTES) || res.html.length >= MAX_SCRIPT_BYTES) {
        bundleFailures += 1;
        ctx.notChecked.push(`Bundle ${scriptUrl} was skipped (larger than the 2 MB size limit)`);
        return null;
      }
      if (totalBytes + res.html.length > MAX_TOTAL_SCRIPT_BYTES) {
        bundleFailures += 1;
        ctx.notChecked.push(`Bundle ${scriptUrl} was skipped (10 MB total bundle limit reached)`);
        return null;
      }

      totalBytes += res.html.length;
      bundles.push({ url: scriptUrl, text: res.html });

      for (const draft of findSecretFindings(res.html)) add(draft, scriptUrl);
      for (const endpoint of extractEndpoints(res.html)) endpoints.add(endpoint);
      for (const m of res.html.matchAll(SUPABASE_URL_RE)) supabaseRefs.add(m[1]);
      for (const m of res.html.matchAll(FIREBASE_URL_RE)) firebaseRefs.add(m[1]);

      // Lazy-loaded chunks referenced inside this bundle (one level).
      if (lazyQueue.length < MAX_LAZY_CHUNKS) {
        for (const m of res.html.matchAll(/["'`]([^"'`\s]+\.js(?:\?[^"'`\s]*)?)["'`]/g)) {
          const raw = m[1];
          let value: string;
          try {
            if (raw.startsWith("/")) {
              value = new URL(raw, page.finalUrl).toString();
            } else {
              const viaBundle = new URL(raw, scriptUrl);
              const root = new URL(`/${raw.replace(/^\.\//, "")}`, page.finalUrl);
              const segs = viaBundle.pathname.split("/").filter(Boolean);
              let doubled = false;
              for (let i = 0; i + 1 < segs.length; i += 1) {
                if (segs[i] === segs[i + 1]) doubled = true;
              }
              // Vite writes bare `assets/chunk.js`; resolve it from the site root
              // instead of doubling the folder (`assets/assets/chunk.js`).
              value = doubled ? root.toString() : viaBundle.toString();
            }
          } catch {
            continue;
          }
          if (!isSameSite(value, page.finalUrl)) continue;
          if (value === scriptUrl || fetchedBundleUrls.has(value) || lazyQueue.includes(value)) {
            continue;
          }
          lazyQueue.push(value);
          if (lazyQueue.length >= MAX_LAZY_CHUNKS) break;
        }
      }
      return res.html;
    } catch (e) {
      bundleFailures += 1;
      const blocked = e instanceof SsrfError && /block|internal|metadata/i.test(e.message);
      ctx.notChecked.push(
        blocked
          ? `Bundle ${scriptUrl} was blocked (internal address)`
          : `Bundle ${scriptUrl} could not be fetched`,
      );
      return null;
    }
  };

  for (const scriptUrl of plannedScripts) {
    await fetchBundle(scriptUrl);
  }
  while (lazyQueue.length > 0) {
    const next = lazyQueue.shift()!;
    await fetchBundle(next);
  }

  if (plannedScripts.length === 0) {
    ctx.checked.push("JavaScript bundles (none referenced)");
  } else if (bundleFailures === 0) {
    ctx.checked.push(`JavaScript bundles (${bundles.length} read)`);
  }

  /* ---- source maps ------------------------------------------------------ */

  const mapReferences: string[] = [];
  for (const b of bundles) {
    const m = b.text.match(/\/\/#\s*sourceMappingURL=([^\s'"]+)/);
    if (!m || m[1].startsWith("data:")) continue;
    let ref: string;
    try {
      ref = new URL(m[1], b.url).toString();
    } catch {
      continue;
    }
    if (!mapReferences.includes(ref)) mapReferences.push(ref);
    if (mapReferences.length >= 3) break;
  }

  if (mapReferences.length === 0) {
    ctx.checked.push("Source maps: none referenced");
  } else {
    const sameSiteMaps = mapReferences.filter((u) => isSameSite(u, page.finalUrl));
    if (sameSiteMaps.length === 0) {
      ctx.notChecked.push("Source maps (the referenced map is hosted on another domain)");
    } else {
      let mapsChecked = 0;
      for (const mapReference of sameSiteMaps) {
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
            mapsChecked += 1;
            // Scan the bundled source text inside the map for secrets too.
            try {
              const parsed = JSON.parse(res.html) as { sourcesContent?: unknown };
              if (Array.isArray(parsed.sourcesContent)) {
                const sourceText = parsed.sourcesContent
                  .filter((s): s is string => typeof s === "string")
                  .join("\n");
                if (sourceText) {
                  for (const draft of findSecretFindings(sourceText)) add(draft, mapReference);
                }
              }
            } catch {
              // map body was already validated; ignore unexpected content
            }
          }
        } catch {
          ctx.notChecked.push(`Source map ${mapReference} could not be fetched`);
        }
      }
      if (mapsChecked > 0) ctx.checked.push("Source maps");
    }
  }

  /* ---- sensitive paths -------------------------------------------------- */

  const origin = new URL(page.finalUrl).origin;
  let envRequested = false;
  let gitRequested = false;
  let extraPathsChecked = 0;
  let pathBudgetHit = false;

  const dotenvFinding = (path: string, body: string) => {
    const credentialLike = /(SECRET|TOKEN|PASSWORD|PRIVATE|SERVICE_ROLE|DATABASE_URL)/i.test(body);
    add(
      {
        severity: credentialLike ? "critical" : "high",
        confidence: "high",
        category: "exposure",
        ruleId: "exposure.dotenv",
        message: `${path} is publicly readable`,
        detail: "Environment files often hold credentials. Remove it from the web root.",
      },
      `${origin}${path}`,
    );
  };

  try {
    const res = await safeGet(ctx, `${origin}/.env`, MAX_SCRIPT_BYTES);
    envRequested = true;
    if (res.status < 400 && looksLikeDotenv(res.html)) dotenvFinding("/.env", res.html);
  } catch {
    if (ctx.used >= MAX_REQUESTS_PER_SCAN) pathBudgetHit = true;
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
    if (ctx.used >= MAX_REQUESTS_PER_SCAN) pathBudgetHit = true;
    ctx.notChecked.push("/.git/HEAD (the request was blocked or failed)");
  }

  if (envRequested && gitRequested) ctx.checked.push("/.env and /.git/HEAD");

  for (const { path, kind } of EXTRA_PATHS) {
    if (ctx.used >= MAX_REQUESTS_PER_SCAN) {
      pathBudgetHit = true;
      break;
    }
    try {
      const res = await safeGet(ctx, `${origin}${path}`, MAX_SCRIPT_BYTES);
      extraPathsChecked += 1;
      if (res.status >= 400) continue;
      if (kind === "git_config" && looksLikeGitConfig(res.html)) {
        add(
          {
            severity: "medium",
            confidence: "high",
            category: "exposure",
            ruleId: "exposure.git_config",
            message: "/.git/config is publicly readable",
            detail: "Repository config can show remote URLs and credentials. Block the .git directory.",
          },
          `${origin}${path}`,
        );
      } else if (kind === "dotenv" && looksLikeDotenv(res.html)) {
        dotenvFinding(path, res.html);
      } else if (kind === "api_spec" && looksLikeApiSpec(res.html)) {
        add(
          {
            severity: "low",
            confidence: "high",
            category: "exposure",
            ruleId: "exposure.api_spec",
            message: "API documentation is publicly readable",
            detail: `An API description is served at ${path}. Hide it or require a key before launch.`,
          },
          `${origin}${path}`,
        );
      } else if (kind === "sql_dump" && looksLikeSqlDump(res.html)) {
        add(
          {
            severity: "high",
            confidence: "high",
            category: "exposure",
            ruleId: "exposure.sql_dump",
            message: "Database backup is publicly downloadable",
            detail: `A SQL dump with table data is served at ${path}. Remove it from the web root.`,
          },
          `${origin}${path}`,
        );
      }
    } catch {
      if (ctx.used >= MAX_REQUESTS_PER_SCAN) {
        pathBudgetHit = true;
        break;
      }
      // blocked or failed path requests are not listed one by one
    }
  }
  if (extraPathsChecked > 0) {
    ctx.checked.push(`Sensitive paths (${extraPathsChecked + (envRequested ? 1 : 0) + (gitRequested ? 1 : 0)} checked)`);
  }
  if (pathBudgetHit) {
    ctx.notChecked.push("Some sensitive paths were skipped (request limit reached)");
  }

  /* ---- Supabase public table count (read-only, no rows downloaded) ------ */

  const publicSupabaseKey = findSupabasePublishableKey([
    page.html,
    ...bundles.map((b) => b.text),
  ]);
  let supabaseDeep: { tablesTested: number; openTables: number } | null = null;
  if (supabaseRefs.size > 0) {
    if (!publicSupabaseKey) {
      ctx.notChecked.push("Supabase table access (no publishable key found in public files)");
    } else {
      supabaseDeep = await checkSupabasePublicAccess(ctx, supabaseRefs, publicSupabaseKey);
      if (!supabaseDeep) {
        ctx.notChecked.push("Supabase table access (the read-only check could not run)");
      } else {
        ctx.checked.push(
          `Supabase anonymous table access (${supabaseDeep.tablesTested} tables counted)`,
        );
        if (supabaseDeep.openTables > 0) {
          add(
            {
              severity: "high",
              confidence: "high",
              category: "exposure",
              ruleId: "exposure.supabase_open_table",
              message: `${supabaseDeep.openTables} Supabase table${supabaseDeep.openTables === 1 ? "" : "s"} can be read by anonymous visitors`,
              detail:
                "A read-only row count with the publishable key returned rows without a login. Connect your Supabase project to see which tables and turn on RLS.",
            },
            page.finalUrl,
          );
        }
      }
    }
  }

  /* ---- managed backend usage ------------------------------------------- */

  if (supabaseRefs.size > 0) {
    add(
      {
        severity: "info",
        confidence: "high",
        category: "config",
        ruleId: "info.supabase_usage",
        message:
          "Uses Supabase. Database access rules (RLS) cannot be checked without owner permission.",
        detail: supabaseDeep
          ? `Found ${supabaseRefs.size} Supabase project URL(s) in public files. Public table access was counted read-only.`
          : `Found ${supabaseRefs.size} Supabase project URL(s) in public files. Nothing was requested from them.`,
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

  /* ---- search and AI crawler visibility -------------------------------- */

  let robotsFound = false;
  let robotsBlocksAi: string[] = [];
  let sitemapFound = false;

  try {
    const res = await safeGet(ctx, `${origin}/robots.txt`, 128 * 1024);
    if (res.status < 400 && /user-agent\s*:/i.test(res.html)) {
      robotsFound = true;
      const blocked = parseRobotsBlockedAgents(res.html);
      robotsBlocksAi = blocked.filter(
        (b) => b === "*" || AI_BOT_NAMES.some((n) => n.toLowerCase() === b.toLowerCase()),
      );
    }
  } catch {
    ctx.notChecked.push("robots.txt (could not be fetched)");
  }

  try {
    const res = await safeGet(ctx, `${origin}/sitemap.xml`, 512 * 1024);
    if (res.status < 400 && /<(?:urlset|sitemapindex)\b/i.test(res.html)) sitemapFound = true;
  } catch {
    ctx.notChecked.push("sitemap.xml (could not be fetched)");
  }

  const titleMatch = page.html.match(/<title[^>]*>([^<]*)<\/title>/i);
  const visibilityTitle = titleMatch ? titleMatch[1].trim().slice(0, 200) || null : null;
  let visibilityDescription: string | null = null;
  for (const re of [
    /<meta\b[^>]*\bname\s*=\s*["']description["'][^>]*\bcontent\s*=\s*["']([^"']*)["'][^>]*>/i,
    /<meta\b[^>]*\bcontent\s*=\s*["']([^"']*)["'][^>]*\bname\s*=\s*["']description["'][^>]*>/i,
  ]) {
    const m = page.html.match(re);
    if (m && m[1].trim()) {
      visibilityDescription = m[1].trim().slice(0, 300);
      break;
    }
  }
  const metaRobots =
    page.html.match(
      /<meta\b[^>]*\bname\s*=\s*["']robots["'][^>]*\bcontent\s*=\s*["']([^"']*)["'][^>]*>/i,
    )?.[1] ??
    page.html.match(
      /<meta\b[^>]*\bcontent\s*=\s*["']([^"']*)["'][^>]*\bname\s*=\s*["']robots["'][^>]*>/i,
    )?.[1] ??
    "";
  const visibilityNoindex =
    /noindex/i.test(metaRobots) || /noindex/i.test(page.headers["x-robots-tag"] ?? "");

  const visibility: VisibilityInfo = {
    robotsTxt: robotsFound,
    robotsBlocksAi,
    sitemap: sitemapFound,
    noindex: visibilityNoindex,
    title: visibilityTitle,
    description: visibilityDescription,
  };
  ctx.checked.push("Search and AI visibility (robots.txt, sitemap, meta tags)");

  /* ---- email DNS records (SPF, DMARC) ----------------------------------- */

  const apex = registrableDomain(hostname);
  if (!isIpLiteral(hostname)) {
    const apexTxt = await dohTxtRecords(ctx, apex);
    const dmarcTxt = await dohTxtRecords(ctx, `_dmarc.${apex}`);
    if (apexTxt === null && dmarcTxt === null) {
      ctx.notChecked.push("Email DNS records (SPF, DMARC) (lookup failed)");
    } else {
      ctx.checked.push("Email DNS records (SPF, DMARC)");
      const hasSpf = (apexTxt ?? []).some((t) => /^v=spf1\b/i.test(t));
      const hasDmarc = (dmarcTxt ?? []).some((t) => /^v=DMARC1/i.test(t));
      if (!hasSpf) {
        add(
          {
            severity: "low",
            confidence: "high",
            category: "config",
            ruleId: "dns.missing_spf",
            message: `No SPF record found for ${apex}`,
            detail:
              "Add a TXT record starting with v=spf1 to limit who can send email in your name.",
          },
          page.finalUrl,
        );
      }
      if (!hasDmarc) {
        add(
          {
            severity: "low",
            confidence: "high",
            category: "config",
            ruleId: "dns.missing_dmarc",
            message: `No DMARC record found for ${apex}`,
            detail: `Add a TXT record at _dmarc.${apex} starting with v=DMARC1 to tell inboxes what to do with spoofed mail.`,
          },
          page.finalUrl,
        );
      }
    }
  }

  /* ---- domain registration expiry -------------------------------------- */

  if (!isIpLiteral(hostname)) {
    const expiry = await fetchDomainExpiry(ctx, apex);
    if (!expiry) {
      ctx.notChecked.push("Domain registration expiry (lookup failed)");
    } else {
      const daysLeft = Math.ceil((expiry.getTime() - now.getTime()) / 86_400_000);
      if (daysLeft <= 30) {
        add(
          {
            severity: daysLeft <= 0 ? "high" : "medium",
            confidence: "high",
            category: "config",
            ruleId: "domain.expiring",
            message:
              daysLeft <= 0
                ? "Domain registration has expired"
                : `Domain registration expires in ${daysLeft} day${daysLeft === 1 ? "" : "s"}`,
            detail: "Renew the domain before it lapses so visitors do not lose access.",
          },
          page.finalUrl,
        );
      }
      ctx.checked.push("Domain registration expiry");
    }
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
      ? supabaseDeep
        ? `${LEVEL_LABELS.none}. Public table access checked.`
        : `${LEVEL_LABELS.none}. Database rules not verified.`
      : LEVEL_LABELS[level];

  const keyChecksRan = bundleFailures === 0;
  const badge =
    level === "none" && keyChecksRan && !unverifiedBackend
      ? { text: `No exposed secrets found in passive scan - ${formatDate(now)}` }
      : null;

  const { score, grade } = scoreFindings(findings);
  const verdict =
    summary.critical > 0
      ? "Fix critical issues first"
      : summary.high > 0
        ? "Fix high issues before launch"
        : needsReview || coverageIncomplete
          ? "Review recommended"
          : score < 90
            ? "Review recommended"
            : unverifiedBackend
              ? "Connect to check database rules"
              : "Ready to launch";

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
    score,
    grade,
    verdict,
    visibility,
    requestsMade: ctx.used,
    scannedAt: now.toISOString(),
  };
}
