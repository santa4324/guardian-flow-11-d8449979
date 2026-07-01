import { createFileRoute } from "@tanstack/react-router";
import { LegalShell } from "./terms";

export const Route = createFileRoute("/cookies")({
  head: () => ({ meta: [{ title: "Cookie Policy — StackShield" }] }),
  component: CookiesPage,
});

const TODAY = new Date().toISOString().slice(0, 10);

function CookiesPage() {
  return (
    <LegalShell title="Cookie Policy" updated={TODAY}>
      <h2>Essential cookies</h2>
      <p>
        We use session and authentication cookies to keep you signed in and to remember your
        consent preferences. These cookies are required for StackShield to function and cannot be
        disabled.
      </p>

      <h2>Analytics cookies</h2>
      <p>
        We may use anonymous analytics cookies to understand which features are used and to
        improve the product. These are optional and only set if you accept the cookie banner.
      </p>

      <h2>Your choice</h2>
      <p>
        On your first visit you'll see an Accept / Decline banner. Your preference is stored in
        your browser's <code>localStorage</code> and can be reset by clearing site data.
      </p>
    </LegalShell>
  );
}
