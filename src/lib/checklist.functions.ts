import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { resolvePlan } from "./ai-fix-quota.functions";
// Served from public/ so it deploys with the Pages build. The asset URL this
// used to point at (/__l5e/assets-v1/...) was hosted by Lovable and 404s here.
const CHECKLIST_URL =
  "/downloads/stackshield-production-readiness-checklist-7b186d92.pdf";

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
      url: CHECKLIST_URL,
      filename: "stackshield-production-readiness-checklist.pdf",
    };
  });
