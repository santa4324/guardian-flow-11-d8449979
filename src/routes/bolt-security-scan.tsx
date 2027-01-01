import { createFileRoute } from "@tanstack/react-router";
import { ToolScanPage, type ToolScanFaq } from "@/components/sentinel/ToolScanPage";

const faq: ToolScanFaq[] = [
  {
    q: "How do I check if my Bolt app leaks API keys?",
    a: "Paste your published Bolt URL or custom domain into the box above. The free scan reads your public pages, scripts and source maps, and lists any leaked keys with short fix steps and a score out of 100.",
  },
  {
    q: "What does the scan check on a Bolt app?",
    a: "Leaked keys in the built files, exposed /.env and /.git, source maps, security headers, cookies, CORS, email DNS records, domain expiry, AI crawler access and a read-only count of open Supabase tables.",
  },
  {
    q: "Does the free scan change anything on my app?",
    a: "No. It only reads public files and sends read-only requests. Fixes happen only after you connect your project and approve them.",
  },
];

export const Route = createFileRoute("/bolt-security-scan")({
  head: () => ({
    meta: [
      { title: "Bolt Security Scan — Free Check for Leaked Keys & Exposed Files | StackShield" },
      {
        name: "description",
        content:
          "Free security scan for Bolt apps. Paste your URL to find leaked keys, exposed files, missing headers and open Supabase tables before launch — no signup.",
      },
      { property: "og:title", content: "Bolt Security Scan — StackShield" },
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://stackshield.org/bolt-security-scan" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [{ rel: "canonical", href: "https://stackshield.org/bolt-security-scan" }],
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
      tool="Bolt"
      title="Bolt Security Scan — Free Check for Leaked Keys & Exposed Files | StackShield"
      heading="Free Bolt security scan"
      intro="Check what your Bolt app exposes before real users see it. Paste your URL and get a read-only security scan in seconds."
      checks={[
        "Leaked API keys and secrets in public files",
        "Supabase tables open to anonymous readers (read-only count)",
        "Exposed /.env, /.git and database backups",
        "Public source maps and API documentation",
        "Security headers, cookies, CORS and HTTPS redirect",
        "SPF, DMARC, domain expiry and crawler visibility",
      ]}
      faq={faq}
    />
  ),
});
