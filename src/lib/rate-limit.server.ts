/**
 * Ad-hoc per-user throttling.
 *
 * There is no shared rate-limiting primitive in the backend, so this uses a
 * small `public.rate_limits` table written with the service-role client.
 * Tradeoff: it is a fixed-window counter (not a token bucket) and a burst of
 * simultaneous requests can slip a couple of extra calls through, since the
 * read + write is not a single atomic statement.
 *
 * Buckets:
 *   scan:<surface>  — fixed window counter (max N per window)
 *   byok:validate   — consecutive-failure counter with a soft lockout
 */

export type RateResult =
  | { ok: true; remaining: number }
  | { ok: false; retryAfterSeconds: number; limit: number; error?: string };

/** Message used when the limiter itself is unavailable — we fail closed. */
export const RATE_LIMITER_UNAVAILABLE =
  "Rate limiting is temporarily unavailable, so this request was blocked. Please try again in a minute.";

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

/**
 * Fixed-window rate limit. Returns ok:false once `limit` calls have been made
 * inside the current `windowSeconds` window.
 */
export async function checkRateLimit(
  userId: string,
  bucket: string,
  limit: number,
  windowSeconds: number,
): Promise<RateResult> {
  try {
    const db = await admin();
    const now = Date.now();
    const { data: row, error: readError } = await db
      .from("rate_limits")
      .select("window_start,count")
      .eq("user_id", userId)
      .eq("bucket", bucket)
      .maybeSingle();
    if (readError) throw new Error(readError.message);

    const windowStart = row?.window_start ? new Date(row.window_start).getTime() : 0;
    const expired = !row || now - windowStart >= windowSeconds * 1000;
    const count = expired ? 0 : (row?.count ?? 0);

    if (count >= limit) {
      const retry = Math.max(1, Math.ceil((windowStart + windowSeconds * 1000 - now) / 1000));
      return { ok: false, retryAfterSeconds: retry, limit };
    }

    const { error: writeError } = await db.from("rate_limits").upsert(
      {
        user_id: userId,
        bucket,
        count: count + 1,
        window_start: new Date(expired ? now : windowStart).toISOString(),
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id,bucket" },
    );
    // If we cannot record the call we cannot enforce the limit — fail closed.
    if (writeError) throw new Error(writeError.message);

    return { ok: true, remaining: limit - (count + 1) };
  } catch (e) {
    // Fail closed: an unusable limiter must block, not wave requests through.
    console.error("[rate-limit] check failed, blocking request", e);
    return { ok: false, retryAfterSeconds: 60, limit, error: RATE_LIMITER_UNAVAILABLE };
  }
}

/** Is this user currently inside a soft lockout for `bucket`? */
export async function checkLockout(
  userId: string,
  bucket: string,
): Promise<
  { locked: false } | { locked: true; retryAfterSeconds: number; error?: string }
> {
  try {
    const db = await admin();
    const { data: row, error } = await db
      .from("rate_limits")
      .select("locked_until")
      .eq("user_id", userId)
      .eq("bucket", bucket)
      .maybeSingle();
    if (error) throw new Error(error.message);
    const until = row?.locked_until ? new Date(row.locked_until).getTime() : 0;
    if (until > Date.now()) {
      return { locked: true, retryAfterSeconds: Math.ceil((until - Date.now()) / 1000) };
    }
    return { locked: false };
  } catch (e) {
    // Fail closed: if we cannot read the lockout state, treat it as locked.
    console.error("[rate-limit] lockout check failed, blocking request", e);
    return { locked: true, retryAfterSeconds: 60, error: RATE_LIMITER_UNAVAILABLE };
  }
}

/**
 * Record a failed attempt. After `maxFailures` consecutive failures the bucket
 * is locked for `lockoutSeconds`.
 */
export async function recordFailure(
  userId: string,
  bucket: string,
  maxFailures: number,
  lockoutSeconds: number,
): Promise<void> {
  try {
    const db = await admin();
    const { data: row } = await db
      .from("rate_limits")
      .select("count")
      .eq("user_id", userId)
      .eq("bucket", bucket)
      .maybeSingle();
    const next = (row?.count ?? 0) + 1;
    await db.from("rate_limits").upsert(
      {
        user_id: userId,
        bucket,
        count: next,
        window_start: new Date().toISOString(),
        locked_until:
          next >= maxFailures ? new Date(Date.now() + lockoutSeconds * 1000).toISOString() : null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id,bucket" },
    );
  } catch (e) {
    console.warn("[rate-limit] recordFailure failed", e);
  }
}

/** Clear the consecutive-failure counter and any lockout after a success. */
export async function clearFailures(userId: string, bucket: string): Promise<void> {
  try {
    const db = await admin();
    await db.from("rate_limits").upsert(
      {
        user_id: userId,
        bucket,
        count: 0,
        window_start: new Date().toISOString(),
        locked_until: null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id,bucket" },
    );
  } catch (e) {
    console.warn("[rate-limit] clearFailures failed", e);
  }
}

export const SCAN_LIMIT = 20;
export const SCAN_WINDOW_SECONDS = 60 * 60;
export const BYOK_MAX_FAILURES = 5;
export const BYOK_LOCKOUT_SECONDS = 10 * 60;

export function scanLimitMessage(retryAfterSeconds: number): string {
  const mins = Math.ceil(retryAfterSeconds / 60);
  return `Scan rate limit reached (${SCAN_LIMIT} scans per hour). Try again in ${mins} minute${mins === 1 ? "" : "s"}.`;
}
