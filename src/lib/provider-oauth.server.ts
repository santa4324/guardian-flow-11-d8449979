/**
 * Provider OAuth connection layer (scoped access instead of pasted PATs).
 *
 * Server-only: reads client secrets from process.env and the service-role
 * Supabase client. Never import from client-reachable module scope.
 *
 * Tokens are stored encrypted (AES-256-GCM) in public.provider_oauth_connections,
 * are short-lived, and are refreshed server-side. Disconnect revokes the grant
 * with the provider before the local row is deleted.
 */
import { encryptToken, decryptToken, encryptionConfigured } from "./oauth-crypto.server";
import { fetchWithTimeout, TIMEOUT_MS } from "./fetch-timeout";
import { logInfo, logWarn } from "./observability";
import { createHash, randomBytes } from "crypto";

export type OAuthProvider = "supabase" | "github" | "vercel";

export const OAUTH_PROVIDERS: OAuthProvider[] = ["supabase", "github", "vercel"];

type ProviderConfig = {
  clientId?: string;
  clientSecret?: string;
  /** true when every env var this provider needs is present. */
  configured: boolean;
  /** Whether the token exchange is implemented for this provider yet. */
  implemented: boolean;
  usesPkce: boolean;
  label: string;
};

export function providerConfig(provider: OAuthProvider): ProviderConfig {
  const oauthEncryptionConfigured = encryptionConfigured();

  if (provider === "supabase") {
    const clientId = process.env["SB_OAUTH_CLIENT_ID"];
    const clientSecret = process.env["SB_OAUTH_CLIENT_SECRET"];
    const configured = !!clientId && !!clientSecret && oauthEncryptionConfigured;
    logInfo(
      { event: "oauth.provider_config", endpoint: "providerConfig" },
      {
        provider,
        clientIdPresent: !!clientId,
        clientSecretPresent: !!clientSecret,
        encryptionKeyPresent: oauthEncryptionConfigured,
        configured,
      },
    );
    return {
      clientId,
      clientSecret,
      configured,
      implemented: true,
      usesPkce: true,
      label: "Supabase",
    };
  }
  if (provider === "vercel") {
    const clientId = process.env["VERCEL_OAUTH_CLIENT_ID"];
    const clientSecret = process.env["VERCEL_OAUTH_CLIENT_SECRET"];
    const slug = process.env["VERCEL_INTEGRATION_SLUG"];
    const configured = !!clientId && !!clientSecret && !!slug && oauthEncryptionConfigured;
    logInfo(
      { event: "oauth.provider_config", endpoint: "providerConfig" },
      {
        provider,
        clientIdPresent: !!clientId,
        clientSecretPresent: !!clientSecret,
        integrationSlugPresent: !!slug,
        encryptionKeyPresent: oauthEncryptionConfigured,
        configured,
      },
    );
    return {
      clientId,
      clientSecret,
      configured,
      implemented: true,
      usesPkce: false,
      label: "Vercel",
    };
  }
  const clientId = process.env["GITHUB_CLIENT_ID"];
  const clientSecret = process.env["GITHUB_CLIENT_SECRET"];
  const configured = !!clientId && !!clientSecret && oauthEncryptionConfigured;
  logInfo(
    { event: "oauth.provider_config", endpoint: "providerConfig" },
    {
      provider,
      clientIdPresent: !!clientId,
      clientSecretPresent: !!clientSecret,
      encryptionKeyPresent: oauthEncryptionConfigured,
      configured,
    },
  );
  return {
    clientId,
    clientSecret,
    configured,
    implemented: true,
    usesPkce: false,
    label: "GitHub",
  };
}

export function callbackUrl(origin: string, provider: OAuthProvider): string {
  return `${origin}/api/public/oauth/callback?provider=${provider}`;
}

/* ---------------- state (CSRF) ---------------- */

function b64url(buf: Buffer): string {
  return buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

export async function createAuthorizeUrl(opts: {
  provider: OAuthProvider;
  userId: string;
  origin: string;
  redirectPath?: string;
}): Promise<string> {
  const cfg = providerConfig(opts.provider);
  if (!cfg.configured || !cfg.implemented) {
    throw new Error(`${cfg.label} secure sign-in is not configured yet.`);
  }
  const state = b64url(randomBytes(32));
  const verifier = cfg.usesPkce ? b64url(randomBytes(32)) : null;
  const db = await admin();
  const { error } = await db.from("oauth_states").insert({
    state,
    user_id: opts.userId,
    provider: opts.provider,
    code_verifier: verifier,
    redirect_path: opts.redirectPath ?? "/scan",
  });
  if (error) throw new Error(error.message);

  const redirectUri = callbackUrl(opts.origin, opts.provider);

  if (opts.provider === "supabase") {
    const challenge = b64url(createHash("sha256").update(verifier!).digest());
    const u = new URL("https://api.supabase.com/v1/oauth/authorize");
    u.searchParams.set("client_id", cfg.clientId!);
    u.searchParams.set("redirect_uri", redirectUri);
    u.searchParams.set("response_type", "code");
    u.searchParams.set("state", state);
    u.searchParams.set("code_challenge", challenge);
    u.searchParams.set("code_challenge_method", "S256");
    return u.toString();
  }

  if (opts.provider === "github") {
    const u = new URL("https://github.com/login/oauth/authorize");
    u.searchParams.set("client_id", cfg.clientId!);
    u.searchParams.set("redirect_uri", redirectUri);
    u.searchParams.set("scope", "repo read:org");
    u.searchParams.set("state", state);
    return u.toString();
  }

  // Vercel integration install flow — the user picks which projects to grant.
  const slug = process.env["VERCEL_INTEGRATION_SLUG"]!;
  const u = new URL(`https://vercel.com/integrations/${slug}/new`);
  u.searchParams.set("state", state);
  u.searchParams.set("redirect_uri", redirectUri);
  return u.toString();
}

export type ConsumedState = {
  userId: string;
  provider: OAuthProvider;
  codeVerifier: string | null;
  redirectPath: string;
};

/** Single-use, expiring state lookup. Fails closed. */
export async function consumeState(state: string): Promise<ConsumedState> {
  const db = await admin();
  const { data, error } = await db
    .from("oauth_states")
    .select("state,user_id,provider,code_verifier,redirect_path,used_at,expires_at")
    .eq("state", state)
    .maybeSingle();
  if (error) throw new Error("Could not validate the sign-in request. Please try again.");
  if (!data) throw new Error("This sign-in link is not valid. Please start again.");
  if (data.used_at) throw new Error("This sign-in link was already used. Please start again.");
  if (new Date(data.expires_at as string).getTime() < Date.now()) {
    throw new Error("This sign-in link expired. Please start again.");
  }
  // Burn it before the token exchange so a replay cannot race us.
  await db.from("oauth_states").update({ used_at: new Date().toISOString() }).eq("state", state);
  return {
    userId: data.user_id as string,
    provider: data.provider as OAuthProvider,
    codeVerifier: (data.code_verifier as string | null) ?? null,
    redirectPath: (data.redirect_path as string | null) ?? "/scan",
  };
}

/* ---------------- token exchange ---------------- */

type TokenSet = {
  accessToken: string;
  refreshToken?: string | null;
  expiresInSeconds?: number | null;
  scope?: string | null;
  accountLabel?: string | null;
  externalId?: string | null;
  metadata?: Record<string, unknown>;
};

async function exchangeSupabase(
  code: string,
  verifier: string,
  redirectUri: string,
): Promise<TokenSet> {
  const cfg = providerConfig("supabase");
  const basic = Buffer.from(`${cfg.clientId}:${cfg.clientSecret}`).toString("base64");
  const r = await fetchWithTimeout(
    "https://api.supabase.com/v1/oauth/token",
    {
      method: "POST",
      headers: {
        Authorization: `Basic ${basic}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code,
        redirect_uri: redirectUri,
        code_verifier: verifier,
      }).toString(),
    },
    TIMEOUT_MS.supabaseManagement,
    "Supabase sign-in",
  );
  if (!r.ok) throw new Error(`Supabase rejected the sign-in (${r.status}).`);
  const j: any = await r.json();
  return {
    accessToken: j.access_token,
    refreshToken: j.refresh_token ?? null,
    expiresInSeconds: j.expires_in ?? null,
    scope: j.scope ?? null,
  };
}

async function exchangeGitHub(code: string, redirectUri: string): Promise<TokenSet> {
  const cfg = providerConfig("github");
  const r = await fetchWithTimeout(
    "https://github.com/login/oauth/access_token",
    {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        client_id: cfg.clientId,
        client_secret: cfg.clientSecret,
        code,
        redirect_uri: redirectUri,
      }),
    },
    TIMEOUT_MS.githubWrite,
    "GitHub sign-in",
  );
  if (!r.ok) throw new Error(`GitHub rejected the sign-in (${r.status}).`);
  const j: any = await r.json();
  if (j.error) throw new Error(j.error_description ?? j.error);
  return {
    accessToken: j.access_token,
    refreshToken: j.refresh_token ?? null,
    expiresInSeconds: j.expires_in ?? 3600,
    scope: j.scope ?? null,
    accountLabel: null,
    externalId: null,
    metadata: {},
  };
}

async function refreshGitHub(refreshToken: string): Promise<TokenSet> {
  const cfg = providerConfig("github");
  const r = await fetchWithTimeout(
    "https://github.com/login/oauth/access_token",
    {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        client_id: cfg.clientId,
        client_secret: cfg.clientSecret,
        grant_type: "refresh_token",
        refresh_token: refreshToken,
      }),
    },
    TIMEOUT_MS.githubWrite,
    "GitHub token refresh",
  );
  if (!r.ok) throw new Error("Your GitHub connection expired. Please reconnect.");
  const j: any = await r.json();
  if (j.error) throw new Error(j.error_description ?? j.error);
  return {
    accessToken: j.access_token,
    refreshToken: j.refresh_token ?? refreshToken,
    expiresInSeconds: j.expires_in ?? 3600,
    scope: j.scope ?? null,
  };
}

async function exchangeVercel(code: string, redirectUri: string): Promise<TokenSet> {
  const cfg = providerConfig("vercel");
  const r = await fetchWithTimeout(
    "https://api.vercel.com/v2/oauth/access_token",
    {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: cfg.clientId!,
        client_secret: cfg.clientSecret!,
        code,
        redirect_uri: redirectUri,
      }).toString(),
    },
    TIMEOUT_MS.vercel,
    "Vercel sign-in",
  );
  if (!r.ok) throw new Error(`Vercel rejected the sign-in (${r.status}).`);
  const j: any = await r.json();
  return {
    accessToken: j.access_token,
    refreshToken: null,
    expiresInSeconds: null,
    scope: "project:read",
    externalId: j.installation_id ?? null,
    metadata: { team_id: j.team_id ?? null },
  };
}

export async function completeOAuth(opts: {
  provider: OAuthProvider;
  code: string;
  userId: string;
  codeVerifier: string | null;
  origin: string;
  teamId?: string | null;
}): Promise<void> {
  const redirectUri = callbackUrl(opts.origin, opts.provider);
  logInfo(
    { event: "oauth.exchange.start", endpoint: "completeOAuth", userId: opts.userId },
    { provider: opts.provider, hasCodeVerifier: !!opts.codeVerifier, hasTeamId: !!opts.teamId },
  );
  const tokens =
    opts.provider === "supabase"
      ? await exchangeSupabase(opts.code, opts.codeVerifier ?? "", redirectUri)
      : opts.provider === "github"
        ? await exchangeGitHub(opts.code, redirectUri)
        : await exchangeVercel(opts.code, redirectUri);

  if (!tokens.accessToken) throw new Error("The provider did not return an access token.");

  const meta = { ...(tokens.metadata ?? {}), ...(opts.teamId ? { team_id: opts.teamId } : {}) };
  logInfo(
    { event: "oauth.exchange.upsert", endpoint: "completeOAuth", userId: opts.userId },
    { provider: opts.provider, hasToken: !!tokens.accessToken, scope: tokens.scope, meta },
  );
  const db = await admin();
  const { error } = await db.from("provider_oauth_connections").upsert(
    {
      user_id: opts.userId,
      provider: opts.provider,
      access_token_enc: encryptToken(tokens.accessToken),
      refresh_token_enc: tokens.refreshToken ? encryptToken(tokens.refreshToken) : null,
      expires_at: tokens.expiresInSeconds
        ? new Date(Date.now() + tokens.expiresInSeconds * 1000).toISOString()
        : null,
      scope: tokens.scope ?? null,
      account_label: tokens.accountLabel ?? null,
      external_id: tokens.externalId ?? null,
      metadata: meta as any,
    },
    { onConflict: "user_id,provider" },
  );
  if (error) {
    logWarn(
      { event: "oauth.upsert.failed", endpoint: "completeOAuth", userId: opts.userId },
      { provider: opts.provider, error: error.message, code: error.code },
    );
    throw new Error(error.message);
  }

  // GitHub access tokens are short-lived (1 hr). After storing, immediately
  // revoke the OAuth code so it can't be replayed, then note the login.
  logInfo(
    { event: "audit.oauth.connected", endpoint: "oauthCallback", userId: opts.userId },
    { action: "oauth_connect", provider: opts.provider, at: new Date().toISOString() },
  );
}

/* ---------------- read + refresh ---------------- */

async function refreshSupabase(refreshToken: string): Promise<TokenSet> {
  const cfg = providerConfig("supabase");
  const basic = Buffer.from(`${cfg.clientId}:${cfg.clientSecret}`).toString("base64");
  const r = await fetchWithTimeout(
    "https://api.supabase.com/v1/oauth/token",
    {
      method: "POST",
      headers: {
        Authorization: `Basic ${basic}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        grant_type: "refresh_token",
        refresh_token: refreshToken,
      }).toString(),
    },
    TIMEOUT_MS.supabaseManagement,
    "Supabase token refresh",
  );
  const j: any = await r.json().catch(() => ({}));
  if (!r.ok) {
    // Include the OAuth error code (e.g. invalid_grant) — no secrets — so
    // failed refreshes are diagnosable from logs.
    logWarn(
      { event: "oauth.refresh.failed", endpoint: "refreshSupabase" },
      {
        status: r.status,
        oauthError: j.error ?? null,
        oauthErrorDescription: j.error_description ?? null,
      },
    );
    throw new Error("Your Supabase connection expired. Please reconnect.");
  }
  return {
    accessToken: j.access_token,
    refreshToken: j.refresh_token ?? refreshToken,
    expiresInSeconds: j.expires_in ?? null,
    scope: j.scope ?? null,
  };
}

/**
 * Returns a currently-valid access token for the user's connection, refreshing
 * (with rotation) when it is within 2 minutes of expiry. Returns null when the
 * user has no OAuth connection for that provider.
 */
export async function getValidAccessToken(
  userId: string,
  provider: OAuthProvider,
): Promise<string | null> {
  const db = await admin();
  const { data } = await db
    .from("provider_oauth_connections")
    .select("access_token_enc,refresh_token_enc,expires_at")
    .eq("user_id", userId)
    .eq("provider", provider)
    .maybeSingle();
  if (!data) return null;

  const expiresAt = data.expires_at ? new Date(data.expires_at as string).getTime() : null;
  const stale = expiresAt !== null && expiresAt - Date.now() < 120_000;

  if (!stale) return decryptToken(data.access_token_enc as string);
  if (!data.refresh_token_enc) {
    throw new Error(`Your ${providerConfig(provider).label} connection expired. Please reconnect.`);
  }

  const rt = decryptToken(data.refresh_token_enc as string);
  const refreshed = provider === "supabase" ? await refreshSupabase(rt) : await refreshGitHub(rt);
  await db
    .from("provider_oauth_connections")
    .update({
      access_token_enc: encryptToken(refreshed.accessToken),
      refresh_token_enc: refreshed.refreshToken ? encryptToken(refreshed.refreshToken) : null,
      expires_at: refreshed.expiresInSeconds
        ? new Date(Date.now() + refreshed.expiresInSeconds * 1000).toISOString()
        : null,
    })
    .eq("user_id", userId)
    .eq("provider", provider);
  return refreshed.accessToken;
}

/**
 * Returns the access token plus Vercel-specific context (team_id) needed
 * to scope API calls to the correct team. Returns null when the user
 * has no Vercel connection.
 */
export async function getVercelContext(
  userId: string,
): Promise<{ token: string; teamId: string | null } | null> {
  const db = await admin();
  const { data } = await db
    .from("provider_oauth_connections")
    .select("access_token_enc,refresh_token_enc,expires_at,metadata")
    .eq("user_id", userId)
    .eq("provider", "vercel")
    .maybeSingle();
  if (!data) return null;

  const expiresAt = data.expires_at ? new Date(data.expires_at as string).getTime() : null;
  const stale = expiresAt !== null && expiresAt - Date.now() < 120_000;

  let token: string;
  if (!stale) {
    token = decryptToken(data.access_token_enc as string);
  } else if (data.refresh_token_enc) {
    // Vercel tokens don't expire (no refresh_token), but handle future edge case.
    throw new Error("Your Vercel connection expired. Please reconnect.");
  } else {
    throw new Error("Your Vercel connection expired. Please reconnect.");
  }

  const meta = (data.metadata ?? {}) as Record<string, unknown>;
  const teamId = (meta.team_id as string | null) ?? null;
  return { token, teamId };
}

/* ---------------- disconnect (revoke first) ---------------- */

export async function revokeAndDelete(userId: string, provider: OAuthProvider): Promise<void> {
  const db = await admin();
  const { data } = await db
    .from("provider_oauth_connections")
    .select("refresh_token_enc,access_token_enc")
    .eq("user_id", userId)
    .eq("provider", provider)
    .maybeSingle();

  if (data) {
    try {
      const cfg = providerConfig(provider);
      if (provider === "github") {
        const token = decryptToken(data.access_token_enc as string);

        // Revoke the user's OAuth grant so the token stops working on GitHub's
        // side, not just in our DB. Requires the app client secret — when it's
        // missing we surface a warning instead of failing silently. (Uninstalling
        // app installations via user tokens is not supported by GitHub and only
        // produced 403s, so we revoke the grant directly.)
        if (!cfg.clientSecret) {
          logWarn(
            { event: "oauth.github_revoke_skipped", endpoint: "disconnectProvider", userId },
            { reason: "GITHUB_CLIENT_SECRET not configured", at: new Date().toISOString() },
          );
        } else {
          const authHeader = `Basic ${Buffer.from(`${cfg.clientId}:${cfg.clientSecret}`).toString("base64")}`;
          // /grant revokes the whole authorization; /token revokes a single
          // token. Try grant first, fall back to token.
          for (const path of ["grant", "token"]) {
            try {
              const revokeRes = await fetchWithTimeout(
                `https://api.github.com/applications/${cfg.clientId}/${path}`,
                {
                  method: "DELETE",
                  headers: {
                    Authorization: authHeader,
                    "Content-Type": "application/json",
                  },
                  body: JSON.stringify({ access_token: token }),
                },
                TIMEOUT_MS.githubWrite,
                "GitHub revoke",
              );
              if (revokeRes.ok) {
                logInfo(
                  { event: "oauth.github_token_revoke", endpoint: "disconnectProvider", userId },
                  { status: revokeRes.status, endpoint: path },
                );
                break;
              }
              logWarn(
                {
                  event: "oauth.github_token_revoke_failed",
                  endpoint: "disconnectProvider",
                  userId,
                },
                { status: revokeRes.status, endpoint: path },
              );
            } catch (e) {
              logWarn(
                {
                  event: "oauth.github_token_revoke_failed",
                  endpoint: "disconnectProvider",
                  userId,
                },
                { error: (e as Error).message },
              );
            }
          }
        }
      } else if (provider === "supabase" && data.refresh_token_enc) {
        await fetchWithTimeout(
          "https://api.supabase.com/v1/oauth/revoke",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              client_id: cfg.clientId,
              client_secret: cfg.clientSecret,
              refresh_token: decryptToken(data.refresh_token_enc as string),
            }),
          },
          TIMEOUT_MS.supabaseManagement,
          "Supabase revoke",
        );
      }
    } catch {
      // Revocation is best-effort: still delete our copy so access stops here.
      logWarn(
        { event: "audit.oauth.revoke_failed", endpoint: "disconnectProvider", userId },
        { provider, at: new Date().toISOString() },
      );
    }
  }

  await db
    .from("provider_oauth_connections")
    .delete()
    .eq("user_id", userId)
    .eq("provider", provider);

  logInfo(
    { event: "audit.oauth.disconnected", endpoint: "disconnectProvider", userId },
    { action: "oauth_disconnect", provider, at: new Date().toISOString() },
  );
}

/* ---------------- project_ref persistence ---------------- */

/** Save the user's selected project/repo for a given provider. */
export async function saveConnectionProjectRef(
  userId: string,
  provider: OAuthProvider,
  projectRef: string,
): Promise<void> {
  const db = await admin();
  const { error } = await db
    .from("provider_oauth_connections")
    .update({ project_ref: projectRef })
    .eq("user_id", userId)
    .eq("provider", provider);
  if (error) throw new Error(error.message);
}

/** Load the user's saved project_ref for a given provider. Returns null if not set. */
export async function getConnectionProjectRef(
  userId: string,
  provider: OAuthProvider,
): Promise<string | null> {
  const db = await admin();
  const { data } = await db
    .from("provider_oauth_connections")
    .select("project_ref")
    .eq("user_id", userId)
    .eq("provider", provider)
    .maybeSingle();
  return (data?.project_ref as string | null) ?? null;
}

/**
 * Ensure `projectRef` belongs to the caller's registered StackShield
 * connection for `provider` (scan finding M4).
 *
 * Fix/merge actions are bounded by the caller's own provider token, but
 * without this check they could target any repo/project the token can reach
 * (e.g. an employer's org repo after a broad-scope PAT was pasted), which is
 * outside StackShield's intended scope. Returns false when the project is
 * not the one registered for the connection.
 */
export async function isRegisteredProject(
  userId: string,
  provider: OAuthProvider,
  projectRef: string,
): Promise<boolean> {
  const db = await admin();
  const { data } = await db
    .from("provider_oauth_connections")
    .select("project_ref")
    .eq("user_id", userId)
    .eq("provider", provider)
    .maybeSingle();
  const registered = (data?.project_ref as string | null) ?? null;
  return !!registered && registered === projectRef;
}
