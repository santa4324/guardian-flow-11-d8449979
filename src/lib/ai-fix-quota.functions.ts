import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { isAdmin } from "./roles";
import { logError, logWarn } from "./observability";
import { isTimeoutError } from "./fetch-timeout";
import { entitlementFromRecords, type Entitlement, type Plan } from "./entitlement";

// Monthly AI auto-fix caps per pricing page.
// Free: 0 (AI auto-fix disabled). Starter: 20. Pro: 200. Team: legacy → 200.
export const AI_FIX_LIMIT: Record<Plan, number> = {
  free: 0,
  starter: 20,
  pro: 200,
  team: 200,
};

function firstOfMonthISO(d = new Date()): string {
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-01`;
}

export async function resolvePlan(
  supabase: any,
  userId: string,
  _claims: any,
): Promise<Plan> {
  return (await resolveEntitlement(supabase, userId, _claims)).plan;
}

/** Canonical entitlement resolver shared by UI, scans, MCP, and fixes. */
export async function resolveEntitlement(
  supabase: any,
  userId: string,
  _claims: any,
): Promise<Entitlement> {
  const admin = await isAdmin(supabase, userId);
  // Keep the complimentary owner entitlement aligned with the billing page
  // even when the migrated user_roles RPC is unavailable.
  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("email")
    .eq("id", userId)
    .maybeSingle();
  let authEmail: string | null = null;
  let authError: string | null = null;
  try {
    const { data: userData } = await (supabase as any).auth.admin.getUserById(userId);
    authEmail = userData?.user?.email ?? null;
  } catch (error) {
    authError = error instanceof Error ? error.message : String(error);
  }
  const { data, error: subscriptionError } = await supabase
    .from("subscriptions")
    .select("plan,status,current_period_end")
    .eq("user_id", userId)
    .maybeSingle();
  return entitlementFromRecords({
    userId,
    profileEmail: profile?.email,
    authEmail,
    lookupErrors: { profile: profileError?.message ?? null, auth: authError, subscription: subscriptionError?.message ?? null },
    ownerEmail: process.env.STACKSHIELD_OWNER_EMAIL ?? "uniquedecor208@gmail.com",
    admin,
    subscription: data,
  });
}

/**
 * Reserve one AI auto-fix slot for the current billing month.
 * Returns { ok: true } if reserved (and increments the counter), or
 * { ok: false, reason, plan, limit, used } if the quota is exhausted or the plan is Free.
 *
 * Uses the admin client for the atomic upsert/increment so the counter cannot
 * be tampered with under RLS; authorization has already been enforced by the
 * caller via requireSupabaseAuth.
 */
export async function reserveAiFix(
  supabase: any,
  userId: string,
  claims: any,
): Promise<
  | { ok: true; plan: Plan; limit: number; used: number; remaining: number }
  | { ok: false; reason: "plan_free" | "limit_reached" | "error"; plan: Plan; limit: number; used: number; error?: string }
> {
  const plan = await resolvePlan(supabase, userId, claims);
  const limit = AI_FIX_LIMIT[plan];

  if (limit <= 0) {
    return { ok: false, reason: "plan_free", plan, limit, used: 0 };
  }

  const period = firstOfMonthISO();
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

  const { data: row, error: readErr } = await supabaseAdmin
    .from("ai_fix_usage")
    .select("count")
    .eq("user_id", userId)
    .eq("period_start", period)
    .maybeSingle();
  if (readErr) return { ok: false, reason: "error", plan, limit, used: 0, error: readErr.message };

  const used = row?.count ?? 0;
  if (used >= limit) {
    return { ok: false, reason: "limit_reached", plan, limit, used };
  }

  const nextCount = used + 1;
  const { error: upErr } = await supabaseAdmin
    .from("ai_fix_usage")
    .upsert(
      { user_id: userId, period_start: period, count: nextCount, updated_at: new Date().toISOString() },
      { onConflict: "user_id,period_start" },
    );
  if (upErr) return { ok: false, reason: "error", plan, limit, used, error: upErr.message };

  return { ok: true, plan, limit, used: nextCount, remaining: limit - nextCount };
}

/**
 * Refund a previously reserved AI auto-fix slot. Call this when the downstream
 * action (GitHub/Supabase/Vercel API) fails so the user's monthly cap is not
 * consumed by attempts that never produced a successful fix. Best-effort:
 * errors are swallowed and logged so the caller's real error surfaces.
 */
export async function refundAiFix(userId: string): Promise<void> {
  try {
    const period = firstOfMonthISO();
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: row } = await supabaseAdmin
      .from("ai_fix_usage")
      .select("count")
      .eq("user_id", userId)
      .eq("period_start", period)
      .maybeSingle();
    const used = row?.count ?? 0;
    if (used <= 0) return;
    await supabaseAdmin
      .from("ai_fix_usage")
      .update({ count: used - 1, updated_at: new Date().toISOString() })
      .eq("user_id", userId)
      .eq("period_start", period);
  } catch (e) {
    console.warn("[ai-fix-quota] refund failed", e);
  }
}


export type AiFixReservation = { plan: Plan; limit: number; used: number; remaining: number };
export type AiFixDenial = {
  reason: "plan_free" | "limit_reached" | "error";
  plan: Plan;
  limit: number;
  used: number;
  error?: string;
};

/** Shared user-facing copy for a denied quota check. */
export function aiFixDeniedMessage(d: AiFixDenial): string {
  if (d.reason === "plan_free") {
    return "AI auto-fix is not included in the Free plan. Upgrade to Starter or Pro to enable auto-fixes.";
  }
  if (d.reason === "limit_reached") {
    return `You've reached your monthly AI auto-fix limit (${d.limit}/mo on ${d.plan}). Upgrade or wait for the next billing cycle.`;
  }
  return d.error ?? "AI auto-fix quota check failed.";
}

/**
 * Reserve a fix slot, run the downstream work, and GUARANTEE the slot is
 * refunded if that work throws (including a `FetchTimeoutError` from a hung
 * provider / upstream API) or returns a failure result.
 *
 * This is the only place fixes should be reserved. Call sites must not call
 * `refundAiFix` themselves — doing so would double-refund.
 */
export async function runWithAiFix<T>(
  context: { supabase: any; userId: string; claims: any },
  endpoint: string,
  opts: {
    run: (gate: AiFixReservation) => Promise<T>;
    onDenied: (denial: AiFixDenial) => T;
    onError: (error: unknown, timedOut: boolean) => T;
    /** Return true when a resolved result represents a failed fix. */
    isFailure: (result: T) => boolean;
  },
): Promise<T> {
  const gate = await reserveAiFix(context.supabase, context.userId, context.claims);
  if (!gate.ok) return opts.onDenied(gate);

  const reservation: AiFixReservation = {
    plan: gate.plan,
    limit: gate.limit,
    used: gate.used,
    remaining: gate.remaining,
  };

  let result: T;
  try {
    result = await opts.run(reservation);
  } catch (error) {
    const timedOut = isTimeoutError(error);
    await refundAiFix(context.userId);
    logError(
      { event: "ai_fix.refunded", endpoint, userId: context.userId, reason: timedOut ? "timeout" : "threw" },
      error,
      { plan: reservation.plan, limit: reservation.limit },
    );
    return opts.onError(error, timedOut);
  }

  if (opts.isFailure(result)) {
    await refundAiFix(context.userId);
    logWarn({ event: "ai_fix.refunded", endpoint, userId: context.userId, reason: "upstream_failure" });
  }
  return result;
}

// Client-callable: current plan + monthly AI auto-fix quota status.
export const getAiFixQuota = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const plan = await resolvePlan(context.supabase, context.userId, context.claims);
    const limit = AI_FIX_LIMIT[plan];
    const period = firstOfMonthISO();
    const { data } = await context.supabase
      .from("ai_fix_usage")
      .select("count")
      .eq("user_id", context.userId)
      .eq("period_start", period)
      .maybeSingle();
    const used = data?.count ?? 0;
    return {
      plan,
      limit,
      used,
      remaining: Math.max(0, limit - used),
      allowed: limit > 0,
      period_start: period,
    };
  });
