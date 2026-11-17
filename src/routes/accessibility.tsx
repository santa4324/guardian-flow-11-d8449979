import { createFileRoute, Link } from "@tanstack/react-router";
import { LegalShell } from "./terms";

export const Route = createFileRoute("/accessibility")({
  head: () => ({
    meta: [
      { title: "Accessibility Statement — StackShield" },
      {
        name: "description",
        content:
          "StackShield's commitment to accessibility and our ongoing efforts to make the platform usable for everyone.",
      },
      { property: "og:title", content: "Accessibility Statement — StackShield" },
      {
        property: "og:description",
        content: "Our commitment to making StackShield accessible to all users.",
      },
      { property: "og:url", content: "https://stackshield.org/accessibility" },
    ],
    links: [{ rel: "canonical", href: "https://stackshield.org/accessibility" }],
  }),
  component: AccessibilityPage,
});

const UPDATED = "November 17, 2026";

function AccessibilityPage() {
  return (
    <LegalShell title="Accessibility Statement" updated={UPDATED}>
      <p>
        StackShield is committed to ensuring digital accessibility for all users, including people
        with disabilities. We are continually improving the user experience for everyone and
        applying the relevant accessibility standards.
      </p>

      <h2>Conformance status</h2>
      <p>
        We aim for <strong>WCAG 2.1 Level AA</strong> conformance across the StackShield web
        application. This statement describes where the product stands today rather than a claim of
        full conformance: the known limitations below are the gaps we are aware of, and we welcome
        reports of ones we have missed.
      </p>
      <p>
        StackShield is a website. It does not rely on audio, video, or timed interaction, so the
        accessibility work that matters most here is structure, labelling, keyboard operation, and
        contrast — the things a screen reader, braille display, or switch device needs in order to
        convey the page.
      </p>

      <h2>What we've done</h2>
      <ul>
        <li>
          <strong>Semantic HTML</strong> — Pages use a heading hierarchy, landmark regions (header,
          navigation, main, footer), native buttons and links, and a skip link that moves focus to
          the main content.
        </li>
        <li>
          <strong>Form labels</strong> — Inputs have an associated label or an accessible name,
          required fields are marked, and validation errors are announced when they appear.
        </li>
        <li>
          <strong>Keyboard navigation</strong> — All interactive elements (buttons, links, form
          inputs, dialogs) are reachable and operable via keyboard alone. Focus indicators are
          visible.
        </li>
        <li>
          <strong>Color contrast</strong> — Text and interactive elements meet or exceed the 4.5:1
          contrast ratio for normal text and 3:1 for large text.
        </li>
        <li>
          <strong>Screen reader support</strong> — Native HTML is used first, with ARIA only where
          it fills a gap. Errors, sign-in progress, scan progress, and assistant replies are exposed
          as live regions, so they are announced instead of appearing silently.
        </li>
        <li>
          <strong>Error identification</strong> — Form errors are described in text and announced as
          soon as they appear, rather than only changing colour or position.
        </li>
        <li>
          <strong>Responsive design</strong> — The application is usable across viewport sizes from
          320px to 2560px+.
        </li>
      </ul>

      <h2>Known limitations</h2>
      <p>We are aware of the following areas where accessibility can be improved:</p>
      <ul>
        <li>
          <strong>Terminal-style scan output</strong> — The live scan terminal is a monospace
          scrolling log. It is exposed as a polite live region and we provide a summary view
          alongside it, but long runs produce a lot of announcements.
        </li>
        <li>
          <strong>Downloadable checklist PDF</strong> — Our readiness checklist is delivered as a
          PDF, which may not be fully tagged for screen readers. Email us and we will send an
          accessible version.
        </li>
        <li>
          <strong>Bot protection</strong> — Cloudflare Turnstile runs on signup and our forms. It is
          a third-party challenge and can be a barrier for some users; contact us if you cannot
          complete it.
        </li>
        <li>
          <strong>Third-party content</strong> — Some pages link to external services (Supabase,
          GitHub, Vercel, Polar) whose accessibility we do not control.
        </li>
      </ul>

      <h2>Testing approach</h2>
      <p>We test accessibility using:</p>
      <ul>
        <li>Manual keyboard-only navigation testing</li>
        <li>axe DevTools automated scanning</li>
        <li>WAVE Web Accessibility Evaluation Tool</li>
        <li>Browser zoom testing up to 200%</li>
        <li>Screen reader testing (VoiceOver on macOS)</li>
      </ul>

      <h2>Feedback</h2>
      <p>
        We welcome your feedback on the accessibility of StackShield. If you encounter an
        accessibility barrier or have suggestions for improvement, please contact us at{" "}
        <a href="mailto:contact@stackshield.org">contact@stackshield.org</a>. We take all
        accessibility reports seriously and aim to respond within 5 business days.
      </p>

      <h2>Enforcement</h2>
      <p>
        If you are not satisfied with our response, you have the right to escalate your concern.
        Depending on your jurisdiction, you may contact your national accessibility enforcement
        body. We are committed to working with you to resolve any issues.
      </p>
    </LegalShell>
  );
}
