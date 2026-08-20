/**
 * Shared outbound-request timeout helper.
 *
 * WHY: the Worker runtime has no per-fetch default timeout. An `await fetch()`
 * against a hung third party stays open until the whole invocation is killed by
 * the platform, which means the handler never reaches its catch block — so
 * `withOpLog` logs nothing and AI-fix quota refunds never run. Every outbound
 * call must therefore carry an explicit AbortController deadline.
 *
 * Browser-safe: console + Web APIs only, so it can be imported at module scope
 * of *.functions.ts files.
 */

/* ------------------------------------------------------------------ */
/*  SSRF protection — block requests to internal/private IPs            */
/* ------------------------------------------------------------------ */

/**
 * Returns true if the URL points to a private/internal network.
 * Blocks: localhost, loopback, link-local, RFC1918, cloud metadata endpoints.
 */
function isInternalUrl(urlStr: string): boolean {
  try {
    const url = new URL(urlStr);
    const hostname = url.hostname.toLowerCase();

    // Block localhost variants
    if (
      hostname === "localhost" ||
      hostname === "127.0.0.1" ||
      hostname === "[::1]" ||
      hostname === "0.0.0.0"
    ) {
      return true;
    }

    // Block cloud metadata endpoints (AWS, GCP, Azure, etc.)
    if (
      hostname === "169.254.169.254" ||
      hostname === "metadata.google.internal" ||
      hostname === "169.254.170.2" || // Azure
      hostname === "fd00::ec2" // AWS IPv6
    ) {
      return true;
    }

    // Block RFC1918 private ranges
    const ipMatch = hostname.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
    if (ipMatch) {
      const [, a, b] = ipMatch.map(Number);
      if (a === 10) return true; // 10.0.0.0/8
      if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
      if (a === 192 && b === 168) return true; // 192.168.0.0/16
      if (a === 169 && b === 254) return true; // 169.254.0.0/16 (link-local)
    }

    // Block non-HTTP/HTTPS protocols
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      return true;
    }

    return false;
  } catch {
    // Invalid URL — block it
    return true;
  }
}

/** Throw if the URL targets an internal network. */
function assertNotInternal(url: string): void {
  if (isInternalUrl(url)) {
    throw new Error("Request blocked: target URL points to an internal or private network.");
  }
}

export class FetchTimeoutError extends Error {
  readonly timeoutMs: number;
  readonly label: string;
  constructor(label: string, timeoutMs: number) {
    super(`${label} did not respond within ${Math.round(timeoutMs / 1000)}s. Please try again.`);
    this.name = "FetchTimeoutError";
    this.timeoutMs = timeoutMs;
    this.label = label;
  }
}

/** True when an error came from a fetch deadline (ours or the runtime's abort). */
export function isTimeoutError(e: unknown): boolean {
  return (
    e instanceof FetchTimeoutError ||
    (typeof e === "object" && e !== null && (e as { name?: string }).name === "AbortError")
  );
}

/**
 * Sensible per-endpoint deadlines. Reads are shorter than writes because a
 * timed-out write is ambiguous (it may have landed), so we give those more room.
 */
export const TIMEOUT_MS = {
  /** Supabase Management API SQL execution — can run real queries. */
  supabaseManagement: 15_000,
  /** api.github.com JSON reads (repo metadata, trees, contents). */
  github: 12_000,
  /** api.github.com writes (refs, PRs, contents PUT/DELETE, protection). */
  githubWrite: 15_000,
  /** api.vercel.com reads (env list, deployments, project lookup). */
  vercel: 10_000,
  /** api.vercel.com writes (env delete/patch, deployment delete). */
  vercelWrite: 15_000,
  /** Live header audit against the customer's own production URL. */
  headerAudit: 8_000,
  /** api.polar.sh reads and writes — user is waiting on a redirect. */
  polar: 10_000,
} as const;

/**
 * `fetch` with a hard deadline. Throws `FetchTimeoutError` on expiry so callers
 * (and `withOpLog`) see a clean, typed, loggable failure instead of the
 * invocation dying mid-handler.
 */
export async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  ms: number = 10_000,
  label = "The upstream service",
): Promise<Response> {
  // SSRF protection: block requests to internal/private networks
  assertNotInternal(url);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (e) {
    if (isTimeoutError(e)) throw new FetchTimeoutError(label, ms);
    throw e;
  } finally {
    clearTimeout(timer);
  }
}
