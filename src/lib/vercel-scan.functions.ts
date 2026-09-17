import { createServerFn } from "@tanstack/react-start";
import { withOpLog, logInfo } from "./observability";
import { fetchWithTimeout, TIMEOUT_MS } from "./fetch-timeout";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  createIpRateLimitMiddleware,
  createIpFixRateLimitMiddleware,
  IP_SCAN_LIMIT,
  IP_SCAN_WINDOW_SECONDS,
} from "./rate-limit.server";
import { z } from "zod";

export type VercelFixOption = {
  id: "delete_env" | "remove_preview_target" | "delete_preview_deployment" | "advisory";
  label: string;
  description: string;
};

export type VercelFinding = {
  id: string;
  severity: "critical" | "high" | "medium" | "low";
  envKey: string;
  envId: string;
  targets: string[];
  message: string;
  recommendation: string;
  fixOptions: VercelFixOption[];
  // Preview-deployment findings carry a deployment id/URL in envId/envKey slots
  // so the existing UI renders them without schema changes.
  deploymentId?: string;
};

// Token is OPTIONAL: when omitted, the scan uses the user's scoped
// Vercel OAuth connection (short-lived, auto-refreshed, revocable). Pasting a
// personal access token is the legacy path kept during migration.
const Input = z.object({
  projectId: z.string().min(1),
});

/**
 * Returns the Vercel access token + team context. Tokens are held
 * in memory for this invocation only and never persisted here.
 */
export async function resolveVercelContext(userId: string): Promise<{ token: string; teamId: string | null }> {
  const { getVercelContext } = await import("./provider-oauth.server");
  const ctx = await getVercelContext(userId);
  if (!ctx) {
    throw new Error(
      "No Vercel connection found. Connect Vercel with secure sign-in.",
    );
  }
  logInfo(
    { event: "audit.scan.credential", endpoint: "scanVercel", userId },
    { provider: "vercel", source: "oauth", at: new Date().toISOString() },
  );
  return ctx;
}

/** Builds a Vercel API URL with the teamId query param when under a team. */
export function vercelUrl(base: string, teamId: string | null): string {
  if (!teamId) return base;
  const sep = base.includes("?") ? "&" : "?";
  return `${base}${sep}teamId=${encodeURIComponent(teamId)}`;
}

// Names that look like secrets even if exposed as public
const SECRET_NAME = /(SECRET|TOKEN|PASSWORD|PRIVATE|API_KEY|SERVICE_ROLE)/i;
const PUBLIC_PREFIX = /^(NEXT_PUBLIC_|VITE_|PUBLIC_|REACT_APP_)/;

export const scanVercel = createServerFn({ method: "POST" })
  .middleware([
    requireSupabaseAuth,
    createIpRateLimitMiddleware("ip:scan", IP_SCAN_LIMIT, IP_SCAN_WINDOW_SECONDS),
  ])
  .inputValidator((input) => Input.parse(input))
  .handler(
    withOpLog("scan.vercel", async ({ data, context }) => {
      // Per-user rate limit: 20 scans/hour.
      const { checkRateLimit, SCAN_LIMIT, SCAN_WINDOW_SECONDS, scanLimitMessage } =
        await import("./rate-limit.server");
      const rl = await checkRateLimit(
        context.userId,
        "scan:vercel",
        SCAN_LIMIT,
        SCAN_WINDOW_SECONDS,
      );
      if (!rl.ok) throw new Error(rl.error ?? scanLimitMessage(rl.retryAfterSeconds));

      const { token, teamId } = await resolveVercelContext(context.userId);
      return await scanVercelProject(token, teamId, { projectId: data.projectId });
    }),
  );

/**
 * Shared Vercel project scan — the single source of truth for the dashboard
 * scanner AND the scheduled/MCP worker, so both surfaces report identical
 * findings.
 */
export async function scanVercelProject(
  token: string,
  teamId: string | null,
  data: { projectId: string },
) {
      const headers = { Authorization: `Bearer ${token}` };

      const url = vercelUrl(
        `https://api.vercel.com/v9/projects/${encodeURIComponent(data.projectId)}/env`,
        teamId,
      );
      logInfo(
        { event: "scan.vercel.debug", endpoint: "scanVercel" },
        { projectId: data.projectId, teamId, url },
      );
      const r = await fetchWithTimeout(
        url,
        { headers },
        TIMEOUT_MS.vercel,
        "The Vercel API",
      );
      if (!r.ok) {
        const body = await r.text();
        logInfo(
          { event: "scan.vercel.error", endpoint: "scanVercel" },
          { status: r.status, body, projectId: data.projectId, teamId },
        );
        throw new Error(`Vercel ${r.status}: ${body}`);
      }
      const body: any = await r.json();
      const envs: any[] = body.envs ?? body ?? [];

      const findings: VercelFinding[] = [];
      let idx = 0;
      for (const e of envs) {
        const key: string = e.key ?? "";
        const envId: string = e.id ?? "";
        const targets: string[] = e.target ?? [];
        if (PUBLIC_PREFIX.test(key) && SECRET_NAME.test(key)) {
          idx++;
          findings.push({
            id: `VRC-${String(idx).padStart(3, "0")}`,
            severity: "critical",
            envKey: key,
            envId,
            targets,
            message: `${key} is exposed to the browser bundle (public prefix) AND looks like a secret.`,
            recommendation: `Delete the variable and create a non-public one in a server-side context. Rotate the credential after.`,
            fixOptions: [
              {
                id: "delete_env",
                label: "Delete env var",
                description: `Remove ${key} from all targets. After this, rotate the credential at the provider and add a new server-only variable without the public prefix.`,
              },
            ],
          });
        } else if (
          SECRET_NAME.test(key) &&
          targets.includes("preview") &&
          targets.includes("production")
        ) {
          idx++;
          findings.push({
            id: `VRC-${String(idx).padStart(3, "0")}`,
            severity: "medium",
            envKey: key,
            envId,
            targets,
            message: `${key} shares the same value across preview and production environments.`,
            recommendation: `Remove the preview target so previews don't reuse production credentials, then set a separate lower-privilege value for preview.`,
            fixOptions: [
              {
                id: "remove_preview_target",
                label: "Remove preview target",
                description: `Keep production/development values intact but stop sharing this credential with preview deployments. Add a separate preview value afterwards.`,
              },
              {
                id: "delete_env",
                label: "Delete env var entirely",
                description: `Remove ${key} from all targets.`,
              },
            ],
          });
        }
      }

      // Stale, publicly-reachable preview deployments.
      // Vercel Deployments API: state=READY & target=preview, sorted newest-first.
      const STALE_DAYS = 14;
      const cutoff = Date.now() - STALE_DAYS * 24 * 60 * 60 * 1000;
      let scannedPreviews = 0;
      try {
        const depUrl = vercelUrl(
          `https://api.vercel.com/v6/deployments?limit=100&state=READY&target=preview` +
          `&projectId=${encodeURIComponent(data.projectId)}`,
          teamId,
        );
        const dr = await fetchWithTimeout(
          depUrl,
          { headers },
          TIMEOUT_MS.vercel,
          "The Vercel API",
        );
        if (dr.ok) {
          const body: any = await dr.json();
          const deps: any[] = body.deployments ?? [];
          scannedPreviews = deps.length;
          for (const d of deps) {
            const createdAt: number = d.created ?? d.createdAt ?? 0;
            if (!createdAt || createdAt > cutoff) continue;
            // Deployments without publicSource / with password aren't world-open.
            if (d.public === false) continue;
            idx++;
            const ageDays = Math.floor((Date.now() - createdAt) / (24 * 60 * 60 * 1000));
            findings.push({
              id: `VRC-${String(idx).padStart(3, "0")}`,
              severity: "medium",
              envKey: d.url ?? d.name ?? d.uid,
              envId: d.uid,
              targets: ["preview"],
              deploymentId: d.uid,
              message: `Preview deployment ${d.url ?? d.uid} is ${ageDays} days old and still publicly reachable.`,
              recommendation: `Delete stale previews or protect the project with Vercel deployment protection. Old previews can leak features/data and index in search engines.`,
              fixOptions: [
                {
                  id: "delete_preview_deployment",
                  label: "Delete deployment",
                  description: `Permanently removes preview ${d.url ?? d.uid}. Production is unaffected.`,
                },
              ],
            });
          }
        }
      } catch {
        // If deployments endpoint fails (token scope, team), skip silently.
      }

      // -------- Response-header audit on production URL --------
      // Fetches the production alias and inspects response headers for
      // wildcard CORS and missing hardening headers. This is real, live
      // inspection — no vercel.json parsing required.
      let headerAuditUrl: string | null = null;
      try {
        const projUrl = vercelUrl(
          `https://api.vercel.com/v9/projects/${encodeURIComponent(data.projectId)}`,
          teamId,
        );
        const pr = await fetchWithTimeout(
          projUrl,
          { headers },
          TIMEOUT_MS.vercel,
          "The Vercel API",
        );
        if (pr.ok) {
          const proj: any = await pr.json();
          const alias: string | undefined =
            proj?.alias?.find?.((a: any) => a?.domain)?.domain ??
            proj?.targets?.production?.alias?.[0] ??
            proj?.targets?.production?.url;
          if (alias) headerAuditUrl = `https://${alias.replace(/^https?:\/\//, "")}`;
        }
      } catch {
        // ignore — project lookup optional
      }

      if (headerAuditUrl) {
        try {
          const hr = await fetchWithTimeout(
            headerAuditUrl,
            {
              method: "GET",
              headers: { "User-Agent": "stackshield-scanner", Accept: "*/*" },
              redirect: "follow",
            },
            TIMEOUT_MS.headerAudit,
            "Your production URL",
          );
          const h = hr.headers;
          const cors = h.get("access-control-allow-origin");
          const csp = h.get("content-security-policy");
          const rp = h.get("referrer-policy");
          const sts = h.get("strict-transport-security");
          const xfo = h.get("x-frame-options");
          const xcto = h.get("x-content-type-options");

          if (cors === "*") {
            idx++;
            findings.push({
              id: `VRC-${String(idx).padStart(3, "0")}`,
              severity: "high",
              envKey: "Access-Control-Allow-Origin",
              envId: `headers:${headerAuditUrl}`,
              targets: ["production"],
              message: `Production response returns Access-Control-Allow-Origin: * — any origin can read authenticated responses in the browser.`,
              recommendation: `Set a specific allowed origin (or list) in vercel.json headers or your framework's CORS config, then redeploy.`,
              fixOptions: [
                {
                  id: "advisory",
                  label: "Manual fix (vercel.json)",
                  description: `Edit vercel.json:\n{\n  "headers": [{\n    "source": "/(.*)",\n    "headers": [{ "key": "Access-Control-Allow-Origin", "value": "https://your-domain.com" }]\n  }]\n}\nThen redeploy.`,
                },
              ],
            });
          }

          const missing: string[] = [];
          if (!csp) missing.push("Content-Security-Policy");
          if (!sts) missing.push("Strict-Transport-Security");
          if (!rp) missing.push("Referrer-Policy");
          if (!xfo) missing.push("X-Frame-Options");
          if (!xcto) missing.push("X-Content-Type-Options");
          if (missing.length > 0) {
            idx++;
            findings.push({
              id: `VRC-${String(idx).padStart(3, "0")}`,
              severity: missing.includes("Content-Security-Policy") ? "high" : "medium",
              envKey: "Security headers",
              envId: `headers:${headerAuditUrl}`,
              targets: ["production"],
              message: `Production is missing hardening header${missing.length > 1 ? "s" : ""}: ${missing.join(", ")}.`,
              recommendation: `Add these headers via vercel.json or your framework config. CSP is the highest impact — a strict policy blocks most XSS.`,
              fixOptions: [
                {
                  id: "advisory",
                  label: "Manual fix (vercel.json)",
                  description: `Add a headers block in vercel.json for /(.*) that sets: ${missing.join(", ")}. Start with a report-only CSP if you're unsure, then tighten.`,
                },
              ],
            });
          }
        } catch {
          // network / DNS — skip
        }
      }

      return {
        findings: findings.map((f) => ({
          ...f,
          rule: f.deploymentId
            ? "stale_preview_deployment"
            : f.envKey === "Access-Control-Allow-Origin"
              ? "open_cors"
              : f.envKey === "Security headers"
                ? "missing_security_headers"
                : f.message.includes("public prefix")
                  ? "public_secret_env"
                  : "shared_env_across_targets",
        })),
        scannedEnvs: envs.length,
        scannedPreviews,
        projectId: data.projectId,
      };
}

/* ------------------------------------------------------------------ */
/*  Auto-fix                                                           */
/* ------------------------------------------------------------------ */

const ApplyInput = z.object({
  projectId: z.string().min(1),
  envId: z.string().min(1),
  currentTargets: z.array(z.string()),
  action: z.enum(["delete_env", "remove_preview_target", "delete_preview_deployment", "advisory"]),
});

export const applyVercelFix = createServerFn({ method: "POST" })
  .middleware([
    requireSupabaseAuth,
    createIpFixRateLimitMiddleware(), // separate bucket: fixes must not drain scan slots
  ])
  .inputValidator((input) => ApplyInput.parse(input))
  .handler(async ({ data, context }) => {
    const { runWithAiFix, aiFixDeniedMessage } = await import("./ai-fix-quota.functions");
    const run = async (): Promise<{ ok: true } | { ok: false; error: string }> => {
      const { token, teamId } = await resolveVercelContext(context.userId);
      const hdrs = { Authorization: `Bearer ${token}` };
      if (data.action === "advisory") {
        return { ok: true };
      }
      if (data.action === "delete_preview_deployment") {
        const url = vercelUrl(
          `https://api.vercel.com/v13/deployments/${encodeURIComponent(data.envId)}`,
          teamId,
        );
        const r = await fetchWithTimeout(
          url,
          { method: "DELETE", headers: hdrs },
          TIMEOUT_MS.vercelWrite,
          "The Vercel API",
        );
        if (!r.ok) return { ok: false, error: `Vercel ${r.status}: ${await r.text()}` };
        return { ok: true };
      }
      const base = vercelUrl(
        `https://api.vercel.com/v9/projects/${encodeURIComponent(data.projectId)}/env/${encodeURIComponent(data.envId)}`,
        teamId,
      );
      if (data.action === "delete_env") {
        const r = await fetchWithTimeout(
          base,
          { method: "DELETE", headers: hdrs },
          TIMEOUT_MS.vercelWrite,
          "The Vercel API",
        );
        if (!r.ok) return { ok: false, error: `Vercel ${r.status}: ${await r.text()}` };
        return { ok: true };
      }
      const newTargets = data.currentTargets.filter((t: string) => t !== "preview");
      if (newTargets.length === 0) {
        const r = await fetchWithTimeout(
          base,
          { method: "DELETE", headers: hdrs },
          TIMEOUT_MS.vercelWrite,
          "The Vercel API",
        );
        if (!r.ok) return { ok: false, error: `Vercel ${r.status}: ${await r.text()}` };
        return { ok: true };
      }
      const r = await fetchWithTimeout(
        base,
        {
          method: "PATCH",
          headers: { ...hdrs, "Content-Type": "application/json" },
          body: JSON.stringify({ target: newTargets }),
        },
        TIMEOUT_MS.vercelWrite,
        "The Vercel API",
      );
      if (!r.ok) return { ok: false, error: `Vercel ${r.status}: ${await r.text()}` };
      return { ok: true };
    };
    // The reservation is refunded automatically on throw, timeout, or !ok.
    return runWithAiFix<{ ok: true } | { ok: false; error: string; reason?: string }>(
      context,
      "fix.vercel",
      {
        onDenied: (d) => ({ ok: false as const, error: aiFixDeniedMessage(d), reason: d.reason }),
        onError: (e: any) => ({ ok: false as const, error: String(e?.message ?? e) }),
        isFailure: (r) => !r.ok,
        run: () => run(),
      },
    );
  });
