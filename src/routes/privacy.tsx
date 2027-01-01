import { createFileRoute, Link } from "@tanstack/react-router";
import { LegalShell } from "./terms";

export const Route = createFileRoute("/privacy")({
  head: () => ({
    meta: [
      { title: "Privacy Policy — StackShield" },
      {
        name: "description",
        content:
          "How StackShield collects, uses, stores, and shares personal information across its security scanning service, including U.S. state privacy rights, GDPR/UK GDPR rights, and Kenya Data Protection Act rights.",
      },
      { property: "og:title", content: "Privacy Policy — StackShield" },
      {
        property: "og:description",
        content:
          "What StackShield collects, why, who it shares with, how long it keeps it, and the rights you can exercise.",
      },
      { property: "og:url", content: "https://stackshield.org/privacy" },
    ],
    links: [{ rel: "canonical", href: "https://stackshield.org/privacy" }],
  }),
  component: PrivacyPage,
});

const UPDATED = "January 1, 2027";

function PrivacyPage() {
  return (
    <LegalShell title="Privacy Policy" updated={UPDATED}>
      <p>
        StackShield (&quot;StackShield,&quot; &quot;we,&quot; &quot;us,&quot; or &quot;our&quot;) is
        a security scanning and remediation service for Supabase, GitHub, and Vercel projects. It is
        operated by Santa Singh Sehra, an individual operator based in Nairobi, Kenya. StackShield
        has no company registration number and is not registered for VAT. This Privacy Policy
        explains what personal information we collect, why we collect it, who we share it with, how
        long we keep it, and what you can ask us to do with it.
      </p>
      <p>
        It applies to stackshield.org, the StackShield web application, our public instant scanner,
        our MCP endpoint, our Telegram alerts, and our support channels (together, the
        &quot;Service&quot;). It does not apply to the applications you scan or to the providers you
        connect; those are governed by their own policies. If you are an end user of an application
        that one of our customers scanned, please contact that customer — we do not want, and do not
        collect, your application&apos;s user records.
      </p>
      <p>
        <strong>California Notice at Collection.</strong> The categories of personal information we
        collect, the sources, the purposes, and the third parties we disclose it to are described in
        Sections 2, 6 and 9. Your California rights, and the rights available to residents of other
        U.S. states with comprehensive privacy laws, are described in Section 15.
      </p>

      <h2>The short version</h2>
      <ul>
        <li>
          <strong>We collect what the Service needs and nothing more.</strong> That means your
          account details, the access you grant to your own projects, the findings we produce, and
          your billing status. We do not ask for your date of birth, your address, or your payment
          card number.
        </li>
        <li>
          <strong>We never sell your information and we do not run advertising.</strong> No data
          brokers, no ad networks, no cross-site tracking, no profiles built to market to you.
        </li>
        <li>
          <strong>Raw code is not stored.</strong> Repository files and configuration are read into
          memory to analyse them, then discarded. We keep structured findings — the rule, the file
          and line, and a masked fragment of any matched value — for 30 days so we can show history
          and detect new problems.
        </li>
        <li>
          <strong>Tokens and keys are encrypted at rest</strong> with AES-256-GCM, scoped to the
          access you approve, and revoked with the provider when you disconnect.
        </li>
        <li>
          <strong>You are in control.</strong> You can disconnect any provider, unlink Telegram,
          remove your AI key, or delete your account and its data instantly from Settings.
        </li>
        <li>
          <strong>Every third party that touches your data is listed</strong> in Section 9. If that
          list changes, we will tell you before the change takes effect for your data.
        </li>
      </ul>

      <h2>Contents</h2>
      <ul>
        <li>
          <a href="#who-we-are">1. Who we are, and our role</a>
        </li>
        <li>
          <a href="#collect">2. Personal information we collect</a>
        </li>
        <li>
          <a href="#not-collected">3. What we deliberately do not collect</a>
        </li>
        <li>
          <a href="#sources">4. Where the information comes from</a>
        </li>
        <li>
          <a href="#cookies">5. Cookies, local storage, and tracking</a>
        </li>
        <li>
          <a href="#use">6. How we use personal information</a>
        </li>
        <li>
          <a href="#legal-bases">7. Legal bases for processing (EEA and UK)</a>
        </li>
        <li>
          <a href="#retention">8. How long we keep information</a>
        </li>
        <li>
          <a href="#sharing">9. Who we share information with</a>
        </li>
        <li>
          <a href="#ai">10. AI features and your own provider key</a>
        </li>
        <li>
          <a href="#security">11. Storage and security</a>
        </li>
        <li>
          <a href="#incidents">12. Security incidents</a>
        </li>
        <li>
          <a href="#transfers">13. International transfers</a>
        </li>
        <li>
          <a href="#choices">14. Your choices and rights</a>
        </li>
        <li>
          <a href="#us-rights">15. U.S. state privacy rights notice</a>
        </li>
        <li>
          <a href="#eu-notice">16. Notice to European users</a>
        </li>
        <li>
          <a href="#kenya">17. Notice to users in Kenya</a>
        </li>
        <li>
          <a href="#children">18. Children</a>
        </li>
        <li>
          <a href="#other-sites">19. Other sites and services</a>
        </li>
        <li>
          <a href="#changes">20. Changes to this policy</a>
        </li>
        <li>
          <a href="#contact">21. How to contact us</a>
        </li>
      </ul>

      <h2 id="who-we-are">1. Who we are, and our role</h2>
      <p>
        The Service is operated by <strong>Santa Singh Sehra</strong>, an individual operator based
        at 5th Parklands, Parklands, Nairobi, Kenya, trading as StackShield (&quot;StackShield,&quot;
        &quot;we,&quot; &quot;us,&quot; &quot;our&quot;). StackShield has no company registration number
        and is not registered for VAT. StackShield is currently offered as a limited beta. This
        policy describes the beta Service and will be updated as the product changes.
      </p>
      <p>
        <strong>We wear two hats, and it matters which one applies.</strong>
      </p>
      <ul>
        <li>
          <strong>As a controller</strong>, we decide how account, billing, support, security, and
          usage information is handled. That is the information described in Section 2 that relates
          to you as a user of the Service. For that information, we are the data controller (and the
          &quot;business&quot; under U.S. state privacy laws).
        </li>
        <li>
          <strong>As a processor</strong>, we handle the technical material from the projects you
          connect — source files, configuration, schema metadata, and findings — only to run the
          scans, fixes, and alerts you ask for. We do not mine it, sell it, use it for our own
          marketing, or use it to train models. For that material, you (or the organisation you
          represent) are the controller.
        </li>
      </ul>
      <p>
        If you need a separately signed data processing agreement — for example for procurement or
        Article 28 purposes — contact us at{" "}
        <a href="mailto:contact@stackshield.org">contact@stackshield.org</a> and we will provide
        one.
      </p>

      <h2 id="collect">2. Personal information we collect</h2>

      <h3>2.1 Information you give us</h3>
      <ul>
        <li>
          <strong>Account information.</strong> Your email address, and a password that we never see
          in plain text — it is passed to our authentication provider, Supabase Auth, which stores
          only a one-way hash. We also keep your user identifier, your plan, and timestamps relating
          to your account. At signup you confirm that you are at least 18 and accept our Terms of
          Service and this policy.
        </li>
        <li>
          <strong>Optional profile information.</strong> A username, a display name, and, if you
          choose to personalise reports, a report brand name. These are optional.
        </li>
        <li>
          <strong>Connected-provider information.</strong> When you connect Supabase, GitHub, or
          Vercel through their own sign-in screens, we receive OAuth access and refresh tokens, the
          scopes you approved, an account or installation identifier, and whichever project, team,
          or repository you select. We never ask you to paste a personal access token.
        </li>
        <li>
          <strong>Your AI provider key, if you connect one.</strong> The Ollama Cloud API key you
          paste, stored encrypted, together with the last four characters (so you can recognise
          which key is connected), the model you selected, and which slot it belongs to. See Section
          10.
        </li>
        <li>
          <strong>Telegram linking, if you opt in.</strong> A short-lived, single-use link code, and
          — once you send it to our bot — your Telegram chat identifier. If you later send{" "}
          <code>/disconnect</code> to the bot, we clear the identifier.
        </li>
        <li>
          <strong>Scan settings.</strong> Whether you want scheduled rescans (daily or weekly), the
          time you prefer, and the low-risk auto-merge setting for GitHub fixes.
        </li>
        <li>
          <strong>Support and contact messages.</strong> Your name, email address, message, and the
          technical details you choose to include. The contact form also processes a bot-check
          token.
        </li>
        <li>
          <strong>Waitlist email, if the beta is full.</strong> The email address you submit and
          which page you submitted it from.
        </li>
      </ul>

      <h3>2.2 Information we receive from the providers you connect</h3>
      <p>
        When you run a scan, we call the provider&apos;s API with your token and receive the
        technical material needed to find problems. What that means in practice:
      </p>
      <ul>
        <li>
          <strong>GitHub.</strong> The repository tree, and the contents of text files in the
          languages and formats we check (source, configuration, workflow, and environment files),
          skipping vendored and build directories. We also read the default branch name and file
          metadata. Fixes are delivered as pull requests you approve, except low-risk fixes you
          explicitly allow us to auto-merge.
        </li>
        <li>
          <strong>Supabase.</strong> Project metadata and database schema information: table and
          column names, row-level security settings, policy definitions, and function metadata. We
          do <strong>not</strong> read the rows in your database. Findings may include a column name
          that looks personal (for example a column called <code>email</code>), but not its
          contents.
        </li>
        <li>
          <strong>Vercel.</strong> Project settings, environment-variable names and the environments
          they are assigned to, domain and header configuration, and a list of recent preview
          deployments. We use names and settings to flag exposure; we do not need the values of your
          environment variables.
        </li>
      </ul>

      <h3>2.3 Findings and scan history</h3>
      <p>
        Each scan produces structured findings: a stable rule identifier, a severity and confidence,
        a category, a human-readable description, and location data such as a file path and line, a
        table name, or an environment-variable name. Where a finding relates to a credential, the
        matched value is reduced to a masked fragment — for example the first few and last few
        characters — enough for you to locate the value, never enough to use it.
      </p>
      <p>
        We store each scan&apos;s findings, severity summary, and timestamp for up to 30 days,
        linked to your account, so the dashboard can show history and so the next scan can tell you
        what is new. See Section 8.
      </p>

      <h3>2.4 Information collected automatically</h3>
      <ul>
        <li>
          <strong>Technical and request data.</strong> IP address, user agent, the endpoint
          requested, timestamps, response status, and timing. Our hosting and database providers
          process this to deliver the Service and defend it against abuse.
        </li>
        <li>
          <strong>Security and audit logs.</strong> When you sign in, connect or disconnect a
          provider, run a scan, apply a fix, or use an API key, we record an event with your user
          identifier and a timestamp. Failed authentication attempts record the attempted email
          address, IP address, user agent, and the reason for rejection. Logged values are scrubbed
          of tokens, keys, and secrets before they are written.
        </li>
        <li>
          <strong>Rate-limit counters.</strong> To keep the Service available we keep counters keyed
          either to your account or, for unauthenticated surfaces such as the instant scanner and
          the contact form, to your IP address.
        </li>
        <li>
          <strong>Bot checks.</strong> When Cloudflare Turnstile is enabled, it processes signals
          from your browser to decide whether you are human. It is used on signup, the waitlist, and
          the contact form, not to track you around the web.
        </li>
      </ul>

      <h3>2.5 Public instant scanner</h3>
      <p>
        The no-login scanner accepts a URL, fetches that page and the scripts it references, checks
        two well-known paths, and sends one request to see how the site answers a cross-origin
        request. It refuses private and internal network addresses. The URL you submit and your IP
        address are processed to run the scan and enforce a limit of five scans per minute per IP.
        Findings are returned to your browser and are <strong>not stored</strong>. If you scan a
        site you do not own, you confirm you are permitted to do so.
      </p>

      <h3>2.6 Content you or we make public</h3>
      <ul>
        <li>
          <strong>Security badge.</strong> If you generate a badge, the grade is rendered into an
          SVG image that you embed on your own site. We do not host a public badge page; the grade
          becomes public only because you publish it. Nothing else about your account is included.
        </li>
        <li>
          <strong>Receipt gallery.</strong> Our public gallery shows remediation receipts published
          by us. Entries are reviewed and redacted before publication — project references,
          repository names, deployment URLs, and key fragments are masked. We do not publish a
          customer receipt without that customer&apos;s consent.
        </li>
      </ul>

      <h3>2.7 Summary table</h3>
      <table>
        <thead>
          <tr>
            <th scope="col">Information</th>
            <th scope="col">Why we have it</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Email address, hashed password, user identifier</td>
            <td>Sign-in, account recovery, essential service notices</td>
          </tr>
          <tr>
            <td>Optional username, display name, report brand name</td>
            <td>Identifying your account and personalising reports</td>
          </tr>
          <tr>
            <td>
              Encrypted OAuth access and refresh tokens, scopes, account and project identifiers
            </td>
            <td>Running the scans and applying the fixes you approve</td>
          </tr>
          <tr>
            <td>Encrypted AI provider key, last four characters, selected model</td>
            <td>
              Routing your assistant requests through the provider you connected, under your own
              account
            </td>
          </tr>
          <tr>
            <td>Findings, severity, timestamps, masked fragments, remediation receipts</td>
            <td>Showing results, detecting new issues between scans, and proving what changed</td>
          </tr>
          <tr>
            <td>File paths, line numbers, table and column names, environment-variable names</td>
            <td>Locating issues and proposing accurate fixes</td>
          </tr>
          <tr>
            <td>Telegram chat identifier and single-use link codes</td>
            <td>Sending drift alerts only when you link your chat</td>
          </tr>
          <tr>
            <td>Scan schedule and preferred time</td>
            <td>Running the automatic rescans you asked for</td>
          </tr>
          <tr>
            <td>
              StackShield API keys, stored only as SHA-256 hashes and an eight-character prefix
            </td>
            <td>Letting MCP clients run scans as you, and letting you revoke that access</td>
          </tr>
          <tr>
            <td>Instant-scan URL and IP address</td>
            <td>Running the scan and enforcing per-IP limits; no account involved</td>
          </tr>
          <tr>
            <td>
              Subscription status, plan, current period end, Polar customer and subscription
              identifiers
            </td>
            <td>Applying your plan, showing billing, reconciling invoices and credits</td>
          </tr>
          <tr>
            <td>Billing name, address, tax identifier, and payment method</td>
            <td>
              Collected and held by Polar as merchant of record; we never receive or store your full
              card number
            </td>
          </tr>
          <tr>
            <td>Support messages, contact-form submissions, waitlist email</td>
            <td>Answering you, keeping a record, and telling you when a beta place opens</td>
          </tr>
          <tr>
            <td>Request logs, audit events, auth failures, rate-limit counters</td>
            <td>Keeping the Service secure, available, and debuggable</td>
          </tr>
        </tbody>
      </table>

      <h2 id="not-collected">3. What we deliberately do not collect</h2>
      <p>
        Some policies list everything a company could conceivably collect. Here is what we do not
        want and do not take:
      </p>
      <ul>
        <li>
          <strong>Your payment card number.</strong> Checkout, invoices, and tax are handled by
          Polar, our merchant of record. We receive subscription status and identifiers, not card
          data.
        </li>
        <li>
          <strong>Your date of birth, home address, or government identifiers.</strong> We ask you
          to confirm you are 18 or over; we do not ask when you were born.
        </li>
        <li>
          <strong>Precise location, contacts, photos, microphone, or camera.</strong> We do not
          request these permissions. Your approximate location may be inferred from your IP address
          by our network provider for security purposes.
        </li>
        <li>
          <strong>Special-category data.</strong> We do not ask for health, biometric, genetic,
          religious, political, trade-union, or criminal-offence information. Please do not send it
          to us.
        </li>
        <li>
          <strong>Your application&apos;s end-user records.</strong> We read schema metadata, not
          the rows in your database, and we do not want the personal data your application stores.
        </li>
        <li>
          <strong>Raw source code at rest.</strong> File contents are analysed in memory and not
          written to our database.
        </li>
        <li>
          <strong>Advertising or cross-site behavioural data.</strong> No ad pixels, no ad
          identifiers, no data brokers, no consumer profiles.
        </li>
      </ul>

      <h2 id="sources">4. Where the information comes from</h2>
      <ul>
        <li>
          <strong>From you</strong>, when you create an account, connect a provider, paste an AI
          key, link Telegram, set a schedule, contact support, join the waitlist, or submit a URL to
          the instant scanner.
        </li>
        <li>
          <strong>From your browser and device</strong>, as request metadata, IP address, user
          agent, and bot-check signals.
        </li>
        <li>
          <strong>From the providers you authorise</strong> — Supabase, GitHub, and Vercel — when we
          read the project material you asked us to scan.
        </li>
        <li>
          <strong>From our service providers</strong>, such as Polar (subscription status),
          Cloudflare (network and security telemetry), and Supabase (authentication events).
        </li>
        <li>
          <strong>From your use of the Service</strong>, as audit events, scan history, and
          rate-limit counters.
        </li>
      </ul>
      <p>
        We do not buy personal information from data brokers, and we do not enrich your account with
        data from public sources or marketing partners.
      </p>

      <h2 id="cookies">5. Cookies, local storage, and tracking</h2>
      <p>
        <strong>Your session is not stored in a cookie.</strong> StackShield keeps your signed-in
        session in your browser&apos;s local storage, and sends it to our servers as an
        authentication token on each request. Clearing site data signs you out.
      </p>
      <p>
        <strong>Strictly necessary storage.</strong> We use local storage for your session and for
        your cookie-banner choice. Cloudflare, which serves the site, may set security cookies
        needed to protect the Service (for example bot-management cookies), and Turnstile may set a
        challenge cookie when it is enabled. These are required for the Service to work safely and
        cannot be turned off.
      </p>
      <p>
        <strong>No analytics or advertising cookies today.</strong> We do not currently set
        analytics cookies and we do not use advertising cookies, pixels, or cross-site trackers. Our
        hosting provider produces aggregate traffic statistics for us at the edge; that data is not
        used to identify or profile you. If we introduce optional product analytics, we will ask for
        your consent first and update this policy and our <Link to="/cookies">Cookie Policy</Link>.
      </p>
      <p>
        <strong>Do Not Track and Global Privacy Control.</strong> We do not track you across other
        websites, so there is no cross-site activity for a Do Not Track signal to stop. We honour
        Global Privacy Control signals as opt-out requests for sale or sharing, and because we do
        neither, a GPC signal changes nothing in practice — but it is recorded as your preference
        where our systems support it.
      </p>

      <h2 id="use">6. How we use personal information</h2>
      <ul>
        <li>
          <strong>Delivering the Service.</strong> Authenticating you, connecting your providers,
          running scans, generating findings and fixes, applying the changes you approve, producing
          receipts, badges, and reports, running scheduled rescans, and sending the alerts you
          enabled.
        </li>
        <li>
          <strong>Billing and account administration.</strong> Applying your plan, enforcing plan
          limits, handling upgrades, downgrades, cancellations, and failed payments, and reconciling
          invoices with Polar.
        </li>
        <li>
          <strong>Security and abuse prevention.</strong> Enforcing rate limits and the beta signup
          cap, blocking automated abuse and credential guessing, protecting our infrastructure and
          that of the sites our scanner visits, detecting fraud, and investigating incidents.
        </li>
        <li>
          <strong>Support.</strong> Answering your questions, reproducing problems, and keeping a
          record of what we told you.
        </li>
        <li>
          <strong>Operating and improving the product.</strong> Debugging failures, measuring
          reliability and latency, understanding which features are used, and improving detection
          rules. Where we analyse usage, we prefer aggregated or de-identified data.
        </li>
        <li>
          <strong>Legal compliance.</strong> Keeping records the law requires, responding to lawful
          requests, enforcing our Terms, and establishing or defending legal claims.
        </li>
        <li>
          <strong>Service notices.</strong> Telling you about security issues, material changes to
          the Service, or changes to this policy. These are not marketing, and you cannot opt out of
          them while you have an account.
        </li>
      </ul>
      <p>
        <strong>What we never do with it:</strong> we do not sell it, rent it, trade it, share it
        for cross-context behavioural advertising, use it to build advertising profiles, or use your
        content to train AI models. We do not send marketing email; the only email we send is
        transactional or administrative.
      </p>
      <p>
        We may create aggregated or de-identified data (for example, counts of finding types across
        all scans) and use it to improve detection. We do not attempt to re-identify it, and we do
        not include your project identifiers or content in anything we publish.
      </p>

      <h2 id="legal-bases">7. Legal bases for processing (EEA and UK)</h2>
      <p>
        Where the GDPR or UK GDPR applies, we rely on the following bases. We do not rely on
        legitimate interests for advertising, because we do not advertise.
      </p>
      <table>
        <thead>
          <tr>
            <th scope="col">Purpose</th>
            <th scope="col">Information involved</th>
            <th scope="col">Legal basis</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Creating and operating your account, running scans and fixes, support</td>
            <td>Account, provider, project, and scan information; support messages</td>
            <td>Performance of a contract</td>
          </tr>
          <tr>
            <td>Security, abuse prevention, rate limiting, bot checks, incident response</td>
            <td>IP address, device and request data, logs, account identifiers</td>
            <td>
              Legitimate interests (protecting the Service and its users) and, where applicable,
              compliance with law
            </td>
          </tr>
          <tr>
            <td>Debugging, reliability, product improvement, aggregate analysis</td>
            <td>Usage and error logs, aggregated findings</td>
            <td>Legitimate interests (operating and improving a secure service)</td>
          </tr>
          <tr>
            <td>Billing, invoices, tax, accounting</td>
            <td>Subscription records and billing identifiers</td>
            <td>Performance of a contract and compliance with law</td>
          </tr>
          <tr>
            <td>Telegram drift alerts</td>
            <td>Chat identifier, alert text</td>
            <td>Consent, withdrawn by unlinking or sending /disconnect</td>
          </tr>
          <tr>
            <td>AI assistant features</td>
            <td>The prompts, text, code, or images you submit</td>
            <td>Consent, withdrawn by removing the key or not using the feature</td>
          </tr>
          <tr>
            <td>Legal claims and lawful requests</td>
            <td>Any information relevant to the request or claim</td>
            <td>Legitimate interests and compliance with law</td>
          </tr>
        </tbody>
      </table>
      <p>
        Where we rely on legitimate interests, we have assessed that the interest is not overridden
        by your rights and freedoms, and we keep the information involved to a minimum. You can
        object to that processing — see Section 14.
      </p>

      <h2 id="retention">8. How long we keep information</h2>
      <table>
        <thead>
          <tr>
            <th scope="col">Category</th>
            <th scope="col">Retention</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Account, profile, and settings</td>
            <td>
              While your account exists. Deleted immediately when you delete your account in
              Settings.
            </td>
          </tr>
          <tr>
            <td>OAuth access and refresh tokens</td>
            <td>
              While the connection exists. On disconnect we attempt to revoke the grant with the
              provider, then delete our copy.
            </td>
          </tr>
          <tr>
            <td>AI provider key</td>
            <td>Until you remove it or delete your account.</td>
          </tr>
          <tr>
            <td>Scan results, findings, and severity summaries</td>
            <td>
              Up to 30 days from the scan, then deleted automatically by our retention job, or
              immediately on account deletion.
            </td>
          </tr>
          <tr>
            <td>MCP API keys</td>
            <td>
              Until revoked or deleted with your account. Only the hash and prefix are stored.
            </td>
          </tr>
          <tr>
            <td>Rate-limit counters</td>
            <td>
              Counters keyed to your account are deleted with it. Counters keyed to an IP address
              contain only that address and a count; they are overwritten in place as new requests
              arrive and are not linked to an account or used to build a profile.
            </td>
          </tr>
          <tr>
            <td>Audit and error logs</td>
            <td>
              Kept for a limited period for security, debugging, and abuse prevention, under our
              hosting provider&apos;s log-retention settings. They are not used to reconstruct a
              deleted account.
            </td>
          </tr>
          <tr>
            <td>Email delivery records and suppression list</td>
            <td>
              Delivery records are kept for a limited period for auditing and abuse prevention. An
              email address that bounced or unsubscribed is kept on a suppression list so we do not
              contact it again.
            </td>
          </tr>
          <tr>
            <td>Support and contact messages</td>
            <td>
              While needed to resolve your request and for a reasonable period afterward, then
              deleted.
            </td>
          </tr>
          <tr>
            <td>Waitlist email</td>
            <td>Until the beta opens to you, you ask to be removed, or we close the list.</td>
          </tr>
          <tr>
            <td>Billing and tax records</td>
            <td>
              Held by Polar for as long as accounting and tax law requires. These records survive
              account deletion.
            </td>
          </tr>
          <tr>
            <td>Backups</td>
            <td>
              Encrypted backups held by our database provider may contain a deleted account for a
              short period until they rotate out, after which the data is gone. Backups are not used
              to restore individual accounts.
            </td>
          </tr>
        </tbody>
      </table>
      <p>
        To decide how long to keep something, we consider what the information is, how sensitive it
        is, why we have it, whether we can achieve the same purpose with less, and what the law
        requires. When a retention period ends, we delete the information or irreversibly anonymise
        it.
      </p>
      <p>
        <strong>Deleting your account yourself.</strong> Go to Settings → Account → Delete Account.
        On confirmation, your account, encrypted tokens, stored AI key, MCP keys, scan history,
        schedule, Telegram link, and associated records are deleted through cascading deletion, and
        any active subscription is revoked first so you are not billed again. There is no waiting
        period and no email request required.
      </p>

      <h2 id="sharing">9. Who we share information with</h2>
      <p>
        <strong>
          We do not sell your personal information, and we do not share it for advertising.
        </strong>{" "}
        We share it only with the providers that help us operate the Service, under contracts that
        limit them to processing it on our instructions, and with the providers you direct us to
        contact. Our current sub-processors are:
      </p>
      <table>
        <thead>
          <tr>
            <th scope="col">Provider</th>
            <th scope="col">Purpose</th>
            <th scope="col">Information processed</th>
            <th scope="col">Location</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Cloudflare</td>
            <td>
              Application hosting and delivery (Cloudflare Pages), network security, bot checks on
              signup and forms (Turnstile), and aggregate request analytics
            </td>
            <td>
              IP address, request and response metadata, and request content as it passes through
              the edge
            </td>
            <td>Global edge network</td>
          </tr>
          <tr>
            <td>Supabase</td>
            <td>Authentication, Postgres database, and file storage</td>
            <td>
              Account details, encrypted tokens, scan results, API key hashes, and gallery images
            </td>
            <td>United States</td>
          </tr>
          <tr>
            <td>Polar</td>
            <td>Payment processing and merchant of record</td>
            <td>
              Billing name, address, tax identifier, payment method, and subscription status,
              collected directly by Polar
            </td>
            <td>United States</td>
          </tr>
          <tr>
            <td>Resend</td>
            <td>Transactional email delivery (verification, password reset)</td>
            <td>Email address and message content</td>
            <td>United States</td>
          </tr>
          <tr>
            <td>Telegram</td>
            <td>Opt-in drift-alert delivery</td>
            <td>
              Chat identifier and alert text (only after you link your chat; cleared on /disconnect)
            </td>
            <td>Global</td>
          </tr>
          <tr>
            <td>Ollama Cloud</td>
            <td>AI assistant, under your own provider key</td>
            <td>
              The prompts, text, code, or screenshots you submit to the assistant (transient; we do
              not store them)
            </td>
            <td>Depends on your provider account and settings</td>
          </tr>
          <tr>
            <td>GitHub, and the Supabase and Vercel accounts you connect</td>
            <td>Scanning, and applying the fixes you approve, at your direction</td>
            <td>The project material you authorised us to read or change</td>
            <td>Their own infrastructure</td>
          </tr>
        </tbody>
      </table>
      <p>
        <strong>Connecting a provider.</strong> When you connect Supabase, GitHub, or Vercel, we
        exchange data with that provider at your direction. Their handling of it is governed by
        their own agreements with you.
      </p>
      <p>
        <strong>Other disclosures.</strong> We may also disclose information where we are legally
        required to; where necessary to enforce our Terms or protect the rights, safety, or property
        of StackShield, our users, or the public; to professional advisers under confidentiality;
        and as part of an actual or prospective merger, acquisition, financing, or sale of assets.
        If a transaction would transfer your information to a new controller, we will tell you
        before your information becomes subject to a different privacy policy.
      </p>
      <p>
        <strong>Sub-processor changes.</strong> We will update this table when we add or replace a
        sub-processor that processes personal information, and we will notify active users by email
        or in-app notice before a change materially affects their data.
      </p>

      <h2 id="ai">10. AI features and your own provider key</h2>
      <p>
        AI is optional and bring-your-own-key. If you never connect a provider key, no content is
        sent to an AI provider. If you do connect one (currently Ollama Cloud), the key is encrypted
        at rest, is used only to serve your own requests, and is never returned to your browser.
      </p>
      <ul>
        <li>
          <strong>What is sent.</strong> When you use the assistant, we send the messages you write
          and anything you include in them — for example a code snippet, an error message, or a
          screenshot you attach — to your AI provider, together with the instructions that tell the
          model how to answer and our own product knowledge. We do not send your stored scan
          history, your other projects, or your OAuth tokens.
        </li>
        <li>
          <strong>What is not sent.</strong> Scans and security fixes are produced by our own
          detection rules and applied through the provider API you authorised. Running a scan or
          applying a fix does not send your source code to an AI provider.
        </li>
        <li>
          <strong>Storage.</strong> We do not store your assistant conversations. Your provider may
          retain and process them under its own terms, which you accepted when you created that key.
          We do not control that retention, so please check your provider&apos;s policy before
          pasting sensitive material.
        </li>
        <li>
          <strong>No training by us.</strong> We do not use your content to train AI models. We do
          not control whether your AI provider uses data under your own account; that is governed by
          your agreement with them.
        </li>
        <li>
          <strong>Please do not paste other people&apos;s personal data</strong> into the assistant.
          If you attach a screenshot, remove anything you are not entitled to share.
        </li>
      </ul>

      <h2 id="security">11. Storage and security</h2>
      <p>
        OAuth access and refresh tokens and your AI provider key are stored{" "}
        <strong>encrypted at rest with AES-256-GCM</strong>, using a key held only in our server
        environment. They are never logged, never sent to your browser, and never stored in plain
        text. Data in transit is protected with TLS. StackShield MCP API keys are stored only as
        SHA-256 hashes; the raw key is shown once at creation and cannot be recovered afterwards.
      </p>
      <p>
        <strong>Least privilege.</strong> We request only the access needed for the features you
        use, and we ask you to approve the project, repository, or team at consent time. Tokens are
        refreshed server-side. When you disconnect, we attempt to revoke the grant with the provider
        — including revoking the GitHub OAuth grant and the Supabase refresh token — before deleting
        our copy.
      </p>
      <p>
        <strong>Redaction and minimisation.</strong> Logs are scrubbed of anything that looks like a
        token, key, secret, or password, and long values are truncated. Findings that involve a
        credential carry a masked fragment only. Raw file contents are not persisted.
      </p>
      <p>
        <strong>Access control.</strong> Production systems that store your data are reachable only
        with server-side credentials that never reach a browser, and our database enforces row-level
        security so one account cannot read another&apos;s records. Access is limited to what is
        necessary to operate the Service.
      </p>
      <p>
        No method of transmission or storage is perfectly secure, and no security tool can guarantee
        that nothing will go wrong. We cannot promise absolute security. If you believe your account
        or a connected token has been compromised, contact us immediately at{" "}
        <a href="mailto:contact@stackshield.org">contact@stackshield.org</a>.
      </p>

      <h2 id="incidents">12. Security incidents</h2>
      <p>
        If we become aware of a personal data breach affecting your information, we will notify
        affected users without undue delay, describing what happened, what information was involved,
        and what we are doing about it. Where the GDPR or UK GDPR applies, we will notify the
        relevant supervisory authority within 72 hours of becoming aware where the law requires it.
        Where the Kenya Data Protection Act applies, we will notify the Office of the Data
        Protection Commissioner and affected data subjects as that Act requires. We will take
        reasonable steps to contain, remediate, and learn from the incident.
      </p>

      <h2 id="transfers">13. International transfers</h2>
      <p>
        StackShield is operated from Kenya, and our providers process information in the United
        States and on a global network. Your information may therefore be processed in a country
        other than your own, where privacy laws may differ.
      </p>
      <p>
        Where the GDPR or UK GDPR requires safeguards for a transfer outside the EEA or UK, we rely
        on appropriate mechanisms — such as Standard Contractual Clauses, the UK International Data
        Transfer Addendum, or a provider&apos;s approved transfer framework — together with
        technical measures such as encryption in transit and at rest. You can ask us for more detail
        about the safeguards that apply to your information.
      </p>

      <h2 id="choices">14. Your choices and rights</h2>
      <p>
        <strong>Choices you can exercise yourself, right now:</strong>
      </p>
      <ul>
        <li>
          <strong>Disconnect a provider</strong> from Settings. We revoke the grant where the
          provider supports it and delete our copy of the token.
        </li>
        <li>
          <strong>Unlink Telegram</strong> from Settings, or send <code>/disconnect</code> to the
          bot. Alerts stop immediately.
        </li>
        <li>
          <strong>Remove your AI key</strong> from Settings. Assistant features stop working until
          you connect a key again.
        </li>
        <li>
          <strong>Revoke an MCP API key</strong> from Settings. Tools using it lose access at once.
        </li>
        <li>
          <strong>Delete your account</strong> in Settings. Your account data and scan history are
          deleted immediately, and an active subscription is cancelled as part of deletion.
        </li>
        <li>
          <strong>Change your cookie choice</strong> by clearing site data and choosing again in the
          banner.
        </li>
      </ul>
      <p>
        <strong>Rights you can ask us to exercise.</strong> Wherever you live, you can ask us to:
      </p>
      <ul>
        <li>
          Access your information (the &quot;right to access&quot;): confirm whether we hold personal
          information about you and give you a copy.
        </li>
        <li>Tell you the categories, sources, purposes, and recipients involved.</li>
        <li>Correct information that is inaccurate or incomplete.</li>
        <li>Delete information we no longer have a lawful reason to keep.</li>
        <li>Provide your information in a portable, machine-readable format.</li>
        <li>Restrict or object to processing based on legitimate interests.</li>
        <li>Withdraw consent you previously gave, such as Telegram alerts or AI features.</li>
        <li>Not be discriminated against for exercising these rights.</li>
      </ul>
      <p>
        Email <a href="mailto:contact@stackshield.org">contact@stackshield.org</a> to make a
        request. We respond within 30 days, and we may ask for information to confirm that you
        control the account before we act. If a request would affect another person&apos;s
        information, we will remove that part rather than refuse the whole request. If we decline a
        request, we will tell you why and how to appeal.
      </p>
      <p>
        You can use an authorised agent to submit a request on your behalf. We may ask for written
        permission signed by you, or a power of attorney, and we may still need to verify your
        identity directly.
      </p>
      <p>
        If you are not satisfied with our response, you can complain to your local supervisory
        authority, the UK Information Commissioner&apos;s Office, or — if you are in Kenya — the
        Office of the Data Protection Commissioner. We would appreciate the chance to resolve your
        concern first.
      </p>
      <h3 id="complaints">How to complain to us</h3>
      <p>
        If you have a concern about how we handle your personal information, email{" "}
        <a href="mailto:contact@stackshield.org">contact@stackshield.org</a> with the subject line
        &quot;Privacy complaint&quot;. We will acknowledge your complaint within 30 days and respond
        without undue delay. If you are not happy with our response, you can then complain to your
        local supervisory authority, the UK Information Commissioner&apos;s Office, or — if you are in
        Kenya — the Office of the Data Protection Commissioner.
      </p>

      <h2 id="us-rights">15. U.S. state privacy rights notice</h2>
      <p>
        This section applies to residents of U.S. states that have comprehensive privacy laws
        applicable to us, to the extent those laws grant the rights described below (the &quot;State
        Privacy Laws&quot;). It describes how we collect, use, and share personal information and
        the rights you may have. These rights are not absolute, and we may decline a request where
        the law permits.
      </p>
      <p>
        For this section, &quot;Personal Information&quot; means information that identifies,
        relates to, or could reasonably be linked with you, as those laws define it. It does not
        include information exempted from those laws, such as aggregated or de-identified data, or
        information about your business contacts acting in a commercial capacity where an exemption
        applies.
      </p>

      <h3>Your rights</h3>
      <ul>
        <li>
          <strong>Know and access.</strong> Request the categories of Personal Information we
          collect, the sources, the business purposes, the categories of third parties we disclose
          it to, and a copy of the specific information we hold about you.
        </li>
        <li>
          <strong>Correct.</strong> Ask us to correct inaccurate Personal Information.
        </li>
        <li>
          <strong>Delete.</strong> Ask us to delete Personal Information we collected from you.
        </li>
        <li>
          <strong>Portability.</strong> Receive a copy in a portable format, where the law provides
          that right.
        </li>
        <li>
          <strong>Opt out of sale or sharing.</strong>{" "}
          <strong>
            We do not sell Personal Information for money or other valuable consideration, and we do
            not share it for cross-context behavioural advertising.
          </strong>{" "}
          There is no sale or sharing to opt out of.
        </li>
        <li>
          <strong>Opt out of targeted advertising.</strong> We do not deliver targeted advertising
          based on your activity across other sites or services.
        </li>
        <li>
          <strong>Opt out of profiling.</strong> We do not use Personal Information for profiling or
          automated decision-making that produces legal or similarly significant effects. Scan
          grades are automated technical assessments of a project&apos;s configuration, not
          decisions about you.
        </li>
        <li>
          <strong>Appeal.</strong> Appeal a decision we make on your request.
        </li>
        <li>
          <strong>Nondiscrimination.</strong> Exercise these rights free from discrimination. We do
          not offer financial incentives for Personal Information.
        </li>
      </ul>

      <h3>Categories of Personal Information we collect, use, and disclose</h3>
      <p>
        The table below maps our practices to the categories used in the California Consumer Privacy
        Act (Cal. Civ. Code § 1798.140) and equivalent state laws, for the 12 months preceding the
        effective date of this policy and currently. Information you volunteer in free-form messages
        may contain other categories not listed.
      </p>
      <table>
        <thead>
          <tr>
            <th scope="col">Category</th>
            <th scope="col">Examples</th>
            <th scope="col">Sources</th>
            <th scope="col">Purposes</th>
            <th scope="col">Disclosed to</th>
            <th scope="col">Sold or shared</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Identifiers</td>
            <td>Email address, user identifier, username, display name, IP address</td>
            <td>You, your browser, connected providers</td>
            <td>Service delivery, security, support, billing</td>
            <td>Cloudflare, Supabase, Resend, Polar, Telegram (if you opt in)</td>
            <td>No</td>
          </tr>
          <tr>
            <td>Customer records and commercial information</td>
            <td>
              Plan, subscription status, current period end, customer and subscription identifiers
            </td>
            <td>You, Polar</td>
            <td>Billing, plan administration, support</td>
            <td>Supabase, Polar</td>
            <td>No</td>
          </tr>
          <tr>
            <td>Internet or other network activity</td>
            <td>Requests, endpoints, timestamps, user agent, scan activity</td>
            <td>Your use of the Service</td>
            <td>Security, debugging, availability, aggregate improvement</td>
            <td>Cloudflare, Supabase</td>
            <td>No</td>
          </tr>
          <tr>
            <td>Geolocation (approximate)</td>
            <td>Region or city inferred from IP address</td>
            <td>Your network connection</td>
            <td>Security, rate limiting, abuse prevention</td>
            <td>Cloudflare</td>
            <td>No</td>
          </tr>
          <tr>
            <td>Sensitive Personal Information</td>
            <td>
              Account credentials (stored hashed by our auth provider) and API or OAuth tokens
              (encrypted)
            </td>
            <td>You, connected providers</td>
            <td>
              Authentication and service delivery only; not used to infer characteristics about you
            </td>
            <td>Supabase, Cloudflare</td>
            <td>No</td>
          </tr>
          <tr>
            <td>Professional or employment information</td>
            <td>Company or brand name you optionally add to reports</td>
            <td>You</td>
            <td>Personalising reports</td>
            <td>Supabase</td>
            <td>No</td>
          </tr>
          <tr>
            <td>Inferences</td>
            <td>We do not build consumer profiles or draw inferences about you</td>
            <td>—</td>
            <td>—</td>
            <td>—</td>
            <td>No</td>
          </tr>
        </tbody>
      </table>
      <p>
        We do not knowingly collect, sell, or share the Personal Information of consumers under 16
        years of age. We do not use Sensitive Personal Information for any purpose other than
        providing the Service and securing it. We do not attempt to re-identify de-identified
        information except to test whether our de-identification complies with the law.
      </p>

      <h3>Exercising your rights</h3>
      <p>
        Submit requests to <a href="mailto:contact@stackshield.org">contact@stackshield.org</a> with
        the subject line &quot;Privacy request.&quot; Describe what you want and include enough
        detail for us to locate your account. You can also delete your account and most of your
        information yourself in Settings, which is faster than a request.
      </p>
      <p>
        We may need to verify your identity before acting, generally by confirming control of the
        email address on the account or by asking you to take an action while signed in.
        Verification is proportionate to the sensitivity of the request. If you use an authorised
        agent, we may require proof of their authority.
      </p>
      <p>
        If we deny a request, you may appeal by replying to our decision with the word
        &quot;Appeal.&quot; We will respond in writing within the period the law allows, explaining
        the outcome and any further step available to you, including how to contact your state
        attorney general.
      </p>

      <h3>Additional information for California residents</h3>
      <p>
        <strong>Shine the Light.</strong> Under California Civil Code § 1798.83, California
        residents may ask a business with which they have a business relationship primarily for
        personal, family, or household purposes for the names of third parties to which it disclosed
        certain personal information for those third parties&apos; direct marketing purposes, and
        the categories of information disclosed. We do not disclose personal information to third
        parties for their own direct marketing. If you wish to make a request anyway, email{" "}
        <a href="mailto:contact@stackshield.org">contact@stackshield.org</a> with the statement
        &quot;Shine the Light Request,&quot; your first and last name, and your mailing address, and
        certify that you are a California resident. We will not accept these requests by telephone
        or facsimile.
      </p>
      <p>
        <strong>Global Privacy Control.</strong> We honour GPC signals as opt-out requests for sale
        or sharing, as required by applicable law. Because we neither sell nor share personal
        information, no further action is needed.
      </p>

      <h3>Additional information for Nevada residents</h3>
      <p>
        Nevada residents may opt out of the sale of certain personal information for monetary
        consideration. We do not engage in those sales. If you would like to record an opt-out for
        the future, email <a href="mailto:contact@stackshield.org">contact@stackshield.org</a>.
      </p>

      <h2 id="eu-notice">16. Notice to European users</h2>
      <p>
        This section applies to individuals in the European Economic Area and the United Kingdom. In
        this section, &quot;personal data&quot; has the meaning given in the GDPR and UK GDPR.
      </p>
      <p>
        <strong>Controller.</strong> Santa Singh Sehra, trading as StackShield, is the controller
        for the personal data described in Section 2 as it relates to your use of the Service. For
        technical material from your projects, we act as a processor on your instructions. You can
        reach us at the details in Section 21.
      </p>
      <p>
        <strong>Establishment and representative.</strong> We do not have an establishment in the
        EEA or the UK. We apply the GDPR and UK GDPR to the extent we offer the Service to
        individuals there or monitor their behaviour. Our processing is occasional, does not involve
        special-category data or large-scale monitoring, and is unlikely to result in a high risk to
        individuals within the meaning of Article 27(2), so we rely on that exemption from
        appointing a representative. If you are in Europe and want a local point of contact, email
        us and we will respond directly.
      </p>
      <p>
        <strong>Legal bases.</strong> Our legal bases are set out in Section 7. Where we rely on
        consent, you can withdraw it at any time; withdrawal does not affect processing that already
        happened. Where we rely on legitimate interests, you can object.
      </p>
      <p>
        <strong>Your rights.</strong> You may request access, correction, deletion, restriction,
        portability, or object to processing, and you may withdraw consent. You can exercise these
        through the controls in Section 14 or by emailing{" "}
        <a href="mailto:contact@stackshield.org">contact@stackshield.org</a>. We may need to verify
        your identity. If we cannot fulfil a request, we will explain why, subject to legal limits.
      </p>
      <p>
        <strong>Complaints.</strong> You can complain to the data protection regulator in your
        habitual place of residence, place of work, or where the alleged infringement occurred. In
        the UK, that is the Information Commissioner&apos;s Office (Wycliffe House, Water Lane,
        Wilmslow, Cheshire SK9 5AF; telephone +44 303 123 1113; ico.org.uk). In the EEA, the contact
        details of your national regulator are available from the European Data Protection Board. We
        would welcome the chance to address your concern first.
      </p>
      <p>
        <strong>No automated decision-making with significant effects.</strong> We do not carry out
        automated decision-making or profiling that produces legal or similarly significant effects
        about you.
      </p>
      <p>
        <strong>Sensitive data.</strong> Please do not submit special-category data to us. If you
        choose to include it in a support message or assistant prompt, you consent to our processing
        it for the purpose you provided it, and you should not do so if you are not comfortable with
        that.
      </p>

      <h2 id="kenya">17. Notice to users in Kenya</h2>
      <p>
        We are operated from Kenya, so the Kenya Data Protection Act 2019 applies to our processing
        of your personal data. We process it in line with the principles of that Act: lawfulness,
        fairness and transparency; purpose limitation; data minimisation; accuracy; storage
        limitation; integrity and confidentiality; and accountability.
      </p>
      <p>
        You have the rights described in Section 14, and under the Act you may also ask to be
        informed about how your data is used, object to processing, and request that we correct or
        delete data that is false or misleading. You may exercise these rights by emailing{" "}
        <a href="mailto:contact@stackshield.org">contact@stackshield.org</a> and verifying that you
        control the account.
      </p>
      <p>
        If we transfer personal data outside Kenya, we do so with appropriate safeguards as required
        by the Act, including contractual protections and encryption. If you are not satisfied with
        our handling of a request or a complaint, you may contact the Office of the Data Protection
        Commissioner (ODPC) in Kenya.
      </p>

      <h2 id="children">18. Children</h2>
      <p>
        The Service is not directed to anyone under 18, and we do not knowingly collect personal
        information from children. You must confirm that you are at least 18 when you sign up; we do
        not collect your date of birth. If we learn that an account belongs to someone under 18, we
        will close it and delete the associated data. If you are a parent or guardian and believe a
        child has given us personal information, contact us and we will delete it.
      </p>

      <h2 id="other-sites">19. Other sites and services</h2>
      <p>
        The Service contains links to other websites and integrates with third-party services,
        including the providers you connect, Polar&apos;s checkout, Telegram, GitHub, Vercel,
        Supabase, and Ollama. Those services are not operated by us, and their own privacy policies
        apply. We are not responsible for their practices. We encourage you to read the privacy
        policy of any service you use, especially before you send it sensitive material.
      </p>

      <h2 id="changes">20. Changes to this policy</h2>
      <p>
        We may update this policy as the beta evolves. We will change the &quot;Last updated&quot;
        date above, and for material changes we will notify active users by email or in-app notice
        before the change takes effect. If a change would involve using your personal information
        for a new purpose, we will ask for your consent first where the law requires it. Continuing
        to use the Service after a change takes effect means you accept the updated policy; if you
        do not accept it, you can delete your account at any time.
      </p>

      <h2 id="contact">21. How to contact us</h2>
      <p>
        For privacy questions, data requests, security reports, or to ask for a data processing
        agreement:
      </p>
      <ul>
        <li>
          <strong>Email:</strong>{" "}
          <a href="mailto:contact@stackshield.org">contact@stackshield.org</a>
        </li>
        <li>
          <strong>Operator:</strong> Santa Singh Sehra, trading as StackShield, 5th Parklands,
          Parklands, Nairobi, Kenya. No company registration number; not VAT-registered.
        </li>
        <li>
          <strong>Subject line for requests:</strong> &quot;Privacy request&quot; or &quot;Security
          report&quot;, so it reaches the right queue
        </li>
      </ul>
      <p>
        You can also review our <Link to="/terms">Terms of Service</Link>,{" "}
        <Link to="/cookies">Cookie Policy</Link>, and <Link to="/refund">Refund Policy</Link>. If
        you have a question about an application we scanned, please contact the operator of that
        application — we cannot act on their behalf.
      </p>
    </LegalShell>
  );
}
