import { createFileRoute, Link } from "@tanstack/react-router";
import { LegalShell } from "./terms";

export const Route = createFileRoute("/privacy")({
  head: () => ({
    meta: [
      { title: "Privacy Policy — StackShield" },
      { name: "description", content: "How StackShield collects, stores, and protects your account data, connected tokens, and BYOK AI keys during the beta." },
      { property: "og:title", content: "Privacy Policy — StackShield" },
      { property: "og:description", content: "How StackShield handles your data, connected tokens, and BYOK AI keys." },
      { property: "og:url", content: "https://stackshield.org/privacy" },
    ],
    links: [{ rel: "canonical", href: "https://stackshield.org/privacy" }],
  }),
  component: PrivacyPage,
});

const UPDATED = "October 30, 2026";

function PrivacyPage() {
  return (
    <LegalShell title="Privacy Policy" updated={UPDATED}>
      <p>
        StackShield ("we," "us," "our") operates a beta security scanning and remediation service for
        Supabase, GitHub, and Vercel projects. This Privacy Policy explains what we collect, how we
        use it, and your rights, for the duration of the beta program (capped at approximately 100
        users).
      </p>

      <h2>1. What we collect</h2>
      <table>
        <thead>
          <tr>
            <th>Data</th>
            <th>Why</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Account email</td>
            <td>Login, account recovery, service notifications</td>
          </tr>
          <tr>
            <td>OAuth/API tokens for Supabase, GitHub, Vercel (whichever you connect)</td>
            <td>To run scans and apply fixes you approve</td>
          </tr>
          <tr>
            <td>Your encrypted BYOK AI provider API key</td>
            <td>
              To route fix analysis through the AI provider you connect (currently Ollama Cloud)
            </td>
          </tr>
          <tr>
            <td>Scan findings and receipt data (timestamps, findings summary, receipt IDs)</td>
            <td>To show scan history and generate remediation receipts</td>
          </tr>
          <tr>
            <td>Minimum code or configuration snippets needed to detect an issue</td>
            <td>To identify vulnerabilities and propose fixes</td>
          </tr>
          <tr>
            <td>Your Telegram chat ID, if you opt in to drift alerts</td>
            <td>To message you only when a new security issue is found in your projects</td>
          </tr>
          <tr>
            <td>Scan schedule and preferred daily time (if enabled)</td>
            <td>To run the automatic rescans you asked for</td>
          </tr>
          <tr>
            <td>StackShield API keys for AI-assistant (MCP) access — stored as one-way hashes</td>
            <td>To let you connect Claude Code, Cursor, or other tools that run scans as you</td>
          </tr>
          <tr>
            <td>Public instant-scan requests: the URL you submit and your IP address</td>
            <td>To run the no-login scanner and enforce per-IP rate limits (no account involved)</td>
          </tr>
          <tr>
            <td>
              Billing details and payment method information you enter at checkout (name, billing
              address, tax ID, card details)
            </td>
            <td>
              Collected and held by our payment processor, Polar — we never receive or store your
              full card number
            </td>
          </tr>
          <tr>
            <td>
              Subscription record: plan, status, current period end, and the Polar customer and
              subscription identifiers
            </td>
            <td>
              To apply your plan, show your billing page, and reconcile invoices, plan changes, and
              credits
            </td>
          </tr>
        </tbody>
      </table>
      <p>
        <strong>Payments.</strong> Paid plans are processed by Polar, which acts as merchant of
        record. Polar collects your billing details and payment method directly and charges your
        subscription each period; StackShield receives only the subscription status and identifiers
        needed to activate your plan. When you upgrade or downgrade, Polar issues the resulting
        prorated invoice or credit note against your payment method — we do not compute or process
        that charge ourselves. Invoices, receipts, and related tax records are retained by Polar
        under their own retention policies (see Section 5).
      </p>
      <p>
        We do not request or store more access than is needed to perform the scans and fixes you
        initiate. For Supabase, GitHub, and Vercel, we connect exclusively via OAuth (short-lived,
        scoped tokens) — we never ask you to paste a personal access token. Your access tokens
        are stored encrypted and are discarded when you disconnect.
      </p>

      <h2>2. How code and configuration snippets are handled</h2>
      <p>
        File contents and configuration snippets are fetched transiently to detect issues and
        generate proposed fixes, and may be sent to the AI provider you connected under your own BYOK
        key for analysis.{" "}
        <strong>Raw code and configuration content is not stored.</strong>{" "}
        What we keep is structured finding metadata — the rule that fired, the file path and line, and
        a redacted match — which is required for scan history and drift detection (see below).
      </p>
      <p>
        <strong>Scan history for drift detection.</strong> To detect new security issues between
        scans, we store a summary of each scan run (structured findings, severity, timestamps) for
        up to 30 days, linked to your account, and automatically delete it after 30 days or when you
        delete your account. If you opt in to scheduled scans, this same data powers automatic
        rescans and Telegram drift alerts. If you prefer not to have scan history stored, you can
        disconnect and reconnect — this clears your scan history.
      </p>
      <p>
        <strong>Public instant scanner.</strong> The no-login scanner accepts a URL, fetches that
        page's public HTML and response headers, and returns findings without creating an account.
        Nothing about the scan is stored, and requests are rate-limited by IP address to prevent
        abuse.
      </p>

      <h2>3. Storage and security</h2>
      <p>
        OAuth tokens, API tokens, and your BYOK AI key are stored{" "}
        <strong>encrypted at rest (AES-256-GCM)</strong> and are never stored, logged, or transmitted
        in plaintext. Access to production systems storing this data is restricted to what's
        necessary to operate the Service. No method of transmission or storage is 100% secure, and we
        cannot guarantee absolute security.
      </p>
      <p>
        <strong>Scoped access.</strong> For Supabase and GitHub, we connect exclusively through
        OAuth (secure sign-in) — we never ask for personal access tokens. We hold only a
        <strong> short-lived access token</strong> and an encrypted refresh token, scoped to the
        organisation or project you approve at consent time — not account-wide access. Tokens are
        refreshed server-side and are never sent to your browser. When you disconnect, we attempt to
        <strong> revoke the grant with the provider</strong> (where the provider supports
        programmatic revocation) before deleting our copy. For Vercel, access also flows through
        OAuth (secure sign-in) — no API tokens are pasted into the app.
      </p>

      <h2>4. Who we share data with</h2>
      <p>
        We do not sell your data to third parties, ever. We share data only with the following
        categories of service providers, solely to operate the Service:
      </p>
      <ul>
        <li>
          <strong>Polar</strong> — payment processing (paid plans only)
        </li>
        <li>
          <strong>Telegram</strong> — delivering opt-in drift alerts to your linked chat (only your
          chat ID and finding summaries)
        </li>
        <li>
          <strong>Our hosting and database provider (Supabase)</strong> — application hosting and
          database
        </li>
        <li>
          <strong>Ollama Cloud</strong> — only under your own BYOK credentials, at your direction,
          when you run a scan or fix
        </li>
        <li>
          <strong>Our email delivery provider</strong> — account and product emails (signup
          confirmation, password reset)
        </li>
      </ul>

      <h2>5. Data retention and deletion</h2>
      <p>
        <strong>
          You can delete your account at any time, instantly, from Settings → Account → Delete
          Account
        </strong>{" "}
        — no email request or waiting period required. On confirmation, your account, encrypted
        tokens, stored BYOK key, MCP API keys, scan history, schedule settings, and all associated
        records are permanently and immediately deleted (cascading deletion across all linked data —
        there is no backup or recovery copy retained).
        If you have an active paid subscription, it is automatically cancelled as part of the
        deletion process, so you will not continue to be billed after your account is gone.
      </p>
      <p>
        The following limited records are not covered by account deletion, and are retained
        separately:
      </p>
      <ul>
        <li>
          <strong>Payment records</strong> held by our payment processor (Polar) for accounting, tax,
          and fraud-prevention purposes, per their own retention policies.
        </li>
        <li>
          <strong>Structured operational logs</strong> (which may include your user ID and request
          timestamps, used for debugging and abuse prevention) are retained for a limited period as
          part of normal system operation, and are not linked back to a deleted account's personal
          profile.
        </li>
      </ul>

      <h2>6. Your rights</h2>
      <p>Regardless of where you're located, you can ask us to:</p>
      <ul>
        <li>Access the personal data we hold about you</li>
        <li>Correct inaccurate data</li>
        <li>Delete your data (see Section 5 — or do it yourself instantly in Settings)</li>
        <li>Export your account data in a portable format</li>
      </ul>
      <p>
        Contact <a href="mailto:contact@stackshield.org">contact@stackshield.org</a> to exercise any
        of these. If you're in Kenya, the Kenya Data Protection Act 2019 applies to your data and
        your rights under it. If you're in the EU/UK or another jurisdiction with specific data
        protection rights (e.g., GDPR, CCPA), those rights apply to you in addition to what's
        described here.
      </p>

      <h2>7. Security incidents</h2>
      <p>
        If we become aware of a security incident affecting your account data or connected tokens, we
        will notify affected users without undue delay by email, and take reasonable steps to contain
        and remediate the issue.
      </p>

      <h2>8. Cookies</h2>
      <p>
        See our <Link to="/cookies">Cookie Policy</Link> for details on essential and analytics
        cookies used on this site.
      </p>

      <h2>9. Children's privacy</h2>
      <p>
        The Service is not directed to individuals under 18, and we do not knowingly collect data
        from them.
      </p>

      <h2>10. International users</h2>
      <p>
        Because StackShield is beta software with a small, global cohort, your data may be processed
        in a country other than your own. By using the Service, you consent to this transfer, which
        we handle using reasonable safeguards.
      </p>

      <h2>11. Sub-processors</h2>
      <p>
        We use the following third-party service providers to operate the Service. Each provider
        processes data on our behalf and under our instructions:
      </p>
      <table>
        <thead>
          <tr>
            <th>Provider</th>
            <th>Purpose</th>
            <th>Data processed</th>
            <th>Location</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Supabase</td>
            <td>Application hosting and database</td>
            <td>Account data, encrypted tokens, scan metadata</td>
            <td>United States</td>
          </tr>
          <tr>
            <td>Polar</td>
            <td>Payment processing</td>
            <td>Payment details, subscription status</td>
            <td>United States</td>
          </tr>
          <tr>
            <td>Telegram</td>
            <td>Opt-in drift alert delivery</td>
            <td>Chat ID and finding summaries (only when you enable alerts)</td>
            <td>—</td>
          </tr>
          <tr>
            <td>Ollama Cloud</td>
            <td>AI analysis (BYOK — your own key)</td>
            <td>Code/config snippets (transient, not stored)</td>
            <td>Varies by provider</td>
          </tr>
          <tr>
            <td>Email delivery provider</td>
            <td>Account and product emails</td>
            <td>Email address only</td>
            <td>United States</td>
          </tr>
        </tbody>
      </table>
      <p>
        We will update this list if we add or replace sub-processors. Material changes will be
        notified to active users by email or in-app notice.
      </p>

      <h2>12. Data Processing Addendum (DPA)</h2>
      <p>
        Where applicable data protection law requires a data processing agreement (e.g., GDPR Art.
        28), this Privacy Policy serves as that agreement. By using the Service, you acknowledge
        that:
      </p>
      <ul>
        <li>
          <strong>Roles:</strong> You are the data controller; StackShield is the data processor. We
          process your data only on your documented instructions (i.e., to perform scans and fixes
          you initiate).
        </li>
        <li>
          <strong>Purpose limitation:</strong> We process data solely for the purposes described in
          this Privacy Policy. We do not use your data for marketing, profiling, or any purpose
          other than operating the Service.
        </li>
        <li>
          <strong>Confidentiality:</strong> Access to your data is restricted to personnel who need
          it to operate the Service, and they are bound by confidentiality obligations.
        </li>
        <li>
          <strong>Security:</strong> We implement appropriate technical and organizational measures
          including encryption at rest (AES-256-GCM), encrypted transmission (TLS), and access
          controls (see Section 3).
        </li>
        <li>
          <strong>Sub-processors:</strong> We engage sub-processors as listed in Section 11. Each
          sub-processor is contractually bound to process data only on our instructions and with
          appropriate security measures.
        </li>
        <li>
          <strong>Data subject assistance:</strong> We will assist you in responding to data subject
          requests (access, correction, deletion) by providing the tools described in Sections 5 and
          6 of this Privacy Policy.
        </li>
        <li>
          <strong>Breach notification:</strong> We will notify you without undue delay (and no later
          than 72 hours) after becoming aware of a personal data breach affecting your data (see
          Section 7).
        </li>
        <li>
          <strong>Deletion on termination:</strong> Upon account deletion or termination, we will
          delete or return all personal data and delete existing copies, except where retention is
          required by applicable law (see Section 5).
        </li>
      </ul>
      <p>
        If you require a separately executed DPA (e.g., for enterprise procurement or GDPR Art.
        28(2) compliance), contact{' '}
        <a href="mailto:contact@stackshield.org">contact@stackshield.org</a> and we will provide
        one.
      </p>

      <h2>13. Changes to this policy</h2>
      <p>
        We may update this Privacy Policy as the beta evolves. We'll update the "Last updated" date
        above and notify active users of material changes by email or in-app notice.
      </p>

      <h2>14. Contact</h2>
      <p>
        For privacy inquiries or to exercise your data rights:{" "}
        <a href="mailto:contact@stackshield.org">contact@stackshield.org</a>
      </p>
    </LegalShell>
  );
}
