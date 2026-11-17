import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { getMySubscription, mockUpgrade, isOwnerAccount } from "@/lib/billing.functions";
import { syncPolarCheckout, cancelMyPolarSubscription } from "@/lib/polar.functions";
import { ShieldCheck, ArrowLeft, Sparkles } from "lucide-react";
import { StackShieldFooter } from "@/components/sentinel/Footer";
import { TIERS } from "@/routes/pricing";

export const Route = createFileRoute("/_authenticated/billing")({
  head: () => ({ meta: [{ title: "Billing — StackShield" }] }),
  component: BillingPage,
});

/** Placeholder for the plan card while the subscription request is in flight. */
function PlanSkeleton() {
  return (
    <div
      className="mt-6 rounded-lg border border-white/10 bg-zinc-900/40 p-5"
      aria-busy="true"
      aria-live="polite"
    >
      <span className="sr-only">Loading your current plan…</span>
      <div className="h-3 w-24 animate-pulse rounded bg-white/10" />
      <div className="mt-3 h-5 w-44 animate-pulse rounded bg-white/10" />
      <div className="mt-3 h-3 w-32 animate-pulse rounded bg-white/10" />
    </div>
  );
}

function BillingPage() {
  const get = useServerFn(getMySubscription);
  const upgrade = useServerFn(mockUpgrade);
  const checkOwner = useServerFn(isOwnerAccount);
  const syncPolar = useServerFn(syncPolarCheckout);
  const cancelPolar = useServerFn(cancelMyPolarSubscription);
  const [sub, setSub] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [isOwner, setIsOwner] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function refresh() {
    setSub(await get({}));
  }
  useEffect(() => {
    (async () => {
      // Handle return from Polar checkout
      const params = new URLSearchParams(window.location.search);
      const polarStatus = params.get("polar");
      const checkoutId = params.get("checkout_id");
      if (polarStatus === "success" && checkoutId) {
        setNotice("Finalizing your subscription…");
        const res: any = await syncPolar({ data: { checkoutId } });
        if (res?.ok) {
          setNotice(`Subscription active — you are now on the ${res.plan} plan. Redirecting to your dashboard…`);
          window.history.replaceState({}, "", "/billing");
          setTimeout(() => {
            window.location.assign("/scan");
          }, 1500);
          return;
        } else {
          setError(res?.error ?? "Could not verify subscription. It may still be processing — refresh in a moment.");
        }
        window.history.replaceState({}, "", "/billing");
      } else if (polarStatus === "cancel") {
        setNotice("Checkout cancelled.");
        window.history.replaceState({}, "", "/billing");
      } else if (params.get("upgraded") === "1") {
        // In-place plan change: no checkout ran, Polar raised the prorated invoice
        // against the saved card when the subscription was updated.
        const nextPlan = params.get("plan");
        const label = nextPlan ? nextPlan.charAt(0).toUpperCase() + nextPlan.slice(1) : "new";
        setNotice(
          `You're now on the ${label} plan. A prorated charge for the change was applied to your saved payment method.`,
        );
        window.history.replaceState({}, "", "/billing");
      }
      refresh();
      checkOwner({}).then((r: any) => setIsOwner(!!r.isOwner));
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function setPlan(plan: "free" | "starter" | "pro" | "team") {
    setBusy(true);
    setError(null);
    const res: any = await upgrade({ data: { plan } });
    if (!res?.ok) setError(res?.error ?? "Failed to switch plan");
    setBusy(false);
    refresh();
  }

  async function handleCancel() {
    if (!confirm("Cancel your subscription? Access remains until the end of the current billing period.")) return;
    setBusy(true);
    setError(null);
    const res: any = await cancelPolar({});
    if (!res?.ok) setError(res?.error ?? "Cancel failed.");
    else setNotice("Subscription cancelled.");
    setBusy(false);
    refresh();
  }


  return (
    <div className="flex min-h-screen flex-col bg-zinc-950 text-zinc-100">
      <header className="border-b border-white/5 px-6 py-4">
        <div className="mx-auto flex max-w-4xl items-center justify-between">
          <Link to="/scan" className="flex items-center gap-2 text-sm text-zinc-300 hover:text-white">
            <ArrowLeft className="h-4 w-4" /> Back to scan
          </Link>
          <div className="flex items-center gap-2 text-sm text-zinc-300">
            <ShieldCheck className="h-4 w-4 text-emerald-400" /> STACKSHIELD
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-2xl flex-1 px-6 py-10">
        <h1 className="text-2xl font-semibold tracking-tight">Billing</h1>
        <p className="mt-2 text-sm text-zinc-400">
          Current plan and subscription. Payments are processed by Polar.
        </p>

        {/* Authenticated routes render on the client (ssr: false), so the plan is
            fetched after mount. Until it arrives, show a skeleton rather than
            defaulting to "free" — a paying customer must never see the wrong
            plan, even for a frame. */}
        {(() => {
          if (sub === null) return <PlanSkeleton />;
          const currentPlan = (sub.plan ?? "free") as string;
          const tier = TIERS.find((t) => t.shortName.toLowerCase() === currentPlan.toLowerCase());
          return (
            <div className="mt-6 rounded-lg border border-white/10 bg-zinc-900/40 p-5">
              <div className="text-xs uppercase tracking-wide text-zinc-400">Current plan</div>
              <div className="mt-1 flex items-center gap-2 text-lg font-semibold text-white">
                <Sparkles className="h-4 w-4 text-emerald-400" />
                {tier?.name ?? `StackShield ${currentPlan}`}
              </div>
              {tier && (
                <div className="mt-1 text-sm text-zinc-300">
                  {tier.price} <span className="text-xs text-zinc-400">{tier.cadence} {tier.currency}</span>
                </div>
              )}
              <div className="mt-2 text-xs text-zinc-400">
                {sub?.current_period_end
                  ? sub.status === "canceled"
                    ? `Access until ${new Date(sub.current_period_end).toLocaleDateString()}`
                    : `Renews ${new Date(sub.current_period_end).toLocaleDateString()}`
                  : "No active subscription"}
              </div>
              <p className="mt-2 text-[11px] text-zinc-400">
                Taxes may apply and will be calculated at checkout based on your billing location.
              </p>
              {sub?.owner_comp ? (
                <div className="mt-3 text-[11px] text-emerald-300">Complimentary owner plan — no active Polar subscription.</div>
              ) : currentPlan !== "free" && sub?.status === "active" ? (
                <button
                  onClick={handleCancel}
                  disabled={busy}
                  className="mt-4 rounded-md border border-red-500/30 bg-red-500/10 px-3 py-1.5 text-xs text-red-300 hover:bg-red-500/20 disabled:opacity-60"
                >
                  Cancel subscription
                </button>
              ) : (
                <Link
                  to="/pricing"
                  className="mt-4 inline-block rounded-md border border-emerald-400/40 bg-emerald-500/10 px-3 py-1.5 text-xs text-emerald-200 hover:bg-emerald-500/20"
                >
                  Upgrade plan
                </Link>
              )}
              {notice && <p className="mt-2 text-[11px] text-emerald-300">{notice}</p>}
              {error && (
                <p role="alert" className="mt-2 text-[11px] text-red-400">
                  {error}
                </p>
              )}
            </div>
          );
        })()}

        {sub !== null && isOwner ? (
          <>
            <h2 className="mt-10 text-sm font-semibold text-zinc-300">Switch plan (owner only)</h2>
            <p className="mt-1 text-xs text-zinc-400">
              This control is restricted to the owner account for testing. Regular users must
              upgrade or downgrade through checkout.
            </p>
            <div className="mt-3 grid grid-cols-3 gap-2">
              {(["free", "starter", "pro"] as const).map((p) => (
                <button
                  key={p}
                  disabled={busy}
                  onClick={() => setPlan(p)}
                  className="rounded-md border border-white/10 bg-zinc-900/60 px-3 py-2 text-sm capitalize text-zinc-200 hover:border-emerald-400/40"
                >
                  {p}
                </button>
              ))}
            </div>
            {error && (
              <p role="alert" className="mt-2 text-xs text-red-400">
                {error}
              </p>
            )}
          </>
        ) : (
          <div className="mt-10 rounded-md border border-white/10 bg-zinc-900/40 p-4 text-xs text-zinc-400">
            To change plans, please upgrade or downgrade through checkout. Cancellations take
            effect at the end of the current billing period — see our{" "}
            <Link to="/refund" className="text-emerald-300 hover:underline">refund policy</Link>.
          </div>
        )}

        <div className="mt-8">
          <Link to="/pricing" className="text-sm text-emerald-300 hover:underline">
            View pricing details →
          </Link>
        </div>
      </main>
      <StackShieldFooter />
    </div>
  );
}
