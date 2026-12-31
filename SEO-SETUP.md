# StackShield SEO/GEO Setup — GSC MCP + OpenSEO + GEO Skill

Three free plugins turn Claude Code into an SEO team for stackshield.org.
This file documents what's installed, the one-time credentials you still need
to add, and the copy-paste prompts that do the work.

## What's already installed (no action needed)

| Plugin | Where | Purpose |
| --- | --- | --- |
| GSC MCP | `.mcp.json` → `gsc` server | Reads Google Search Console: striking-distance keywords (positions 4–20), CTR opportunities, query/page analysis |
| OpenSEO MCP | `.mcp.json` → `openseo` server | Keyword research, live SERPs, backlinks, competitor analysis, rank tracking (open-source Ahrefs/Semrush alternative) |
| OpenSEO skills | `.agents/skills/` (`seo-audit`, `keyword-research`, `link-prospecting`, `competitor-analysis`, `seo-report`, `ai-visibility-audit`, `seo-project-setup`, and 5 more) | The 12 workflow skills from `github.com/every-app/open-seo` (`plugins/openseo/skills`). They guide an agent through the OpenSEO MCP tools. |
| GEO Optimizer skill | `.agents/skills/seo-geo/` | Princeton GEO methods, schema templates, AI-bot audits, platform playbooks for ChatGPT/Perplexity/AI Overviews |

Restart Claude Code (or run `/mcp`) after adding `.mcp.json` so the servers load.

## One-time setup (credentials only you can create)

### 1. GSC MCP — Google service account

1. Go to https://console.cloud.google.com → create (or pick) a project.
2. **APIs & Services → Library** → enable **Search Console API**.
3. **APIs & Services → Credentials → Create Credentials → Service account**.
4. Create a **JSON key** for it — the `.json` file downloads automatically.
5. Save it as `.secrets/gsc-service-account.json` (this path is already in
   `.mcp.json` and `.secrets/` is gitignored — never commit it).
6. Open https://search.google.com/search-console → your `stackshield.org`
   property → **Settings → Users and permissions → Add user** → paste the
   service account email (`something@your-project.iam.gserviceaccount.com`)
   with **Owner** (or Full) permission.

### 2. OpenSEO MCP — OAuth on first use

- Hosted endpoint `https://app.openseo.so/mcp` is already configured.
- First time you call an OpenSEO tool, a browser login flow opens.
  Approve it once and you're connected. (Optional: a DataForSEO API key
  unlocks deeper data — see OpenSEO's docs. Search Console tools are free.)
- Alternative without OAuth: create an API key in OpenSEO → Settings →
  API keys, then re-add the server with:
  `claude mcp add --transport http --scope user openseo https://app.openseo.so/mcp --header "Authorization: Bearer oseo_YOUR_KEY"`

### 3. GEO skill — nothing needed

Already usable. It ships helper scripts under `.agents/skills/seo-geo/scripts/`
(no API key needed for the audit script).

## On-page fixes applied in this session

- `__root.tsx`: og:image/twitter:image pointed at a dead Lovable R2 URL →
  now the self-hosted `https://stackshield.org/og-image.png` (+ width/height/alt).
- `robots.txt`: rewritten to explicitly allow the AI crawlers
  (GPTBot, OAI-SearchBot, ClaudeBot, PerplexityBot, Google-Extended, CCBot…)
  while blocking `/api/*`, billing, settings, scan, and password reset pages.
  **This is the single highest-impact GEO change — AI engines can't cite you
  if their bots are blocked.**
- `sitemap.xml`: added `/scan-instant` (priority 0.9) and `/receipt-gallery`,
  refreshed `lastmod` to today.
- `scan-instant.tsx`: added the missing canonical, full OG/Twitter tags, and a
  `WebApplication` JSON-LD block with a free offer — makes the free scan tool
  eligible for rich results and easily quotable by AI engines.
- `llms.txt`: added the two missing public pages so LLM crawlers see the full site.

## On-page fixes applied (OpenSEO pass, 2027-01-01)

- `pricing.tsx`: keyword-led title and description; added `Product` schema with
  all three tier `Offer`s, `FAQPage` schema, and a visible 5-question Pricing FAQ
  with internal links to `/scan-instant` and `/guides`.
- `scan-instant.tsx`: added `FAQPage` schema, a visible "What the free scan
  checks" block and FAQ section, plus internal links to `/signup`, `/guides`,
  and `/pricing`.
- `guides.index.tsx`: title now names the topics (RLS, leaked keys); added
  `ItemList` schema; CTA now links to `/scan-instant`.
- `guides.$slug.tsx`: added `BreadcrumbList` schema; CTA now links to
  `/scan-instant`.
- `sitemap.xml`: refreshed `lastmod` for the changed pages.
- Customer-growth tool research and setup steps: see `CUSTOMER-GROWTH-TOOLS.md`.

## Copy-paste prompts (the actual work)

Run these after the credentials are in place. They're ordered as a monthly loop.

### Weekly — GSC striking-distance sweep

```
Use the gsc MCP server on site "sc-domain:stackshield.org" for the last 90 days.
Find keywords where we rank position 4–20 with at least 100 impressions
(search_analytics with dimensions "query,page" and detectQuickWins true).
For each, fetch the live page, compare it against the current top-3 results,
and give me a prioritized list: page → target keyword → specific on-page change
(title, H1, intro paragraph, missing section, schema). Then apply the fixes
that are pure content edits and open a commit with the rest.
```

### Monthly — OpenSEO competitor + keyword loop

```
Using the openseo MCP server:
1. Get a domain overview for stackshield.org and for vibe-codechecker.com,
   ai-code-audit.com, and any other competitor you find ranking for
   "vibe code security" terms.
2. Pull the keywords those domains rank for that we don't.
3. Research keyword ideas around "lovable app security", "supabase RLS",
   "leaked api keys", "vibe coding security risks" with volume and difficulty.
4. Save the best 20 opportunities back to my OpenSEO project.
5. Check our backlink overview and list 10 realistic link prospects.
```

### Monthly — GEO audit (uses the installed skill)

```
Run the seo-geo skill workflow against https://stackshield.org:
1. Audit with scripts/seo_audit.py and verify AI-bot access in robots.txt.
2. Check which of our guides AI engines would quote: does each have an
   answer-first block, statistics, and citations?
3. Validate our JSON-LD (Organization, WebSite, SoftwareApplication, FAQPage)
   and flag any page missing schema.
4. Test 10 buyer-intent queries ("is my lovable app secure", "supabase rls
   not working", "scan vercel for leaked keys") in ChatGPT/Perplexity and
   report whether StackShield is cited vs competitors.
5. Produce the prioritized SEO/GEO report per the skill's report format.
```

### Whenever content changes — schema & index check

```
1. Validate https://stackshield.org and /scan-instant in Google's Rich
   Results Test and validator.schema.org.
2. Confirm the updated robots.txt and sitemap.xml are live.
3. Use gsc URL inspection on changed pages and request reindexing if stale.
```

## Notes

- Never commit `.secrets/` — it's gitignored; GSC keys grant read access to
  all your Search Console data.
- If an MCP tool errors with "project not found", ask the agent to list
  OpenSEO projects first and use the returned project ID.
- Cloudflare edge: `/api/*` POSTs must never be challenged/blocked (see
  AGENTS.md) — that matters for our own webhooks, and the new robots.txt
  only governs crawlers, so it doesn't affect edge rules.
