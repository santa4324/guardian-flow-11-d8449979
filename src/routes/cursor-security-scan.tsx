import { createFileRoute } from "@tanstack/react-router";
import { ToolScanPage, type ToolScanFaq } from "@/components/sentinel/ToolScanPage";

const faq: ToolScanFaq[] = [
  {
    q: "How do I check the security of an app built with Cursor?",
    a: "Deploy the app, then paste the live URL into the box above. The free scan reads your public pages, scripts and source maps and lists leaked keys, exposed files and open Supabase tables with short fix steps.",
  },
  {
    q: "What does the free scan check?",
    a: "Up to 6 pages, all same-site scripts, source maps, hidden files like /.env and /.git, security headers, cookies, CORS, DNS email records, domain expiry, crawler visibility and a read-only Supabase table count.",
  },
  {
    q: "Can StackShield fix the findings?",
    a: "Yes. Connect Supabase, GitHub or Vercel. StackShield prepares each fix and applies it only after you approve it.",
  },
];

export const Route = createFileRoute("/cursor-security-scan")({
  head: () => ({
    meta: [
      { title: "Cursor Security Scan — Free Check for Leaked Keys & Open Tables | StackShield" },
      {
        name: "description",
        content:
          "Free security scan for apps built with Cursor. Paste your URL to find leaked keys, exposed files, missing headers and open Supabase tables — no signup.",
      },
      { property: "og:title", content: "Cursor Security Scan — StackShield" },
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://stackshield.org/cursor-security-scan" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [{ rel: "canonical", href: "https://stackshield.org/cursor-security-scan" }],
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
      tool="Cursor"
      title="Cursor Security Scan — Free Check for Leaked Keys & Open Tables | StackShield"
      heading="Free Cursor security scan"
      intro="You wrote it with Cursor. Check what the built app exposes to every visitor before launch."
      checks={[
        "Leaked API keys and secrets in public bundles",
        "Open Supabase tables (read-only row count)",
        "Exposed /.env, /.git, API docs and backups",
        "Public source maps with full source content",
        "Headers, cookies, CORS and HTTPS redirect",
        "DNS email records and domain expiry",
      ]}
      faq={faq}
    />
  ),
});
