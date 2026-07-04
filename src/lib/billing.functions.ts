import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

const OWNER_EMAIL = "uniquedecor208@gmail.com";

// Owner-only plan switcher. Regular users cannot change plans here — they must
// go through real checkout / cancellation. Only the owner account can freely
// switch plans for testing.
export const mockUpgrade = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z.object({ plan: z.enum(["free", "starter", "pro", "team"]) }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const callerEmail = (context.claims as any)?.email?.toLowerCase?.() ?? "";
    if (callerEmail !== OWNER_EMAIL) {
      return { ok: false as const, error: "Only the owner account can switch plans directly. Please upgrade or downgrade through checkout." };
    }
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

export const isOwnerAccount = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const email = (context.claims as any)?.email?.toLowerCase?.() ?? "";
    return { isOwner: email === OWNER_EMAIL };
  });

export const getMySubscription = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const email = (context.claims as any)?.email?.toLowerCase?.() ?? "";
    if (email === OWNER_EMAIL) {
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
