/**
 * Scheduled scan worker.
 *
 * Finds all connections with an active scan schedule, runs the REAL scan logic
 * for each, saves results to scan_results, and detects drift (new findings
 * that weren't in the previous scan). Sends Telegram alerts for any new
 * findings — and an "everything is fine" all-clear when nothing new appeared,
 * so silence never means "did it run?".
 *
 * Due-ness is tracked with a dedicated per-connection watermark
 * (provider_oauth_connections.last_scheduled_scan_at) that ONLY this worker
 * writes. Manual/dashboard/MCP scans insert into scan_results too, so the old
 * "count scan_results since the day started" dedupe wrongly treated those as
 * "already scanned today" and silently skipped the scheduled scan (and its
 * Telegram alert). The watermark is immune to that.
 *
 * Can be triggered manually or by a cron job / GitHub Action.
 */
import { logInfo, logWarn, logError } from "./observability";
import {
  runScanForProvider,
  severitySummary,
  detectDrift,
  getPreviousFindings,
  markNewFindings,
  noDriftSummary,
  esc,
  purgeOldScanResults,
} from "./scan-runner";
import { getRuntimeEnv } from "./runtime-env";

export interface ScheduledScanResult {
  scanned: number;
  driftDetected: number;
  errors: string[];
  /** Project ref of the database THIS worker reads (from SUPABASE_URL) — catches stale-pointing workers. */
  dbProjectRef?: string;
  /** Per-connection outcome, surfaced in the cron response so GitHub Actions logs show WHY nothing ran. */
  details: Array<{
    provider: string;
    projectRef: string;
    status: "scanned" | "skipped_not_due" | "failed";
    newFindings?: number;
    error?: string;
    forced?: boolean;
    /** Non-secret token diagnostics to debug "connection expired" failures. */
    tokenDiag?: {
      hasRefreshToken: boolean;
      expiresAt: string | null;
      expired: boolean;
      updatedAt: string;
      /** First 8 chars of the owning user id — identifies stale rows without exposing the full id. */
      userIdPrefix?: string;
      /** Whether the owning profile has a Telegram chat linked (explains missing alerts). */
      telegramLinked?: boolean;
    };
  }>;
}

const HOUR_MS = 60 * 60 * 1000;

/**
 * Run scheduled scans for all connections with an active schedule.
 * Returns a summary of what was scanned and any drift detected.
 */
export async function runScheduledScans(options?: {
  /** "provider/project_ref" — run that connection now, bypassing the dedupe (end-to-end testing). */
  force?: string;
}): Promise<ScheduledScanResult> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

  // Which database is this worker actually reading? Non-secret (the ref is
  // public in the URL); catches a worker still pointed at a pre-migration DB.
  const dbProjectRef = (await getRuntimeEnv("SUPABASE_URL"))?.match(
    /https:\/\/([a-z0-9]+)\.supabase\.co/,
  )?.[1];

  let forceProvider: string | undefined;
  let forceRef: string | undefined;
  if (options?.force) {
    const idx = options.force.indexOf("/");
    if (idx > 0 && idx < options.force.length - 1) {
      forceProvider = options.force.slice(0, idx);
      forceRef = options.force.slice(idx + 1);
    } else {
      logWarn({ event: "scheduled_scan.force_invalid" }, { force: options.force });
    }
  }

  // Find all connections with an active scan schedule (daily/weekly).
  // last_scheduled_scan_at may not exist yet if the migration hasn't run —
  // retry without the new columns rather than failing the whole worker.
  const FULL_COLUMNS =
    "user_id, provider, project_ref, scan_schedule, scan_schedule_time, last_scheduled_scan_at";
  let { data: connections, error: fetchError } = await (supabaseAdmin as any)
    .from("provider_oauth_connections")
    .select(FULL_COLUMNS)
    .not("scan_schedule", "is", null);
  if (fetchError && /last_scheduled_scan_at/.test(fetchError.message)) {
    logWarn(
      { event: "scheduled_scan.degraded" },
      { error: fetchError.message, fallback: "watermark column missing" },
    );
    const base = await (supabaseAdmin as any)
      .from("provider_oauth_connections")
      .select("user_id, provider, project_ref, scan_schedule, scan_schedule_time")
      .not("scan_schedule", "is", null);
    connections = base.data?.map((c: any) => ({ ...c, last_scheduled_scan_at: null }));
    fetchError = base.error;
  }

  if (fetchError) {
    logError({ event: "scheduled_scan.fetch_failed" }, fetchError);
    return {
      scanned: 0,
      driftDetected: 0,
      errors: [fetchError.message],
      details: [],
      dbProjectRef,
    };
  }

  if (!connections || connections.length === 0) {
    logInfo(
      { event: "scheduled_scan.no_connections" },
      { message: "No connections with active schedules" },
    );
    return { scanned: 0, driftDetected: 0, errors: [], details: [], dbProjectRef };
  }

  const now = new Date();
  let scanned = 0;
  let driftDetected = 0;
  const errors: string[] = [];
  const details: ScheduledScanResult["details"] = [];

  for (const conn of connections) {
    const forced =
      forceProvider !== undefined &&
      conn.provider === forceProvider &&
      conn.project_ref === forceRef;
    try {
      // Skip connections that already ran in their window (an hourly cron
      // triggers this endpoint often; the per-connection watermark +
      // once-per-day/week logic keep scans meaningful and cheap). A forced
      // connection always runs, for end-to-end testing.
      const due = forced || (await isScanDue(supabaseAdmin, conn, now));
      if (!due) {
        details.push({
          provider: conn.provider,
          projectRef: conn.project_ref,
          status: "skipped_not_due",
        });
        continue;
      }
      if (forced) {
        logInfo(
          { event: "scheduled_scan.forced", userId: conn.user_id },
          { provider: conn.provider, projectRef: conn.project_ref },
        );
      }

      // Run the real scan using the stored OAuth token
      const findings = await runScanForProvider(conn.user_id, conn.provider, conn.project_ref);

      // Drift detection: compare with the previous scan BEFORE saving this one
      const previousFindings = await getPreviousFindings(
        supabaseAdmin,
        conn.user_id,
        conn.provider,
        conn.project_ref,
      );
      const newFindings = detectDrift(findings, previousFindings);
      const markedFindings = markNewFindings(findings, newFindings);
      const severity = severitySummary(findings);

      // Save results (new findings carry is_new: true)
      await (supabaseAdmin as any).from("scan_results").insert({
        user_id: conn.user_id,
        provider: conn.provider,
        project_ref: conn.project_ref,
        findings: markedFindings,
        severity_summary: severity,
      });

      scanned++;

      if (newFindings.length > 0) {
        driftDetected++;
      }

      // Mark this connection as scanned ONLY after a successful run, so a
      // failed run is retried on the next cron tick instead of waiting a day.
      // Forced test runs do NOT consume the real schedule.
      if (!forced) {
        await markScheduledScanRan(
          supabaseAdmin,
          conn.user_id,
          conn.provider,
          conn.project_ref,
          now,
        );
      }

      // Send a daily status update even when no new findings were detected.
      // A healthy scheduled scan should still reassure the user that it ran.
      await sendDriftAlert(
        conn.user_id,
        conn.provider,
        conn.project_ref,
        newFindings,
        findings.length,
      );

      details.push({
        provider: conn.provider,
        projectRef: conn.project_ref,
        status: "scanned",
        newFindings: newFindings.length,
        ...(forced ? { forced: true } : {}),
      });

      logInfo(
        { event: "scheduled_scan.completed", userId: conn.user_id },
        {
          provider: conn.provider,
          projectRef: conn.project_ref,
          findingsCount: findings.length,
          newFindingsCount: newFindings.length,
        },
      );
    } catch (e) {
      const msg = `Scan failed for ${conn.provider}/${conn.project_ref}: ${(e as Error).message}`;
      errors.push(msg);
      // Non-secret token diagnostics so "connection expired" failures are
      // debuggable without DB access. never logs token material.
      let tokenDiag: ScheduledScanResult["details"][number]["tokenDiag"];
      try {
        const { data: tok } = await (supabaseAdmin as any)
          .from("provider_oauth_connections")
          .select("refresh_token_enc, expires_at, updated_at")
          .eq("user_id", conn.user_id)
          .eq("provider", conn.provider)
          .maybeSingle();
        if (tok) {
          const { data: prof } = await (supabaseAdmin as any)
            .from("profiles")
            .select("telegram_chat_id")
            .eq("id", conn.user_id)
            .maybeSingle();
          tokenDiag = {
            hasRefreshToken: !!tok.refresh_token_enc,
            expiresAt: tok.expires_at ?? null,
            expired: tok.expires_at ? new Date(tok.expires_at).getTime() < Date.now() : false,
            updatedAt: tok.updated_at,
            userIdPrefix: String(conn.user_id).slice(0, 8),
            telegramLinked: !!prof?.telegram_chat_id,
          };
        }
      } catch {
        // diagnostics are best-effort
      }
      details.push({
        provider: conn.provider,
        projectRef: conn.project_ref,
        status: "failed",
        error: (e as Error).message,
        ...(forced ? { forced: true } : {}),
        ...(tokenDiag ? { tokenDiag } : {}),
      });
      logError({ event: "scheduled_scan.scan_failed", userId: conn.user_id }, e);
      await sendFailureAlert(conn.user_id, conn.provider, conn.project_ref, e as Error);
    }
  }

  logInfo({ event: "scheduled_scan.summary" }, { scanned, driftDetected, errors: errors.length });

  // Purge scan results older than 30 days (data retention policy). Best-effort:
  // a retention failure must not discard this run's summary after every scan
  // already succeeded.
  try {
    await purgeOldScanResults(supabaseAdmin);
  } catch (purgeErr) {
    logWarn({ event: "scheduled_scan.purge_failed" }, { error: (purgeErr as Error).message });
  }

  return { scanned, driftDetected, errors, details, dbProjectRef };
}

/**
 * Decide whether a connection is due to scan right now.
 *
 * The decision uses the dedicated scheduled-scan watermark
 * (last_scheduled_scan_at), NOT scan_results — manual/dashboard scans insert
 * into scan_results and must never suppress a scheduled scan.
 *
 * - daily without a time: once per UTC day
 * - daily with a time ("HH:MM" UTC): once per scheduled day. Ticks shortly
 *   after midnight belong to YESTERDAY's HH:MM, and any later tick the same
 *   day acts as catch-up (e.g. server downtime) — the day's scan still runs.
 * - weekly: once per UTC week
 */
async function isScanDue(
  supabaseAdmin: any,
  conn: {
    user_id: string;
    provider: string;
    project_ref: string;
    scan_schedule: string;
    scan_schedule_time?: string | null;
    last_scheduled_scan_at?: string | null;
  },
  now: Date,
): Promise<boolean> {
  let watermark: Date | null = conn.last_scheduled_scan_at
    ? new Date(conn.last_scheduled_scan_at)
    : null;

  // Watermark may be missing if the column was just added (or degraded mode).
  // Fall back to the newest scan_results row for this connection — that row
  // may have come from a manual scan, but with no watermark it's our best
  // estimate, and the next scheduled run corrects it.
  if (!watermark) {
    const { data } = await (supabaseAdmin as any)
      .from("scan_results")
      .select("scanned_at")
      .eq("user_id", conn.user_id)
      .eq("provider", conn.provider)
      .eq("project_ref", conn.project_ref)
      .order("scanned_at", { ascending: false })
      .limit(1);
    watermark = data?.[0]?.scanned_at ? new Date(data[0].scanned_at) : null;
  }

  if (conn.scan_schedule === "daily") {
    if (conn.scan_schedule_time) {
      const [h, m] = conn.scan_schedule_time.split(":").map(Number);
      // Most recent occurrence of HH:MM at or before now: today's HH:MM, or
      // yesterday's when we haven't reached HH:MM yet today (so a 00:17 tick
      // still covers a 23:59 schedule from the day before).
      let targetMs = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), h, m);
      if (now.getTime() < targetMs) {
        targetMs -= 24 * 60 * 60 * 1000;
      }
      return !watermark || watermark.getTime() < targetMs;
    }

    // daily without a time: once per UTC day
    const dayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    return !watermark || watermark.getTime() < dayStart.getTime();
  }

  // weekly: once per UTC week (weeks start Monday 00:00 UTC)
  const dayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const weekStart = new Date(
    dayStart.getTime() - ((dayStart.getUTCDay() + 6) % 7) * 24 * 60 * 60 * 1000,
  );
  return !watermark || watermark.getTime() < weekStart.getTime();
}

/**
 * POST to Telegram with a hard timeout and one retry on network errors / 5xx.
 * A single transient failure used to mean a permanently missed alert.
 */
async function postTelegramMessage(
  token: string,
  chatId: unknown,
  message: string,
  attempts = 2,
): Promise<void> {
  let lastErr: unknown;

  for (let i = 0; i < attempts; i++) {
    let response: Response;
    try {
      response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: chatId,
          text: message,
          parse_mode: "HTML",
          disable_web_page_preview: true,
        }),
        signal: AbortSignal.timeout(10_000),
      });
    } catch (fetchErr) {
      // Network error or timeout — retryable.
      lastErr = fetchErr;
      if (i < attempts - 1) await new Promise((r) => setTimeout(r, 250));
      continue;
    }

    if (response.ok) return;

    const body = (await response.text()).slice(0, 200);
    lastErr = new Error(`Telegram returned ${response.status}: ${body}`);
    // 4xx means a bad chat id or a blocked bot — retrying cannot help.
    if (response.status < 500) break;
    if (i < attempts - 1) await new Promise((r) => setTimeout(r, 250));
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}

/**
 * Record that a scheduled scan just ran for a connection. Best-effort: a
 * failed update only means the next cron tick may re-run the scan.
 */
async function markScheduledScanRan(
  supabaseAdmin: any,
  userId: string,
  provider: string,
  projectRef: string,
  now: Date,
): Promise<void> {
  const write = () =>
    (supabaseAdmin as any)
      .from("provider_oauth_connections")
      .update({ last_scheduled_scan_at: now.toISOString() })
      .eq("user_id", userId)
      .eq("provider", provider)
      .eq("project_ref", projectRef);

  let { error } = await write();
  if (error) {
    // A lost watermark makes the next cron tick re-run this scan, producing
    // duplicate scan_results rows and duplicate alerts — so retry once.
    await new Promise((r) => setTimeout(r, 250));
    ({ error } = await write());
  }

  if (error) {
    // Column may not exist yet (migration pending) — not fatal.
    logWarn(
      { event: "scheduled_scan.watermark_failed", userId },
      { error: error.message, provider, projectRef, retried: true },
    );
  }
}

/**
 * Send a Telegram alert when a scheduled scan fails.
 */
async function sendFailureAlert(
  userId: string,
  provider: string,
  projectRef: string,
  error: Error,
): Promise<void> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

  const { data: profile } = await (supabaseAdmin as any)
    .from("profiles")
    .select("telegram_chat_id")
    .eq("id", userId)
    .maybeSingle();

  const chatId = (profile as any)?.telegram_chat_id;
  if (!chatId) {
    logWarn(
      { event: "failure_alert.skipped", userId },
      { reason: "no_telegram_chat", provider, projectRef },
    );
    return;
  }

  const token = await getRuntimeEnv("TELEGRAM_BOT_TOKEN");
  if (!token) {
    logWarn(
      { event: "failure_alert.skipped", userId },
      { reason: "no_bot_token", provider, projectRef },
    );
    return;
  }

  const message = [
    `🔴 <b>StackShield Scan Failed</b>`,
    ``,
    `Project: <code>${esc(projectRef)}</code> (${esc(provider)})`,
    `Error: <code>${esc(error.message)}</code>`,
    ``,
    `<a href="https://stackshield.org/scan">Check status in dashboard →</a>`,
  ]
    .filter(Boolean)
    .join("\n");

  try {
    await postTelegramMessage(token, chatId, message);
    logInfo(
      { event: "failure_alert.sent", userId, provider, projectRef },
      { chatId: `${String(chatId).slice(0, 3)}***` },
    );
  } catch (e) {
    logWarn({ event: "failure_alert.failed" }, { userId, error: (e as Error).message });
  }
}

/**
 * Send a Telegram alert about new (drift) findings — or an "everything is
 * fine" all-clear when the scheduled scan ran clean, so every run produces
 * exactly one Telegram message.
 */
async function sendDriftAlert(
  userId: string,
  provider: string,
  projectRef: string,
  newFindings: any[],
  totalFindings: number,
): Promise<void> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

  // Get the user's Telegram chat ID
  const { data: profile } = await (supabaseAdmin as any)
    .from("profiles")
    .select("telegram_chat_id, email")
    .eq("id", userId)
    .maybeSingle();

  const chatId = (profile as any)?.telegram_chat_id;
  if (!chatId) {
    // User hasn't connected Telegram
    logWarn(
      { event: "drift_alert.skipped", userId, provider, projectRef },
      { reason: "no_telegram_chat" },
    );
    return;
  }

  const token = await getRuntimeEnv("TELEGRAM_BOT_TOKEN");
  if (!token) {
    logWarn(
      { event: "drift_alert.skipped", userId, provider, projectRef },
      { reason: "no_bot_token" },
    );
    return;
  }

  const severity = severitySummary(newFindings);
  const summaryLines = Object.entries(severity)
    .filter(([, count]) => count > 0)
    .map(([sev, count]) => `  ${sev}: ${count}`)
    .join("\n");

  const findingList = newFindings
    .slice(0, 5) // Limit to 5 findings to keep message readable
    .map((f) => {
      const desc = f.message ?? f.rule ?? f.id ?? JSON.stringify(f).slice(0, 100);
      return `  • ${esc(String(desc))}`;
    })
    .join("\n");

  // Severity and detail lines describe the *new* findings, so they only appear
  // when there are any. A clean run reports the open count instead of a
  // zeroed-out severity table.
  const message = [
    newFindings.length > 0
      ? `🛡️ <b>StackShield Drift Alert</b>`
      : `🛡️ <b>StackShield Scheduled Scan</b>`,
    ``,
    `Project: <code>${esc(projectRef)}</code> (${esc(provider)})`,
    `New findings: <b>${newFindings.length}</b> · Current findings: <b>${totalFindings}</b>`,
    ``,
    newFindings.length > 0
      ? [
          `<b>Severity breakdown:</b>`,
          summaryLines,
          ``,
          `<b>Details:</b>`,
          findingList,
          newFindings.length > 5 ? `  ... and ${newFindings.length - 5} more` : ``,
        ].join("\n")
      : noDriftSummary(totalFindings),
    ``,
    `<a href="https://stackshield.org/scan">View in dashboard →</a>`,
  ]
    .filter(Boolean)
    .join("\n");

  try {
    await postTelegramMessage(token, chatId, message);
    logInfo(
      { event: "drift_alert.sent", userId, provider, projectRef },
      { findingsCount: newFindings.length, chatId },
    );
  } catch (e) {
    logWarn({ event: "drift_alert.failed" }, { userId, error: (e as Error).message });
  }
}
