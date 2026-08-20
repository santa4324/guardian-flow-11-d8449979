import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { logInfo, logWarn } from "./observability";

/**
 * Hard beta cap.
 *
 * IMPORTANT: this constant is only used for *display* and for the pre-flight
 * check that decides whether to render the signup form or the waitlist. The
 * authoritative enforcement lives in the database, inside
 * `public.handle_new_user()`, which raises `signup_cap_reached` when the
 * profiles count is already at the cap. That trigger fires on EVERY
 * auth.users insert, so it cannot be bypassed by calling
 * `supabase.auth.signUp` directly from a console, a script, or curl.
 */
export const SIGNUP_USER_CAP = 100;

/**
 * Fixed UTC cutoff: only accounts created at/after this instant count toward the
 * cap, so pre-existing test/admin accounts don't consume beta spots.
 * MUST stay identical to the constant inside `public.handle_new_user()`.
 */
export const SIGNUP_CAP_CUTOFF = "2026-08-06T11:43:00Z";

/** Raised by the DB trigger; surfaced to the client as a Postgres error string. */
export const CAP_ERROR_MARKER = "signup_cap_reached";

/** True when an auth error came from the database-level signup cap. */
export function isSignupCapError(message: string | undefined | null): boolean {
  if (!message) return false;
  const m = message.toLowerCase();
  return (
    m.includes(CAP_ERROR_MARKER) ||
    // Supabase wraps trigger failures in a generic message for the auth endpoint.
    m.includes("database error saving new user")
  );
}

export type SignupCapacity = {
  total: number;
  cap: number;
  remaining: number;
  full: boolean;
};

/**
 * Public: how many accounts count against the cap.
 *
 * Counts rows in `public.profiles` created at/after SIGNUP_CAP_CUTOFF, which
 * gets exactly one row per auth user via the `on_auth_user_created` trigger —
 * the same filtered count the DB cap uses.
 * Read with the admin client because `profiles` is owner-scoped under RLS.
 */
export const getSignupCapacity = createServerFn({ method: "GET" }).handler(
  async (): Promise<SignupCapacity> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { count, error } = await supabaseAdmin
      .from("profiles")
      .select("id", { count: "exact", head: true })
      .gte("created_at", SIGNUP_CAP_CUTOFF);

    if (error) {
      // Fail OPEN for the UI only: the database still rejects account #101, so
      // a transient count failure must not lock out legitimate signups.
      logWarn({ event: "signup.capacity.read_failed", endpoint: "/signup" }, { error: error.message });
      return { total: 0, cap: SIGNUP_USER_CAP, remaining: SIGNUP_USER_CAP, full: false };
    }

    const total = count ?? 0;
    const remaining = Math.max(0, SIGNUP_USER_CAP - total);
    return { total, cap: SIGNUP_USER_CAP, remaining, full: total >= SIGNUP_USER_CAP };
  },
);

/** Waitlist throttle: 5 joins per hour per client IP. */
const WAITLIST_LIMIT = 5;
const WAITLIST_WINDOW_SECONDS = 60 * 60;

/** Public: add an email to the beta waitlist. Idempotent per address. */
export const joinWaitlist = createServerFn({ method: "POST" })
  .inputValidator((input) =>
    z
      .object({
        email: z.string().trim().toLowerCase().email().max(255),
        source: z.string().trim().max(63).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // Anonymous endpoint, so throttle by client IP using a fixed-window counter.
    let ip = "unknown";
    try {
      const { getRequestIP } = await import("@tanstack/react-start/server");
      ip = getRequestIP({ xForwardedFor: true }) ?? "unknown";
    } catch {
      ip = "unknown";
    }

    try {
      const now = Date.now();
      const { data: row, error: readError } = await supabaseAdmin
        .from("anon_rate_limits")
        .select("window_start,count")
        .eq("scope", "waitlist:join")
        .eq("key", ip)
        .maybeSingle();
      if (readError) throw new Error(readError.message);

      const windowStart = row?.window_start ? new Date(row.window_start).getTime() : 0;
      const expired = !row || now - windowStart >= WAITLIST_WINDOW_SECONDS * 1000;
      const count = expired ? 0 : (row?.count ?? 0);

      if (count >= WAITLIST_LIMIT) {
        const retryMins = Math.max(
          1,
          Math.ceil((windowStart + WAITLIST_WINDOW_SECONDS * 1000 - now) / 60000),
        );
        logWarn({ event: "signup.waitlist.rate_limited", endpoint: "/signup" }, { retryMins });
        return {
          ok: false as const,
          error: `Too many requests. Please try again in ${retryMins} minute${retryMins === 1 ? "" : "s"}.`,
        };
      }

      const { error: writeError } = await supabaseAdmin.from("anon_rate_limits").upsert(
        {
          scope: "waitlist:join",
          key: ip,
          count: count + 1,
          window_start: new Date(expired ? now : windowStart).toISOString(),
          updated_at: new Date().toISOString(),
        },
        { onConflict: "scope,key" },
      );
      if (writeError) throw new Error(writeError.message);
    } catch (e) {
      // Fail closed: without a working counter we cannot enforce the limit.
      logWarn(
        { event: "signup.waitlist.rate_limit_unavailable", endpoint: "/signup" },
        { error: e instanceof Error ? e.message : String(e) },
      );
      return {
        ok: false as const,
        error: "Could not process your request right now. Please try again in a minute.",
      };
    }

    const { error } = await supabaseAdmin
      .from("waitlist")
      .insert({ email: data.email, source: data.source ?? "signup_page" });

    // 23505 = unique violation -> already on the list, which is a success here.
    if (error && error.code !== "23505") {
      logWarn(
        { event: "signup.waitlist.insert_failed", endpoint: "/signup" },
        { error: error.message },
      );
      return { ok: false as const, error: "Could not save your email. Please try again." };
    }

    logInfo(
      { event: "signup.waitlist.joined", endpoint: "/signup" },
      { emailDomain: data.email.split("@")[1] ?? null },
    );
    return { ok: true as const };
  });

