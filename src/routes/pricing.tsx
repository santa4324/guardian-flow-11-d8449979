import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Check, ShieldCheck, Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { StackShieldFooter } from "@/components/sentinel/Footer";
import { supabase } from "@/integrations/supabase/client";
import { startPolarCheckout } from "@/lib/polar.functions";
import { getMySubscription } from "@/lib/billing.functions";
import logoAsset from "@/assets/stackshield-logo.png.asset.json";
import ogImageAsset from "@/assets/stackshield-og.jpg.asset.json";
import { getRequestOrigin } from "@/lib/origin.functions";



export const Route = createFileRoute("/pricing")({
  head: ({ loaderData }) => ({
    meta: [
      { title: "Pricing — Free Security Scans & Paid AI Fixes | StackShield" },
      {
        name: "description",
        content:
          "StackShield pricing: free unlimited scanning for vibe-coded apps, Starter at $20/mo and Pro at $69/mo with AI auto-fixes. No card required for Free.",
      },
      { property: "og:title", content: "Pricing — Free Security Scans & Paid AI Fixes | StackShield" },
      {
        property: "og:description",
        content:
          "Transparent pricing for StackShield. Start free or upgrade to Starter or Pro for AI-powered security fixes.",
      },
      { property: "og:url", content: `${loaderData?.origin ?? ""}/pricing` },
      { property: "og:image", content: `${loaderData?.origin ?? ""}${ogImageAsset.url}` },
      { property: "og:image:width", content: "1383" },
      { property: "og:image:height", content: "564" },
      { property: "og:image:alt", content: "StackShield — Pricing" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:image", content: `${loaderData?.origin ?? ""}${ogImageAsset.url}` },
    ],
    links: [{ rel: "canonical", href: `${loaderData?.origin ?? ""}/pricing` }],
    scripts: [
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "Product",
          name: "StackShield",
          description:
            "Pre-launch security checks for vibe-coded apps. Connect Supabase, GitHub, or Vercel to catch leaked keys, broken RLS, and open CORS before shipping.",
          brand: { "@type": "Organization", name: "StackShield" },
          url: `${loaderData?.origin ?? ""}/pricing`,
          offers: TIERS.map((t) => ({
            "@type": "Offer",
            name: t.name,
            price: t.price.replace(/[^0-9.]/g, ""),
            priceCurrency: t.currency,
            url: `${loaderData?.origin ?? ""}/pricing`,
            availability: "https://schema.org/InStock",
          })),
        }),
      },
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "FAQPage",
          mainEntity: pricingFaqItems.map(({ q, a }) => ({
            "@type": "Question",
            name: q,
            acceptedAnswer: { "@type": "Answer", text: a },
          })),
        }),
      },
    ],
  }),
  loader: async () => {
    const origin = await getRequestOrigin();
    return { origin };
  },
  errorComponent: ({ error, reset }: { error: Error; reset: () => void }) => (
    <div className="flex min-h-screen items-center justify-center bg-zinc-950 px-4 text-zinc-100">
      <div className="text-center">
        <p className="text-sm text-red-400">Failed to load pricing: {error.message}</p>
        <button
          onClick={reset}
          className="mt-3 rounded-md bg-emerald-500 px-3 py-1.5 text-xs font-medium text-emerald-950 hover:bg-emerald-400"
        >
          Retry
        </button>
      </div>
    </div>
  ),
  notFoundComponent: () => (
    <div className="flex min-h-screen items-center justify-center bg-zinc-950 px-4 text-zinc-100">
      <div className="text-center">
        <p className="text-sm">Pricing page not found</p>
      </div>
    </div>
  ),
  component: PricingPage,
});



export const TIERS = [
  {
    name: "StackShield Free",
    shortName: "Free",
    price: "$0.00",
    currency: "USD",
    cadence: "forever",
    billing: "No card required",
    limit: "Unlimited scanning",
    bullets: [
      "Scan Supabase, GitHub, and Vercel",
      "Manual scans on demand",
      "MCP access not included",
      "No AI auto-fixing",
      "Production Readiness Checklist PDF not included",
    ],
    cta: "Start free",
    renewal: null,
  },
  {
    name: "StackShield Starter",
    shortName: "Starter",
    price: "$20.00",
    currency: "USD",
    cadence: "/month",
    billing: "Billed monthly in USD",
    limit: "Unlimited scanning · 20 AI fixes/mo",
    bullets: [
      "Unlimited scanning across Supabase, GitHub, and Vercel",
      "MCP access for Claude Code, Cursor, and other AI tools",
      "20 AI auto-fixes per month",
      "Bring your own AI provider key",
      "Email support",
      "Production Readiness Checklist PDF (paid plans only)",
    ],
    cta: "Upgrade to Starter",
    // Shown directly under the subscribe button. California's automatic-renewal
    // law (and EU consumer rules) require the recurring terms to be clear
    // before the customer commits, not only inside the Terms page.
    renewal: "Auto-renews monthly at $20.00 until you cancel.",
  },
  {
    name: "StackShield Pro",
    shortName: "Pro",
    price: "$69.00",
    currency: "USD",
    cadence: "/month",
    billing: "Billed monthly in USD",
    limit: "Unlimited scanning · 200 AI fixes/mo",
    bullets: [
      "Unlimited scanning across Supabase, GitHub, and Vercel",
      "MCP access for Claude Code, Cursor, and other AI tools",
      "200 AI auto-fixes per month",
      "Bring your own AI provider key",
      "Priority processing & support",
      "Production Readiness Checklist PDF (paid plans only)",
    ],
    cta: "Upgrade to Pro",
    renewal: "Auto-renews monthly at $69.00 until you cancel.",
    highlight: true,
  },
];

const pricingFaqItems = [
  {
    q: "Is StackShield free to use?",
    a: "Yes. The Free plan costs $0 and includes unlimited manual scans across Supabase, GitHub, and Vercel. No card is required.",
  },
  {
    q: "What do the paid plans add?",
    a: "Starter costs $20 per month and adds 20 AI auto-fixes per month, MCP access for Claude Code and Cursor, and the Production Readiness Checklist PDF. Pro costs $69 per month and raises that to 200 AI auto-fixes per month with priority support.",
  },
  {
    q: "Do I need my own AI provider key?",
    a: "Yes. All paid plans require your own Ollama Cloud API key. StackShield does not include AI usage costs in any plan.",
  },
  {
    q: "Can I cancel or change plans at any time?",
    a: "Yes. Upgrades and downgrades apply immediately with prorated billing, and you can cancel from the billing dashboard at any time. Your plan stays active until the end of the paid period.",
  },
  {
    q: "Is there a free scan without an account?",
    a: "Yes. The free instant security scan checks any public URL for leaked keys, missing security headers, and misconfigurations with no login required.",
  },
];

const BYOK_NOTE =
  "All paid plans require your own Ollama Cloud API key. StackShield does not include AI usage costs in any plan.";

const TAX_NOTE =
  "Prices shown in USD. Taxes may apply and will be calculated at checkout based on your billing location.";

// Customer-facing explanation of mid-cycle plan changes, so the prorated charge
// that an upgrade triggers is expected rather than a surprise on the invoice.
const PLAN_CHANGE_NOTES: { label: string; text: string }[] = [
  {
    label: "Upgrades apply immediately.",
    text: "The unused portion of your current plan is credited and you are charged only the prorated difference for the rest of this billing period — upgrading from Starter to Pro halfway through a month bills roughly half the difference, not the full Pro price. You confirm the charge before it happens, and your next renewal is at the new plan's full price.",
  },
  {
    label: "Downgrades also apply immediately.",
    text: "Your unused time on the higher plan is credited toward future invoices rather than refunded.",
  },
  {
    label: "Cancelling",
    text: "keeps your current plan active until the end of the period you have already paid for, then the account returns to Free.",
  },
];

// Client-side hardcoded live Polar Product IDs. Passed to the server function so
// checkout works even if server env injection fails at build time.
const LIVE_POLAR_PRODUCT_IDS: Record<"starter" | "pro", string> = {
  starter: "2f015e18-a024-4561-8293-77c8acb4cd95",
  pro: "93dc6139-1c7f-448f-8307-61e7756504fe",
};

// Paid tiers in ascending order, so the pricing CTA can tell an upgrade from a
// downgrade instead of always offering "Upgrade to …".
const PAID_RANK: Record<string, number> = { starter: 1, pro: 2 };

function PricingPage() {
  const navigate = useNavigate();
  const startCheckout = useServerFn(startPolarCheckout);
  const getSubscription = useServerFn(getMySubscription);
  const [loading, setLoading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [signedInEmail, setSignedInEmail] = useState<string | null>(null);
  // The visitor's plan, so the card for the active tier can say "Current plan"
  // instead of offering to upgrade them to the plan they already pay for.
  const [currentPlan, setCurrentPlan] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function loadPlan(session: { user: { email?: string | null } } | null) {
      if (cancelled) return;
      setSignedInEmail(session?.user.email ?? null);
      if (!session) {
        setCurrentPlan(null);
        return;
      }
      try {
        const sub = (await getSubscription({})) as { plan?: string | null } | null;
        if (!cancelled) setCurrentPlan(String(sub?.plan ?? "free").toLowerCase());
      } catch {
        // Pricing must stay usable if the plan lookup fails; fall back to Free copy.
        if (!cancelled) setCurrentPlan("free");
      }
    }
    supabase.auth.getSession().then(({ data }) => void loadPlan(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, session) => {
      void loadPlan(session);
    });
    return () => {
      cancelled = true;
      sub.subscription.unsubscribe();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** CTA label + whether the click does anything, per tier. */
  function tierCta(tier: (typeof TIERS)[number]) {
    const tierPlan = tier.shortName.toLowerCase();
    if (currentPlan && tierPlan === currentPlan) {
      return { label: "Current plan", disabled: true };
    }
    // Free keeps its existing behaviour; only paid tiers are reworded.
    if (!(tierPlan in PAID_RANK) || !currentPlan || !(currentPlan in PAID_RANK)) {
      return { label: tier.cta, disabled: false };
    }
    const target = PAID_RANK[tierPlan];
    const current = PAID_RANK[currentPlan];
    return {
      label: target > current ? `Upgrade to ${tier.shortName}` : `Switch to ${tier.shortName}`,
      disabled: false,
    };
  }

  async function handleUpgrade(shortName: string) {
    if (shortName === "Free") {
      navigate({ to: signedInEmail ? "/scan" : "/signup" });
      return;
    }
    const plan = shortName.toLowerCase() as "starter" | "pro";
    setError(null);
    // An existing subscriber has a saved card, so a plan change is charged
    // off-session the moment we PATCH the subscription — there is no Polar
    // checkout to review. Upgrades therefore go through the in-app order
    // summary, which shows the prorated amount before anything is charged.
    if (currentPlan && currentPlan in PAID_RANK && currentPlan !== plan) {
      const tier = TIERS.find((t) => t.shortName.toLowerCase() === plan);
      const isUpgrade = PAID_RANK[plan] > PAID_RANK[currentPlan];
      if (isUpgrade) {
        navigate({ to: "/upgrade", search: { plan } as any });
        return;
      }
      const message =
        `Switch to ${tier?.name ?? shortName} now?\n\n` +
        "Your plan changes immediately. The unused portion of your current plan is credited " +
        "against future invoices rather than refunded.";
      if (!window.confirm(message)) {
        setLoading(null);
        return;
      }
    }
    setLoading(plan);
    try {
      const { data: sess } = await supabase.auth.getSession();
      if (!sess.session) {
        navigate({ to: "/login", search: { next: `/pricing` } as any });
        return;
      }
      const res: any = await startCheckout({
        data: { plan, origin: window.location.origin, productId: LIVE_POLAR_PRODUCT_IDS[plan] },
      });
      if (!res?.ok) {
        // The server will not charge an upgrade without the amount being shown
        // first. That happens when the current plan had not loaded yet when the
        // button was clicked, so send them to the order summary instead.
        if (res?.code === "needs-acknowledgement") {
          navigate({ to: "/upgrade", search: { plan } as any });
          return;
        }
        setError(res?.error ?? "Could not start checkout.");
        setLoading(null);
        return;
      }
      if (res.upgraded) {
        // Existing subscription updated in place (prorated, invoiced immediately).
        window.location.href = `/billing?polar=success&upgraded=1&plan=${encodeURIComponent(plan)}`;
        return;
      }
      window.location.href = res.url;
    } catch (e: any) {
      setError(e?.message ?? "Checkout failed.");
      setLoading(null);
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-zinc-950 text-zinc-100">
      <header className="border-b border-white/5 px-6 py-4">
        <div className="mx-auto flex max-w-6xl items-center justify-between">
          <Link to="/" className="flex items-center gap-2 text-sm text-zinc-300 hover:text-white">
            <ShieldCheck className="h-4 w-4 text-emerald-400" /> STACKSHIELD
          </Link>
          <div className="flex items-center gap-4 text-sm text-zinc-400">
            {signedInEmail ? (
              <>
                <span className="hidden truncate text-xs text-zinc-400 sm:inline" title={signedInEmail}>
                  Signed in as {signedInEmail}
                </span>
                <Link
                  to="/billing"
                  className="rounded-md border border-white/15 px-3 py-1.5 text-zinc-200 hover:bg-white/5"
                >
                  Billing
                </Link>
                <Link
                  to="/scan"
                  className="rounded-md bg-emerald-500 px-3 py-1.5 text-emerald-950 hover:bg-emerald-400"
                >
                  Dashboard
                </Link>
              </>
            ) : (
              <>
                <Link to="/login" className="hover:text-white">Sign in</Link>
                <Link
                  to="/signup"
                  className="rounded-md bg-emerald-500 px-3 py-1.5 text-emerald-950 hover:bg-emerald-400"
                >
                  Get started
                </Link>
              </>
            )}
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-16">
        <h1 className="text-center text-4xl font-semibold tracking-tight">Pricing</h1>
        <p className="mx-auto mt-3 max-w-2xl text-center text-sm text-zinc-400">
          {BYOK_NOTE}
        </p>

        <p className="mx-auto mt-2 max-w-2xl text-center text-xs text-zinc-400">
          {TAX_NOTE}
        </p>

        <div className="mt-12 grid gap-5 md:grid-cols-3">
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
                <span className="ml-1 text-[11px] uppercase tracking-wide text-zinc-400">{t.currency}</span>
              </div>
              <div className="mt-1 text-[11px] text-zinc-400">{t.billing}</div>
              <div className="mt-2 text-xs text-zinc-400">{t.limit}</div>

              <ul className="mt-5 flex-1 space-y-2 text-sm text-zinc-300">
                {t.bullets.map((b) => (
                  <li key={b} className="flex gap-2">
                    <Check className="mt-0.5 h-4 w-4 flex-shrink-0 text-emerald-400" />
                    <span>{b}</span>
                  </li>
                ))}
              </ul>

              {(() => {
                const cta = tierCta(t);
                return (
                  <button
                    type="button"
                    disabled={loading !== null || cta.disabled}
                    onClick={() => handleUpgrade(t.shortName)}
                    className={
                      "mt-6 inline-flex items-center justify-center gap-2 rounded-md px-3 py-2 text-sm font-medium disabled:opacity-60 " +
                      (t.highlight
                        ? "bg-emerald-500 text-emerald-950 hover:bg-emerald-400"
                        : "border border-white/15 text-zinc-200 hover:bg-white/5")
                    }
                  >
                    {loading === t.shortName.toLowerCase() && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    {cta.label}
                  </button>
                );
              })()}
              {error && loading === null && t.shortName !== "Free" && (
                <p className="mt-2 text-[11px] text-red-400">{error}</p>
              )}

              {t.renewal && (
                <p className="mt-2 text-[11px] leading-relaxed text-zinc-400">
                  {t.renewal}{" "}
                  <Link to="/billing" className="underline hover:text-zinc-200">
                    Cancel anytime in Billing
                  </Link>
                  .
                </p>
              )}

              <p className="mt-2 text-[11px] leading-relaxed text-zinc-400">
                Taxes may apply and will be calculated at checkout.
              </p>
            </div>
          ))}
        </div>

        <section className="mx-auto mt-16 max-w-3xl rounded-lg border border-white/10 bg-zinc-900/30 p-6 text-sm text-zinc-400">
          <h2 className="text-base font-semibold text-zinc-200">Pricing FAQ</h2>
          <div className="mt-4 space-y-4">
            {pricingFaqItems.map(({ q, a }) => (
              <div key={q}>
                <h3 className="text-sm font-semibold text-zinc-200">{q}</h3>
                <p className="mt-1 text-xs leading-relaxed">{a}</p>
              </div>
            ))}
          </div>
          <p className="mt-4 text-xs leading-relaxed">
            Not sure where to start?{" "}
            <Link to="/scan-instant" className="text-emerald-300 hover:underline">
              Run a free instant security scan
            </Link>{" "}
            or read the{" "}
            <Link to="/guides" className="text-emerald-300 hover:underline">
              security guides
            </Link>
            .
          </p>
        </section>

        <section className="mx-auto mt-6 max-w-3xl rounded-lg border border-white/10 bg-zinc-900/30 p-6 text-sm text-zinc-400">
          <h2 className="text-base font-semibold text-zinc-200">Billing details</h2>
          <ul className="mt-3 space-y-2 text-xs leading-relaxed">
            <li>• All prices are in <strong className="text-zinc-200">US Dollars (USD)</strong> and are the same on this page and at checkout.</li>
            <li>• Paid plans are billed monthly and auto-renew until canceled.</li>
            <li>• Taxes may apply and will be calculated at checkout based on your billing location.</li>
            <li>• {BYOK_NOTE}</li>
            <li>• The <strong className="text-zinc-200">Production Readiness Checklist</strong> PDF — a step-by-step guide to hardening your app beyond automated scanning — is available to download from your dashboard on <strong className="text-zinc-200">Starter and Pro only</strong>. It is not included in the Free plan.</li>
            <li>• Cancel anytime from your <Link to="/billing" className="text-emerald-300 hover:underline">billing dashboard</Link>. See our <Link to="/refund" className="text-emerald-300 hover:underline">refund policy</Link>.</li>
          </ul>
        </section>

        <section className="mx-auto mt-6 max-w-3xl rounded-lg border border-white/10 bg-zinc-900/30 p-6 text-sm text-zinc-400">
          <h2 className="text-base font-semibold text-zinc-200">Changing plans</h2>
          <ul className="mt-3 space-y-2 text-xs leading-relaxed">
            {PLAN_CHANGE_NOTES.map((note) => (
              <li key={note.label}>
                • <strong className="text-zinc-200">{note.label}</strong> {note.text}
              </li>
            ))}
          </ul>
        </section>
      </main>
      <StackShieldFooter />
    </div>
  );
}
