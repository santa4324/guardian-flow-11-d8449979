/**
 * Telegram Bot API helper for billing/webhook alerts.
 *
 * Sends messages to a configured Telegram chat when key events happen
 * (new subscriptions, cancellations, payment failures, webhook errors).
 *
 * This is deliberately a SEPARATE bot from the one that serves scan/drift
 * alerts (`stackshield_scan`, which uses TELEGRAM_BOT_TOKEN for the inbound
 * webhook and per-user messages). Billing alerts are owner-only ops traffic and
 * must not be mixed into that bot's chat.
 *
 * Environment variables:
 *   TELEGRAM_BILLING_BOT_TOKEN — token of the billing/ops bot from @BotFather
 *   TELEGRAM_BILLING_CHAT_ID   — chat to deliver billing alerts to (owner's DM)
 *
 * Both must be set for alerts to fire. If either is missing, alerts are skipped
 * with a warning in the logs (never thrown, so a missing bot can't break a
 * webhook response).
 */

const TELEGRAM_API = "https://api.telegram.org";

/**
 * Send a message to the configured billing Telegram chat.
 * Never throws: a Telegram outage must not turn a processed webhook into a 500.
 * Skips with a log line when unconfigured, and logs the API's error description
 * when Telegram rejects the send (wrong chat id, bot never started, etc.) —
 * otherwise a misconfiguration is indistinguishable from "no events happened".
 */
export async function sendTelegramAlert(message: string): Promise<void> {
  const token = process.env.TELEGRAM_BILLING_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_BILLING_CHAT_ID;
  if (!token || !chatId) {
    console.warn(
      "[telegram] billing alert skipped: TELEGRAM_BILLING_BOT_TOKEN / TELEGRAM_BILLING_CHAT_ID not set",
    );
    return;
  }

  try {
    const res = await fetch(`${TELEGRAM_API}/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text: message,
        parse_mode: "HTML",
        disable_web_page_preview: true,
      }),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      console.warn(`[telegram] billing alert rejected: ${res.status} ${detail.slice(0, 200)}`);
    }
  } catch (err) {
    // Never let a Telegram failure break the webhook handler
    console.warn("[telegram] Failed to send billing alert:", err);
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
