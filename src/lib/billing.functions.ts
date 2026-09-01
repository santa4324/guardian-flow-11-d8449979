import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { createIpRateLimitMiddleware, IP_BILLING_LIMIT, IP_BILLING_WINDOW_SECONDS } from "./rate-limit.server";
import { z } from "zod";
import { isAdmin } from "./roles";
import { logInfo, logWarn } from "./observability";

// Owner-only plan switcher. Regular users cannot change plans here — they must
// go through real checkout / cancellation. Only admin accounts (per
// public.user_roles) can freely switch plans for testing.
export const mockUpgrade = createServerFn({ method: "POST" })
  .middleware([
    requireSupabaseAuth,
    createIpRateLimitMiddleware("ip:billing", IP_BILLING_LIMIT, IP_BILLING_WINDOW_SECONDS),
  ])
  .inputValidator((input) =>
    z.object({ plan: z.enum(["free", "starter", "pro", "team"]) }).parse(input),
  )
  .handler(async ({ data, context }) => {
    if (!(await isAdmin(context.supabase, context.userId))) {
      logWarn(
        { event: "audit.plan.change_denied", endpoint: "mockUpgrade", userId: context.userId },
        { action: "plan_change", requestedPlan: data.plan, at: new Date().toISOString() },
      );
      return { ok: false as const, error: "Only the owner account can switch plans directly. Please upgrade or downgrade through checkout." };
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // When switching to free, cancel any active Polar subscription so the user
    // is not billed after the current period ends.
    if (data.plan === "free") {
      const { data: existing } = await supabaseAdmin
        .from("subscriptions")
        .select("polar_subscription_id,provider")
        .eq("user_id", context.userId)
        .maybeSingle();
      const subId = (existing as any)?.polar_subscription_id;
      if (subId && (existing as any)?.provider === "polar") {
        try {
          const { polarRevokeSubscription } = await import("./polar.server");
          await polarRevokeSubscription(subId);
          logInfo(
            { event: "audit.plan.polar_canceled", endpoint: "mockUpgrade", userId: context.userId },
            { polar_subscription_id: subId, at: new Date().toISOString() },
          );
        } catch (e: any) {
          // Log but don't block the plan change — Polar may have already canceled it.
          logWarn(
            { event: "audit.plan.polar_cancel_failed", endpoint: "mockUpgrade", userId: context.userId },
            { error: e?.message, at: new Date().toISOString() },
          );
        }
      }
    }

    const periodEnd = new Date();
    periodEnd.setMonth(periodEnd.getMonth() + 1);
    // Plan/status writes are service-role only (RLS blocks the user's own client).
    const { error } = await supabaseAdmin
      .from("subscriptions")
      .upsert({
        user_id: context.userId,
        plan: data.plan,
        status: data.plan === "free" ? "canceled" : "active",
        current_period_end: periodEnd.toISOString(),
      });
    if (error) {
      logWarn(
        { event: "audit.plan.change_failed", endpoint: "mockUpgrade", userId: context.userId },
        { action: "plan_change", requestedPlan: data.plan, at: new Date().toISOString() },
      );
      return { ok: false as const, error: error.message };
    }
    await supabaseAdmin.from("profiles").update({ plan: data.plan }).eq("id", context.userId);
    // Audit trail: admin-initiated plan change.
    logInfo(
      { event: "audit.plan.changed", endpoint: "mockUpgrade", userId: context.userId },
      {
        action: "plan_change",
        plan: data.plan,
        currentPeriodEnd: periodEnd.toISOString(),
        at: new Date().toISOString(),
      },
    );
    return { ok: true as const, plan: data.plan, current_period_end: periodEnd.toISOString() };
  });

export const isOwnerAccount = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    return { isOwner: await isAdmin(context.supabase, context.userId) };
  });

export const getMySubscription = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    if (await isAdmin(context.supabase, context.userId)) {
      return {
        plan: "pro",
        status: "active",
        current_period_end: null,
        stripe_customer_id: null,
        owner_comp: true,
      };
    }
    const { data } = await context.supabase
      .from("subscriptions")
      .select("plan,status,current_period_end,stripe_customer_id")
      .eq("user_id", context.userId)
      .maybeSingle();
    return data ?? { plan: "free", status: "active", current_period_end: null, stripe_customer_id: null };
  });
