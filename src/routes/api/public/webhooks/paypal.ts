import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/webhooks/paypal")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const raw = await request.text();
        const { paypalVerifyWebhook, planKeyFromPlanId, paypalGetSubscription } = await import(
          "@/lib/paypal.server"
        );

        const ok = await paypalVerifyWebhook(request.headers, raw);
        if (!ok) return new Response("Invalid signature", { status: 401 });

        let event: any;
        try {
          event = JSON.parse(raw);
        } catch {
          return new Response("Bad JSON", { status: 400 });
        }

        const type: string = event?.event_type ?? "";
        const resource = event?.resource ?? {};
        const subscriptionId: string | undefined = resource?.id;
        const userId: string | undefined = resource?.custom_id;

        if (!subscriptionId) return new Response("ok");

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

        // Idempotency: PayPal retries deliveries with the same event id.
        const paypalEventId: string | undefined = event?.id;
        if (paypalEventId) {
          const { error: dupError } = await supabaseAdmin
            .from("webhook_events")
            .insert({ provider: "paypal", event_id: paypalEventId, event_type: type });
          if (dupError) {
            if ((dupError as any).code === "23505") {
              console.log("[paypal-webhook] duplicate delivery ignored", paypalEventId, type);
              return new Response("ok (duplicate)");
            }
            console.error("[paypal-webhook] idempotency insert failed", dupError);
            return new Response("Idempotency store unavailable", { status: 500 });
          }
        }

        // Resolve user_id: prefer custom_id, fall back to lookup by paypal subscription id
        let effectiveUserId = userId;
        if (!effectiveUserId) {
          const { data } = await supabaseAdmin
            .from("subscriptions")
            .select("user_id")
            .eq("paypal_subscription_id", subscriptionId)
            .maybeSingle();
          effectiveUserId = (data as any)?.user_id;
        }
        if (!effectiveUserId) return new Response("ok");

        // For any subscription event, fetch the current state to be authoritative.
        try {
          const sub = await paypalGetSubscription(subscriptionId);
          const planKey = planKeyFromPlanId(sub?.plan_id);
          const status = String(sub?.status ?? "").toLowerCase();
          const isActive = status === "active";
          const periodEnd = sub?.billing_info?.next_billing_time ?? null;
          const plan = isActive && planKey ? planKey : "free";

          await supabaseAdmin.from("subscriptions").upsert({
            user_id: effectiveUserId,
            plan,
            status: isActive ? "active" : status || "cancelled",
            provider: "paypal",
            paypal_subscription_id: subscriptionId,
            current_period_end: periodEnd,
          });
          await supabaseAdmin.from("profiles").update({ plan }).eq("id", effectiveUserId);
        } catch (e) {
          console.error("[paypal-webhook]", type, subscriptionId, e);
        }

        return new Response("ok");
      },
    },
  },
});
