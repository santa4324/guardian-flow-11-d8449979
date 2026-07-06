// Server-only PayPal REST helpers. Never import from client bundles.
// Uses PAYPAL_ENV ("sandbox" | "live"), PAYPAL_CLIENT_ID, PAYPAL_CLIENT_SECRET.

export type PaypalPlanKey = "starter" | "pro" | "team";

export function paypalBaseUrl(): string {
  const env = (process.env.PAYPAL_ENV ?? "sandbox").toLowerCase();
  return env === "live"
    ? "https://api-m.paypal.com"
    : "https://api-m.sandbox.paypal.com";
}

export function planIdFor(key: PaypalPlanKey): string | undefined {
  if (key === "starter") return process.env.PAYPAL_PLAN_STARTER;
  if (key === "pro") return process.env.PAYPAL_PLAN_PRO;
  if (key === "team") return process.env.PAYPAL_PLAN_TEAM;
  return undefined;
}

export async function paypalAccessToken(): Promise<string> {
  const id = process.env.PAYPAL_CLIENT_ID;
  const secret = process.env.PAYPAL_CLIENT_SECRET;
  if (!id || !secret) throw new Error("PayPal is not configured (missing PAYPAL_CLIENT_ID / PAYPAL_CLIENT_SECRET).");
  const basic = Buffer.from(`${id}:${secret}`).toString("base64");
  const res = await fetch(`${paypalBaseUrl()}/v1/oauth2/token`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${basic}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: "grant_type=client_credentials",
  });
  if (!res.ok) throw new Error(`PayPal token error: ${res.status} ${await res.text()}`);
  const json = (await res.json()) as { access_token: string };
  return json.access_token;
}

export async function paypalCreateSubscription(input: {
  planId: string;
  userId: string;
  email?: string;
  returnUrl: string;
  cancelUrl: string;
}): Promise<{ id: string; approveUrl: string }> {
  const token = await paypalAccessToken();
  const res = await fetch(`${paypalBaseUrl()}/v1/billing/subscriptions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      Prefer: "return=representation",
    },
    body: JSON.stringify({
      plan_id: input.planId,
      custom_id: input.userId,
      subscriber: input.email ? { email_address: input.email } : undefined,
      application_context: {
        brand_name: "StackShield",
        user_action: "SUBSCRIBE_NOW",
        return_url: input.returnUrl,
        cancel_url: input.cancelUrl,
      },
    }),
  });
  if (!res.ok) throw new Error(`PayPal create subscription failed: ${res.status} ${await res.text()}`);
  const json = (await res.json()) as { id: string; links: Array<{ rel: string; href: string }> };
  const approve = json.links.find((l) => l.rel === "approve")?.href;
  if (!approve) throw new Error("PayPal did not return an approval link.");
  return { id: json.id, approveUrl: approve };
}

export async function paypalGetSubscription(id: string): Promise<any> {
  const token = await paypalAccessToken();
  const res = await fetch(`${paypalBaseUrl()}/v1/billing/subscriptions/${id}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error(`PayPal get subscription failed: ${res.status} ${await res.text()}`);
  return res.json();
}

export async function paypalCancelSubscription(id: string, reason = "User requested cancellation"): Promise<void> {
  const token = await paypalAccessToken();
  const res = await fetch(`${paypalBaseUrl()}/v1/billing/subscriptions/${id}/cancel`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ reason }),
  });
  if (!res.ok && res.status !== 204) {
    throw new Error(`PayPal cancel failed: ${res.status} ${await res.text()}`);
  }
}

export async function paypalVerifyWebhook(headers: Headers, rawBody: string): Promise<boolean> {
  const webhookId = process.env.PAYPAL_WEBHOOK_ID;
  if (!webhookId) return false;
  const token = await paypalAccessToken();
  const payload = {
    auth_algo: headers.get("paypal-auth-algo"),
    cert_url: headers.get("paypal-cert-url"),
    transmission_id: headers.get("paypal-transmission-id"),
    transmission_sig: headers.get("paypal-transmission-sig"),
    transmission_time: headers.get("paypal-transmission-time"),
    webhook_id: webhookId,
    webhook_event: JSON.parse(rawBody),
  };
  const res = await fetch(`${paypalBaseUrl()}/v1/notifications/verify-webhook-signature`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) return false;
  const json = (await res.json()) as { verification_status: string };
  return json.verification_status === "SUCCESS";
}

export function planKeyFromPlanId(planId: string | null | undefined): PaypalPlanKey | null {
  if (!planId) return null;
  if (planId === process.env.PAYPAL_PLAN_STARTER) return "starter";
  if (planId === process.env.PAYPAL_PLAN_PRO) return "pro";
  if (planId === process.env.PAYPAL_PLAN_TEAM) return "team";
  return null;
}
