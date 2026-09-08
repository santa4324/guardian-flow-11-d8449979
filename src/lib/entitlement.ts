export type Plan = "free" | "starter" | "pro" | "team";

export type Entitlement = {
  plan: Plan;
  source: "admin_role" | "owner_email" | "subscription" | "free_default";
  subscription_user_id: string;
  subscription_status: string | null;
  owner_user_id: string | null;
};

/** Pure mapping used by the database resolver and entitlement regression tests. */
export function entitlementFromRecords(input: {
  userId: string;
  profileEmail?: string | null;
  ownerEmail: string;
  admin: boolean;
  subscription?: { plan?: string | null; status?: string | null; current_period_end?: string | null } | null;
}): Entitlement {
  const owner = (input.profileEmail ?? "").trim().toLowerCase() === input.ownerEmail.trim().toLowerCase();
  if (owner) {
    return { plan: "pro", source: input.admin ? "admin_role" : "owner_email", subscription_user_id: input.userId, subscription_status: null, owner_user_id: input.userId };
  }
  if (input.admin) {
    return { plan: "pro", source: "admin_role", subscription_user_id: input.userId, subscription_status: null, owner_user_id: null };
  }
  const subscription = input.subscription;
  if (!subscription) return { plan: "free", source: "free_default", subscription_user_id: input.userId, subscription_status: null, owner_user_id: null };
  if (subscription.status !== "active") return { plan: "free", source: "subscription", subscription_user_id: input.userId, subscription_status: subscription.status ?? null, owner_user_id: null };
  if (subscription.current_period_end && new Date(subscription.current_period_end) < new Date()) return { plan: "free", source: "subscription", subscription_user_id: input.userId, subscription_status: "expired", owner_user_id: null };
  return { plan: (subscription.plan as Plan) ?? "free", source: "subscription", subscription_user_id: input.userId, subscription_status: subscription.status, owner_user_id: null };
}
