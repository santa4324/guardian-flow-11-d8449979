import { createFileRoute, Link } from "@tanstack/react-router";
import { ShieldCheck } from "lucide-react";
import { StackShieldFooter } from "@/components/sentinel/Footer";

export const Route = createFileRoute("/terms")({
  head: () => ({
    meta: [
      { title: "Terms of Service — StackShield" },
      { name: "description", content: "The terms governing use of StackShield's beta AI-assisted security scanning and remediation service for Supabase, GitHub, and Vercel." },
      { property: "og:title", content: "Terms of Service — StackShield" },
      { property: "og:description", content: "The terms governing your use of StackShield's beta security scanning and remediation service." },
      { property: "og:url", content: "https://stackshield.org/terms" },
    ],
    links: [{ rel: "canonical", href: "https://stackshield.org/terms" }],
  }),
  component: TermsPage,
});

const UPDATED = "January 1, 2027";

function TermsPage() {
  return (
    <LegalShell title="Terms of Service" updated={UPDATED}>
      <p>
        These Terms of Service ("Terms") are an agreement between you and Santa Singh Sehra, an
        individual operator based at 5th Parklands, Parklands, Nairobi, Kenya ("StackShield," "we,"
        "us," or "our"). StackShield has no company registration number and is not registered for
        VAT. They govern your
        use of stackshield.org and the StackShield security scanning and remediation service (the
        "Service"). By creating an account — which requires accepting these Terms, accepting our{" "}
        <Link to="/privacy">Privacy Policy</Link>, and confirming that you are at least 18 — or by
        connecting a Supabase, GitHub, or Vercel account, you agree to them. If you do not agree,
        please do not use the Service.
      </p>

      <h2>The short version</h2>
      <ul>
        <li>
          <strong>StackShield is beta software.</strong> It may contain bugs, change without notice,
          or be discontinued. There is no uptime guarantee.
        </li>
        <li>
          <strong>Nothing changes in your accounts without your approval</strong> — except low-risk
          fixes you explicitly opt into auto-merging.
        </li>
        <li>
          <strong>AI output can be wrong.</strong> You review every proposed fix before it is
          applied, and you are responsible for that review.
        </li>
        <li>
          <strong>Paid plans renew monthly until you cancel.</strong> You can cancel at any time from{" "}
          <Link to="/billing">Billing</Link>.
        </li>
        <li>
          <strong>You own your code and data.</strong> We process them only to deliver the scans and
          fixes you ask for. We do not sell your data.
        </li>
        <li>
          <strong>We limit our liability and the Service is provided "as is."</strong> No security
          tool can promise complete protection.
        </li>
      </ul>
      <p>
        The rest of this page explains these points in full. Where a summary above and a detailed
        section disagree, the detailed section applies.
      </p>

      <h2>1. Beta status</h2>
      <p>
        StackShield is currently in a <strong>limited beta</strong>, capped at 100 accounts. The
        Service is offered for evaluation and:
      </p>
      <ul>
        <li>May contain bugs, incomplete features, or behavior that changes without notice.</li>
        <li>Has no guaranteed uptime and no service-level agreement (SLA).</li>
        <li>May be modified, suspended, or discontinued at any time during the beta.</li>
        <li>May be closed to new signups once the beta cohort is full.</li>
      </ul>
      <p>
        We will make reasonable efforts to notify active beta users by email or in-app notice before
        changes that materially affect their access to the Service or their data.
      </p>

      <h2>2. Who can use the Service</h2>
      <p>
        You must be at least 18 years old and legally able to enter into a binding contract to create
        an account or use the Service. You confirm your age when you sign up, and we do not collect
        your date of birth. Accounts must be created and used by an individual — automated
        registration is not permitted. The Service is not directed to children, and if we learn that
        an account belongs to someone under 18, we will close it. You may not use the Service if you
        are barred from receiving it under the laws that apply to you.
      </p>

      <h2>3. What the Service does — and does not do</h2>
      <p>
        StackShield connects to the Supabase, GitHub, and/or Vercel accounts you choose to authorize
        and looks for common misconfigurations — including exposed keys, disabled Row Level Security,
        and open CORS policies — then proposes fixes for what it finds. Depending on your plan and
        settings, the Service can also run scheduled rescans (daily or weekly, at a time you choose)
        and alert you by Telegram when new issues appear, generate a shareable security badge,
        produce remediation receipts, and expose the StackShield MCP server so AI tools such as
        Claude Code or Cursor can run scans as you using a revocable API key.
      </p>
      <p>
        The Service is <strong>one layer of defense, not a guarantee</strong>. It does not perform a
        full security audit, it does not detect every vulnerability class, and it is not a substitute
        for code review, penetration testing, or professional security advice. Findings reflect the
        configuration and code visible to the Service at the time of a scan and may become outdated
        the moment your project changes.
      </p>

      <h2>4. Accounts and connected services</h2>
      <p>
        You are responsible for keeping your StackShield login credentials secure, for all activity
        under your account, and for the accuracy of the information you give us. By connecting a
        third-party account, you grant StackShield permission to access it through the OAuth tokens
        you approve, solely to perform the scans and fixes you request. You confirm that you own the
        accounts and projects you connect or that you have the owner's permission to connect them.
      </p>
      <p>
        You may revoke our access at any time from your StackShield settings or directly within the
        connected service. Revoking access disables the related functionality. Your use of Supabase,
        GitHub, Vercel, Telegram, and any AI provider remains governed by their own terms, and you
        are responsible for complying with them.
      </p>

      <h2>5. Fixes require your approval</h2>
      <p>
        StackShield does not change your connected Supabase, GitHub, or Vercel accounts without your
        explicit confirmation of the exact proposed change — with one exception: if you turn on
        "auto-merge low-risk fixes," approved low-risk pull requests may be merged automatically.
        Fixes marked "needs-review" always wait for your explicit approval, even when auto-merge is
        enabled. An unapproved change reaching your account would be a product bug, not intended
        behavior — please report it to{" "}
        <a href="mailto:contact@stackshield.org">contact@stackshield.org</a> immediately.
      </p>

      <h2>6. Your responsibilities</h2>
      <p>You are responsible for:</p>
      <ul>
        <li>Reviewing the exact change shown before confirming it.</li>
        <li>
          Testing fixes in a non-production or staging environment first, where practical, and
          verifying that they work for your application.
        </li>
        <li>Keeping your own backups so that a failed or incorrect change is recoverable.</li>
        <li>
          Having the legal authority to connect and scan the accounts and projects you authorize.
        </li>
        <li>
          Complying with the terms of Supabase, GitHub, Vercel, Telegram, and any AI provider you
          connect.
        </li>
      </ul>

      <h2>7. Bring your own AI provider key (BYOK)</h2>
      <p>
        AI-assisted fix analysis runs on an AI provider account that you connect and pay for
        separately (currently Ollama Cloud). Your key is encrypted at rest and used only to serve
        your own requests. You are responsible for your AI provider costs, usage limits, and
        compliance with that provider's terms. StackShield does not include AI usage costs in any
        plan, does not mark up AI usage, and is not responsible for charges incurred on your
        connected key. Your plan's monthly AI fix allowance (for example, 20 fixes per month on
        Starter and 200 on Pro) is described on our <Link to="/pricing">pricing page</Link>.
      </p>

      <h2>8. AI-generated output</h2>
      <p>
        Scan findings, proposed fixes, and remediation suggestions are generated by third-party AI
        models under your own BYOK credentials. We design our prompts and validation logic to produce
        accurate, safe output, but{" "}
        <strong>
          AI-generated content may be incomplete, inaccurate, or contain unintended side effects
        </strong>
        . We do not guarantee the correctness, completeness, or safety of any AI-generated output and
        are not liable for harm caused by applying such output without your own verification.
      </p>

      <h2>9. Plans, prices, and automatic renewal</h2>
      <p>
        The plans, prices, and included features currently offered are those shown on our{" "}
        <Link to="/pricing">pricing page</Link>, and the price displayed when you subscribe is the
        price that applies to you. Prices are in US Dollars and exclude any taxes that may apply;
        applicable taxes are calculated at checkout based on your billing location.
      </p>
      <p>
        Paid plans are billed through our payment processor, Polar, which acts as merchant of record
        and handles payment collection, invoicing, and sales tax.{" "}
        <strong>Paid subscriptions renew automatically at the start of each monthly billing period
        until you cancel</strong>, and the renewal amount is shown next to the subscribe button before
        you commit.
      </p>

      <h2>10. Cancellation</h2>
      <p>
        You may cancel at any time from <Link to="/billing">Billing</Link> in your account. Cancellation
        takes effect at the end of the current billing period: you keep access until then, and no
        further charges are made. Deleting your account also cancels any active subscription
        automatically (see Section 5 of our <Link to="/privacy">Privacy Policy</Link>). We do not
        require an email or phone request to cancel, and you do not have to give a reason.
      </p>

      <h2>11. Refunds</h2>
      <p>
        Payments already made are generally non-refundable, and we do not pro-rate unused time when
        you cancel mid-cycle. Exceptional cases — for example, a charge caused by a billing error on
        our side — are reviewed individually when you contact us within 30 days of the charge. Our
        full cancellation and refund policy, including the EU/UK 14-day right of withdrawal and how
        it applies to immediate access to a digital service, is set out on our{" "}
        <Link to="/refund">Refund Policy</Link> page. Nothing in these Terms limits a refund or
        withdrawal right you have under mandatory consumer law.
      </p>

      <h2>12. Plan changes, failed payments, and price changes</h2>
      <p>
        <strong>Upgrades</strong> take effect immediately: Polar credits the unused portion of your
        current plan and charges the prorated difference for the rest of the current billing period
        to the payment method on file when you confirm the change. You are shown the amount before
        that charge is made, and your next renewal is at the new plan's full price.{" "}
        <strong>Downgrades</strong> also take effect immediately, and the unused portion of the
        higher plan is credited toward future invoices rather than refunded. If your payment method
        cannot be charged for a plan change or renewal, we may retry the charge, suspend paid
        features, or move the account back to the Free plan; access granted while a payment is
        pending does not waive the payment obligation.
      </p>
      <p>
        We may change plan prices. For existing subscribers we will give notice by email or in-app
        before a new price takes effect, and the new price applies from your next renewal after that
        notice. If you do not want to continue at the new price, you may cancel before the renewal
        date as described in Section 10. Beta pricing and any "founding user" terms are honored as
        stated at signup unless we notify you otherwise in advance.
      </p>

      <h2>13. Acceptable use</h2>
      <p>You agree not to:</p>
      <ul>
        <li>
          Connect, scan, or fix any account, project, or system you are not authorized to access.
        </li>
        <li>
          Use the Service to gain unauthorized access to any system, or in a way that breaks the law
          or a third party's rights.
        </li>
        <li>
          Circumvent usage limits, rate limits, the beta signup cap, or the bot-protection checks on
          our signup and scanning surfaces.
        </li>
        <li>
          Resell, sublicense, or provide the Service to others as your own product, or use it to
          attack, overload, or probe systems you do not own.
        </li>
        <li>
          Upload or transmit malware, or attempt to compromise the integrity or security of the
          Service itself.
        </li>
        <li>
          Abuse our staff, use our notification channels (including Telegram) to send spam, or use the
          Service for any purpose other than securing projects you are responsible for.
        </li>
      </ul>
      <p>
        We may suspend or terminate accounts that violate this section. Where practical, we will tell
        you why.
      </p>

      <h2>14. Your content and our intellectual property</h2>
      <p>
        <strong>You keep everything you bring.</strong> Your code, configuration, project data, and
        connected-account data remain yours. You grant us a limited, non-exclusive license to access,
        process, and display that material only as needed to operate the Service for you — running
        the scans and fixes you request — and as described in our{" "}
        <Link to="/privacy">Privacy Policy</Link>. That license ends when your data is deleted.
      </p>
      <p>
        <strong>We keep what we build.</strong> The Service, including its software, design, prompts,
        detection rules, and the StackShield name and marks, belongs to us and our licensors. These
        Terms do not grant you any ownership of, or right to copy, resell, or reuse, the Service or
        its components. You may not use our marks for promotional purposes without written
        permission.
      </p>
      <p>
        <strong>Feedback is welcome and non-confidential.</strong> If you send us suggestions, we may
        use them to improve the Service without obligation or compensation to you.
      </p>

      <h2>15. Availability, changes, and no warranty</h2>
      <p>
        We may add, change, or remove features during the beta, and we may suspend the Service for
        maintenance or because of an incident. The Service is provided{" "}
        <strong>"as is" and "as available,"</strong> without warranty of any kind, express or
        implied, including any implied warranty of merchantability, fitness for a particular purpose,
        or non-infringement. We do not warrant that all vulnerabilities will be detected, that every
        proposed fix will be correct, complete, or free of side effects, or that the Service will be
        uninterrupted, secure, or error-free.
      </p>

      <h2>16. Limitation of liability</h2>
      <p>To the maximum extent permitted by law:</p>
      <ul>
        <li>
          StackShield and its operator are not liable for indirect, incidental, special,
          consequential, or punitive damages, or for lost profits, lost revenue, lost data, downtime,
          or security incidents, arising from your use of the Service.
        </li>
        <li>
          Our total liability for all claims relating to the Service is limited to the greater of (a)
          the amount you paid us in the 12 months before the claim or (b) USD $100. This cap does not
          apply where a change we applied to your account without your review and approval caused the
          harm.
        </li>
        <li>
          Nothing in these Terms limits liability that cannot lawfully be limited, and nothing here
          reduces your mandatory consumer rights.
        </li>
      </ul>

      <h2>17. Indemnification</h2>
      <p>
        You agree to indemnify and hold StackShield harmless from third-party claims, damages, and
        reasonable expenses arising from: (a) your misuse of the Service, (b) your breach of these
        Terms, or (c) your connecting or scanning accounts and projects you were not authorized to
        connect.
      </p>

      <h2>18. Termination</h2>
      <p>
        You may stop using the Service and delete your account at any time. We may suspend or
        terminate an account that violates these Terms, abuses the Service, attempts to compromise
        its integrity, or where we are required to do so by law. On termination, your right to use
        the Service ends, and we delete your data as described in our{" "}
        <Link to="/privacy">Privacy Policy</Link>. Sections 8 (AI-generated output), 14 (content and
        intellectual property), 15 (no warranty), 16 (limitation of liability), 17
        (indemnification), and 20 (governing law) survive termination.
      </p>

      <h2>19. Changes to these Terms</h2>
      <p>
        We may update these Terms as the beta evolves. We will update the "Last updated" date above,
        and for material changes we will notify active users by email or in-app notice before the
        changes take effect. Continuing to use the Service after a change takes effect means you
        accept the updated Terms. If you do not accept them, you may cancel and stop using the
        Service.
      </p>

      <h2>20. Governing law and disputes</h2>
      <p>
        These Terms are governed by the laws of the Republic of Kenya, without regard to
        conflict-of-law principles, and mandatory consumer protections in your country of residence
        still apply to you. Before starting formal proceedings, please contact us at{" "}
        <a href="mailto:contact@stackshield.org">contact@stackshield.org</a> so we can try to resolve
        the issue informally. If we cannot, disputes are subject to the exclusive jurisdiction of the
        courts of Nairobi, Kenya.
      </p>

      <h2>21. General</h2>
      <ul>
        <li>
          <strong>Severability:</strong> if any provision is found unenforceable, the rest remain in
          effect.
        </li>
        <li>
          <strong>No waiver:</strong> if we do not enforce a provision, we do not give up the right to
          enforce it later.
        </li>
        <li>
          <strong>Entire agreement:</strong> these Terms, together with our{" "}
          <Link to="/privacy">Privacy Policy</Link>,{" "}
          <Link to="/refund">Refund Policy</Link>, and{" "}
          <Link to="/cookies">Cookie Policy</Link>, are the entire agreement between you and
          StackShield about the Service.
        </li>
        <li>
          <strong>Assignment:</strong> you may not assign these Terms without our consent; we may
          assign them in connection with a merger, acquisition, or sale of assets, and we will notify
          you if that happens.
        </li>
        <li>
          <strong>Force majeure:</strong> we are not liable for delay or failure caused by events
          beyond our reasonable control.
        </li>
      </ul>

      <h2>22. Contact</h2>
      <p>
        Questions about these Terms:{" "}
        <a href="mailto:contact@stackshield.org">contact@stackshield.org</a>
      </p>
      <p>
        <strong>Operator:</strong> Santa Singh Sehra, trading as StackShield, 5th Parklands,
        Parklands, Nairobi, Kenya. No company registration number; not VAT-registered.
      </p>
      <p>
        <strong>Reporting abuse or illegal content.</strong> StackShield does not host public
        user-generated content: only the operator can upload to the public receipt gallery, and
        users cannot post content that other users see. To report abuse of the Service or a
        problem with a scan result, email{" "}
        <a href="mailto:contact@stackshield.org">contact@stackshield.org</a>. We review every report
        and may remove content or suspend accounts that break these Terms.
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
        <p className="text-xs uppercase tracking-wide text-zinc-400">Last updated: {updated}</p>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight">{title}</h1>
        <div className="prose prose-invert mt-8 max-w-none prose-headings:text-zinc-100 prose-h2:mt-8 prose-h2:text-base prose-h2:font-semibold prose-p:text-sm prose-p:leading-relaxed prose-p:text-zinc-300 prose-li:text-sm prose-li:text-zinc-300 prose-td:text-sm prose-td:text-zinc-300 prose-th:text-sm prose-th:text-zinc-100 prose-strong:text-zinc-100 prose-em:text-zinc-200 prose-a:text-emerald-300">
          {children}
        </div>
      </main>
      <StackShieldFooter />
    </div>
  );
}
