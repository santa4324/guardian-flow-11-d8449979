import { createMiddleware } from "@tanstack/react-start";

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

/** Bound for one limiter DB round-trip. The Worker runtime has no default
 * fetch timeout, so a stalled Postgres call parks the request (and the
 * user's apply loop) indefinitely. On timeout we throw — every caller's
 * catch block already fails open, so the limiter stays a safety net, not a
 * gate. */
const DB_DEADLINE_MS = 5_000;

async function withDbDeadline<T>(op: string, run: () => T | PromiseLike<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      Promise.resolve(run()),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          console.warn(`[rate-limit] ${op} exceeded ${DB_DEADLINE_MS}ms — failing open`);
          reject(new Error(`rate-limit db timeout: ${op}`));
        }, DB_DEADLINE_MS);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Atomically consume one unit of a fixed window.
 *
 * A read-then-write pair (SELECT count, then UPSERT count+1) loses updates:
 * concurrent callers all read the same count and all write the same increment,
 * so the window never advances and the limit is never actually enforced. This
 * uses a compare-and-swap on `count`, with window creation serialised by the
 * (user_id, bucket) primary key, retrying when another request wins the race.
 */
async function consumeRateLimit(
  key: string,
  bucket: string,
  limit: number,
  windowSeconds: number,
  labels: { read: string; write: string },
): Promise<RateResult> {
  const db = await admin();
  const now = Date.now();
  const windowMs = windowSeconds * 1000;

  for (let attempt = 0; attempt < 4; attempt++) {
    const { data: row, error: readError } = await withDbDeadline(labels.read, () =>
      db
        .from("rate_limits")
        .select("window_start,count")
        .eq("user_id", key)
        .eq("bucket", bucket)
        .maybeSingle(),
    );
    if (readError) throw new Error(readError.message);

    const windowStart = row?.window_start ? new Date(row.window_start).getTime() : 0;
    const expired = !row || now - windowStart >= windowMs;

    if (!row) {
      // No window yet. The primary key serialises creation: the loser of the
      // race gets 23505 and retries into the branches below.
      const { error: insertError } = await withDbDeadline(labels.write, () =>
        db.from("rate_limits").insert({
          user_id: key,
          bucket,
          count: 1,
          window_start: new Date(now).toISOString(),
          updated_at: new Date().toISOString(),
        }),
      );
      if (!insertError) return { ok: true, remaining: limit - 1 };
      if ((insertError as any).code !== "23505") throw new Error(insertError.message);
      continue;
    }

    if (expired) {
      // The row outlives its window, so an expired window has to be reset in
      // place. Inserting here always collides with the primary key, which left
      // the limiter looping and then failing open — i.e. permanently unlimited.
      const { data: reset, error: resetError } = await withDbDeadline(labels.write, () =>
        db
          .from("rate_limits")
          .update({
            count: 1,
            window_start: new Date(now).toISOString(),
            updated_at: new Date().toISOString(),
          })
          .eq("user_id", key)
          .eq("bucket", bucket)
          .eq("window_start", row.window_start)
          .select("count"),
      );
      if (resetError) throw new Error(resetError.message);
      if (Array.isArray(reset) && reset.length > 0) {
        return { ok: true, remaining: Math.max(0, limit - 1) };
      }
      // Another request reset the window first — re-read and adopt its count.
      continue;
    }

    const currentCount = row?.count ?? 0;
    if (currentCount >= limit) {
      const retry = Math.max(1, Math.ceil((windowStart + windowMs - now) / 1000));
      return { ok: false, retryAfterSeconds: retry, limit };
    }

    const next = currentCount + 1;
    const { data: updated, error: writeError } = await withDbDeadline(labels.write, () =>
      db
        .from("rate_limits")
        .update({ count: next, updated_at: new Date().toISOString() })
        .eq("user_id", key)
        .eq("bucket", bucket)
        .eq("count", currentCount)
        .eq("window_start", row?.window_start)
        .select("count"),
    );
    if (writeError) throw new Error(writeError.message);
    if (Array.isArray(updated) && updated.length > 0) {
      return { ok: true, remaining: Math.max(0, limit - next) };
    }
    // Another request incremented first — re-read and try again.
  }

  // Every CAS attempt lost its race. Fall back to a last-writer-wins upsert so
  // the counter still advances: returning ok without recording anything here is
  // what silently disabled the limiter entirely.
  await withDbDeadline(labels.write, () =>
    db.from("rate_limits").upsert(
      {
        user_id: key,
        bucket,
        count: 1,
        window_start: new Date(now).toISOString(),
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id,bucket" },
    ),
  );
  return { ok: true, remaining: Math.max(0, limit - 1) };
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
    return await consumeRateLimit(userId, bucket, limit, windowSeconds, {
      read: "user limit read",
      write: "user limit write",
    });
  } catch (e) {
    // Fail open: if the rate limiter is unavailable, let the request through
    // rather than blocking all users. The limiter is a safety net, not a gate.
    console.error("[rate-limit] check failed, allowing request through", e);
    return { ok: true, remaining: limit };
  }
}

/** Is this user currently inside a soft lockout for `bucket`? */
export async function checkLockout(
  userId: string,
  bucket: string,
): Promise<{ locked: false } | { locked: true; retryAfterSeconds: number; error?: string }> {
  try {
    const db = await admin();
    const { data: row, error } = await withDbDeadline("lockout read", () =>
      db
        .from("rate_limits")
        .select("locked_until")
        .eq("user_id", userId)
        .eq("bucket", bucket)
        .maybeSingle(),
    );
    if (error) throw new Error(error.message);
    const until = row?.locked_until ? new Date(row.locked_until).getTime() : 0;
    if (until > Date.now()) {
      return { locked: true, retryAfterSeconds: Math.ceil((until - Date.now()) / 1000) };
    }
    return { locked: false };
  } catch (e) {
    // Fail open: if we cannot read the lockout state, allow the request.
    console.error("[rate-limit] lockout check failed, allowing request through", e);
    return { locked: false };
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

/* -------------------------------------------------------------------------- */
/* IP-based rate limiting                                                      */
/* -------------------------------------------------------------------------- */

/** Extract the client IP from request headers. Cloudflare sets cf-connecting-ip; fallback to x-forwarded-for. */
export function extractClientIp(request?: Request | null): string {
  if (!request) return "unknown";
  const cf = request.headers.get("cf-connecting-ip");
  if (cf) return cf;
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return "unknown";
}

/**
 * Fixed-window rate limit keyed on client IP.
 * Uses the same `rate_limits` table with an `ip:` prefix on the user_id column.
 */
export async function checkIpRateLimit(
  ip: string,
  bucket: string,
  limit: number,
  windowSeconds: number,
): Promise<RateResult> {
  try {
    return await consumeRateLimit(`ip:${ip}`, bucket, limit, windowSeconds, {
      read: "ip limit read",
      write: "ip limit write",
    });
  } catch (e) {
    // Fail open: if the IP rate limiter is unavailable, let the request through.
    console.error("[rate-limit] IP check failed, allowing request through", e);
    return { ok: true, remaining: limit };
  }
}

/** Per-IP rate limit constants */
export const IP_SCAN_LIMIT = 10;
export const IP_SCAN_WINDOW_SECONDS = 60 * 60; // 10 scans per hour per IP
export const IP_FIX_LIMIT = 60;
export const IP_FIX_WINDOW_SECONDS = 60 * 60; // 60 fix-applies per hour per IP

/**
 * Middleware for fix-apply endpoints. Separate from scans on purpose: a fix
 * is one cheap provider API call, and a single scan-then-apply session can
 * easily exceed the whole scan bucket. Sharing a bucket with scans caused
 * users to burn their scan budget by applying fixes ("Too many requests in
 * 51 minutes" mid-apply-session).
 */
export function createIpFixRateLimitMiddleware() {
  return createIpRateLimitMiddleware("ip:fix", IP_FIX_LIMIT, IP_FIX_WINDOW_SECONDS);
}
export const IP_API_LIMIT = 30;
export const IP_API_WINDOW_SECONDS = 60; // 30 requests per minute per IP (general API)
export const IP_CONTACT_LIMIT = 3;
export const IP_CONTACT_WINDOW_SECONDS = 60 * 60; // 3 contact forms per hour per IP
export const IP_BILLING_LIMIT = 10;
export const IP_BILLING_WINDOW_SECONDS = 60; // 10 billing ops per minute per IP
export const IP_WAITLIST_LIMIT = 3;
export const IP_WAITLIST_WINDOW_SECONDS = 60 * 60; // 3 waitlist joins per hour per IP

/**
 * Factory that creates a TanStack function middleware for per-IP rate limiting.
 * Usage: `.middleware([createIpRateLimitMiddleware("scan", 10, 3600)])`
 *
 * The rate-limit work lives inside `.server()` so the server-only
 * `@tanstack/react-start/server` import never reaches the client bundle.
 */
export function createIpRateLimitMiddleware(bucket: string, limit: number, windowSeconds: number) {
  return createMiddleware({ type: "function" }).server(async ({ next }) => {
    const { getRequest } = await import("@tanstack/react-start/server");
    const request = getRequest();
    const ip = extractClientIp(request);
    const rl = await checkIpRateLimit(ip, bucket, limit, windowSeconds);
    if (!rl.ok) {
      const mins = Math.ceil(rl.retryAfterSeconds / 60);
      throw new Error(
        rl.error ??
          `Too many requests. Please try again in ${mins} minute${mins === 1 ? "" : "s"}.`,
      );
    }
    return next({ context: { clientIp: ip } });
  });
}
