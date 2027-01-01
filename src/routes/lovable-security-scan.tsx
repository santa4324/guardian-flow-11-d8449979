import { createFileRoute } from "@tanstack/react-router";
import { ToolScanPage, type ToolScanFaq } from "@/components/sentinel/ToolScanPage";

const faq: ToolScanFaq[] = [
  {
    q: "How do I run a security scan on my Lovable app?",
    a: "Paste your published Lovable URL or custom domain into the box above. The free scan reads your public pages and scripts, checks for leaked keys, hidden files, headers, DNS records and Supabase table access, and gives you a score out of 100.",
  },
  {
    q: "Can a Lovable preview link be scanned?",
    a: "No. Preview links stay private until you publish. Publish the app, then scan the published URL or connect a custom domain.",
  },
  {
    q: "Does the scan check my Supabase database?",
    a: "It checks a read-only row count. The scan finds your Supabase project URL and publishable key in your app files, then asks Supabase how many rows anonymous visitors can see, without downloading any row. Connect your project to see which tables and turn on RLS.",
  },
  {
    q: "Is the free scan read-only?",
    a: "Yes. StackShield only reads public files and sends read-only requests. Nothing on your app changes.",
  },
];

export const Route = createFileRoute("/lovable-security-scan")({
  head: () => ({
    meta: [
      { title: "Lovable Security Scan — Free Check for Leaked Keys & Open Tables | StackShield" },
      {
        name: "description",
        content:
          "Free security scan for Lovable apps. Paste your URL to find leaked API keys, exposed files, missing headers, open Supabase tables and more — no signup.",
      },
      { property: "og:title", content: "Lovable Security Scan — StackShield" },
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://stackshield.org/lovable-security-scan" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [{ rel: "canonical", href: "https://stackshield.org/lovable-security-scan" }],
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
      tool="Lovable"
      title="Lovable Security Scan — Free Check for Leaked Keys & Open Tables | StackShield"
      heading="Free Lovable security scan"
      intro="Lovable ships fast, and secrets can ship with it. Paste your live app URL to find leaked keys, open Supabase tables, exposed files and missing headers in seconds."
      checks={[
        "Leaked API keys and secrets in your built JavaScript",
        "Supabase tables readable by anonymous visitors (read-only count)",
        "Public /.env, /.git and database backups",
        "Source maps that expose your full source code",
        "Missing security headers, cookie flags and HTTPS redirect",
        "Email DNS records (SPF, DMARC) and domain expiry",
        "Search and AI crawler visibility",
      ]}
      faq={faq}
    />
  ),
});
