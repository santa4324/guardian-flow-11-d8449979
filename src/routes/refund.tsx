import { createFileRoute } from "@tanstack/react-router";
import { LegalShell } from "./terms";

export const Route = createFileRoute("/refund")({
  head: () => ({
    meta: [
      { title: "Refund Policy — StackShield" },
      { name: "description", content: "StackShield's subscription cancellation and refund policy for monthly and annual plans." },
      { property: "og:title", content: "Refund Policy — StackShield" },
      { property: "og:description", content: "StackShield's subscription cancellation and refund policy." },
      { property: "og:url", content: "https://stackshield.org/refund" },
    ],
    links: [{ rel: "canonical", href: "https://stackshield.org/refund" }],
  }),
  component: RefundPage,
});

const TODAY = new Date().toISOString().slice(0, 10);

function RefundPage() {
  return (
    <LegalShell title="Refund Policy" updated={TODAY}>
      <p>
        Thank you for choosing StackShield. We strive to provide the best experience possible for
        our users. Please read our policy regarding cancellations and refunds carefully.
      </p>

      <h2>1. Subscription Billing and Cancellations</h2>
      <p>
        StackShield operates on a subscription-based model. You are billed in advance on a recurring
        monthly or annual basis, depending on the plan you select.
      </p>
      <p>
        <strong>Cancellation:</strong> You can cancel your subscription at any time directly through
        your account dashboard.
      </p>
      <p>
        <strong>Effect of Cancellation:</strong> Upon cancellation, your subscription will remain
        active, and you will retain full access to all paid features until the end of your current
        billing cycle. No further recurring charges will be applied.
      </p>

      <h2>2. No Refunds (All Sales Are Final)</h2>
      <p>
        Except as explicitly required by applicable law, all payments made to StackShield are
        non-refundable.
      </p>
      <p>
        We do not offer pro-rated refunds or credits for partial months of service, downgraded
        plans, or unused time on an active subscription.
      </p>
      <p>
        To prevent being charged for your next billing period, please ensure you cancel your
        subscription before your automatic renewal date.
      </p>

      <h2>3. Regional Exceptions (EU &amp; UK Customers)</h2>
      <p>
        If you reside in the European Union, the United Kingdom, or another jurisdiction with
        mandatory local consumer protection laws, you may be entitled to a refund under specific
        circumstances:
      </p>
      <p>
        <strong>Right of Withdrawal:</strong> Under EU/UK consumer law, you have a right to cancel
        your subscription within 14 days of your initial purchase.
      </p>
      <p>
        <strong>Waiver of Right:</strong> Please note that when you purchase a digital subscription
        and immediately access or utilize the StackShield services, you explicitly consent to the
        immediate performance of the service and acknowledge that you waive your 14-day right of
        withdrawal.
      </p>

      <h2>4. Exceptional Circumstances</h2>
      <p>
        We value our community and understand that unique situations can happen. If you believe
        your account was billed in error due to a technical glitch or system malfunction on our
        end, please reach out to our support team within 30 days of the charge. We review these
        rare instances on a case-by-case basis.
      </p>

      <h2>5. Contact Us</h2>
      <p>
        If you have any questions about your billing, subscriptions, or need assistance canceling
        your account, please contact us at:
      </p>
      <p>
        Email: <a href="mailto:contact@stackshield.org">contact@stackshield.org</a>
      </p>
    </LegalShell>
  );
}
