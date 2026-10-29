/**
 * SSRF-safe outbound fetch for the public `/scan-instant` scanner.
 *
 * The scanner fetches URLs supplied by anonymous users, so the target must be
 * validated before every request AND on every redirect hop:
 *
 * - http/https only, ports 80 and 443 only
 * - no embedded credentials
 * - DNS is resolved and every answer is checked against loopback, RFC1918,
 *   link-local (incl. cloud metadata), CGNAT and IPv6 equivalents
 * - at most 3 redirects, a hard deadline, a response-size cap, no cookies
 *
 * LIMITATION: Cloudflare Workers' `fetch` cannot be pinned to a resolved IP, so
 * the validated address cannot literally be the connection target. Every
 * resolution is re-checked immediately before its request (including each
 * redirect), which narrows — but does not fully close — the DNS-rebinding
 * window. Closing it would require raw sockets (`cloudflare:sockets`).
 */

export class SsrfError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SsrfError";
  }
}

export const MAX_REDIRECTS = 3;
export const MAX_RESPONSE_BYTES = 2 * 1024 * 1024; // 2 MB
export const DEFAULT_TIMEOUT_MS = 10_000;
export const ALLOWED_PORTS = new Set([80, 443]);

const BLOCKED_TARGET_MESSAGE =
  "Request blocked: the target URL points to an internal, private or metadata address.";

/** Resolves a hostname to all of its A/AAAA answers. */
export type Resolver = (hostname: string) => Promise<string[]>;

/* -------------------------------------------------------------------------- */
/*  IP classification                                                         */
/* -------------------------------------------------------------------------- */

function parseIpv4(ip: string): [number, number, number, number] | null {
  const m = ip.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return null;
  const parts = m.slice(1).map(Number) as [number, number, number, number];
  if (parts.some((p) => p > 255)) return null;
  return parts;
}

/** True when an address must never be fetched. Non-IP input is treated as blocked. */
export function isBlockedIp(value: string): boolean {
  const ip = value
    .trim()
    .toLowerCase()
    .replace(/^\[|\]$/g, "");

  if (ip.includes(":")) return isBlockedIpv6(ip);

  const parts = parseIpv4(ip);
  if (!parts) return true; // fail closed on unparseable answers

  const [a, b, c] = parts;
  if (a === 0) return true; // 0.0.0.0/8 "this network"
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a === 127) return true; // loopback
  if (a === 169 && b === 254) return true; // link-local + cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return true; // IETF / TEST-NET-1
  if (a === 198 && (b === 18 || b === 19)) return true; // benchmarking
  if (a === 198 && b === 51 && c === 100) return true; // TEST-NET-2
  if (a === 203 && b === 0 && c === 113) return true; // TEST-NET-3
  if (a >= 224) return true; // multicast + reserved + broadcast

  return false;
}

function isBlockedIpv6(ip: string): boolean {
  if (ip === "::" || ip === "::1") return true;

  // IPv4-mapped / compatibility forms: ::ffff:127.0.0.1 or ::ffff:7f00:1
  const mapped = ip.match(/^::(?:ffff:)?(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/);
  if (mapped) return isBlockedIp(mapped[1]);
  if (/^::ffff:[0-9a-f]{1,4}:[0-9a-f]{1,4}$/.test(ip)) return true;

  // fc00::/7 unique-local, fe80::/10 link-local
  if (/^f[cd][0-9a-f]{0,2}:/.test(ip)) return true;
  if (/^fe[89ab][0-9a-f]?:/.test(ip)) return true;

  // AWS IPv6 metadata endpoint
  if (ip.startsWith("fd00:ec2:")) return true;

  return false;
}

export function isIpLiteral(hostname: string): boolean {
  return parseIpv4(hostname) !== null || hostname.includes(":");
}

function isBlockedHostname(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, "");
  return (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".internal") ||
    host.endsWith(".local") ||
    host === "metadata.google.internal"
  );
}

/* -------------------------------------------------------------------------- */
/*  DNS resolution                                                            */
/* -------------------------------------------------------------------------- */

/** DNS-over-HTTPS resolver (works in Workers, where `node:dns` does not exist). */
async function dohQuery(hostname: string, type: "A" | "AAAA"): Promise<string[]> {
  const res = await fetch(
    `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(hostname)}&type=${type}`,
    { headers: { accept: "application/dns-json" } },
  );
  if (!res.ok) return [];
  const data = (await res.json()) as { Answer?: Array<{ type: number; data: string }> };
  return (data.Answer ?? [])
    .filter((a) => a.type === 1 || a.type === 28)
    .map((a) => a.data)
    .filter((d): d is string => typeof d === "string");
}

export const defaultResolver: Resolver = async (hostname) => {
  const [v4, v6] = await Promise.all([dohQuery(hostname, "A"), dohQuery(hostname, "AAAA")]);
  return [...v4, ...v6];
};

/* -------------------------------------------------------------------------- */
/*  URL validation                                                            */
/* -------------------------------------------------------------------------- */

/**
 * Validate a user-supplied URL. Throws `SsrfError` when it must not be fetched.
 * Resolves DNS for hostnames and rejects if *any* answer points somewhere
 * internal.
 */
export async function validateTargetUrl(rawUrl: string, resolver?: Resolver): Promise<URL> {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new SsrfError("Please enter a valid URL, including http:// or https://.");
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new SsrfError("Only http and https URLs can be scanned.");
  }
  if (url.username || url.password) {
    throw new SsrfError("URLs with embedded credentials are not allowed.");
  }

  const port = url.port ? Number(url.port) : url.protocol === "https:" ? 443 : 80;
  if (!ALLOWED_PORTS.has(port)) {
    throw new SsrfError("Only ports 80 and 443 can be scanned.");
  }

  const hostname = url.hostname.replace(/^\[|\]$/g, "");
  if (!hostname) throw new SsrfError("Please enter a valid URL, including http:// or https://.");
  if (isBlockedHostname(hostname)) throw new SsrfError(BLOCKED_TARGET_MESSAGE);

  if (isIpLiteral(hostname)) {
    if (isBlockedIp(hostname)) throw new SsrfError(BLOCKED_TARGET_MESSAGE);
    return url;
  }

  const resolve = resolver ?? defaultResolver;
  let addresses: string[];
  try {
    addresses = await resolve(hostname);
  } catch {
    throw new SsrfError(`Could not resolve ${hostname}.`);
  }
  if (addresses.length === 0) throw new SsrfError(`Could not resolve ${hostname}.`);
  if (addresses.some(isBlockedIp)) throw new SsrfError(BLOCKED_TARGET_MESSAGE);

  return url;
}

/* -------------------------------------------------------------------------- */
/*  Passive fetch                                                             */
/* -------------------------------------------------------------------------- */

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

async function readCappedText(res: Response, maxBytes: number): Promise<string> {
  if (!res.body) return "";
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      const remaining = maxBytes - total;
      if (remaining <= 0) break;
      const chunk = value.byteLength > remaining ? value.subarray(0, remaining) : value;
      chunks.push(chunk);
      total += chunk.byteLength;
      if (total >= maxBytes) break;
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }

  const buf = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    buf.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(buf);
}

export type PassiveFetchOptions = {
  resolver?: Resolver;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  maxBytes?: number;
  /** Extra request headers (e.g. a fake `Origin` for the CORS probe). */
  headers?: Record<string, string>;
};

export type PassiveFetchResult = {
  html: string;
  headers: Record<string, string>;
  setCookie: string[];
  finalUrl: string;
  status: number;
  /** Outbound requests actually made, including redirect hops. */
  requests: number;
};

/**
 * Fetch a public page passively: read-only GET, no credentials, no cookies,
 * every hop validated. Throws `SsrfError` on a blocked or failed target.
 */
export async function fetchPublicPage(
  rawUrl: string,
  options: PassiveFetchOptions = {},
): Promise<PassiveFetchResult> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxBytes = options.maxBytes ?? MAX_RESPONSE_BYTES;
  const deadline = Date.now() + timeoutMs;

  let current = rawUrl;
  let requests = 0;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    const url = await validateTargetUrl(current, options.resolver);

    const remaining = deadline - Date.now();
    if (remaining <= 0) throw new SsrfError("The target did not respond in time.");

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), remaining);
    let res: Response;
    requests += 1;
    try {
      res = await fetchImpl(url.toString(), {
        method: "GET",
        redirect: "manual",
        credentials: "omit",
        headers: {
          accept: "text/html,application/xhtml+xml",
          "user-agent": "StackShieldScanner/1.0 (+https://stackshield.org/scan-instant)",
          ...options.headers,
        },
        signal: controller.signal,
      });
    } catch (e) {
      if ((e as { name?: string })?.name === "AbortError") {
        throw new SsrfError("The target did not respond in time.");
      }
      throw new SsrfError(`Could not fetch ${url.hostname}.`);
    } finally {
      clearTimeout(timer);
    }

    if (REDIRECT_STATUSES.has(res.status)) {
      const location = res.headers.get("location");
      if (!location) throw new SsrfError("The target returned a redirect with no location.");
      if (hop === MAX_REDIRECTS) throw new SsrfError("Too many redirects (max 3).");
      try {
        current = new URL(location, url).toString();
      } catch {
        throw new SsrfError("The target returned an invalid redirect location.");
      }
      continue;
    }

    const headers: Record<string, string> = {};
    res.headers.forEach((value, key) => {
      headers[key.toLowerCase()] = value;
    });

    return {
      html: await readCappedText(res, maxBytes),
      headers,
      setCookie: typeof res.headers.getSetCookie === "function" ? res.headers.getSetCookie() : [],
      finalUrl: url.toString(),
      status: res.status,
      requests,
    };
  }

  throw new SsrfError("Too many redirects (max 3).");
}
