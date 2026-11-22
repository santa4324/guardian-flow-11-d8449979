import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { createIpRateLimitMiddleware, IP_BILLING_LIMIT, IP_BILLING_WINDOW_SECONDS } from "./rate-limit.server";
import { z } from "zod";
import { isAdmin } from "./roles";
import { logWarn } from "./observability";
import { isTrustedAppOrigin, trustedAppOrigin } from "./trusted-origin.server";

/** Paid tiers in ascending order, for upgrade detection. */
const PLAN_RANK: Record<string, number> = { free: 0, starter: 1, pro: 2 };

/**
 * What an in-place upgrade costs, before it is charged.
 *
 * Polar has no hosted checkout for a plan change (only PATCH or its customer
 * portal), so the app has to present the price itself. This mirrors Polar's own
 * per-second proration: what is left of the current plan is credited, the new
 * plan is charged for the same remaining seconds, and the difference is due
 * now. Polar recomputes it at charge time (and adds tax), so this is a quote —
 * the page labels it as such.
 */
export const quotePlanChange = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ plan: z.enum(["starter", "pro"]) }).parse(input))
  .handler(async ({ data, context }) => {
    const { polarGetSubscription, polarProductIdFor, polarProductPrice, computeProrationQuote } =
      await import("./polar.server");

    const { data: row } = await context.supabase
      .from("subscriptions")
      .select("plan,status,polar_subscription_id,provider")
      .eq("user_id", context.userId)
      .maybeSingle();
    const subscriptionId = (row as { polar_subscription_id?: string } | null)
      ?.polar_subscription_id;
    const currentPlan = String((row as { plan?: string } | null)?.plan ?? "free").toLowerCase();
    const status = String((row as { status?: string } | null)?.status ?? "").toLowerCase();

    if (
      !subscriptionId ||
      (row as { provider?: string } | null)?.provider !== "polar" ||
      (status !== "active" && status !== "trialing")
    ) {
      return {
        ok: false as const,
        code: "no-subscription" as const,
        error: "You don't have an active paid subscription to change.",
      };
    }
    if (currentPlan === data.plan) {
      return {
        ok: false as const,
        code: "same-plan" as const,
        error: `You're already on the ${data.plan} plan.`,
      };
    }
    if ((PLAN_RANK[data.plan] ?? 0) <= (PLAN_RANK[currentPlan] ?? 0)) {
      return {
        ok: false as const,
        code: "not-an-upgrade" as const,
        error: "Downgrades aren't charged — switch plans from the pricing page.",
      };
    }

    const productId = polarProductIdFor(data.plan);
    if (!productId) {
      return {
        ok: false as const,
        code: "unavailable" as const,
        error: `The ${data.plan} plan is not configured.`,
      };
    }

    try {
      const [subscription, price] = await Promise.all([
        polarGetSubscription(subscriptionId),
        polarProductPrice(productId),
      ]);
      if (!price) {
        return {
          ok: false as const,
          code: "unavailable" as const,
          error: "We couldn't load the current price for that plan. Please try again in a moment.",
        };
      }

      const periodStartMs = Date.parse(String(subscription.current_period_start ?? ""));
      const periodEndMs = Date.parse(String(subscription.current_period_end ?? ""));
      const oldPriceCents = Math.max(0, Math.round(Number(subscription.amount ?? 0)));
      const quote = computeProrationQuote({
        oldPriceCents,
        newPriceCents: price.amount,
        periodStartMs,
        periodEndMs,
        nowMs: Date.now(),
      });
      if (!quote) {
        return {
          ok: false as const,
          code: "unavailable" as const,
          error:
            "We couldn't work out the time left in your billing period. Please try again in a moment.",
        };
      }

      return {
        ok: true as const,
        currentPlan,
        targetPlan: data.plan,
        currency: price.currency,
        oldPriceCents,
        newPriceCents: price.amount,
        creditCents: quote.creditCents,
        chargeCents: quote.chargeCents,
        dueCents: quote.dueCents,
        periodEndIso: new Date(periodEndMs).toISOString(),
        daysRemaining: quote.daysRemaining,
        hasDiscount: Boolean(subscription.discount_id),
      };
    } catch (e: any) {
      logWarn(
        { event: "billing.quote_failed", userId: context.userId },
        { error: e?.message, requestedPlan: data.plan },
      );
      return {
        ok: false as const,
        code: "unavailable" as const,
        error: "We couldn't load your billing details. Please try again in a moment.",
      };
    }
  });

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
        // Set only by the upgrade summary, after it has shown the prorated
        // amount that the saved card is about to be charged.
        acknowledgeCharge: z.boolean().optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    // The browser controls this value. Do not let it choose where Polar sends
    // a completed checkout, otherwise a crafted request becomes an open
    // redirect under the StackShield payment flow.
    if (!isTrustedAppOrigin(data.origin)) {
      return { ok: false as const, error: "Checkout must be started from stackshield.org." };
    }
    const {
      polarProductIdFor,
      polarCreateCheckout,
      polarIsSandbox,
      polarUpdateSubscriptionProduct,
      polarLatestSubscriptionOrder,
      polarWaitForNewOrder,
      PolarApiError,
    } = await import("./polar.server");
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

    // Already on that plan (e.g. the retry after an upgrade whose charge was
    // confirmed but whose response was lost): report the current state instead
    // of opening a second checkout for a subscription they already hold.
    if (
      existingSubId &&
      (existing as any)?.provider === "polar" &&
      (existingStatus === "active" || existingStatus === "trialing") &&
      existingPlan === data.plan
    ) {
      return { ok: true as const, upgraded: true, alreadyOnPlan: true, plan: data.plan };
    }

    if (
      existingSubId &&
      (existing as any)?.provider === "polar" &&
      (existingStatus === "active" || existingStatus === "trialing") &&
      existingPlan !== data.plan
    ) {
      const isUpgrade = (PLAN_RANK[data.plan] ?? 0) > (PLAN_RANK[existingPlan] ?? 0);

      // An upgrade charges the saved card the moment the subscription is
      // PATCHed, so the customer has to have seen the prorated amount first.
      // /upgrade computes it and sends this flag; anything else (an old cached
      // pricing page, a direct call) is sent there instead of being charged.
      if (isUpgrade && !data.acknowledgeCharge) {
        return {
          ok: false as const,
          code: "needs-acknowledgement" as const,
          error:
            "Confirm the prorated amount for this upgrade before we charge your card.",
        };
      }

      // The product is derived from the plan, never taken from the request: a
      // mismatched product id would charge for a different plan than the one
      // quoted and granted.
      const changeProductId = polarProductIdFor(data.plan);
      if (!changeProductId) {
        return {
          ok: false as const,
          error: `Polar product for "${data.plan}" is not configured.`,
        };
      }

      try {
        // Snapshot the newest order *before* the switch: the proration order
        // created by the PATCH has a different id, so anything else we see
        // afterwards is the previously-paid cycle and proves nothing.
        const before = isUpgrade
          ? await polarLatestSubscriptionOrder(existingSubId)
          : ({ reachable: true, order: null } as const);
        const previousOrderId = before.order?.id ?? null;

        await polarUpdateSubscriptionProduct(existingSubId, changeProductId);

        // Polar switches the product immediately and bills the proration
        // separately, so a successful PATCH does not mean the charge cleared:
        // a declined charge leaves the new order `pending` (or `void`). Never
        // grant an upgrade off the PATCH response alone — only a new order that
        // is actually `paid` does it. (Polar also creates nothing when the
        // product is already on Pro, e.g. retrying after a failed attempt, so
        // "no new order" must not be read as success either.)
        if (isUpgrade) {
          const after = await polarWaitForNewOrder(existingSubId, previousOrderId, {
            requirePaid: true,
            attempts: 6,
            intervalMs: 700,
          });
          const switchOrder =
            after.reachable && after.order && (after.order.id ?? null) !== previousOrderId
              ? after.order
              : null;
          if (!switchOrder) {
            logWarn(
              { event: "billing.upgrade_payment_unconfirmed", userId: context.userId },
              { requestedPlan: data.plan, orderLookupReachable: after.reachable },
            );
            return {
              ok: false as const,
              error:
                `We couldn't confirm a completed charge for the ${data.plan} upgrade, so you are still on the ${existingPlan} plan. If the payment clears we'll switch you over automatically — check your invoices in the billing portal.`,
            };
          }
          if (switchOrder.status !== "paid") {
            logWarn(
              { event: "billing.upgrade_payment_declined", userId: context.userId },
              { requestedPlan: data.plan, orderId: switchOrder.id, status: switchOrder.status },
            );
            return {
              ok: false as const,
              error:
                `Your card was declined for the prorated ${data.plan} charge, so you are still on the ${existingPlan} plan. Update your payment method in the billing portal and try again.`,
            };
          }
        }

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        await supabaseAdmin
          .from("subscriptions")
          .update({ plan: data.plan })
          .eq("user_id", context.userId);
        await supabaseAdmin.from("profiles").update({ plan: data.plan }).eq("id", context.userId);
        return { ok: true as const, upgraded: true, plan: data.plan };
      } catch (e: any) {
        // Polar applies a prorated plan change only if the charge succeeds, and
        // returns 402/403 when the card is declined. That is not an error the
        // customer can act on as written, so report it as a decline they can
        // fix from the billing portal.
        if (e instanceof PolarApiError && (e.status === 402 || e.status === 403)) {
          logWarn(
            { event: "billing.upgrade_payment_declined", userId: context.userId },
            { requestedPlan: data.plan, status: e.status },
          );
          return {
            ok: false as const,
            error:
              `Your card was declined for the prorated ${data.plan} charge, so nothing changed — you are still on the ${existingPlan} plan. Update your payment method in the billing portal and try again.`,
          };
        }
        return { ok: false as const, error: e?.message ?? "Failed to update subscription." };
      }
    }

    const email = (context.claims as any)?.email as string | undefined;
    try {
      const { id, url } = await polarCreateCheckout({
        productId,
        userId: context.userId,
        email,
        successUrl: `${trustedAppOrigin()}/billing?polar=success&checkout_id={CHECKOUT_ID}`,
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
    const { polarGetCheckout, polarGetSubscription, polarPlanKeyFromProductId } =
      await import("./polar.server");
    try {
      const co = await polarGetCheckout(data.checkoutId);
      const status = String(co?.status ?? "").toLowerCase();
      if (status !== "succeeded" && status !== "confirmed") {
        return { ok: false as const, error: `Checkout status: ${status}` };
      }

      // SECURITY: a succeeded checkout only proves payment for the account that
      // created it. The id arrives from the URL, so without this check any user
      // could paste another customer's checkout id and be granted that plan.
      const checkoutUserId = String(
        co?.external_customer_id ?? co?.metadata?.user_id ?? co?.customer?.external_id ?? "",
      ).trim();
      if (!checkoutUserId || checkoutUserId !== context.userId) {
        logWarn(
          { event: "billing.checkout_owner_mismatch", userId: context.userId },
          { checkoutId: data.checkoutId },
        );
        return {
          ok: false as const,
          error: "We couldn't match this checkout to your account. Please contact support.",
        };
      }

      const productId: string | undefined =
        co?.product_id ?? co?.product?.id ?? co?.products?.[0]?.id;
      const planKey = polarPlanKeyFromProductId(productId);
      if (!planKey) {
        // Unknown product: no plan we sell was paid for. Never default to a
        // paid tier here.
        return { ok: false as const, error: "This checkout isn't for a StackShield plan." };
      }

      const subIdFromCheckout: string | undefined =
        co?.subscription_id ?? co?.subscription?.id ?? null;

      // Confirm the subscription is live at Polar. Replaying a checkout id from
      // a since-revoked subscription must not restore access.
      if (subIdFromCheckout) {
        const sub = await polarGetSubscription(subIdFromCheckout);
        const subStatus = String(sub?.status ?? "").toLowerCase();
        if (subStatus !== "active" && subStatus !== "trialing") {
          return {
            ok: false as const,
            error: "This subscription is no longer active. Open the billing portal to renew.",
          };
        }
      }

      // The signature-verified webhook is the only writer of plan state. Wait
      // for it to record this subscription, then report what it stored: this
      // endpoint never grants a plan on its own.
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const deadline = Date.now() + 10_000;
      while (Date.now() < deadline) {
        const { data: row } = await supabaseAdmin
          .from("subscriptions")
          .select("plan,status,polar_subscription_id")
          .eq("user_id", context.userId)
          .maybeSingle();
        const rowStatus = String((row as any)?.status ?? "").toLowerCase();
        const rowPlan = String((row as any)?.plan ?? "").toLowerCase();
        const boundId = (row as any)?.polar_subscription_id ?? null;
        const idMatches = subIdFromCheckout ? boundId === subIdFromCheckout : Boolean(boundId);
        if (
          row &&
          (rowStatus === "active" || rowStatus === "trialing") &&
          idMatches &&
          rowPlan === planKey
        ) {
          return { ok: true as const, plan: rowPlan };
        }
        await new Promise((r) => setTimeout(r, 2_000));
      }
      return {
        ok: false as const,
        error:
          "Payment is still being verified. Refresh in a moment — this page updates automatically once Polar confirms it.",
      };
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
