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
        StackShield ("we," "us," "our") operates a beta security scanning and remediation service
        for Supabase, GitHub, and Vercel projects. This Privacy Policy explains what we collect, why
        we collect it, who we share it with, how long we keep it, and what you can ask us to do with
        it. It applies to stackshield.org and the StackShield application during the beta program
        (capped at approximately 100 accounts).
      </p>
      <p>
        <strong>The short version.</strong> We collect what we need to run scans and fixes for you,
        and nothing more. We never sell your data. Your access tokens and BYOK AI key are encrypted
        at rest, raw code is not stored, scan history is deleted after 30 days, and deleting your
        account deletes your data immediately. Every third party that touches your data is listed in
        Section 8.
      </p>
      <p>
        This policy does not cover data you process in your own applications. StackShield reads
        configuration and code, not your application's end-user records, and we do not want that
        data. If you are a customer's end user with a question about an application we scanned,
        please contact the operator of that application.
      </p>

      <h2>1. What we collect and why</h2>
      <table>
        <thead>
          <tr>
            <th>Data</th>
            <th>Why we have it</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Account email address</td>
            <td>Sign-in, account recovery, and essential service notices</td>
          </tr>
          <tr>
            <td>OAuth access and refresh tokens for the Supabase, GitHub, and Vercel accounts you connect</td>
            <td>To run the scans and apply the fixes you approve</td>
          </tr>
          <tr>
            <td>Your BYOK AI provider API key (paid plans, currently Ollama Cloud)</td>
            <td>To route fix analysis through the AI provider you connected</td>
          </tr>
          <tr>
            <td>Scan findings, severity, timestamps, and remediation receipt data</td>
            <td>To show scan history, detect drift, and generate receipts</td>
          </tr>
          <tr>
            <td>File paths, line numbers, rule identifiers, and redacted matches</td>
            <td>To identify issues and propose fixes</td>
          </tr>
          <tr>
            <td>Your Telegram chat ID, if you opt in to drift alerts</td>
            <td>To send you a message only when a new issue is found in your projects</td>
          </tr>
          <tr>
            <td>Scan schedule and preferred daily time, if you enable scheduled scans</td>
            <td>To run the automatic rescans you asked for</td>
          </tr>
          <tr>
            <td>StackShield API keys for MCP access, stored only as SHA-256 hashes</td>
            <td>To let Claude Code, Cursor, or other tools run scans as you, and to revoke that access</td>
          </tr>
          <tr>
            <td>Instant-scan requests: the URL you submit and your IP address</td>
            <td>To run the no-login scanner and enforce per-IP rate limits (no account involved)</td>
          </tr>
          <tr>
            <td>Billing details and payment method information you enter at checkout (name, billing address, tax ID, card details)</td>
            <td>Collected and held by our payment processor, Polar — we never receive or store your full card number</td>
          </tr>
          <tr>
            <td>Subscription record: plan, status, current period end, and the Polar customer and subscription identifiers</td>
            <td>To apply your plan, show your billing page, and reconcile invoices, plan changes, and credits</td>
          </tr>
          <tr>
            <td>Messages you send to our support address</td>
            <td>To answer you and keep a record of the conversation</td>
          </tr>
        </tbody>
      </table>
      <p>
        <strong>Payments.</strong> Paid plans are processed by Polar, which acts as merchant of
        record. Polar collects your billing details and payment method directly and charges your
        subscription each period; StackShield receives only the subscription status and identifiers
        needed to activate your plan. When you upgrade or downgrade, Polar issues the resulting
        prorated invoice or credit note — we do not compute or process that charge ourselves.
        Invoices, receipts, and related tax records are retained by Polar under their own retention
        policies (see Section 6).
      </p>
      <p>
        We do not request or store more access than is needed to perform the scans and fixes you
        initiate. For Supabase, GitHub, and Vercel we connect exclusively through OAuth and never ask
        you to paste a personal access token. We also do not use your data for advertising,
        profiling, or sale.
      </p>

      <h2>2. Code and configuration snippets</h2>
      <p>
        File contents and configuration snippets are fetched transiently to detect issues and
        generate proposed fixes, and may be sent to the AI provider you connected under your own BYOK
        key for analysis. <strong>Raw code and configuration content is not stored.</strong> What we
        keep is structured finding metadata — the rule that fired, the file path and line, and a
        redacted match — which is required for scan history and drift detection.
      </p>
      <p>
        <strong>Scan history for drift detection.</strong> To detect new security issues between
        scans, we store a summary of each scan run (structured findings, severity, timestamps) for up
        to 30 days, linked to your account. It is automatically deleted after 30 days or when you
        delete your account. If you opt in to scheduled scans, this same data powers automatic
        rescans and Telegram drift alerts. To clear your scan history early, disconnect and
        reconnect the provider.
      </p>

      <h2>3. Public instant scanner and public badge</h2>
      <p>
        <strong>Instant scanner.</strong> The no-login scanner accepts a URL, fetches that page's
        public HTML and response headers, and returns findings without creating an account. The
        findings are not stored. The URL you submit and your IP address are used to run the scan and
        to enforce per-IP rate limits, and the IP is retained only for the duration of that
        rate-limit window.
      </p>
      <p>
        <strong>Security badge.</strong> If you enable the shareable badge, the resulting grade is
        served publicly so it can be embedded on your site. Enable it only if you are comfortable
        with your security grade being publicly visible. Nothing else about your account is exposed
        by the badge.
      </p>

      <h2>4. Legal bases for processing (EU and UK users)</h2>
      <p>
        Where the GDPR or UK GDPR applies, we process personal data on these bases:
      </p>
      <ul>
        <li>
          <strong>Performance of a contract</strong> — creating your account, running scans and
          fixes, and administering your subscription.
        </li>
        <li>
          <strong>Legitimate interests</strong> — keeping the Service secure, preventing abuse and
          excessive load, debugging failures, and improving the product. We balance these against
          your rights and keep the data involved to a minimum.
        </li>
        <li>
          <strong>Consent</strong> — Telegram alerts and optional analytics. You can withdraw consent
          at any time by unlinking Telegram, declining analytics, or contacting us; withdrawal does
          not affect processing that already happened.
        </li>
        <li>
          <strong>Legal obligation</strong> — retaining billing and tax records where the law
          requires it.
        </li>
      </ul>

      <h2>5. How long we keep data</h2>
      <ul>
        <li>
          <strong>Account data</strong> (email, encrypted tokens, BYOK key, MCP key hashes,
          schedule, Telegram link) — kept while your account exists, then deleted on account
          deletion.
        </li>
        <li>
          <strong>Scan history and findings metadata</strong> — up to 30 days, then deleted
          automatically, or immediately on account deletion.
        </li>
        <li>
          <strong>Rate-limit counters</strong> (including IP-based counters for the instant scanner)
          — kept only for the active rate-limit window.
        </li>
        <li>
          <strong>Support correspondence</strong> — kept while needed to resolve your request and for
          a reasonable period afterward, then deleted.
        </li>
        <li>
          <strong>Payment and tax records</strong> — held by Polar for as long as accounting and tax
          law requires; these survive account deletion.
        </li>
        <li>
          <strong>Operational logs</strong> — kept for a limited period for debugging, security, and
          abuse prevention. They may contain your user ID and request timestamps, and are not linked
          back to a deleted account's profile.
        </li>
      </ul>

      <h2>6. Storage and security</h2>
      <p>
        OAuth tokens, API tokens, and your BYOK AI key are stored{" "}
        <strong>encrypted at rest with AES-256-GCM</strong> and are never stored, logged, or
        transmitted in plaintext. Data in transit is protected with TLS. Access to production systems
        that store this data is restricted to what is necessary to operate the Service. MCP API keys
        are stored only as SHA-256 hashes — the raw key is shown to you once at creation and cannot
        be recovered afterward.
      </p>
      <p>
        <strong>Scoped access.</strong> We hold a short-lived access token and an encrypted refresh
        token, scoped to the organisation or project you approve at consent time — not account-wide
        access. Tokens are refreshed server-side and are never sent to your browser. When you
        disconnect, we attempt to <strong>revoke the grant with the provider</strong> (where the
        provider supports programmatic revocation) before deleting our copy.
      </p>
      <p>
        No method of transmission or storage is completely secure, and we cannot guarantee absolute
        security. If you believe your account or a connected token has been compromised, contact us
        immediately.
      </p>

      <h2>7. Security incidents</h2>
      <p>
        If we become aware of a personal data breach affecting your account data or connected
        tokens, we will notify affected users without undue delay by email, and where the GDPR or UK
        GDPR applies, we will notify the relevant supervisory authority within 72 hours of becoming
        aware where required. We will describe what happened, what data was involved, and what we are
        doing about it, and we will take reasonable steps to contain and remediate the issue.
      </p>

      <h2>8. Who we share data with</h2>
      <p>
        <strong>We do not sell your data</strong>, and we do not share it for advertising. We share
        it only with service providers that help us operate the Service, under contracts that limit
        them to processing it on our instructions, plus the connected providers you direct us to
        contact. Our current sub-processors are:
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
            <td>Cloudflare</td>
            <td>Application hosting and delivery (Cloudflare Pages), network security, bot checks on signup (Turnstile), and aggregate request analytics</td>
            <td>Request metadata, IP address, and the content of requests as they pass through the edge</td>
            <td>Global network</td>
          </tr>
          <tr>
            <td>Supabase</td>
            <td>Database, authentication, and file storage</td>
            <td>Account data, encrypted tokens, scan metadata</td>
            <td>United States</td>
          </tr>
          <tr>
            <td>Polar</td>
            <td>Payment processing and merchant of record</td>
            <td>Billing details, payment method, subscription status</td>
            <td>United States</td>
          </tr>
          <tr>
            <td>Resend</td>
            <td>Transactional email delivery (signup confirmation, password reset)</td>
            <td>Email address and message content</td>
            <td>United States</td>
          </tr>
          <tr>
            <td>Telegram</td>
            <td>Opt-in drift alert delivery</td>
            <td>Chat ID and finding summaries (only when you enable alerts)</td>
            <td>Global</td>
          </tr>
          <tr>
            <td>Ollama Cloud</td>
            <td>AI analysis under your own BYOK key</td>
            <td>Code and configuration snippets (transient, not stored by us)</td>
            <td>Varies by provider</td>
          </tr>
        </tbody>
      </table>
      <p>
        When you connect Supabase, GitHub, or Vercel, we exchange data with those providers at your
        direction so the Service can scan your projects. Polar may use its own payment infrastructure
        and banking partners to process a charge. We may also disclose data where we are legally
        required to, where necessary to enforce our Terms, or to protect the rights and safety of
        StackShield, our users, or the public.
      </p>
      <p>
        If StackShield is involved in a merger, acquisition, or sale of assets, your data may be
        transferred as part of that transaction. We will notify you before your data becomes subject
        to a different privacy policy.
      </p>
      <p>
        We will update this list if we add or replace a sub-processor, and we will notify active users
        of material changes by email or in-app notice.
      </p>

      <h2>9. International data transfers</h2>
      <p>
        StackShield is operated from Kenya, and our providers process data in the United States and
        on a global network. Your data may therefore be processed in a country other than your own.
        Where the GDPR or UK GDPR requires it, we rely on appropriate safeguards for those transfers,
        such as Standard Contractual Clauses or the UK International Data Transfer Addendum. You can
        ask us for more detail about the safeguards that apply to your data.
      </p>

      <h2>10. Your rights</h2>
      <p>Regardless of where you live, you can ask us to:</p>
      <ul>
        <li>Tell you what personal data we hold about you and give you a copy.</li>
        <li>Correct data that is inaccurate or incomplete.</li>
        <li>Delete your data — or do it yourself instantly in Settings (see Section 5 of these Terms for how account deletion works).</li>
        <li>Export your account data in a portable, machine-readable format.</li>
        <li>Restrict or object to certain processing, including processing based on legitimate interests.</li>
        <li>Withdraw consent you previously gave, such as Telegram alerts or optional analytics.</li>
      </ul>
      <p>
        Contact <a href="mailto:contact@stackshield.org">contact@stackshield.org</a> to exercise any of
        these. We will respond within 30 days, and we may need to verify that you control the account
        before acting. If you are in Kenya, the Kenya Data Protection Act 2019 applies and you may
        complain to the Office of the Data Protection Commissioner. If you are in the EU or UK, the
        GDPR or UK GDPR applies in addition to what is described here, and you may complain to your
        local supervisory authority. We would appreciate the chance to resolve your concern first.
      </p>

      <h2>11. Deleting your account</h2>
      <p>
        <strong>
          You can delete your account at any time, instantly, from Settings → Account → Delete
          Account
        </strong>{" "}
        — no email request and no waiting period. On confirmation, your account, encrypted tokens,
        stored BYOK key, MCP API keys, scan history, schedule settings, Telegram link, and associated
        records are permanently deleted through cascading deletion. There is no backup or recovery
        copy retained.
      </p>
      <p>
        If you have an active paid subscription, it is cancelled automatically as part of deletion, so
        you will not continue to be billed. Payment records held by Polar and limited operational logs
        are retained separately as described in Section 5.
      </p>

      <h2>12. Cookies and analytics</h2>
      <p>
        We use <strong>essential cookies</strong> to keep you signed in and to secure your session.
        These are required for the Service to work and cannot be turned off. Your cookie choice for
        optional analytics is stored in your browser's localStorage.
      </p>
      <p>
        With your consent, we may use aggregate analytics to understand which features are used and
        where the product is slow or confusing. We do not use advertising cookies, we do not build
        advertising profiles, and we do not track you across other websites. You can decline optional
        analytics from our cookie banner and change your mind at any time by clearing site data. See
        our <Link to="/cookies">Cookie Policy</Link> for details.
      </p>

      <h2>13. Children's privacy</h2>
      <p>
        The Service is not directed to anyone under 18, and we do not knowingly collect personal data
        from children. You must confirm that you are at least 18 when you sign up. If we learn that an
        account belongs to someone under 18, we will close it and delete the associated data.
      </p>

      <h2>14. No sale of personal data</h2>
      <p>
        We do not sell personal information, and we do not share it for cross-context behavioral
        advertising, as those terms are defined under the CCPA/CPRA. We do not respond to "Do Not
        Track" signals because we do not track users across sites. If this ever changes, we will say
        so here and provide an opt-out before any such processing begins.
      </p>

      <h2>15. Data Processing Addendum</h2>
      <p>
        Where applicable data protection law requires a data processing agreement (for example, GDPR
        Article 28), this Privacy Policy serves as that agreement. By using the Service, you
        acknowledge that:
      </p>
      <ul>
        <li>
          <strong>Roles:</strong> you are the data controller and StackShield is the data processor.
          We process your data only on your documented instructions — that is, to perform the scans
          and fixes you initiate.
        </li>
        <li>
          <strong>Purpose limitation:</strong> we process data solely for the purposes described in
          this Privacy Policy. We do not use it for marketing, profiling, or any purpose other than
          operating the Service.
        </li>
        <li>
          <strong>Confidentiality:</strong> access is restricted to personnel who need it to operate
          the Service, and they are bound by confidentiality obligations.
        </li>
        <li>
          <strong>Security:</strong> we implement appropriate technical and organizational measures,
          including encryption at rest (AES-256-GCM), encrypted transmission (TLS), and access
          controls (see Section 6).
        </li>
        <li>
          <strong>Sub-processors:</strong> we engage the sub-processors listed in Section 8, each
          bound to process data only on our instructions and with appropriate security measures. We
          will give you notice of changes that materially affect you.
        </li>
        <li>
          <strong>Data subject assistance:</strong> we will assist you in responding to data subject
          requests (access, correction, deletion, export) using the tools described in Sections 10
          and 11.
        </li>
        <li>
          <strong>Breach notification:</strong> we will notify you without undue delay, and no later
          than 72 hours, after becoming aware of a personal data breach affecting your data (see
          Section 7).
        </li>
        <li>
          <strong>Deletion on termination:</strong> on account deletion or termination, we delete or
          return all personal data and delete existing copies, except where retention is required by
          law (see Section 5).
        </li>
        <li>
          <strong>Audit:</strong> we will provide the information you reasonably need to confirm we
          meet these obligations, subject to appropriate confidentiality.
        </li>
      </ul>
      <p>
        If you need a separately executed DPA — for example, for enterprise procurement or GDPR
        Article 28(2) compliance — contact{" "}
        <a href="mailto:contact@stackshield.org">contact@stackshield.org</a> and we will provide one.
      </p>

      <h2>16. Changes to this policy</h2>
      <p>
        We may update this Privacy Policy as the beta evolves. We will update the "Last updated" date
        above, and we will notify active users by email or in-app notice before material changes take
        effect. If a change would involve using your data for a new purpose, we will ask for your
        consent first where the law requires it.
      </p>

      <h2>17. Contact</h2>
      <p>
        For privacy questions, data requests, or to exercise your rights:{" "}
        <a href="mailto:contact@stackshield.org">contact@stackshield.org</a>. You can also read our{" "}
        <Link to="/terms">Terms of Service</Link> and <Link to="/cookies">Cookie Policy</Link>.
      </p>
    </LegalShell>
  );
}
