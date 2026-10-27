import { createFileRoute } from "@tanstack/react-router";
import { logInfo, logWarn, logError } from "@/lib/observability";
import { BUILD_COMMIT, RUNTIME_SERVICE } from "@/lib/runtime-info";

/**
 * MCP (Model Context Protocol) server endpoint.
 *
 * Exposes tools for AI assistants (Claude Code, Cursor, etc.) to interact
 * with StackShield:
 *   - stackshield_scan(project_ref) — run a scan and return findings
 *   - stackshield_get_findings(project_ref) — get latest scan results
 *
 * Authenticated via a StackShield API key in either the Authorization header
 * or the `api_key` query parameter. Supporting both forms keeps
 * this endpoint compatible with MCP clients that do not forward custom
 * headers reliably.
 *
 * SECURITY: the query-parameter form is DEPRECATED (scan finding M3) — keys
 * in URLs leak into access logs, proxies, and Referer headers. Every query-
 * authenticated request is logged for migration tracking; the Bearer header
 * form is the supported path. The endpoint is IP-rate-limited to blunt
 * online key guessing.
 *
 * Usage:
 *   curl -X POST https://stackshield.org/api/mcp \
 *     -H "Authorization: Bearer ss_your_api_key_here" \
 *     -H "Content-Type: application/json" \
 *     -d '{"jsonrpc":"2.0","method":"tools/list","id":1}'
 */
export const Route = createFileRoute("/api/mcp")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const traceId = crypto.randomUUID();

        // Declared outside the auth guard so the request handler below keeps
        // access after the try block closes.
        let userId = "";
        let identity: any = null;

        // Auth and rate limiting run before the main request try block below,
        // so they need their own guard: a throw here (DB outage, failed dynamic
        // import) used to escape uncaught and crash every MCP request.
        try {
          // SECURITY (finding M3): per-IP rate limit. Key verification hits the
          // database, so without a limit this endpoint is an online guessing
          // surface. Fails open only if the limiter itself is unavailable.
          {
            const { getRequest } = await import("@tanstack/react-start/server");
            const { checkIpRateLimit, extractClientIp, IP_API_LIMIT, IP_API_WINDOW_SECONDS } =
              await import("@/lib/rate-limit.server");
            const ip = extractClientIp(getRequest());
            const rl = await checkIpRateLimit(ip, "ip:mcp", IP_API_LIMIT, IP_API_WINDOW_SECONDS);
            if (!rl.ok) {
              return new Response(
                JSON.stringify({
                  jsonrpc: "2.0",
                  error: { code: -32000, message: "Too many requests. Please slow down." },
                  id: null,
                }),
                {
                  status: 429,
                  headers: {
                    "Content-Type": "application/json",
                    "Retry-After": String(rl.retryAfterSeconds),
                  },
                },
              );
            }
          }
          // Some MCP clients strip custom headers, so accept the documented
          // query form as a fallback. Never log the raw key.
          const url = new URL(request.url);
          const authHeader =
            request.headers.get("Authorization") ?? request.headers.get("authorization");
          const bearerKey = authHeader?.match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
          const queryKey = url.searchParams.get("api_key")?.trim();
          const rawKey = bearerKey || queryKey;
          const authSource = bearerKey ? "bearer" : queryKey ? "query" : "none";
          if (!bearerKey && queryKey) {
            // Deprecated transport (finding M3): log so we can track which
            // clients still rely on query-string keys before removing support.
            logWarn(
              { event: "mcp.auth.query_key_deprecated", endpoint: "/api/mcp" },
              {
                note: "api_key in query string leaks into logs/proxies — migrate to Authorization: Bearer",
              },
            );
          }

          if (!rawKey) {
            logWarn({
              event: "mcp.auth.failed",
              authSource,
              reason: "missing_api_key",
              keyLength: 0,
            });
            return unauthorizedResponse("Missing API key");
          }

          const { verifyApiKeyIdentity } = await import("@/lib/mcp-api-key.functions");
          identity = await verifyApiKeyIdentity(rawKey);
          userId = identity?.userId ?? "";
          if (!identity) {
            logWarn({
              event: "mcp.auth.failed",
              authSource,
              reason: "key_not_found_or_expired",
              keyLength: rawKey.length,
              keyFormat: rawKey.startsWith("ss_") ? "stackshield" : "unknown",
            });
            return unauthorizedResponse("Invalid API key");
          }

          logInfo(
            {
              event: "mcp.request.authenticated",
              endpoint: "/api/mcp",
              requestId: traceId,
              userId,
            },
            {
              keyPrefix: identity.keyPrefix,
              keyId: identity.keyId,
              deploymentCommit: BUILD_COMMIT,
              runtimeService: RUNTIME_SERVICE,
            },
          );
        } catch (authErr) {
          logError(
            { event: "mcp.request.pre_auth_failed", endpoint: "/api/mcp", requestId: traceId },
            authErr,
          );
          return new Response(
            JSON.stringify({
              jsonrpc: "2.0",
              error: { code: -32603, message: "Internal error" },
              id: null,
            }),
            { status: 500, headers: { "Content-Type": "application/json" } },
          );
        }

        let body: any;
        try {
          body = await request.json();
        } catch {
          return jsonResponse({
            jsonrpc: "2.0",
            error: { code: -32700, message: "Parse error" },
            id: null,
          });
        }

        const { method, id } = body;

        try {
          switch (method) {
            case "initialize":
              return jsonResponse({
                jsonrpc: "2.0",
                result: {
                  protocolVersion: "2024-11-05",
                  capabilities: { tools: {} },
                  serverInfo: { name: "stackshield", version: "1.0.0" },
                },
                id,
              });

            case "tools/list":
              return jsonResponse({
                jsonrpc: "2.0",
                result: {
                  tools: [
                    {
                      name: "stackshield_scan",
                      description:
                        "Run a security scan on a connected project. Returns findings with severity, file paths, and suggested fixes.",
                      inputSchema: {
                        type: "object",
                        properties: {
                          project_ref: {
                            type: "string",
                            description:
                              "The project reference (Supabase project ID, GitHub owner/repo, or Vercel project ID)",
                          },
                          provider: {
                            type: "string",
                            enum: ["supabase", "github", "vercel"],
                            description: "The provider to scan",
                          },
                        },
                        required: ["project_ref", "provider"],
                      },
                    },
                    {
                      name: "stackshield_get_findings",
                      description:
                        "Get the latest scan results for a project without running a new scan.",
                      inputSchema: {
                        type: "object",
                        properties: {
                          project_ref: {
                            type: "string",
                            description: "The project reference",
                          },
                          provider: {
                            type: "string",
                            enum: ["supabase", "github", "vercel"],
                            description: "The provider",
                          },
                        },
                        required: ["project_ref", "provider"],
                      },
                    },
                    {
                      name: "stackshield_list_projects",
                      description: "List all connected projects and their scan schedules.",
                      inputSchema: { type: "object", properties: {} },
                    },
                    {
                      name: "stackshield_account_status",
                      description:
                        "Show the StackShield plan and monthly MCP fix entitlement for the authenticated account. Does not expose secrets.",
                      inputSchema: { type: "object", properties: {} },
                    },
                    {
                      name: "stackshield_apply_fix",
                      description:
                        "Apply one approved fix option from a fresh StackShield finding. MCP reflects the connected GitHub auto-merge-low-risk setting: eligible redact_line fixes are automatically squash-merged when enabled, while other GitHub fixes return status=pending_merge. Supabase fixes run the selected SQL; Vercel fixes update or delete the selected resource. Requires explicit confirmation and a Starter or Pro plan.",
                      inputSchema: {
                        type: "object",
                        properties: {
                          project_ref: {
                            type: "string",
                            description: "The connected project reference",
                          },
                          provider: { type: "string", enum: ["supabase", "github", "vercel"] },
                          finding_id: {
                            type: "string",
                            description: "Finding ID returned by stackshield_scan",
                          },
                          fix_option_id: {
                            type: "string",
                            description: "Fix option ID returned for that finding",
                          },
                          confirm: {
                            type: "boolean",
                            description: "Must be true to apply the selected fix",
                          },
                        },
                        required: [
                          "project_ref",
                          "provider",
                          "finding_id",
                          "fix_option_id",
                          "confirm",
                        ],
                      },
                    },
                  ],
                },
                id,
              });

            case "tools/call": {
              const toolName = body.params?.name;
              const args = body.params?.arguments ?? {};

              if (toolName === "stackshield_scan") {
                return await handleScan(userId, args, id);
              }
              if (toolName === "stackshield_get_findings") {
                return await handleGetFindings(userId, args, id);
              }
              if (toolName === "stackshield_list_projects") {
                return await handleListProjects(userId, id);
              }
              if (toolName === "stackshield_account_status") {
                const { getMcpAccountStatus } = await import("@/lib/mcp-api-key.functions");
                const status = await getMcpAccountStatus(userId);
                logInfo(
                  {
                    event: "mcp.entitlement.status",
                    endpoint: "/api/mcp",
                    requestId: traceId,
                    userId,
                  },
                  {
                    keyPrefix: identity.keyPrefix,
                    keyId: identity.keyId,
                    deploymentCommit: BUILD_COMMIT,
                    runtimeService: RUNTIME_SERVICE,
                    ...status,
                  },
                );
                return jsonResponse({
                  jsonrpc: "2.0",
                  result: { content: [{ type: "text", text: JSON.stringify(status, null, 2) }] },
                  id,
                });
              }
              if (toolName === "stackshield_apply_fix") {
                return await handleApplyFix(userId, args, id, {
                  traceId,
                  keyId: identity.keyId,
                  keyPrefix: identity.keyPrefix,
                });
              }
              return jsonResponse({
                jsonrpc: "2.0",
                error: { code: -32601, message: `Unknown tool: ${toolName}` },
                id,
              });
            }

            default:
              return jsonResponse({
                jsonrpc: "2.0",
                error: { code: -32601, message: `Method not found: ${method}` },
                id,
              });
          }
        } catch (e: any) {
          logWarn({ event: "mcp.error", userId, method }, e);
          return jsonResponse({
            jsonrpc: "2.0",
            error: { code: -32603, message: e?.message ?? "Internal error" },
            id,
          });
        }
      },
    },
  },
});

async function handleScan(userId: string, args: any, id: number) {
  const { project_ref, provider } = args;
  if (!project_ref || !provider) {
    return jsonResponse({
      jsonrpc: "2.0",
      error: { code: -32602, message: "Missing required parameters: project_ref, provider" },
      id,
    });
  }
  if (!["supabase", "github", "vercel"].includes(provider)) {
    return jsonResponse({
      jsonrpc: "2.0",
      error: { code: -32602, message: `provider must be one of supabase, github, vercel` },
      id,
    });
  }

  // Run a real scan with the user's stored OAuth token, then save with drift marking.
  const { runScanForProvider, severitySummary, detectDrift, getPreviousFindings, markNewFindings } =
    await import("@/lib/scan-runner");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

  const findings = await runScanForProvider(userId, provider, project_ref);

  let previousFindings: any[] = [];
  try {
    previousFindings = await getPreviousFindings(supabaseAdmin, userId, provider, project_ref);
  } catch {
    previousFindings = [];
  }
  const newFindings = detectDrift(findings, previousFindings);
  const markedFindings = markNewFindings(findings, newFindings);
  const summary = severitySummary(findings);

  // Persisting the history row is best-effort: the caller already has the
  // findings, so a transient write failure must not turn a successful scan
  // into an "Internal error" response.
  try {
    const { error: persistError } = await (supabaseAdmin as any).from("scan_results").insert({
      user_id: userId,
      provider,
      project_ref,
      findings: markedFindings,
      severity_summary: summary,
    });
    if (persistError) throw new Error(persistError.message);
  } catch (persistErr) {
    logWarn(
      { event: "mcp.scan.persist_failed", userId, provider, project_ref },
      { error: (persistErr as Error).message },
    );
  }

  logInfo(
    { event: "mcp.scan", userId, provider, project_ref },
    { findingsCount: findings.length, newFindingsCount: newFindings.length },
  );

  return jsonResponse({
    jsonrpc: "2.0",
    result: {
      content: [
        {
          type: "text",
          text: JSON.stringify(
            {
              project_ref,
              provider,
              findings_count: findings.length,
              severity_summary: summary,
              findings: findings.map((f: any) => ({
                id: f.id,
                severity: f.severity,
                message: f.message,
                path: f.path ?? f.file ?? f.table ?? f.envKey,
                line: f.line,
                fix_options: f.fixOptions?.map((o: any) => ({ id: o.id, label: o.label })) ?? [],
              })),
            },
            null,
            2,
          ),
        },
      ],
    },
    id,
  });
}

async function handleGetFindings(userId: string, args: any, id: number) {
  const { project_ref, provider } = args;
  if (!project_ref || !provider) {
    return jsonResponse({
      jsonrpc: "2.0",
      error: { code: -32602, message: "Missing required parameters: project_ref, provider" },
      id,
    });
  }

  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await (supabaseAdmin as any)
    .from("scan_results")
    .select("findings, severity_summary, scanned_at")
    .eq("user_id", userId)
    .eq("provider", provider)
    .eq("project_ref", project_ref)
    .order("scanned_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!data) {
    return jsonResponse({
      jsonrpc: "2.0",
      result: {
        content: [
          {
            type: "text",
            text: "No scan results found for this project. Run stackshield_scan first.",
          },
        ],
      },
      id,
    });
  }

  return jsonResponse({
    jsonrpc: "2.0",
    result: {
      content: [
        {
          type: "text",
          text: JSON.stringify(
            {
              project_ref,
              provider,
              scanned_at: (data as any).scanned_at,
              severity_summary: (data as any).severity_summary,
              findings: ((data as any).findings ?? []).map((f: any) => ({
                id: f.id,
                severity: f.severity,
                message: f.message,
                path: f.path ?? f.file ?? f.table ?? f.envKey,
                line: f.line,
              })),
            },
            null,
            2,
          ),
        },
      ],
    },
    id,
  });
}

async function handleApplyFix(
  userId: string,
  args: any,
  id: number,
  mcp: { traceId: string; keyId: string; keyPrefix: string },
) {
  const { project_ref, provider, finding_id, fix_option_id, confirm } = args;
  if (!project_ref || !provider || !finding_id || !fix_option_id || confirm !== true) {
    return jsonResponse({
      jsonrpc: "2.0",
      error: {
        code: -32602,
        message: "Requires project_ref, provider, finding_id, fix_option_id, and confirm: true",
      },
      id,
    });
  }
  if (!["supabase", "github", "vercel"].includes(provider)) {
    return jsonResponse({
      jsonrpc: "2.0",
      error: { code: -32602, message: "provider must be one of supabase, github, vercel" },
      id,
    });
  }

  const { reserveMcpFixSlot } = await import("@/lib/mcp-fix");
  const preflight = await reserveMcpFixSlot(userId, mcp.traceId);
  if (!preflight.ok) {
    return jsonResponse({
      jsonrpc: "2.0",
      result: {
        content: [{ type: "text", text: JSON.stringify(preflight.result, null, 2) }],
        isError: true,
      },
      id,
    });
  }

  // Re-scan immediately before applying so an old MCP response cannot apply
  // an action to a finding or file that has changed since it was reported.
  let githubToken: string | undefined;
  if (provider === "github") {
    const { getValidAccessToken } = await import("@/lib/provider-oauth.server");
    try {
      githubToken = (await getValidAccessToken(userId, "github")) ?? undefined;
    } catch (error) {
      const { refundAiFix } = await import("@/lib/ai-fix-quota.functions");
      await refundAiFix(userId);
      const message = error instanceof Error ? error.message : String(error);
      const result = {
        ok: false,
        code: "GITHUB_AUTH_MISSING",
        error: message,
        trace_id: mcp.traceId,
      };
      return jsonResponse({
        jsonrpc: "2.0",
        result: {
          content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
          isError: true,
        },
        id,
      });
    }
    if (!githubToken) {
      const { refundAiFix } = await import("@/lib/ai-fix-quota.functions");
      await refundAiFix(userId);
      const result = {
        ok: false,
        code: "GITHUB_AUTH_MISSING",
        error: "No GitHub connection found. Connect GitHub with secure sign-in.",
        trace_id: mcp.traceId,
      };
      return jsonResponse({
        jsonrpc: "2.0",
        result: {
          content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
          isError: true,
        },
        id,
      });
    }
  }

  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { runScanForProvider } = await import("@/lib/scan-runner");
  let findings: any[];
  try {
    // A full GitHub rescan can exceed Cloudflare's per-invocation subrequest
    // limit before the fix operation starts. The preceding MCP scan is saved
    // for this user/project, and applyGithubFix independently re-reads the
    // current repository file and SHA before writing the PR.
    if (provider === "github") {
      const { data: saved } = await supabaseAdmin
        .from("scan_results")
        .select("findings")
        .eq("user_id", userId)
        .eq("provider", provider)
        .eq("project_ref", project_ref)
        .order("scanned_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      const cachedFinding = ((saved?.findings as any[]) ?? []).find(
        (item: any) => item.id === finding_id,
      );
      findings = cachedFinding
        ? [cachedFinding]
        : await runScanForProvider(userId, provider, project_ref, { githubToken });
    } else {
      findings = await runScanForProvider(userId, provider, project_ref, { githubToken });
    }
  } catch (error) {
    const { refundAiFix } = await import("@/lib/ai-fix-quota.functions");
    await refundAiFix(userId);
    const message = error instanceof Error ? error.message : String(error);
    const code =
      provider === "github"
        ? /No GitHub token|No GitHub connection/i.test(message)
          ? "GITHUB_AUTH_MISSING"
          : "GITHUB_UPSTREAM_FAILED"
        : "INTERNAL_ERROR";
    const result = {
      ok: false,
      code,
      error: message,
      trace_id: mcp.traceId,
      deployment_commit: undefined,
    };
    return jsonResponse({
      jsonrpc: "2.0",
      result: { content: [{ type: "text", text: JSON.stringify(result, null, 2) }], isError: true },
      id,
    });
  }
  const finding = findings.find((item: any) => item.id === finding_id);
  if (!finding) {
    const { refundAiFix } = await import("@/lib/ai-fix-quota.functions");
    await refundAiFix(userId);
    return jsonResponse({
      jsonrpc: "2.0",
      error: {
        code: -32002,
        message: "Finding not found in a fresh scan. Run stackshield_scan again.",
      },
      id,
    });
  }
  const option = finding.fixOptions?.find((item: any) => item.id === fix_option_id);
  if (!option) {
    const { refundAiFix } = await import("@/lib/ai-fix-quota.functions");
    await refundAiFix(userId);
    return jsonResponse({
      jsonrpc: "2.0",
      error: { code: -32002, message: "Fix option is no longer available for this finding." },
      id,
    });
  }

  const { applyMcpFix } = await import("@/lib/mcp-fix");
  const result = await applyMcpFix(
    {
      supabase: supabaseAdmin,
      userId,
      claims: null,
      mcp: { ...mcp, preflight: preflight.preflight, providerToken: githubToken },
    } as any,
    provider,
    project_ref,
    finding,
    fix_option_id,
  );

  // Return application failures as tool content so MCP clients display the
  // actual plan/quota/provider reason instead of collapsing everything into a
  // generic transport error.
  return jsonResponse({
    jsonrpc: "2.0",
    result: {
      content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
      isError: !result.ok,
    },
    id,
  });
}

async function handleListProjects(userId: string, id: number) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await (supabaseAdmin as any)
    .from("provider_oauth_connections")
    .select("provider, project_ref, scan_schedule, created_at")
    .eq("user_id", userId)
    .not("project_ref", "is", null);

  return jsonResponse({
    jsonrpc: "2.0",
    result: {
      content: [
        {
          type: "text",
          text: JSON.stringify(
            (data ?? []).map((r: any) => ({
              provider: r.provider,
              project_ref: r.project_ref,
              scan_schedule: r.scan_schedule,
              connected_at: r.created_at,
            })),
            null,
            2,
          ),
        },
      ],
    },
    id,
  });
}

function jsonResponse(body: any): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

function unauthorizedResponse(message: string): Response {
  return new Response(
    JSON.stringify({
      jsonrpc: "2.0",
      error: { code: -32001, message },
      id: null,
    }),
    {
      status: 401,
      headers: {
        "Content-Type": "application/json",
        "WWW-Authenticate": 'Bearer realm="StackShield MCP"',
      },
    },
  );
}
