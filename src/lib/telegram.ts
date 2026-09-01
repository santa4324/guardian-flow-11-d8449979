/**
 * Telegram Bot API helper for billing/webhook alerts.
 *
 * Sends messages to a configured Telegram chat when key events happen
 * (new subscriptions, cancellations, payment failures, webhook errors).
 *
 * Environment variables:
 *   TELEGRAM_BOT_TOKEN — Bot token from @BotFather
 *   TELEGRAM_CHAT_ID   — Chat/group ID to send alerts to
 *
 * Both must be set for alerts to fire. If either is missing, alerts
 * are silently skipped (no errors thrown).
 */

const TELEGRAM_API = "https://api.telegram.org";

/**
 * Send a message to the configured Telegram chat.
 * Silently no-ops if env vars are not set or if the API call fails.
 */
export async function sendTelegramAlert(message: string): Promise<void> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) return;

  try {
    await fetch(`${TELEGRAM_API}/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text: message,
        parse_mode: "HTML",
        disable_web_page_preview: true,
      }),
    });
  } catch (err) {
    // Never let a Telegram failure break the webhook handler
    console.warn("[telegram] Failed to send alert:", err);
  }
}

/** Escape HTML special characters for Telegram HTML parse mode */
function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** Format a subscription event into a human-readable Telegram message */
export function formatSubscriptionAlert(
  eventType: string,
  data: any,
): string | null {
  const email = data?.customer?.email ?? "unknown";
  const plan = data?.product?.name ?? data?.product_id ?? "unknown";
  const subId = data?.id ?? "unknown";
  const periodEnd = data?.current_period_end ?? data?.ends_at ?? "n/a";
  const cancelAtEnd = data?.cancel_at_period_end ?? false;

  switch (eventType) {
    case "subscription.created":
    case "subscription.active": {
      const userId = data?.metadata?.user_id ?? data?.customer?.external_id ?? "n/a";
      return [
        `🟢 <b>New subscription</b>`,
        `User: ${esc(email)}`,
        `User ID: <code>${esc(userId)}</code>`,
        `Plan: ${esc(plan)}`,
        `Sub ID: <code>${esc(subId)}</code>`,
      ].join("\n");
    }

    case "subscription.updated": {
      const userId = data?.metadata?.user_id ?? data?.customer?.external_id ?? "n/a";
      return [
        `🔄 <b>Subscription updated</b>`,
        `User: ${esc(email)}`,
        `User ID: <code>${esc(userId)}</code>`,
        `Plan: ${esc(plan)}`,
        cancelAtEnd ? `⚠️ Cancel scheduled for ${esc(periodEnd)}` : `Status: ${esc(data?.status ?? "active")}`,
      ].join("\n");
    }

    case "subscription.canceled": {
      const userId = data?.metadata?.user_id ?? data?.customer?.external_id ?? "n/a";
      return [
        `🟡 <b>Subscription canceled</b>`,
        `User: ${esc(email)}`,
        `User ID: <code>${esc(userId)}</code>`,
        `Plan: ${esc(plan)}`,
        `Access until: ${esc(periodEnd)}`,
      ].join("\n");
    }

    case "subscription.revoked": {
      const userId = data?.metadata?.user_id ?? data?.customer?.external_id ?? "n/a";
      return [
        `🔴 <b>Plan revoked — downgraded to free</b>`,
        `User: ${esc(email)}`,
        `User ID: <code>${esc(userId)}</code>`,
        `Was on: ${esc(plan)}`,
      ].join("\n");
    }

    case "subscription.past_due": {
      const userId = data?.metadata?.user_id ?? data?.customer?.external_id ?? "n/a";
      return [
        `⚠️ <b>Payment overdue</b>`,
        `User: ${esc(email)}`,
        `User ID: <code>${esc(userId)}</code>`,
        `Plan: ${esc(plan)}`,
        `Sub ID: <code>${esc(subId)}</code>`,
      ].join("\n");
    }

    case "subscription.uncanceled": {
      const userId = data?.metadata?.user_id ?? data?.customer?.external_id ?? "n/a";
      return [
        `✅ <b>Subscription reactivated</b>`,
        `User: ${esc(email)}`,
        `User ID: <code>${esc(userId)}</code>`,
        `Plan: ${esc(plan)}`,
      ].join("\n");
    }

    default:
      return null;
  }
}
