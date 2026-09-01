import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { logInfo, logWarn } from "./observability";
import { checkIpRateLimit, extractClientIp, IP_WAITLIST_LIMIT, IP_WAITLIST_WINDOW_SECONDS } from "./rate-limit.server";
import { getRequest } from "@tanstack/react-start/server";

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
    // Rate limit: 5 waitlist joins per email per hour
    // Uses the email hash as a pseudo-user-id since this is a public endpoint
    try {
      const { checkRateLimit } = await import("./rate-limit.server");
      const emailHash = data.email.slice(0, 8); // Use first 8 chars as pseudo-id
      const rl = await checkRateLimit(emailHash, "waitlist:join", 5, 3600);
      if (!rl.ok) {
        return { ok: false as const, error: "Too many requests. Please try again later." };
      }
    } catch {
      // If rate limiting is unavailable, proceed (fail open for waitlist)
    }

    // Per-IP rate limit: 3 waitlist joins per hour per IP
    try {
      const ip = extractClientIp(getRequest());
      const ipRl = await checkIpRateLimit(ip, "ip:waitlist", IP_WAITLIST_LIMIT, IP_WAITLIST_WINDOW_SECONDS);
      if (!ipRl.ok) {
        return { ok: false as const, error: "Too many requests from your network. Please try again later." };
      }
    } catch {
      // If IP rate limiting is unavailable, proceed (fail open for waitlist)
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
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
