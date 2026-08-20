import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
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
    const { data } = await supabaseAdmin
      .from("provider_oauth_connections")
      .select("provider,scope,account_label,expires_at,created_at")
      .eq("user_id", context.userId);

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
        expiresAt: row?.expires_at ?? null,
        connectedAt: row?.created_at ?? null,
      };
    });
  });

/** Starts the provider consent flow and returns the URL to send the user to. */
export const startProviderOAuth = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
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

/** Revokes the grant with the provider, then removes our stored tokens. */
export const disconnectProvider = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => ProviderInput.parse(input))
  .handler(async ({ data, context }) => {
    const { revokeAndDelete } = await import("./provider-oauth.server");
    try {
      await revokeAndDelete(context.userId, data.provider);
      return { ok: true as const };
    } catch (e: any) {
      return { ok: false as const, error: e?.message ?? "Could not disconnect." };
    }
  });
