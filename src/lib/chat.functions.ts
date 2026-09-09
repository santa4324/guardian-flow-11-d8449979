import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { decryptStoredApiKey, type ApiKeySlot } from "./byok.functions";

type ChatMessage = { role: "user" | "assistant"; content: string };

const knowledgeModules = import.meta.glob("../../knowledge/*.md", {
  eager: true,
  query: "?raw",
  import: "default",
}) as Record<string, string>;

function preparedKnowledge(): string {
  return Object.entries(knowledgeModules)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([path, text]) => `## ${path.split("/").pop()}\n${String(text).trim()}`)
    .join("\n\n")
    .slice(0, 80_000);
}

async function resolveChatProvider(userId: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await (supabaseAdmin as any)
    .from("api_keys")
    .select("slot, provider, key_encrypted, model")
    .eq("user_id", userId)
    .in("slot", ["chatbot_agent", "fixes"]);
  const rows = data ?? [];
  const row = rows.find((item: any) => item.slot === "chatbot_agent") ?? rows.find((item: any) => item.slot === "fixes");
  if (!row) throw new Error("Connect an Ollama key in Settings before using the chatbot.");
  return {
    key: decryptStoredApiKey(row.key_encrypted as string),
    model: row.model as string,
    slot: row.slot as ApiKeySlot,
  };
}

export const prepareChatKnowledge = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    const source = preparedKnowledge();
    return {
      ready: source.length > 0,
      documents: Object.keys(knowledgeModules).filter((path) => !path.endsWith("README.md")).length,
      characters: source.length,
    };
  });

export const sendChatMessage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({
    messages: z.array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().min(1).max(20_000) })).max(30),
    imageDataUrl: z.string().max(6_000_000).optional(),
  }).parse(input))
  .handler(async ({ data, context }) => {
    const provider = await resolveChatProvider(context.userId);
    const system = `You are StackShield's security and code-quality assistant. Give practical, careful advice for vibe-coded applications. Explain risks, show corrected examples, and never claim a change was deployed unless the user confirms it.\n\nPrepared StackShield knowledge:\n${preparedKnowledge()}`;
    const messages: any[] = [{ role: "system", content: system }];
    for (const message of data.messages) messages.push(message);
    if (data.imageDataUrl) {
      const last = messages[messages.length - 1];
      if (last?.role === "user") {
        last.content = [
          { type: "text", text: last.content },
          { type: "image_url", image_url: { url: data.imageDataUrl } },
        ];
      }
    }

    try {
      const response = await fetch("https://ollama.com/v1/chat/completions", {
        method: "POST",
        headers: { Authorization: `Bearer ${provider.key}`, "Content-Type": "application/json" },
        body: JSON.stringify({ model: provider.model, messages, temperature: 0.2 }),
      });
      const body: any = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body?.error?.message ?? `Ollama returned ${response.status}`);
      return { ok: true as const, content: body?.choices?.[0]?.message?.content ?? "The model returned no answer.", keySlot: provider.slot };
    } finally {
      provider.key = "";
    }
  });
