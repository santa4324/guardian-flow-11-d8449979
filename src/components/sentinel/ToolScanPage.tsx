import { Link, useNavigate } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { ShieldCheck, Zap, Globe, ArrowRight, CheckCircle2 } from "lucide-react";
import { StackShieldFooter } from "./Footer";

export type ToolScanFaq = { q: string; a: string };

export type ToolScanPageProps = {
  tool: string;
  title: string;
  heading: string;
  intro: string;
  checks: string[];
  faq: ToolScanFaq[];
};

export function ToolScanPage({
  tool,
  title,
  heading,
  intro,
  checks,
  faq,
}: ToolScanPageProps) {
  const navigate = useNavigate();
  const [url, setUrl] = useState("");

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const v = url.trim();
    if (!v) return;
    const target = /^https?:\/\//i.test(v) ? v : `https://${v}`;
    navigate({ to: "/scan-instant", search: { url: target } });
  };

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
        <div className="mt-12 flex w-full max-w-2xl flex-col items-center gap-5 text-center sm:mt-16">
          <div className="inline-flex items-center gap-2 rounded-full border border-border/60 bg-surface/40 px-3 py-1 text-xs text-muted-foreground">
            <Globe className="h-3 w-3" /> {tool} security scan · free, no signup
          </div>
          <h1 className="text-3xl font-semibold tracking-tight sm:text-5xl">{heading}</h1>
          <p className="max-w-xl text-sm leading-6 text-muted-foreground">{intro}</p>

          <form onSubmit={submit} className="flex w-full max-w-xl flex-col gap-2 sm:flex-row">
            <div className="relative flex-1">
              <Globe className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://your-app.com"
                aria-label="Your app URL"
                className="w-full rounded-lg border border-border/60 bg-surface/40 py-3 pl-9 pr-3 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary/50 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={!url.trim()}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground transition-all hover:translate-y-[-1px] disabled:opacity-50"
            >
              <Zap className="h-4 w-4" /> Scan free
            </button>
          </form>
          <p className="text-[11px] text-muted-foreground">
            Read-only. Up to 6 pages, all scripts, hidden files, headers, DNS, and a score out of
            100. No signup for your score.{" "}
            <Link to="/sample-report" className="text-primary hover:underline">
              See a sample report
            </Link>
            .
          </p>
        </div>

        <section className="mt-16 w-full max-w-2xl">
          <h2 className="text-xl font-semibold tracking-tight">What we check for {tool} apps</h2>
          <ul className="mt-4 grid gap-3 sm:grid-cols-2">
            {checks.map((item) => (
              <li key={item} className="flex items-start gap-2 text-sm text-muted-foreground">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                {item}
              </li>
            ))}
          </ul>
        </section>

        <section className="mt-14 w-full max-w-2xl">
          <h2 className="text-xl font-semibold tracking-tight">Questions</h2>
          <div className="mt-4 flex flex-col gap-5">
            {faq.map(({ q, a }) => (
              <div key={q}>
                <h3 className="text-sm font-semibold text-foreground">{q}</h3>
                <p className="mt-1 text-sm leading-6 text-muted-foreground">{a}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="mt-14 w-full max-w-2xl rounded-2xl border border-border/60 bg-surface/40 p-6 text-center">
          <p className="text-sm font-medium">
            Found something? Let StackShield prepare the fix.
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Connect Supabase, GitHub or Vercel. You approve every change before it is applied.
          </p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
            <Link
              to="/signup"
              className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground"
            >
              Get started <ArrowRight className="h-3 w-3" />
            </Link>
            <Link
              to="/guides"
              className="inline-flex items-center gap-1.5 rounded-lg border border-border/60 px-4 py-2 text-xs font-semibold hover:bg-white/5"
            >
              Read the guides
            </Link>
          </div>
        </section>

        <p className="mt-10 max-w-2xl text-center text-sm leading-6 text-muted-foreground">
          More help in the{" "}
          <Link to="/guides" className="text-primary hover:underline">
            StackShield security guides
          </Link>{" "}
          or compare{" "}
          <Link to="/pricing" className="text-primary hover:underline">
            plans and pricing
          </Link>
          .
        </p>
        <p className="sr-only">{title}</p>
      </main>

      <StackShieldFooter />
    </div>
  );
}
