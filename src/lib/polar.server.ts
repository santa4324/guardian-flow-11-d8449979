// Server-only Polar REST helpers. Never import from client bundles.
// Uses POLAR_ENV ("sandbox" | "production") and matching *_SANDBOX suffixed vars in sandbox.

import { fetchWithTimeout, TIMEOUT_MS } from "./fetch-timeout";

export type PolarPlanKey = "starter" | "pro";

/** Polar API failure carrying the HTTP status, so callers can react to it. */
export class PolarApiError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "PolarApiError";
    this.status = status;
  }
}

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

export type PolarSubscription = {
  id?: string;
  status?: string;
  product_id?: string | null;
  amount?: number | null;
  currency?: string | null;
  recurring_interval?: string | null;
  current_period_start?: string | null;
  current_period_end?: string | null;
  cancel_at_period_end?: boolean | null;
  discount_id?: string | null;
};

export async function polarGetSubscription(id: string): Promise<PolarSubscription> {
  const res = await fetchWithTimeout(
    `${polarBaseUrl()}/v1/subscriptions/${encodeURIComponent(id)}`,
    { headers: { Authorization: `Bearer ${polarAccessToken()}` } },
    TIMEOUT_MS.polar,
    "Polar",
  );
  if (!res.ok) {
    throw new PolarApiError(
      res.status,
      `Polar get subscription error: ${res.status} ${await res.text()}`,
    );
  }
  return (await res.json()) as PolarSubscription;
}

/**
 * A product's fixed recurring price, in the smallest currency unit.
 *
 * Used to quote an upgrade before charging it: "Pro for the rest of this
 * period" is computed from this price and the seconds left in the cycle.
 * Returns null when the product has no fixed price (custom/free) or the API
 * refuses the read.
 */
export async function polarProductPrice(
  productId: string,
): Promise<{ amount: number; currency: string; interval?: string } | null> {
  const res = await fetchWithTimeout(
    `${polarBaseUrl()}/v1/products/${encodeURIComponent(productId)}`,
    { headers: { Authorization: `Bearer ${polarAccessToken()}` } },
    TIMEOUT_MS.polar,
    "Polar",
  );
  if (!res.ok) {
    console.warn(`[polar] product price lookup failed: ${res.status}`);
    return null;
  }
  const json = (await res.json()) as {
    currency?: string;
    prices?: Array<{
      amount_type?: string;
      price_amount?: number | null;
      price_currency?: string | null;
      recurring_interval?: string | null;
    }>;
  };
  const fixed = (json?.prices ?? []).find(
    (price) => price?.amount_type === "fixed" && typeof price?.price_amount === "number",
  );
  if (!fixed || typeof fixed.price_amount !== "number") return null;
  return {
    amount: fixed.price_amount,
    currency: String(fixed.price_currency ?? json?.currency ?? "usd").toUpperCase(),
    interval: fixed.recurring_interval ?? undefined,
  };
}

/**
 * Polar's own proration math, mirrored for display before the charge.
 *
 * Per Polar's docs it prorates per second: the old plan is credited for the
 * seconds left in the period and the new plan is charged for the same seconds,
 * so an upgrade owes the difference. Returns null when the period is unusable
 * (missing/expired dates), in which case no price can honestly be shown.
 */
export function computeProrationQuote(input: {
  oldPriceCents: number;
  newPriceCents: number;
  periodStartMs: number;
  periodEndMs: number;
  nowMs: number;
}): {
  creditCents: number;
  chargeCents: number;
  dueCents: number;
  daysRemaining: number;
} | null {
  const { oldPriceCents, newPriceCents, periodStartMs, periodEndMs, nowMs } = input;
  if (
    !Number.isFinite(periodStartMs) ||
    !Number.isFinite(periodEndMs) ||
    periodEndMs <= nowMs ||
    periodEndMs <= periodStartMs
  ) {
    return null;
  }
  const remainingSeconds = (periodEndMs - nowMs) / 1000;
  const totalSeconds = (periodEndMs - periodStartMs) / 1000;
  const ratio = remainingSeconds / totalSeconds;
  const creditCents = Math.round(Math.max(0, oldPriceCents) * ratio);
  const chargeCents = Math.round(Math.max(0, newPriceCents) * ratio);
  return {
    creditCents,
    chargeCents,
    dueCents: Math.max(0, chargeCents - creditCents),
    daysRemaining: Math.max(1, Math.ceil((periodEndMs - nowMs) / 86_400_000)),
  };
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
    // With proration_behavior=invoice Polar collects the prorated difference
    // inside this call and rolls the product change back if the card is
    // declined, answering 402/403. The status has to reach the caller so that a
    // decline can be reported as a decline instead of a raw API error.
    throw new PolarApiError(
      res.status,
      `Polar update subscription error: ${res.status} ${await res.text()}`,
    );
  }
  return res.json();
}

/**
 * Most recent order (invoice) for a subscription.
 *
 * Needed to confirm that an in-place plan change was actually paid: PATCHing the
 * subscription applies the new product immediately and invoices the proration
 * separately, so the PATCH response says nothing about whether the charge
 * cleared. Returns null when the order list can't be read.
 */
export type PolarOrder = {
  id?: string | null;
  status?: string;
  product_id?: string | null;
  subscription_id?: string | null;
  created_at?: string | null;
};

export async function polarLatestSubscriptionOrder(
  subscriptionId: string,
): Promise<{ reachable: boolean; order: PolarOrder | null }> {
  const res = await fetchWithTimeout(
    `${polarBaseUrl()}/v1/orders/?subscription_id=${encodeURIComponent(subscriptionId)}&limit=10`,
    { headers: { Authorization: `Bearer ${polarAccessToken()}` } },
    TIMEOUT_MS.polar,
    "Polar",
  );
  if (!res.ok) {
    // Distinguish "couldn't ask" from "no orders": callers must not block a
    // legitimate upgrade just because this lookup is unavailable.
    console.warn(`[polar] order lookup failed: ${res.status}`);
    return { reachable: false, order: null };
  }
  const json = (await res.json()) as { items?: PolarOrder[] };
  const items = json?.items ?? [];
  // Only orders belonging to this subscription; some API versions ignore the
  // filter, and another customer's paid order must never confirm this upgrade.
  const own = items.filter((o) => !o?.subscription_id || o.subscription_id === subscriptionId);
  const newest = [...own].sort((a, b) =>
    String(b?.created_at ?? "").localeCompare(String(a?.created_at ?? "")),
  )[0];
  return { reachable: true, order: newest ?? null };
}

/**
 * Waits for the order a plan change generates.
 *
 * The order list can lag the PATCH that triggered the change, and the newest
 * order before the change (the last paid cycle) must not be mistaken for the
 * prorated charge. So callers snapshot the latest order *before* PATCHing and
 * pass its id here: this returns once an order with a different id shows up,
 * or after the retry budget runs out (a switch Polar has nothing to bill for
 * never creates a new order).
 *
 * With `requirePaid`, a new order only satisfies the wait once it is `paid`, so
 * an off-session charge that is still settling is given the full budget instead
 * of being read as a decline.
 */
export async function polarWaitForNewOrder(
  subscriptionId: string,
  previousOrderId: string | null,
  opts: { attempts?: number; intervalMs?: number; requirePaid?: boolean } = {},
): Promise<{ reachable: boolean; order: PolarOrder | null }> {
  const attempts = Math.max(1, opts.attempts ?? 4);
  const intervalMs = Math.max(0, opts.intervalMs ?? 800);
  const isNew = (order: PolarOrder | null | undefined) =>
    Boolean(order) && (order?.id ?? null) !== previousOrderId;
  const satisfied = (order: PolarOrder | null) =>
    isNew(order) && (!opts.requirePaid || order?.status === "paid");
  let result = await polarLatestSubscriptionOrder(subscriptionId);
  for (let attempt = 1; attempt < attempts; attempt++) {
    if (!result.reachable) return result;
    if (satisfied(result.order)) return result;
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
    result = await polarLatestSubscriptionOrder(subscriptionId);
  }
  return result;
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
