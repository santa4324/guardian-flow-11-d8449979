# StackShield — agent instructions

TanStack Start (Vite) app deployed to Cloudflare Pages as project
`guardian-flow-11-d8449979` (production domain: `stackshield.org`).
Supabase runs in the team's own account.

## Deploys

- The project is git-connected: **pushing to `main` triggers a production Pages build.**
- Pages secrets are snapshotted **at build time**. After changing a secret with
  `npx wrangler pages secret put <NAME> --project-name=guardian-flow-11-d8449979`,
  you must trigger a new deployment (e.g. push a commit) — the running build
  keeps serving the previously snapshotted value until then.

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
