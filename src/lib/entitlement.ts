export type Plan = "free" | "starter" | "pro" | "team";

export type Entitlement = {
  plan: Plan;
  source: "admin_role" | "owner_email" | "subscription" | "free_default";
  subscription_user_id: string;
  subscription_status: string | null;
  owner_user_id: string | null;
  resolution_checks?: {
    admin_role: boolean;
    profile_email_match: boolean;
    auth_email_match: boolean;
    profile_found: boolean;
    subscription_found: boolean;
    lookup_errors?: { profile?: string | null; auth?: string | null; subscription?: string | null };
  };
};

/** Pure mapping used by the database resolver and entitlement regression tests. */
export function entitlementFromRecords(input: {
  userId: string;
  profileEmail?: string | null;
  ownerEmail: string;
  admin: boolean;
  authEmail?: string | null;
  lookupErrors?: { profile?: string | null; auth?: string | null; subscription?: string | null };
  subscription?: { plan?: string | null; status?: string | null; current_period_end?: string | null } | null;
}): Entitlement {
  const owner = (input.profileEmail ?? "").trim().toLowerCase() === input.ownerEmail.trim().toLowerCase();
  const authOwner = (input.authEmail ?? "").trim().toLowerCase() === input.ownerEmail.trim().toLowerCase();
  const checks = (subscriptionFound: boolean) => ({
    admin_role: input.admin,
    profile_email_match: owner,
    auth_email_match: authOwner,
    profile_found: Boolean(input.profileEmail),
    subscription_found: subscriptionFound,
    lookup_errors: input.lookupErrors,
  });
  if (owner) {
    return { plan: "pro", source: input.admin ? "admin_role" : "owner_email", subscription_user_id: input.userId, subscription_status: null, owner_user_id: input.userId, resolution_checks: checks(Boolean(input.subscription)) };
  }
  if (authOwner) {
    return { plan: "pro", source: input.admin ? "admin_role" : "owner_email", subscription_user_id: input.userId, subscription_status: null, owner_user_id: input.userId, resolution_checks: checks(Boolean(input.subscription)) };
  }
  if (input.admin) {
    return { plan: "pro", source: "admin_role", subscription_user_id: input.userId, subscription_status: null, owner_user_id: null, resolution_checks: checks(Boolean(input.subscription)) };
  }
  const subscription = input.subscription;
  if (!subscription) return { plan: "free", source: "free_default", subscription_user_id: input.userId, subscription_status: null, owner_user_id: null, resolution_checks: checks(false) };
  // `active` is a live subscription. `canceled` means the cancellation is
  // scheduled: Polar keeps the customer's benefits until current_period_end,
  // so the paid plan has to survive until that date. Everything else
  // (revoked, past_due, ...) drops to Free immediately.
  const status = String(subscription.status ?? "").toLowerCase();
  if (status !== "active" && status !== "canceled")
    return { plan: "free", source: "subscription", subscription_user_id: input.userId, subscription_status: subscription.status ?? null, owner_user_id: null, resolution_checks: checks(true) };
  const periodEndMs = subscription.current_period_end
    ? Date.parse(subscription.current_period_end)
    : Number.NaN;
  // A canceled row with no usable period end cannot prove the customer paid
  // for more time, so it is safer to treat it as ended.
  if (status === "canceled" && !Number.isFinite(periodEndMs))
    return { plan: "free", source: "subscription", subscription_user_id: input.userId, subscription_status: "expired", owner_user_id: null, resolution_checks: checks(true) };
  if (Number.isFinite(periodEndMs) && periodEndMs < Date.now())
    return { plan: "free", source: "subscription", subscription_user_id: input.userId, subscription_status: "expired", owner_user_id: null, resolution_checks: checks(true) };
  return { plan: (subscription.plan as Plan) ?? "free", source: "subscription", subscription_user_id: input.userId, subscription_status: status, owner_user_id: null, resolution_checks: checks(true) };
}
