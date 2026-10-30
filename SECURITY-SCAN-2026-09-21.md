# StackShield Security Scan Report

**Date:** 2026-09-21 · **Method:** manual white-box agent scan (Strix CLI couldn't get an agentic LLM backend, so I ran the pentest myself — same recon → exploit-path → validate → report flow)
**Scope:** full codebase — public API routes, webhooks, server functions, auth middleware, crypto, git history
**Verdict:** strong baseline (server-side token validation, AES-256-GCM token encryption, per-endpoint IP limits, admin role gates) — but **1 critical**, **2 high**, **4 medium**, plus low/informational items.

---

## Critical

### C1 · Telegram webhook: unauthenticated account takeover of alert delivery
**File:** `src/routes/api/public/webhooks/telegram.ts`
**Attack:** Anyone can `POST /api/public/webhooks/telegram` with a forged Telegram `update` body:
```json
{"message":{"chat":{"id":123456789,"text":"/start <victim-user-id>"}}}
```
No signature, no secret, no auth — `TELEGRAM_BOT_TOKEN` is only used to *send* replies. The handler verifies the user ID exists, then writes `telegram_chat_id` to that profile via the **service-role admin client**. An attacker points the victim's drift alerts, scan-failure alerts, and Polar billing alerts at the attacker's own chat, then reads findings/alerts about the victim's projects (info disclosure) and can socially-engineer from fake alerts. `update_id` replay also works.

**Fix:** Telegram webhooks can't be HMAC-verified, so gate on a secret only Telegram knows:
1. Set the Telegram webhook URL to include a random secret path segment: `/api/public/webhooks/telegram/<secret-path-segment>` and 404 on mismatch.
2. **Break-glass control:** add `TELEGRAM_LINK_CODE` flow — user gets a one-time random code (stored in DB with expiry) instead of pasting a raw user ID; `/start <code>` links, code consumed on use.
3. Log `chatId` ↔ `userId` changes to the auth log and alert the previous chat on unlink.

---

## High

### H1 · Git history: production secrets committed until 2026-09-17
**File:** `.env` (tracked until commit `bf6f4c4`)
The removed `.env` contained **`GITHUB_CLIENT_SECRET`, `OAUTH_TOKEN_ENCRYPTION_KEY`, `POLAR_ACCESS_TOKEN`, `TURNSTILE_SECRET_KEY`, `POLAR_WEBHOOK_SECRET_SANDBOX`**. The repo is private *today*, but:

- The encryption key for **all provider OAuth tokens at rest** was in history — if the repo ever leaked, or a collaborator/CI token leaked before that date, stored tokens are decryptable.
- The key is `sha256(secret)` with **no salt/KDF** — rotation invalidates all sessions; a leaked `OAUTH_TOKEN_ENCRYPTION_KEY` + DB dump = total token compromise.
- **Rotation status (verified 2026-09-21 by live probing with the historical values):** `GITHUB_CLIENT_SECRET` ✅ dead, `POLAR_ACCESS_TOKEN` ✅ dead, `POLAR_SANDBOX_TOKEN` ✅ dead, `POLAR_WEBHOOK_SECRET_SANDBOX` ✅ dead (forged webhook rejected), `OAUTH_TOKEN_ENCRYPTION_KEY` ✅ rotated by owner (no remote oracle; users with pre-rotation connections must reconnect once). `TURNSTILE_SECRET_KEY` 🔄 rotated 2026-09-21; old secret remains valid during Cloudflare's 2-hour rotation overlap — re-probe must return `invalid-input-secret` to close.
- History rewrite (filter-repo/BFG) is required to scrub; without it, exposure persists at every historical commit hash.

### H2 · `applySupabaseFix` executes client-supplied SQL
**File:** `src/lib/supabase-scan.functions.ts` (`applySupabaseFix`, lines ~505–551)
The dashboard path strips comments and checks non-empty, then runs `data.sql` **verbatim** through the Supabase Management API with the user's own credentials. It's not classic SQLi (no privilege boundary crossed — it's the user's own project and token), but:

- The UI/UX implies "apply this specific fix" — users are tricked into running arbitrary SQL through a trusted surface. A malicious website can drive the logged-in user's browser (CSRF-style, if the TanStack server-function endpoint is CSRF-reachable) to run any SQL in their own project (e.g. grant admin in a shared project, drop data, weaken RLS they meant to strengthen).
- No validation that `projectRef` matches a **registered connection** or that the SQL matches a **known fix option**.
- **Fix:** resolve `findingId + fixOptionId` server-side (like `applyMcpFix` already does) — pass only `finding_id`/`option_id` from the client. If arbitrary SQL must stay, at minimum: validate `projectRef` against `provider_oauth_connections`, and require signed one-time fix tokens issued by the scan that produced the finding.

---

## Medium

### M1 · Email webhook verification fails open
`src/routes/lovable/email/auth/webhook.ts` — if `SEND_EMAIL_HOOK_SECRET` is unset, signature verification is **skipped** ("dev mode"), letting anyone trigger password-reset/magic-link/reauthentication emails to arbitrary addresses from `no-reply@stackshield.org` (spam/phishing via your domain, Resend quota burn). **Fix:** fail closed — 500 when the secret is missing; gate deploy on the env var being present.

### M2 · Cron secret compared non-constant-time + returned in 500 error path
`src/routes/api/public/cron/scan.ts` — `secret !== expectedSecret` is a plain string compare (timing side channel), and `CRON_SECRET not configured` (500) tells an unauthenticated caller the deployment's cron is unconfigured. **Fix:** use `crypto.subtle.timingSafeEqual`-style comparison (or Node `crypto.timingSafeEqual` on SHA-256 digests of both values), and return a generic 401 for "missing" vs "wrong" secret. Same pattern check for `/lovable/email/queue/process` (`token !== supabaseServiceKey`).

### M3 · MCP endpoint: API key accepted via query string
`src/routes/api/mcp.ts` — `?api_key=...` lands in access logs, proxies, browser history, `Referer` headers. The comment says it's for MCP client compatibility, but the risk is real and silent. **Fix:** keep Bearer only; deprecate query-param form with a sunset header, or at minimum reject keys that arrive via query with a logged warning. Also no rate limit on `/api/mcp` (key brute force surface — keys are verified against DB) — add `createIpRateLimitMiddleware("ip:api", ...)`-style guard.

### M4 · No project-ownership scope on GitHub merge/diff/fix actions
`src/lib/github-scan.functions.ts` (`fetchPrDiff`, `mergePr`, `applyGithubFix`) — actions are bounded by the caller's own GitHub token (good), but no validation that `repo`/`prNumber` belongs to a **registered StackShield connection**. A user can merge/close PRs in any repo their token can reach — outside StackShield's intended scope (e.g. an employer's org repo, if a PAT was pasted with broad scopes). **Fix:** verify `owner/repo` exists in `provider_oauth_connections` for the caller before any write action.

---

## Low / Informational

- **Rate limiter fails open by design** (`rate-limit.server.ts`) and is a non-atomic fixed-window counter (burst can slip extra calls). Documented tradeoff — consider making scan-bucket failures fail closed, or move to Durable Objects/Upstash for atomicity.
- **`instantScan`** fetches arbitrary user-supplied URLs server-side (SSRF surface, mitigated by Workers egress + `fetchWithTimeout`; consider blocking `localhost`/private ranges explicitly and capping response size before regexing).
- **`logAuthFailure`** is unauthenticated and attacker-writable — fake failures pollute logs and can implicate arbitrary `userId`s in log entries. Rate-limited per IP; acceptable but log-sink abuse is real.
- **Hardcoded owner-email fallback** in `roles.ts` + `entitlement.ts` — email change on the owner account = automatic Pro/admin (documented mitigation exists; keep the env var authoritative).
- **`vite.config.ts`** hardcodes the Supabase URL + publishable key + Turnstile site key in source (all designed-public values — fine, but they bypass env overrides for Supabase).
- **`logs.json`** (Supabase log export) is untracked but present in the working tree — ensure it never gets committed (it's currently ignored).

---

## What's solid (worth keeping)

- `requireSupabaseAuth` validates tokens against Supabase Auth server-side — not just JWT decoding.
- OAuth tokens encrypted at rest with AES-256-GCM, random IV per token, dedicated key.
- All server functions carry the auth middleware; no client-controlled `userId` in handlers.
- `applyMcpFix` resolves findings/options server-side — the right pattern (H2 should copy it).
- Gallery admin functions all check `isAdmin`; `has_role` EXECUTE revoked from public.
- Polar webhook: Standard Webhooks HMAC verification, multi-secret fallback, DB idempotency with fail-closed on dedupe failure.
- OAuth callback: single-use expiring `state` rows, provider-forgery guard, PKCE verifier consumed server-side.
- Loadtest endpoint: double-gated by `LOADTEST_ENABLED` + header secret, stubbed provider.

---

## Post-fix verification (2026-09-21, after deploy)

- C1 ✅ live: old `/api/public/webhooks/telegram` → 404; wrong-secret path → 404 (secret-path gating active). SQL migration applied.
- M2 ✅ live: cron without secret → generic `401 Unauthorized`.
- Deployment: Guardian-Flow-11-D8449979, commit `5eab7d9`. Webhook re-registered with secret path (`{"ok":true}` from setWebhook).
- Turnstile ⏳: rotation performed, but old secret still returned `invalid-input-response` after re-probe — either within Cloudflare's 2-hour overlap or wrong widget rotated; closure pending a clean re-probe (`invalid-input-secret`).

## Recommended fix order

1. **C1** — Telegram webhook secret path + one-time link codes (fast, high impact).
2. **H1** — rotate all five exposed secrets; BFG/filter-repo to scrub history.
3. **H2** — port `applySupabaseFix` to the server-side `findingId + optionId` pattern.
4. **M1** — fail closed on email webhook secret.
5. **M2/M3** — timing-safe compare, generic 401s, drop query-param keys.
6. **M4** — repo ownership validation on merge/fix actions.
