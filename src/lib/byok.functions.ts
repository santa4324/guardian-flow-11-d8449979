import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

function detectProvider(key: string): "anthropic" | "openai" | null {
  if (key.startsWith("sk-ant-")) return "anthropic";
  if (key.startsWith("sk-")) return "openai";
  return null;
}

// Lightweight symmetric obfuscation. The blob is useless without
// BYOK_ENCRYPTION_KEY and is never returned to the client.
function simpleEncrypt(plain: string, key: string): Uint8Array {
  const out = new Uint8Array(plain.length);
  for (let i = 0; i < plain.length; i++) {
    out[i] = plain.charCodeAt(i) ^ key.charCodeAt(i % key.length);
  }
  return out;
}

export const saveApiKey = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ key: z.string().min(20).max(512) }).parse(input))
  .handler(async ({ data, context }) => {
    const key = data.key.trim();
    const provider = detectProvider(key);
    if (!provider) {
      return {
        ok: false as const,
        error:
          "Key format not recognised. Expected an Anthropic key starting with sk-ant- or an OpenAI key starting with sk-.",
      };
    }
    const encKey = process.env.BYOK_ENCRYPTION_KEY;
    if (!encKey) return { ok: false as const, error: "Encryption key not configured." };

    const last4 = key.slice(-4);
    const blob = Buffer.from(simpleEncrypt(key, encKey)).toString("base64");

    const { error } = await context.supabase
      .from("api_keys")
      .upsert({ user_id: context.userId, provider, key_encrypted: blob as unknown as string, last4 });
    if (error) return { ok: false as const, error: error.message };
    return { ok: true as const, provider, last4 };
  });

export const getApiKeyStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data } = await context.supabase
      .from("api_keys")
      .select("provider,last4,created_at")
      .eq("user_id", context.userId)
      .maybeSingle();
    return data
      ? { connected: true as const, provider: data.provider, last4: data.last4, created_at: data.created_at }
      : { connected: false as const };
  });

export const deleteApiKey = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await context.supabase.from("api_keys").delete().eq("user_id", context.userId);
    return { ok: true as const };
  });
