import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { instantScan } from "@/lib/instant-scan.functions";
import type { PassiveScanResult } from "@/lib/passive-scan";
import { StackShieldFooter } from "@/components/sentinel/Footer";
import {
  ShieldCheck,
  Search,
  Loader2,
  AlertTriangle,
  XCircle,
  CheckCircle2,
  ExternalLink,
  Zap,
  Globe,
  Lock,
  Eye,
} from "lucide-react";

export const Route = createFileRoute("/scan-instant")({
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
    a: "The scan fetches public files from the URL you enter and checks for leaked API keys and secrets, missing security headers, exposed environment files, and common web misconfigurations. It does not guess or exploit anything.",
  },
  {
    q: "Do I need an account to run the instant scan?",
    a: "No. The instant scan runs with no login, limited to 5 scans per minute. A free account unlocks full owner-verified scans of Supabase, GitHub, and Vercel.",
  },
  {
    q: "Why can the free scan not see my database or server code?",
    a: "The free scan only reads public files. Database access rules (RLS), login logic, and server-side code need owner permission, so StackShield asks you to verify ownership with a free account before checking them.",
  },
  {
    q: "Is it safe to enter my URL?",
    a: "Yes. StackShield reads public files over HTTP only. It never requests endpoints or services listed in your public files, and it does not store scan results for unauthenticated visitors.",
  },
  {
    q: "What should I fix first after the scan?",
    a: "Fix critical and high findings first: rotate any leaked key immediately, then add missing security headers. Read the StackShield guides for step-by-step fixes, or create a free account to scan your full stack.",
  },
];

type ScanResult = PassiveScanResult;

function InstantScanPage() {
  const [url, setUrl] = useState("");
  const [result, setResult] = useState<ScanResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const scan = useServerFn(instantScan);

  const handleScan = async () => {
    if (!url.trim()) return;
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const r = await scan({ data: { url: url.trim() } });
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
            <Globe className="h-3 w-3" /> No login required
          </div>
          <h1 className="text-3xl font-semibold tracking-tight sm:text-5xl">
            Instant Security Scan
          </h1>
          <p className="max-w-lg text-sm text-muted-foreground">
            Paste any URL and we'll check for leaked secrets, missing security headers, and common
            misconfigurations — instantly.
          </p>

          {/* Input */}
          <div className="flex w-full max-w-xl gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleScan()}
                placeholder="https://example.com"
                className="w-full rounded-lg border border-border/60 bg-surface/40 pl-9 pr-3 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary/50 focus:outline-none"
                disabled={loading}
              />
            </div>
            <button
              onClick={handleScan}
              disabled={loading || !url.trim()}
              className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground transition-all hover:translate-y-[-1px] disabled:opacity-50"
            >
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Zap className="h-4 w-4" />}
              Scan
            </button>
          </div>

          <p className="text-[11px] text-muted-foreground">
            Limited to 5 scans per minute. For full scans,{" "}
            <Link to="/signup" className="text-primary hover:underline">
              create a free account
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
                <Zap className="h-3 w-3" /> Verify ownership
              </Link>
            </div>
          </div>
        )}

        {/* Results */}
        {result && result.level !== "notPerformed" && (
          <div className="mt-10 w-full max-w-3xl space-y-6">
            {/* Coverage-aware result */}
            <div className="rounded-2xl border border-border/60 bg-surface/40 p-6">
              <div className="min-w-0">
                <p className={`text-sm font-semibold ${levelColor(result.level)}`}>
                  {result.levelLabel}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">{result.summaryLine}</p>
                <p className="mt-1 truncate font-mono text-[11px] text-muted-foreground">
                  {result.url}
                </p>
                {result.badge && (
                  <p className="mt-3 inline-flex rounded-full bg-emerald-500/15 px-3 py-1 text-[11px] font-semibold text-emerald-400 ring-1 ring-emerald-500/30">
                    {result.badge.text}
                  </p>
                )}
              </div>
              <div className="flex-1">
                <div className="mt-3 flex flex-wrap gap-3">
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
                      </div>
                    </div>
                  ))}
                </div>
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

            {/* CTA */}
            {/* TODO(domain-verification): wire the ownership verification flow before offering deep scans. */}
            <div className="rounded-2xl border border-border/60 bg-surface/40 p-6 text-center">
              <Lock className="mx-auto h-6 w-6 text-muted-foreground" />
              <p className="mt-2 text-sm font-medium">
                Verify you own this site to check what a passive scan cannot see.
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Database access rules, login logic, and server-side code need owner permission.
              </p>
              <Link
                to="/signup"
                className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground"
              >
                <Zap className="h-3 w-3" /> Verify ownership
              </Link>
            </div>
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
            <li>Leaked API keys and secrets in public files</li>
            <li>Missing security headers (CSP, HSTS, X-Frame-Options)</li>
            <li>Exposed environment files and source maps</li>
            <li>Cookie and HTTPS misconfigurations</li>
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
    </div>
  );
}
