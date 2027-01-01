import { createFileRoute } from "@tanstack/react-router";
import { ToolScanPage, type ToolScanFaq } from "@/components/sentinel/ToolScanPage";

const faq: ToolScanFaq[] = [
  {
    q: "How do I run a security check on a v0 app?",
    a: "Deploy the app, then paste the live URL into the box above. The free scan reads your public pages and scripts and reports leaked keys, exposed files, missing headers and open Supabase tables with a score out of 100.",
  },
  {
    q: "What is checked on a v0 app?",
    a: "Keys shipped to the browser, /.env and /.git exposure, source maps, API docs, security headers, cookies, CORS, DNS email records, domain expiry, crawler access and a read-only Supabase table count.",
  },
  {
    q: "Do I need to install anything?",
    a: "No. The scan works from the outside on any public URL, like a browser visiting your site.",
  },
];

export const Route = createFileRoute("/v0-security-scan")({
  head: () => ({
    meta: [
      { title: "v0 Security Scan — Free Check for Leaked Keys & Open Tables | StackShield" },
      {
        name: "description",
        content:
          "Free security scan for v0 apps. Paste your URL to find leaked keys, exposed files, missing headers and open Supabase tables — no signup, read-only.",
      },
      { property: "og:title", content: "v0 Security Scan — StackShield" },
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://stackshield.org/v0-security-scan" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [{ rel: "canonical", href: "https://stackshield.org/v0-security-scan" }],
    scripts: [
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "FAQPage",
          mainEntity: faq.map(({ q, a }) => ({
            "@type": "Question",
            name: q,
            acceptedAnswer: { "@type": "Answer", text: a },
          })),
        }),
      },
    ],
  }),
  component: () => (
    <ToolScanPage
      tool="v0"
      title="v0 Security Scan — Free Check for Leaked Keys & Open Tables | StackShield"
      heading="Free v0 security scan"
      intro="v0 builds a full app from a prompt. Check what it shipped to the browser before you share the link."
      checks={[
        "Leaked API keys in HTML, scripts and source maps",
        "Supabase tables readable without a login (read-only count)",
        "Exposed /.env, /.git and backup files",
        "Missing security headers, cookie flags and HTTPS redirect",
        "CORS reflection and open API documentation",
        "SPF, DMARC and domain expiry warnings",
      ]}
      faq={faq}
    />
  ),
});
