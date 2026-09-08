import { createFileRoute } from "@tanstack/react-router";
import { logInfo, logWarn } from "@/lib/observability";

/**
 * MCP (Model Context Protocol) server endpoint.
 *
 * Exposes tools for AI assistants (Claude Code, Cursor, etc.) to interact
 * with StackShield:
 *   - stackshield_scan(project_ref) — run a scan and return findings
 *   - stackshield_get_findings(project_ref) — get latest scan results
 *
 * Authenticated via a StackShield API key in either the Authorization header
 * or the documented `api_key` query parameter. Supporting both forms keeps
 * this endpoint compatible with MCP clients that do not forward custom
 * headers reliably.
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
        // Some MCP clients strip custom headers, so accept the documented
        // query form as a fallback. Never log the raw key.
        const url = new URL(request.url);
        const authHeader = request.headers.get("Authorization") ?? request.headers.get("authorization");
        const bearerKey = authHeader?.match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
        const queryKey = url.searchParams.get("api_key")?.trim();
        const rawKey = bearerKey || queryKey;
        const authSource = bearerKey ? "bearer" : queryKey ? "query" : "none";

        if (!rawKey) {
          logWarn({ event: "mcp.auth.failed", authSource, reason: "missing_api_key", keyLength: 0 });
          return unauthorizedResponse("Missing API key");
        }

        const { verifyApiKey } = await import("@/lib/mcp-api-key.functions");
        const userId = await verifyApiKey(rawKey);
        if (!userId) {
          logWarn({
            event: "mcp.auth.failed",
            authSource,
            reason: "key_not_found_or_expired",
            keyLength: rawKey.length,
            keyFormat: rawKey.startsWith("ss_") ? "stackshield" : "unknown",
          });
          return unauthorizedResponse("Invalid API key");
        }

        let body: any;
        try {
          body = await request.json();
        } catch {
          return jsonResponse({ jsonrpc: "2.0", error: { code: -32700, message: "Parse error" }, id: null });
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
                      description: "Run a security scan on a connected project. Returns findings with severity, file paths, and suggested fixes.",
                      inputSchema: {
                        type: "object",
                        properties: {
                          project_ref: {
                            type: "string",
                            description: "The project reference (Supabase project ID, GitHub owner/repo, or Vercel project ID)",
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
                      description: "Get the latest scan results for a project without running a new scan.",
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

  await (supabaseAdmin as any).from("scan_results").insert({
    user_id: userId,
    provider,
    project_ref,
    findings: markedFindings,
    severity_summary: summary,
  });

  logInfo({ event: "mcp.scan", userId, provider, project_ref }, { findingsCount: findings.length, newFindingsCount: newFindings.length });

  return jsonResponse({
    jsonrpc: "2.0",
    result: {
      content: [
        {
          type: "text",
          text: JSON.stringify({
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
          }, null, 2),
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
        content: [{ type: "text", text: "No scan results found for this project. Run stackshield_scan first." }],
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
          text: JSON.stringify({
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
          }, null, 2),
        },
      ],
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
