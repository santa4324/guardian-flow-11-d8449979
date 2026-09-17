/**
 * SEO content registry for StackShield guides.
 *
 * Content model borrowed from Lovable's Discoverability playbook:
 * keyword research -> optimized landing pages -> internal linking.
 *
 * Every guide here targets a query real buyers search before they need
 * StackShield. Add new guides by appending to GUIDES; /guides, /guides/$slug,
 * sitemap.xml and llms.txt all update from this list.
 */

export type GuideSection = {
  heading: string;
  /** Rendered as paragraphs; items starting with "- " become list items. */
  paragraphs: string[];
  /** Optional short list under the section. */
  list?: string[];
};

export type Guide = {
  slug: string;
  /** Target query, e.g. "supabase rls not working". */
  keyword: string;
  title: string;
  /** 150-160 chars. Shown in SERP snippets. */
  description: string;
  /** ISO date, drives sitemap lastmod and <time> display. */
  updated: string;
  /** H1 on the article page. */
  heading: string;
  /** 2-3 sentence answer AI engines can quote directly (AEO). */
  answer: string;
  sections: GuideSection[];
  /** Wrap-up paragraph with a natural CTA into the product. */
  conclusion: string;
};

export const SITE_URL = "https://stackshield.org";

export const GUIDES: Guide[] = [
  {
    slug: "supabase-rls-not-working",
    keyword: "supabase rls not working",
    title: "Supabase RLS Not Working? 7 Causes and How to Fix Each One",
    description:
      "RLS enabled but your table is still exposed? The 7 most common Supabase Row Level Security failures — from policies missing to anon roles granted — and how to fix each one.",
    updated: "2026-09-17",
    heading: "Supabase RLS Not Working? The 7 Causes We See Most",
    answer:
      "If RLS seems 'not working' in Supabase, the table is usually exposed because the policy exists but grants too much, the policy was never created on a table that had RLS force-enabled later, or a service_role key leaked into client code and bypasses RLS entirely. Audit every table with `select * from pg_policies` and test with the anon key, not the dashboard.",
    sections: [
      {
        heading: "1. RLS is enabled but no policies exist",
        paragraphs: [
          "This is the most common cause, and the most surprising: enabling Row Level Security with zero policies blocks access for regular roles — but table owners and the service_role bypass it. If you created the table via the SQL editor while logged in as postgres, your own queries work fine while every anon request is denied (or, worse, an old permissive default is still in place).",
          "Fix: list every policy per table and confirm one exists for each operation you actually need:",
        ],
        list: [
          "select * from pg_policies where schemaname = 'public';",
          "For each public table, verify there is a policy for SELECT/INSERT/UPDATE/DELETE as intended.",
          "If a table should be private, it needs zero public policies — that's valid.",
        ],
      },
      {
        heading: "2. A policy grants more than you think",
        paragraphs: [
          'A single `create policy "public_read" on t for select using (true)` makes the whole table readable by anyone with the anon key. It\'s the fastest way to ship, and the fastest way to leak every row. The same applies to policies written as `using (true)` for writes.',
          "Fix: scope every policy to the requester — `using (auth.uid() = user_id)` — and add `with check` on insert/update so users can't write rows they can't read.",
        ],
      },
      {
        heading: "3. The service_role key is in the client",
        paragraphs: [
          "The service_role key bypasses RLS completely. When it ends up in frontend code — an env var prefixed with VITE_, a hardcoded string, or a Lovable/Bolt/v0-generated client — RLS becomes decoration: every request runs as the service role.",
          "Fix: search the repo for the key pattern, rotate the key in the Supabase dashboard, and keep it server-side only. StackShield's GitHub scan catches this exact pattern, including in code that was never committed to main.",
        ],
      },
      {
        heading: "4. force row level security was never applied",
        paragraphs: [
          "By default, table owners bypass RLS. If rows were written through an owner-role path, an audit can look clean while the table is still wide open to the anon role. This bites especially on tables migrated between projects.",
          "Fix: `alter table t force row level security;` for sensitive tables, then re-test as anon.",
        ],
      },
      {
        heading: "5. Public grants on the table itself",
        paragraphs: [
          "RLS policies and GRANTs are separate layers. If `grant select on t to anon` was run (some AI-generated SQL does this), the policy layer's intent is undermined at the privilege layer.",
          "Fix: `revoke all on t from anon;` unless the table is genuinely public, and let policies govern access.",
        ],
      },
      {
        heading: "6. RLS enabled after the table went live",
        paragraphs: [
          "If RLS was enabled after launch, any cached clients, edge functions, or replicas that read via the old access path may still see data. Also, enabling RLS without immediately adding policies locks out legitimate reads and tempts a fast 'fix': `using (true)`.",
          "Fix: enable RLS and add scoped policies in the same migration; never as a reactive one-liner.",
        ],
      },
      {
        heading: "7. Testing with the wrong role",
        paragraphs: [
          "The Supabase dashboard runs as an elevated role, so 'it works in the dashboard' proves nothing about what the anon key can do. Most teams discover exposure from a user, a scan, or a breach — not from testing.",
          "Fix: test with a real anon request (curl with the publishable key) for every public table, every time you change a policy.",
        ],
      },
    ],
    conclusion:
      "RLS misconfiguration is the #1 finding in vibe-coded apps we scan — usually cause #1 or #3 above. StackShield connects to your Supabase project, audits every table's policies and grants as the anon role, and proposes a scoped fix for each issue for your approval. Run your first scan free.",
  },
  {
    slug: "leaked-api-keys-vibe-coded-app",
    keyword: "leaked api key in code",
    title: "Leaked API Keys in Vibe-Coded Apps: Find and Rotate Them in 15 Minutes",
    description:
      "Vibe-coded fast with Lovable, Bolt, v0 or Cursor? Here's how leaked API keys end up in your repo and client bundle, how to find them, and the rotation steps that actually close the hole.",
    updated: "2026-09-17",
    heading: "Leaked API Keys: Find and Rotate Them in 15 Minutes",
    answer:
      "Leaked API keys in vibe-coded apps usually end up in client-side code through VITE_ env vars, hardcoded strings the AI generated, or committed .env files. Find them with a repo-wide secret scan plus your built client bundle, then rotate every exposed key at the provider and move the value server-side — deleting the file is not enough if it was ever committed.",
    sections: [
      {
        heading: "How keys leak in AI-built apps",
        paragraphs: [
          "Vibe-coding tools optimize for a working demo, and the fastest path to a working demo is putting the key where the code runs: the browser. Three patterns cover most leaks we see:",
        ],
        list: [
          "Secrets in VITE_/NEXT_PUBLIC_ env vars — anything with those prefixes ships to the client bundle.",
          "Hardcoded keys the model wrote inline while wiring a provider (Stripe, OpenAI, Resend, Supabase service_role).",
          "Committed .env files or .env committed before .gitignore existed — history keeps it forever.",
        ],
      },
      {
        heading: "Find exposure in 10 minutes",
        paragraphs: ["Search first, tools second — these catch the obvious stuff:"],
        list: [
          "grep -riE '(sk-[a-zA-Z0-9]{20,}|sbp_[a-zA-Z0-9]{20,}|AIza[a-zA-Z0-9_-]{30,})' --exclude-dir=node_modules .",
          "Check git history, not just HEAD: git log -p -- .env | head.",
          "Build the app and grep the dist/ bundle — what ships is what counts.",
          "Paste your repo URL into GitHub's secret scanning alerts (free for public repos).",
        ],
      },
      {
        heading: "Rotate the right way",
        paragraphs: [
          "Rotation is the part teams skip, and it's the only part that actually closes the hole. For each leaked key:",
        ],
        list: [
          "Revoke/re-issue at the provider dashboard — do not just delete it from the code.",
          "Move the value to a server-only env var (no public prefix) and read it from a server function or edge function.",
          "Check provider logs for foreign usage between leak date and rotation — assume it was used.",
          "If it was committed, treat git history as compromised; rotation (not history rewrite) is the fix.",
        ],
      },
      {
        heading: "Prevent the next one",
        paragraphs: [
          "Add a pre-commit secret scanner (gitleaks is one command), keep every provider call server-side, and re-scan on every deploy — drift happens fast in AI-built apps because features change daily. A scheduled scan that runs without you remembering is worth ten manual greps.",
        ],
      },
    ],
    conclusion:
      "StackShield's GitHub scan sweeps your whole repo and history for live key patterns (OpenAI, Anthropic, Stripe, Supabase, and more), tells you which are still valid, and drafts the server-side fix for your approval. The free plan includes it — run a scan now.",
  },
  {
    slug: "is-my-lovable-app-secure",
    keyword: "is my lovable app secure",
    title: "Is Your Lovable App Secure? The 8-Point Pre-Launch Check",
    description:
      "You shipped with Lovable in a weekend — is it safe for real users? The 8 checks every Lovable-built app should pass before launch, from RLS to leaked keys to open CORS, and how to run them in minutes.",
    updated: "2026-09-17",
    heading: "Is Your Lovable App Secure? The 8-Point Pre-Launch Check",
    answer:
      "A Lovable app is as secure as its Supabase policies, key handling, and deployment config — the things the builder optimizes for speed, not safety. Run 8 checks before launch: RLS on every table, no service_role key in the client, no leaked keys in the repo, scoped CORS, auth redirects on an allowlist, env vars server-side, function auth verified, and an admin-protected dashboard.",
    sections: [
      {
        heading: "Why 'it works' isn't a security check",
        paragraphs: [
          "Lovable (like Bolt, v0, and Replit) is built to get you from idea to working app fast. Security is a different axis: the app can work perfectly for you and still be wide open to a stranger with the anon key. The failure modes are consistent enough to checklist — here are the 8 we check on every scan.",
        ],
      },
      {
        heading: "The 8 checks",
        paragraphs: ["Run these before your first real user:"],
        list: [
          "1. RLS enabled and scoped on every Supabase table — no using(true) policies on private data.",
          "2. No service_role key anywhere client-side — VITE_ vars, hardcoded strings, or .env committed.",
          "3. No live API keys in the repo or the built bundle.",
          "4. CORS scoped to your domain — Access-Control-Allow-Origin: * on an authenticated API is a data leak.",
          "5. Auth redirect URLs allowlisted in Supabase — an open redirect config lets attackers intercept recovery links.",
          "6. Env vars server-side only; anything the browser can read, attackers can read.",
          "7. Edge/server functions verify the JWT and check the caller's role — not just that a request arrived.",
          "8. Admin/dashboard routes gated by server-side role checks, not just a hidden link.",
        ],
      },
      {
        heading: "How long does this take manually?",
        paragraphs: [
          "An experienced engineer familiar with Supabase needs 2-4 hours for a small app. The bottleneck is not knowledge — it's remembering every surface and re-checking after every feature ships. That's why checks drift: you pass all 8 at launch, then a sprint later a new table ships with RLS off.",
        ],
      },
      {
        heading: "The automated path",
        paragraphs: [
          "StackShield was built for exactly this list. Connect Supabase, GitHub, and Vercel, and a scan runs all 8 checks in minutes, ranks findings by severity, and drafts the fix for each — you approve what gets applied. Scheduled rescans catch the drift that a one-time checklist can't.",
        ],
      },
    ],
    conclusion:
      "The free plan runs the full 8-point check with no credit card. Connect your project and see what a scan finds before your users do.",
  },
  {
    slug: "supabase-security-checklist",
    keyword: "supabase security checklist",
    title: "The Supabase Security Checklist for Production Apps (2026)",
    description:
      "Shipping a Supabase app to production? This checklist covers RLS policies, key scoping, auth config, network restrictions, and the settings that matter — ordered by what actually gets exploited.",
    updated: "2026-09-17",
    heading: "The Supabase Security Checklist for Production Apps (2026)",
    answer:
      "A production Supabase checklist, in exploit order: enable and force RLS on every public table with per-user scoped policies; keep the service_role key server-side; verify auth redirect URLs and rate limits; scope CORS; disable anonymous sign-ups unless needed; and audit pg_policies monthly. Most breaches come from the first two items.",
    sections: [
      {
        heading: "Tier 1 — gets exploited (do first)",
        paragraphs: ["These are the misconfigurations we find in the wild:"],
        list: [
          "RLS enabled on every table in public schema; force RLS on sensitive tables.",
          "Policies scoped with auth.uid() / auth.jwt() — no using(true) on private data.",
          "service_role key only in server-side env vars; rotated if it ever appeared client-side.",
          "anon/publishable key treated as public — design policies assuming anyone holds it.",
        ],
      },
      {
        heading: "Tier 2 — auth configuration",
        paragraphs: ["The settings most teams never open:"],
        list: [
          "Site URL and redirect URLs allowlisted in Auth settings — no wildcards.",
          "Email confirmations enabled; anonymous sign-ins disabled unless the product needs them.",
          "Rate limits and captcha on auth endpoints for public launches.",
          "JWT expiry kept short; refresh token rotation on.",
        ],
      },
      {
        heading: "Tier 3 — network and ops",
        paragraphs: ["Harder to exploit, cheaper to fix now:"],
        list: [
          "CORS on any custom API scoped to your domains.",
          "Network restrictions / IP allowlists if your database allows it.",
          "Backups verified by actually restoring one.",
          "A monthly audit: select * from pg_policies — diff it against what you expect.",
        ],
      },
      {
        heading: "Make it repeatable",
        paragraphs: [
          "A checklist you run once decays. The projects that stay safe treat this as a recurring scan, not a launch task — every new table, function, and key is a fresh chance to regress. Automate the sweep, review the findings, approve the fixes.",
        ],
      },
    ],
    conclusion:
      "StackShield automates Tier 1 and Tier 2 checks against your live project and re-runs them on a schedule. The Production Readiness PDF (Starter and Pro) covers the rest with your team. Start free.",
  },
  {
    slug: "vibe-coding-security-risks",
    keyword: "vibe coding security risks",
    title: "Vibe Coding Security Risks: What Actually Goes Wrong (With Fixes)",
    description:
      "Vibe coding gets you to launch fast — and leaves consistent security gaps. We analyzed the patterns: leaked keys, broken RLS, open CORS, exposed env vars. Here's what goes wrong and how to fix each.",
    updated: "2026-09-17",
    heading: "Vibe Coding Security Risks: What Actually Goes Wrong",
    answer:
      "The real security risks of vibe coding are concentration, not exoticness: leaked API keys in client code, Row Level Security disabled or too permissive, open CORS on authenticated endpoints, and secrets in frontend env vars. They're common because the tools optimize for a working demo, and they're all fixable with scoped policies, server-side keys, and scheduled scans.",
    sections: [
      {
        heading: "Risk 1: Leaked API keys",
        paragraphs: [
          "The model wires a provider, the key lands in a client env var or a hardcoded string, and it ships in the bundle. Anyone who views-source owns your OpenAI/Stripe/Resend bill. This is the most frequent critical finding in vibe-coded repos.",
        ],
      },
      {
        heading: "Risk 2: Broken Row Level Security",
        paragraphs: [
          "RLS is either never enabled (the AI writes client queries that need it off) or enabled with using(true) policies that make it theater. Either way, the anon key reads and writes anything. We cover the seven failure modes in detail in our RLS guide.",
        ],
      },
      {
        heading: "Risk 3: Open CORS on authenticated APIs",
        paragraphs: [
          "Access-Control-Allow-Origin: * feels harmless — until the endpoint returns user data and any website can read responses with a victim's session cookie. Scope it to your domain; it's a two-line fix.",
        ],
      },
      {
        heading: "Risk 4: Secrets in frontend env vars",
        paragraphs: [
          "VITE_ and NEXT_PUBLIC_ prefixes mean 'ship this to every visitor.' The fix is architectural: anything sensitive moves behind a server function. If the browser can read it, assume attackers can.",
        ],
      },
      {
        heading: "Why these patterns repeat",
        paragraphs: [
          "None of this is the builder's fault — the tools are optimized for speed-to-demo, and security review isn't part of the demo. The pattern that fixes it: automated scanning on every change, human-approved fixes, scheduled rescans for drift. Security that doesn't depend on remembering.",
        ],
      },
    ],
    conclusion:
      "StackShield scans for exactly these four risks across Supabase, GitHub, and Vercel, then drafts the fixes for your approval. See what it finds in your app — the first scan is free.",
  },
];

export function getGuide(slug: string): Guide | undefined {
  return GUIDES.find((g) => g.slug === slug);
}
