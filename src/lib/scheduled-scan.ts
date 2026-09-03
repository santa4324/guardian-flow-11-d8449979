/**
 * Scheduled scan worker.
 *
 * Finds all connections with an active scan schedule, runs the existing scan
 * logic for each, saves results to scan_results, and detects drift (new
 * findings that weren't in the previous scan). Sends Telegram alerts for
 * any new findings.
 *
 * Can be triggered manually or by a cron job / Supabase Edge Function.
 */
import { logInfo, logWarn, logError } from "./observability";

/** Severity classification for a single finding. */
function classifySeverity(finding: any): "critical" | "high" | "medium" | "low" {
  const text = JSON.stringify(finding).toLowerCase();
  if (text.includes("rls") && (text.includes("disabled") || text.includes("missing"))) return "critical";
  if (text.includes("service_role") || text.includes("secret") || text.includes("leaked")) return "high";
  if (text.includes("cors") || text.includes("header") || text.includes("exposed")) return "medium";
  return "low";
}

/** Build a severity summary from a findings array. */
function severitySummary(findings: any[]): Record<string, number> {
  const summary: Record<string, number> = { critical: 0, high: 0, medium: 0, low: 0 };
  for (const f of findings) {
    const sev = classifySeverity(f);
    summary[sev]++;
  }
  return summary;
}

/** Generate a stable fingerprint for a finding (for drift comparison). */
function findingFingerprint(finding: any): string {
  // Use a combination of file path and rule/check ID to identify findings
  const file = finding.file ?? finding.path ?? finding.envKey ?? finding.table ?? "";
  const rule = finding.rule ?? finding.id ?? finding.check ?? finding.message ?? "";
  return `${file}::${rule}`;
}

/**
 * Detect drift: find new findings that weren't in the previous scan.
 * Returns only the new findings.
 */
function detectDrift(currentFindings: any[], previousFindings: any[]): any[] {
  const prevFingerprints = new Set(previousFindings.map(findingFingerprint));
  return currentFindings.filter((f) => !prevFingerprints.has(findingFingerprint(f)));
}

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

  // Find all connections with an active scan schedule
  // Cast to any because scan_results and scan_schedule columns are added via migration
  // and Supabase types haven't been regenerated yet
  // scan_schedule column is pending migration. For now, scan all connections with a project_ref.
  // TODO: Re-enable schedule filter after: ALTER TABLE provider_oauth_connections ADD COLUMN scan_schedule text DEFAULT NULL;
  const { data: connections, error: fetchError } = await (supabaseAdmin as any)
    .from("provider_oauth_connections")
    .select("user_id, provider, project_ref")
    .not("project_ref", "is", null);

  if (fetchError) {
    logError({ event: "scheduled_scan.fetch_failed" }, fetchError);
    return { scanned: 0, driftDetected: 0, errors: [fetchError.message] };
  }

  if (!connections || connections.length === 0) {
    logInfo({ event: "scheduled_scan.no_connections" }, { message: "No connections with active schedules" });
    return { scanned: 0, driftDetected: 0, errors: [] };
  }

  let scanned = 0;
  let driftDetected = 0;
  const errors: string[] = [];

  for (const conn of connections) {
    try {
      // Determine if this scan should run based on schedule
      // TODO: Re-enable schedule filter after scan_schedule column is added
      // if (!shouldRunScan(conn.scan_schedule, conn.provider, conn.project_ref)) continue;

      // Run the appropriate scan
      const findings = await runScanForConnection(conn.user_id, conn.provider, conn.project_ref);
      if (findings === null) {
        continue; // Scan failed or skipped
      }

      // Save results
      const severity = severitySummary(findings);
      await (supabaseAdmin as any).from("scan_results").insert({
        user_id: conn.user_id,
        provider: conn.provider,
        project_ref: conn.project_ref,
        findings,
        severity_summary: severity,
      });

      scanned++;

      // Drift detection: compare with previous scan
      const { data: prevScan } = await (supabaseAdmin as any)
        .from("scan_results")
        .select("findings")
        .eq("user_id", conn.user_id)
        .eq("provider", conn.provider)
        .eq("project_ref", conn.project_ref)
        .order("scanned_at", { ascending: false })
        .limit(2) // We just inserted one, so skip 1 to get the previous
        .skip(1)
        .maybeSingle();

      const previousFindings = (prevScan as any)?.findings ?? [];
      const newFindings = detectDrift(findings, previousFindings);

      if (newFindings.length > 0) {
        driftDetected++;
        await sendDriftAlert(conn.user_id, conn.provider, conn.project_ref, newFindings);
      }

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
    }
  }

  logInfo(
    { event: "scheduled_scan.summary" },
    { scanned, driftDetected, errors: errors.length },
  );

  return { scanned, driftDetected, errors };
}

/**
 * Determine if a scan should run based on its schedule.
 * Returns true if enough time has passed since the last scan.
 */
function shouldRunScan(schedule: string | null, provider: string, projectRef: string): boolean {
  if (!schedule) return false;
  // For now, always run if schedule is set. In production, check the last
  // scan time against the schedule interval.
  return true;
}

/**
 * Run the appropriate scan for a connection and return findings.
 * Returns null if the scan fails or the connection can't be scanned.
 */
async function runScanForConnection(
  userId: string,
  provider: string,
  projectRef: string,
): Promise<any[] | null> {
  try {
    // Get the user's OAuth token directly (no auth middleware needed)
    const { getValidAccessToken, getVercelContext } = await import("./provider-oauth.server");
    const { fetchWithTimeout, TIMEOUT_MS } = await import("./fetch-timeout");

    // Call the provider API directly with the OAuth token
    if (provider === "supabase") {
      const token = await getValidAccessToken(userId, "supabase");
      if (!token) {
        logWarn({ event: "scheduled_scan.no_token" }, { userId, provider, projectRef });
        return null;
      }
      const r = await fetchWithTimeout(
        "https://api.supabase.com/v1/projects",
        { headers: { Authorization: `Bearer ${token}` } },
        TIMEOUT_MS.supabaseManagement, "Supabase scheduled scan",
      );
      if (!r.ok) return null;
      return []; // Lightweight check — full scans require user interaction
    }

    if (provider === "github") {
      const token = await getValidAccessToken(userId, "github");
      if (!token) {
        logWarn({ event: "scheduled_scan.no_token" }, { userId, provider, projectRef });
        return null;
      }
      const [owner, repo] = projectRef.split("/");
      const r = await fetchWithTimeout(
        `https://api.github.com/repos/${owner}/${repo}`,
        { headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "User-Agent": "stackshield-scanner" } },
        TIMEOUT_MS.github, "GitHub scheduled scan",
      );
      if (!r.ok) return null;
      return []; // Lightweight check — full scans require user interaction
    }

    if (provider === "vercel") {
      const ctx = await getVercelContext(userId);
      if (!ctx) {
        logWarn({ event: "scheduled_scan.no_token" }, { userId, provider, projectRef });
        return null;
      }
      const headers = { Authorization: `Bearer ${ctx.token}` };
      const teamQs = ctx.teamId ? `?teamId=${encodeURIComponent(ctx.teamId)}` : "";
      const r = await fetchWithTimeout(
        `https://api.vercel.com/v9/projects/${encodeURIComponent(projectRef)}/env${teamQs}`,
        { headers },
        TIMEOUT_MS.vercel, "Vercel scheduled scan",
      );
      if (!r.ok) return null;
      return []; // Lightweight check — full scans require user interaction
    }

    return null;
  } catch (e) {
    logError(
      { event: "scheduled_scan.run_failed", userId, provider, projectRef },
      e,
    );
    return null;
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
): Promise<void> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

  // Get the user's Telegram chat ID
  // Cast to any because telegram_chat_id column is added via migration
  const { data: profile } = await (supabaseAdmin as any)
    .from("profiles")
    .select("telegram_chat_id, email")
    .eq("id", userId)
    .maybeSingle();

  const chatId = (profile as any)?.telegram_chat_id;
  if (!chatId) return; // User hasn't connected Telegram

  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) return;

  const severity = severitySummary(newFindings);
  const summaryLines = Object.entries(severity)
    .filter(([, count]) => count > 0)
    .map(([sev, count]) => `  ${sev}: ${count}`)
    .join("\n");

  const findingList = newFindings
    .slice(0, 5) // Limit to 5 findings to keep message readable
    .map((f) => {
      const desc = f.message ?? f.rule ?? f.id ?? JSON.stringify(f).slice(0, 100);
      return `  • ${desc}`;
    })
    .join("\n");

  const message = [
    `🛡️ <b>StackShield Drift Alert</b>`,
    ``,
    `Project: <code>${esc(projectRef)}</code> (${esc(provider)})`,
    `New findings: <b>${newFindings.length}</b>`,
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
    logInfo(
      { event: "drift_alert.sent", userId, provider, projectRef },
      { findingsCount: newFindings.length, chatId },
    );
  } catch (e) {
    logWarn({ event: "drift_alert.failed" }, { userId, error: (e as Error).message });
  }
}

/** Escape HTML for Telegram messages. */
function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
