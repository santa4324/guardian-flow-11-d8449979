/**
 * Manual scan trigger for testing scheduled scans, drift detection, and Telegram alerts.
 * This bypasses the cron schedule and runs a scan immediately.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { logInfo, logWarn, logError } from "./observability";

/** Severity classification for a single finding. */
function classifySeverity(finding: any): "critical" | "high" | "medium" | "low" {
  const text = JSON.stringify(finding).toLowerCase();
  if (text.includes("rls") && (text.includes("disabled") || text.includes("missing"))) return "critical";
  if (text.includes("service_role") || text.includes("secret") || text.includes("leaked")) return "high";
  if (text.includes("cors") || text.includes("header") || text.includes("exposed")) return "medium";
  return "low";
}

function severitySummary(findings: any[]): Record<string, number> {
  const summary: Record<string, number> = { critical: 0, high: 0, medium: 0, low: 0 };
  for (const f of findings) summary[classifySeverity(f)]++;
  return summary;
}

function findingFingerprint(finding: any): string {
  const file = finding.file ?? finding.path ?? finding.envKey ?? finding.table ?? "";
  const rule = finding.rule ?? finding.id ?? finding.check ?? finding.message ?? "";
  return `${file}::${rule}`;
}

function detectDrift(currentFindings: any[], previousFindings: any[]): any[] {
  const prevFps = new Set(previousFindings.map(findingFingerprint));
  return currentFindings.filter((f) => !prevFps.has(findingFingerprint(f)));
}

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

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
    const { getValidAccessToken, getVercelContext } = await import("./provider-oauth.server");
    const { fetchWithTimeout, TIMEOUT_MS } = await import("./fetch-timeout");

    const userId = context.userId;
    const { provider, projectRef } = data;

    logInfo(
      { event: "manual_scan.start", endpoint: "manualScanTrigger", userId },
      { provider, projectRef },
    );

    // ── Run the scan ──────────────────────────────────────────────
    let findings: any[] = [];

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

      for (const t of tables) {
        if (!t.rls_enabled) {
          findings.push({
            id: `rls_disabled_${t.tablename}`,
            table: t.tablename,
            schema: t.schemaname,
            message: `RLS is disabled on ${t.tablename}`,
            severity: "critical",
            fixOptions: [
              { id: "enable_rls", label: "Enable RLS", sql: `ALTER TABLE public.${t.tablename} ENABLE ROW LEVEL SECURITY;` },
            ],
          });
        }
      }
    } else if (provider === "github") {
      const token = await getValidAccessToken(userId, "github");
      if (!token) throw new Error("No GitHub token found. Reconnect GitHub first.");

      const { gh } = await import("@/lib/github-scan.functions");
      const [owner, repo] = projectRef.split("/");
      const repoInfo: any = await gh(`/repos/${owner}/${repo}`, token);
      const branch = repoInfo.default_branch ?? "main";
      const tree: any = await gh(
        `/repos/${owner}/${repo}/git/trees/${branch}?recursive=1`,
        token,
      );

      const secretPatterns = [
        { pattern: /(?:api[_-]?key|apikey|secret[_-]?key|api[_-]?secret)\s*[:=]\s*['"][A-Za-z0-9+/=_-]{16,}['"]/gi, rule: "hardcoded_secret" },
        { pattern: /(?:password|passwd|pwd)\s*[:=]\s*['"][^'"]{8,}['"]/gi, rule: "hardcoded_password" },
        { pattern: /(?:token|auth[_-]?token|access[_-]?token)\s*[:=]\s*['"][A-Za-z0-9+/=_-]{16,}['"]/gi, rule: "hardcoded_token" },
        { pattern: /-----BEGIN (?:RSA |EC )?PRIVATE KEY-----/g, rule: "private_key" },
        { pattern: /ghp_[A-Za-z0-9]{36}/g, rule: "github_pat_exposed" },
        { pattern: /sk-[A-Za-z0-9]{32,}/g, rule: "openai_key_exposed" },
        { pattern: /eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}/g, rule: "jwt_exposed" },
      ];

      const IGNORED_DIRS = ["node_modules", ".git", "dist", "build", ".next", "vendor"];
      const treeEntries: any[] = tree.tree ?? [];

      for (const entry of treeEntries) {
        if (entry.type !== "blob") continue;
        if (IGNORED_DIRS.some((d) => entry.path.startsWith(d + "/"))) continue;
        if (!/\.(js|ts|jsx|tsx|py|rb|go|java|env|json|yaml|yml|toml|cfg|conf|ini|sh)$/i.test(entry.path)) continue;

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
                  path: entry.path,
                  line: i + 1,
                  rule,
                  message: `Potential ${rule.replace(/_/g, " ")} in ${entry.path}:${i + 1}`,
                  match: line.trim().slice(0, 120),
                  severity: rule.includes("private_key") || rule.includes("pat") ? "critical" : "high",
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
    } else if (provider === "vercel") {
      const ctx = await getVercelContext(userId);
      if (!ctx) throw new Error("No Vercel token found. Reconnect Vercel first.");

      const headers = { Authorization: `Bearer ${ctx.token}` };
      const teamQs = ctx.teamId ? `?teamId=${encodeURIComponent(ctx.teamId)}` : "";
      const envUrl = `https://api.vercel.com/v9/projects/${encodeURIComponent(projectRef)}/env${teamQs}`;
      const r = await fetchWithTimeout(envUrl, { headers }, TIMEOUT_MS.vercel, "Vercel env scan");
      if (!r.ok) throw new Error(`Vercel API returned ${r.status}`);
      const envs: any[] = (await r.json()).envs ?? [];

      const SENSITIVE_KEYS = [
        /database_url/i, /postgres/i, /mysql/i, /mongo/i, /redis/i,
        /service_role/i, /supabase_url/i, /supabase_key/i, /anon_key/i,
        /secret_key/i, /api_key/i, /private_key/i, /jwt_secret/i,
        /smtp/i, /sendgrid/i, /twilio/i, /stripe/i, /webhook_secret/i,
        /oauth/i, /token/i, /password/i, /credential/i, /auth_token/i,
      ];

      for (const env of envs) {
        const isSecret = env.type === "encrypted";
        const matchesSensitive = SENSITIVE_KEYS.some((p) => p.test(env.key));

        if ((isSecret || matchesSensitive) && env.target?.includes("preview")) {
          findings.push({
            id: `vercel_secret_preview_${env.key}`,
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
    }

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
          findings,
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

    // ── Drift detection ───────────────────────────────────────────
    let newFindings: any[] = [];
    try {
      const { data: prevScan } = await (supabaseAdmin as any)
        .from("scan_results")
        .select("findings")
        .eq("user_id", userId)
        .eq("provider", provider)
        .eq("project_ref", projectRef)
        .order("scanned_at", { ascending: false })
        .limit(2)
        .maybeSingle();
      // Skip the one we just inserted (it's the first result since we limit 2)
      // If there are 2 results, the second one is the previous scan
      const { data: scans } = await (supabaseAdmin as any)
        .from("scan_results")
        .select("findings")
        .eq("user_id", userId)
        .eq("provider", provider)
        .eq("project_ref", projectRef)
        .order("scanned_at", { ascending: false })
        .limit(3);
      const previousFindings = (scans?.[1] as any)?.findings ?? [];
      newFindings = detectDrift(findings, previousFindings);
    } catch {
      // scan_results table may not exist — first scan, all findings are "new"
      newFindings = findings;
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
            body: JSON.stringify({ chat_id: chatId, text: message, parse_mode: "HTML", disable_web_page_preview: true }),
          });
          telegramSent = true;
          logInfo({ event: "drift_alert.sent", userId }, { provider, projectRef, findingsCount: newFindings.length });
        }
      } catch (e) {
        logWarn({ event: "drift_alert.failed" }, { error: (e as Error).message });
      }
    }

    logInfo(
      { event: "manual_scan.complete", userId },
      { provider, projectRef, totalFindings: findings.length, newFindings: newFindings.length, telegramSent },
    );

    // Purge scan results older than 30 days (data retention policy)
    await purgeOldScanResults();

    return {
      ok: true as const,
      findings,
      severity,
      newFindings,
      telegramSent,
      savedResultId,
      scanCount: (await (supabaseAdmin as any)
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
