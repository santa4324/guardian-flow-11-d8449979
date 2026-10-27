import { createFileRoute } from "@tanstack/react-router";
import { logInfo, logWarn, logError } from "@/lib/observability";
import { sendTelegramAlert, formatSubscriptionAlert } from "@/lib/telegram";

// Polar sends Standard Webhooks headers (webhook-id, webhook-timestamp, webhook-signature).
// We verify with POLAR_WEBHOOK_SECRET, then upsert subscription state in our DB.
export const Route = createFileRoute("/api/public/webhooks/polar")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const raw = await request.text();
        // Checkout is forced to Polar production (see polar.server.ts::polarIsSandbox).
        // Verify webhooks with the production signing secret to match; fall back to the
        // sandbox secret only if the production one isn't configured.
        // Collect all available secrets — try each until one verifies.
        // POLAR_WEBHOOK_SECRET is the production secret; POLAR_WEBHOOK_SECRET_SANDBOX
        // is the sandbox secret. Sandbox webhooks are signed with the sandbox secret,
        // production webhooks with the production secret.
        const secrets: string[] = [];
        if (process.env.POLAR_WEBHOOK_SECRET) secrets.push(process.env.POLAR_WEBHOOK_SECRET);
        if (process.env.POLAR_WEBHOOK_SECRET_SANDBOX)
          secrets.push(process.env.POLAR_WEBHOOK_SECRET_SANDBOX);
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

        // Standard Webhooks: signature is over `${id}.${timestamp}.${payload}` with the
        // base64-decoded secret. The `standardwebhooks` package expects the plain secret
        // to be base64-encoded before it decodes internally. Try each secret until one
        // verifies — this lets the same endpoint accept both sandbox and production webhooks.
        const { Webhook } = await import("standardwebhooks");
        let verified = false;
        for (const secret of secrets) {
          try {
            // The standardwebhooks library expects the raw secret value.
            // Polar provides the secret as a plain string (no whsec_ prefix).
            // Try the raw secret first, then try base64-decoded in case it was
            // stored in whsec_ format.
            const candidates = [secret];
            if (secret.startsWith("whsec_")) {
              candidates.push(secret.slice(6));
            }
            for (const candidate of candidates) {
              try {
                const wh = new Webhook(candidate);
                wh.verify(raw, {
                  "webhook-id": webhookId,
                  "webhook-timestamp": webhookTimestamp,
                  "webhook-signature": webhookSignature,
                });
                verified = true;
                break;
              } catch {
                // Try next candidate
              }
            }
            if (verified) break;
          } catch {
            // Wrong secret — try next one
          }
        }
        if (!verified) {
          logError(
            { event: "polar.webhook.sig_invalid" },
            new Error(`No secret matched (tried ${secrets.length} secret(s))`),
          );
          await sendTelegramAlert(
            `🚨 <b>Webhook auth failed</b>\nInvalid signature — ${secrets.length} secret(s) tried`,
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
              let userId: string | undefined =
                data?.metadata?.user_id ??
                data?.customer?.external_id ??
                data?.custom_field_data?.user_id;
              if (!userId) {
                logWarn({ event: "polar.webhook.no_user_id", type, dataId: data?.id });
                return new Response("ok");
              }
              // SECURITY: bind the subscription to the account that actually paid.
              // external_customer_id is set by our own checkout creation
              // (polarCreateCheckout passes external_customer_id = userId) and the
              // payload is HMAC-verified above, so it cannot be forged. If checkout
              // metadata disagrees with the bound customer (e.g. a re-used checkout
              // link), follow the customer binding — never the metadata.
              const boundUserId: string | undefined = data?.customer?.external_id;
              if (boundUserId && boundUserId !== userId) {
                logWarn(
                  { event: "polar.webhook.user_mismatch", type, dataId: data?.id },
                  {
                    claimedUserId: `${String(userId).slice(0, 4)}***`,
                    boundUserId: `${String(boundUserId).slice(0, 4)}***`,
                  },
                );
                userId = boundUserId;
              }
              const productId: string | undefined = data?.product_id ?? data?.product?.id;
              const status = String(data?.status ?? "active").toLowerCase();
              const isActive = status === "active" || status === "trialing";
              const plan = isActive ? planFromProduct(productId) : "free";
              const periodEnd = data?.current_period_end ?? data?.ends_at ?? null;

              await supabaseAdmin.from("subscriptions").upsert({
                user_id: userId,
                plan,
                status: isActive ? "active" : status,
                provider: "polar",
                polar_subscription_id: data?.id ?? null,
                polar_customer_id: data?.customer_id ?? data?.customer?.id ?? null,
                current_period_end: periodEnd,
              });
              await supabaseAdmin.from("profiles").update({ plan }).eq("id", userId);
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

              const revoked = type === "subscription.revoked";
              const plan = revoked
                ? "free"
                : planFromProduct(data?.product_id ?? data?.product?.id);
              await supabaseAdmin.from("subscriptions").upsert({
                user_id: userId,
                plan,
                status: type.replace("subscription.", ""),
                provider: "polar",
                polar_subscription_id: subId ?? null,
                polar_customer_id: data?.customer_id ?? data?.customer?.id ?? null,
                current_period_end: data?.current_period_end ?? data?.ends_at ?? null,
              });
              if (revoked) {
                await supabaseAdmin.from("profiles").update({ plan: "free" }).eq("id", userId);
              }
              break;
            }

            case "order.paid":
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
