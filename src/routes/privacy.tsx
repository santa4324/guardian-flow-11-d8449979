import { createFileRoute, Link } from "@tanstack/react-router";
import { LegalShell } from "./terms";

export const Route = createFileRoute("/privacy")({
  head: () => ({
    meta: [
      { title: "Privacy Policy — StackShield" },
      { name: "description", content: "How StackShield collects, stores, and protects your account data, connected tokens, and BYOK AI keys." },
      { property: "og:title", content: "Privacy Policy — StackShield" },
      { property: "og:description", content: "How StackShield handles your data, connected tokens, and BYOK AI keys." },
      { property: "og:url", content: "https://stackshield.org/privacy" },
    ],
    links: [{ rel: "canonical", href: "https://stackshield.org/privacy" }],
  }),
  component: PrivacyPage,
});

const TODAY = new Date().toISOString().slice(0, 10);

function PrivacyPage() {
  return (
    <LegalShell title="Privacy Policy" updated={TODAY}>
      <h2>What we collect</h2>
      <p>
        Account email, OAuth tokens and API tokens for the services you connect (Supabase, GitHub,
        Vercel), your encrypted BYOK AI provider API key, scan metadata, and the minimum code or
        configuration snippets required to detect issues and propose fixes.
      </p>

      <h2>Storage and security</h2>
      <p>
        OAuth tokens, API tokens, and your BYOK AI key are stored <strong>encrypted at rest</strong>.
        They are never stored, logged, or transmitted in plaintext.
      </p>

      <h2>No selling of user data</h2>
      <p>We do not sell your data to third parties. Ever.</p>

      <h2>How we use your connected tokens and BYOK keys</h2>
      <p>
        Connected tokens and BYOK keys are used <strong>only</strong> to perform actions you
        explicitly request — running a scan you initiated, or applying a fix you confirmed.
      </p>

      <h2>Data retention and deletion</h2>
      <p>
        You can delete your account yourself at any time from{" "}
        <strong>Settings → Account → Delete account</strong>. Deletion is immediate and
        irreversible: your login, profile, connected projects, scan usage records, subscription
        records, and your encrypted BYOK AI provider key are erased from our database in the same
        operation. We keep no separate copy of your BYOK key, so it cannot be recovered afterwards.
      </p>
      <p>
        Deleting your account does <strong>not</strong> automatically cancel a paid subscription
        with our payment provider — cancel it under <strong>Billing</strong> first. Payment records
        held by our payment provider, and operational logs (which contain identifiers such as user
        IDs and timestamps, never your keys or tokens), may persist for up to 90 days for security
        and accounting purposes. If you would prefer us to handle the deletion for you, email{" "}
        <a href="mailto:contact@stackshield.org">contact@stackshield.org</a>.
      </p>


      <h2>Cookies</h2>
      <p>
        See our <Link to="/cookies">cookie policy</Link> for details on essential and analytics
        cookies.
      </p>

      <h2>Contact</h2>
      <p>
        For privacy inquiries, email{" "}
        <a href="mailto:contact@stackshield.org">contact@stackshield.org</a>.
      </p>
    </LegalShell>
  );
}
