# StackShield competitive report — 2027-01-01

Sources checked: shipshield.io, runshipcheck.com, shipsafestack.com,
capleak.vercel.app, stackshield.io, github.com/sgroy10/leaklock (LeakLock), and
our own stackshield.org plus `src/lib/passive-scan.ts`,
`src/routes/scan-instant.tsx`, `src/components/sentinel/Footer.tsx`.

## 1. Who we compete with

| Site | What it does | Price |
| --- | --- | --- |
| shipshield.io | Paste code / GitHub repo / live site. Security + compliance score, verdict (Hold / Fix first / Ready to ship), 19-item launch checklist, fix prompts for AI builders, weekly rescans, MCP for agents, CI/cloud/deps checks | Free / $29 / $99 / Agency |
| runshipcheck.com | URL scan under 5s, no signup. Keys, headers, exposed files, findability (SEO/AI), uptime, SSL/domain expiry, weekly NEW/FIXED diff email, Supabase table anonymous-read check for verified owners | Free / $12 / $29 |
| capleak.vercel.app | URL scan, 37 checks. Leaked keys, open Supabase/GraphQL/Firebase, headers, CORS, cookies, email spoofing, API docs. Score + grade. Full report $12, weekly monitoring | Free score / $12 once / $15 / $39 |
| shipsafestack.com | Directory + scanner. Live app + repo + pull requests. Ranked findings with fixes | Free / $19 / $39 |
| stackshield.io | Same name, different company. 50+ external checks, hourly monitoring, subdomain discovery, active tests after ownership | $29 / $79 / $199 |
| LeakLock (OSS) | Scans live site bundles for 30+ key formats plus unknown-format keys. Marks public-by-design keys safe. Fix prompts, GitHub Action, Vite plugin | Free |

## 2. Where they beat us

### A. The free URL scan is our best asset and nobody can find it

- No link to `/scan-instant` on the homepage, header, or footer. Only the guides
  CTA and the pricing FAQ link to it.
- ShipCheck and stackshield.io put the URL box in the hero and say "free, no
  signup, under 5 seconds".
- Our URL is `/scan-instant`, which is awkward to remember. `/scan` is the
  logged-in app.

### B. No score or grade

- CapLeak shows a security score and letter grade.
- ShipCheck shows `62 /100 C`.
- ShipShield shows security score, compliance score, and a ship verdict.
- We show a label plus counts (critical/high/medium/low). Users cannot compare
  or share a number.

### C. No email capture or lead magnet on the free scan

- ShipCheck shows the worst issue free, then asks for email to unlock the rest
  and the weekly report.
- CapLeak gives the score free, then $12 to unlock all findings.
- We show all findings free and take no email. Good for users, bad for
  conversion. We lose the chance to send a report, a recheck, or a follow-up.

### D. No copy-paste fix prompt for anonymous users

- ShipShield, ShipCheck, CapLeak, and LeakLock all give a prompt the user can
  paste into Lovable, Bolt, Cursor or v0.
- We have real AI fixes, but only after login and connecting a provider. The
  free scan gives findings with no next step.

### E. The promised deep scan is not connected

- The result card says "Verify you own this site to check what a passive scan
  cannot see", and the button goes to `/signup`.
- The code has a TODO: the ownership flow before deep scans is not built.
- CapLeak and ShipCheck do a read-only Supabase table check right after a
  1-minute ownership check. We promise it but do not deliver it.

### F. Fewer URL-only checks

Our free scan checks: headers, secrets in HTML + up to N bundles, source maps
(partial), `/.env`, `/.git/HEAD`, HTTPS redirect, cookies, one CORS probe,
Supabase/Firebase detection (info only).

They also check: multiple pages (ShipShield: up to 10), certificate expiry,
domain expiry (RDAP), DNS/email spoofing (SPF/DMARC), robots/sitemap/noindex
(findability), public API docs/Swagger, backups, storage buckets, open
Supabase tables (row count, no rows read), GraphQL/Firebase public access,
unknown-format keys, and "safe by design" keys marked safe.

### G. No "keep watching" loop on the free scan

- ShipCheck: weekly email of NEW / FIXED / STILL OPEN.
- CapLeak: weekly rescans on Watch plans.
- stackshield.io: hourly scans.
- We have scheduled rescans and Telegram alerts, but only inside a paid
  account. The free URL scan ends when the tab closes.

### H. Brand and proof

- They use hard numbers ("1 in 26 AI-built apps shipped a secret", "3,680 apps
  scanned"). We have a receipt gallery, but it is only in the footer.
- They name Lovable, Bolt, v0, Cursor and Replit in headlines and have a page
  per tool. We name them in body copy and have some guides.
- Our paid plans require a BYOK Ollama key on top of the subscription.
  Competitors charge one flat price. This is friction we should explain better
  or remove.

## 3. Where we are stronger (keep and promote)

- We connect Supabase, GitHub, and Vercel and fix the real project, with
  approval before any change. Most competitors stop at a report and a prompt.
- We apply fixes directly after approval; they ask the user to paste a prompt.
- Scheduled rescans + Telegram alerts + MCP access (Claude Code, Cursor).
- Free plan with unlimited manual scans. Most rivals limit free scans.
- BYOK keeps AI cost and data with the user (good for privacy-minded buyers).
- Honest limits on the free scan ("Nothing was requested from them").

## 4. Fix list for our site (for approval)

### P1 — Make the free scan visible and useful (highest impact)

1. Add "Free scan" to the header nav on the homepage and to the footer.
2. Put a URL input plus "Scan free — no signup" button in the homepage hero.
   On submit, go to `/scan-instant?url=...` and auto-start.
3. Add a 0–100 score, letter grade, and verdict (Ready / Fix first / At risk)
   to `passive-scan` results. Weights: critical 25, high 12, medium 5, low 2.
   Cap the floor at 0 so a few criticals cannot hide others.
4. Add a copy-paste fix prompt per finding for Lovable / Bolt / Cursor / v0
   (never contains the secret). Show the worst one free, rest after signup.
5. Offer an optional email after the scan: "Email me this report + weekly
   recheck of this URL". No hard gate. This is our lead capture.
6. Add a shareable public result URL or badge for the score.

### P2 — Deeper URL-only scan (see section 5)

7. Multi-page: crawl up to 10 same-origin pages (home, login, pricing, app
   routes found in links/sitemap) and scan each.
8. Expand sensitive paths: `/.git/config`, `/.env.local`, `/.env.production`,
   `/config.json`, `/swagger.json`, `/openapi.json`, `/api-docs`, `/backup.zip`,
   plus GraphQL introspection and public storage bucket listing.
9. Supabase read-only table check (verified owners first): detect project URL
   and publishable key, call the PostgREST root to list tables, run a row-count
   query with zero rows returned, flag tables readable by `anon`. This is the
   single biggest URL-only win.
10. Firebase shallow check: Realtime Database `.json?shallow=true` and
    Firestore REST with no auth, report if public.
11. DNS and email from URL only: SPF, DMARC, DKIM presence, CNAME takeover
    hints via DNS-over-HTTPS (free, no key).
12. TLS certificate expiry and issuer (via a public lookup or Cloudflare
    endpoint), plus domain expiry via RDAP.
13. Findability block: robots.txt (and AI bot blocks, like Cloudflare's
    default), sitemap, noindex, title, description, canonical. Cheap to add,
    ties into our SEO work.
14. CORS probe on discovered API routes (OPTIONS/HEAD only, never GET).
15. Key quality: mark anon/publishable keys "safe by design" with a reason,
    and add unknown-format detection (look at how the key is used, like
    LeakLock).

### P3 — Positioning and conversion

16. Add a stats bar with our own numbers from the receipt gallery (scans run,
    critical findings, keys found). Add the 1-in-26 industry stat with a link.
17. Add pages per tool: `/lovable-security-scan`, `/bolt-security-scan`,
    `/v0`, `/cursor`, `/supabase-rls-checker`. They rank for buyer searches.
18. Reword pricing: explain the BYOK trade-off in one clear line, or bundle a
    small AI allowance so the sticker price is final.
19. Wire the ownership flow so "Verify ownership" leads to a real deep check,
    not just signup.
20. Keep the honesty line ("we are not a replacement for a pen test"). It
    differentiates us from hype.

## 5. How to do a deeper scan from just a URL (technical notes)

All of this is passive or read-only and possible from the existing Cloudflare
Worker. It needs a stricter SSRF guard, per-IP rate limits, and a scanner user
agent (`StackShieldScanner/1.0`) so site owners can see us.

- **Crawl**: parse same-origin links from the home page and sitemap, cap at 10
  pages and 2 MB each. Run the existing HTML + header checks per page.
- **Bundles**: scan every same-origin script, including lazy chunks referenced
  inside already-fetched bundles (one level deep), not only `<script src>`.
- **Source maps**: fetch each `.map` where `sourceMappingURL` is present; scan
  all `sourcesContent` for secrets (not just the top page).
- **Secrets**: reuse the current detector, plus unknown-format detection (e.g.
  a string assigned to a header or URL in a fetch call). Mask values before
  sending to the browser; keep only a 6-char preview + hash.
- **Supabase (read-only)**: from the bundle, take the project URL and the
  publishable key. GET `{url}/rest/v1/` returns the OpenAPI table list. Then
  for each public table send `HEAD` with `Prefer: count=exact` (or
  `select=id&limit=0`) and read only the count header. No rows are read. Flag
  tables that return a count above 0 to `anon`. For free scans show "N tables
  may be public"; show table names after ownership proof.
- **Firebase (read-only)**: try `{db}.firebaseio.com/.json?shallow=true` and
  the Firestore REST `documents:list` without a token. Report if data comes
  back; do not download bodies.
- **DNS (no key)**: query `cloudflare-dns.com/dns-query` or
  `dns.google/resolve` for TXT (SPF), `_dmarc` TXT, common DKIM selectors, and
  A/CNAME records. Flag missing SPF/DMARC and dangling CNAMEs.
- **TLS/domain**: use `rdap.org` for domain expiry, and a TLS lookup (crt.sh or
  a small `/ssl` endpoint) for cert expiry. Workers `fetch` cannot read the
  peer cert directly (already noted in the code).
- **Ownership verification**: add a DNS TXT record or a meta tag the owner
  pastes, then unlock named tables, deeper source-map scan and full fix list.
  This matches what CapLeak and ShipCheck do.

## 6. Suggested build order

1. Hero URL box + nav/footer links + auto-start (small, high impact).
2. Score + grade + verdict (small).
3. Copy-paste fix prompt for each finding (medium).
4. Optional email report + weekly recheck (medium, starts the lead list).
5. Multi-page crawl + extra paths + DNS/email + cert/domain checks (medium).
6. Supabase/Firebase read-only public-access check + ownership proof (large,
   biggest differentiator).
7. Tool-specific landing pages + stats bar (medium, helps discovery).
