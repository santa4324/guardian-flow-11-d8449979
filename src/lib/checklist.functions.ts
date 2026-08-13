import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { resolvePlan } from "./ai-fix-quota.functions";
import checklistAsset from "@/assets/production-readiness-checklist.pdf.asset.json";

/**
 * Returns the download URL for the Production Readiness Checklist PDF,
 * but only for users on a paid plan (Starter / Pro). Free users get
 * { allowed: false } and no URL.
 */
export const getChecklistDownload = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const plan = await resolvePlan(context.supabase, context.userId, context.claims);
    if (plan === "free") {
      return { allowed: false as const, plan, url: null };
    }
    return {
      allowed: true as const,
      plan,
      url: checklistAsset.url,
      filename: "stackshield-production-readiness-checklist.pdf",
    };
  });
