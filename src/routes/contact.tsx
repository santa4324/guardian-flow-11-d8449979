import { createFileRoute, Link } from "@tanstack/react-router";
import { ShieldCheck, Mail } from "lucide-react";
import { StackShieldFooter } from "@/components/sentinel/Footer";

export const Route = createFileRoute("/contact")({
  head: () => ({
    meta: [
      { title: "Contact — StackShield" },
      { name: "description", content: "Get in touch with StackShield for questions, security reports, or feedback about our pre-launch security scanner." },
      { property: "og:title", content: "Contact — StackShield" },
      { property: "og:description", content: "Reach the StackShield team for questions, security reports, or product feedback." },
      { property: "og:url", content: "https://stackshield.org/contact" },
    ],
    links: [{ rel: "canonical", href: "https://stackshield.org/contact" }],
  }),
  component: ContactPage,
});

const CONTACT_EMAIL = "contact@stackshield.org";

function ContactPage() {
  return (
    <div className="flex min-h-screen flex-col bg-zinc-950 text-zinc-100">
      <header className="border-b border-white/5 px-6 py-4">
        <div className="mx-auto flex max-w-3xl items-center justify-between">
          <Link to="/" className="flex items-center gap-2 text-sm text-zinc-300 hover:text-white">
            <ShieldCheck className="h-4 w-4 text-emerald-400" /> STACKSHIELD
          </Link>
        </div>
      </header>
      <main className="mx-auto w-full max-w-2xl flex-1 px-6 py-12">
        <h1 className="text-3xl font-semibold tracking-tight">Contact</h1>
        <p className="mt-2 text-sm text-zinc-400">
          Questions, security reports, or feedback? We're here to help.
        </p>
        <div className="mt-6 inline-flex items-center gap-2 rounded-lg border border-white/10 bg-zinc-900/40 px-4 py-3 text-sm text-zinc-300">
          <Mail className="h-4 w-4 text-emerald-400" />
          <a href={`mailto:${CONTACT_EMAIL}`} className="hover:underline">
            {CONTACT_EMAIL}
          </a>
        </div>
        <p className="mt-6 text-sm text-zinc-400">
          Reach out directly and we'll get back to you as soon as possible.
        </p>
      </main>
      <StackShieldFooter />
    </div>
  );
}
