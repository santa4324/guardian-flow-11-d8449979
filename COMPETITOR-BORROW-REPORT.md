# What competitors do that works — and what StackShield can borrow

Checked on 2027-01-01: shipshield.io, runshipcheck.com, capleak.vercel.app,
shipsafestack.com, plus search results for newer tools (PatchLabs, CheckVibe,
GuardCoding, LaunchGuard, VibeCheck, VibeWrench, AmIHackable, Scanbee,
LockedVibe, ShipWatch, Vibe App Scanner, VibeEval, SupaExplorer, Reeve,
leakcade, securityscanner.dev).

The market is crowded with free URL scanners. The ones getting users win on
lead capture, shareable proof, monitoring and content. StackShield's edge is
still different: it connects the real project and applies approved fixes.

## 1. What is working for them

### A. Free scan as a lead magnet (all of them)

- ShipCheck: free URL scan shows the score and every issue title, then **asks
  for email to unlock full explanations and fix prompts**. Also gives "your
  worst issue's fix shown free".
- CapLeak: free score + one full finding/fix prompt. Full report is a **one-time
  $12** (no subscription). Watch is $15/mo, Unlimited $39/mo.
- ShipShield: free paste-code scanner that runs **in the browser** (nothing
  uploaded), plus a **sample report** link, file upload, and a free account
  with unlimited paste scans.
- Reeve / others: email first, findings after. LaunchGuard: all free, no signup.

**Why it works:** the free scan creates a list of people who already have a
problem. Email is how you get them back.

### B. Copy-paste fix prompts for the AI builder

Every competitor (ShipShield, ShipCheck, CapLeak, ShipSafeStack, LeakLock)
gives a prompt the user can paste into Lovable, Bolt, Cursor, v0 or Claude.
ShipShield and CapLeak also mark the exact file and line.

**Why it works:** the buyer is not a developer. A prompt is the action they can
take. Our scan has plain fix steps, but no prompt to copy.

### C. Monitoring with a weekly diff (ShipCheck, ShipShield, CapLeak Watch)

- ShipCheck: weekly email with **NEW / FIXED / STILL OPEN**, uptime, SSL and
  domain expiry. Paid from $12/mo. Free plan = 1 app manual scans.
- ShipShield: weekly rescans + Slack/email alerts, 7-day trial on Pro.
- CapLeak: weekly rescans on Watch plans, $12 one-time report.

**Why it works:** AI builders redeploy often. The weekly email keeps the
product in front of the user and makes churn harder.

### D. Ownership proof unlocks the deep checks (ShipCheck, CapLeak)

- CapLeak: free score checks public stuff; after a **1-minute ownership check**
  (pasted message or `/.well-known` file) it shows exact private file,
  full source-map scan, and checks again before every rescan.
- ShipCheck: Supabase table check for verified owners after a free account.

**Why it works:** it is safe for the scanner, and it is a natural reason to
create an account.

### E. Sample reports and before/after tables

- ShipShield: sample report, 46-second YouTube walkthrough, 27 checks, "0 lines
  stored".
- CapLeak: tested the same test app on Lovable (83 → 100), Bolt (58 → 92),
  Cursor (77 → 100) before/after fixes. Sample report page.
- ShipCheck: sample terminal log and sample weekly diff on the home page.

**Why it works:** buyers see the output before they scan. It removes doubt.

### F. Honest "use both" positioning

- ShipCheck FAQ: "How is this different from Lovable's built-in security scan
  or Supabase's Security Advisor?" Answer: use those too; we check from outside
  every week.
- CapLeak: same FAQ. ShipShield: "It does not replace a professional review."

**Why it works:** buyers already trust the builder's check. Fighting it loses.
Saying "we see what it cannot" wins.

### G. Tool-specific landing pages and comparisons

- ShipCheck has guides for: Lovable security scan, Bolt app security check, v0,
  Replit, Supabase RLS checker, "is Supabase anon key safe".
- ShipSafeStack has a **directory of 43 tools** with categories and "new this
  week" pages.
- Third-party listicles rank for "best vibe coding security scanner":
  PatchLabs comparison, leakcade "13 tools compared", reeve "scanners
  compared", LaunchScaler, Peekwire, VibeAudits. These pages bring buyers.

**Why it works:** buyers search by tool name and by "best X" before they buy.

### H. Original data as marketing

- ShipCheck stat: "57% of Supabase-backed vibe-coded apps in a public scan of
  3,680 apps served table rows to anonymous requests" (sourced to an
  r/vibecoding write-up).
- An idea page by Oda (Aug 2026) described the play: post the free scanner in
  r/vibecoding, r/lovable, r/nocode, Lovable and Bolt Discords, and publish
  **"I scanned 100 public Lovable apps, here is what I found"** as the launch
  artifact.
- ShipShield has a book (Vibe Coding to Launch) and a monthly
  **"vibe-coded app teardown"** email as a lead magnet.

**Why it works:** one specific number gets shared, cited and linked. A monthly
email gives people a reason to stay subscribed.

### I. Product breadth (what they add to stay relevant)

- ShipShield: browser-side code scan, "ShipShield Build" (AI builds an app),
  trademark checks, GitHub Actions/dependencies/SBOM checks, CMMC/SARIF
  export, MCP for coding agents, agency/white-label plan.
- ShipCheck: uptime checks, SSL/domain expiry warnings, findability checks.
- PatchLabs: CLI + MCP server, free for 5 apps, comparison page.
- CapLeak: scanner user-agent (`CapLeakScanner/0.1`), strict timeouts, no
  private targets, secrets redacted.

## 2. What StackShield already has

- Hero URL box that auto-starts the scan (`/scan-instant?url=...`).
- Score, grade, verdict, severity counts, "How to fix" steps per finding.
- Multi-page crawl, bundles, source maps, hidden files, DNS/SPF/DMARC, domain
  expiry, AI visibility, read-only Supabase table count.
- 5 tool landing pages + 5 guides.
- Real fixes applied after approval (Supabase, GitHub, Vercel) — nobody else
  does this.
- Scheduled rescans + Telegram alerts + MCP (paid).
- Pricing: Free $0, Starter $20/mo, Pro $69/mo; BYOK for AI.

## 3. Gaps and what to borrow (in order)

### P0 — do first (small, high impact)

1. **Optional email after the scan** (no gate). "Email me this report + a weekly
   recheck." Keep all findings free (that is our edge), and store the email +
   URL to send a weekly any-change email. Add a plain "no spam, unsubscribe"
   line.
2. **Copy fix prompt per finding.** Turn `fixStepsFor` into a short prompt with
   a "Copy prompt" button, labelled for Lovable / Bolt / Cursor / v0. Never
   include the secret value.
3. **Sample report page** (`/sample-report`) built from a test app, with a
   before/after table (e.g. Lovable / Bolt / Cursor starter apps: score before
   and after fixes). Link it from the scan page and landing pages.
4. **"Use both" FAQ** on scan page and landing pages: "How is this different
   from Lovable's built-in scan or Supabase Security Advisor?" Answer: use them
   too; we check your live app from outside and fix what it finds.
5. **More tool pages**: Replit, Claude Code, Base44, Windsurf, Firebase Studio.
   Cheap to add with the shared `ToolScanPage`.

### P1 — next (medium)

6. **Ownership check** (meta tag, `/.well-known` file, or DNS TXT). After
   proof: show table names, full source-map scan, and rescan before changes.
   This matches CapLeak and ShipCheck and gives a reason to sign up.
7. **Low-friction paid option**: a one-time report (about $12–$19) or a 7-day
   Pro trial. CapLeak's $12 one-time and ShipCheck's $12/mo are much easier
   "yes" than $20/$69 monthly. Keep subscriptions for fixes and monitoring.
8. **Weekly diff email** for free and paid users: NEW / FIXED / STILL OPEN,
   plus SSL/domain expiry warnings. ShipCheck's main retention hook.
9. **Publish a data study**: passively scan 100–300 public apps built with
   Lovable/Bolt/v0 and publish the stats page ("X% leaked a key, Y% had open
   Supabase tables"). Then post in r/vibecoding, r/lovable, r/nocode,
   r/Supabase, Hacker News and Lovable/Bolt Discords. This is the main way to
   earn backlinks for a new domain.
10. **Get listed** on ShipSafeStack, PatchLabs comparison, leakcade, reeve,
    LaunchScaler and Peekwire lists. Write a comparison page of our own
    ("Best security scanners for vibe-coded apps") and include honest entries.
11. **Scan consent line** under the URL box (like ShipCheck: "I own this site
    or have permission to scan it") and confirm our scanner user-agent is
    clear in logs (we send one — check it is consistent).

### P2 — later

12. **Monthly "vibe-coded app teardown" email** (one real leak, how to spot it,
    the fix prompt) as a lead magnet; include it on the homepage footer.
13. **45-second demo video** on the home page and landing pages.
14. **Programmatic directory pages** like ShipSafeStack (tool directory +
    categories), only if we can keep quality high.
15. **Case studies** from fixes we applied (with user permission), with
    before/after scores. We have receipts in the gallery already.
16. **Trial/refund trust line** near pricing (ShipShield 14-day money-back,
    ShipCheck 14-day refund). Add our refund terms there clearly.

## 4. Suggested order this week

1. Optional email capture + weekly recheck (biggest list-builder gap).
2. Copy fix prompt per finding (biggest conversion gap).
3. Sample report + before/after table (biggest trust gap).
4. "Use both" FAQ + Replit/Claude Code pages (quick SEO wins).
5. Data study plan (needed for backlinks, takes 1–2 days to run and write).

Do not copy: fake urgency, paid backlinks, or bulk identical Reddit replies.
