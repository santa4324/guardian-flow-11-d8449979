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
  purgeOldScanResults,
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

    // ── Telegram: exactly one message per run, matching the cron worker ──
    // This used to fire only when drift was detected, so a clean run sent
    // nothing — which made "Run scan now" useless for verifying the bot and
    // meant a healthy result produced no evidence the scan had happened.
    let telegramSent = false;
    let telegramError: string | null = null;
    try {
      const { data: profile } = await (supabaseAdmin as any)
        .from("profiles")
        .select("telegram_chat_id")
        .eq("id", userId)
        .maybeSingle();
      const chatId = (profile as any)?.telegram_chat_id;
      const token = process.env.TELEGRAM_BOT_TOKEN;

      if (!chatId) {
        telegramError = "No Telegram chat linked for this account";
        logWarn({ event: "drift_alert.skipped", userId }, { reason: "no_telegram_chat" });
      } else if (!token) {
        telegramError = "TELEGRAM_BOT_TOKEN is not set on the server";
        logWarn({ event: "drift_alert.skipped", userId }, { reason: "no_bot_token" });
      } else {
        const sev = severitySummary(newFindings);
        const sevLines =
          Object.entries(sev)
            .filter(([, c]) => c > 0)
            .map(([s, c]) => `  ${s}: ${c}`)
            .join("\n") || "  none";
        const findingList = newFindings
          .slice(0, 5)
          .map((f) => `  • ${esc(String(f.message ?? f.rule ?? f.id))}`)
          .join("\n");

        const message = [
          newFindings.length > 0
            ? `🛡️ <b>StackShield Drift Alert</b>`
            : `🛡️ <b>StackShield Scan Complete</b>`,
          ``,
          `Project: <code>${esc(projectRef)}</code> (${esc(provider)})`,
          `New findings: <b>${newFindings.length}</b> · Current findings: <b>${findings.length}</b>`,
          ``,
          newFindings.length > 0
            ? `<b>Severity:</b>\n${sevLines}\n\n<b>Details:</b>\n${findingList}${
                newFindings.length > 5 ? `\n  ... and ${newFindings.length - 5} more` : ""
              }`
            : `Everything is fine. ✅ No new security issues detected since the previous scan.`,
          ``,
          `<a href="https://stackshield.org/scan">View in dashboard →</a>`,
        ].join("\n");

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
        if (res.ok) {
          telegramSent = true;
          logInfo(
            { event: "drift_alert.sent", userId },
            { provider, projectRef, findingsCount: newFindings.length },
          );
        } else {
          // Surface Telegram's own error (bad chat id, bot blocked, …) instead
          // of silently treating the send as done.
          const detail = await res.text().catch(() => "");
          telegramError = `Telegram ${res.status}: ${detail.slice(0, 160)}`;
          logWarn({ event: "drift_alert.failed", userId }, { error: telegramError });
        }
      }
    } catch (e) {
      telegramError = (e as Error).message;
      logWarn({ event: "drift_alert.failed", userId }, { error: telegramError });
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
    await purgeOldScanResults(supabaseAdmin);

    return {
      ok: true as const,
      findings: markedFindings,
      severity,
      newFindings: newFindings.map((f) => ({ ...f, is_new: true })),
      telegramSent,
      telegramError,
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
        logWarn(
          { event: "telegram.test_failed" },
          { userId: context.userId, status: res.status, body: (await res.text()).slice(0, 200) },
        );
        return { ok: true as const, sent: false, reason: `Telegram API ${res.status}` };
      }
      logInfo(
        { event: "telegram.test_sent", userId: context.userId },
        { chatId: `${String(chatId).slice(0, 3)}***` },
      );
      return { ok: true as const, sent: true, reason: undefined };
    } catch (e) {
      logWarn(
        { event: "telegram.test_failed" },
        { userId: context.userId, error: (e as Error).message },
      );
      return { ok: true as const, sent: false, reason: (e as Error).message };
    }
  });

/**
 * Mint a one-time Telegram link code for the signed-in user.
 *
 * SECURITY (fixes scan finding C1): linking previously trusted a raw user ID
 * inside the unauthenticated Telegram webhook, so anyone who learned a
 * victim's user ID could redirect the victim's alerts to their own chat.
 * Codes are single-use, expire after 15 minutes, and can only be minted by
 * the authenticated account — the webhook redeems them instead of trusting
 * caller-supplied identifiers.
 */
export const createTelegramLinkCode = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // Invalidate the user's previous unused codes (one live code at a time).
    await (supabaseAdmin as any)
      .from("telegram_link_codes")
      .update({ expires_at: new Date().toISOString() })
      .eq("user_id", context.userId)
      .is("used_at", null);

    const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O/1/I lookalikes
    const bytes = new Uint8Array(8);
    crypto.getRandomValues(bytes);
    let code = "";
    for (const b of bytes) code += alphabet[b % alphabet.length];

    const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
    const { error } = await (supabaseAdmin as any).from("telegram_link_codes").insert({
      user_id: context.userId,
      code,
      expires_at: expiresAt,
    });
    if (error) {
      logWarn({ event: "telegram.link_code.create_failed", userId: context.userId }, error as any);
      return { ok: false as const, error: "Could not create a link code. Please try again." };
    }
    logInfo({ event: "telegram.link_code.created", userId: context.userId }, {});
    return { ok: true as const, code, expiresAt };
  });

/**
 * Redeem a one-time link code on behalf of an authenticated Telegram chat.
 * Server-internal helper used by the Telegram webhook after a successful
 * Telegram-side validation (secret path segment). Never expose via RPC.
 */
export async function consumeTelegramLinkCode(
  code: string,
  chatId: string,
): Promise<{ ok: true; userId: string } | { ok: false; reason: "not_found" | "expired" | "used" }> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: row } = await (supabaseAdmin as any)
    .from("telegram_link_codes")
    .select("id, user_id, expires_at, used_at")
    .eq("code", code.trim().toUpperCase())
    .maybeSingle();
  if (!row) return { ok: false, reason: "not_found" };
  if ((row as any).used_at) return { ok: false, reason: "used" };
  if (new Date((row as any).expires_at).getTime() < Date.now()) {
    return { ok: false, reason: "expired" };
  }
  const { error } = await (supabaseAdmin as any)
    .from("telegram_link_codes")
    .update({ used_at: new Date().toISOString(), used_by_chat_id: chatId })
    .eq("id", (row as any).id)
    .is("used_at", null); // conditional update = race-safe single use
  if (error) return { ok: false, reason: "not_found" };
  return { ok: true, userId: (row as any).user_id };
}
