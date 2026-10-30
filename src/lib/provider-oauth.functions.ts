import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  createIpRateLimitMiddleware,
  IP_API_LIMIT,
  IP_API_WINDOW_SECONDS,
} from "./rate-limit.server";
import { logInfo } from "./observability";
import { z } from "zod";

/**
 * Client-facing surface for scoped provider sign-in (OAuth) connections.
 * All secret handling lives in provider-oauth.server.ts, loaded inside handlers
 * so it never enters a client bundle.
 */

const ProviderInput = z.object({ provider: z.enum(["supabase", "github", "vercel"]) });

function requestOrigin(): string {
  const req = getRequest();
  const proto = req.headers.get("x-forwarded-proto") ?? "https";
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? "localhost:8080";
  return `${proto}://${host}`;
}

/** Which providers support secure sign-in right now, and what the user has connected. */
export const getProviderConnections = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { OAUTH_PROVIDERS, providerConfig } = await import("./provider-oauth.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { logInfo, logWarn, logError } = await import("@/lib/observability");

    // Newer columns (scan_schedule, auto_merge_low_risk) may not exist yet if
    // the migration hasn't run on the connected database. A failed SELECT would
    // make every card look disconnected, so degrade gracefully: retry with just
    // the base columns and treat the newer settings as unset.
    const BASE_COLUMNS =
      "provider,scope,account_label,expires_at,created_at,project_ref";
    const FULL_COLUMNS = `${BASE_COLUMNS},scan_schedule,scan_schedule_time,auto_merge_low_risk`;

    let data: any[] | null = null;
    let selErr: { message: string } | null = null;
    let degraded = false;

    const runSelect = async (columns: string) =>
      (supabaseAdmin as any)
        .from("provider_oauth_connections")
        .select(columns)
        .eq("user_id", context.userId);

    let full;
    try {
      full = await runSelect(FULL_COLUMNS);
    } catch (error) {
      logError(
        { event: "provider.connections.query_failed", endpoint: "getProviderConnections", userId: context.userId },
        error,
      );
      throw error;
    }
    if (full.error) {
      const base = await runSelect(BASE_COLUMNS);
      data = base.data;
      selErr = base.error;
      degraded = true;
      logWarn(
        { event: "provider.connections.degraded", endpoint: "getProviderConnections", userId: context.userId },
        { fullError: full.error.message, fallbackError: base.error?.message ?? null },
      );
    } else {
      data = full.data;
    }

    logInfo(
      {
        event: "provider.connections.query",
        endpoint: "getProviderConnections",
        userId: context.userId,
      },
      {
        rowCount: (data ?? []).length,
        providers: (data ?? []).map((r: any) => r.provider),
        error: selErr?.message ?? null,
        degraded,
      },
    );

    return OAUTH_PROVIDERS.map((p) => {
      const cfg = providerConfig(p);
      const row = (data ?? []).find((r: any) => r.provider === p);
      return {
        provider: p,
        label: cfg.label,
        available: cfg.configured && cfg.implemented,
        connected: !!row,
        scope: row?.scope ?? null,
        accountLabel: row?.account_label ?? null,
        projectRef: row?.project_ref ?? null,
        expiresAt: row?.expires_at ?? null,
        connectedAt: row?.created_at ?? null,
        scanSchedule: row?.scan_schedule ?? null,
        scanScheduleTime: row?.scan_schedule_time ?? null,
        autoMergeLowRisk: row?.auto_merge_low_risk ?? false,
      };
    });
  });

/** Starts the provider consent flow and returns the URL to send the user to. */
export const startProviderOAuth = createServerFn({ method: "POST" })
  .middleware([
    requireSupabaseAuth,
    createIpRateLimitMiddleware("ip:oauth", 10, 60), // 10 OAuth initiations per minute per IP
  ])
  .inputValidator((input) =>
    ProviderInput.extend({ redirectPath: z.string().max(200).optional() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { createAuthorizeUrl } = await import("./provider-oauth.server");
    // Only same-origin relative paths may be used as the post-consent target.
    const redirectPath =
      data.redirectPath && /^\/[A-Za-z0-9/_\-?=&.]*$/.test(data.redirectPath)
        ? data.redirectPath
        : "/scan";
    try {
      const url = await createAuthorizeUrl({
        provider: data.provider,
        userId: context.userId,
        origin: requestOrigin(),
        redirectPath,
      });
      return { ok: true as const, url };
    } catch (e: any) {
      return { ok: false as const, error: e?.message ?? "Could not start secure sign-in." };
    }
  });

/**
 * Fetches the user's GitHub repositories using their OAuth token.
 * Returns a list of { full_name, name, private } for the repo picker.
 */
export const listGithubRepos = createServerFn({ method: "GET" })
  .middleware([
    requireSupabaseAuth,
    createIpRateLimitMiddleware("ip:api", IP_API_LIMIT, IP_API_WINDOW_SECONDS),
  ])
  .handler(async ({ context }) => {
    const { getValidAccessToken } = await import("./provider-oauth.server");
    const { fetchWithTimeout, TIMEOUT_MS } = await import("./fetch-timeout");
    const token = await getValidAccessToken(context.userId, "github");
    if (!token) return { repos: [] as { full_name: string; name: string; private: boolean }[] };

    const repos: { full_name: string; name: string; private: boolean }[] = [];
    let page = 1;
    // Fetch up to 100 repos (10 pages × 10 per page) — enough for most users.
    for (let i = 0; i < 10; i++) {
      const r = await fetchWithTimeout(
        `https://api.github.com/user/repos?per_page=100&page=${page}&sort=updated&direction=desc&visibility=all`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: "application/vnd.github+json",
            "User-Agent": "stackshield-scanner",
          },
        },
        TIMEOUT_MS.github,
        "GitHub",
      );
      if (!r.ok) break;
      const data: any[] = await r.json();
      if (data.length === 0) break;
      for (const repo of data) {
        repos.push({
          full_name: repo.full_name,
          name: repo.name,
          private: repo.private,
        });
      }
      if (data.length < 10) break;
      page++;
    }
    return { repos };
  });

/**
 * Fetches the user's Supabase projects using their OAuth token.
 * Returns a list of { id, name } for the project picker.
 */
export const listSupabaseProjects = createServerFn({ method: "GET" })
  .middleware([
    requireSupabaseAuth,
    createIpRateLimitMiddleware("ip:api", IP_API_LIMIT, IP_API_WINDOW_SECONDS),
  ])
  .handler(async ({ context }) => {
    const { getValidAccessToken } = await import("./provider-oauth.server");
    const { fetchWithTimeout, TIMEOUT_MS } = await import("./fetch-timeout");
    const token = await getValidAccessToken(context.userId, "supabase");
    if (!token) return { projects: [] as { id: string; name: string }[] };

    const r = await fetchWithTimeout(
      "https://api.supabase.com/v1/projects",
      {
        headers: { Authorization: `Bearer ${token}` },
      },
      TIMEOUT_MS.supabaseManagement,
      "Supabase Management API",
    );
    if (!r.ok) return { projects: [] as { id: string; name: string }[] };
    const data: any[] = await r.json();
    return {
      projects: data.map((p: any) => ({ id: p.id, name: p.name })),
    };
  });

/**
 * Fetches the user's Vercel projects using their OAuth token.
 * Returns a list of { id, name } for the project picker.
 */
export const listVercelProjects = createServerFn({ method: "GET" })
  .middleware([
    requireSupabaseAuth,
    createIpRateLimitMiddleware("ip:api", IP_API_LIMIT, IP_API_WINDOW_SECONDS),
  ])
  .handler(async ({ context }) => {
    const { getVercelContext } = await import("./provider-oauth.server");
    const { fetchWithTimeout, TIMEOUT_MS } = await import("./fetch-timeout");
    const ctx = await getVercelContext(context.userId);
    if (!ctx) return { projects: [] as { id: string; name: string }[] };

    const headers = { Authorization: `Bearer ${ctx.token}` };
    const teamQs = ctx.teamId ? `?teamId=${encodeURIComponent(ctx.teamId)}` : "";
    const r = await fetchWithTimeout(
      `https://api.vercel.com/v9/projects${teamQs}`,
      { headers },
      TIMEOUT_MS.vercel,
      "Vercel API",
    );
    if (!r.ok) {
      const body = await r.text();
      logInfo({ event: "list.vercel.error" }, { status: r.status, body, teamId: ctx.teamId });
      return { projects: [] as { id: string; name: string }[] };
    }
    const j: any = await r.json();
    const projects: { id: string; name: string }[] = (j.projects ?? []).map((p: any) => ({
      id: p.id ?? p.name,
      name: p.name,
    }));
    logInfo(
      { event: "list.vercel.ok" },
      { count: projects.length, teamId: ctx.teamId, ids: projects.map((p) => p.id) },
    );
    return { projects };
  });

/** Persists the project/repo the user picked for a connected provider. */
export const saveConnectionProjectRef = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    ProviderInput.extend({ projectRef: z.string().min(1).max(200) }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { saveConnectionProjectRef: save } = await import("./provider-oauth.server");
    try {
      await save(context.userId, data.provider, data.projectRef);
      return { ok: true as const };
    } catch (e: any) {
      return { ok: false as const, error: e?.message ?? "Could not save selection." };
    }
  });

/** Loads the saved project/repo for a connected provider, or null. */
export const loadConnectionProjectRef = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => ProviderInput.parse(input))
  .handler(async ({ data, context }) => {
    const { getConnectionProjectRef } = await import("./provider-oauth.server");
    try {
      const projectRef = await getConnectionProjectRef(context.userId, data.provider);
      return { ok: true as const, projectRef };
    } catch {
      return { ok: false as const, projectRef: null as string | null };
    }
  });

/** Revokes the grant with the provider, then removes our stored tokens. */
export const disconnectProvider = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => ProviderInput.parse(input))
  .handler(async ({ data, context }) => {
    const { revokeAndDelete, providerConfig } = await import("./provider-oauth.server");
    try {
      await revokeAndDelete(context.userId, data.provider);
      // After disconnecting, the user may need to revoke the app on the provider
      // side too (especially if they authorized the wrong account).
      let revokeUrl: string | null = null;
      if (data.provider === "github") {
        revokeUrl = "https://github.com/settings/apps";
      } else if (data.provider === "supabase") {
        revokeUrl = "https://supabase.com/dashboard/account/tokens";
      } else if (data.provider === "vercel") {
        revokeUrl = "https://vercel.com/account/tokens";
      }
      return { ok: true as const, revokeUrl };
    } catch (e: any) {
      return { ok: false as const, error: e?.message ?? "Could not disconnect." };
    }
  });

/** Save or clear the scan schedule for all of a user's connected providers. */
export const saveScanSchedule = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z.object({ schedule: z.string().nullable(), time: z.string().nullable().optional() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { logWarn } = await import("@/lib/observability");
    const schedule = data.schedule === "off" ? null : data.schedule;
    // Only meaningful for daily schedules; cleared when the schedule is off.
    const time = schedule === "daily" ? (data.time ?? null) : null;

    const { data: updated, error } = await (supabaseAdmin as any)
      .from("provider_oauth_connections")
      .update({ scan_schedule: schedule, scan_schedule_time: time })
      .eq("user_id", context.userId)
      .select("provider, scan_schedule, scan_schedule_time");

    if (error) {
      // scan_schedule_time may not exist yet if the migration hasn't run —
      // degrade to schedule-only rather than failing the save.
      if (/scan_schedule_time/.test(error.message)) {
        logWarn(
          { event: "schedule.save_degraded", endpoint: "saveScanSchedule", userId: context.userId },
          { error: error.message },
        );
        const { data: updatedBase, error: baseError } = await (supabaseAdmin as any)
          .from("provider_oauth_connections")
          .update({ scan_schedule: schedule })
          .eq("user_id", context.userId)
          .select("provider, scan_schedule");
        if (baseError) throw new Error(baseError.message);
        if (!updatedBase || updatedBase.length === 0) {
          throw new Error(
            "No connected projects found for this account. Connect a provider before scheduling scans.",
          );
        }
        return {
          ok: true as const,
          affectedRows: (updatedBase ?? []).length,
          schedule: schedule ?? "off",
          time: null,
        };
      }
      throw new Error(error.message);
    }

    if (!updated || updated.length === 0) {
      throw new Error("No connected projects found for this account. Connect a provider before scheduling scans.");
    }

    return {
      ok: true as const,
      affectedRows: (updated ?? []).length,
      schedule: schedule ?? "off",
      time,
    };
  });

/**
 * Toggle auto-merge of low-risk fixes for a provider connection.
 * 'needs-review' fixes always require a manual click regardless of this setting.
 */
export const setAutoMergeLowRisk = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => ProviderInput.extend({ enabled: z.boolean() }).parse(input))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: updated, error } = await (supabaseAdmin as any)
      .from("provider_oauth_connections")
      .update({ auto_merge_low_risk: data.enabled })
      .eq("user_id", context.userId)
      .eq("provider", data.provider)
      .select("provider, auto_merge_low_risk");

    if (error) {
      throw new Error(error.message);
    }

    return {
      ok: true as const,
      enabled: (updated?.[0] as any)?.auto_merge_low_risk ?? data.enabled,
    };
  });
