# Prooflight fix list: stackshield.org

Scan of the website https://stackshield.org/ on 2027-01-01. Rules for: United States, European Union, United Kingdom.
1 to fix, 6 to review, 5 for the owner to answer, 124 with no issue found.

## Instructions for the AI agent

You are fixing problems an automated launch check found in this project.

1. Work through "Fix" first, then "Review". Each item lists the files and lines the scan saw under "Where".
2. Open each place, confirm the problem is real, and make the smallest change that removes it. Keep the project's existing style.
3. If an item is a false alarm, change nothing for it and say why in your summary.
4. Never weaken security to clear an item: do not turn off checks, delete tests, widen permissions or remove data.
5. Do not invent facts only the owner knows, such as a company address, a named privacy officer, prices or what data is collected. Leave a clear TODO and add it to your questions for the owner.
6. Do not act on "Owner questions". They need a person's decision. Repeat them to the owner.
7. When you finish, list what you changed per item number and what is left, then ask the owner to run Prooflight again.

## Fix (1)

### 1. Pages pass automated WCAG 2.2 AA tests

- Check id: `accessibility-automated`
- Problem: 3 WCAG test(s) failed on 7 element(s) across 4 page(s). 3 of them are rated critical or serious.
- Fix: Start with the critical and serious ones: Elements must meet minimum color contrast ratio thresholds, Elements must have their visible text as part of their accessible name, Links must be distinguishable without relying on color. Each problem under "What the scan saw" links to instructions. Then test with only a keyboard and with a screen reader, since automated tests cover only part of WCAG.
- Rule: ADA Title III (courts apply WCAG), 42 U.S.C. 12182 (United States); European Accessibility Act, Directive (EU) 2019/882, EN 301 549 (European Union); Equality Act 2010, s. 20, 29 (United Kingdom)
- Where:
  - [serious] Elements must meet minimum color contrast ratio thresholds (3 element(s)) https://dequeuniversity.com/rules/axe/4.14/color-contrast?application=axeAPI
  - [serious] Elements must have their visible text as part of their accessible name (3 element(s)) https://dequeuniversity.com/rules/axe/4.14/label-content-name-mismatch?application=axeAPI
  - [serious] Links must be distinguishable without relying on color (1 element(s)) https://dequeuniversity.com/rules/axe/4.14/link-in-text-block?application=axeAPI

## Review (6)

### 2. Privacy policy covers GDPR notice topics

- Check id: `privacy-policy-gdpr`
- Problem: The policy never mentions: right to access. The search is by keyword, so the policy may cover a topic in other words.
- Fix: Add a section on each of these: right to access. If the policy already covers one in other words, leave it as it is.
- Rule: GDPR, Art. 13(1)-(2) (European Union); UK GDPR, Art. 13(1)-(2) (United Kingdom)

### 3. SPF and DMARC stop others sending email as this domain

- Check id: `sec-email-spoofing`
- Problem: stackshield.org receives mail, and the DMARC policy is p=none, which only reports spoofed mail and still delivers it. Without these, scammers can send invoices and password-reset emails that appear to come from stackshield.org, and Gmail and Yahoo reject or junk bulk mail from the domain.
- Fix: Set a TXT record at _dmarc.stackshield.org: "v=DMARC1; p=quarantine; rua=mailto:dmarc@stackshield.org" once your own senders pass, then move to p=reject.
- Rule: FTC Act (unreasonable data security), 15 U.S.C. 45 (United States); GDPR, Art. 32 (European Union); UK GDPR, Art. 32 (United Kingdom); Google and Yahoo bulk sender requirements (inbox providers, not a statute), February 2024; RFC 7208, RFC 7489 (United States)
- Where:
  - SPF: v=spf1 include:_spf.mx.cloudflare.net ~all
  - DMARC: v=DMARC1; p=none; pct=100; rua=mailto:dmarcreports@lovable.dev

### 4. Privacy policy says how to complain to the business (UK)

- Check id: `eu-privacy-complaints-uk`
- Problem: The privacy policy gives no way to complain to the business itself. Since 19 June 2026 UK controllers must accept data protection complaints, acknowledge them within 30 days and respond without undue delay. A line about the ICO alone does not cover this.
- Fix: Add a "How to complain to us" section: an email or form for data protection complaints, a promise to acknowledge within 30 days, and the right to then complain to the ICO.
- Rule: Data Protection Act 2018 as amended by the Data (Use and Access) Act 2025, s. 164A (from 19 June 2026) (United Kingdom)

### 5. Visitors can reopen cookie settings to change their mind

- Check id: `eu-consent-withdraw-link`
- Problem: The site shows a cookie banner, but the scan found no footer link or floating button that reopens it. Visitors who accepted have no clear way to withdraw their consent, which must be as easy as giving it.
- Fix: Add a "Cookie settings" link to the footer of every page (or the consent tool's floating button) that reopens the banner, so withdrawing consent is as easy as giving it.
- Rule: GDPR; ePrivacy Directive, GDPR Art. 7(3); ePrivacy Art. 5(3) (European Union); UK GDPR; PECR, UK GDPR Art. 7(3); PECR reg. 6 (United Kingdom)

### 6. A second accessibility engine finds nothing new

- Check id: `deep-equal-access`
- Problem: IBM Equal Access found 8 failure(s) under 3 rule(s) on 4 page(s) that axe-core did not report on the same element. Each engine catches problems the other misses.
- Fix: Fix each problem under "What the scan saw". Search the rule name in the IBM Equal Access rule list (https://able.ibm.com/rules/) for instructions.
- Rule: ADA Title III (courts apply WCAG), 42 U.S.C. 12182; WCAG 2.2 AA (IBM Equal Access rules) (United States); European Accessibility Act, Directive (EU) 2019/882, EN 301 549; WCAG 2.2 AA (IBM Equal Access rules) (European Union); Equality Act 2010, s. 20, 29; WCAG 2.2 AA (IBM Equal Access rules) (United Kingdom)
- Where:
  - aria_id_unique (6): The 'id' "faq-answer-0" specified for the ARIA property 'aria-controls' value is not valid e.g. <button class="flex gap-3 items-center w-full text-left" aria-expanded="false" aria-controls="faq-answer-0">
  - frame_title_exists (1): Inline frame does not have a 'title' attribute e.g. <iframe height="1" width="1" style="position: absolute; top: 0px; left: 0px; border-width: medium; border-style: none; border-color: currentcolor; border-image: none; visibility: hidden;">
  - skip_main_exists (1): The page does not provide a way to quickly navigate to the main content (ARIA "main" landmark or a skip link) e.g. <body>

### 7. DNS names which companies may issue certificates (CAA)

- Check id: `deep-caa`
- Problem: stackshield.org has no CAA record, so any certificate authority may issue a certificate for it. A CAA record is optional, but it limits who can issue a certificate that impersonates the site.
- Fix: Add a CAA record naming only the certificate authority your host uses, such as: 0 issue "letsencrypt.org". Most DNS providers have a CAA record type.
- Rule: FTC Act (unreasonable data security), 15 U.S.C. 45; best practice: RFC 8659, CA/Browser Forum Baseline Requirements 3.2.2.8 (United States); GDPR, Art. 32; best practice: RFC 8659, CA/Browser Forum Baseline Requirements 3.2.2.8 (European Union); UK GDPR, Art. 32; best practice: RFC 8659, CA/Browser Forum Baseline Requirements 3.2.2.8 (United Kingdom)

## Owner questions (5)

- **Privacy settings on the platform that runs this site** (`hosting-platform`). The site appears to run on Cloudflare (proxy or Pages). To do: Cloudflare can add security headers and has a cookie-free analytics option. The site behind it still needs its own consent tool if it uses trackers.
- **Database rules protect data the browser can reach** (`sec-backend-rules`). The browser talks to Supabase directly with a public key. That key is fine to publish only if the database rules stop each visitor from reading or changing other people's records. The scan cannot read those rules from outside. To do: In Supabase, open Table Editor and confirm "RLS enabled" on every table and view in the public schema, with no policy that is just "using (true)" on private data. Then try reading another user's row with the public key to prove it fails.
- **security.txt tells researchers how to report a problem** (`sec-security-txt`). The site has no /.well-known/security.txt file (RFC 9116), so someone who finds a hole has no published way to tell you, and may post it publicly instead. To do: Answer: where should a security researcher report a problem? Publish that at /.well-known/security.txt, for example "Contact: mailto:security@yourdomain" and "Expires: " with a date under a year out.
- **Sites with user uploads have a DMCA agent and repeat-infringer policy** (`us-dmca-agent`). The site lets users post content (per its terms), but the terms never mention a DMCA or copyright agent, a repeat-infringer policy. Without both, the site loses the DMCA safe harbor and can be sued for what users upload. To do: Is a designated agent registered for this business at dmca.copyright.gov (renewed every three years)? Add a "Copyright and DMCA" section to the terms with that agent's contact details and a policy of closing repeat infringers' accounts.
- **Email from this domain is signed (DKIM)** (`deep-dkim`). None of the 7 common DKIM selector names (google, default, selector1, selector2, k1, s1, mail) has a key at stackshield.org. Providers can use other names, so the domain may still sign its mail. To do: Ask your email provider which DKIM selector it uses and check that "<selector>._domainkey.stackshield.org" has a TXT record. Without DKIM, Gmail and Yahoo junk or reject bulk mail, and DMARC cannot pass for mail sent through third parties.

---

An automated scan produced this report. It is not legal advice. A report with no issues found does not mean a site or app is compliant or safe from lawsuits, because the scan checks only what software can see. Have a qualified lawyer review anything that matters.
