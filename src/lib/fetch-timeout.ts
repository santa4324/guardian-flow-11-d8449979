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
