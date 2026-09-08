/**
 * StackShield MCP API key management.
 *
 * Keys are used to authenticate with the MCP server.
 * Raw key is shown once on creation, then only the hash is stored.
 */
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { createHash, randomBytes } from "crypto";
import { z } from "zod";
import { resolveEntitlement, resolvePlan } from "./ai-fix-quota.functions";
import { BUILD_COMMIT, RUNTIME_SERVICE } from "./runtime-info";

/** Hash a raw API key with SHA-256 */
function hashKey(raw: string): string {
  return createHash("sha256").update(raw).digest("hex");
}

/** Generate a random API key with prefix */
function generateRawKey(): string {
  const bytes = randomBytes(32);
  const key = bytes.toString("base64url");
  return `ss_${key}`;
}

/** List all API keys for the current user (masked) */
export const listApiKeys = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await (supabaseAdmin as any)
      .from("stackshield_api_keys")
      .select("id, key_prefix, name, last_used_at, created_at, expires_at")
      .eq("user_id", context.userId)
      .order("created_at", { ascending: false });

    if (error) throw new Error(error.message);
    return { keys: data ?? [] };
  });

/** Generate a new API key — returns the raw key exactly once */
export const generateApiKey = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z.object({ name: z.string().max(100).optional() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const plan = await resolvePlan(supabaseAdmin, context.userId, context.claims);
    if (plan === "free") {
      throw new Error("MCP access requires an active Starter or Pro plan.");
    }

    const rawKey = generateRawKey();
    const keyHash = hashKey(rawKey);
    const keyPrefix = rawKey.slice(0, 11); // "ss_abcdefgh"

    const { error } = await (supabaseAdmin as any).from("stackshield_api_keys").insert({
      user_id: context.userId,
      key_hash: keyHash,
      key_prefix: keyPrefix,
      name: data.name ?? "default",
    });

    if (error) throw new Error(error.message);

    return {
      ok: true as const,
      rawKey,       // Shown once — client must save it
      keyPrefix,
      name: data.name ?? "default",
    };
  });

/** Revoke (delete) an API key */
export const revokeApiKey = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ keyId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await (supabaseAdmin as any)
      .from("stackshield_api_keys")
      .delete()
      .eq("id", data.keyId)
      .eq("user_id", context.userId);

    if (error) throw new Error(error.message);
    return { ok: true as const };
  });

/**
 * Verify an API key (used by the MCP server).
 * Returns the userId if valid, null otherwise.
 */
export type McpIdentity = { keyId: string; keyPrefix: string; userId: string };

export async function verifyApiKeyIdentity(rawKey: string): Promise<McpIdentity | null> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const keyHash = hashKey(rawKey);

  const { data } = await (supabaseAdmin as any)
    .from("stackshield_api_keys")
    .select("id, user_id, key_prefix, expires_at")
    .eq("key_hash", keyHash)
    .maybeSingle();

  if (!data) return null;

  // Check expiration
  const expiresAt = (data as any).expires_at;
  if (expiresAt && new Date(expiresAt).getTime() < Date.now()) {
    return null; // Key has expired
  }

  // Update last_used_at
  await (supabaseAdmin as any)
    .from("stackshield_api_keys")
    .update({ last_used_at: new Date().toISOString() })
    .eq("key_hash", keyHash);

  return { keyId: data.id, keyPrefix: data.key_prefix, userId: data.user_id };
}

/** Authentication only; entitlement is enforced by the MCP fix gate. */
export async function verifyApiKey(rawKey: string): Promise<string | null> {
  return (await verifyApiKeyIdentity(rawKey))?.userId ?? null;
}

/** Safe entitlement status for MCP clients; never returns key material. */
export async function getMcpAccountStatus(userId: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const entitlement = await resolveEntitlement(supabaseAdmin, userId, null);
  const periodStart = `${new Date().getUTCFullYear()}-${String(new Date().getUTCMonth() + 1).padStart(2, "0")}-01`;
  const { data } = await supabaseAdmin
    .from("ai_fix_usage")
    .select("count")
    .eq("user_id", userId)
    .eq("period_start", periodStart)
    .maybeSingle();
  const limits: Record<string, number> = { free: 0, starter: 20, pro: 200, team: 200 };
  const used = data?.count ?? 0;
  const limit = limits[entitlement.plan] ?? 0;
  const { data: connections } = await (supabaseAdmin as any)
    .from("provider_oauth_connections")
    .select("provider, auto_merge_low_risk")
    .eq("user_id", userId);
  const autoMergeLowRisk = Object.fromEntries(
    (connections ?? []).map((row: any) => [row.provider, row.auto_merge_low_risk === true]),
  );
  return {
    ...entitlement,
    mcp_access: entitlement.plan !== "free",
    fixes_used: used,
    fixes_limit: limit,
    fixes_remaining: Math.max(0, limit - used),
    period_start: periodStart,
    auto_merge_low_risk: autoMergeLowRisk,
    deployment_commit: BUILD_COMMIT,
    runtime_service: RUNTIME_SERVICE,
  };
}
