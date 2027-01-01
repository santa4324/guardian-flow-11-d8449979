import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { instantScan } from "@/lib/instant-scan.functions";
import type { PassiveScanResult } from "@/lib/passive-scan";
import { fixPromptFor, fixStepsFor } from "@/lib/fix-steps";
import { StackShieldFooter } from "@/components/sentinel/Footer";
import { supabase } from "@/integrations/supabase/client";
import {
  ShieldCheck,
  Search,
  Loader2,
  AlertTriangle,
  XCircle,
  CheckCircle2,
  Zap,
  Globe,
  Eye,
  Wrench,
  ChevronDown,
  Bot,
  Plug,
  Copy,
  Check,
  Lock,
} from "lucide-react";

export const Route = createFileRoute("/scan-instant")({
  validateSearch: (search: Record<string, unknown>): { url?: string } => ({
    url: typeof search.url === "string" && search.url.trim() ? search.url : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Free Instant Security Scan — Check Any URL in Seconds | StackShield" },
      {
        name: "description",
        content:
          "Paste any URL and get a free instant security scan — no login required. Check for leaked API keys, missing security headers, exposed env vars, and misconfigurations in seconds.",
      },
      { property: "og:title", content: "Free Instant Security Scan — StackShield" },
      {
        property: "og:description",
        content:
          "Paste any URL and get a free instant security scan. Check for leaked keys, missing headers, and misconfigurations — no login required.",
      },
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://stackshield.org/scan-instant" },
      { property: "og:site_name", content: "StackShield" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: "Free Instant Security Scan — StackShield" },
      {
        name: "twitter:description",
        content:
          "Check any URL for leaked keys, missing security headers, and misconfigurations — free, no login required.",
      },
    ],
    links: [{ rel: "canonical", href: "https://stackshield.org/scan-instant" }],
    scripts: [
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "WebApplication",
          name: "StackShield Instant Security Scan",
          url: "https://stackshield.org/scan-instant",
          applicationCategory: "SecurityApplication",
          operatingSystem: "Web",
          description:
            "Free instant security scan for any URL. Checks for leaked API keys, missing security headers, and common misconfigurations — no login required.",
          offers: {
            "@type": "Offer",
            price: "0",
            priceCurrency: "USD",
          },
          publisher: { "@type": "Organization", name: "StackShield" },
        }),
      },
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "FAQPage",
          mainEntity: instantScanFaqItems.map(({ q, a }) => ({
            "@type": "Question",
            name: q,
            acceptedAnswer: { "@type": "Answer", text: a },
          })),
        }),
      },
    ],
  }),
  component: InstantScanPage,
});

const instantScanFaqItems = [
  {
    q: "What does the free instant security scan check?",
    a: "The scan reads up to six public pages, every script they load, source maps, common hidden files such as /.env and /.git, security headers, cookies, CORS, email DNS records, domain expiry, and the checks Google and AI crawlers see. It also counts publicly readable Supabase tables, read-only. It does not guess or exploit anything.",
  },
  {
    q: "Do I need an account to run the instant scan?",
    a: "No account is needed to run the scan or see your score. A free account shows the full report, lets you connect Supabase, GitHub and Vercel, run scheduled scans on your schedule, and get Telegram alerts. Fixes are applied only after you approve them.",
  },
  {
    q: "Does the free scan read my database?",
    a: "Only for Supabase apps, and only a count. The scan finds your public project URL and publishable key in your page files, then asks Supabase which tables exist and how many rows an anonymous visitor could see, with zero rows downloaded. It does not show table names unless you connect your project.",
  },
  {
    q: "Is it safe to enter my URL?",
    a: "Yes. StackShield only reads public files over HTTP and sends read-only requests. It never changed anything on your site and does not store scan results for unauthenticated visitors.",
  },
  {
    q: "What should I fix first after the scan?",
    a: "Fix critical and high findings first: rotate any leaked key immediately, then turn on RLS for open tables and add missing security headers. Each finding shows short fix steps, or create a free account to apply the fixes from StackShield.",
  },
];

type ScanResult = PassiveScanResult;

function normalizeUrl(value: string): string {
  const v = value.trim();
  if (!v) return "";
  return /^https?:\/\//i.test(v) ? v : `https://${v}`;
}

function scoreColor(grade: string): string {
  switch (grade) {
    case "A":
      return "bg-emerald-500/15 text-emerald-400 ring-1 ring-emerald-500/30";
    case "B":
      return "bg-teal-500/15 text-teal-300 ring-1 ring-teal-500/30";
    case "C":
      return "bg-amber-500/15 text-amber-400 ring-1 ring-amber-500/30";
    case "D":
      return "bg-orange-500/15 text-orange-400 ring-1 ring-orange-500/30";
    case "F":
      return "bg-red-500/15 text-red-400 ring-1 ring-red-500/30";
    default:
      return "bg-slate-500/15 text-slate-300 ring-1 ring-slate-500/30";
  }
}

function InstantScanPage() {
  const search = Route.useSearch();
  const initialUrl = typeof search.url === "string" ? normalizeUrl(search.url) : "";
  const [url, setUrl] = useState(initialUrl);
  const [result, setResult] = useState<ScanResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const scan = useServerFn(instantScan);
  const autoRan = useRef(false);
  const gateShown = useRef(false);
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [showGate, setShowGate] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSignedIn(Boolean(data.session)));
    const { data } = supabase.auth.onAuthStateChange((_e, session) => setSignedIn(Boolean(session)));
    return () => data.subscription.unsubscribe();
  }, []);

  const runScan = async (raw?: string) => {
    const target = normalizeUrl(raw ?? url);
    if (!target) return;
    setUrl(target);
    setLoading(true);
    setError(null);
    setResult(null);
    gateShown.current = false;
    setShowGate(false);
    try {
      const r = await scan({ data: { url: target } });
      if (r.ok) {
        setResult(r);
      } else {
        setError(r.error);
      }
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Scan failed");
    }
    setLoading(false);
  };

  useEffect(() => {
    if (autoRan.current) return;
    autoRan.current = true;
    if (initialUrl) void runScan(initialUrl);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Anonymous visitors see their score, then a sign-up prompt for the full report.
  useEffect(() => {
    if (!result || result.level === "notPerformed" || signedIn !== false) return;
    if (gateShown.current) return;
    gateShown.current = true;
    setShowGate(true);
  }, [result, signedIn]);

  const copyFixPrompt = async (f: ScanResult["findings"][number]) => {
    const text = fixPromptFor(f);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(f.id);
      window.setTimeout(() => setCopiedId((id) => (id === f.id ? null : id)), 2000);
    } catch {
      // Clipboard may be blocked; the prompt is still visible to select.
    }
  };

  const reportPath = result ? `/scan-instant?url=${encodeURIComponent(result.url)}` : "/scan-instant";
  const signupHref = `/signup?redirect=${encodeURIComponent(reportPath)}`;
  const loginHref = `/login?redirect=${encodeURIComponent(reportPath)}`;

  const severityColor = (s: string) => {
    switch (s) {
      case "critical":
        return "bg-red-500/15 text-red-400 ring-1 ring-red-500/30";
      case "high":
        return "bg-orange-500/15 text-orange-400 ring-1 ring-orange-500/30";
      case "medium":
        return "bg-amber-500/15 text-amber-400 ring-1 ring-amber-500/30";
      case "low":
        return "bg-blue-500/15 text-blue-400 ring-1 ring-blue-500/30";
      default:
        return "bg-slate-500/15 text-slate-300 ring-1 ring-slate-500/30";
    }
  };

  const levelColor = (level: string) => {
    switch (level) {
      case "issues":
        return "text-red-400";
      case "review":
        return "text-amber-400";
      case "notPerformed":
        return "text-slate-300";
      default:
        return "text-emerald-400";
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-background">
      {/* Nav */}
      <nav className="flex items-center justify-between px-6 py-4">
        <Link to="/" className="flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-primary" />
          <span className="text-sm font-semibold">StackShield</span>
        </Link>
        <div className="flex items-center gap-3">
          <Link
            to="/login"
            className="text-sm font-medium text-muted-foreground hover:text-foreground transition-colors"
          >
            Sign in
          </Link>
          <Link
            to="/signup"
            className="rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground"
          >
            Get started
          </Link>
        </div>
      </nav>

      <main className="flex flex-1 flex-col items-center px-4 pb-20">
        {/* Hero */}
        <div className="mt-12 flex flex-col items-center gap-6 text-center sm:mt-20">
          <div className="inline-flex items-center gap-2 rounded-full border border-border/60 bg-surface/40 px-3 py-1 text-xs text-muted-foreground">
            <Globe className="h-3 w-3" /> Free score in seconds · no signup to start
          </div>
          <h1 className="text-3xl font-semibold tracking-tight sm:text-5xl">
            Instant Security Scan
          </h1>
          <p className="max-w-lg text-sm text-muted-foreground">
            Paste any URL. We read the public pages, scripts, hidden files, headers, DNS records and
            Supabase table access — read-only, no signup.
          </p>

          {/* Input */}
          <div className="flex w-full max-w-xl gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && runScan()}
                placeholder="https://example.com"
                className="w-full rounded-lg border border-border/60 bg-surface/40 pl-9 pr-3 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary/50 focus:outline-none"
                disabled={loading}
              />
            </div>
            <button
              onClick={() => runScan()}
              disabled={loading || !url.trim()}
              className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground transition-all hover:translate-y-[-1px] disabled:opacity-50"
            >
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Zap className="h-4 w-4" />}
              Scan
            </button>
          </div>

          <p className="text-[11px] text-muted-foreground">
            Limited to 5 scans per minute. By scanning, you confirm you own this site or have
            permission to scan it.{" "}
            <Link to="/sample-report" className="text-primary hover:underline">
              See a sample report
            </Link>
            .
          </p>
        </div>

        {/* Error */}
        {error && (
          <div className="mt-8 w-full max-w-2xl rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-300">
            {error}
          </div>
        )}

        {/* Redirected to another site or behind a login: nothing was analysed,
            so there is no findings list, coverage list or badge to show. */}
        {result && result.level === "notPerformed" && (
          <div className="mt-10 w-full max-w-3xl">
            <div className="rounded-2xl border border-border/60 bg-surface/40 p-6">
              <p className={`text-sm font-semibold ${levelColor(result.level)}`}>
                {result.levelLabel}
              </p>
              <p className="mt-2 text-sm text-muted-foreground">{result.message}</p>
              <Link
                to="/signup"
                className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground"
              >
                <Zap className="h-3 w-3" /> Create free account
              </Link>
            </div>
          </div>
        )}

        {/* Results */}
        {result && result.level !== "notPerformed" && (
          <div className="mt-10 w-full max-w-3xl space-y-6">
            {/* CTA */}
            {signedIn === true && (
              <div className="rounded-2xl border border-border/60 bg-surface/40 p-6 text-center">
                <Plug className="mx-auto h-6 w-6 text-primary" />
                <p className="mt-2 text-sm font-medium">Want StackShield to fix these for you?</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Connect Supabase, GitHub or Vercel. StackShield prepares each fix and applies it
                  only after you approve.
                </p>
                <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
                  <Link
                    to="/signup"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground"
                  >
                    <Zap className="h-3 w-3" /> Connect your project
                  </Link>
                  <Link
                    to="/pricing"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-border/60 px-4 py-2 text-xs font-semibold text-foreground hover:bg-white/5"
                  >
                    See pricing
                  </Link>
                </div>
              </div>
            )}

            {/* Score, grade and verdict */}
            <div className="rounded-2xl border border-border/60 bg-surface/40 p-6">
              <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-4">
                  <div
                    className={`flex size-20 shrink-0 flex-col items-center justify-center rounded-2xl ${scoreColor(result.grade)}`}
                  >
                    <span className="text-3xl font-semibold leading-none">{result.score}</span>
                    <span className="mt-1 text-[10px] text-muted-foreground">out of 100</span>
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex rounded-lg px-2 py-0.5 text-sm font-bold ${scoreColor(result.grade)}`}
                      >
                        Grade {result.grade}
                      </span>
                      <p className={`text-sm font-semibold ${levelColor(result.level)}`}>
                        {result.verdict}
                      </p>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">{result.levelLabel}</p>
                    <p className="mt-1 truncate font-mono text-[11px] text-muted-foreground">
                      {result.url}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <span className="rounded-full bg-white/5 px-2 py-0.5 text-[11px] font-medium text-muted-foreground ring-1 ring-border/60">
                    {result.summaryLine}
                  </span>
                </div>
              </div>
              {result.badge && (
                <p className="mt-4 inline-flex rounded-full bg-emerald-500/15 px-3 py-1 text-[11px] font-semibold text-emerald-400 ring-1 ring-emerald-500/30">
                  {result.badge.text}
                </p>
              )}
              <div className="flex-1">
                <div className="mt-4 flex flex-wrap gap-3">
                  {result.summary.critical > 0 && (
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${severityColor("critical")}`}
                    >
                      {result.summary.critical} critical
                    </span>
                  )}
                  {result.summary.high > 0 && (
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${severityColor("high")}`}
                    >
                      {result.summary.high} high
                    </span>
                  )}
                  {result.summary.medium > 0 && (
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${severityColor("medium")}`}
                    >
                      {result.summary.medium} medium
                    </span>
                  )}
                  {result.summary.low > 0 && (
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${severityColor("low")}`}
                    >
                      {result.summary.low} low
                    </span>
                  )}
                  {result.summary.info > 0 && (
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${severityColor("info")}`}
                    >
                      {result.summary.info} info
                    </span>
                  )}
                  {result.findings.length === 0 && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-400">
                      <CheckCircle2 className="h-3 w-3" /> No findings in the checks that ran
                    </span>
                  )}
                </div>
              </div>
            </div>

            {signedIn === null && (
              <div className="flex items-center justify-center gap-2 rounded-2xl border border-border/60 bg-surface/40 p-6 text-xs text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" /> Loading your report…
              </div>
            )}

            {signedIn === false && (
              <div className="rounded-2xl border border-primary/30 bg-surface/40 p-6 text-center">
                <Lock className="mx-auto h-6 w-6 text-primary" />
                <p className="mt-2 text-base font-semibold">See the full report</p>
                <p className="mx-auto mt-1 max-w-md text-xs text-muted-foreground">
                  You have your score. Create a free account or log in to see every finding, the fix
                  steps, and a copy-paste fix prompt.
                </p>
                <ul className="mx-auto mt-4 grid max-w-md gap-2 text-left text-xs text-muted-foreground">
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0 text-emerald-400" />
                    Connect your stack: Supabase, GitHub or Vercel.
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0 text-emerald-400" />
                    Run scheduled scans. You choose how often.
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0 text-emerald-400" />
                    Get a message on Telegram when something changes.
                  </li>
                </ul>
                <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
                  <a
                    href={signupHref}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground"
                  >
                    <Zap className="h-3 w-3" /> Create free account
                  </a>
                  <a
                    href={loginHref}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-border/60 px-4 py-2 text-xs font-semibold text-foreground hover:bg-white/5"
                  >
                    Log in
                  </a>
                </div>
                <p className="mt-3 text-[11px] text-muted-foreground">
                  Already have an account? Log in and you will return to this report.
                </p>
              </div>
            )}

            {signedIn === true && (
              <>
            {/* Findings */}
            {result.findings.length > 0 && (
              <div className="rounded-2xl border border-border/60 bg-surface/40">
                <div className="border-b border-border/60 px-5 py-3">
                  <p className="text-sm font-medium">Findings · {result.findings.length}</p>
                </div>
                <div className="divide-y divide-border/40">
                  {result.findings.map((f) => (
                    <div key={f.id} className="flex items-start gap-3 px-5 py-3">
                      <div className="mt-0.5">
                        {f.severity === "critical" ? (
                          <XCircle className="h-4 w-4 text-red-400" />
                        ) : f.severity === "high" ? (
                          <AlertTriangle className="h-4 w-4 text-orange-400" />
                        ) : (
                          <Eye className="h-4 w-4 text-muted-foreground" />
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="text-sm font-medium text-foreground">{f.message}</p>
                          <span
                            className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${severityColor(f.severity)}`}
                          >
                            {f.severity}
                          </span>
                          <span className="rounded-full bg-surface/60 px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                            {f.category}
                          </span>
                          <span className="rounded-full bg-surface/60 px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                            {f.confidence} confidence
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs text-muted-foreground">{f.detail}</p>
                        {f.fileUrl && (
                          <p className="mt-0.5 truncate font-mono text-[10px] text-muted-foreground">
                            {f.fileUrl}
                          </p>
                        )}
                        <details className="group mt-2">
                          <summary className="inline-flex cursor-pointer list-none items-center gap-1 text-xs font-medium text-primary hover:underline">
                            <Wrench className="h-3 w-3" /> How to fix
                            <ChevronDown className="h-3 w-3 transition-transform group-open:rotate-180" />
                          </summary>
                          <ol className="mt-2 list-decimal space-y-1 pl-4 text-xs text-muted-foreground">
                            {fixStepsFor(f).map((step) => (
                              <li key={step}>{step}</li>
                            ))}
                          </ol>
                          <button
                            type="button"
                            onClick={() => copyFixPrompt(f)}
                            className="mt-2 inline-flex items-center gap-1 rounded-md border border-border/60 px-2 py-1 text-[11px] font-medium text-foreground hover:bg-white/5"
                          >
                            {copiedId === f.id ? (
                              <>
                                <Check className="h-3 w-3 text-emerald-400" /> Copied
                              </>
                            ) : (
                              <>
                                <Copy className="h-3 w-3" /> Copy fix prompt for your AI builder
                              </>
                            )}
                          </button>
                        </details>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Search and AI visibility */}
            {result.visibility && (
              <div className="rounded-2xl border border-border/60 bg-surface/40">
                <div className="flex items-center gap-2 border-b border-border/60 px-5 py-3">
                  <Bot className="h-4 w-4 text-muted-foreground" />
                  <p className="text-sm font-medium">Search and AI visibility</p>
                </div>
                <dl className="grid gap-x-6 gap-y-3 px-5 py-4 text-xs sm:grid-cols-2">
                  <div className="flex items-start justify-between gap-3">
                    <dt className="text-muted-foreground">robots.txt</dt>
                    <dd className={result.visibility.robotsTxt ? "text-emerald-400" : "text-amber-400"}>
                      {result.visibility.robotsTxt ? "Found" : "Not found"}
                    </dd>
                  </div>
                  <div className="flex items-start justify-between gap-3">
                    <dt className="text-muted-foreground">sitemap.xml</dt>
                    <dd className={result.visibility.sitemap ? "text-emerald-400" : "text-amber-400"}>
                      {result.visibility.sitemap ? "Found" : "Not found"}
                    </dd>
                  </div>
                  <div className="flex items-start justify-between gap-3">
                    <dt className="text-muted-foreground">Page title</dt>
                    <dd className={result.visibility.title ? "text-emerald-400" : "text-amber-400"}>
                      {result.visibility.title ? "Found" : "Missing"}
                    </dd>
                  </div>
                  <div className="flex items-start justify-between gap-3">
                    <dt className="text-muted-foreground">Meta description</dt>
                    <dd className={result.visibility.description ? "text-emerald-400" : "text-amber-400"}>
                      {result.visibility.description ? "Found" : "Missing"}
                    </dd>
                  </div>
                  <div className="flex items-start justify-between gap-3">
                    <dt className="text-muted-foreground">Search indexing</dt>
                    <dd className={result.visibility.noindex ? "text-red-400" : "text-emerald-400"}>
                      {result.visibility.noindex ? "Blocked with noindex" : "Allowed"}
                    </dd>
                  </div>
                  <div className="flex items-start justify-between gap-3">
                    <dt className="text-muted-foreground">AI crawlers in robots.txt</dt>
                    <dd
                      className={result.visibility.robotsBlocksAi.length ? "text-right text-amber-400" : "text-right text-emerald-400"}
                    >
                      {result.visibility.robotsBlocksAi.length
                        ? result.visibility.robotsBlocksAi.join(", ")
                        : "None blocked"}
                    </dd>
                  </div>
                </dl>
                {result.visibility.robotsBlocksAi.length > 0 && (
                  <p className="px-5 pb-4 text-[11px] text-muted-foreground">
                    Your robots.txt blocks these crawlers. If you host on Cloudflare, turn off the
                    managed robots.txt under AI Crawl Control to allow them.
                  </p>
                )}
              </div>
            )}

            {/* Coverage */}
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-2xl border border-border/60 bg-surface/40">
                <div className="border-b border-border/60 px-5 py-3">
                  <p className="text-sm font-medium">Checked</p>
                </div>
                <ul className="divide-y divide-border/40">
                  {result.checked.map((item) => (
                    <li
                      key={item}
                      className="flex items-start gap-2 px-5 py-2.5 text-xs text-muted-foreground"
                    >
                      <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0 text-emerald-400" />
                      {item}
                    </li>
                  ))}
                </ul>
              </div>
              <div className="rounded-2xl border border-border/60 bg-surface/40">
                <div className="border-b border-border/60 px-5 py-3">
                  <p className="text-sm font-medium">Not checked</p>
                </div>
                <ul className="divide-y divide-border/40">
                  {result.notChecked.map((item) => (
                    <li
                      key={item}
                      className="flex items-start gap-2 px-5 py-2.5 text-xs text-muted-foreground"
                    >
                      <Eye className="mt-0.5 h-3 w-3 shrink-0" />
                      {item}
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            {/* Endpoints referenced (from public files, never requested) */}
            {result.endpoints.length > 0 && (
              <div className="rounded-2xl border border-border/60 bg-surface/40">
                <div className="border-b border-border/60 px-5 py-3">
                  <p className="text-sm font-medium">Endpoints referenced</p>
                </div>
                <ul className="divide-y divide-border/40">
                  {result.endpoints.map((endpoint) => (
                    <li
                      key={endpoint}
                      className="truncate px-5 py-2.5 font-mono text-[11px] text-muted-foreground"
                    >
                      {endpoint}
                    </li>
                  ))}
                </ul>
                <p className="px-5 py-2 text-[11px] text-muted-foreground">
                  Listed from public files. Nothing was requested from them.
                </p>
              </div>
            )}
              </>
            )}

          </div>
        )}

        {/* SEO/AEO content: answer-first explanation and FAQ for crawlers and AI engines */}
        <section className="mt-20 w-full max-w-3xl">
          <h2 className="text-xl font-semibold tracking-tight">What the free scan checks</h2>
          <p className="mt-3 text-sm leading-6 text-muted-foreground">
            Paste any public URL. StackShield reads the files and headers a browser can see and
            reports what an attacker would find before launch.
          </p>
          <ul className="mt-3 grid gap-2 text-sm text-muted-foreground sm:grid-cols-2">
            <li>Leaked API keys and secrets in public files and scripts</li>
            <li>Up to 6 pages, all scripts, and full source maps</li>
            <li>Hidden files: /.env, /.git, API docs, database backups</li>
            <li>Missing security headers, cookie flags, CORS and HTTPS</li>
            <li>Read-only count of Supabase tables open to anonymous readers</li>
            <li>Email DNS records (SPF, DMARC) and domain expiry</li>
            <li>Search and AI visibility: robots.txt, sitemap, noindex, title</li>
            <li>Each finding comes with short fix steps and a score out of 100</li>
          </ul>
          <p className="mt-4 text-sm leading-6 text-muted-foreground">
            Need the full check? A free account scans Supabase, GitHub, and Vercel for broken RLS,
            open CORS, and server-side issues.{" "}
            <Link to="/signup" className="text-primary hover:underline">
              Create a free account
            </Link>
            .
          </p>

          <h2 className="mt-10 text-xl font-semibold tracking-tight">Instant scan FAQ</h2>
          <div className="mt-4 flex flex-col gap-5">
            {instantScanFaqItems.map(({ q, a }) => (
              <div key={q}>
                <h3 className="text-sm font-semibold text-foreground">{q}</h3>
                <p className="mt-1 text-sm leading-6 text-muted-foreground">{a}</p>
              </div>
            ))}
          </div>

          <p className="mt-8 text-sm leading-6 text-muted-foreground">
            Learn more in the{" "}
            <Link to="/guides" className="text-primary hover:underline">
              StackShield security guides
            </Link>{" "}
            or compare{" "}
            <Link to="/pricing" className="text-primary hover:underline">
              plans and pricing
            </Link>
            .
          </p>
        </section>
      </main>

      <StackShieldFooter />

      {/* Sign-up popup for anonymous visitors after a scan */}
      {showGate && result && result.level !== "notPerformed" && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="gate-title"
        >
          <div className="w-full max-w-md rounded-2xl border border-border/60 bg-background p-6 text-center shadow-2xl">
            <Lock className="mx-auto h-6 w-6 text-primary" />
            <h2 id="gate-title" className="mt-2 text-lg font-semibold tracking-tight">
              See the full report
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Your score is ready. Sign up free or log in to see every finding and fix.
            </p>
            <ul className="mx-auto mt-4 grid gap-2 text-left text-xs text-muted-foreground">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0 text-emerald-400" />
                Connect your stack: Supabase, GitHub or Vercel.
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0 text-emerald-400" />
                Run scheduled scans. You choose how often.
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0 text-emerald-400" />
                Get a message on Telegram when something changes.
              </li>
            </ul>
            <div className="mt-5 flex flex-col gap-2">
              <a
                href={signupHref}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground"
              >
                <Zap className="h-4 w-4" /> Create free account
              </a>
              <a
                href={loginHref}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-border/60 px-4 py-2.5 text-sm font-semibold text-foreground hover:bg-white/5"
              >
                Log in
              </a>
              <button
                type="button"
                onClick={() => setShowGate(false)}
                className="mt-1 text-xs text-muted-foreground hover:text-foreground"
              >
                Not now, show my score
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
