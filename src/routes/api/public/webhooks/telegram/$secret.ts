import { createFileRoute } from "@tanstack/react-router";
import { logInfo, logWarn } from "@/lib/observability";
import { secretsMatch } from "@/lib/secure-compare.server";

/**
 * Telegram bot webhook endpoint (secret-path variant).
 *
 * SECURITY (fixes scan finding C1): Telegram does not sign webhook updates,
 * so this endpoint is gated by a random secret path segment configured in the
 * bot's setWebhook call:
 *
 *   https://<host>/api/public/webhooks/telegram/<TELEGRAM_WEBHOOK_SECRET>
 *
 * The handler 404s unless TELEGRAM_WEBHOOK_SECRET is set and matches. Account
 * linking uses single-use codes minted from the signed-in dashboard
 * (telegram_link_codes): the user sends `/start <code>` to the bot and the
 * webhook redeems the code. Caller-supplied user IDs are never trusted, so a
 * forged update can no longer redirect a victim's alerts to another chat.
 */
export const Route = createFileRoute("/api/public/webhooks/telegram/$secret")({
  server: {
    handlers: {
      POST: async ({ request, params }) => {
        const expected = process.env.TELEGRAM_WEBHOOK_SECRET;
        if (!expected || !secretsMatch(params?.secret, expected)) {
          return new Response("Not found", { status: 404 });
        }

        let body: any;
        try {
          body = await request.json();
        } catch {
          return new Response("ok");
        }
        const message = body?.message;
        if (!message) {
          return new Response("ok");
        }

        const chatId = message.chat?.id;
        const text = message.text?.trim();

        if (!chatId || !text) {
          return new Response("ok");
        }

        // Handle /start command with a one-time link code
        if (text.startsWith("/start")) {
          const parts = text.split(/\s+/);
          const code = parts[1]; // /start <code>

          if (!code) {
            await sendTelegramMessage(
              chatId,
              "Welcome to StackShield! 🔐\n\n" +
                "To connect your account:\n" +
                "1. Open the StackShield dashboard → Scan → Telegram alerts\n" +
                "2. Click Connect Telegram to get your one-time code\n" +
                "3. Send /start &lt;code&gt; here",
            );
            return new Response("ok");
          }

          try {
            const { consumeTelegramLinkCode } = await import("@/lib/manual-scan.functions");
            const redeemed = await consumeTelegramLinkCode(code, String(chatId));

            if (!redeemed.ok) {
              await sendTelegramMessage(
                chatId,
                "❌ That link code is invalid, already used, or expired.\n\n" +
                  "Open the StackShield dashboard → Scan → Telegram alerts to get a fresh one-time code.",
              );
              logWarn(
                { event: "telegram.webhook.link_rejected" },
                { reason: redeemed.reason, chatId: `${String(chatId).slice(0, 3)}***` },
              );
              return new Response("ok");
            }

            const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

            // The code proves dashboard ownership; verify the profile still exists.
            const { data: profile } = await (supabaseAdmin as any)
              .from("profiles")
              .select("id, telegram_chat_id")
              .eq("id", redeemed.userId)
              .maybeSingle();

            if (!profile) {
              await sendTelegramMessage(
                chatId,
                "❌ Account not found. Make sure you are signed in to StackShield when generating a code.",
              );
              return new Response("ok");
            }

            const previousChat = (profile as any).telegram_chat_id;
            const { error } = await (supabaseAdmin as any)
              .from("profiles")
              .update({ telegram_chat_id: String(chatId) })
              .eq("id", redeemed.userId);

            if (error) {
              await sendTelegramMessage(chatId, "❌ Failed to link account. Please try again.");
              logWarn({ event: "telegram.webhook.save_failed" }, error as any);
              return new Response("ok");
            }

            await sendTelegramMessage(
              chatId,
              "✅ Account linked!\n\n" +
                "You'll now receive drift alerts here when new security issues are found in your projects.\n\n" +
                "You can /disconnect at any time to stop receiving alerts.",
            );

            logInfo(
              { event: "telegram.webhook.linked", userId: redeemed.userId },
              {
                chatId: `${String(chatId).slice(0, 3)}***`,
                relinked: !!previousChat && previousChat !== String(chatId),
              },
            );
          } catch (e) {
            await sendTelegramMessage(chatId, "❌ An error occurred. Please try again.");
            logWarn({ event: "telegram.webhook.error" }, e as any);
          }

          return new Response("ok");
        }

        // Handle /disconnect
        if (text === "/disconnect") {
          try {
            const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

            // Find and remove the chat ID from any profile
            const { data: profile } = await (supabaseAdmin as any)
              .from("profiles")
              .select("id")
              .eq("telegram_chat_id", String(chatId))
              .maybeSingle();

            if (profile) {
              await (supabaseAdmin as any)
                .from("profiles")
                .update({ telegram_chat_id: null })
                .eq("id", (profile as any).id);
            }

            await sendTelegramMessage(
              chatId,
              "✅ Disconnected. You'll no longer receive drift alerts.\n\n" +
                "Send /start <code> with a fresh dashboard code to reconnect anytime.",
            );
          } catch (disconnectErr) {
            // Never swallow silently: the caller must not be left believing they
            // were disconnected while their chat_id is still linked.
            logWarn({ event: "telegram.webhook.disconnect_failed" }, disconnectErr as any);
            await sendTelegramMessage(
              chatId,
              "⚠️ Couldn't disconnect your account. Please try again in a moment.",
            );
          }
          return new Response("ok");
        }

        // Unknown command — ignore
        return new Response("ok");
      },
    },
  },
});

async function sendTelegramMessage(chatId: number, text: string): Promise<void> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) return;

  try {
    const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        parse_mode: "HTML",
      }),
      // Without a timeout, an unresponsive Telegram hangs the webhook handler
      // until the platform kills the request.
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      console.warn("[telegram] sendMessage returned HTTP", response.status);
    }
  } catch (e) {
    console.warn("[telegram] Failed to send message:", e);
  }
}
