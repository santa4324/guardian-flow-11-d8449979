import { createFileRoute, Link } from "@tanstack/react-router";
import { motion } from "motion/react";
import logoAsset from "../assets/stackshield-logo.png.asset.json";
import ogImageAsset from "../assets/stackshield-og.jpg.asset.json";
import { getRequestOrigin } from "../lib/origin.functions";

import {
  ShieldCheck,
  ShieldAlert,
  Database,
  Github,
  Cloud,
  KeyRound,
  Terminal,
  Zap,
  ArrowRight,
  CheckCircle2,
  Lock,
  Sparkles,
  Activity,
  GitPullRequest,
  Clock,
} from "lucide-react";

export const Route = createFileRoute("/")({
  head: ({ loaderData }) => ({
    meta: [
      { title: "StackShield — Pre-launch security checks for vibe-coded apps" },
      { name: "description", content: "Pre-launch security checks for vibe-coded apps. Connect Supabase, GitHub, or Vercel to catch leaked keys, broken RLS, and open CORS before shipping." },
      { property: "og:title", content: "StackShield — Pre-launch security checks for vibe-coded apps" },
      { property: "og:description", content: "Catch leaked keys, broken RLS, and open CORS in vibe-coded apps before you ship. Connect Supabase, GitHub, or Vercel." },
      { property: "og:url", content: `${loaderData?.origin ?? ""}/` },
      { property: "og:image", content: `${loaderData?.origin ?? ""}${ogImageAsset.url}` },
      { property: "og:image:width", content: "1383" },
      { property: "og:image:height", content: "564" },
      { property: "og:image:alt", content: "StackShield — Pre-launch security for vibe-coded apps" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:image", content: `${loaderData?.origin ?? ""}${ogImageAsset.url}` },
    ],
    links: [{ rel: "canonical", href: `${loaderData?.origin ?? ""}/` }],
    scripts: [
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "Organization",
          name: "StackShield",
          url: `${loaderData?.origin ?? ""}/`,
          logo: `${loaderData?.origin ?? ""}${logoAsset.url}`,
          contactPoint: [{ "@type": "ContactPoint", email: "contact@stackshield.org", contactType: "customer support" }],
        }),
      },
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "WebSite",
          name: "StackShield",
          url: `${loaderData?.origin ?? ""}/`,
        }),
      },
    ],
  }),
  loader: async () => {
    const origin = await getRequestOrigin();
    return { origin };
  },
  errorComponent: ({ error, reset }: { error: Error; reset: () => void }) => (
    <div className="flex min-h-screen items-center justify-center bg-background px-4 text-foreground">
      <div className="text-center">
        <p className="text-sm text-red-500">Failed to load page: {error.message}</p>
        <button
          onClick={reset}
          className="mt-3 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90"
        >
          Retry
        </button>
      </div>
    </div>
  ),
  notFoundComponent: () => (
    <div className="flex min-h-screen items-center justify-center bg-background px-4 text-foreground">
      <div className="text-center">
        <p className="text-sm">Page not found</p>
      </div>
    </div>
  ),
  component: Landing,
});



function Landing() {
  return (
    <div className="min-h-screen text-foreground">
      <Nav />
      <Hero />
      <Logos />
      <HowItWorks />
      <FixCatalog />
      <Receipts />
      <CTA />
      <Footer />
    </div>
  );
}

/* ---------------- Nav ---------------- */
function Nav() {
  return (
    <header className="sticky top-0 z-30 border-b border-border/60 bg-background/60 backdrop-blur-xl">
      <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-4 sm:px-8">
        <Link to="/" className="flex items-center gap-2.5">
          <div className="relative grid h-8 w-8 place-items-center rounded-lg bg-primary text-primary-foreground">
            <ShieldCheck className="h-4.5 w-4.5" strokeWidth={2.5} />
            <span className="absolute inset-0 rounded-lg ring-1 ring-primary/40" />
          </div>
          <div className="leading-tight">
            <p className="text-sm font-semibold tracking-tight">StackShield</p>
            <p className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground">Pre-launch checkup</p>
          </div>
        </Link>

        <nav className="hidden items-center gap-6 text-sm text-muted-foreground md:flex">
          <a href="#how" className="transition-colors hover:text-foreground">How it works</a>
          <a href="#fixes" className="transition-colors hover:text-foreground">What it fixes</a>
          <a href="#receipts" className="transition-colors hover:text-foreground">Receipts</a>
          <Link to="/pricing" className="transition-colors hover:text-foreground">Pricing</Link>
        </nav>

        <div className="flex items-center gap-3">
          <Link
            to="/receipt-gallery"
            className="inline-flex items-center rounded-lg border border-border px-3 py-2 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            Receipt gallery
          </Link>
          <Link to="/login" className="hidden text-xs text-muted-foreground hover:text-foreground sm:inline">
            Sign in
          </Link>

          <Link
            to="/signup"
            className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3.5 py-2 text-xs font-semibold text-primary-foreground shadow-[0_4px_18px_-6px_oklch(0.85_0.18_165/0.6)] transition-all hover:translate-y-[-1px]"
          >
            <Zap className="h-3.5 w-3.5" />
            Get started
          </Link>
        </div>
      </div>
    </header>
  );
}

/* ---------------- Hero ---------------- */
function Hero() {
  return (
    <section className="relative overflow-hidden">
      <div className="absolute inset-0 grid-bg opacity-40" aria-hidden />
      <div className="pointer-events-none absolute inset-x-0 -top-32 h-[480px] bg-[radial-gradient(ellipse_at_center,oklch(0.85_0.18_165/0.18),transparent_60%)]" aria-hidden />

      <div className="relative mx-auto max-w-7xl px-6 pb-20 pt-20 sm:px-8 sm:pt-28">
        <div className="grid items-center gap-14 lg:grid-cols-[1.05fr_1fr]">
          <div>
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5 }}
              className="mb-5 inline-flex items-center gap-2 rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-[11px] font-medium uppercase tracking-[0.18em] text-primary"
            >
              <Sparkles className="h-3 w-3" />
              Pre-launch security · Built for vibe-coded apps
            </motion.div>

            <motion.h1
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.05 }}
              className="text-5xl font-semibold leading-[1.02] tracking-tight sm:text-6xl"
            >
              Vibe-coded it fast?<br />
              <span className="text-gradient">StackShield checks it before launch.</span>
            </motion.h1>

            <motion.p
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.12 }}
              className="mt-5 max-w-xl text-[16px] leading-relaxed text-muted-foreground"
            >
              StackShield is a pre-launch safety net for apps you've shipped fast with
              vibe-coding tools like Lovable, Bolt, v0, Cursor, or Replit. Connect your
              Supabase, GitHub, or Vercel — one of them or all three — and it runs the
              simple checkups that catch the boring stuff (leaked keys, broken RLS, open
              CORS) before your first real user does. Not a full pentest — just the basics,
              done before you go live.
            </motion.p>

            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.2 }}
              className="mt-8 flex flex-wrap items-center gap-3"
            >
              <Link
                to="/scan"
                className="group inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground shadow-[0_8px_32px_-12px_oklch(0.85_0.18_165/0.6)] transition-all hover:translate-y-[-1px] hover:shadow-[0_12px_36px_-10px_oklch(0.85_0.18_165/0.75)]"
              >
                <Zap className="h-4 w-4" />
                Scan my stack
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
              </Link>
              <a
                href="#how"
                className="inline-flex items-center gap-2 rounded-xl border border-border/60 bg-surface/60 px-5 py-3 text-sm font-semibold text-foreground transition-all hover:bg-surface"
              >
                See how it works
              </a>
            </motion.div>

            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.4 }}
              className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-muted-foreground"
            >
              <span className="inline-flex items-center gap-1.5"><Lock className="h-3.5 w-3.5 text-primary" /> Least-privilege tokens</span>
              <span className="inline-flex items-center gap-1.5"><GitPullRequest className="h-3.5 w-3.5 text-primary" /> PRs, never silent merges</span>
              <span className="inline-flex items-center gap-1.5"><Clock className="h-3.5 w-3.5 text-primary" /> First scan under 90 seconds</span>
            </motion.div>
          </div>

          <HeroTerminal />
        </div>
      </div>
    </section>
  );
}

function HeroTerminal() {
  const lines = [
    { c: "text-muted-foreground", t: "$ stackshield scan --surfaces=supabase" },
    { c: "text-foreground/80",   t: "⚡ [Agent] Authenticating with service role…" },
    { c: "text-foreground/80",   t: "⚡ [Agent] Enumerating public schema (12 tables)" },
    { c: "text-[oklch(0.78_0.22_22)]", t: "🚨 [Alert] 'profiles' has RLS DISABLED" },
    { c: "text-[oklch(0.78_0.22_22)]", t: "🚨 [Alert] 'orders' grants anon SELECT" },
    { c: "text-primary",         t: "🛡️ [Fixed] Added owner-scope policy on profiles" },
    { c: "text-primary",         t: "🛡️ [Fixed] Revoked anon, applied admin-only on orders" },
    { c: "text-primary",         t: "✓ Scan complete — receipt rcpt_8f2a1c4 ready" },
  ];
  return (
    <motion.div
      initial={{ opacity: 0, y: 24, rotateX: 6 }}
      animate={{ opacity: 1, y: 0, rotateX: 0 }}
      transition={{ duration: 0.8, delay: 0.2, ease: [0.22, 1, 0.36, 1] }}
      className="relative"
      style={{ perspective: 1000 }}
    >
      <div className="overflow-hidden rounded-2xl border border-border/60 bg-[oklch(0.13_0.02_260)] shadow-[0_40px_120px_-30px_oklch(0.85_0.18_165/0.35)]">
        <div className="flex items-center justify-between border-b border-border/40 bg-background/40 px-4 py-2.5">
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full bg-[oklch(0.68_0.25_18)]" />
            <span className="h-2.5 w-2.5 rounded-full bg-[oklch(0.82_0.17_75)]" />
            <span className="h-2.5 w-2.5 rounded-full bg-[oklch(0.78_0.18_155)]" />
            <span className="ml-3 flex items-center gap-1.5 font-mono text-[11px] text-muted-foreground">
              <Terminal className="h-3 w-3" />
              stackshield-agent
            </span>
          </div>
          <span className="font-mono text-[10px] uppercase tracking-wider text-primary">live</span>
        </div>
        <div className="p-5 font-mono text-[12.5px] leading-[1.85]">
          {lines.map((l, i) => (
            <motion.div
              key={i}
              initial={{ opacity: 0, x: -6 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.6 + i * 0.12 }}
              className={l.c}
            >
              {l.t}
            </motion.div>
          ))}
          <motion.span
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 2 }}
            className="mt-1 inline-block h-3 w-2 animate-caret bg-primary"
          />
        </div>
      </div>
    </motion.div>
  );
}

/* ---------------- Logos / surfaces strip ---------------- */
function Logos() {
  const items = [
    { icon: Database, label: "Supabase" },
    { icon: Github,   label: "GitHub" },
    { icon: Cloud,    label: "Vercel" },
  ];
  return (
    <section className="border-y border-border/40 bg-surface/30">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-6 px-6 py-6 sm:px-8">
        <p className="text-[11px] font-medium uppercase tracking-[0.2em] text-muted-foreground">Connects to the surfaces you already use</p>
        <div className="flex items-center gap-8">
          {items.map(({ icon: Icon, label }) => (
            <div key={label} className="flex items-center gap-2 text-sm text-foreground/80">
              <Icon className="h-4 w-4" />
              <span className="font-medium tracking-tight">{label}</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ---------------- How it works ---------------- */
function HowItWorks() {
  const steps = [
    { n: "01", icon: Lock,       title: "Connect what you've got",   body: "One surface or all three. Database only? Fine. Just the repo? Also fine. StackShield scopes to what you authorize." },
    { n: "02", icon: Terminal,   title: "Watch the agent work",      body: "A live terminal streams every check, finding, and patch. No mystery. No black box." },
    { n: "03", icon: ShieldCheck,title: "Get a signed receipt",      body: "Every change is atomic, reversible, and recorded. Audit-ready out of the box." },
    { n: "04", icon: CheckCircle2,title: "Verify with your own eyes", body: "Step-by-step instructions to confirm each fix inside Supabase, GitHub, and Vercel — no trust required." },
  ];
  return (
    <section id="how" className="mx-auto max-w-7xl px-6 py-24 sm:px-8">
      <div className="mb-14 max-w-2xl">
        <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-border/60 bg-surface/60 px-3 py-1 text-[11px] font-medium uppercase tracking-[0.16em] text-muted-foreground">
          <Activity className="h-3 w-3 text-primary" /> How it works
        </div>
        <h2 className="text-4xl font-semibold tracking-tight sm:text-5xl">
          Four steps. No surprises.
        </h2>
        <p className="mt-4 text-[15px] leading-relaxed text-muted-foreground">
          StackShield isn't a dashboard you have to learn. It's an agent you turn on, watch, and verify.
        </p>
      </div>

      <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-4">
        {steps.map((s, i) => {
          const Icon = s.icon;
          return (
            <motion.div
              key={s.n}
              initial={{ opacity: 0, y: 18 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "-80px" }}
              transition={{ delay: i * 0.08, duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
              className="group relative overflow-hidden rounded-2xl border border-border/60 bg-surface/60 p-6 backdrop-blur-xl transition-all hover:border-border"
            >
              <div className="absolute -right-12 -top-12 h-32 w-32 rounded-full bg-primary/10 blur-2xl opacity-0 transition-opacity group-hover:opacity-100" />
              <div className="relative">
                <div className="flex items-center justify-between">
                  <div className="grid h-10 w-10 place-items-center rounded-xl bg-background/60 ring-1 ring-border/60">
                    <Icon className="h-4.5 w-4.5 text-primary" />
                  </div>
                  <span className="font-mono text-[11px] text-muted-foreground">{s.n}</span>
                </div>
                <h3 className="mt-5 text-[15px] font-semibold tracking-tight">{s.title}</h3>
                <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">{s.body}</p>
              </div>
            </motion.div>
          );
        })}
      </div>
    </section>
  );
}

/* ---------------- What it fixes ---------------- */
function FixCatalog() {
  const groups = [
    {
      surface: "Supabase",
      icon: Database,
      items: [
        "RLS disabled on user-facing tables",
        "Anon SELECT on PII columns",
        "Missing has_role() admin policies",
        "Public storage buckets",
      ],
    },
    {
      surface: "GitHub",
      icon: Github,
      items: [
        "Hardcoded Stripe / OpenAI / AWS keys",
        "Committed .env files",
        "PRs opened — never silent rewrites",
        "Branch protection misconfigs",
      ],
    },
    {
      surface: "Vercel",
      icon: Cloud,
      items: [
        "Wildcard CORS in vercel.json",
        "Missing CSP / strict-origin headers",
        "Secrets exposed to the client bundle",
        "Stale exposed preview deployments",
      ],
    },
  ];

  return (
    <section id="fixes" className="border-t border-border/40 bg-surface/20">
      <div className="mx-auto max-w-7xl px-6 py-24 sm:px-8">
        <div className="mb-14 max-w-2xl">
          <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-border/60 bg-surface/60 px-3 py-1 text-[11px] font-medium uppercase tracking-[0.16em] text-muted-foreground">
            <ShieldAlert className="h-3 w-3 text-[oklch(0.78_0.22_22)]" /> What it actually catches
          </div>
          <h2 className="text-4xl font-semibold tracking-tight sm:text-5xl">
            The pre-launch checkup vibe-coded apps skip.
          </h2>
          <p className="mt-4 text-[15px] leading-relaxed text-muted-foreground">
            When you build fast with an AI tool, the boring security basics are what get
            missed — RLS left off, an API key pasted into a component, CORS wide open.
            StackShield runs the simple checks before launch so those don't ship with you.
          </p>
        </div>

        <div className="grid gap-5 lg:grid-cols-3">
          {groups.map((g, i) => {
            const Icon = g.icon;
            return (
              <motion.div
                key={g.surface}
                initial={{ opacity: 0, y: 16 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: "-80px" }}
                transition={{ delay: i * 0.08, duration: 0.5 }}
                className="rounded-2xl border border-border/60 bg-surface/60 p-6 backdrop-blur-xl"
              >
                <div className="mb-5 flex items-center gap-3">
                  <div className="grid h-10 w-10 place-items-center rounded-xl bg-background/60 ring-1 ring-border/60">
                    <Icon className="h-4.5 w-4.5 text-primary" />
                  </div>
                  <h3 className="text-[15px] font-semibold tracking-tight">{g.surface}</h3>
                </div>
                <ul className="space-y-2.5">
                  {g.items.map((it) => (
                    <li key={it} className="flex items-start gap-2.5 text-[13.5px] text-foreground/85">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                      {it}
                    </li>
                  ))}
                </ul>
              </motion.div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

/* ---------------- Receipts ---------------- */
function Receipts() {
  return (
    <section id="receipts" className="mx-auto max-w-7xl px-6 py-24 sm:px-8">
      <div className="grid items-center gap-12 lg:grid-cols-2">
        <div>
          <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-border/60 bg-surface/60 px-3 py-1 text-[11px] font-medium uppercase tracking-[0.16em] text-muted-foreground">
            <KeyRound className="h-3 w-3 text-primary" /> Atomic, auditable, reversible
          </div>
          <h2 className="text-4xl font-semibold tracking-tight sm:text-5xl">
            Every change comes with a receipt.
          </h2>
          <p className="mt-4 text-[15px] leading-relaxed text-muted-foreground">
            No silent merges. No mystery diffs. StackShield shows you what it changed,
            why, where, and how to roll back — in plain language.
          </p>

          <ul className="mt-8 space-y-3 text-[14px]">
            {[
              "Before / after state for every fix",
              "Reversible inside a single transaction",
              "Receipt ID you can share with your team",
              "Signed and timestamped for audit trails",
            ].map((t) => (
              <li key={t} className="flex items-center gap-2.5 text-foreground/90">
                <CheckCircle2 className="h-4 w-4 text-primary" /> {t}
              </li>
            ))}
          </ul>
        </div>

        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.6 }}
          className="overflow-hidden rounded-2xl border border-border/60 bg-surface/40 shadow-2xl"
        >
          <div className="flex items-center justify-between border-b border-border/60 px-5 py-3.5">
            <p className="text-sm font-semibold tracking-tight">Remediation Receipt</p>
            <span className="font-mono text-[10px] uppercase tracking-wider text-primary">all resolved</span>
          </div>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border/60 bg-background/30 text-left text-[10.5px] font-medium uppercase tracking-wider text-muted-foreground">
                <th className="px-4 py-2.5">Target</th>
                <th className="px-4 py-2.5">Before</th>
                <th className="px-4 py-2.5">After</th>
              </tr>
            </thead>
            <tbody>
              {[
                { t: "public.profiles", b: "RLS Disabled", a: "RLS Enforced" },
                { t: "public.orders",   b: "Anon SELECT",  a: "Admin Only" },
                { t: "Checkout.tsx",    b: "Key Exposed",  a: "PR Opened" },
                { t: "vercel.json",     b: "CORS: *",      a: "Strict CORS" },
              ].map((r) => (
                <tr key={r.t} className="border-b border-border/40 last:border-0">
                  <td className="px-4 py-3 font-mono text-[12px] text-foreground/90">{r.t}</td>
                  <td className="px-4 py-3">
                    <span className="inline-flex items-center gap-1 rounded-md bg-[oklch(0.68_0.25_18/0.12)] px-2 py-0.5 text-[10.5px] font-semibold text-[oklch(0.78_0.22_22)] ring-1 ring-[oklch(0.68_0.25_18/0.35)]">
                      <ShieldAlert className="h-3 w-3" /> {r.b}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <span className="inline-flex items-center gap-1 rounded-md bg-primary/12 px-2 py-0.5 text-[10.5px] font-semibold text-primary ring-1 ring-primary/35">
                      <ShieldCheck className="h-3 w-3" /> {r.a}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </motion.div>
      </div>
    </section>
  );
}

/* ---------------- CTA ---------------- */
function CTA() {
  return (
    <section className="mx-auto max-w-7xl px-6 pb-24 sm:px-8">
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true }}
        className="relative overflow-hidden rounded-3xl border border-primary/30 bg-gradient-to-br from-primary/10 via-surface/60 to-accent/10 p-10 sm:p-14"
      >
        <div className="absolute -right-20 -top-20 h-80 w-80 rounded-full bg-primary/20 blur-3xl" aria-hidden />
        <div className="relative flex flex-col items-start justify-between gap-8 lg:flex-row lg:items-center">
          <div className="max-w-xl">
            <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">
              Check it before you launch it.
            </h2>
            <p className="mt-3 text-[15px] leading-relaxed text-muted-foreground">
              Run your first pre-launch scan in under two minutes — even if all you've got
              so far is a Supabase project with the RLS toggle still off.
            </p>
          </div>
          <Link
            to="/scan"
            className="group inline-flex shrink-0 items-center gap-2 rounded-xl bg-primary px-6 py-3.5 text-sm font-semibold text-primary-foreground shadow-[0_8px_32px_-12px_oklch(0.85_0.18_165/0.7)] transition-all hover:translate-y-[-1px]"
          >
            <Zap className="h-4 w-4" />
            Start a scan
            <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
          </Link>
        </div>
      </motion.div>
    </section>
  );
}

function Footer() {
  return (
    <footer className="border-t border-border/40">
      <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-3 px-6 py-8 text-xs text-muted-foreground sm:flex-row sm:px-8">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-3.5 w-3.5 text-primary" />
          <span>StackShield · Pre-launch security checkup</span>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Link to="/about" className="hover:text-foreground">About</Link>
          <span className="opacity-40">·</span>
          <Link to="/terms" className="hover:text-foreground">Terms</Link>
          <span className="opacity-40">·</span>
          <Link to="/privacy" className="hover:text-foreground">Privacy</Link>
          <span className="opacity-40">·</span>
          <Link to="/cookies" className="hover:text-foreground">Cookies</Link>
          <span className="opacity-40">·</span>
          <Link to="/contact" className="hover:text-foreground">Contact</Link>
          <span className="opacity-40">·</span>
          <Link to="/pricing" className="hover:text-foreground">Pricing</Link>
          <span className="opacity-40">·</span>
          <Link to="/refund" className="hover:text-foreground">Refund</Link>
          <span className="opacity-40">·</span>
          <Link to="/accessibility" className="hover:text-foreground">Accessibility</Link>
          <span className="opacity-40">·</span>
          <Link to="/receipt-gallery" className="hover:text-foreground">Receipt Gallery</Link>
        </div>
        <span className="font-mono">© {new Date().getFullYear()} StackShield</span>
      </div>
    </footer>
  );
}
