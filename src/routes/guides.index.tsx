import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, BookOpen } from "lucide-react";
import { GUIDES, SITE_URL } from "@/lib/guides";

export const Route = createFileRoute("/guides/")({
  head: () => ({
    meta: [
      {
        title: "Vibe-Coding Security Guides: RLS, Leaked Keys | StackShield",
      },
      {
        name: "description",
        content:
          "Practical security guides for vibe-coded apps: fix Supabase RLS, find leaked API keys, and run a pre-launch security check before your first real user.",
      },
      { property: "og:title", content: "Vibe-Coding Security Guides | StackShield" },
      {
        property: "og:description",
        content:
          "Practical security guides for vibe-coded apps: Supabase RLS, leaked keys, CORS, and pre-launch checklists.",
      },
      { property: "og:type", content: "website" },
      { property: "og:url", content: `${SITE_URL}/guides` },
      { name: "twitter:card", content: "summary" },
    ],
    links: [{ rel: "canonical", href: `${SITE_URL}/guides` }],
    scripts: [
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "CollectionPage",
          name: "StackShield Security Guides",
          url: `${SITE_URL}/guides`,
          description:
            "Security guides for vibe-coded apps built with Lovable, Bolt, v0, Cursor, or Replit.",
          hasPart: GUIDES.map((g) => ({
            "@type": "Article",
            headline: g.title,
            url: `${SITE_URL}/guides/${g.slug}`,
            dateModified: g.updated,
          })),
        }),
      },
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "ItemList",
          name: "StackShield Security Guides",
          itemListElement: GUIDES.map((g, i) => ({
            "@type": "ListItem",
            position: i + 1,
            url: `${SITE_URL}/guides/${g.slug}`,
            name: g.title,
          })),
        }),
      },
    ],
  }),
  component: GuidesIndex,
});

function GuidesIndex() {
  return (
    <div className="min-h-screen w-full bg-background text-foreground">
      <div className="mx-auto max-w-3xl px-6 py-16">
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <BookOpen className="h-4 w-4 text-primary" />
          <span>StackShield Guides</span>
        </div>
        <h1 className="mt-4 text-4xl font-semibold tracking-tight">
          Ship your vibe-coded app <span className="text-gradient">securely.</span>
        </h1>
        <p className="mt-4 text-lg leading-7 text-muted-foreground">
          Practical, no-fluff guides for apps built with Lovable, Bolt, v0, Cursor, or Replit —
          written by the team behind StackShield's scanner.
        </p>

        <div className="mt-12 flex flex-col divide-y divide-border/40">
          {GUIDES.map((guide) => (
            <Link
              key={guide.slug}
              to="/guides/$slug"
              params={{ slug: guide.slug }}
              className="group flex flex-col gap-2 py-6"
            >
              <h2 className="text-xl font-semibold leading-7 group-hover:text-primary">
                {guide.title}
              </h2>
              <p className="text-sm leading-6 text-muted-foreground">{guide.description}</p>
              <span className="mt-1 inline-flex items-center gap-1 text-sm font-medium text-primary">
                Read guide
                <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
              </span>
            </Link>
          ))}
        </div>

        <div className="glass-panel mt-16 rounded-2xl p-6">
          <h2 className="text-lg font-semibold">Want this run against your app automatically?</h2>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            StackShield scans your Supabase, GitHub, and Vercel setup for these exact issues — and
            drafts the fixes for your approval.
          </p>
          <Link
            to="/scan-instant"
            className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-all hover:translate-y-[-1px]"
          >
            Run a free scan
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>
    </div>
  );
}
