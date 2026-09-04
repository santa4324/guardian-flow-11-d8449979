/**
 * Manual scan trigger for testing scheduled scans, drift detection, and Telegram alerts.
 * This bypasses the cron schedule and runs a scan immediately for one project.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { logInfo, logWarn } from "./observability";
import {
  runScanForProvider,
  severitySummary,
  detectDrift,
  getPreviousFindings,
  markNewFindings,
  esc,
} from "./scan-runner";

/**
 * Run a scan for a specific provider/project, save results, detect drift, and send alerts.
 */
export const manualScanTrigger = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({
      provider: z.enum(["supabase", "github", "vercel"]),
      projectRef: z.string().min(1),
    }),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const userId = context.userId;
    const { provider, projectRef } = data;

    logInfo(
      { event: "manual_scan.start", endpoint: "manualScanTrigger", userId },
      { provider, projectRef },
    );

    // ── Run the real scan ─────────────────────────────────────────
    const findings = await runScanForProvider(userId, provider, projectRef);

    // ── Drift detection (compare with the previous scan BEFORE saving) ──
    let previousFindings: any[] = [];
    try {
      previousFindings = await getPreviousFindings(supabaseAdmin, userId, provider, projectRef);
    } catch {
      // scan_results table may not exist yet — first scan, all findings are "new"
      previousFindings = [];
    }
    const newFindings = detectDrift(findings, previousFindings);
    const markedFindings = markNewFindings(findings, newFindings);

    // ── Save results to scan_results ──────────────────────────────
    const severity = severitySummary(findings);
    let savedResultId: string | null = null;
    try {
      const { data: inserted, error: insertErr } = await (supabaseAdmin as any)
        .from("scan_results")
        .insert({
          user_id: userId,
          provider,
          project_ref: projectRef,
          findings: markedFindings,
          severity_summary: severity,
        })
        .select("id")
        .maybeSingle();
      if (insertErr) {
        logWarn({ event: "manual_scan.save_failed" }, { error: insertErr.message });
      } else {
        savedResultId = inserted?.id ?? null;
      }
    } catch (e) {
      // scan_results table may not exist yet — that's OK
      logWarn({ event: "manual_scan.save_failed" }, { error: (e as Error).message });
    }

    // ── Send Telegram alert if drift detected ─────────────────────
    let telegramSent = false;
    if (newFindings.length > 0) {
      try {
        const { data: profile } = await (supabaseAdmin as any)
          .from("profiles")
          .select("telegram_chat_id")
          .eq("id", userId)
          .maybeSingle();
        const chatId = (profile as any)?.telegram_chat_id;
        const token = process.env.TELEGRAM_BOT_TOKEN;

        if (chatId && token) {
          const sev = severitySummary(newFindings);
          const sevLines = Object.entries(sev)
            .filter(([, c]) => c > 0)
            .map(([s, c]) => `  ${s}: ${c}`)
            .join("\n");
          const findingList = newFindings
            .slice(0, 5)
            .map((f) => `  • ${f.message ?? f.rule ?? f.id}`)
            .join("\n");

          const message = [
            `🛡️ <b>StackShield Drift Alert</b>`,
            ``,
            `Project: <code>${esc(projectRef)}</code> (${esc(provider)})`,
            `New findings: <b>${newFindings.length}</b>`,
            ``,
            `<b>Severity:</b>`,
            sevLines,
            ``,
            `<b>Details:</b>`,
            findingList,
            newFindings.length > 5 ? `  ... and ${newFindings.length - 5} more` : ``,
            ``,
            `<a href="https://stackshield.org/scan">View in dashboard →</a>`,
          ]
            .filter(Boolean)
            .join("\n");

          await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              chat_id: chatId,
              text: message,
              parse_mode: "HTML",
              disable_web_page_preview: true,
            }),
          });
          telegramSent = true;
          logInfo(
            { event: "drift_alert.sent", userId },
            { provider, projectRef, findingsCount: newFindings.length },
          );
        }
      } catch (e) {
        logWarn({ event: "drift_alert.failed" }, { error: (e as Error).message });
      }
    }

    logInfo(
      { event: "manual_scan.complete", userId },
      {
        provider,
        projectRef,
        totalFindings: findings.length,
        newFindings: newFindings.length,
        telegramSent,
      },
    );

    // Purge scan results older than 30 days (data retention policy)
    await purgeOldScanResults();

    return {
      ok: true as const,
      findings: markedFindings,
      severity,
      newFindings: newFindings.map((f) => ({ ...f, is_new: true })),
      telegramSent,
      savedResultId,
      scanCount:
        (
          await (supabaseAdmin as any)
            .from("scan_results")
            .select("id", { count: "exact", head: true })
            .eq("user_id", userId)
            .eq("provider", provider)
            .eq("project_ref", projectRef)
        ).count ?? 0,
    };
  });

/**
 * Get scan history for a provider/project.
 */
export const getScanHistory = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({
      provider: z.enum(["supabase", "github", "vercel"]),
      projectRef: z.string().min(1),
    }),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: scans, error } = await (supabaseAdmin as any)
      .from("scan_results")
      .select("id, findings, severity_summary, scanned_at")
      .eq("user_id", context.userId)
      .eq("provider", data.provider)
      .eq("project_ref", data.projectRef)
      .order("scanned_at", { ascending: false })
      .limit(10);

    if (error) throw new Error(error.message);
    return { scans: scans ?? [] };
  });

/**
 * Get the user's Telegram connection status.
 */
export const getTelegramStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: profile } = await (supabaseAdmin as any)
      .from("profiles")
      .select("telegram_chat_id, email")
      .eq("id", context.userId)
      .maybeSingle();

    return {
      connected: !!(profile as any)?.telegram_chat_id,
      chatId: (profile as any)?.telegram_chat_id ?? null,
    };
  });

/**
 * Send a test Telegram alert to the current user's linked chat.
 * Lets a user confirm delivery (bot token + webhook) without waiting for real drift.
 */
export const sendTelegramTestAlert = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: profile } = await (supabaseAdmin as any)
      .from("profiles")
      .select("telegram_chat_id")
      .eq("id", context.userId)
      .maybeSingle();
    const chatId = (profile as any)?.telegram_chat_id;
    const token = process.env.TELEGRAM_BOT_TOKEN;

    if (!chatId || !token) {
      return {
        ok: true as const,
        sent: false,
        reason: !token ? "TELEGRAM_BOT_TOKEN not set on the server" : "No Telegram chat linked yet",
      };
    }

    const message = [
      `🛡️ <b>StackShield Test Alert</b>`,
      ``,
      `This is a test message. Real drift alerts will look like this when new security issues are found.`,
      ``,
      `<a href="https://stackshield.org/scan">Open dashboard →</a>`,
    ].join("\n");

    try {
      const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: chatId,
          text: message,
          parse_mode: "HTML",
          disable_web_page_preview: true,
        }),
      });
      if (!res.ok) {
        logWarn({ event: "telegram.test_failed" }, { userId: context.userId, status: res.status, body: (await res.text()).slice(0, 200) });
        return { ok: true as const, sent: false, reason: `Telegram API ${res.status}` };
      }
      logInfo({ event: "telegram.test_sent", userId: context.userId }, { chatId: `${String(chatId).slice(0, 3)}***` });
      return { ok: true as const, sent: true, reason: undefined };
    } catch (e) {
      logWarn({ event: "telegram.test_failed" }, { userId: context.userId, error: (e as Error).message });
      return { ok: true as const, sent: false, reason: (e as Error).message };
    }
  });

/**
 * Delete scan results older than 30 days.
 * Called automatically after each manual scan to enforce data retention.
 */
export async function purgeOldScanResults(): Promise<number> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const cutoff = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
  const { data, error } = await (supabaseAdmin as any)
    .from("scan_results")
    .delete()
    .lt("scanned_at", cutoff)
    .select("id");
  if (error) {
    logWarn({ event: "scan_results.purge_failed" }, { error: error.message });
    return 0;
  }
  const count = data?.length ?? 0;
  if (count > 0) {
    logInfo({ event: "scan_results.purged" }, { count, cutoff });
  }
  return count;
}
