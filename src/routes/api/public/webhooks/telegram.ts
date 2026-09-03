import { createFileRoute } from "@tanstack/react-router";
import { logInfo, logWarn } from "@/lib/observability";

/**
 * Telegram bot webhook endpoint.
 *
 * When a user sends /start <code> to the bot, we capture their chat ID
 * and save it to their profile so they can receive drift alerts.
 *
 * Setup:
 * 1. Set TELEGRAM_BOT_TOKEN env var
 * 2. Set webhook: https://api.telegram.org/bot<TOKEN>/setWebhook?url=<YOUR_URL>/api/public/webhooks/telegram
 * 3. User sends /start <unique_code> to the bot
 * 4. This endpoint matches the code to a user and saves the chat ID
 *
 * For the connection flow, we use a simpler approach: the user sends
 * /start with their StackShield user ID (or a temporary code), and we
 * link their Telegram account.
 */
export const Route = createFileRoute("/api/public/webhooks/telegram" as any)({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const body = await request.json();
        const message = body?.message;
        if (!message) {
          return new Response("ok");
        }

        const chatId = message.chat?.id;
        const text = message.text?.trim();

        if (!chatId || !text) {
          return new Response("ok");
        }

        // Handle /start command with a user ID code
        if (text.startsWith("/start")) {
          const parts = text.split(/\s+/);
          const code = parts[1]; // /start <code>

          if (!code) {
            // Send help message
            await sendTelegramMessage(
              chatId,
              "Welcome to StackShield! 🔐\n\n" +
                "To connect your account, use:\n" +
                "/start <your_stackshield_user_id>\n\n" +
                "You can find your user ID in StackShield dashboard settings.",
            );
            return new Response("ok");
          }

          // The code is the user's StackShield user ID
          const userId = code;

          try {
            const { supabaseAdmin } = await import(
              "@/integrations/supabase/client.server"
            );

            // Verify the user exists
            const { data: profile } = await (supabaseAdmin as any)
              .from("profiles")
              .select("id, email")
              .eq("id", userId)
              .maybeSingle();

            if (!profile) {
              await sendTelegramMessage(
                chatId,
                "❌ User not found. Make sure you copied your user ID correctly from the StackShield dashboard.",
              );
              return new Response("ok");
            }

            // Save the Telegram chat ID
            const { error } = await (supabaseAdmin as any)
              .from("profiles")
              .update({ telegram_chat_id: String(chatId) })
              .eq("id", userId);

            if (error) {
              await sendTelegramMessage(
                chatId,
                "❌ Failed to link account. Please try again.",
              );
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
              { event: "telegram.webhook.linked", userId },
              { chatId },
            );
          } catch (e) {
            await sendTelegramMessage(
              chatId,
              "❌ An error occurred. Please try again.",
            );
            logWarn({ event: "telegram.webhook.error" }, e as any);
          }

          return new Response("ok");
        }

        // Handle /disconnect
        if (text === "/disconnect") {
          try {
            const { supabaseAdmin } = await import(
              "@/integrations/supabase/client.server"
            );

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
                "Send /start <user_id> to reconnect anytime.",
            );
          } catch {
            // Best effort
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
    await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        parse_mode: "HTML",
      }),
    });
  } catch (e) {
    console.warn("[telegram] Failed to send message:", e);
  }
}
