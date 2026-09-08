import { fetchWithTimeout, TIMEOUT_MS } from "./fetch-timeout";
import { refundAiFix } from "./ai-fix-quota.functions";
import { getMcpAccountStatus } from "./mcp-api-key.functions";
import { gh, ghRaw, redactSecretsOnLine, resolveGithubToken } from "./github-scan.functions";
import { resolveSupabaseToken, runSql } from "./supabase-scan.functions";
import { resolveVercelContext, vercelUrl } from "./vercel-scan.functions";
import { logInfo, logWarn } from "./observability";

type FixContext = { supabase: any; userId: string; claims: any };

export type McpFixResult =
  | { ok: true; provider: string; action: string; detail: string; plan: string; used: number; remaining: number }
  | { ok: false; error: string; reason?: string; plan?: string; used?: number; remaining?: number };

/**
 * Apply one of the scanner's already-present fix options. MCP never accepts
 * arbitrary SQL or arbitrary provider commands: the route resolves a fresh
 * finding first, then passes only its selected option here.
 */
export async function applyMcpFix(
  context: FixContext,
  provider: "supabase" | "github" | "vercel",
  projectRef: string,
  finding: any,
  optionId: string,
): Promise<McpFixResult> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const status = await getMcpAccountStatus(context.userId);
  if (!status.mcp_access) {
    return {
      ok: false,
      error: `MCP fixes require Starter or Pro. Server entitlement: plan=${status.plan}, used=${status.fixes_used}, limit=${status.fixes_limit}.`,
      reason: "plan_free",
      plan: status.plan,
      used: status.fixes_used,
      remaining: status.fixes_remaining,
    };
  }
  if (status.fixes_remaining <= 0) {
    return {
      ok: false,
      error: `Monthly MCP fix limit reached. Server entitlement: plan=${status.plan}, used=${status.fixes_used}, limit=${status.fixes_limit}.`,
      reason: "limit_reached",
      plan: status.plan,
      used: status.fixes_used,
      remaining: 0,
    };
  }

  const periodStart = status.period_start;
  const nextCount = status.fixes_used + 1;
  const { error: reserveError } = await supabaseAdmin
    .from("ai_fix_usage")
    .upsert({ user_id: context.userId, period_start: periodStart, count: nextCount, updated_at: new Date().toISOString() }, { onConflict: "user_id,period_start" });
  if (reserveError) return { ok: false, error: reserveError.message, reason: "error", plan: status.plan, used: status.fixes_used, remaining: status.fixes_remaining };

  const gate = { plan: status.plan, used: nextCount, remaining: status.fixes_remaining - 1 };
  try {
    const result = await (async () => {
      logInfo({ event: "mcp.fix.authorized", userId: context.userId }, {
        provider,
        projectRef,
        findingId: finding.id,
        optionId,
        plan: gate.plan,
        used: gate.used,
        remaining: gate.remaining,
      });
      if (provider === "supabase") {
        const option = finding.fixOptions?.find((item: any) => item.id === optionId);
        if (!option?.sql) throw new Error("That Supabase fix option is no longer available.");
        const token = await resolveSupabaseToken(context.userId);
        await runSql(token, projectRef, option.sql);
        return {
          ok: true,
          provider,
          action: optionId,
          detail: `Applied SQL fix to ${finding.schema ?? "public"}.${finding.table}.`,
          plan: gate.plan,
          used: gate.used,
          remaining: gate.remaining,
        };
      }

      if (provider === "github") {
        return applyGithubFix(context.userId, projectRef, finding, optionId, gate);
      }

      return applyVercelFix(context.userId, projectRef, finding, optionId, gate);
    })();
    if (!result.ok) await refundAiFix(context.userId);
    return result;
  } catch (error) {
    await refundAiFix(context.userId);
    logWarn({ event: "mcp.fix.failed", userId: context.userId }, {
      provider,
      projectRef,
      findingId: finding.id,
      optionId,
      error: error instanceof Error ? error.message : String(error),
    });
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

async function applyGithubFix(
  userId: string,
  repoRef: string,
  finding: any,
  action: string,
  gate: { plan: string; used: number; remaining: number },
): Promise<McpFixResult> {
  if (!["redact_line", "delete_file", "enable_branch_protection"].includes(action)) {
    throw new Error("That GitHub finding does not have an automated MCP fix.");
  }
  const [owner, repo] = repoRef.split("/");
  const token = await resolveGithubToken(userId);
  const repoInfo: any = await gh(`/repos/${owner}/${repo}`, token);
  const branch = repoInfo.default_branch ?? "main";

  if (action === "enable_branch_protection") {
    const response = await ghRaw(`/repos/${owner}/${repo}/branches/${encodeURIComponent(branch)}/protection`, token, {
      method: "PUT",
      headers: { "Content-Type": "application/json", Accept: "application/vnd.github+json" },
      body: JSON.stringify({
        required_status_checks: null,
        enforce_admins: true,
        required_pull_request_reviews: { required_approving_review_count: 1, dismiss_stale_reviews: true },
        restrictions: null,
        allow_force_pushes: false,
        allow_deletions: false,
      }),
    });
    if (!response.ok) throw new Error(`GitHub ${response.status}: ${await response.text()}`);
    return { ok: true, provider: "github", action, detail: `Enabled protection on ${branch}.`, ...gate };
  }

  const path = String(finding.path ?? "");
  if (!path || (action === "redact_line" && (!finding.line || finding.line < 1))) {
    throw new Error("The GitHub finding is missing its file path or line number.");
  }
  const stamp = Date.now();
  const safePath = path.replace(/[^\w.-]+/g, "-").slice(0, 40);
  const newBranch = `stackshield/${action === "delete_file" ? "delete" : "redact"}-${safePath}-${stamp}`;
  const ref = await ghRaw(`/repos/${owner}/${repo}/git/ref/heads/${encodeURIComponent(branch)}`, token);
  if (!ref.ok) throw new Error(`Fetch base ref: ${ref.status}`);
  const baseSha = (await ref.json()).object.sha as string;
  const createRef = await ghRaw(`/repos/${owner}/${repo}/git/refs`, token, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ref: `refs/heads/${newBranch}`, sha: baseSha }),
  });
  if (!createRef.ok) throw new Error(`Create branch: ${createRef.status}: ${await createRef.text()}`);

  const fileResponse = await ghRaw(`/repos/${owner}/${repo}/contents/${encodeURIComponent(path)}?ref=${encodeURIComponent(branch)}`, token);
  if (!fileResponse.ok) throw new Error(`Read file: ${fileResponse.status}`);
  const file: any = await fileResponse.json();
  let commitSha: string | null = null;

  if (action === "delete_file") {
    const deleted = await ghRaw(`/repos/${owner}/${repo}/contents/${encodeURIComponent(path)}`, token, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: `chore(security): remove ${path} via StackShield`, sha: file.sha, branch: newBranch }),
    });
    if (!deleted.ok) throw new Error(`Delete file: ${deleted.status}: ${await deleted.text()}`);
    commitSha = (await deleted.json()).commit?.sha ?? null;
  } else {
    const content = Buffer.from(String(file.content ?? ""), "base64").toString("utf-8");
    const lines = content.split("\n");
    const index = Number(finding.line) - 1;
    if (index < 0 || index >= lines.length) throw new Error("Line out of range; the file changed since the scan.");
    const redacted = redactSecretsOnLine(lines[index]);
    lines[index] = redacted === lines[index] ? "// REDACTED_BY_STACKSHIELD — secret removed; rotate at provider" : redacted;
    const updated = await ghRaw(`/repos/${owner}/${repo}/contents/${encodeURIComponent(path)}`, token, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        message: `chore(security): redact leaked secret in ${path}:${finding.line} via StackShield`,
        content: Buffer.from(lines.join("\n"), "utf-8").toString("base64"),
        sha: file.sha,
        branch: newBranch,
      }),
    });
    if (!updated.ok) throw new Error(`Update file: ${updated.status}: ${await updated.text()}`);
    commitSha = (await updated.json()).commit?.sha ?? null;
  }

  const prResponse = await ghRaw(`/repos/${owner}/${repo}/pulls`, token, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      title: action === "delete_file" ? `Security: remove ${path}` : `Security: redact secret in ${path}:${finding.line}`,
      head: newBranch,
      base: branch,
      body: "Automated fix opened by StackShield. Rotate any exposed credential at the provider; redaction does not scrub git history.",
    }),
  });
  if (!prResponse.ok) throw new Error(`Open PR: ${prResponse.status}: ${await prResponse.text()}`);
  const pr: any = await prResponse.json();
  return {
    ok: true,
    provider: "github",
    action,
    detail: `Opened pull request #${pr.number}: ${pr.html_url}`,
    ...gate,
  };
}

async function applyVercelFix(
  userId: string,
  projectId: string,
  finding: any,
  action: string,
  gate: { plan: string; used: number; remaining: number },
): Promise<McpFixResult> {
  if (!["delete_env", "remove_preview_target", "delete_preview_deployment"].includes(action)) {
    throw new Error("That Vercel finding does not have an automated MCP fix.");
  }
  const { token, teamId } = await resolveVercelContext(userId);
  const headers = { Authorization: `Bearer ${token}` };
  const envId = String(finding.envId ?? finding.deploymentId ?? "");
  const base = vercelUrl(`https://api.vercel.com/v9/projects/${encodeURIComponent(projectId)}/env/${encodeURIComponent(envId)}`, teamId);

  if (action === "delete_preview_deployment") {
    const response = await fetchWithTimeout(vercelUrl(`https://api.vercel.com/v13/deployments/${encodeURIComponent(envId)}`, teamId), { method: "DELETE", headers }, TIMEOUT_MS.vercelWrite, "The Vercel API");
    if (!response.ok) throw new Error(`Vercel ${response.status}: ${await response.text()}`);
  } else if (action === "delete_env") {
    const response = await fetchWithTimeout(base, { method: "DELETE", headers }, TIMEOUT_MS.vercelWrite, "The Vercel API");
    if (!response.ok) throw new Error(`Vercel ${response.status}: ${await response.text()}`);
  } else {
    const targets = (finding.targets ?? []).filter((target: string) => target !== "preview");
    if (targets.length === 0) {
      const response = await fetchWithTimeout(base, { method: "DELETE", headers }, TIMEOUT_MS.vercelWrite, "The Vercel API");
      if (!response.ok) throw new Error(`Vercel ${response.status}: ${await response.text()}`);
    } else {
      const response = await fetchWithTimeout(base, { method: "PATCH", headers: { ...headers, "Content-Type": "application/json" }, body: JSON.stringify({ target: targets }) }, TIMEOUT_MS.vercelWrite, "The Vercel API");
      if (!response.ok) throw new Error(`Vercel ${response.status}: ${await response.text()}`);
    }
  }
  return { ok: true, provider: "vercel", action, detail: `Applied ${action} to ${finding.envKey ?? envId}.`, ...gate };
}
