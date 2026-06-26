import { createFileRoute, Link } from "@tanstack/react-router";
import { Check, ShieldCheck } from "lucide-react";
import { SentinelFooter } from "@/components/sentinel/Footer";

export const Route = createFileRoute("/pricing")({
  head: () => ({ meta: [{ title: "Pricing — Sentinel" }] }),
  component: PricingPage,
});

const TIERS = [
  {
    name: "Free",
    price: "$0",
    cadence: "forever",
    limit: "1 connected project",
    bullets: [
      "Scan Supabase, GitHub, Vercel",
      "Auto-fix via your own AI key (BYOK)",
      "Manual scans",
    ],
    cta: "Start free",
  },
  {
    name: "Starter",
    price: "$19",
    cadence: "/mo",
    limit: "Up to 3 connected projects",
    bullets: [
      "Everything in Free",
      "Auto-fix via BYOK",
      "Manual re-scan ('Scan now')",
    ],
    cta: "Upgrade",
  },
  {
    name: "Pro",
    price: "$69",
    cadence: "/mo",
    limit: "Unlimited projects",
    bullets: [
      "Continuous scanning on every GitHub push",
      "Auto-fix via BYOK",
      "Priority fix queue",
    ],
    cta: "Upgrade",
    highlight: true,
  },
  {
    name: "Team / Agency",
    price: "$179",
    cadence: "/mo",
    limit: "Unlimited projects · multi-seat",
    bullets: [
      "Everything in Pro",
      "Invite teammates (Owner / Member)",
      "White-label PDF scan reports",
    ],
    cta: "Upgrade",
  },
];

function PricingPage() {
  return (
    <div className="flex min-h-screen flex-col bg-zinc-950 text-zinc-100">
      <header className="border-b border-white/5 px-6 py-4">
        <div className="mx-auto flex max-w-6xl items-center justify-between">
          <Link to="/" className="flex items-center gap-2 text-sm text-zinc-300 hover:text-white">
            <ShieldCheck className="h-4 w-4 text-emerald-400" /> SENTINEL
          </Link>
          <div className="flex items-center gap-4 text-sm text-zinc-400">
            <Link to="/login" className="hover:text-white">Sign in</Link>
            <Link
              to="/signup"
              className="rounded-md bg-emerald-500 px-3 py-1.5 text-emerald-950 hover:bg-emerald-400"
            >
              Get started
            </Link>
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-16">
        <h1 className="text-center text-4xl font-semibold tracking-tight">Pricing</h1>
        <p className="mx-auto mt-3 max-w-2xl text-center text-sm text-zinc-400">
          All plans require your own AI provider API key (Anthropic or OpenAI). Sentinel does not
          include AI usage costs in any plan.
        </p>

        <div className="mt-12 grid gap-5 md:grid-cols-2 lg:grid-cols-4">
          {TIERS.map((t) => (
            <div
              key={t.name}
              className={
                "flex flex-col rounded-xl border bg-zinc-900/40 p-6 " +
                (t.highlight ? "border-emerald-400/40 ring-1 ring-emerald-400/20" : "border-white/10")
              }
            >
              <div className="text-sm font-semibold text-zinc-200">{t.name}</div>
              <div className="mt-2 flex items-baseline gap-1">
                <span className="text-3xl font-semibold text-white">{t.price}</span>
                <span className="text-xs text-zinc-400">{t.cadence}</span>
              </div>
              <div className="mt-1 text-xs text-zinc-400">{t.limit}</div>

              <ul className="mt-5 flex-1 space-y-2 text-sm text-zinc-300">
                {t.bullets.map((b) => (
                  <li key={b} className="flex gap-2">
                    <Check className="mt-0.5 h-4 w-4 flex-shrink-0 text-emerald-400" />
                    <span>{b}</span>
                  </li>
                ))}
              </ul>

              <Link
                to={t.name === "Free" ? "/signup" : "/billing"}
                className={
                  "mt-6 inline-flex items-center justify-center rounded-md px-3 py-2 text-sm font-medium " +
                  (t.highlight
                    ? "bg-emerald-500 text-emerald-950 hover:bg-emerald-400"
                    : "border border-white/15 text-zinc-200 hover:bg-white/5")
                }
              >
                {t.cta}
              </Link>

              <p className="mt-4 text-[11px] leading-relaxed text-zinc-500">
                All plans require your own AI provider API key (Anthropic or OpenAI). Sentinel does
                not include AI usage costs in any plan.
              </p>
            </div>
          ))}
        </div>
      </main>
      <SentinelFooter />
    </div>
  );
}
