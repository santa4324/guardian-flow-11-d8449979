import { createFileRoute, Link, useParams } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight, Check } from "lucide-react";
import { GUIDES, SITE_URL, getGuide } from "@/lib/guides";

export const Route = createFileRoute("/guides/$slug")({
  // Static content: no loader. head() reads params directly so SSR emits
  // per-slug title/description/canonical/JSON-LD.
  head: ({ params }) => {
    const guide = getGuide(params.slug);
    if (!guide) return { meta: [{ title: "Guide not found — StackShield" }] };

    const url = `${SITE_URL}/guides/${guide.slug}`;

    return {
      meta: [
        { title: `${guide.title} — StackShield` },
        { name: "description", content: guide.description },
        { name: "author", content: "StackShield" },
        { property: "og:title", content: guide.title },
        { property: "og:description", content: guide.description },
        { property: "og:type", content: "article" },
        { property: "og:url", content: url },
        { property: "og:site_name", content: "StackShield" },
        { name: "twitter:card", content: "summary_large_image" },
        { name: "twitter:title", content: guide.title },
        { name: "twitter:description", content: guide.description },
      ],
      links: [{ rel: "canonical", href: url }],
      scripts: [
        {
          type: "application/ld+json",
          children: JSON.stringify({
            "@context": "https://schema.org",
            "@type": "Article",
            headline: guide.title,
            description: guide.description,
            dateModified: guide.updated,
            datePublished: guide.updated,
            author: { "@type": "Organization", name: "StackShield" },
            publisher: { "@type": "Organization", name: "StackShield" },
            mainEntityOfPage: url,
          }),
        },
        {
          type: "application/ld+json",
          children: JSON.stringify({
            "@context": "https://schema.org",
            "@type": "BreadcrumbList",
            itemListElement: [
              {
                "@type": "ListItem",
                position: 1,
                name: "Home",
                item: `${SITE_URL}/`,
              },
              {
                "@type": "ListItem",
                position: 2,
                name: "Guides",
                item: `${SITE_URL}/guides`,
              },
              {
                "@type": "ListItem",
                position: 3,
                name: guide.title,
                item: url,
              },
            ],
          }),
        },
        {
          type: "application/ld+json",
          children: JSON.stringify({
            "@context": "https://schema.org",
            "@type": "FAQPage",
            mainEntity: [
              {
                "@type": "Question",
                name: guide.heading,
                acceptedAnswer: { "@type": "Answer", text: guide.answer },
              },
            ],
          }),
        },
      ],
    };
  },
  ssr: true,
  component: GuideArticle,
});

function GuideArticle() {
  const { slug } = useParams({ from: "/guides/$slug" });
  const guide = getGuide(slug);

  if (!guide) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-4 text-foreground">
        <div className="text-center">
          <p className="text-sm">Guide not found.</p>
          <Link
            to="/guides"
            className="mt-3 inline-block text-sm font-medium text-primary hover:underline"
          >
            Browse all guides
          </Link>
        </div>
      </div>
    );
  }

  const otherGuides = GUIDES.filter((g) => g.slug !== guide.slug).slice(0, 3);

  return (
    <article className="min-h-screen w-full bg-background text-foreground">
      <div className="mx-auto max-w-3xl px-6 py-16">
        <Link
          to="/guides"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          All guides
        </Link>

        <h1 className="mt-6 text-4xl font-semibold leading-tight tracking-tight">
          {guide.heading}
        </h1>

        {/* Direct answer block — the AEO quotable paragraph */}
        <div className="glass-panel mt-8 rounded-2xl border-l-2 border-l-primary p-5">
          <p className="text-sm font-semibold uppercase tracking-widest text-primary">
            Quick answer
          </p>
          <p className="mt-2 leading-7 text-foreground/90">{guide.answer}</p>
        </div>

        <div className="mt-10 flex flex-col gap-10">
          {guide.sections.map((section) => (
            <section key={section.heading}>
              <h2 className="text-2xl font-semibold tracking-tight">{section.heading}</h2>
              <div className="mt-3 flex flex-col gap-3">
                {section.paragraphs.map((p, i) => (
                  <p key={i} className="leading-7 text-muted-foreground">
                    {p}
                  </p>
                ))}
              </div>
              {section.list && (
                <ul className="mt-4 flex flex-col gap-2">
                  {section.list.map((item, i) => (
                    <li
                      key={i}
                      className="flex items-start gap-2 text-sm leading-6 text-muted-foreground"
                    >
                      <Check className="mt-1 h-4 w-4 shrink-0 text-primary" />
                      <span className="font-mono text-[13px]">{item}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ))}
        </div>

        {/* Conclusion + CTA */}
        <div className="glass-panel mt-14 rounded-2xl p-6">
          <p className="leading-7 text-foreground/90">{guide.conclusion}</p>
          <Link
            to="/scan-instant"
            className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-all hover:translate-y-[-1px]"
          >
            Run a free scan
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        {/* Internal linking: related guides */}
        <div className="mt-14 border-t border-border/40 pt-8">
          <h2 className="text-sm font-semibold uppercase tracking-widest text-muted-foreground">
            Keep reading
          </h2>
          <div className="mt-4 flex flex-col gap-3">
            {otherGuides.map((g) => (
              <Link
                key={g.slug}
                to="/guides/$slug"
                params={{ slug: g.slug }}
                className="group flex items-baseline justify-between gap-4"
              >
                <span className="font-medium leading-6 group-hover:text-primary">{g.title}</span>
                <ArrowRight className="h-4 w-4 shrink-0 self-center text-muted-foreground transition-transform group-hover:translate-x-0.5" />
              </Link>
            ))}
          </div>
        </div>
      </div>
    </article>
  );
}
