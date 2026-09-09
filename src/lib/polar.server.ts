// Server-only Polar REST helpers. Never import from client bundles.
// Uses POLAR_ENV ("sandbox" | "production") and matching *_SANDBOX suffixed vars in sandbox.

import { fetchWithTimeout, TIMEOUT_MS } from "./fetch-timeout";

export type PolarPlanKey = "starter" | "pro";

export function polarIsSandbox(): boolean {
  return String(process.env.POLAR_ENV ?? "production").toLowerCase() === "sandbox";
}

export function polarBaseUrl(): string {
  return polarIsSandbox() ? "https://sandbox-api.polar.sh" : "https://api.polar.sh";
}

export function polarAccessToken(): string {
  const token = polarIsSandbox()
    ? process.env.POLAR_SANDBOX_TOKEN ?? process.env.POLAR_ACCESS_TOKEN
    : process.env.POLAR_ACCESS_TOKEN;
  if (!token) {
    // Polar is optional — billing features degrade gracefully when not configured.
    // Return a sentinel that calling code should handle.
    return '';
  }
  return token;
}

export function polarProductIdFor(plan: PolarPlanKey): string | undefined {
  const sandbox = polarIsSandbox();
  const envName = sandbox
    ? plan === "starter"
      ? "POLAR_PRODUCT_STARTER_SANDBOX"
      : "POLAR_PRODUCT_PRO_SANDBOX"
    : plan === "starter"
      ? "POLAR_PRODUCT_STARTER"
      : "POLAR_PRODUCT_PRO";
  // Hardcoded live fallbacks so production checkout works even if env injection fails at build time.
  const LIVE_FALLBACK: Record<PolarPlanKey, string> = {
    starter: "2f015e18-a024-4561-8293-77c8acb4cd95",
    pro: "93dc6139-1c7f-448f-8307-61e7756504fe",
  };
  const raw = process.env[envName] ?? (sandbox
    ? plan === "starter"
      ? process.env.POLAR_SANDBOX_STARTER
      : process.env.POLAR_SANDBOX_PRO
    : undefined);
  let trimmed = typeof raw === "string" ? raw.trim() : undefined;
  if (!trimmed && !sandbox) trimmed = LIVE_FALLBACK[plan];
  console.log(
    `[polar] polarProductIdFor plan=${plan} env=${envName} sandbox=${sandbox} ` +
      `present=${raw !== undefined} rawLen=${raw?.length ?? 0} trimmedLen=${trimmed?.length ?? 0} ` +
      `value=${trimmed ? trimmed : "<empty>"}`,
  );
  if (!trimmed) {
    console.warn(
      `[polar] misconfigured: ${envName} is missing or empty ` +
        `(POLAR_ENV=${process.env.POLAR_ENV ?? "production"}). ` +
        `Checkout for ${plan} plan will be unavailable.`,
    );
    return undefined;
  }
  return trimmed;
}


export function polarPlanKeyFromProductId(productId?: string | null): PolarPlanKey | undefined {
  if (!productId) return undefined;
  const map: Record<string, PolarPlanKey> = {
    "2f015e18-a024-4561-8293-77c8acb4cd95": "starter",
    "93dc6139-1c7f-448f-8307-61e7756504fe": "pro",
  };
  if (process.env.POLAR_PRODUCT_STARTER) map[process.env.POLAR_PRODUCT_STARTER] = "starter";
  if (process.env.POLAR_PRODUCT_PRO) map[process.env.POLAR_PRODUCT_PRO] = "pro";
  if (process.env.POLAR_PRODUCT_STARTER_SANDBOX) map[process.env.POLAR_PRODUCT_STARTER_SANDBOX] = "starter";
  if (process.env.POLAR_PRODUCT_PRO_SANDBOX) map[process.env.POLAR_PRODUCT_PRO_SANDBOX] = "pro";
  if (process.env.POLAR_SANDBOX_STARTER) map[process.env.POLAR_SANDBOX_STARTER] = "starter";
  if (process.env.POLAR_SANDBOX_PRO) map[process.env.POLAR_SANDBOX_PRO] = "pro";
  return map[productId];
}

export async function polarCreateCheckout(input: {
  productId: string;
  userId: string;
  email?: string;
  successUrl: string;
}): Promise<{ id: string; url: string }> {
  const res = await fetchWithTimeout(
    `${polarBaseUrl()}/v1/checkouts/`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${polarAccessToken()}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        products: [input.productId],
        success_url: input.successUrl,
        external_customer_id: input.userId,
        customer_email: input.email,
        metadata: { user_id: input.userId },
      }),
    },
    TIMEOUT_MS.polar,
    "Polar",
  );
  if (!res.ok) {
    throw new Error(`Polar checkout error: ${res.status} ${await res.text()}`);
  }
  const json = (await res.json()) as { id: string; url: string };
  return { id: json.id, url: json.url };
}

export async function polarGetCheckout(id: string): Promise<any> {
  const res = await fetchWithTimeout(
    `${polarBaseUrl()}/v1/checkouts/${id}`,
    { headers: { Authorization: `Bearer ${polarAccessToken()}` } },
    TIMEOUT_MS.polar,
    "Polar",
  );
  if (!res.ok) throw new Error(`Polar get checkout error: ${res.status} ${await res.text()}`);
  return res.json();
}

export async function polarCreatePortalSession(userId: string): Promise<{ url: string }> {
  const res = await fetchWithTimeout(
    `${polarBaseUrl()}/v1/customer-sessions/`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${polarAccessToken()}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ external_customer_id: userId }),
    },
    TIMEOUT_MS.polar,
    "Polar",
  );
  if (!res.ok) throw new Error(`Polar portal error: ${res.status} ${await res.text()}`);
  const json = (await res.json()) as { customer_portal_url: string };
  return { url: json.customer_portal_url };
}

// Schedules cancellation at the end of the current billing period so the user
// retains access until then. Polar will emit `subscription.revoked` when the
// period actually ends, and our webhook flips the plan to free at that point.
export async function polarRevokeSubscription(subscriptionId: string): Promise<void> {
  const res = await fetchWithTimeout(
    `${polarBaseUrl()}/v1/subscriptions/${subscriptionId}`,
    {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${polarAccessToken()}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ cancel_at_period_end: true }),
    },
    TIMEOUT_MS.polar,
    "Polar",
  );
  if (!res.ok && res.status !== 404) {
    throw new Error(`Polar cancel error: ${res.status} ${await res.text()}`);
  }
}

// Updates an existing Polar subscription to a different product (plan change).
// proration_behavior=invoice charges the prorated difference immediately, and
// the plan change takes effect right away rather than at the next period.
export async function polarUpdateSubscriptionProduct(
  subscriptionId: string,
  productId: string,
): Promise<any> {
  const res = await fetchWithTimeout(
    `${polarBaseUrl()}/v1/subscriptions/${subscriptionId}`,
    {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${polarAccessToken()}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ product_id: productId, proration_behavior: "invoice" }),
    },
    TIMEOUT_MS.polar,
    "Polar",
  );
  if (!res.ok) {
    throw new Error(`Polar update subscription error: ${res.status} ${await res.text()}`);
  }
  return res.json();
}

// Revokes a subscription immediately (no access until period end, no further
// invoices). Used on account deletion, where the user loses login access and
// must not keep being billed. 404 is treated as already-gone.
export async function polarRevokeSubscriptionNow(subscriptionId: string): Promise<void> {
  const res = await fetchWithTimeout(
    `${polarBaseUrl()}/v1/subscriptions/${subscriptionId}`,
    { method: "DELETE", headers: { Authorization: `Bearer ${polarAccessToken()}` } },
    TIMEOUT_MS.polar,
    "Polar",
  );
  if (!res.ok && res.status !== 404) {
    throw new Error(`Polar revoke error: ${res.status} ${await res.text()}`);
  }
}
