import { createFileRoute, Link } from "@tanstack/react-router";
import { LegalShell } from "./terms";

export const Route = createFileRoute("/accessibility")({
  head: () => ({
    meta: [
      { title: "Accessibility Statement — StackShield" },
      { name: "description", content: "StackShield's commitment to accessibility and our ongoing efforts to make the platform usable for everyone." },
      { property: "og:title", content: "Accessibility Statement — StackShield" },
      { property: "og:description", content: "Our commitment to making StackShield accessible to all users." },
      { property: "og:url", content: "https://stackshield.org/accessibility" },
    ],
    links: [{ rel: "canonical", href: "https://stackshield.org/accessibility" }],
  }),
  component: AccessibilityPage,
});

const UPDATED = "August 24, 2026";

function AccessibilityPage() {
  return (
    <LegalShell title="Accessibility Statement" updated={UPDATED}>
      <p>
        StackShield is committed to ensuring digital accessibility for all users, including people
        with disabilities. We are continually improving the user experience for everyone and applying
        the relevant accessibility standards.
      </p>

      <h2>Conformance status</h2>
      <p>
        We aim for <strong>WCAG 2.1 Level AA</strong> conformance across the StackShield web
        application. We recognize that accessibility is an ongoing effort and are actively working to
        address any areas where we fall short.
      </p>

      <h2>What we've done</h2>
      <ul>
        <li>
          <strong>Semantic HTML</strong> — All pages use proper heading hierarchy, landmark regions
          (header, main, footer), and meaningful element names.
        </li>
        <li>
          <strong>Form labels</strong> — Every form input has an associated label or visible
          description. Required fields are marked.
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
          <strong>Screen reader support</strong> — ARIA labels and roles are used where native HTML
          semantics are insufficient. Status messages and loading states are announced to assistive
          technologies.
        </li>
        <li>
          <strong>Error identification</strong> — Form validation errors are clearly described in
          text and associated with the relevant input field.
        </li>
        <li>
          <strong>Responsive design</strong> — The application is usable across viewport sizes from
          320px to 2560px+.
        </li>
      </ul>

      <h2>Known limitations</h2>
      <p>
        We are aware of the following areas where accessibility can be improved:
      </p>
      <ul>
        <li>
          <strong>Terminal-style scan output</strong> — The live scan terminal uses a monospace
          scrolling log. We provide a summary view alongside it for users who cannot parse the raw
          terminal output.
        </li>
        <li>
          <strong>Third-party content</strong> — Some pages link to external services (Supabase,
          GitHub, Vercel) whose accessibility we do not control.
        </li>
        <li>
          <strong>Animated transitions</strong> — Page transitions use motion. Users who prefer
          reduced motion can enable the <code>prefers-reduced-motion</code> system setting, which
          we respect.
        </li>
      </ul>

      <h2>Testing approach</h2>
      <p>
        We test accessibility using:
      </p>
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
