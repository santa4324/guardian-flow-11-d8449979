## Goal

Turn the mocked Sentinel flow into a real security scanner. Users paste credentials for their own Supabase / GitHub / Vercel projects, the app inspects them, lists findings, and only mutates anything after the user approves each fix.

## What gets built

### 1. Backend (Lovable Cloud on Sentinel itself)

Sentinel's own Cloud is used **only** as a server runtime for safe outbound calls. We do not persist user credentials — they live in the browser session for the active scan and are passed per request as headers to our server functions. (Trade-off: refreshing the page drops credentials. Safer than storing other people's service-role keys.)

New TanStack server functions under `src/lib/`:

- `supabase-scan.functions.ts`
  - `scanSupabase({ url, serviceRoleKey })` — uses service-role to query `pg_tables` / `pg_policies` and returns findings: tables with RLS off, tables with RLS on but zero policies, public-schema tables missing GRANTs.
  - `applySupabaseFix({ url, serviceRoleKey, action })` where `action` is one of:
    - `enable_rls` (lockdown)
    - `enable_rls_owner_policies` (adds 4 policies on `auth.uid() = <owner_col>` when a `user_id`/`owner_id` column exists)
    - `add_grants`
- `github-scan.functions.ts`
  - `scanGithub({ token, repo })` — list repo tree via GitHub REST, fetch text files under a size cap, regex-scan for AWS/Stripe/OpenAI/Supabase/private-key patterns. Read-only (no auto-fix; produces a remediation checklist).
- `vercel-scan.functions.ts`
  - `scanVercel({ token, projectId })` — list env vars, flag `NEXT_PUBLIC_*` / `VITE_*` names that look like secrets, flag missing `target=production` separation. Read-only.

All three validate input with Zod and never log credentials.

### 2. Frontend changes (in `src/routes/scan.tsx`)

- **ConnectView**: each card opens a small form (Supabase URL + service-role key; GitHub PAT + `owner/repo`; Vercel token + project ID). Stored in component state only.
- **ScanView**: replaces the mocked stream with real `useMutation` calls per connected source. Streams findings into the terminal as each server fn resolves.
- **New ConfirmView** (between Scan and Receipt): renders each finding as a row with:
  - severity badge, short description, "what we'll do" diff
  - for Supabase RLS: a dropdown (`Lockdown` / `Owner-only` / `Skip`)
  - per-row Approve / Skip + an "Approve all" action
- **Apply step**: for each approved finding, call the corresponding `apply*Fix` server fn; live-update the terminal with success/failure.
- **ReceiptView**: now driven by real results — shows what was actually changed, what was skipped, and the verification steps already in place.

### 3. Safety rails

- Server fns reject if URL isn't an `https://*.supabase.co` host (for Supabase) or repo string isn't `owner/repo` shape.
- Every mutating call is gated behind explicit user approval in `ConfirmView` — no auto-apply.
- Errors from PostgREST / GitHub / Vercel surface verbatim in the terminal so the user can debug.

## Out of scope (v1)

- Auto-rotating leaked GitHub secrets or opening PRs (just reports).
- Auto-mutating Vercel env vars (just reports).
- Persisting scan history (would need a DB schema + auth on Sentinel itself — happy to add next).

## Technical notes

- Server fns use `fetch` directly against Supabase Data API (`/rest/v1/rpc/...` won't help — we need raw SQL, so we call Supabase's `pg-meta`-style endpoint via `POST /database/query` on the Management API? **No** — Management API needs a Supabase access token, not service-role. Instead we expose a tiny SQL bridge: use the service-role key against PostgREST `rpc` calls to a function we ask the user to create — **rejected, too much setup**.
- Final approach: use the **Supabase Management API is not viable without OAuth**. We instead use the service-role key with the **PostgREST admin endpoints** that exist for queries on `pg_catalog`-style views via a Postgres connection. Cleanest path: connect with the `postgres` library over the connection string the user pastes (Settings → Database → Connection string). So the Supabase form will ask for **Postgres connection string** (contains password) instead of URL + service-role key. This is the standard way tools like Supabase CLI fix RLS.
- `postgres` (porsager/postgres) works in the Worker runtime.

## Files changed

- new: `src/lib/supabase-scan.functions.ts`, `src/lib/github-scan.functions.ts`, `src/lib/vercel-scan.functions.ts`
- edited: `src/routes/scan.tsx` (forms, real mutations, confirm view)
- new: `src/components/sentinel/ConfirmView.tsx`
- dependency: `bun add postgres zod`
- enable: Lovable Cloud (for the server runtime; no tables created)
