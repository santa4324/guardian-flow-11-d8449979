/**
 * Shared scan runner.
 *
 * Runs a REAL full scan for a connected provider/project using the user's
 * stored OAuth token. Used by:
 *   - manualScanTrigger (manual "run now" testing)
 *   - runScheduledScans (cron / scheduled worker)
 *   - the MCP server (stackshield_scan)
 *
 * Every provider delegates to the SAME scanner implementation the dashboard
 * uses (scanGithubRepo / scanSupabaseProject / scanVercelProject), so the
 * dashboard, drift detection, cron, and MCP always agree on findings.
 *
 * Returns an array of findings ([] when nothing was found). Throws when the
 * scan cannot run (missing token, provider error, etc.) so callers can decide
 * how to surface the failure.
 */

/**
 * Run a full scan for a connection. Findings carry stable `rule`/`pattern`
 * identifiers so drift fingerprints stay stable across scans.
 */
export async function runScanForProvider(
  userId: string,
  provider: "supabase" | "github" | "vercel",
  projectRef: string,
  options?: { githubToken?: string },
): Promise<any[]> {
  if (provider === "supabase") {
    const { getValidAccessToken } = await import("./provider-oauth.server");
    const token = await getValidAccessToken(userId, "supabase");
    if (!token) throw new Error("No Supabase token found. Reconnect Supabase first.");

    const { scanSupabaseProject } = await import("@/lib/supabase-scan.functions");
    const { findings } = await scanSupabaseProject(token, { projectRef });
    return findings;
  }

  if (provider === "github") {
    const { getValidAccessToken } = await import("./provider-oauth.server");
    const token = options?.githubToken ?? await getValidAccessToken(userId, "github");
    if (!token) throw new Error("No GitHub token found. Reconnect GitHub first.");

    const { scanGithubRepo } = await import("@/lib/github-scan.functions");
    const { findings } = await scanGithubRepo(token, projectRef);
    return findings;
  }

  // provider === "vercel"
  const { getVercelContext } = await import("./provider-oauth.server");
  const ctx = await getVercelContext(userId);
  if (!ctx) throw new Error("No Vercel token found. Reconnect Vercel first.");

  const { scanVercelProject } = await import("@/lib/vercel-scan.functions");
  const { findings } = await scanVercelProject(ctx.token, ctx.teamId, { projectId: projectRef });
  return findings;
}

/**
 * Severity classification for a single finding.
 */
export function classifySeverity(finding: any): "critical" | "high" | "medium" | "low" {
  const text = JSON.stringify(finding).toLowerCase();
  if (text.includes("rls") && (text.includes("disabled") || text.includes("missing")))
    return "critical";
  if (text.includes("service_role") || text.includes("secret") || text.includes("leaked"))
    return "high";
  if (text.includes("cors") || text.includes("header") || text.includes("exposed")) return "medium";
  return "low";
}

/**
 * Build a severity summary from a findings array. Prefers the finding's own
 * severity (scanners set it explicitly) and falls back to classification.
 */
export function severitySummary(findings: any[]): Record<string, number> {
  const summary: Record<string, number> = { critical: 0, high: 0, medium: 0, low: 0 };
  for (const f of findings) {
    const sev = (f.severity as string | undefined) ?? classifySeverity(f);
    if (sev in summary) summary[sev]++;
    else summary[sev] = (summary[sev] ?? 0) + 1;
  }
  return summary;
}

/**
 * Generate a stable fingerprint for a finding (for drift comparison).
 *
 * IMPORTANT: never include sequential ids (e.g. scanGithub's SEC-001) — those
 * shift whenever the finding set changes, which would re-flag old findings as
 * "new" drift. Use stable rule/pattern/check identifiers instead.
 */
export function findingFingerprint(finding: any): string {
  const file = finding.file ?? finding.path ?? finding.envKey ?? finding.table ?? "";
  const rule = finding.rule ?? finding.pattern ?? finding.check ?? finding.message ?? "";
  return `${file}::${rule}`;
}

/**
 * Detect drift: find new findings that weren't in the previous scan.
 * Returns only the new findings (same object references as `currentFindings`).
 */
export function detectDrift(currentFindings: any[], previousFindings: any[]): any[] {
  const prevFps = new Set(previousFindings.map(findingFingerprint));
  return currentFindings.filter((f) => !prevFps.has(findingFingerprint(f)));
}

/**
 * Fetch the most recent saved scan for a connection.
 *
 * Callers invoke this BEFORE inserting the current scan, so the newest row is
 * the previous scan to compare against. Returns its findings, or [] when no
 * prior scan exists (first scan for a project).
 */
export async function getPreviousFindings(
  supabaseAdmin: any,
  userId: string,
  provider: string,
  projectRef: string,
): Promise<any[]> {
  const { data: scans } = await (supabaseAdmin as any)
    .from("scan_results")
    .select("findings")
    .eq("user_id", userId)
    .eq("provider", provider)
    .eq("project_ref", projectRef)
    .order("scanned_at", { ascending: false })
    .limit(1);
  return (scans?.[0] as any)?.findings ?? [];
}

/**
 * Mark findings that are new (drift) with is_new: true so the flag persists
 * in scan history and is visible in the dashboard.
 */
export function markNewFindings(findings: any[], newFindings: any[]): any[] {
  const newIds = new Set(newFindings.map(findingFingerprint));
  return findings.map((f) => (newIds.has(findingFingerprint(f)) ? { ...f, is_new: true } : f));
}

/**
 * Copy for a run that found no *new* issues. Never claims "everything is fine"
 * while known findings are still open — that read as a contradiction next to
 * "Current findings: 1".
 */
export function noDriftSummary(totalFindings: number): string {
  if (totalFindings === 0) {
    return "Everything is fine. ✅ No security issues detected.";
  }
  return `No new issues since the previous scan. ${totalFindings} known issue${
    totalFindings === 1 ? "" : "s"
  } still open — review ${totalFindings === 1 ? "it" : "them"} in the dashboard.`;
}

/** Escape HTML special characters for Telegram HTML parse mode */
export function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/**
 * Delete scan results older than 30 days.
 * Enforces data retention policy.
 */
export async function purgeOldScanResults(supabaseAdmin: any): Promise<number> {
  const cutoff = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
  const { data, error } = await (supabaseAdmin as any)
    .from("scan_results")
    .delete()
    .lt("scanned_at", cutoff)
    .select("id");
  if (error) {
    console.warn("[scan_results.purge_failed]", error.message);
    return 0;
  }
  const count = data?.length ?? 0;
  if (count > 0) {
    console.info("[scan_results.purged]", { count, cutoff });
  }
  return count;
}
