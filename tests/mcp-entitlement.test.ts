import assert from "node:assert/strict";
import test from "node:test";
import { entitlementFromRecords } from "../src/lib/entitlement.ts";

const owner = { userId: "owner-user", profileEmail: "uniquedecor208@gmail.com", ownerEmail: "uniquedecor208@gmail.com", admin: false };

test("MCP Pro owner is allowed for GitHub and Supabase through the same entitlement", () => {
  const entitlement = entitlementFromRecords(owner);
  assert.equal(entitlement.plan, "pro");
  assert.equal(entitlement.owner_user_id, "owner-user");
  assert.equal(entitlement.plan, entitlementFromRecords(owner).plan);
});

test("free users are denied by the fix entitlement", () => {
  const entitlement = entitlementFromRecords({ userId: "free-user", ownerEmail: owner.ownerEmail, admin: false });
  assert.equal(entitlement.plan, "free");
  assert.notEqual(entitlement.plan, "pro");
});

test("subscription expiry cannot be reported as Pro", () => {
  const entitlement = entitlementFromRecords({
    userId: "expired-user",
    ownerEmail: owner.ownerEmail,
    admin: false,
    subscription: { plan: "pro", status: "active", current_period_end: "2020-01-01T00:00:00.000Z" },
  });
  assert.equal(entitlement.plan, "free");
  assert.equal(entitlement.subscription_status, "expired");
});
