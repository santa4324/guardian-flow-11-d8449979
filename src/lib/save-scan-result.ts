/**
 * Save scan results to the scan_results table after each UI scan.
 * This is called automatically from the ScanView after each provider scan completes.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { logWarn } from "./observability";

export const saveScanResult = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({
      provider: z.enum(["supabase", "github", "vercel"]),
      projectRef: z.string().min(1),
      findings: z.any(),
      scannedTables: z.number().optional(),
      scannedFiles: z.number().optional(),
      scannedEnvs: z.number().optional(),
    }),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // Build severity summary from findings
    const severity: Record<string, number> = { critical: 0, high: 0, medium: 0, low: 0 };
    for (const f of data.findings) {
      const text = JSON.stringify(f).toLowerCase();
      if (text.includes("rls") && (text.includes("disabled") || text.includes("missing"))) severity.critical++;
      else if (text.includes("service_role") || text.includes("secret") || text.includes("leaked")) severity.high++;
      else if (text.includes("cors") || text.includes("header") || text.includes("exposed")) severity.medium++;
      else severity.low++;
    }

    try {
      const { error } = await (supabaseAdmin as any)
        .from("scan_results")
        .insert({
          user_id: context.userId,
          provider: data.provider,
          project_ref: data.projectRef,
          findings: data.findings,
          severity_summary: severity,
        });

      if (error) {
        logWarn({ event: "scan_result.save_failed" }, { error: error.message, provider: data.provider });
      }
    } catch (e) {
      // scan_results table may not exist — that's OK, scan still worked
      logWarn({ event: "scan_result.save_failed" }, { error: (e as Error).message });
    }

    return { ok: true as const };
  });
