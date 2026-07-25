import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { isAdmin } from "./roles";

export type Plan = "free" | "starter" | "pro" | "team";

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
  if (await isAdmin(supabase, userId)) return "pro";
  const { data } = await supabase
    .from("subscriptions")
    .select("plan,status,current_period_end")
    .eq("user_id", userId)
    .maybeSingle();
  if (!data) return "free";
  if (data.status !== "active") return "free";
  if (data.current_period_end && new Date(data.current_period_end) < new Date()) return "free";
  const plan = (data.plan as Plan) ?? "free";
  return plan;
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
