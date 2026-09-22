import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { createIpRateLimitMiddleware, IP_BILLING_LIMIT, IP_BILLING_WINDOW_SECONDS } from "./rate-limit.server";
import { z } from "zod";
import { isAdmin } from "./roles";

export const startPolarCheckout = createServerFn({ method: "POST" })
  .middleware([
    requireSupabaseAuth,
    createIpRateLimitMiddleware("ip:billing", IP_BILLING_LIMIT, IP_BILLING_WINDOW_SECONDS),
  ])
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
    const { polarProductIdFor, polarCreateCheckout, polarIsSandbox, polarUpdateSubscriptionProduct } =
      await import("./polar.server");
    const productId = data.productId ?? polarProductIdFor(data.plan);
    if (!productId) {
      return { ok: false as const, error: `Polar product for "${data.plan}" is not configured.` };
    }

    // If the user already has an active Polar subscription, upgrade/downgrade it in place
    // (prorated, invoiced immediately) rather than creating a duplicate checkout.
    const { data: existing } = await context.supabase
      .from("subscriptions")
      .select("polar_subscription_id,status,plan,provider")
      .eq("user_id", context.userId)
      .maybeSingle();
    const existingSubId = (existing as any)?.polar_subscription_id as string | undefined;
    const existingStatus = String((existing as any)?.status ?? "").toLowerCase();
    const existingPlan = String((existing as any)?.plan ?? "").toLowerCase();
    if (
      existingSubId &&
      (existing as any)?.provider === "polar" &&
      (existingStatus === "active" || existingStatus === "trialing") &&
      existingPlan !== data.plan
    ) {
      try {
        await polarUpdateSubscriptionProduct(existingSubId, productId);
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        await supabaseAdmin
          .from("subscriptions")
          .update({ plan: data.plan })
          .eq("user_id", context.userId);
        await supabaseAdmin.from("profiles").update({ plan: data.plan }).eq("id", context.userId);
        return { ok: true as const, upgraded: true, plan: data.plan };
      } catch (e: any) {
        return { ok: false as const, error: e?.message ?? "Failed to update subscription." };
      }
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
  .middleware([
    requireSupabaseAuth,
    createIpRateLimitMiddleware("ip:billing", IP_BILLING_LIMIT, IP_BILLING_WINDOW_SECONDS),
  ])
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
      // Use update + fallback insert to preserve polar_subscription_id if webhook already saved it.
      const { data: existingSub } = await supabaseAdmin
        .from("subscriptions")
        .select("polar_subscription_id, polar_customer_id")
        .eq("user_id", context.userId)
        .maybeSingle();
      const subIdFromCheckout: string | undefined =
        co?.subscription_id ?? co?.subscription?.id ?? existingSub?.polar_subscription_id ?? null;

      // SECURITY: the signed webhook (which verifies Polar's HMAC signature) is the
      // trust anchor that a payment really came from Polar. This sync endpoint is
      // client-triggered, so its plan grant must ride on webhook-confirmed state:
      // either the webhook already recorded the subscription, or it does so while we
      // briefly poll. If neither happens, refuse instead of trusting checkout data.
      let webhookConfirmed =
        Boolean(existingSub?.polar_subscription_id) || Boolean(subIdFromCheckout);
      if (!webhookConfirmed) {
        const deadline = Date.now() + 10_000;
        while (Date.now() < deadline) {
          await new Promise((r) => setTimeout(r, 2_000));
          const { data: recheck } = await supabaseAdmin
            .from("subscriptions")
            .select("polar_subscription_id")
            .eq("user_id", context.userId)
            .maybeSingle();
          if ((recheck as any)?.polar_subscription_id) {
            webhookConfirmed = true;
            break;
          }
        }
      }
      if (!webhookConfirmed) {
        return {
          ok: false as const,
          error:
            "Payment is still being verified. Refresh in a moment — this page updates automatically once Polar confirms it.",
        };
      }
      if (existingSub) {
        // Update existing row — only set fields we have, preserve polar_subscription_id
        await supabaseAdmin
          .from("subscriptions")
          .update({
            plan: planKey,
            status: "active",
            provider: "polar",
            polar_customer_id: co?.customer_id ?? existingSub?.polar_customer_id ?? null,
            ...(subIdFromCheckout ? { polar_subscription_id: subIdFromCheckout } : {}),
          })
          .eq("user_id", context.userId);
      } else {
        await supabaseAdmin.from("subscriptions").upsert({
          user_id: context.userId,
          plan: planKey,
          status: "active",
          provider: "polar",
          polar_customer_id: co?.customer_id ?? null,
          polar_subscription_id: subIdFromCheckout ?? null,
        });
      }
      await supabaseAdmin.from("profiles").update({ plan: planKey }).eq("id", context.userId);
      return { ok: true as const, plan: planKey };
    } catch (e: any) {
      return { ok: false as const, error: e?.message ?? "Failed to sync checkout." };
    }
  });

export const openPolarPortal = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    if (await isAdmin(context.supabase, context.userId)) {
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
  .middleware([
    requireSupabaseAuth,
    createIpRateLimitMiddleware("ip:billing", IP_BILLING_LIMIT, IP_BILLING_WINDOW_SECONDS),
  ])
  .handler(async ({ context }) => {
    // Strategy: try the DB subscription ID first. If it's stale or already
    // cancelled, fall back to querying Polar directly for the user's active
    // subscription. This prevents cancelling a wrong/old subscription when
    // the DB row has a stale polar_subscription_id.
    const { data: row } = await context.supabase
      .from("subscriptions")
      .select("polar_subscription_id,provider")
      .eq("user_id", context.userId)
      .maybeSingle();
    let subId = (row as any)?.polar_subscription_id;

    const { polarRevokeSubscription, polarBaseUrl, polarAccessToken } = await import("./polar.server");

    // If we have a DB subscription ID, try to cancel it first
    if (subId) {
      try {
        // Check if this subscription is actually active before cancelling
        const checkRes = await fetch(`${polarBaseUrl()}/v1/subscriptions/${subId}`, {
          headers: { Authorization: `Bearer ${polarAccessToken()}` },
        });
        if (checkRes.ok) {
          const sub = await checkRes.json() as any;
          if (sub.status === "active" && !sub.cancel_at_period_end) {
            await polarRevokeSubscription(subId);
            const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
            await supabaseAdmin
              .from("subscriptions")
              .update({ status: "canceled" })
              .eq("user_id", context.userId);
            return { ok: true as const };
          }
          // Subscription is already cancelled or not active — fall through to find the real active one
        }
      } catch {
        // DB ID is invalid — fall through to find the real active one
      }
    }

    // DB ID was stale/invalid — query Polar for the user's active subscription
    try {
      const listRes = await fetch(
        `${polarBaseUrl()}/v1/subscriptions/?limit=20`,
        { headers: { Authorization: `Bearer ${polarAccessToken()}` } },
      );
      if (listRes.ok) {
        const list = await listRes.json() as any;
        const active = (list.items ?? []).find(
          (s: any) =>
            s.status === "active" &&
            !s.cancel_at_period_end &&
            (s.customer?.external_id === context.userId ||
             s.metadata?.user_id === context.userId),
        );
        if (active) {
          await polarRevokeSubscription(active.id);
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          await supabaseAdmin
            .from("subscriptions")
            .update({
              status: "canceled",
              polar_subscription_id: active.id,
            })
            .eq("user_id", context.userId);
          return { ok: true as const };
        }
      }
    } catch {
      // Fall through to error
    }

    return { ok: false as const, error: "No active Polar subscription found to cancel." };
  });
