import * as React from 'react'
import { render } from '@react-email/render'
import { parseEmailWebhookPayload } from '@lovable.dev/email-js'
import { WebhookError, verifyWebhookRequest } from '@lovable.dev/webhooks-js'
import { createFileRoute } from '@tanstack/react-router'
import { SignupEmail } from '@/lib/email-templates/signup'
import { InviteEmail } from '@/lib/email-templates/invite'
import { MagicLinkEmail } from '@/lib/email-templates/magic-link'
import { RecoveryEmail } from '@/lib/email-templates/recovery'
import { EmailChangeEmail } from '@/lib/email-templates/email-change'
import { ReauthenticationEmail } from '@/lib/email-templates/reauthentication'

const EMAIL_SUBJECTS: Record<string, string> = {
  signup: 'Confirm your email',
  invite: "You've been invited",
  magiclink: 'Your login link',
  recovery: 'Reset your password',
  email_change: 'Confirm your new email',
  reauthentication: 'Your verification code',
}

const EMAIL_TEMPLATES: Record<string, React.ComponentType<any>> = {
  signup: SignupEmail,
  invite: InviteEmail,
  magiclink: MagicLinkEmail,
  recovery: RecoveryEmail,
  email_change: EmailChangeEmail,
  reauthentication: ReauthenticationEmail,
}

// Brand configuration — sender is fixed to StackShield / no-reply@stackshield.org
const SITE_NAME = 'StackShield'
const SENDER_NAME = 'StackShield'
const SENDER_EMAIL = 'no-reply@stackshield.org'
const FROM_ADDRESS = `${SENDER_NAME} <${SENDER_EMAIL}>`
const ROOT_DOMAIN = 'stackshield.org'

const RESEND_API_URL = 'https://api.resend.com/emails'


function redactEmail(email: string | null | undefined): string {
  if (!email) return '***'
  const [localPart, domain] = email.split('@')
  if (!localPart || !domain) return '***'
  return `${localPart[0]}***@${domain}`
}

export const Route = createFileRoute('/lovable/email/auth/webhook')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const apiKey = process.env.LOVABLE_API_KEY
        const resendKey = process.env.RESEND_API_KEY

        if (!apiKey || !resendKey) {
          console.error('Missing LOVABLE_API_KEY or RESEND_API_KEY')
          return Response.json(
            { error: 'Server configuration error' },
            { status: 500 },
          )
        }

        // Verify Supabase auth-hook signature via Lovable's verifier
        let payload: any
        let run_id = ''
        try {
          const verified = await verifyWebhookRequest({
            req: request,
            secret: apiKey,
            parser: parseEmailWebhookPayload,
          })
          payload = verified.payload
          run_id = payload.run_id
        } catch (error) {
          if (error instanceof WebhookError) {
            switch (error.code) {
              case 'invalid_signature':
              case 'missing_timestamp':
              case 'invalid_timestamp':
              case 'stale_timestamp':
                return Response.json({ error: 'Invalid signature' }, { status: 401 })
              case 'invalid_payload':
              case 'invalid_json':
                return Response.json({ error: 'Invalid webhook payload' }, { status: 400 })
            }
          }
          console.error('Webhook verification failed', { error })
          return Response.json({ error: 'Invalid webhook payload' }, { status: 400 })
        }

        if (payload.version !== '1') {
          return Response.json(
            { error: `Unsupported payload version: ${payload.version}` },
            { status: 400 },
          )
        }

        const emailType = payload.data.action_type
        const EmailTemplate = EMAIL_TEMPLATES[emailType]
        if (!EmailTemplate) {
          return Response.json({ error: `Unknown email type: ${emailType}` }, { status: 400 })
        }

        const templateProps = {
          siteName: SITE_NAME,
          siteUrl: `https://${ROOT_DOMAIN}`,
          recipient: payload.data.email,
          confirmationUrl: payload.data.url,
          token: payload.data.token,
          email: payload.data.email,
          oldEmail: payload.data.old_email,
          newEmail: payload.data.new_email,
        }

        const element = React.createElement(EmailTemplate, templateProps)
        const html = await render(element)
        const text = await render(element, { plainText: true })

        // Dispatch directly via the Resend REST API using RESEND_API_KEY.
        // Any non-2xx response is treated as a hard failure and logged loudly
        // so we never silently fall back to Lovable's default email path.
        let resendResponse: Response
        try {
          resendResponse = await fetch(RESEND_API_URL, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${resendKey}`,
            },
            body: JSON.stringify({
              from: FROM_ADDRESS,
              to: [payload.data.email],
              subject: EMAIL_SUBJECTS[emailType] || 'Notification',
              html,
              text,
            }),
          })
        } catch (err) {
          console.error('[RESEND HARD FAIL] Network error calling Resend', {
            error: err instanceof Error ? err.message : String(err),
            emailType,
            run_id,
            email_redacted: redactEmail(payload.data.email),
            from: FROM_ADDRESS,
          })
          return Response.json(
            { error: 'Resend dispatch failed (network)', routed_via: 'resend' },
            { status: 502 },
          )
        }

        if (!resendResponse.ok) {
          const errorBody = await resendResponse.text()
          console.error('[RESEND HARD FAIL] Resend rejected send', {
            status: resendResponse.status,
            body: errorBody,
            emailType,
            run_id,
            from: FROM_ADDRESS,
            email_redacted: redactEmail(payload.data.email),
          })
          return Response.json(
            {
              error: 'Resend dispatch failed',
              status: resendResponse.status,
              detail: errorBody,
              routed_via: 'resend',
            },
            { status: 502 },
          )
        }

        const resendResult = await resendResponse.json().catch(() => ({}))
        console.log('[RESEND OK] Auth email sent via Resend', {
          emailType,
          email_redacted: redactEmail(payload.data.email),
          run_id,
          from: FROM_ADDRESS,
          resend_id: (resendResult as any)?.id,
        })

        return Response.json({ success: true, routed_via: 'resend', id: (resendResult as any)?.id })
      },
    },
  },
})
