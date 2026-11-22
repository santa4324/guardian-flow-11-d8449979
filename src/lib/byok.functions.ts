import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { createIpRateLimitMiddleware, IP_API_LIMIT, IP_API_WINDOW_SECONDS } from "./rate-limit.server";
import { z } from "zod";
import { logInfo, logWarn } from "./observability";
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "crypto";

/**
 * Bring-your-own-key storage for AI providers.
 *
 * Only Ollama Cloud is supported. The key is:
 *   - encrypted at rest with AES-256-GCM using BYOK_ENCRYPTION_KEY only
 *     (no fallback to any other secret — fail loudly if unset)
 *   - only ever held in memory for the duration of a single provider call
 *   - never logged (all catch blocks scrub error messages of key material)
 *   - never returned to the browser in any response payload
 */

export type AiProvider = "ollama";
export type ApiKeySlot = "fixes" | "chatbot_agent";

export type ModelOption = {
  id: string;
  name: string;
  tier: "free" | "paid" | "cloud";
  context?: number;
};

const PROVIDERS: AiProvider[] = ["ollama"];

/* --- AES-256-GCM ---------------------------------------------------------- */

function getEncryptionKey(): Buffer {
  const secret = process.env.BYOK_ENCRYPTION_KEY;
  if (!secret || secret.length < 16) {
    throw new Error("BYOK_ENCRYPTION_KEY is not configured");
  }
  // Derive a fixed 32-byte key deterministically from the configured secret.
  return createHash("sha256").update(secret, "utf8").digest();
}

function encryptKey(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", getEncryptionKey(), iv);
  const ct = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  // Envelope: v1 | iv(12) | tag(16) | ciphertext
  return "v1:" + Buffer.concat([iv, tag, ct]).toString("base64");
}

export function decryptStoredApiKey(blob: unknown): string {
  // PostgREST serializes PostgreSQL BYTEA as a hex string (\\x7631...)
  // while local/server adapters may return the original UTF-8 envelope.
  let envelope: string;
  if (typeof blob === "string" && blob.startsWith("\\x")) {
    envelope = Buffer.from(blob.slice(2), "hex").toString("utf8");
  } else if (typeof blob === "string") {
    envelope = blob;
  } else if (Buffer.isBuffer(blob) || blob instanceof Uint8Array) {
    envelope = Buffer.from(blob).toString("utf8");
  } else {
    envelope = "";
  }
  if (!envelope.startsWith("v1:")) {
    throw new Error("Stored key uses an unsupported format. Reconnect required.");
  }
  const buf = Buffer.from(envelope.slice(3), "base64");
  const iv = buf.subarray(0, 12);
  const tag = buf.subarray(12, 28);
  const ct = buf.subarray(28);
  const decipher = createDecipheriv("aes-256-gcm", getEncryptionKey(), iv);
  decipher.setAuthTag(tag);
  const out = Buffer.concat([decipher.update(ct), decipher.final()]);
  return out.toString("utf8");
}

/* --- Error scrubbing ------------------------------------------------------ */

// Never let a raw provider key or ciphertext leak into an error string that
// might reach logs or the client. Any catch that touches the key must funnel
// through this helper.
function safeError(e: unknown, fallback: string, sensitive: string[] = []): string {
  const raw = (e as any)?.message ?? String(e ?? "");
  let msg = typeof raw === "string" ? raw : fallback;
  for (const s of sensitive) {
    if (s && msg.includes(s)) msg = msg.split(s).join("***");
  }
  // Belt & braces: strip anything that looks like a bearer token.
  msg = msg.replace(/Bearer\s+[A-Za-z0-9._\-+/=]+/gi, "Bearer ***");
  return msg || fallback;
}

/* --- Provider endpoints --------------------------------------------------- */

function modelsEndpoint(_p: AiProvider): string {
  // Ollama Cloud exposes an OpenAI-compatible API at ollama.com/v1.
  return "https://ollama.com/v1/models";
}

function isFreeOllamaModel(model: any): boolean {
  // Ollama's OpenAI-compatible model list does not currently expose pricing
  // for every model. Honor explicit provider metadata when present, and keep
  // the small set of naming markers used by free/starter catalog entries out
  // of the picker. Unknown models remain available as cloud models.
  if (model?.is_free === true || model?.free === true) return true;
  const metadata = [
    model?.tier,
    model?.plan,
    model?.access,
    model?.pricing?.tier,
    model?.pricing?.plan,
  ]
    .filter((value) => typeof value === "string")
    .join(" ")
    .toLowerCase();
  if (/\bfree\b|\bstarter\b/.test(metadata)) return true;

  const id = String(model?.id ?? model?.name ?? "").toLowerCase();
  return /(?:^|[-_:])free(?:$|[-_:])|(?:^|[-_:])starter(?:$|[-_:])/.test(id);
}

async function fetchModels(provider: AiProvider, key: string): Promise<ModelOption[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  let res: Response;
  try {
    res = await fetch(modelsEndpoint(provider), {
      headers: { Authorization: `Bearer ${key}` },
      signal: controller.signal,
    });
  } catch (e: any) {
    clearTimeout(timer);
    if (e?.name === "AbortError") {
      throw new Error("Provider took too long to respond (15s). Try again in a moment.");
    }
    // Scrub any accidental key inclusion in the network error message.
    throw new Error(`Could not reach provider: ${safeError(e, "network error", [key])}`);
  }
  clearTimeout(timer);
  if (!res.ok) {
    let text = "";
    try {
      text = await res.text();
    } catch {
      text = "";
    }
    // Scrub the key before surfacing any provider body.
    const scrubbed = text.split(key).join("***").slice(0, 200);
    throw new Error(
      `Provider returned ${res.status}. ${scrubbed || "Check that the API key is valid."}`,
    );
  }
  const json: any = await res.json().catch(() => ({}));
  const raw: any[] = Array.isArray(json?.data) ? json.data : Array.isArray(json) ? json : [];

  return raw
    .filter((m) => !isFreeOllamaModel(m))
    .map((m): ModelOption | null => {
      const id: string = m.id ?? m.name ?? "";
      if (!id) return null;
      return {
        id,
        name: m.name ?? id,
        tier: m?.pricing?.amount || m?.pricing?.input || m?.pricing?.output ? "paid" : "cloud",
        context: m.context_length ?? m.context_window ?? undefined,
      };
    })
    .filter((x): x is ModelOption => !!x)
    .sort((a, b) => a.id.localeCompare(b.id));
}

/* --- Server functions ----------------------------------------------------- */

export const validateAndListModels = createServerFn({ method: "POST" })
  .middleware([
    requireSupabaseAuth,
    createIpRateLimitMiddleware("ip:byok", IP_API_LIMIT, IP_API_WINDOW_SECONDS),
  ])
  .inputValidator((input) =>
    z
      .object({
        provider: z.enum(["ollama"]),
        key: z.string().min(8).max(512),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const key = data.key.trim();
    const {
      checkLockout,
      recordFailure,
      clearFailures,
      BYOK_MAX_FAILURES,
      BYOK_LOCKOUT_SECONDS,
    } = await import("./rate-limit.server");
    const BUCKET = "byok:validate";

    // Soft lockout: 10 minutes after 5 consecutive failed validations.
    const lock = await checkLockout(context.userId, BUCKET);
    if (lock.locked) {
      const mins = Math.ceil(lock.retryAfterSeconds / 60);
      return {
        ok: false as const,
        error:
          lock.error ??
          `Too many failed key validations. Validation is paused for ${mins} more minute${mins === 1 ? "" : "s"}.`,
      };
    }

    try {
      const models = await fetchModels(data.provider, key);
      if (!models.length) {
        await recordFailure(context.userId, BUCKET, BYOK_MAX_FAILURES, BYOK_LOCKOUT_SECONDS);
        return { ok: false as const, error: "No models returned by provider." };
      }
      await clearFailures(context.userId, BUCKET);
      return { ok: true as const, models };
    } catch (e: any) {
      await recordFailure(context.userId, BUCKET, BYOK_MAX_FAILURES, BYOK_LOCKOUT_SECONDS);
      return {
        ok: false as const,
        error: safeError(e, "This key couldn't be validated. Please check it and try again.", [key]),
      };
    }
  });


export const saveApiKey = createServerFn({ method: "POST" })
  .middleware([
    requireSupabaseAuth,
    createIpRateLimitMiddleware("ip:byok", IP_API_LIMIT, IP_API_WINDOW_SECONDS),
  ])
  .inputValidator((input) =>
    z
      .object({
        provider: z.enum(["ollama"]),
        key: z.string().min(8).max(512),
        model: z.string().min(1).max(200),
        slot: z.enum(["fixes", "chatbot_agent"]).default("fixes"),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const key = data.key.trim();
    try {
      getEncryptionKey();
    } catch (e: any) {
      return { ok: false as const, error: e?.message ?? "Encryption key not configured." };
    }

    // Re-validate the key against the provider before persisting.
    try {
      await fetchModels(data.provider, key);
    } catch (e: any) {
      return {
        ok: false as const,
        error: safeError(e, "This key couldn't be validated. Please check it and try again.", [key]),
      };
    }

    const last4 = key.slice(-4);
    let blob: string;
    try {
      blob = encryptKey(key);
    } catch (e: any) {
      return { ok: false as const, error: safeError(e, "Failed to secure the key.", [key]) };
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.from("api_keys").upsert({
      user_id: context.userId,
      slot: data.slot,
      provider: data.provider,
      key_encrypted: blob as unknown as string,
      last4,
      model: data.model,
    });
    if (error) {
      logWarn(
        { event: "audit.provider.connect_failed", endpoint: "saveApiKey", userId: context.userId },
        { provider: data.provider, at: new Date().toISOString() },
      );
      return { ok: false as const, error: error.message };
    }
    // Audit trail: provider connected (no key material logged).
    logInfo(
      { event: "audit.provider.connected", endpoint: "saveApiKey", userId: context.userId },
      { action: "provider_connect", provider: data.provider, model: data.model, at: new Date().toISOString() },
    );
    return { ok: true as const, provider: data.provider, last4, model: data.model };
  });

export const setActiveModel = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ model: z.string().min(1).max(200), slot: z.enum(["fixes", "chatbot_agent"]).default("fixes") }).parse(input))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin
      .from("api_keys")
      .update({ model: data.model })
      .eq("user_id", context.userId)
      .eq("slot", data.slot);
    if (error) return { ok: false as const, error: error.message };
    return { ok: true as const, model: data.model };
  });

export const listMyModels = createServerFn({ method: "POST" })
  .middleware([
    requireSupabaseAuth,
    createIpRateLimitMiddleware("ip:byok", IP_API_LIMIT, IP_API_WINDOW_SECONDS),
  ])
  .inputValidator((input) => z.object({ slot: z.enum(["fixes", "chatbot_agent"]).default("fixes") }).parse(input))
  .handler(async ({ data: input, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data } = await supabaseAdmin
      .from("api_keys")
      .select("provider,key_encrypted")
      .eq("user_id", context.userId)
      .eq("slot", input.slot)
      .maybeSingle();
    if (!data) return { ok: false as const, error: "No provider connected." };
    if (!PROVIDERS.includes(data.provider as AiProvider)) {
      return { ok: false as const, error: "Stored provider is no longer supported. Reconnect." };
    }
    let key = "";
    try {
      key = decryptStoredApiKey(data.key_encrypted as unknown as string);
    } catch (e: any) {
      return {
        ok: false as const,
        error: "Your stored key needs to be reconnected. Please re-enter it.",
      };
    }
    try {
      const models = await fetchModels(data.provider as AiProvider, key);
      return { ok: true as const, provider: data.provider as AiProvider, models };
    } catch (e: any) {
      return { ok: false as const, error: safeError(e, "Failed to list models.", [key]) };
    } finally {
      // Best-effort: drop reference to the plaintext key.
      key = "";
    }
  });

export const getApiKeyStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ slot: z.enum(["fixes", "chatbot_agent"]).default("fixes") }).parse(input))
  .handler(async ({ data: input, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data } = await supabaseAdmin
      .from("api_keys")
      .select("provider,last4,model,created_at")
      .eq("user_id", context.userId)
      .eq("slot", input.slot)
      .maybeSingle();
    return data
      ? {
          connected: true as const,
          provider: data.provider as AiProvider,
          last4: data.last4,
          model: (data as any).model as string | null,
          created_at: data.created_at,
        }
      : { connected: false as const };
  });

export const deleteApiKey = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ slot: z.enum(["fixes", "chatbot_agent"]).default("fixes") }).parse(input))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin.from("api_keys").delete().eq("user_id", context.userId).eq("slot", data.slot);
    // Audit trail: provider disconnected (stored key destroyed).
    logInfo(
      { event: "audit.provider.disconnected", endpoint: "deleteApiKey", userId: context.userId },
      { action: "provider_disconnect", at: new Date().toISOString() },
    );
    return { ok: true as const };
  });
