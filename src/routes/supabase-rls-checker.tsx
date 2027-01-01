import { createFileRoute } from "@tanstack/react-router";
import { ToolScanPage, type ToolScanFaq } from "@/components/sentinel/ToolScanPage";

const faq: ToolScanFaq[] = [
  {
    q: "How can I check if my Supabase tables are public?",
    a: "Paste your live app URL above. The scan finds your Supabase project URL and publishable key in your page files, lists the tables, and asks Supabase for a row count as an anonymous visitor using limit=0. No row is downloaded.",
  },
  {
    q: "Does the checker show my table names?",
    a: "The free scan shows how many tables returned rows to anonymous visitors. Table names are shown after you connect your Supabase project, where you can also turn on RLS and fix the policies.",
  },
  {
    q: "What about Supabase RLS policies?",
    a: "A row count proves a table is readable without a login. Policy logic, write access and edge functions need owner access, so connect your project for the full RLS check.",
  },
  {
    q: "Is this read-only?",
    a: "Yes. The scan sends only read-only requests with the public key your app already ships to every browser.",
  },
];

export const Route = createFileRoute("/supabase-rls-checker")({
  head: () => ({
    meta: [
      { title: "Supabase RLS Checker — Free Check for Public Tables | StackShield" },
      {
        name: "description",
        content:
          "Free Supabase RLS checker. Paste your app URL to count tables readable by anonymous visitors, read-only, with no signup. Connect Supabase to see table names and fix RLS.",
      },
      { property: "og:title", content: "Supabase RLS Checker — StackShield" },
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://stackshield.org/supabase-rls-checker" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [{ rel: "canonical", href: "https://stackshield.org/supabase-rls-checker" }],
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
      tool="Supabase"
      title="Supabase RLS Checker — Free Check for Public Tables | StackShield"
      heading="Free Supabase RLS checker"
      intro="Broken Row Level Security is the most common leak in AI-built apps. Paste your app URL to count tables that answer anonymous users."
      checks={[
        "Tables readable by anonymous visitors (read-only count)",
        "Leaked service_role or secret keys in your app files",
        "Exposed /.env, /.git and source maps",
        "Security headers, cookies, CORS and HTTPS redirect",
        "Email DNS records and domain expiry",
        "Table names and policy fixes after you connect Supabase",
      ]}
      faq={faq}
    />
  ),
});
