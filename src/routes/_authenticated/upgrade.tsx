import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { quotePlanChange, startPolarCheckout } from "@/lib/polar.functions";
import { ArrowLeft, Loader2, ShieldCheck } from "lucide-react";
import { StackShieldFooter } from "@/components/sentinel/Footer";

export const Route = createFileRoute("/_authenticated/upgrade")({
  head: () => ({ meta: [{ title: "Upgrade — StackShield" }] }),
  component: UpgradePage,
});

type PaidPlan = "starter" | "pro";

type Quote =
  | { ok: false; code: string; error: string }
  | {
      ok: true;
      currentPlan: string;
      targetPlan: PaidPlan;
      currency: string;
      oldPriceCents: number;
      newPriceCents: number;
      creditCents: number;
      chargeCents: number;
      dueCents: number;
      periodEndIso: string;
      daysRemaining: number;
      hasDiscount: boolean;
    };

function money(cents: number, currency: string): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
  }).format(cents / 100);
}

function formatDate(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? "your renewal date"
    : date.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

function cap(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function UpgradePage() {
  const quote = useServerFn(quotePlanChange);
  const startCheckout = useServerFn(startPolarCheckout);

  const [plan, setPlan] = useState<PaidPlan | null>(null);
  const [data, setData] = useState<Quote | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const requested = new URLSearchParams(window.location.search).get("plan")?.toLowerCase();
    if (requested !== "starter" && requested !== "pro") {
      setError("We couldn't tell which plan you want to switch to.");
      return;
    }
    setPlan(requested);
    (async () => {
      const result: Quote = await quote({ data: { plan: requested } });
      setData(result);
      if (!result.ok) setError(result.error);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function confirm() {
    if (!plan) return;
    setBusy(true);
    setError(null);
    // acknowledgeCharge: this page has shown the prorated amount, so the server
    // is allowed to charge the saved card for the plan change.
    const res: any = await startCheckout({
      data: { plan, origin: window.location.origin, acknowledgeCharge: true },
    });
    if (res?.ok) {
      if (res.upgraded) {
        window.location.assign(`/billing?polar=success&upgraded=1&plan=${encodeURIComponent(plan)}`);
        return;
      }
      if (res.url) {
        window.location.assign(res.url);
        return;
      }
    }
    setError(res?.error ?? "The upgrade didn't go through. Please try again.");
    setBusy(false);
  }

  const loading = data === null && !error;
  const summary = data?.ok ? data : null;

  return (
    <div className="flex min-h-screen flex-col bg-zinc-950 text-zinc-100">
      <header className="border-b border-white/5 px-6 py-4">
        <div className="mx-auto flex max-w-2xl items-center justify-between">
          <Link to="/pricing" className="flex items-center gap-2 text-sm text-zinc-300 hover:text-white">
            <ArrowLeft className="h-4 w-4" /> Back to pricing
          </Link>
          <div className="flex items-center gap-2 text-sm text-zinc-300">
            <ShieldCheck className="h-4 w-4 text-emerald-400" /> STACKSHIELD
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-2xl flex-1 px-6 py-10">
        <h1 className="text-2xl font-semibold tracking-tight">Confirm your upgrade</h1>
        <p className="mt-2 text-sm text-zinc-400">
          Changing plans mid-period is prorated: you are credited for the unused part of your
          current plan and charged for the new plan over the same remaining time.
        </p>

        <div className="mt-6 rounded-lg border border-white/10 bg-zinc-900/40 p-5">
          {loading && (
            <div className="flex items-center gap-3 text-sm text-zinc-400" aria-busy="true">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              Calculating what you owe…
            </div>
          )}

          {summary && (
            <>
              <div className="text-xs uppercase tracking-wide text-zinc-400">Order summary</div>
              <div className="mt-1 text-lg font-semibold text-white">
                {cap(summary.currentPlan)} → {cap(summary.targetPlan)}
              </div>

              <dl className="mt-5 space-y-2 text-sm">
                <div className="flex items-center justify-between text-zinc-300">
                  <dt>
                    {cap(summary.targetPlan)} for the {summary.daysRemaining} day
                    {summary.daysRemaining === 1 ? "" : "s"} left in this period
                  </dt>
                  <dd className="tabular-nums">+{money(summary.chargeCents, summary.currency)}</dd>
                </div>
                <div className="flex items-center justify-between text-zinc-300">
                  <dt>
                    Unused {cap(summary.currentPlan)} time credited
                  </dt>
                  <dd className="tabular-nums">−{money(summary.creditCents, summary.currency)}</dd>
                </div>
                <div className="mt-3 flex items-center justify-between border-t border-white/10 pt-3 text-base font-semibold text-white">
                  <dt>Due today</dt>
                  <dd className="tabular-nums">{money(summary.dueCents, summary.currency)}</dd>
                </div>
              </dl>

              <p className="mt-2 text-[11px] text-zinc-400">
                Charged to your saved payment method, excluding tax. Polar calculates the final
                amount at the moment of payment — the figure above is the prorated difference and
                can differ by a few cents.
                {summary.hasDiscount &&
                  " Your subscription has a discount attached, which may reduce or remove this charge."}
              </p>

              <div className="mt-4 rounded-md border border-white/10 bg-zinc-950/60 p-3 text-xs text-zinc-400">
                <div className="flex items-center justify-between">
                  <span>Plan after this payment</span>
                  <span className="font-medium text-zinc-200">
                    {cap(summary.targetPlan)} · {money(summary.newPriceCents, summary.currency)}/{summary.currency === "USD" ? "month" : "period"}
                  </span>
                </div>
                <div className="mt-1 flex items-center justify-between">
                  <span>Next renewal</span>
                  <span className="font-medium text-zinc-200">
                    {formatDate(summary.periodEndIso)} ·{" "}
                    {money(summary.newPriceCents, summary.currency)}
                  </span>
                </div>
              </div>

              <button
                onClick={confirm}
                disabled={busy}
                className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-md bg-emerald-500 px-4 py-2.5 text-sm font-medium text-emerald-950 hover:bg-emerald-400 disabled:opacity-60"
              >
                {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                {busy
                  ? "Charging…"
                  : `Pay ${money(summary.dueCents, summary.currency)} and switch to ${cap(summary.targetPlan)}`}
              </button>
              <p className="mt-2 text-center text-[11px] text-zinc-400">
                You will not be taken to a checkout page — the saved card on your subscription is
                charged for the amount above.
              </p>
            </>
          )}

          {error && !summary && (
            <>
              <div role="alert" className="text-sm text-red-300">
                {error}
              </div>
              <Link
                to="/pricing"
                className="mt-4 inline-block rounded-md border border-white/15 px-3 py-1.5 text-xs text-zinc-200 hover:bg-white/5"
              >
                Back to plans
              </Link>
            </>
          )}

          {error && summary && (
            <p role="alert" className="mt-3 text-xs text-red-400">
              {error}
            </p>
          )}
        </div>

        <div className="mt-6 text-xs text-zinc-400">
          Prefer to manage this yourself? You can change plans, cancel, or update your card in the
          Polar billing portal from{" "}
          <Link to="/billing" className="text-emerald-300 hover:underline">
            billing
          </Link>
          .
        </div>
      </main>

      <StackShieldFooter />
    </div>
  );
}
