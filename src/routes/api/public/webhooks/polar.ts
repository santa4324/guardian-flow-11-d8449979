import { createFileRoute } from "@tanstack/react-router";
import { logInfo, logWarn, logError } from "@/lib/observability";
import { sendTelegramAlert, formatSubscriptionAlert } from "@/lib/telegram";

// Paid tiers in ascending order. A plan the customer has not paid for must never
// move the account up this ladder; see the `subscription.*` handler below.
const PLAN_RANK: Record<string, number> = { free: 0, starter: 1, pro: 2 };

// Polar sends Standard Webhooks headers (webhook-id, webhook-timestamp, webhook-signature).
// We verify with POLAR_WEBHOOK_SECRET, then upsert subscription state in our DB.
//
// Ops note: Cloudflare Pages snapshots secrets at build time. After changing
// POLAR_WEBHOOK_SECRET with `wrangler pages secret put` (or the dashboard), redeploy
// before resending deliveries from Polar — otherwise the running build keeps using
// the previous secret and every delivery still answers 401.
export const Route = createFileRoute("/api/public/webhooks/polar")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const raw = await request.text();
        // Try the production and sandbox signing secrets, since the same endpoint can
        // receive deliveries from either Polar environment.
        // Secrets pasted through `wrangler pages secret put` or the Cloudflare
        // dashboard routinely arrive with a trailing newline (echo | wrangler) or
        // wrapping quotes (copied from .env). Either one breaks base64 decoding,
        // which surfaces as a 401 on *every* delivery with no useful log. Normalize
        // before use — whitespace/quotes are never part of a Polar secret.
        const secrets: string[] = [
          process.env.POLAR_WEBHOOK_SECRET,
          process.env.POLAR_WEBHOOK_SECRET_SANDBOX,
        ]
          .filter((s): s is string => typeof s === "string" && s.length > 0)
          .map((s) => s.trim().replace(/^["']/, "").replace(/["']$/, "").trim())
          .filter((s) => s.length > 0);
        if (secrets.length === 0) {
          logError(
            { event: "polar.webhook.missing_secret" },
            new Error("POLAR_WEBHOOK_SECRET not configured"),
          );
          await sendTelegramAlert(
            `🚨 <b>Webhook not configured</b>\nPOLAR_WEBHOOK_SECRET is not set`,
          );
          return new Response("Server not configured", { status: 500 });
        }

        const webhookId = request.headers.get("webhook-id");
        const webhookTimestamp = request.headers.get("webhook-timestamp");
        const webhookSignature = request.headers.get("webhook-signature");
        if (!webhookId || !webhookTimestamp || !webhookSignature) {
          return new Response("Missing signature headers", { status: 400 });
        }

        // Polar changed its signing scheme on 2026-09-08 (see Polar docs,
        // "Handle & monitor webhook deliveries"):
        //   - secret generated on/after that instant → Standard Webhooks, HMAC key is
        //     the base64-decoded secret body;
        //   - secret generated before it → legacy Polar HMAC, HMAC key is the UTF-8
        //     bytes of the *full* `whsec_...` string.
        // The signature header gives no hint which scheme was used, so try both per
        // secret — exactly what Polar's own SDKs do. Skipping the legacy key made every
        // delivery from an older endpoint fail with 401 no matter which secret was set.
        const { Webhook } = await import("standardwebhooks");
        let verified = false;
        const failures: string[] = [];
        for (const secret of secrets) {
          const attempts: Array<() => InstanceType<typeof Webhook>> = [
            () => new Webhook(secret.replace(/^whsec_/, "")), // Standard Webhooks
            () => new Webhook(secret, { format: "raw" }), // legacy Polar HMAC
          ];
          for (const makeWebhook of attempts) {
            try {
              makeWebhook().verify(raw, {
                "webhook-id": webhookId,
                "webhook-timestamp": webhookTimestamp,
                "webhook-signature": webhookSignature,
              });
              verified = true;
              break;
            } catch (err) {
              // Keep the *reason* (never the secret) so a 401 can be diagnosed from
              // logs: "incorrect characters" means a malformed secret, "No matching
              // signature found" means neither key derivation matched this delivery.
              failures.push((err as Error)?.message ?? "unknown");
            }
          }
          if (verified) break;
        }
        if (!verified) {
          const reasons = [...new Set(failures)];
          logError(
            { event: "polar.webhook.sig_invalid", triedCount: secrets.length, reasons },
            new Error(`No secret matched (tried ${secrets.length} secret(s))`),
          );
          await sendTelegramAlert(
            `🚨 <b>Webhook auth failed</b>\nInvalid signature — ${secrets.length} secret(s) × 2 signing schemes tried\nReasons: ${[...new Set(failures)].join(" | ")}`,
          );
          return new Response("Invalid signature", { status: 401 });
        }

        let event: any;
        try {
          event = JSON.parse(raw);
        } catch {
          return new Response("Bad JSON", { status: 400 });
        }

        const type: string = event?.type ?? "";
        const data: any = event?.data ?? {};

        // Idempotency: Polar retries deliveries. `webhook-id` is stable across retries of
        // the same event, so a unique insert makes replays a no-op.
        {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const { error: dupError } = await supabaseAdmin
            .from("webhook_events")
            .insert({ provider: "polar", event_id: webhookId, event_type: type });
          if (dupError) {
            if ((dupError as any).code === "23505") {
              logInfo({ event: "polar.webhook.duplicate", webhookId, type });
              return new Response("ok (duplicate)");
            }
            logError({ event: "polar.webhook.idempotency_failed", webhookId, type }, dupError);
            // Fail closed: without a dedupe record we could double-apply on retry.
            return new Response("Idempotency store unavailable", { status: 500 });
          }
        }

        // Map Polar product id -> internal plan key. Env vars take priority;
        // hardcoded fallbacks cover both production and sandbox product IDs so
        // the mapping never silently returns "free" when the env is missing.
        const productPlanMap: Record<string, "starter" | "pro"> = {
          // Production product IDs (hardcoded fallback)
          "2f015e18-a024-4561-8293-77c8acb4cd95": "starter",
          "93dc6139-1c7f-448f-8307-61e7756504fe": "pro",
          // Sandbox product IDs (hardcoded fallback)
          "3f36f3cb-b223-4b55-8388-1c7df0f28546": "starter",
          "a927e7c5-5ab8-41a7-bd3d-624b812e7593": "pro",
        };
        // Env vars override defaults (for when products are recreated)
        if (process.env.POLAR_PRODUCT_STARTER)
          productPlanMap[process.env.POLAR_PRODUCT_STARTER] = "starter";
        if (process.env.POLAR_PRODUCT_PRO) productPlanMap[process.env.POLAR_PRODUCT_PRO] = "pro";
        if (process.env.POLAR_PRODUCT_STARTER_SANDBOX)
          productPlanMap[process.env.POLAR_PRODUCT_STARTER_SANDBOX] = "starter";
        if (process.env.POLAR_PRODUCT_PRO_SANDBOX)
          productPlanMap[process.env.POLAR_PRODUCT_PRO_SANDBOX] = "pro";

        const planFromProduct = (productId?: string | null): "free" | "starter" | "pro" => {
          if (!productId) return "free";
          return productPlanMap[productId] ?? "free";
        };

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

        try {
          switch (type) {
            case "subscription.created":
            case "subscription.updated":
            case "subscription.active":
            case "subscription.uncanceled": {
              // SECURITY: bind the subscription to the account that started this
              // purchase. Checkout metadata is written by our own server at checkout
              // creation (polarCreateCheckout sets metadata.user_id to the
              // authenticated user) and the payload is HMAC-verified above, so it is
              // authoritative.
              //
              // Do NOT prefer customer.external_id: Polar deduplicates customers by
              // email and reuses the existing record, so a returning email can carry
              // an external_id from an older/other account. Following it grants the
              // plan to the wrong user — or, if that id no longer exists, makes the
              // subscriptions upsert fail its FK and the paying account stays free.
              const metadataUserId: string | undefined =
                data?.metadata?.user_id ?? data?.custom_field_data?.user_id;
              const boundUserId: string | undefined = data?.customer?.external_id;
              const userId: string | undefined = metadataUserId ?? boundUserId;
              if (!userId) {
                logWarn({ event: "polar.webhook.no_user_id", type, dataId: data?.id });
                return new Response("ok");
              }
              if (metadataUserId && boundUserId && metadataUserId !== boundUserId) {
                logWarn(
                  { event: "polar.webhook.user_mismatch", type, dataId: data?.id },
                  {
                    grantedUserId: `${String(metadataUserId).slice(0, 4)}***`,
                    staleCustomerExternalId: `${String(boundUserId).slice(0, 4)}***`,
                  },
                );
              }
              const productId: string | undefined = data?.product_id ?? data?.product?.id;
              const status = String(data?.status ?? "active").toLowerCase();
              const isActive = status === "active" || status === "trialing";
              const plan = isActive ? planFromProduct(productId) : "free";
              const periodEnd = data?.current_period_end ?? data?.ends_at ?? null;
              const subscriptionId: string | null = data?.id ?? null;

              // A Polar subscription is switched to the new product as soon as
              // the plan-change PATCH lands, and the prorated invoice is
              // collected separately — this event therefore fires for a switch
              // whose card was *declined*. Raising the plan here is what let an
              // unpaid upgrade sit on Pro until dunning. So: on an existing
              // subscription (same id, different plan) an upwards move is only
              // a request for payment. `order.paid` — the authoritative proof —
              // grants it, and the checkout path (brand-new subscription) is
              // unaffected because payment is taken before it is created.
              const { data: existingRow } = await supabaseAdmin
                .from("subscriptions")
                .select("plan, polar_subscription_id")
                .eq("user_id", userId)
                .maybeSingle();
              const storedPlan = String(
                (existingRow as { plan?: string } | null)?.plan ?? "free",
              ).toLowerCase() as "free" | "starter" | "pro";
              const isPlanChangeOnExistingSub =
                Boolean(subscriptionId) &&
                (existingRow as { polar_subscription_id?: string } | null)
                  ?.polar_subscription_id === subscriptionId &&
                storedPlan !== plan;
              let grantedPlan = plan;
              if (
                isPlanChangeOnExistingSub &&
                (PLAN_RANK[plan] ?? 0) > (PLAN_RANK[storedPlan] ?? 0)
              ) {
                grantedPlan = storedPlan;
                logInfo(
                  { event: "polar.webhook.upgrade_awaiting_payment", type, dataId: subscriptionId },
                  { requestedPlan: plan, keptPlan: storedPlan },
                );
              }

              await supabaseAdmin.from("subscriptions").upsert({
                user_id: userId,
                plan: grantedPlan,
                status: isActive ? "active" : status,
                provider: "polar",
                polar_subscription_id: subscriptionId,
                polar_customer_id: data?.customer_id ?? data?.customer?.id ?? null,
                current_period_end: periodEnd,
              });
              await supabaseAdmin.from("profiles").update({ plan: grantedPlan }).eq("id", userId);
              break;
            }

            case "subscription.canceled":
            case "subscription.revoked":
            case "subscription.past_due": {
              const subId: string | undefined = data?.id;
              let userId: string | undefined =
                data?.metadata?.user_id ?? data?.customer?.external_id;
              if (!userId && subId) {
                const { data: row } = await supabaseAdmin
                  .from("subscriptions")
                  .select("user_id")
                  .eq("polar_subscription_id", subId)
                  .maybeSingle();
                userId = (row as any)?.user_id;
              }
              if (!userId) return new Response("ok");

              // A failed payment must not leave the paid plan active, so
              // revocation and dunning (past_due) drop the account to Free
              // until an `order.paid` restores it — but only for the tier the
              // customer actually had. Dunning can also be triggered by the
              // prorated charge of a switch whose payment never cleared (see
              // the `subscription.*` handler above): that tier was never
              // granted, so it must not cost them the plan they paid for.
              const eventPlan = planFromProduct(data?.product_id ?? data?.product?.id);
              let plan: "free" | "starter" | "pro" = eventPlan;
              let paidPlanLapsed = false;
              if (type === "subscription.revoked") {
                plan = "free";
                paidPlanLapsed = true;
              } else if (type === "subscription.past_due") {
                const { data: currentRow } = await supabaseAdmin
                  .from("subscriptions")
                  .select("plan")
                  .eq("user_id", userId)
                  .maybeSingle();
                const storedPlan = String(
                  (currentRow as { plan?: string } | null)?.plan ?? "free",
                ).toLowerCase() as "free" | "starter" | "pro";
                if ((PLAN_RANK[eventPlan] ?? 0) > (PLAN_RANK[storedPlan] ?? 0)) {
                  plan = storedPlan;
                  logWarn(
                    { event: "polar.webhook.past_due_unconfirmed_upgrade", dataId: data?.id },
                    { failedPlan: eventPlan, keptPlan: storedPlan },
                  );
                } else {
                  plan = "free";
                  paidPlanLapsed = true;
                }
              }
              await supabaseAdmin.from("subscriptions").upsert({
                user_id: userId,
                plan,
                status: type.replace("subscription.", ""),
                provider: "polar",
                polar_subscription_id: subId ?? null,
                polar_customer_id: data?.customer_id ?? data?.customer?.id ?? null,
                current_period_end: data?.current_period_end ?? data?.ends_at ?? null,
              });
              if (paidPlanLapsed) {
                await supabaseAdmin.from("profiles").update({ plan: "free" }).eq("id", userId);
                logInfo({ event: "polar.webhook.plan_lapsed", type, dataId: data?.id });
              }
              break;
            }

            case "order.paid": {
              // Authoritative proof of payment. Grants the plan the paid order
              // was for, which is what makes an upgrade (or a retried charge)
              // land without ever trusting an unpaid product switch.
              const orderSubId: string | undefined = data?.subscription_id;
              // Proration orders can carry the product as a nested object or on
              // the embedded subscription instead of a top-level `product_id`.
              const paidProductId: string | undefined =
                data?.product_id ??
                data?.product?.id ??
                data?.subscription?.product_id ??
                data?.subscription?.product?.id;
              if (!orderSubId || !paidProductId) break;

              const plan = planFromProduct(paidProductId);
              if (plan === "free") {
                // Not one of our subscription products; nothing to grant.
                break;
              }

              const { data: row, error: lookupError } = await supabaseAdmin
                .from("subscriptions")
                .select("user_id")
                .eq("polar_subscription_id", orderSubId)
                .maybeSingle();
              if (lookupError) throw new Error(lookupError.message);

              const orderUserId: string | undefined =
                (row as { user_id?: string } | null)?.user_id ??
                data?.metadata?.user_id ??
                data?.customer?.external_id;
              if (!orderUserId) {
                logWarn({ event: "polar.webhook.order_no_user", orderId: data?.id });
                break;
              }

              // Update (not upsert) so a partial order payload cannot blank out
              // the subscription id or period end stored by the subscription event.
              const { error: planError } = await supabaseAdmin
                .from("subscriptions")
                .update({ plan, status: "active", provider: "polar" })
                .eq("user_id", orderUserId);
              if (planError) throw new Error(planError.message);
              await supabaseAdmin.from("profiles").update({ plan }).eq("id", orderUserId);
              logInfo(
                { event: "polar.webhook.plan_granted_on_payment", orderId: data?.id },
                { plan, billingReason: data?.billing_reason ?? null },
              );
              break;
            }

            case "order.created":
            case "checkout.updated":
            case "customer.created":
            case "customer.updated":
              // Acknowledge; subscription events drive plan state.
              break;

            default:
              // Unknown event type — acknowledge so Polar doesn't retry.
              break;
          }
        } catch (err) {
          logError({ event: "polar.webhook.handler_error", type }, err);
          await sendTelegramAlert(`🚨 <b>Webhook error</b>\nEvent: ${type}\nError: ${String(err)}`);
          // Release the idempotency claim so Polar's retry can actually reprocess
          // this event. Leaving it in place made the retry hit the 23505 branch
          // above and ack as a "duplicate", permanently losing the state change.
          try {
            await supabaseAdmin
              .from("webhook_events")
              .delete()
              .eq("provider", "polar")
              .eq("event_id", webhookId);
          } catch (releaseErr) {
            logWarn(
              { event: "polar.webhook.idempotency_release_failed", webhookId, type },
              { error: (releaseErr as Error).message },
            );
          }
          // Non-2xx so Polar retries with backoff. A 200 here told Polar the
          // event was delivered, so transient DB failures dropped it silently.
          return new Response("Processing failed", { status: 500 });
        }

        // Send Telegram alert for subscription events
        try {
          const alertMsg = formatSubscriptionAlert(type, data);
          if (alertMsg) await sendTelegramAlert(alertMsg);
        } catch {
          // Never let alert failure break the handler
        }

        return new Response("ok");
      },
    },
  },
});
