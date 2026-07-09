import { createFileRoute, Link } from "@tanstack/react-router";
import { ShieldCheck } from "lucide-react";
import { StackShieldFooter } from "@/components/sentinel/Footer";

export const Route = createFileRoute("/terms")({
  head: () => ({
    meta: [
      { title: "Terms of Service — StackShield" },
      { name: "description", content: "The terms governing use of StackShield's AI-assisted security scanning and remediation service." },
      { property: "og:title", content: "Terms of Service — StackShield" },
      { property: "og:description", content: "The terms governing use of StackShield's AI-assisted security scanning service." },
      { property: "og:url", content: "https://stackshield.org/terms" },
    ],
    links: [{ rel: "canonical", href: "https://stackshield.org/terms" }],
  }),
  component: TermsPage,
});

const TODAY = new Date().toISOString().slice(0, 10);

function TermsPage() {
  return (
    <LegalShell title="Terms of Service" updated={TODAY}>
      <h2>1. The service</h2>
      <p>
        StackShield provides AI-assisted vulnerability scanning and remediation for connected
        Supabase, GitHub, and Vercel projects, using the user's own connected AI provider API key
        (Anthropic or OpenAI). StackShield does not include AI usage costs in any plan.
      </p>

      <h2>2. User approval required for every fix</h2>
      <p>
        StackShield only applies a fix after you have reviewed the exact proposed change and
        explicitly confirmed it. StackShield does not take autonomous action without your approval
        for each individual finding.
      </p>

      <h2>3. "As is" — no warranty</h2>
      <p>
        The service is provided <strong>as is</strong>, without warranty of any kind. We do not
        warrant that all vulnerabilities will be detected, or that every fix will be correct or
        complete.
      </p>

      <h2>4. Limitation of liability</h2>
      <p>
        To the maximum extent permitted by law, StackShield and its operators are not liable for
        damages, data loss, downtime, or security incidents resulting from use of the service,
        scan results, or any fix that you reviewed, approved, and confirmed.
      </p>

      <h2>5. Your responsibility</h2>
      <p>
        You are solely responsible for reviewing the exact change shown before confirming it, and
        for testing fixes in a non-production environment before deploying to production.
      </p>

      <h2>6. Bring Your Own Key (BYOK)</h2>
      <p>
        You are solely responsible for your own AI provider costs, usage, and compliance with that
        provider's terms of service. StackShield is not responsible for charges incurred on your
        connected API key.
      </p>

      <h2>7. Required third-party access</h2>
      <p>
        You grant StackShield permission to access your connected Supabase, GitHub, and Vercel
        accounts via the OAuth or API tokens you provide, solely to perform the scans and approved
        fixes you request.
      </p>

      <h2>8. Subscriptions and billing</h2>
      <p>
        Paid plans are billed through our payment processor (Stripe). Subscriptions renew
        automatically until cancelled. You may cancel at any time; cancellation takes effect at
        the end of the current billing period.
      </p>

      <h2>9. Termination</h2>
      <p>
        We may suspend or terminate accounts that violate these Terms, abuse the service, or
        attempt to compromise its integrity.
      </p>

      <h2>10. No guarantee of complete security</h2>
      <p>
        No security tool can guarantee complete protection. StackShield is one layer of defence and
        should be combined with code review, manual security audits, and other controls.
      </p>

      <h2>11. Governing law</h2>
      <p>
        These Terms are governed by the laws of <em>[jurisdiction]</em>.
      </p>
    </LegalShell>
  );
}

export function LegalShell({
  title,
  updated,
  children,
}: {
  title: string;
  updated: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-screen flex-col bg-zinc-950 text-zinc-100">
      <header className="border-b border-white/5 px-6 py-4">
        <div className="mx-auto flex max-w-3xl items-center justify-between">
          <Link to="/" className="flex items-center gap-2 text-sm text-zinc-300 hover:text-white">
            <ShieldCheck className="h-4 w-4 text-emerald-400" /> STACKSHIELD
          </Link>
          <div className="flex items-center gap-4 text-xs text-zinc-400">
            <Link to="/about" className="hover:text-zinc-200">About</Link>
            <Link to="/terms" className="hover:text-zinc-200">Terms</Link>
            <Link to="/privacy" className="hover:text-zinc-200">Privacy</Link>
            <Link to="/cookies" className="hover:text-zinc-200">Cookies</Link>
            <Link to="/contact" className="hover:text-zinc-200">Contact</Link>
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-12">
        <p className="text-xs uppercase tracking-wide text-zinc-500">Last updated: {updated}</p>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight">{title}</h1>
        <div className="prose prose-invert mt-8 max-w-none prose-headings:text-zinc-100 prose-h2:mt-8 prose-h2:text-base prose-h2:font-semibold prose-p:text-sm prose-p:leading-relaxed prose-p:text-zinc-300 prose-strong:text-zinc-100 prose-em:text-zinc-200 prose-a:text-emerald-300">
          {children}
        </div>
      </main>
      <StackShieldFooter />
    </div>
  );
}
