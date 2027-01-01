# StackShield: legal audit + SEO audit — 2027-01-01

Reports saved in `audit-reports/`:
- `kagi-report.md` / `kagi-report.json` (KagiCyber)
- `prooflight-report.html` / `prooflight-report-fixes.md` (Prooflight)

## 1. The "open-source lawyer" tools

No single match without the video link. These are the closest open-source tools.

| Tool | What it does | Best fit |
| --- | --- | --- |
| **KagiCyber** (`github.com/kvdzidev/kagicyber`) | Legal compliance + security + SEO/GEO. One command, 0–100 score per pillar, 58 jurisdictions, SaaS checklist, penalty amounts. MIT. | Closest match: checks the whole site for legal + security + SEO and gives scores. |
| **Prooflight** (`github.com/mfiler/prooflight`) | Pre-launch check of a site or app source: privacy, cookie consent, consumer law, accessibility, security. Plain report + fix list. Apache-2.0. | Closest for "all the legal things" and gives a fix list. No single score. |
| ClauseKeeper (`mityda/ClauseKeeper`) | Scans privacy/terms/cookie text, 0–100 score, missing clauses. AGPL. | Policy text only. |
| Clause (`HappyHackingSpace/clause`) | AI reviews privacy policy and terms, A–E grade. MIT. | Policy text only. |

Run command:
- `npx --yes kagicyber audit stackshield.org`
- `npx --yes @mfiler/prooflight https://stackshield.org --regions US,EU,UK`

## 2. Results for stackshield.org

### KagiCyber (site type: SaaS, React, Cloudflare; 52 requests)

| Pillar | Score |
| --- | --- |
| Compliance | **85/100** (coverage 82%) |
| Security | **94/100** (grade A) |
| SEO/GEO | **92/100** (coverage 100%) |

Compliance findings:
1. **C-01 FAIL — operator identity.** Email found. Missing a geographic address and a registration or VAT number. (EU e-commerce law; the report notes penalties in some countries.)
2. **EU-A1a PARTIAL — operator name.** No company legal form or sole-trader details found.
3. **SAAS-02 PARTIAL — notice-and-action channel** for illegal content (DSA). Not found on the home or legal pages.
4. **S-A11 PARTIAL — no `security.txt`** (fixed in this pass).
5. Manual: trackers set by JS before consent could not be checked without a real-browser run (`--browser`).

Security (low items):
- CSP uses `'unsafe-inline'` and `'unsafe-eval'` in script-src.
- `localhost:9999` and `localhost:3000` strings in public JS.
- DMARC is `p=none` (reports only, does not block spoofed mail).

SEO/GEO:
- **SEO-14** www.stackshield.org returns 200 with no redirect to apex.
- **SEO-18** HTML 59 KB, first-party JS 646 KB across 30 files.
- **SEO-21** 26 of 27 images have no width/height; none lazy-loaded.
- **GEO-04** Organization schema lacks `sameAs` and address (Instagram `sameAs` added in this pass).

### Prooflight (website, US + EU + UK)

Result: **1 to fix, 6 to review, 5 owner questions, 124 pass.**

Fix:
- **Accessibility (WCAG 2.2 AA).** 3 rules failed on 7 elements across 4 pages: colour contrast (3), visible text not in the accessible name (3), links not distinguishable without colour (1). One FAQ id issue and missing iframe title from a second engine. The FAQ `aria-controls` id bug is fixed in this pass.

Review:
- Privacy policy never uses the words "right to access" (keyword search; may be covered in other words).
- DMARC `p=none`; add `p=quarantine`, then `p=reject` after senders pass.
- Privacy policy has no "how to complain to us" section (UK DUAA 2025, from 19 June 2026).
- Cookie banner cannot be reopened: add a "Cookie settings" footer link (or consent tool button).
- No CAA record on the domain.
- IBM Equal Access found 8 extra failures (faq id, Turnstile iframe title, skip link landmark on some pages).

Owner questions (need a person):
- Cloudflare security headers / trackers.
- Supabase RLS: confirm RLS is on for every public table and view (we cannot see this from outside).
- Publish `/.well-known/security.txt` (added).
- Terms: DMCA agent + repeat-infringer policy if users upload content.
- DKIM selector for the email provider.

## 3. SEO audit: why the site does not show for the brand

Live data from Google Search Console (last 90 days, pulled 2027-01-01):

- Total: **5 clicks, about 300 impressions.** The site is very new: home page first fetched 26 Dec 2026.
- Query `stackshield` shows **`/about` at position 4.8** and `/signup` at 7.9 — not the home page. Google has not yet tied the brand name to the home page.
- `/scan-instant` is **unknown to Google** (never fetched). The 5 new tool pages are also not indexed yet because they are not live.
- Guides: 93 impressions at position 41 for `supabase-rls-not-working`, 23 at 49 for the leaked-keys guide.
- Sitemap: submitted, 0 errors.
- Live robots.txt still starts with the **Cloudflare-managed block**. Googlebot is allowed. Some AI bots are blocked by Cloudflare's block (e.g. Amazonbot, Applebot-Extended, KimiBot); our own allow group for GPTBot, ClaudeBot, PerplexityBot, Google-Extended comes after it.

Why Instagram shows and the site does not: Instagram has high domain authority and a long history; stackshield.org is days old in Google's index and has few external links. Brand searches are the first thing to win, and Google needs clearer signals.

### Done in this pass (on-page)

- Organization schema: added `sameAs` for the Instagram profile.
- Home FAQ answers now always in the HTML (hidden until opened) — better for crawlers and fixes the broken `aria-controls`.
- Footer now links all 5 free tool pages from every page — helps Google find them.
- Added `/.well-known/security.txt`.

### Next steps (by impact)

1. **Push the pending changes** (home URL box, `/scan-instant`, 5 tool pages). Then in GSC → URL Inspection, click **Request indexing** for `/`, `/scan-instant`, `/guides`, and each of the 5 tool pages.
2. **Fix www → apex.** In Cloudflare, add a redirect rule from `www.stackshield.org/*` to `https://stackshield.org/$1` (301). This was flagged by KagiCyber (SEO-14).
3. **Backlinks.** The biggest gap. Ask for links from: your Instagram bio and posts (already used), Dev.to posts, GitHub profile/repo, Product Hunt, relevant directories, Hacker News launches. A few real links matter more than any on-page edit for a new domain.
4. **Turn off the Cloudflare managed robots.txt** under AI Crawl Control, or allow the blocked AI bots, so ChatGPT/Claude/Perplexity can read the site. Googlebot is not affected.
5. **Brand signals.** Make sure every profile (Instagram, Dev.to, GitHub) uses the same name "StackShield" and links to https://stackshield.org. Google already reads the Instagram page; the links tie the entity together.
6. **Request a re-check of the two pages with missing answers.** Add a pricing/compare section and a short "StackShield vs StackShield.io" clarification if searchers confuse the two brands.
7. **Site owner tasks for compliance:**
   - Add the operator legal name and business address to the footer/legal pages. Only you can give these facts.
   - Add a "How to complain to us" section and the words "right to access" to the privacy policy.
   - Add a "Cookie settings" link to the footer (reopens the banner).
   - DNS: change DMARC from `p=none` to `p=quarantine`; add a CAA record (e.g. `0 issue "google.com"` since the cert is Google Trust Services, check Cloudflare first); add DKIM records for your mail sender.
   - Terms: add a DMCA/copyright agent section if users can upload or post content.
8. **Fix accessibility issues** from Prooflight: colour contrast on 3 elements, link styling in text, iframe title on Turnstile, and the 8 IBM Equal Access findings. These are both legal and UX issues.

An automated scan is not legal advice. Have a lawyer review the legal pages.
