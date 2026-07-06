import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

const OWNER_EMAIL = "uniquedecor208@gmail.com";

export const startPaypalCheckout = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z
      .object({
        plan: z.enum(["starter", "pro", "team"]),
        origin: z.string().url(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { planIdFor, paypalCreateSubscription } = await import("./paypal.server");
    const planId = planIdFor(data.plan);
    if (!planId) {
      return { ok: false as const, error: `PayPal plan for "${data.plan}" is not configured yet.` };
    }
    const email = (context.claims as any)?.email as string | undefined;
    try {
      const { id, approveUrl } = await paypalCreateSubscription({
        planId,
        userId: context.userId,
        email,
        returnUrl: `${data.origin}/billing?paypal=success&sub={sub_id}`.replace("{sub_id}", ""),
        cancelUrl: `${data.origin}/billing?paypal=cancel`,
      });
      return { ok: true as const, subscriptionId: id, approveUrl };
    } catch (e: any) {
      return { ok: false as const, error: e?.message ?? "Failed to start PayPal checkout." };
    }
  });

// Called after the user returns from PayPal approval to sync subscription state.
export const syncPaypalSubscription = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ subscriptionId: z.string().min(3) }).parse(input))
  .handler(async ({ data, context }) => {
    const { paypalGetSubscription, planKeyFromPlanId } = await import("./paypal.server");
    try {
      const sub = await paypalGetSubscription(data.subscriptionId);
      const planKey = planKeyFromPlanId(sub?.plan_id);
      if (!planKey) return { ok: false as const, error: "Unknown PayPal plan_id." };
      const status = String(sub?.status ?? "").toLowerCase(); // active, approval_pending, cancelled, expired, suspended
      const isActive = status === "active";
      const periodEnd = sub?.billing_info?.next_billing_time ?? null;

      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      await supabaseAdmin.from("subscriptions").upsert({
        user_id: context.userId,
        plan: isActive ? planKey : "free",
        status: isActive ? "active" : status,
        provider: "paypal",
        paypal_subscription_id: data.subscriptionId,
        current_period_end: periodEnd,
      });
      await supabaseAdmin
        .from("profiles")
        .update({ plan: isActive ? planKey : "free" })
        .eq("id", context.userId);

      return { ok: true as const, status, plan: isActive ? planKey : "free" };
    } catch (e: any) {
      return { ok: false as const, error: e?.message ?? "Failed to sync subscription." };
    }
  });

export const cancelMyPaypalSubscription = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const email = (context.claims as any)?.email?.toLowerCase?.() ?? "";
    if (email === OWNER_EMAIL) {
      return { ok: false as const, error: "Owner account has a complimentary plan and no PayPal subscription." };
    }
    const { data: row } = await context.supabase
      .from("subscriptions")
      .select("paypal_subscription_id")
      .eq("user_id", context.userId)
      .maybeSingle();
    const subId = (row as any)?.paypal_subscription_id;
    if (!subId) return { ok: false as const, error: "No PayPal subscription found." };
    const { paypalCancelSubscription } = await import("./paypal.server");
    try {
      await paypalCancelSubscription(subId);
    } catch (e: any) {
      return { ok: false as const, error: e?.message ?? "Cancel failed." };
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin
      .from("subscriptions")
      .update({ status: "cancelled" })
      .eq("user_id", context.userId);
    return { ok: true as const };
  });
