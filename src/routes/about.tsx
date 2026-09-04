import { createFileRoute, Link } from "@tanstack/react-router";
import { LegalShell } from "./terms";

export const Route = createFileRoute("/about")({
  head: () => ({
    meta: [
      { title: "About Us — StackShield" },
      { name: "description", content: "Learn more about StackShield, our mission, and the team behind the pre-launch security scanner for vibe-coded apps." },
      { property: "og:title", content: "About Us — StackShield" },
      { property: "og:description", content: "Meet the team behind StackShield, the pre-launch security scanner for vibe-coded apps." },
      { property: "og:url", content: "https://stackshield.org/about" },
    ],
    links: [{ rel: "canonical", href: "https://stackshield.org/about" }],
  }),
  component: AboutPage,
});

const TODAY = new Date().toISOString().slice(0, 10);

function AboutPage() {
  return (
    <LegalShell title="About Us" updated={TODAY}>
      <h2>Our mission</h2>
      <p>
        StackShield was built to close the security gap left by modern "vibe-coding" workflows. We
        believe shipping fast shouldn't mean shipping unsafe — so we made a scanner that catches the
        mistakes that matter before you go live.
      </p>

      <h2>What we do</h2>
      <p>
        StackShield connects to the tools you already use — Supabase, GitHub, and Vercel — and scans
        for leaked secrets, misconfigured RLS policies, overly permissive CORS, missing auth checks,
        and other common pre-launch risks. Every proposed fix is shown to you for approval before
        anything is changed (an optional setting can auto-merge approved low-risk fixes). Scheduled
        rescans catch drift over time, Telegram keeps you posted when something new shows up, and you
        can query your scan results from Claude Code or Cursor over MCP.
      </p>

      <h2>How we work</h2>
      <p>
        We operate on a Bring Your Own Key (BYOK) model. You supply your own AI provider API key, so
        you stay in control of your costs and data. StackShield never takes autonomous action without
        your explicit approval for each individual fix.
      </p>

      <h2>Who we are</h2>
      <p>
        StackShield is a small, security-focused team building tools we wish existed when we were
        shipping our own side projects. We're builders, indie hackers, and engineers who care about
        making security accessible to everyone — not just large teams with dedicated security staff.
      </p>

      <h2>Get in touch</h2>
      <p>
        Questions, feedback, or partnership inquiries? Reach us anytime at{" "}
        <a href="mailto:contact@stackshield.org">contact@stackshield.org</a>.
      </p>
    </LegalShell>
  );
}
