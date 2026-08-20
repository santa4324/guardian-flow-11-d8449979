import { createFileRoute } from "@tanstack/react-router";

import { logError, logInfo, logWarn } from "@/lib/observability";

const ENDPOINT = "/api/public/webhooks/polar";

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
        const secret = process.env.POLAR_WEBHOOK_SECRET ?? process.env.POLAR_WEBHOOK_SECRET_SANDBOX;
        if (!secret) {
          logError({ event: "polar.webhook.misconfigured", endpoint: ENDPOINT }, new Error("POLAR_WEBHOOK_SECRET not configured"));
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
        // to be base64-encoded before it decodes internally.
        try {
          const { Webhook } = await import("standardwebhooks");
          const wh = new Webhook(Buffer.from(secret).toString("base64"));
          wh.verify(raw, {
            "webhook-id": webhookId,
            "webhook-timestamp": webhookTimestamp,
            "webhook-signature": webhookSignature,
          });
        } catch (err) {
          logWarn({ event: "polar.webhook.signature_invalid", endpoint: ENDPOINT }, { reason: err instanceof Error ? err.message : String(err) });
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
              logInfo({ event: "polar.webhook.duplicate_ignored", endpoint: ENDPOINT }, { eventType: type });
              return new Response("ok (duplicate)");
            }
            logError({ event: "polar.webhook.idempotency_failed", endpoint: ENDPOINT }, dupError, { eventType: type });
            // Fail closed: without a dedupe record we could double-apply on retry.
            return new Response("Idempotency store unavailable", { status: 500 });
          }
        }

        // Map Polar product id -> internal plan key. Users set these env vars
        // to the product IDs they created in Polar for each tier.
        const productPlanMap: Record<string, "starter" | "pro"> = {};
        if (process.env.POLAR_PRODUCT_STARTER) productPlanMap[process.env.POLAR_PRODUCT_STARTER] = "starter";
        if (process.env.POLAR_PRODUCT_PRO) productPlanMap[process.env.POLAR_PRODUCT_PRO] = "pro";
        if (process.env.POLAR_PRODUCT_STARTER_SANDBOX) productPlanMap[process.env.POLAR_PRODUCT_STARTER_SANDBOX] = "starter";
        if (process.env.POLAR_PRODUCT_PRO_SANDBOX) productPlanMap[process.env.POLAR_PRODUCT_PRO_SANDBOX] = "pro";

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
              const userId: string | undefined =
                data?.metadata?.user_id ?? data?.customer?.external_id ?? data?.custom_field_data?.user_id;
              if (!userId) {
                logWarn({ event: "polar.webhook.missing_user", endpoint: ENDPOINT }, { eventType: type });
                return new Response("ok");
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
              const plan = revoked ? "free" : planFromProduct(data?.product_id ?? data?.product?.id);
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
          logError({ event: "polar.webhook.handler_error", endpoint: ENDPOINT }, err, { eventType: type });
          // Still 200 so Polar doesn't hammer us; we've logged for debugging.
        }

        return new Response("ok");
      },
    },
  },
});
