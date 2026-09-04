/**
 * Shared scan runner.
 *
 * Runs a REAL full scan for a connected provider/project using the user's
 * stored OAuth token. Used by:
 *   - manualScanTrigger (manual "run now" testing)
 *   - runScheduledScans (cron / scheduled worker)
 *   - the MCP server (stackshield_scan)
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
): Promise<any[]> {
  const { getValidAccessToken, getVercelContext } = await import("./provider-oauth.server");
  const { fetchWithTimeout, TIMEOUT_MS } = await import("./fetch-timeout");

  if (provider === "supabase") {
    const token = await getValidAccessToken(userId, "supabase");
    if (!token) throw new Error("No Supabase token found. Reconnect Supabase first.");

    const { runSql } = await import("@/lib/supabase-scan.functions");
    const tables = await runSql<{
      schemaname: string;
      tablename: string;
      rls_enabled: boolean;
    }>(
      token,
      projectRef,
      `select n.nspname as schemaname, c.relname as tablename, c.relrowsecurity as rls_enabled
       from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where c.relkind = 'r' and n.nspname = 'public'`,
    );

    const findings: any[] = [];
    for (const t of tables) {
      if (!t.rls_enabled) {
        findings.push({
          id: `rls_disabled_${t.tablename}`,
          rule: "rls_disabled",
          table: t.tablename,
          schema: t.schemaname,
          message: `RLS is disabled on ${t.tablename}`,
          severity: "critical",
          fixOptions: [
            {
              id: "enable_rls",
              label: "Enable RLS",
              sql: `ALTER TABLE public.${t.tablename} ENABLE ROW LEVEL SECURITY;`,
            },
          ],
        });
      }
    }
    return findings;
  }

  if (provider === "github") {
    const token = await getValidAccessToken(userId, "github");
    if (!token) throw new Error("No GitHub token found. Reconnect GitHub first.");

    const { gh } = await import("@/lib/github-scan.functions");
    const [owner, repo] = projectRef.split("/");
    const repoInfo: any = await gh(`/repos/${owner}/${repo}`, token);
    const branch = repoInfo.default_branch ?? "main";
    const tree: any = await gh(`/repos/${owner}/${repo}/git/trees/${branch}?recursive=1`, token);

    const secretPatterns = [
      {
        pattern:
          /(?:api[_-]?key|apikey|secret[_-]?key|api[_-]?secret)\s*[:=]\s*['"][A-Za-z0-9+/=_-]{16,}['"]/gi,
        rule: "hardcoded_secret",
      },
      {
        pattern: /(?:password|passwd|pwd)\s*[:=]\s*['"][^'"]{8,}['"]/gi,
        rule: "hardcoded_password",
      },
      {
        pattern:
          /(?:token|auth[_-]?token|access[_-]?token)\s*[:=]\s*['"][A-Za-z0-9+/=_-]{16,}['"]/gi,
        rule: "hardcoded_token",
      },
      { pattern: /-----BEGIN (?:RSA |EC )?PRIVATE KEY-----/g, rule: "private_key" },
      { pattern: /ghp_[A-Za-z0-9]{36}/g, rule: "github_pat_exposed" },
      { pattern: /sk-[A-Za-z0-9]{32,}/g, rule: "openai_key_exposed" },
      { pattern: /eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}/g, rule: "jwt_exposed" },
    ];

    const IGNORED_DIRS = ["node_modules", ".git", "dist", "build", ".next", "vendor"];
    const treeEntries: any[] = tree.tree ?? [];
    const findings: any[] = [];

    for (const entry of treeEntries) {
      if (entry.type !== "blob") continue;
      if (IGNORED_DIRS.some((d) => entry.path.startsWith(d + "/"))) continue;
      if (
        !/\.(js|ts|jsx|tsx|py|rb|go|java|env|json|yaml|yml|toml|cfg|conf|ini|sh)$/i.test(entry.path)
      )
        continue;

      try {
        const content: any = await gh(
          `/repos/${owner}/${repo}/contents/${entry.path}?ref=${branch}`,
          token,
        );
        if (content.encoding !== "base64" || !content.content) continue;
        const text = Buffer.from(content.content, "base64").toString("utf-8");
        const lines = text.split("\n");

        for (const { pattern, rule } of secretPatterns) {
          pattern.lastIndex = 0;
          for (let i = 0; i < lines.length; i++) {
            const line = lines[i];
            if (pattern.test(line)) {
              findings.push({
                id: `${rule}_${entry.path}_${i}`,
                rule,
                path: entry.path,
                line: i + 1,
                message: `Potential ${rule.replace(/_/g, " ")} in ${entry.path}:${i + 1}`,
                match: line.trim().slice(0, 120),
                severity:
                  rule.includes("private_key") || rule.includes("pat") ? "critical" : "high",
                fixOptions: [
                  { id: "delete_file", label: "Delete file" },
                  { id: "redact_line", label: "Redact line" },
                ],
              });
            }
          }
        }
      } catch {
        // Skip files we can't read (binary, too large, etc.)
      }
    }
    return findings;
  }

  // provider === "vercel"
  const ctx = await getVercelContext(userId);
  if (!ctx) throw new Error("No Vercel token found. Reconnect Vercel first.");

  const headers = { Authorization: `Bearer ${ctx.token}` };
  const teamQs = ctx.teamId ? `?teamId=${encodeURIComponent(ctx.teamId)}` : "";
  const envUrl = `https://api.vercel.com/v9/projects/${encodeURIComponent(projectRef)}/env${teamQs}`;
  const r = await fetchWithTimeout(envUrl, { headers }, TIMEOUT_MS.vercel, "Vercel env scan");
  if (!r.ok) throw new Error(`Vercel API returned ${r.status}`);
  const envs: any[] = (await r.json()).envs ?? [];

  const SENSITIVE_KEYS = [
    /database_url/i,
    /postgres/i,
    /mysql/i,
    /mongo/i,
    /redis/i,
    /service_role/i,
    /supabase_url/i,
    /supabase_key/i,
    /anon_key/i,
    /secret_key/i,
    /api_key/i,
    /private_key/i,
    /jwt_secret/i,
    /smtp/i,
    /sendgrid/i,
    /twilio/i,
    /stripe/i,
    /webhook_secret/i,
    /oauth/i,
    /token/i,
    /password/i,
    /credential/i,
    /auth_token/i,
  ];

  const findings: any[] = [];
  for (const env of envs) {
    const isSecret = env.type === "encrypted";
    const matchesSensitive = SENSITIVE_KEYS.some((p) => p.test(env.key));

    if ((isSecret || matchesSensitive) && env.target?.includes("preview")) {
      findings.push({
        id: `vercel_secret_preview_${env.key}`,
        rule: "vercel_secret_preview",
        envKey: env.key,
        message: `Secret "${env.key}" is exposed to preview deployments`,
        severity: matchesSensitive ? "critical" : "high",
        fixOptions: [
          { id: "remove_preview_target", label: "Remove preview target" },
          { id: "delete_env", label: "Delete env var" },
        ],
      });
    }
  }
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
 * Build a severity summary from a findings array.
 */
export function severitySummary(findings: any[]): Record<string, number> {
  const summary: Record<string, number> = { critical: 0, high: 0, medium: 0, low: 0 };
  for (const f of findings) summary[classifySeverity(f)]++;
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

/** Escape HTML for Telegram messages. */
export function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
