import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

// TODO: replace with real PayPal/Stripe checkout. For now this is a dummy
// upgrade that flips the user's plan directly. Cancel reverts to free.
export const mockUpgrade = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z.object({ plan: z.enum(["free", "starter", "pro", "team"]) }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const periodEnd = new Date();
    periodEnd.setMonth(periodEnd.getMonth() + 1);
    const { error } = await context.supabase
      .from("subscriptions")
      .upsert({
        user_id: context.userId,
        plan: data.plan,
        status: "active",
        current_period_end: periodEnd.toISOString(),
      });
    if (error) return { ok: false as const, error: error.message };
    await context.supabase.from("profiles").update({ plan: data.plan }).eq("id", context.userId);
    return { ok: true as const, plan: data.plan, current_period_end: periodEnd.toISOString() };
  });

export const getMySubscription = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data } = await context.supabase
      .from("subscriptions")
      .select("plan,status,current_period_end,stripe_customer_id")
      .eq("user_id", context.userId)
      .maybeSingle();
    return data ?? { plan: "free", status: "active", current_period_end: null, stripe_customer_id: null };
  });
