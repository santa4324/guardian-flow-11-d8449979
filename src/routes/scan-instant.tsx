import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { instantScan } from "@/lib/instant-scan.functions";
import type { PageScanResult } from "@/lib/instant-scan-core";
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
    ],
  }),
  component: InstantScanPage,
});

type ScanResult = PageScanResult & {
  ok: true;
  url: string;
  scannedAt: string;
};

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

  const gradeColor = (g: string) => {
    switch (g) {
      case "A":
        return "text-emerald-400";
      case "B+":
      case "B":
        return "text-sky-400";
      case "C":
        return "text-amber-400";
      case "D":
        return "text-orange-400";
      default:
        return "text-red-400";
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

        {/* Results */}
        {result && (
          <div className="mt-10 w-full max-w-3xl space-y-6">
            {/* Grade card */}
            <div className="flex items-center gap-6 rounded-2xl border border-border/60 bg-surface/40 p-6">
              <div
                className={`flex h-20 w-20 items-center justify-center rounded-2xl border-2 text-3xl font-bold ${gradeColor(result.grade)} border-current/20`}
              >
                {result.grade}
              </div>
              <div className="flex-1">
                <p className="text-sm font-medium text-foreground">
                  Security Grade for{" "}
                  <span className="font-mono text-muted-foreground">{result.url}</span>
                </p>
                <div className="mt-2 flex flex-wrap gap-3">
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
                      <CheckCircle2 className="h-3 w-3" /> No issues found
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
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* CTA */}
            <div className="rounded-2xl border border-border/60 bg-surface/40 p-6 text-center">
              <Lock className="mx-auto h-6 w-6 text-muted-foreground" />
              <p className="mt-2 text-sm font-medium">Want deeper scans?</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Connect Supabase, GitHub, and Vercel for full RLS audits, secret sweeps, and
                AI-powered auto-fixes.
              </p>
              <Link
                to="/signup"
                className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground"
              >
                <Zap className="h-3 w-3" /> Create free account
              </Link>
            </div>
          </div>
        )}
      </main>

      <StackShieldFooter />
    </div>
  );
}
