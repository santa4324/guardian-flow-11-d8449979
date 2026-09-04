/**
 * Save scan results to the scan_results table after each UI scan.
 * This is called automatically from the ScanView after each provider scan completes.
 *
 * Also performs drift detection: findings that weren't in the previous scan
 * for this project are marked is_new: true before saving, and returned so the
 * UI can surface "N new finding(s) since last scan".
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { logInfo, logWarn } from "./observability";
import { severitySummary, detectDrift, getPreviousFindings, markNewFindings } from "./scan-runner";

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

    const severity = severitySummary(data.findings ?? []);

    // Drift detection: compare with the previous scan BEFORE saving this one
    let newFindings: any[] = [];
    let previousScanExists = false;
    try {
      const previousFindings = await getPreviousFindings(
        supabaseAdmin,
        context.userId,
        data.provider,
        data.projectRef,
      );
      previousScanExists = previousFindings.length > 0;
      newFindings = detectDrift(data.findings ?? [], previousFindings);
    } catch {
      // scan_results table may not exist yet — skip drift detection
    }
    const markedFindings = markNewFindings(data.findings ?? [], newFindings);

    logInfo(
      { event: "scan_result.saving", endpoint: "saveScanResult", userId: context.userId },
      {
        provider: data.provider,
        projectRef: data.projectRef,
        findingsCount: data.findings?.length ?? 0,
        newFindings: newFindings.length,
      },
    );

    let savedResultId: string | null = null;
    try {
      const { data: inserted, error } = await (supabaseAdmin as any)
        .from("scan_results")
        .insert({
          user_id: context.userId,
          provider: data.provider,
          project_ref: data.projectRef,
          findings: markedFindings,
          severity_summary: severity,
        })
        .select("id")
        .maybeSingle();

      if (error) {
        logWarn(
          { event: "scan_result.save_failed" },
          { error: error.message, code: error.code, provider: data.provider },
        );
      } else {
        savedResultId = inserted?.id ?? null;
        logInfo(
          { event: "scan_result.saved", endpoint: "saveScanResult", userId: context.userId },
          { provider: data.provider, resultId: savedResultId },
        );
      }
    } catch (e) {
      logWarn(
        { event: "scan_result.save_exception" },
        { error: (e as Error).message, provider: data.provider },
      );
    }

    return {
      ok: true as const,
      savedResultId,
      // New findings since the last scan — only meaningful when a previous
      // scan exists (otherwise the first scan would flag everything as drift).
      newFindings: previousScanExists ? newFindings : [],
      newFindingsCount: previousScanExists ? newFindings.length : 0,
    };
  });
