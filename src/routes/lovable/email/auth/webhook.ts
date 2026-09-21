import * as React from "react";
import { render } from "@react-email/render";
import { createClient } from "@supabase/supabase-js";
import { createFileRoute } from "@tanstack/react-router";
import { logError, logInfo, logWarn } from "@/lib/observability";
import { SignupEmail } from "@/lib/email-templates/signup";
import { InviteEmail } from "@/lib/email-templates/invite";
import { MagicLinkEmail } from "@/lib/email-templates/magic-link";
import { RecoveryEmail } from "@/lib/email-templates/recovery";
import { EmailChangeEmail } from "@/lib/email-templates/email-change";
import { ReauthenticationEmail } from "@/lib/email-templates/reauthentication";

const EMAIL_SUBJECTS: Record<string, string> = {
  signup: "Confirm your email",
  invite: "You've been invited",
  magiclink: "Your login link",
  recovery: "Reset your password",
  email_change: "Confirm your new email",
  reauthentication: "Your verification code",
};

// Template mapping
const EMAIL_TEMPLATES: Record<string, React.ComponentType<any>> = {
  signup: SignupEmail,
  invite: InviteEmail,
  magiclink: MagicLinkEmail,
  recovery: RecoveryEmail,
  email_change: EmailChangeEmail,
  reauthentication: ReauthenticationEmail,
};

// Configuration
const SITE_NAME = "StackShield";
const SENDER_NAME = "StackShield";
const ROOT_DOMAIN = "stackshield.org";
const FROM_ADDRESS = `${SENDER_NAME} <no-reply@${ROOT_DOMAIN}>`;
const RESEND_API_URL = "https://api.resend.com/emails";

function redactEmail(email: string | null | undefined): string {
  if (!email) return "***";
  const [localPart, domain] = email.split("@");
  if (!localPart || !domain) return "***";
  return `${localPart[0]}***@${domain}`;
}

/**
 * Build the confirmation/verification URL from Supabase Send Email Hook payload.
 *
 * Supabase Send Email Hook provides:
 *   - email_data.token_hash — the hashed token to verify
 *   - email_data.email_action_type — "signup", "recovery", "magiclink", "invite", "email_change", "reauthentication"
 *   - email_data.site_url — the Supabase project's site_url
 *   - email_data.redirect_to — where to redirect after verification
 *
 * The verification URL format is:
 *   ${site_url}/auth/v1/verify?token=${token_hash}&type=${email_action_type}&redirect_to=${redirect_to}
 */
function buildVerificationUrl(emailData: {
  token_hash: string;
  email_action_type: string;
  site_url: string;
  redirect_to?: string;
}): string {
  const params = new URLSearchParams({
    token: emailData.token_hash,
    type: emailData.email_action_type,
  });
  if (emailData.redirect_to) {
    params.set("redirect_to", emailData.redirect_to);
  }
  // Use the Supabase project URL for verification (not the app site_url)
  const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || emailData.site_url;
  return `${supabaseUrl}/auth/v1/verify?${params.toString()}`;
}

/**
 * Send an email directly via Resend API.
 */
async function sendResendEmail(payload: {
  to: string;
  from: string;
  subject: string;
  html: string;
  text: string;
}): Promise<void> {
  const resendApiKey = process.env.RESEND_API_KEY;
  if (!resendApiKey) {
    throw new Error("RESEND_API_KEY not configured");
  }

  const res = await fetch(RESEND_API_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${resendApiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      to: payload.to,
      from: payload.from,
      subject: payload.subject,
      html: payload.html,
      text: payload.text,
    }),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Resend API error ${res.status}: ${body.slice(0, 500)}`);
  }
}

/**
 * Verify the Supabase Send Email Hook signature.
 *
 * Supabase signs the webhook payload with HMAC-SHA256 using the hook secret.
 * The signature is in the `x-supabase-signature` header.
 *
 * Format: "v1,<base64_signature>"
 * We compare the computed HMAC against the provided signature.
 */
async function verifyWebhookSignature(
  body: string,
  signatureHeader: string | null,
): Promise<boolean> {
  const hookSecret = process.env.SEND_EMAIL_HOOK_SECRET;
  if (!hookSecret) {
    // SECURITY (fixes scan finding M1): fail closed. Without the secret we
    // cannot verify the caller, and processing would let anyone trigger
    // password-reset / magic-link emails to arbitrary addresses from our
    // domain. The deployment is misconfigured — refuse instead of trusting.
    logError(
      { event: "email.auth.webhook.no_secret", endpoint: "/lovable/email/auth/webhook" },
      new Error("SEND_EMAIL_HOOK_SECRET not set — rejecting webhook"),
    );
    return false;
  }

  if (!signatureHeader) {
    return false;
  }

  try {
    // Format: "v1,<base64_signature>"
    const parts = signatureHeader.split(",");
    if (parts.length !== 2 || parts[0] !== "v1") {
      return false;
    }
    const expectedSig = parts[1];

    // Import the secret key for HMAC-SHA256
    const encoder = new TextEncoder();
    const keyData = encoder.encode(hookSecret);
    const key = await crypto.subtle.importKey(
      "raw",
      keyData,
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["verify"],
    );

    const bodyData = encoder.encode(body);
    const sigData = base64ToArrayBuffer(expectedSig);

    return await crypto.subtle.verify("HMAC", key, sigData, bodyData);
  } catch (error) {
    logError(
      {
        event: "email.auth.webhook.signature_verify_failed",
        endpoint: "/lovable/email/auth/webhook",
      },
      error,
    );
    return false;
  }
}

function base64ToArrayBuffer(base64: string): ArrayBuffer {
  // Handle URL-safe base64
  const standard = base64.replace(/-/g, "+").replace(/_/g, "/");
  const padded = standard + "=".repeat((4 - (standard.length % 4)) % 4);
  const binary = atob(padded);
  const buffer = new ArrayBuffer(binary.length);
  const view = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i++) {
    view[i] = binary.charCodeAt(i);
  }
  return buffer;
}

export const Route = createFileRoute("/lovable/email/auth/webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        let body: string;
        let payload: any;

        try {
          body = await request.text();
          payload = JSON.parse(body);
        } catch (error) {
          logError(
            { event: "email.auth.webhook.parse_failed", endpoint: "/lovable/email/auth/webhook" },
            error,
          );
          return Response.json({ error: "Invalid webhook payload" }, { status: 400 });
        }

        // Verify webhook signature (Supabase Send Email Hook)
        const signature = request.headers.get("x-supabase-signature");
        const isValid = await verifyWebhookSignature(body, signature);
        if (!isValid) {
          logWarn({
            event: "email.auth.webhook.signature_invalid",
            endpoint: "/lovable/email/auth/webhook",
          });
          return Response.json({ error: "Invalid signature" }, { status: 401 });
        }

        // ── Extract Supabase Send Email Hook payload ──
        //
        // Payload shape:
        //   { user: { id, email, ... }, email_data: { token, token_hash, redirect_to, email_action_type, site_url, ... } }
        //
        const user = payload.user;
        const emailData = payload.email_data;

        if (!user?.email || !emailData?.email_action_type) {
          logWarn(
            {
              event: "email.auth.webhook.invalid_payload",
              endpoint: "/lovable/email/auth/webhook",
            },
            { reason: "Missing user.email or email_data.email_action_type" },
          );
          return Response.json({ error: "Invalid payload" }, { status: 400 });
        }

        const emailType = emailData.email_action_type;
        const recipientEmail = user.email;
        const runId = crypto.randomUUID();

        logInfo({
          event: "email.auth.webhook.received",
          endpoint: "/lovable/email/auth/webhook",
          requestId: runId,
          emailType,
          email_redacted: redactEmail(recipientEmail),
        });

        // Write to email_send_log so we can track webhook calls from the database
        try {
          const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
          const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
          if (supabaseUrl && supabaseServiceKey) {
            const admin = createClient(supabaseUrl, supabaseServiceKey);
            await admin.from("email_send_log").insert({
              message_id: runId,
              template_name: emailType,
              recipient_email: recipientEmail,
              status: "pending",
              metadata: { source: "send_email_hook", action_type: emailType },
            });
          }
        } catch (e) {
          /* log insert must not block */
        }

        // ── Select React Email template ──
        const EmailTemplate = EMAIL_TEMPLATES[emailType];
        if (!EmailTemplate) {
          logWarn({
            event: "email.auth.webhook.unknown_type",
            endpoint: "/lovable/email/auth/webhook",
            requestId: runId,
            emailType,
          });
          // Return 200 so Supabase doesn't retry — we just don't handle this type
          return Response.json({ success: true, skipped: true });
        }

        // ── Build template props ──
        const confirmationUrl = buildVerificationUrl({
          token_hash: emailData.token_hash,
          email_action_type: emailType,
          site_url: emailData.site_url,
          redirect_to: emailData.redirect_to,
        });

        const templateProps = {
          siteName: SITE_NAME,
          siteUrl: `https://${ROOT_DOMAIN}`,
          recipient: recipientEmail,
          confirmationUrl,
          token: emailData.token,
          email: recipientEmail,
          oldEmail: emailData.old_email,
          newEmail: emailData.new_email,
        };

        // ── Render React Email to HTML + plain text ──
        const element = React.createElement(EmailTemplate, templateProps);
        const html = await render(element);
        const text = await render(element, { plainText: true });

        // ── Send directly via Resend API ──
        try {
          await sendResendEmail({
            to: recipientEmail,
            from: FROM_ADDRESS,
            subject: EMAIL_SUBJECTS[emailType] || "Notification",
            html,
            text,
          });

          logInfo({
            event: "email.auth.webhook.sent",
            endpoint: "/lovable/email/auth/webhook",
            requestId: runId,
            emailType,
            email_redacted: redactEmail(recipientEmail),
          });
        } catch (error) {
          logError(
            {
              event: "email.auth.webhook.send_failed",
              endpoint: "/lovable/email/auth/webhook",
              requestId: runId,
              emailType,
            },
            error,
          );
          // Log failure to email_send_log
          try {
            const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
            const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
            if (supabaseUrl && supabaseServiceKey) {
              const admin = createClient(supabaseUrl, supabaseServiceKey);
              const errMsg = error instanceof Error ? error.message : String(error);
              await admin.from("email_send_log").insert({
                message_id: runId,
                template_name: emailType,
                recipient_email: recipientEmail,
                status: "failed",
                error_message: errMsg.slice(0, 1000),
              });
            }
          } catch (e) {
            /* log insert must not block */
          }
          return Response.json({ error: "Failed to send email" }, { status: 500 });
        }

        // Log success to email_send_log
        try {
          const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
          const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
          if (supabaseUrl && supabaseServiceKey) {
            const admin = createClient(supabaseUrl, supabaseServiceKey);
            await admin.from("email_send_log").insert({
              message_id: runId,
              template_name: emailType,
              recipient_email: recipientEmail,
              status: "sent",
            });
          }
        } catch (e) {
          /* log insert must not block */
        }
        return Response.json({ success: true });
      },
    },
  },
});
