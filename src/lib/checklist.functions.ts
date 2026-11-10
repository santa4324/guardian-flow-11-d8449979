import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { resolvePlan } from "./ai-fix-quota.functions";
import type { Plan } from "./entitlement";

/**
 * Entitlement check for the Production Readiness Checklist.
 *
 * The PDF has no public URL: `downloadChecklist` streams its bytes only after
 * this same check passes server-side. `resolvePlan` reads the `subscriptions`
 * row, which only the signature-verified Polar webhook (and the owner-only
 * admin switcher) can write — never the user's own client.
 */
type SupabaseClientLike = Parameters<typeof resolvePlan>[0];
type ClaimsLike = Parameters<typeof resolvePlan>[2];

async function paidPlanFor(
  supabase: SupabaseClientLike,
  userId: string,
  claims: ClaimsLike,
): Promise<Plan | null> {
  const plan = await resolvePlan(supabase, userId, claims);
  // Whitelist paid tiers instead of only excluding "free": an unknown or
  // corrupted plan value must never unlock the checklist.
  return plan === "starter" || plan === "pro" || plan === "team" ? plan : null;
}

/** Access probe for the UI; returns no file bytes. */
export const getChecklistDownload = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const plan = await paidPlanFor(context.supabase, context.userId, context.claims);
    if (!plan) {
      return { allowed: false as const, plan: "free" as const };
    }
    return { allowed: true as const, plan };
  });

/**
 * Returns the checklist as base64, but only for users on a paid plan
 * (Starter / Pro / Team). Free users get `{ ok: false }` and no bytes.
 *
 * POST (not GET) so no intermediary can cache one paying user's PDF response
 * and serve it to someone else. The entitlement is re-checked here rather than
 * trusting the earlier `getChecklistDownload` probe.
 */
export const downloadChecklist = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const plan = await paidPlanFor(context.supabase, context.userId, context.claims);
    if (!plan) {
      return { ok: false as const, plan: "free" as const };
    }
    const { checklistPdfBase64, CHECKLIST_PDF_FILENAME } = await import("./checklist-pdf.server");
    return {
      ok: true as const,
      plan,
      filename: CHECKLIST_PDF_FILENAME,
      base64: checklistPdfBase64(),
    };
  });
