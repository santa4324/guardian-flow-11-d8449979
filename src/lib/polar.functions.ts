import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

const OWNER_EMAIL = "uniquedecor208@gmail.com";

export const startPolarCheckout = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z
      .object({
        plan: z.enum(["starter", "pro"]),
        origin: z.string().url(),
        productId: z.string().uuid().optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { polarProductIdFor, polarCreateCheckout, polarIsSandbox } = await import("./polar.server");
    const productId = data.productId ?? polarProductIdFor(data.plan);
    if (!productId) {
      return { ok: false as const, error: `Polar product for "${data.plan}" is not configured.` };
    }
    const email = (context.claims as any)?.email as string | undefined;
    try {
      const { id, url } = await polarCreateCheckout({
        productId,
        userId: context.userId,
        email,
        successUrl: `${data.origin}/billing?polar=success&checkout_id={CHECKOUT_ID}`,
      });
      return { ok: true as const, checkoutId: id, url, sandbox: polarIsSandbox() };
    } catch (e: any) {
      return { ok: false as const, error: e?.message ?? "Failed to start Polar checkout." };
    }
  });

export const syncPolarCheckout = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ checkoutId: z.string().min(3) }).parse(input))
  .handler(async ({ data, context }) => {
    const { polarGetCheckout, polarPlanKeyFromProductId } = await import("./polar.server");
    try {
      const co = await polarGetCheckout(data.checkoutId);
      const status = String(co?.status ?? "").toLowerCase();
      if (status !== "succeeded" && status !== "confirmed") {
        return { ok: false as const, error: `Checkout status: ${status}` };
      }
      const productId: string | undefined = co?.product_id ?? co?.product?.id ?? co?.products?.[0]?.id;
      const planKey = polarPlanKeyFromProductId(productId) ?? "starter";

      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      await supabaseAdmin.from("subscriptions").upsert({
        user_id: context.userId,
        plan: planKey,
        status: "active",
        provider: "polar",
        polar_customer_id: co?.customer_id ?? null,
      });
      await supabaseAdmin.from("profiles").update({ plan: planKey }).eq("id", context.userId);
      return { ok: true as const, plan: planKey };
    } catch (e: any) {
      return { ok: false as const, error: e?.message ?? "Failed to sync checkout." };
    }
  });

export const openPolarPortal = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const email = (context.claims as any)?.email?.toLowerCase?.() ?? "";
    if (email === OWNER_EMAIL) {
      return { ok: false as const, error: "Owner account has a complimentary plan." };
    }
    const { polarCreatePortalSession } = await import("./polar.server");
    try {
      const { url } = await polarCreatePortalSession(context.userId);
      return { ok: true as const, url };
    } catch (e: any) {
      return { ok: false as const, error: e?.message ?? "Failed to open portal." };
    }
  });

export const cancelMyPolarSubscription = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: row } = await context.supabase
      .from("subscriptions")
      .select("polar_subscription_id,provider")
      .eq("user_id", context.userId)
      .maybeSingle();
    const subId = (row as any)?.polar_subscription_id;
    if (!subId) return { ok: false as const, error: "No Polar subscription found." };
    const { polarRevokeSubscription } = await import("./polar.server");
    try {
      await polarRevokeSubscription(subId);
    } catch (e: any) {
      return { ok: false as const, error: e?.message ?? "Cancel failed." };
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin
      .from("subscriptions")
      .update({ status: "canceled" })
      .eq("user_id", context.userId);
    return { ok: true as const };
  });
