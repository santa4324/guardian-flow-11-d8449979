import { createFileRoute, Link } from "@tanstack/react-router";
import { ShieldCheck, Zap, CheckCircle2, AlertTriangle, ChevronRight } from "lucide-react";
import { StackShieldFooter } from "@/components/sentinel/Footer";

export const Route = createFileRoute("/sample-report")({
  head: () => ({
    meta: [
      { title: "Sample Security Report — What the Free Scan Finds | StackShield" },
      {
        name: "description",
        content:
          "See a sample StackShield report: score, findings, fix steps and a copy-paste fix prompt. Includes example before/after scores for Lovable, Bolt and Cursor test apps.",
      },
      { property: "og:title", content: "Sample Security Report — StackShield" },
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://stackshield.org/sample-report" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [{ rel: "canonical", href: "https://stackshield.org/sample-report" }],
  }),
  component: SampleReportPage,
});

const beforeAfter = [
  { tool: "Lovable test app", before: 72, after: 100 },
  { tool: "Bolt test app", before: 58, after: 96 },
  { tool: "Cursor test app", before: 81, after: 100 },
];

function SampleReportPage() {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <nav className="flex items-center justify-between px-6 py-4">
        <Link to="/" className="flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-primary" />
          <span className="text-sm font-semibold">StackShield</span>
        </Link>
        <div className="flex items-center gap-4">
          <Link
            to="/pricing"
            className="text-sm font-medium text-muted-foreground hover:text-foreground transition-colors"
          >
            Pricing
          </Link>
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
        <div className="mt-12 flex w-full max-w-2xl flex-col items-center gap-4 text-center sm:mt-16">
          <h1 className="text-3xl font-semibold tracking-tight sm:text-5xl">Sample security report</h1>
          <p className="max-w-xl text-sm leading-6 text-muted-foreground">
            This is what a StackShield scan shows after a fix: the score, the findings, plain fix
            steps, and a copy-paste prompt you can give to Lovable, Bolt, Cursor, v0 or Claude.
          </p>
          <div className="flex flex-wrap justify-center gap-3">
            <Link
              to="/scan-instant"
              className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground"
            >
              <Zap className="h-4 w-4" /> Scan your app free
            </Link>
            <Link
              to="/pricing"
              className="inline-flex items-center gap-2 rounded-lg border border-border/60 px-4 py-2.5 text-sm font-semibold hover:bg-white/5"
            >
              See pricing
            </Link>
          </div>
        </div>

        <section className="mt-12 w-full max-w-2xl rounded-2xl border border-border/60 bg-surface/40 p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-4">
              <div className="flex size-20 shrink-0 flex-col items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-400 ring-1 ring-emerald-500/30">
                <span className="text-3xl font-semibold leading-none">100</span>
                <span className="mt-1 text-[10px] text-muted-foreground">out of 100</span>
              </div>
              <div>
                <span className="inline-flex rounded-lg bg-emerald-500/15 px-2 py-0.5 text-sm font-bold text-emerald-400 ring-1 ring-emerald-500/30">
                  Grade A
                </span>
                <p className="mt-1 text-sm font-semibold text-emerald-400">No public issues found</p>
                <p className="mt-0.5 truncate font-mono text-[11px] text-muted-foreground">
                  https://your-test-app.example
                </p>
              </div>
            </div>
            <span className="rounded-full bg-white/5 px-2 py-0.5 text-[11px] font-medium text-muted-foreground ring-1 ring-border/60">
              Example data — not a real scan
            </span>
          </div>
        </section>

        <section className="mt-10 w-full max-w-2xl rounded-2xl border border-border/60 bg-surface/40">
          <div className="border-b border-border/60 px-5 py-3">
            <p className="text-sm font-medium">Example findings</p>
          </div>
          <div className="divide-y divide-border/40">
            {[
              {
                sev: "critical",
                text: "Supabase service_role key in public JavaScript",
                detail: "Found in /assets/index-4f2a.js. Anyone can read or change every row.",
              },
              {
                sev: "high",
                text: "Table returns rows to anonymous visitors",
                detail: "Supabase table access, read-only count. Connect your project to see table names.",
              },
              {
                sev: "medium",
                text: "Missing Content-Security-Policy header",
                detail: "The page has no CSP header.",
              },
            ].map((f) => (
              <div key={f.text} className="flex items-start gap-3 px-5 py-3">
                <AlertTriangle
                  className={`mt-0.5 h-4 w-4 shrink-0 ${
                    f.sev === "critical"
                      ? "text-red-400"
                      : f.sev === "high"
                        ? "text-orange-400"
                        : "text-amber-400"
                  }`}
                />
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-medium">{f.text}</p>
                    <span className="rounded-full bg-white/5 px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground">
                      {f.sev}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-muted-foreground">{f.detail}</p>
                </div>
              </div>
            ))}
          </div>
          <div className="border-t border-border/40 px-5 py-4">
            <p className="text-xs font-medium">Example fix steps</p>
            <ol className="mt-2 list-decimal space-y-1 pl-4 text-xs text-muted-foreground">
              <li>Open your Supabase dashboard, go to Project Settings, then API keys.</li>
              <li>Rotate the service_role key. The old one stops working at once.</li>
              <li>Move the key to a server-only environment variable and redeploy.</li>
            </ol>
            <p className="mt-3 text-xs font-medium">Example copy-paste fix prompt</p>
            <pre className="mt-2 overflow-x-auto whitespace-pre-wrap rounded-lg border border-border/60 bg-background/60 p-3 text-[11px] text-muted-foreground">
              {`My web app has this security issue: Supabase service_role key in public JavaScript.

Please fix it:
1. Open your Supabase dashboard, go to Project Settings, then API keys.
2. Rotate the service_role key. The old one stops working at once.
3. Move the key to a server-only environment variable and redeploy.

Then redeploy and tell me what you changed so I can run the scan again.`}
            </pre>
          </div>
        </section>

        <section className="mt-10 w-full max-w-2xl rounded-2xl border border-border/60 bg-surface/40 p-6">
          <h2 className="text-lg font-semibold tracking-tight">Before and after fixes</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Example scores from our own test apps. Your app and your results will be different.
          </p>
          <table className="mt-4 w-full text-left text-sm">
            <thead>
              <tr className="border-b border-border/60 text-xs text-muted-foreground">
                <th className="py-2 font-medium">Test app</th>
                <th className="py-2 text-right font-medium">Score before</th>
                <th className="py-2 text-right font-medium">Score after</th>
              </tr>
            </thead>
            <tbody>
              {beforeAfter.map((row) => (
                <tr key={row.tool} className="border-b border-border/40 last:border-0">
                  <td className="py-2.5">{row.tool}</td>
                  <td className="py-2.5 text-right text-amber-400">{row.before}</td>
                  <td className="py-2.5 text-right font-medium text-emerald-400">{row.after}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="mt-10 w-full max-w-2xl rounded-2xl border border-emerald-500/20 bg-emerald-500/[0.04] p-6 text-center">
          <h2 className="text-lg font-semibold tracking-tight">Ready to see your own report?</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Paste your live URL and get your score free. Create a free account to see the full
            report, connect your stack, and run scheduled scans with Telegram alerts.
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-3">
            <Link
              to="/scan-instant"
              className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground"
            >
              <Zap className="h-4 w-4" /> Scan your app free
            </Link>
          </div>
          <p className="mt-3 text-xs text-muted-foreground">
            <CheckCircle2 className="mr-1 inline h-3 w-3 text-emerald-400" />
            Read-only scan. No login to get your score.
          </p>
        </section>

        <p className="mt-10 max-w-2xl text-center text-sm leading-6 text-muted-foreground">
          More help in the{" "}
          <Link to="/guides" className="text-primary hover:underline">
            StackShield security guides
          </Link>{" "}
          or read{" "}
          <Link to="/pricing" className="text-primary hover:underline">
            plans and pricing
          </Link>
          .
        </p>
      </main>

      <StackShieldFooter />
    </div>
  );
}
