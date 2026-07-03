import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

export type AiProvider = "openrouter" | "ollama" | "nvidia";

export type ModelOption = {
  id: string;
  name: string;
  tier: "free" | "paid" | "cloud";
  context?: number;
};

const PROVIDERS: AiProvider[] = ["openrouter", "ollama", "nvidia"];

function simpleEncrypt(plain: string, key: string): Uint8Array {
  const out = new Uint8Array(plain.length);
  for (let i = 0; i < plain.length; i++) {
    out[i] = plain.charCodeAt(i) ^ key.charCodeAt(i % key.length);
  }
  return out;
}

function simpleDecrypt(blob: string, key: string): string {
  const bytes = Buffer.from(blob, "base64");
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    out += String.fromCharCode(bytes[i] ^ key.charCodeAt(i % key.length));
  }
  return out;
}

/* --- Provider endpoints ------------------------------------------------- */

function modelsEndpoint(p: AiProvider): string {
  switch (p) {
    case "openrouter":
      return "https://openrouter.ai/api/v1/models";
    case "ollama":
      // Ollama Cloud exposes an OpenAI-compatible API at ollama.com/v1
      return "https://ollama.com/v1/models";
    case "nvidia":
      return "https://integrate.api.nvidia.com/v1/models";
  }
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
    throw new Error(`Could not reach provider: ${e?.message || "network error"}`);
  }
  clearTimeout(timer);
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(
      `Provider returned ${res.status}. ${text.slice(0, 200) || "Check that the API key is valid."}`,
    );
  }
  const json: any = await res.json().catch(() => ({}));
  const raw: any[] = Array.isArray(json?.data) ? json.data : Array.isArray(json) ? json : [];

  return raw
    .map((m): ModelOption | null => {
      const id: string = m.id ?? m.name ?? "";
      if (!id) return null;
      let tier: ModelOption["tier"];
      if (provider === "openrouter") {
        const prompt = parseFloat(m.pricing?.prompt ?? "0");
        const completion = parseFloat(m.pricing?.completion ?? "0");
        tier = prompt === 0 && completion === 0 ? "free" : "paid";
      } else if (provider === "ollama") {
        tier = "cloud";
      } else {
        tier = "free";
      }
      return {
        id,
        name: m.name ?? id,
        tier,
        context: m.context_length ?? m.context_window ?? undefined,
      };
    })
    .filter((x): x is ModelOption => !!x)
    .sort((a, b) => a.id.localeCompare(b.id));
}

/* --- Server functions --------------------------------------------------- */

export const validateAndListModels = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z
      .object({
        provider: z.enum(["openrouter", "ollama", "nvidia"]),
        key: z.string().min(8).max(512),
      })
      .parse(input),
  )
  .handler(async ({ data }) => {
    try {
      const models = await fetchModels(data.provider, data.key.trim());
      if (!models.length) {
        return { ok: false as const, error: "No models returned by provider." };
      }
      return { ok: true as const, models };
    } catch (e: any) {
      return {
        ok: false as const,
        error:
          e?.message ||
          "This key couldn't be validated. Please check it and try again.",
      };
    }
  });

export const saveApiKey = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z
      .object({
        provider: z.enum(["openrouter", "ollama", "nvidia"]),
        key: z.string().min(8).max(512),
        model: z.string().min(1).max(200),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const key = data.key.trim();
    const encKey =
      process.env.BYOK_ENCRYPTION_KEY ||
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
      process.env.SUPABASE_PUBLISHABLE_KEY;
    if (!encKey) return { ok: false as const, error: "Encryption key not configured." };


    // Re-validate the key against the provider before persisting.
    try {
      await fetchModels(data.provider, key);
    } catch (e: any) {
      return {
        ok: false as const,
        error: e?.message || "This key couldn't be validated. Please check it and try again.",
      };
    }

    const last4 = key.slice(-4);
    const blob = Buffer.from(simpleEncrypt(key, encKey)).toString("base64");

    const { error } = await context.supabase.from("api_keys").upsert({
      user_id: context.userId,
      provider: data.provider,
      key_encrypted: blob as unknown as string,
      last4,
      model: data.model,
    });
    if (error) return { ok: false as const, error: error.message };
    return { ok: true as const, provider: data.provider, last4, model: data.model };
  });

export const setActiveModel = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ model: z.string().min(1).max(200) }).parse(input))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase
      .from("api_keys")
      .update({ model: data.model })
      .eq("user_id", context.userId);
    if (error) return { ok: false as const, error: error.message };
    return { ok: true as const, model: data.model };
  });

export const listMyModels = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data } = await context.supabase
      .from("api_keys")
      .select("provider,key_encrypted")
      .eq("user_id", context.userId)
      .maybeSingle();
    if (!data) return { ok: false as const, error: "No provider connected." };
    const encKey =
      process.env.BYOK_ENCRYPTION_KEY ||
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
      process.env.SUPABASE_PUBLISHABLE_KEY;
    if (!encKey) return { ok: false as const, error: "Encryption key not configured." };

    if (!PROVIDERS.includes(data.provider as AiProvider)) {
      return { ok: false as const, error: "Stored provider is no longer supported. Reconnect." };
    }
    try {
      const key = simpleDecrypt(data.key_encrypted as unknown as string, encKey);
      const models = await fetchModels(data.provider as AiProvider, key);
      return { ok: true as const, provider: data.provider as AiProvider, models };
    } catch (e: any) {
      return { ok: false as const, error: e?.message || "Failed to list models." };
    }
  });

export const getApiKeyStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data } = await context.supabase
      .from("api_keys")
      .select("provider,last4,model,created_at")
      .eq("user_id", context.userId)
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
  .handler(async ({ context }) => {
    await context.supabase.from("api_keys").delete().eq("user_id", context.userId);
    return { ok: true as const };
  });
