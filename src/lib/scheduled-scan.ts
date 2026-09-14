/**
 * Scheduled scan worker.
 *
 * Finds all connections with an active scan schedule, runs the REAL scan logic
 * for each, saves results to scan_results, and detects drift (new findings
 * that weren't in the previous scan). Sends Telegram alerts for any new
 * findings.
 *
 * Can be triggered manually or by a cron job / Supabase Edge Function.
 */
import { logInfo, logWarn, logError } from "./observability";
import {
  runScanForProvider,
  severitySummary,
  detectDrift,
  getPreviousFindings,
  markNewFindings,
  esc,
  purgeOldScanResults,
} from "./scan-runner";
import { getRuntimeEnv } from "./runtime-env";

/**
 * Run scheduled scans for all connections with an active schedule.
 * Returns a summary of what was scanned and any drift detected.
 */
export async function runScheduledScans(): Promise<{
  scanned: number;
  driftDetected: number;
  errors: string[];
}> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

  // Find all connections with an active scan schedule (daily/weekly).
  // scan_schedule_time may not exist yet if the migration hasn't run — retry
  // without it rather than failing the whole worker.
  let { data: connections, error: fetchError } = await (supabaseAdmin as any)
    .from("provider_oauth_connections")
    .select("user_id, provider, project_ref, scan_schedule, scan_schedule_time")
    .not("scan_schedule", "is", null);
  if (fetchError && /scan_schedule_time/.test(fetchError.message)) {
    logWarn(
      { event: "scheduled_scan.degraded" },
      { error: fetchError.message, fallback: "schedule-time column missing" },
    );
    const base = await (supabaseAdmin as any)
      .from("provider_oauth_connections")
      .select("user_id, provider, project_ref, scan_schedule")
      .not("scan_schedule", "is", null);
    connections = base.data;
    fetchError = base.error;
  }

  if (fetchError) {
    logError({ event: "scheduled_scan.fetch_failed" }, fetchError);
    return { scanned: 0, driftDetected: 0, errors: [fetchError.message] };
  }

  if (!connections || connections.length === 0) {
    logInfo(
      { event: "scheduled_scan.no_connections" },
      { message: "No connections with active schedules" },
    );
    return { scanned: 0, driftDetected: 0, errors: [] };
  }

  let scanned = 0;
  let driftDetected = 0;
  const errors: string[] = [];

  for (const conn of connections) {
    try {
      // Skip connections that already scanned in their window (an hourly cron
      // triggers this endpoint often; per-user times + once-per-day/week
      // dedupe keep scans meaningful and cheap).
      const due = await isScanDue(supabaseAdmin, conn, new Date());
      if (!due) continue;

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
      // Send a daily status update even when no new findings were detected.
      // A healthy scheduled scan should still reassure the user that it ran.
      await sendDriftAlert(conn.user_id, conn.provider, conn.project_ref, newFindings, findings.length);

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
      logError({ event: "scheduled_scan.scan_failed", userId: conn.user_id }, e);
      await sendFailureAlert(conn.user_id, conn.provider, conn.project_ref, e as Error);
    }
  }

  logInfo({ event: "scheduled_scan.summary" }, { scanned, driftDetected, errors: errors.length });

  // Purge scan results older than 30 days (data retention policy)
  await purgeOldScanResults(supabaseAdmin);

  return { scanned, driftDetected, errors };
}

/**
 * Decide whether a connection is due to scan right now.
 *
 * - daily without a time: once per UTC day
 * - daily with a time ("HH:MM" UTC): only within ±30 min of that time
 * - weekly: once per UTC week
 *
 * This makes an hourly cron trigger safe (no duplicate scans) while still
 * honoring per-user daily times.
 */
async function isScanDue(
  supabaseAdmin: any,
  conn: {
    user_id: string;
    provider: string;
    project_ref: string;
    scan_schedule: string;
    scan_schedule_time?: string | null;
  },
  now: Date,
): Promise<boolean> {
  const dayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));

  if (conn.scan_schedule === "daily" && conn.scan_schedule_time) {
    const [h, m] = conn.scan_schedule_time.split(":").map(Number);
    const targetMin = h * 60 + m;
    const nowMin = now.getUTCHours() * 60 + now.getUTCMinutes();
    let diff = Math.abs(nowMin - targetMin);
    diff = Math.min(diff, 1440 - diff); // wrap around midnight
    return diff <= 30;
  }

  const since =
    conn.scan_schedule === "weekly"
      ? new Date(dayStart.getTime() - dayStart.getUTCDay() * 24 * 60 * 60 * 1000) // Monday UTC
      : dayStart;

  const { count } = await (supabaseAdmin as any)
    .from("scan_results")
    .select("id", { count: "exact", head: true })
    .eq("user_id", conn.user_id)
    .eq("provider", conn.provider)
    .eq("project_ref", conn.project_ref)
    .gte("scanned_at", since.toISOString());

  return (count ?? 0) === 0;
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
  if (!chatId) return;

  const token = await getRuntimeEnv("TELEGRAM_BOT_TOKEN");
  if (!token) return;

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
  } catch (e) {
    logWarn({ event: "failure_alert.failed" }, { userId, error: (e as Error).message });
  }
}

/**
 * Send a Telegram alert about new (drift) findings.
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
  if (!chatId) return; // User hasn't connected Telegram

  const token = await getRuntimeEnv("TELEGRAM_BOT_TOKEN");
  if (!token) return;

  const severity = severitySummary(newFindings);
  const summaryLines = Object.entries(severity)
    .filter(([, count]) => count > 0)
    .map(([sev, count]) => `  ${sev}: ${count}`)
    .join("\n");

  const findingList = newFindings.length > 0
    ? newFindings
        .slice(0, 5) // Limit to 5 findings to keep message readable
        .map((f) => {
          const desc = f.message ?? f.rule ?? f.id ?? JSON.stringify(f).slice(0, 100);
          return `  • ${desc}`;
        })
        .join("\n")
    : "  Everything is fine. ✅ No new security issues detected since the previous scan.";

  const message = [
    newFindings.length > 0
      ? `🛡️ <b>StackShield Drift Alert</b>`
      : `🛡️ <b>StackShield Scheduled Scan</b>`,
    ``,
    `Project: <code>${esc(projectRef)}</code> (${esc(provider)})`,
    `New findings: <b>${newFindings.length}</b> · Current findings: <b>${totalFindings}</b>`,
    ``,
    `<b>Severity breakdown:</b>`,
    summaryLines,
    ``,
    `<b>Details:</b>`,
    findingList,
    newFindings.length > 5 ? `  ... and ${newFindings.length - 5} more` : ``,
    ``,
    `<a href="https://stackshield.org/scan">View in dashboard →</a>`,
  ]
    .filter(Boolean)
    .join("\n");

  try {
    const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text: message,
        parse_mode: "HTML",
        disable_web_page_preview: true,
      }),
    });
    if (!response.ok) {
      throw new Error(`Telegram returned ${response.status}: ${(await response.text()).slice(0, 200)}`);
    }
    logInfo(
      { event: "drift_alert.sent", userId, provider, projectRef },
      { findingsCount: newFindings.length, chatId },
    );
  } catch (e) {
    logWarn({ event: "drift_alert.failed" }, { userId, error: (e as Error).message });
  }
}
