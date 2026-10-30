# StackShield — agent instructions

TanStack Start (Vite) app deployed to Cloudflare Pages as project
`guardian-flow-11-d8449979` (production domain: `stackshield.org`).
Supabase runs in the team's own account.

## Deploys

- The project is git-connected: **pushing to `main` triggers a production Pages build.**
- Pages secrets are snapshotted **at build time**. After changing a secret with
  `npx wrangler pages secret put <NAME> --project-name=guardian-flow-11-d8449979`,
  you must trigger a new deployment (e.g. push a commit) — the running build
  keeps serving the previously snapshotted value until then. The Pages dashboard
  has no "redeploy" button for env changes; a push to `main` is the reliable way
  to pick up new secret values.

## Secrets

- Never commit secrets. Local copies live in gitignored `.env.local` (all `.env.*` are ignored).
- Production values are set with:
  `npx wrangler pages secret put <NAME> --project-name=guardian-flow-11-d8449979`
- Never print secret values in logs, commit messages, or terminal output unless
  the user explicitly asks to record one.

## Public webhook surface

- Telegram webhook: `POST /api/public/webhooks/telegram/<TELEGRAM_WEBHOOK_SECRET>`
  — 404s on secret mismatch; must never be challenged/blocked at the Cloudflare
  edge (no Managed Challenge or Bot Fight Mode on `/api/*` POSTs).
- Same care applies to `/api/public/cron/scan` and Polar webhooks.

## Telegram bots (two, deliberately separate)

- **`stackshield_scan`** — the product bot. Env: `TELEGRAM_BOT_TOKEN`,
  `TELEGRAM_WEBHOOK_SECRET`, `VITE_TELEGRAM_BOT_USERNAME` (public). Serves the
  inbound webhook, `/start <code>` account linking, `/disconnect`, and per-user
  scan/drift alerts addressed to `profiles.telegram_chat_id`. Multi-tenant: every
  signed-in user can link their own chat.
- **`stack_sub_stat_bot`** — owner-only billing/ops bot. Env:
  `TELEGRAM_BILLING_BOT_TOKEN`, `TELEGRAM_BILLING_CHAT_ID`. Used exclusively by
  the Polar webhook (`src/lib/telegram.ts`) for subscriptions, cancellations,
  revocations, dunning and webhook-auth failures.
- Never mix them: billing alerts must not go to the scan bot's chat, and the
  billing token must never be `VITE_`-prefixed or imported outside server code.
- `TELEGRAM_BILLING_CHAT_ID` must be the owner's **DM** id (positive), never a
  group id. The billing bot intentionally has **no webhook** — DMing it does
  nothing, so its only surface is the single chat id above.
- Missing `TELEGRAM_BILLING_*` does not fail a webhook: alerts are skipped with a
  `[telegram] billing alert skipped` log line. Check the logs when silence is
  unexpected.
