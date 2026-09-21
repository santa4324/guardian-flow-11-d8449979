import { fetchWithTimeout, TIMEOUT_MS } from "./fetch-timeout";
import { refundAiFix } from "./ai-fix-quota.functions";
import { getMcpAccountStatus } from "./mcp-api-key.functions";
import { gh, ghRaw, redactSecretsOnLine, resolveGithubToken } from "./github-scan.functions";
import { resolveSupabaseToken, runSql } from "./supabase-scan.functions";
import { resolveVercelContext, vercelUrl } from "./vercel-scan.functions";
import { logInfo, logWarn } from "./observability";
import { BUILD_COMMIT, RUNTIME_SERVICE } from "./runtime-info";

type FixContext = {
  supabase: any;
  userId: string;
  claims: any;
  mcp?: {
    traceId: string;
    keyId: string;
    keyPrefix: string;
    providerToken?: string;
    preflight?: McpPreflight;
  };
};
type FixErrorCode =
  | "PLAN_DENIED"
  | "IDENTITY_MAPPING_FAILED"
  | "QUOTA_EXHAUSTED"
  | "GITHUB_AUTH_MISSING"
  | "WRONG_INSTALLATION"
  | "GITHUB_UPSTREAM_FAILED"
  | "MANUAL_REVIEW_REQUIRED"
  | "PROJECT_NOT_REGISTERED"
  | "INTERNAL_ERROR";

export type McpFixResult =
  | {
      ok: true;
      provider: string;
      action: string;
      detail: string;
      status?: "applied" | "pending_merge";
      pull_request_url?: string;
      auto_merge_enabled?: boolean;
      auto_merged?: boolean;
      auto_merge_error?: string;
      plan: string;
      used: number;
      remaining: number;
      trace_id: string;
    }
  | {
      ok: false;
      code: FixErrorCode;
      error: string;
      reason?: string;
      plan?: string;
      used?: number;
      remaining?: number;
      trace_id: string;
      entitlement_source?: string;
      resolution_checks?: unknown;
      deployment_commit?: string;
      runtime_service?: string;
    };

export type McpPreflight = {
  status: Awaited<ReturnType<typeof getMcpAccountStatus>>;
  gate: { plan: string; used: number; remaining: number; trace_id: string };
};

export async function reserveMcpFixSlot(
  userId: string,
  traceId: string,
): Promise<{ ok: true; preflight: McpPreflight } | { ok: false; result: McpFixResult }> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const status = await getMcpAccountStatus(userId);
  if (!status.mcp_access) {
    return {
      ok: false,
      result: {
        ok: false,
        code: "PLAN_DENIED",
        error: `MCP fixes require Starter or Pro. Server entitlement: plan=${status.plan}, used=${status.fixes_used}, limit=${status.fixes_limit}.`,
        reason: "plan_free",
        plan: status.plan,
        used: status.fixes_used,
        remaining: status.fixes_remaining,
        trace_id: traceId,
        entitlement_source: status.source,
        resolution_checks: status.resolution_checks,
        deployment_commit: BUILD_COMMIT,
        runtime_service: RUNTIME_SERVICE,
      },
    };
  }
  if (status.fixes_remaining <= 0) {
    return {
      ok: false,
      result: {
        ok: false,
        code: "QUOTA_EXHAUSTED",
        error: `Monthly MCP fix limit reached. Server entitlement: plan=${status.plan}, used=${status.fixes_used}, limit=${status.fixes_limit}.`,
        reason: "limit_reached",
        plan: status.plan,
        used: status.fixes_used,
        remaining: 0,
        trace_id: traceId,
        entitlement_source: status.source,
        resolution_checks: status.resolution_checks,
        deployment_commit: BUILD_COMMIT,
        runtime_service: RUNTIME_SERVICE,
      },
    };
  }
  const nextCount = status.fixes_used + 1;
  const { error } = await supabaseAdmin
    .from("ai_fix_usage")
    .upsert(
      {
        user_id: userId,
        period_start: status.period_start,
        count: nextCount,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id,period_start" },
    );
  if (error)
    return {
      ok: false,
      result: {
        ok: false,
        code: "INTERNAL_ERROR",
        error: error.message,
        reason: "quota_reservation_failed",
        plan: status.plan,
        used: status.fixes_used,
        remaining: status.fixes_remaining,
        trace_id: traceId,
      },
    };
  return {
    ok: true,
    preflight: {
      status,
      gate: {
        plan: status.plan,
        used: nextCount,
        remaining: status.fixes_remaining - 1,
        trace_id: traceId,
      },
    },
  };
}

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
  const traceId = context.mcp?.traceId ?? crypto.randomUUID();
  const preflight = (context.mcp as any)?.preflight as McpPreflight | undefined;
  const status = preflight?.status ?? (await getMcpAccountStatus(context.userId));
  const connection = await supabaseAdmin
    .from("provider_oauth_connections")
    .select("id, user_id, external_id, account_label, metadata, auto_merge_low_risk")
    .eq("user_id", context.userId)
    .eq("provider", provider)
    .maybeSingle();
  const connectionMetadata = (connection.data?.metadata ?? {}) as Record<string, any>;
  const diagnostics = {
    traceId,
    deploymentCommit: BUILD_COMMIT,
    runtimeService: RUNTIME_SERVICE,
    mcpKeyId: context.mcp?.keyId ?? null,
    mcpKeyPrefix: context.mcp?.keyPrefix ?? null,
    userId: context.userId,
    workspaceId: null,
    organizationId: null,
    subscriptionOwnerId: status.owner_user_id,
    resolvedPlan: status.plan,
    entitlementSource: status.source,
    entitlementFunction: "resolveEntitlement",
    entitlementBranch: status.source,
    quotaSource: "ai_fix_usage",
    githubInstallationId:
      provider === "github"
        ? (connection.data?.external_id ?? connectionMetadata.installation_id ?? null)
        : null,
  };
  logInfo(
    {
      event: "mcp.fix.authorization.decision",
      endpoint: "/api/mcp",
      requestId: traceId,
      userId: context.userId,
    },
    {
      ...diagnostics,
      provider,
      projectRef,
      findingId: finding.id,
      optionId,
      allowed: status.mcp_access && status.fixes_remaining > 0,
    },
  );
  if (!preflight && !status.mcp_access) {
    return {
      ok: false,
      code: "PLAN_DENIED",
      error: `MCP fixes require Starter or Pro. Server entitlement: plan=${status.plan}, used=${status.fixes_used}, limit=${status.fixes_limit}.`,
      reason: "plan_free",
      plan: status.plan,
      used: status.fixes_used,
      remaining: status.fixes_remaining,
      trace_id: traceId,
      entitlement_source: status.source,
      resolution_checks: status.resolution_checks,
      deployment_commit: BUILD_COMMIT,
      runtime_service: RUNTIME_SERVICE,
    };
  }
  if (!preflight && status.fixes_remaining <= 0) {
    return {
      ok: false,
      code: "QUOTA_EXHAUSTED",
      error: `Monthly MCP fix limit reached. Server entitlement: plan=${status.plan}, used=${status.fixes_used}, limit=${status.fixes_limit}.`,
      reason: "limit_reached",
      plan: status.plan,
      used: status.fixes_used,
      remaining: 0,
      trace_id: traceId,
      entitlement_source: status.source,
      resolution_checks: status.resolution_checks,
      deployment_commit: BUILD_COMMIT,
      runtime_service: RUNTIME_SERVICE,
    };
  }

  const gate = preflight?.gate ?? {
    plan: status.plan,
    used: status.fixes_used + 1,
    remaining: status.fixes_remaining - 1,
    trace_id: traceId,
  };

  // SECURITY (finding M4): restrict fixes to the project registered on the
  // caller's connection — checked before quota reservation so an invalid
  // target never consumes a fix slot.
  {
    const { isRegisteredProject } = await import("./provider-oauth.server");
    if (!(await isRegisteredProject(context.userId, provider, projectRef))) {
      return {
        ok: false,
        code: "PROJECT_NOT_REGISTERED",
        error: "That project is not a connected StackShield project for this provider.",
        plan: status.plan,
        used: status.fixes_used,
        remaining: status.fixes_remaining,
        trace_id: traceId,
      };
    }
  }

  if (!preflight) {
    const { error: reserveError } = await supabaseAdmin
      .from("ai_fix_usage")
      .upsert(
        {
          user_id: context.userId,
          period_start: status.period_start,
          count: gate.used,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id,period_start" },
      );
    if (reserveError)
      return {
        ok: false,
        code: "INTERNAL_ERROR",
        error: reserveError.message,
        reason: "error",
        plan: status.plan,
        used: status.fixes_used,
        remaining: status.fixes_remaining,
        trace_id: traceId,
      };
  }
  try {
    const result = await (async () => {
      logInfo(
        { event: "mcp.fix.authorized", userId: context.userId },
        {
          provider,
          projectRef,
          findingId: finding.id,
          optionId,
          plan: gate.plan,
          used: gate.used,
          remaining: gate.remaining,
          trace_id: traceId,
        },
      );
      if (provider === "supabase") {
        const option = finding.fixOptions?.find((item: any) => item.id === optionId);
        if (optionId === "advisory") {
          return {
            ok: false as const,
            code: "MANUAL_REVIEW_REQUIRED" as const,
            error: "This Supabase finding requires manual policy review; no SQL was applied.",
            reason: "advisory",
            plan: gate.plan,
            used: gate.used,
            remaining: gate.remaining,
            trace_id: traceId,
          };
        }
        if (!option?.sql) throw new Error("That Supabase fix option is no longer available.");
        const token = await resolveSupabaseToken(context.userId);
        await runSql(token, projectRef, option.sql);
        return {
          ok: true as const,
          provider,
          action: optionId,
          detail: `Applied SQL fix to ${finding.schema ?? "public"}.${finding.table}.`,
          plan: gate.plan,
          used: gate.used,
          remaining: gate.remaining,
          trace_id: traceId,
        };
      }

      if (provider === "github") {
        return applyGithubFix(
          context.userId,
          projectRef,
          finding,
          optionId,
          gate,
          context.mcp?.providerToken,
          connection.data?.auto_merge_low_risk === true,
        );
      }

      return applyVercelFix(context.userId, projectRef, finding, optionId, gate);
    })();
    if (!result.ok) await refundAiFix(context.userId);
    return result;
  } catch (error) {
    await refundAiFix(context.userId);
    logWarn(
      { event: "mcp.fix.failed", userId: context.userId },
      {
        provider,
        projectRef,
        findingId: finding.id,
        optionId,
        error: error instanceof Error ? error.message : String(error),
      },
    );
    const message = error instanceof Error ? error.message : String(error);
    const code: FixErrorCode =
      provider === "github"
        ? /No GitHub connection found/i.test(message)
          ? "GITHUB_AUTH_MISSING"
          : /installation/i.test(message)
            ? "WRONG_INSTALLATION"
            : "GITHUB_UPSTREAM_FAILED"
        : "INTERNAL_ERROR";
    return {
      ok: false,
      code,
      error: message,
      trace_id: traceId,
      plan: status.plan,
      used: gate.used,
      remaining: gate.remaining,
    };
  }
}

async function applyGithubFix(
  userId: string,
  repoRef: string,
  finding: any,
  action: string,
  gate: { plan: string; used: number; remaining: number; trace_id: string },
  providerToken?: string,
  autoMergeLowRisk = false,
): Promise<McpFixResult> {
  if (!["redact_line", "delete_file", "enable_branch_protection"].includes(action)) {
    throw new Error("That GitHub finding does not have an automated MCP fix.");
  }
  const [owner, repo] = repoRef.split("/");
  const token = providerToken ?? (await resolveGithubToken(userId));
  const repoInfo: any = await gh(`/repos/${owner}/${repo}`, token);
  const branch = repoInfo.default_branch ?? "main";

  if (action === "enable_branch_protection") {
    const response = await ghRaw(
      `/repos/${owner}/${repo}/branches/${encodeURIComponent(branch)}/protection`,
      token,
      {
        method: "PUT",
        headers: { "Content-Type": "application/json", Accept: "application/vnd.github+json" },
        body: JSON.stringify({
          required_status_checks: null,
          enforce_admins: true,
          required_pull_request_reviews: {
            required_approving_review_count: 1,
            dismiss_stale_reviews: true,
          },
          restrictions: null,
          allow_force_pushes: false,
          allow_deletions: false,
        }),
      },
    );
    if (!response.ok) throw new Error(`GitHub ${response.status}: ${await response.text()}`);
    return {
      ok: true,
      provider: "github",
      action,
      detail: `Enabled protection on ${branch}.`,
      ...gate,
    };
  }

  const path = String(finding.path ?? "");
  if (!path || (action === "redact_line" && (!finding.line || finding.line < 1))) {
    throw new Error("The GitHub finding is missing its file path or line number.");
  }
  const stamp = Date.now();
  const safePath = path.replace(/[^\w.-]+/g, "-").slice(0, 40);
  const newBranch = `stackshield/${action === "delete_file" ? "delete" : "redact"}-${safePath}-${stamp}`;
  const ref = await ghRaw(
    `/repos/${owner}/${repo}/git/ref/heads/${encodeURIComponent(branch)}`,
    token,
  );
  if (!ref.ok) throw new Error(`Fetch base ref: ${ref.status}`);
  const baseSha = (await ref.json()).object.sha as string;
  const createRef = await ghRaw(`/repos/${owner}/${repo}/git/refs`, token, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ref: `refs/heads/${newBranch}`, sha: baseSha }),
  });
  if (!createRef.ok)
    throw new Error(`Create branch: ${createRef.status}: ${await createRef.text()}`);

  const fileResponse = await ghRaw(
    `/repos/${owner}/${repo}/contents/${encodeURIComponent(path)}?ref=${encodeURIComponent(branch)}`,
    token,
  );
  if (!fileResponse.ok) throw new Error(`Read file: ${fileResponse.status}`);
  const file: any = await fileResponse.json();
  let commitSha: string | null = null;

  if (action === "delete_file") {
    const deleted = await ghRaw(
      `/repos/${owner}/${repo}/contents/${encodeURIComponent(path)}`,
      token,
      {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: `chore(security): remove ${path} via StackShield`,
          sha: file.sha,
          branch: newBranch,
        }),
      },
    );
    if (!deleted.ok) throw new Error(`Delete file: ${deleted.status}: ${await deleted.text()}`);
    commitSha = (await deleted.json()).commit?.sha ?? null;
  } else {
    const content = Buffer.from(String(file.content ?? ""), "base64").toString("utf-8");
    const lines = content.split("\n");
    const index = Number(finding.line) - 1;
    if (index < 0 || index >= lines.length)
      throw new Error("Line out of range; the file changed since the scan.");
    const redacted = redactSecretsOnLine(lines[index]);
    lines[index] =
      redacted === lines[index]
        ? "// REDACTED_BY_STACKSHIELD — secret removed; rotate at provider"
        : redacted;
    const updated = await ghRaw(
      `/repos/${owner}/${repo}/contents/${encodeURIComponent(path)}`,
      token,
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: `chore(security): redact leaked secret in ${path}:${finding.line} via StackShield`,
          content: Buffer.from(lines.join("\n"), "utf-8").toString("base64"),
          sha: file.sha,
          branch: newBranch,
        }),
      },
    );
    if (!updated.ok) throw new Error(`Update file: ${updated.status}: ${await updated.text()}`);
    commitSha = (await updated.json()).commit?.sha ?? null;
  }

  const prResponse = await ghRaw(`/repos/${owner}/${repo}/pulls`, token, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      title:
        action === "delete_file"
          ? `Security: remove ${path}`
          : `Security: redact secret in ${path}:${finding.line}`,
      head: newBranch,
      base: branch,
      body: "Automated fix opened by StackShield. Rotate any exposed credential at the provider; redaction does not scrub git history.",
    }),
  });
  if (!prResponse.ok) throw new Error(`Open PR: ${prResponse.status}: ${await prResponse.text()}`);
  const pr: any = await prResponse.json();
  const lowRisk =
    action === "redact_line" &&
    !path.toLowerCase().includes("rls") &&
    !path.toLowerCase().includes("auth");
  let autoMerged = false;
  let autoMergeError: string | undefined;
  if (autoMergeLowRisk && lowRisk) {
    const mergeResponse = await ghRaw(`/repos/${owner}/${repo}/pulls/${pr.number}/merge`, token, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        merge_method: "squash",
        commit_title: `fix: merge StackShield security fix (#${pr.number})`,
      }),
    });
    if (mergeResponse.ok) {
      autoMerged = true;
    } else {
      autoMergeError = `GitHub ${mergeResponse.status}: ${(await mergeResponse.text()).slice(0, 240)}`;
    }
  }
  return {
    ok: true,
    provider: "github",
    action,
    status: autoMerged ? "applied" : "pending_merge",
    pull_request_url: pr.html_url,
    auto_merge_enabled: autoMergeLowRisk,
    auto_merged: autoMerged,
    ...(autoMergeError ? { auto_merge_error: autoMergeError } : {}),
    detail: autoMerged
      ? `Opened and automatically merged pull request #${pr.number}: ${pr.html_url}.`
      : `Opened pull request #${pr.number}: ${pr.html_url}. The finding will remain on the default branch until the pull request is merged${autoMergeError ? `; automatic merge failed: ${autoMergeError}` : ""}.`,
    ...gate,
  };
}

async function applyVercelFix(
  userId: string,
  projectId: string,
  finding: any,
  action: string,
  gate: { plan: string; used: number; remaining: number; trace_id: string },
): Promise<McpFixResult> {
  if (!["delete_env", "remove_preview_target", "delete_preview_deployment"].includes(action)) {
    throw new Error("That Vercel finding does not have an automated MCP fix.");
  }
  const { token, teamId } = await resolveVercelContext(userId);
  const headers = { Authorization: `Bearer ${token}` };
  const envId = String(finding.envId ?? finding.deploymentId ?? "");
  const base = vercelUrl(
    `https://api.vercel.com/v9/projects/${encodeURIComponent(projectId)}/env/${encodeURIComponent(envId)}`,
    teamId,
  );

  if (action === "delete_preview_deployment") {
    const response = await fetchWithTimeout(
      vercelUrl(`https://api.vercel.com/v13/deployments/${encodeURIComponent(envId)}`, teamId),
      { method: "DELETE", headers },
      TIMEOUT_MS.vercelWrite,
      "The Vercel API",
    );
    if (!response.ok) throw new Error(`Vercel ${response.status}: ${await response.text()}`);
  } else if (action === "delete_env") {
    const response = await fetchWithTimeout(
      base,
      { method: "DELETE", headers },
      TIMEOUT_MS.vercelWrite,
      "The Vercel API",
    );
    if (!response.ok) throw new Error(`Vercel ${response.status}: ${await response.text()}`);
  } else {
    const targets = (finding.targets ?? []).filter((target: string) => target !== "preview");
    if (targets.length === 0) {
      const response = await fetchWithTimeout(
        base,
        { method: "DELETE", headers },
        TIMEOUT_MS.vercelWrite,
        "The Vercel API",
      );
      if (!response.ok) throw new Error(`Vercel ${response.status}: ${await response.text()}`);
    } else {
      const response = await fetchWithTimeout(
        base,
        {
          method: "PATCH",
          headers: { ...headers, "Content-Type": "application/json" },
          body: JSON.stringify({ target: targets }),
        },
        TIMEOUT_MS.vercelWrite,
        "The Vercel API",
      );
      if (!response.ok) throw new Error(`Vercel ${response.status}: ${await response.text()}`);
    }
  }
  return {
    ok: true,
    provider: "vercel",
    action,
    detail: `Applied ${action} to ${finding.envKey ?? envId}.`,
    ...gate,
  };
}
