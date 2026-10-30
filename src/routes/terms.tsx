import { createFileRoute, Link } from "@tanstack/react-router";
import { ShieldCheck } from "lucide-react";
import { StackShieldFooter } from "@/components/sentinel/Footer";

export const Route = createFileRoute("/terms")({
  head: () => ({
    meta: [
      { title: "Terms of Service — StackShield" },
      { name: "description", content: "The terms governing use of StackShield's beta AI-assisted security scanning and remediation service for Supabase, GitHub, and Vercel." },
      { property: "og:title", content: "Terms of Service — StackShield" },
      { property: "og:description", content: "The terms governing use of StackShield's beta security scanning and remediation service." },
      { property: "og:url", content: "https://stackshield.org/terms" },
    ],
    links: [{ rel: "canonical", href: "https://stackshield.org/terms" }],
  }),
  component: TermsPage,
});

const UPDATED = "October 30, 2026";

function TermsPage() {
  return (
    <LegalShell title="Terms of Service" updated={UPDATED}>
      <p>
        These Terms of Service ("Terms") govern your use of StackShield's beta security scanning and
        remediation service (the "Service"). The Service is operated by Santa Singh Sehra
        ("StackShield," "we," or "us"). By creating an account — which requires affirmatively accepting
        these Terms and our <Link to="/privacy">Privacy Policy</Link> — or by connecting Supabase,
        GitHub, or Vercel to StackShield, you agree to these Terms. That acceptance covers the billing
        terms in Section 10, including the prorated charges described there when you change plans.
      </p>

      <h2>1. Beta status</h2>
      <p>
        StackShield is currently in a <strong>limited beta</strong>, capped at 100 users. The Service
        is provided for evaluation purposes and:
      </p>
      <ul>
        <li>May contain bugs, incomplete features, or behavior that changes without notice.</li>
        <li>Has no guaranteed uptime or service-level agreement (SLA).</li>
        <li>May be modified, suspended, or discontinued at any time during the beta period.</li>
        <li>May have its beta cohort closed to new signups once capacity is reached.</li>
      </ul>
      <p>
        We will make reasonable efforts to notify active beta users before making changes that
        materially affect their access or data.
      </p>

      <h2>1a. Who can use the Service</h2>
      <p>
        You must be at least 18 years old and legally able to enter into a binding contract to
        create an account or use the Service. The Service is not directed to children, and we do
        not knowingly collect personal information from anyone under 18. Accounts must be created
        by an individual, and you confirm your age when you sign up. If we learn that an account
        belongs to someone under 18, we will close it.
      </p>

      <h2>2. What the Service does</h2>
      <p>
        StackShield connects to your Supabase, GitHub, and/or Vercel accounts (whichever you choose
        to authorize) to scan for common misconfigurations — including exposed keys, disabled Row
        Level Security, and open CORS policies — and to propose fixes for issues it finds. You can
        also enable scheduled rescans (daily or weekly, at a time you choose) that detect new issues
        automatically and notify you via Telegram, generate a shareable security badge for your
        landing page, and connect AI assistants like Claude Code or Cursor through the StackShield
        MCP server using a revocable API key. Fix analysis is performed using an AI provider you
        connect yourself under a Bring Your Own Key (BYOK) model (see Section 6). StackShield does
        not include AI usage costs in any plan.
      </p>

      <h2>3. Every fix requires your explicit approval</h2>
      <p>
        StackShield does not apply any change to your connected Supabase, GitHub, or Vercel account
        without you first reviewing the exact proposed change and explicitly confirming it. If you
        opt in to "auto-merge low-risk fixes," approved low-risk fix pull requests may be merged
        automatically — fixes tagged "needs-review" always wait for your explicit approval. If you
        encounter behavior that differs from this description, that is a product bug, not intended
        behavior, and you should report it to us immediately at{" "}
        <a href="mailto:contact@stackshield.org">contact@stackshield.org</a>.
      </p>

      <h2>4. Your responsibility</h2>
      <p>You are solely responsible for:</p>
      <ul>
        <li>Reviewing the exact change shown before confirming it.</li>
        <li>
          Testing fixes in a non-production or staging environment before applying to production
          where practical.
        </li>
        <li>
          Ensuring you have the legal authority to connect the Supabase, GitHub, and Vercel
          accounts/projects you authorize (e.g., you are the owner or have permission from the
          owner).
        </li>
        <li>
          Complying with the terms of service of Supabase, GitHub, Vercel, and any AI provider you
          connect.
        </li>
      </ul>      <h2>5. Required third-party access</h2>
      <p>By connecting an account, you grant StackShield permission to access that account via the
        OAuth or API tokens you provide, solely to perform the scans and approved fixes you request.
        You may revoke this access at any time from your account settings or directly within the
        connected third-party service; revoking access will disable related functionality.
      </p>
      <p>
        Our sub-processors (Supabase, Polar, Ollama Cloud, and our email provider) process data on
        our behalf under contractual obligations. A full sub-processor list and our Data Processing
        Addendum are available in our <Link to="/privacy">Privacy Policy</Link> (Sections 11 and
        12). If you require a separately executed DPA for enterprise procurement, contact{' '}
        <a href="mailto:contact@stackshield.org">contact@stackshield.org</a>.
      </p>

      <h2>6. Bring Your Own Key (BYOK)</h2>
      <p>
        Fix analysis uses an AI provider account you connect and pay for separately (currently Ollama
        Cloud). You are solely responsible for your own AI provider costs, usage limits, and
        compliance with that provider's terms. StackShield is not responsible for charges incurred on
        your connected API key and does not mark up or bill for AI usage.
      </p>

      <h2>6a. AI-generated outputs</h2>
      <p>
        Scan findings, proposed fixes, and remediation suggestions are generated by third-party AI
        models under your own BYOK credentials. While we design our prompts and validation logic to
        produce accurate, safe outputs, <strong>AI-generated content may be incomplete, inaccurate,
        or contain unintended side effects</strong>. You are solely responsible for reviewing every
        proposed fix before applying it. StackShield does not guarantee the correctness, completeness,
        or safety of any AI-generated output and disclaims liability for any harm caused by acting
        on such outputs without your own verification.
      </p>

      <h2>7. "As is" — no warranty</h2>
      <p>
        The Service is provided <strong>"as is" and "as available,"</strong> without warranty of any
        kind, express or implied. We do not warrant that:
      </p>
      <ul>
        <li>All vulnerabilities will be detected.</li>
        <li>Every proposed fix will be correct, complete, or free of side effects.</li>
        <li>The Service will be uninterrupted, secure, or error-free.</li>
      </ul>
      <p>
        No security tool can guarantee complete protection. StackShield is one layer of defense and
        should be combined with code review, manual security audits, and other controls.
      </p>

      <h2>8. Limitation of liability</h2>
      <p>To the maximum extent permitted by law:</p>
      <ul>
        <li>
          StackShield and its operators are not liable for any indirect, incidental, special, or
          consequential damages, including data loss, downtime, or security incidents, arising from
          your use of the Service.
        </li>
        <li>
          Our total liability for any claim arising from the Service is limited to the greater of (a)
          the amount you paid us in the 12 months before the claim, or (b) USD $100 — except where a
          fix you did not review and approve caused the harm, in which case this cap does not apply.
        </li>
        <li>Nothing in these Terms limits liability that cannot be limited under applicable law.</li>
      </ul>

      <h2>9. Indemnification</h2>
      <p>
        You agree to indemnify and hold StackShield harmless from claims, damages, or expenses
        arising from: (a) your misuse of the Service, (b) your violation of these Terms, or (c) your
        connecting accounts or projects you were not authorized to connect.
      </p>

      <h2>10. Subscriptions, billing, and refunds</h2>
      <p>
        Paid plans, if any during beta, are billed through our payment processor (Polar), which acts
        as merchant of record and handles payment collection, invoicing, and sales tax. The plans,
        prices, and included features currently offered are those shown on our{" "}
        <Link to="/pricing">pricing page</Link>, and the price displayed when you subscribe is the
        price that applies to you. Prices are in US Dollars and exclude any taxes that may apply.
        Your subscription renews automatically at the start of each monthly billing period until you
        cancel it.
        Subscriptions renew automatically until cancelled. You may cancel at any time from your
        account settings; cancellation takes effect at the end of the current billing period, and you
        will retain access until then. Deleting your account also automatically cancels any active
        subscription (see our <Link to="/privacy">Privacy Policy</Link>, Section 5).
      </p>
      <p>
        <strong>
          All sales are final. We do not offer refunds for subscription payments already processed,
          except where a refund or a right of withdrawal is required by applicable law
        </strong>{" "}
        — for example, consumers in the European Union and United Kingdom have a statutory 14-day
        right of withdrawal on most digital subscription purchases under EU/UK consumer protection
        law, unless that right has been expressly waived at the time of purchase (such as by
        acknowledging immediate access to the Service). Where such a legal right applies to you, we
        will honor it as required; nothing in this section limits any right you cannot lawfully
        waive.
      </p>
      <p>
        <strong>Changing plans mid-cycle.</strong> If you upgrade to a higher plan, the change takes
        effect immediately: Polar credits the unused portion of your current plan, charges the
        prorated difference for the remainder of the current billing period to your payment method
        on file at the moment you confirm the change, and your next renewal is at the new plan's
        full price. You are shown a confirmation before that charge is made. If you downgrade, the
        change also takes effect immediately, and the unused portion of the higher plan is credited
        toward future invoices rather than refunded. If your payment method cannot be charged for a
        plan change or renewal, we may retry the charge, suspend paid features, or return the
        account to the Free plan; access granted while a payment is pending does not mean the
        payment obligation is waived.
      </p>
      <p>
        <strong>Price changes.</strong> We may change plan prices. For existing subscribers we will
        give notice by email or in-app before a new price takes effect, and the new price applies
        from your next renewal after that notice. If you do not want to continue at the new price,
        you may cancel before the renewal date as described above.
      </p>
      <p>
        Beta pricing and any "founding user" terms will be honored as stated at signup unless you're
        notified otherwise in advance.
      </p>

      <h2>11. Termination</h2>
      <p>
        We may suspend or terminate accounts that violate these Terms, abuse the Service, or attempt
        to compromise its integrity. You may close your account at any time. On termination, Section
        8 (Limitation of Liability), Section 9 (Indemnification), and Section 10 (Refunds) survive.
      </p>

      <h2>12. Changes to these Terms</h2>
      <p>
        We may update these Terms as the beta evolves. We'll update the "Last updated" date above
        and, for material changes, notify active users by email or in-app notice before the changes
        take effect.
      </p>

      <h2>13. Governing law and disputes</h2>
      <p>
        These Terms are governed by the laws of the Republic of Kenya, without regard to
        conflict-of-law principles. Any dispute arising from these Terms or the Service will first be
        attempted to be resolved informally by contacting{" "}
        <a href="mailto:contact@stackshield.org">contact@stackshield.org</a>; if unresolved, disputes
        will be subject to the exclusive jurisdiction of the courts of Nairobi, Kenya.
      </p>

      <h2>14. General</h2>
      <ul>
        <li>
          <strong>Severability</strong>: if any provision of these Terms is found unenforceable, the
          rest remain in effect.
        </li>
        <li>
          <strong>Entire agreement</strong>: these Terms, together with the{" "}
          <Link to="/privacy">Privacy Policy</Link>, are the entire agreement between you and
          StackShield regarding the Service.
        </li>
        <li>
          <strong>Assignment</strong>: you may not assign these Terms without our consent; we may
          assign them in connection with a merger, acquisition, or sale of assets.
        </li>
      </ul>

      <h2>15. Contact</h2>
      <p>
        Questions about these Terms:{" "}
        <a href="mailto:contact@stackshield.org">contact@stackshield.org</a>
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
            <Link to="/accessibility" className="hover:text-zinc-200">Accessibility</Link>
            <Link to="/contact" className="hover:text-zinc-200">Contact</Link>
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-12">
        <p className="text-xs uppercase tracking-wide text-zinc-500">Last updated: {updated}</p>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight">{title}</h1>
        <div className="prose prose-invert mt-8 max-w-none prose-headings:text-zinc-100 prose-h2:mt-8 prose-h2:text-base prose-h2:font-semibold prose-p:text-sm prose-p:leading-relaxed prose-p:text-zinc-300 prose-li:text-sm prose-li:text-zinc-300 prose-td:text-sm prose-td:text-zinc-300 prose-th:text-sm prose-th:text-zinc-100 prose-strong:text-zinc-100 prose-em:text-zinc-200 prose-a:text-emerald-300">
          {children}
        </div>
      </main>
      <StackShieldFooter />
    </div>
  );
}
