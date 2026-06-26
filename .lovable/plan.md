
## Scope

Add everything in your spec as **additive** layers around the existing `/scan` flow. The current ConnectView, ScanView, ConfirmView (Fix Strategy dropdowns), ApplyView, ReceiptView, and all three scanner modules (`supabase-scan`, `github-scan`, `vercel-scan`) stay exactly as they are. New code wraps them, gates them, and persists their inputs/results.

## Prerequisites

1. **Enable Lovable Cloud** — required for Supabase Auth, the `profiles`/`subscriptions`/`api_keys` tables, pgcrypto for BYOK encryption, and the webhook endpoint. I'll do this as the first step.
2. **Billing is dummy** per your note — Stripe Checkout + webhook stubs are wired but no real Stripe key. Upgrade buttons flip `profiles.plan` directly via a server fn for now; you'll swap in PayPal later. I'll structure it so the swap is one file.

## What gets built

### 1. Auth (email/password only)
- Routes: `/login`, `/signup`, `/forgot-password`, `/reset-password`, `/auth/callback` (for email verify link).
- Supabase email confirmation required before first login.
- Protected layout `src/routes/_authenticated/route.tsx` (integration-managed pattern, `ssr: false`, redirect to `/login`).
- Move `/scan` → `/_authenticated/scan`. `/` stays the public landing.
- Navbar with user menu + Sign out.
- `profiles` table auto-created via `on_auth_user_created` trigger.

### 2. BYOK
- `/_authenticated/settings/api-key` page — paste Anthropic (`sk-ant-…`) or OpenAI (`sk-…`) key. Provider auto-detected from prefix.
- Key encrypted with `pgcrypto` (`pgp_sym_encrypt` using a server-side `BYOK_ENCRYPTION_KEY` secret); never returned to client decrypted, only `{ provider, last4, connected_at }`.
- Header chip: **"API Key: Connected ✓"** / **"Not connected"** with link to settings.
- Gating: ConnectView, ScanView, ConfirmView unchanged. ApplyView's "Apply approved fixes" button checks BYOK; if missing, opens the modal with your exact copy and a CTA to settings. **Scanning/detection has zero gating.**

### 3. Pricing tiers + project limits
- `subscriptions` table (plan, status, stripe_customer_id, stripe_subscription_id, current_period_end).
- `connected_projects` table (user_id, kind: supabase|github|vercel, identifier, created_at) — so we can count toward the per-tier cap. Credentials still live in browser session only; this table just stores *which* projects are connected for limit enforcement and (Pro) GitHub webhook routing.
- Limits enforced in ConnectView when the user tries to register a new project beyond their cap → "Upgrade" modal linking to `/pricing`.
- `/pricing` page with all four tiers + the BYOK note under each.
- Pro tier: visual **"Priority"** badge in the receipt header. Continuous scanning = `/api/public/webhooks/github` route that triggers `scanGithub` on push (stubbed; logs payload + runs scan when a matching connected project exists).
- Team tier: `workspaces` + `workspace_members` (Owner/Member), invite-by-email; white-label = logo upload to Supabase Storage + `report_brand_name` field, applied to the PDF report header.

### 4. Stripe (dummy)
- `/billing` page in settings shows current plan + renewal date + "Manage subscription" button (disabled with tooltip "Billing provider not connected yet").
- `/pricing` Upgrade buttons call a `mockUpgrade` server fn that updates `profiles.plan` + inserts a `subscriptions` row. Clearly marked `// TODO: replace with PayPal checkout`.
- `/api/public/webhooks/billing` skeleton route present, signature-verified, no-op handler.

### 5. Fix confirmation modal
- Wraps the existing "Apply approved fixes" button in ApplyView. Shows, per finding: action label, target (project/file/table), the exact SQL/diff already rendered in ConfirmView, your exact copy, Cancel/Confirm. No "don't ask again".
- Per-finding success toast after each apply, using the same wording style as your example.

### 6. AI disclaimer
- `<AiDisclaimerBanner />` component, muted color, dismissible per session via `sessionStorage`. Rendered inside ScanView, ConfirmView, ApplyView, ReceiptView containers.

### 7. Legal & support pages
- `/terms`, `/privacy`, `/cookies`, `/contact` — all public, dark-themed, matching existing typography. Content as specified including jurisdiction placeholder and "Last updated: 2026-06-26".
- Cookie consent banner: localStorage-remembered, shown on first visit on any public page.
- Contact form posts to a `contact_messages` table (since no email provider connected yet) + displays plain-text support email placeholder.
- Footer with Terms · Privacy · Cookies · Contact · © 2026 Sentinel on **every** page (public + authed).

## Database (single migration)

```text
profiles(id pk → auth.users, email, plan default 'free',
         connected_projects_count default 0, created_at)
api_keys(user_id pk → auth.users, provider, key_encrypted bytea,
         last4, created_at)
subscriptions(user_id → auth.users, plan, status,
              stripe_customer_id, stripe_subscription_id, current_period_end)
connected_projects(id pk, user_id, kind, identifier unique per user, created_at)
workspaces(id pk, owner_id, name, logo_url, report_brand_name)
workspace_members(workspace_id, user_id, role)  -- Team tier
contact_messages(id, name, email, message, created_at)
cookie_consents(user_id nullable, accepted bool, created_at)  -- optional
```

All tables: GRANTs to authenticated/service_role, RLS on, owner-scoped policies. `has_role`-style helper not needed yet (single role per workspace handled inline).

## Server functions / routes

- `src/lib/byok.functions.ts` — `saveApiKey`, `getApiKeyStatus`, `getDecryptedKey` (server-only, used by future fix-apply AI calls).
- `src/lib/projects.functions.ts` — `registerConnectedProject` (enforces tier limit), `listConnectedProjects`, `removeConnectedProject`.
- `src/lib/billing.functions.ts` — `mockUpgrade(plan)`, `getMySubscription`.
- `src/lib/workspace.functions.ts` — invites + member list (Team tier only).
- `src/routes/api/public/webhooks/github.ts` — signature-verified push trigger.
- `src/routes/api/public/webhooks/billing.ts` — stub.

## Files touched

- **New**: all routes above, `src/components/sentinel/{AiDisclaimerBanner,FixConfirmDialog,UpgradeModal,Footer,CookieBanner,UserMenu,ApiKeyChip}.tsx`, server fn modules, migration.
- **Edited**: `src/routes/scan.tsx` → moves under `_authenticated/`, ApplyView gains BYOK gate + confirm modal, ConnectView gains project-limit gate. **No changes to scanner internals, fix-option SQL generation, or strategy-dropdown UI.**
- **Edited**: `src/routes/__root.tsx` → register auth state listener, footer, cookie banner.
- **Edited**: `src/routes/index.tsx` → footer + login/signup CTAs in nav.

## Explicitly out of scope (per your message)

- Google OAuth (left extensible — `signInWithOAuth` helper stub only).
- Real Stripe charges / PayPal integration.
- Real email send for contact form / invites (stored to DB; swap later).
- PDF generation engine — white-label fields saved, PDF export itself stubbed with "Coming soon" until you pick a renderer.

Confirm and I'll start with enabling Lovable Cloud + the migration, then build outward.
