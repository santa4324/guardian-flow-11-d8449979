import { createFileRoute, Link } from "@tanstack/react-router";
import { motion } from "motion/react";
import {
  useState,
  useRef,
  useEffect,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { startPolarCheckout } from "@/lib/polar.functions";
import { getMySubscription } from "@/lib/billing.functions";
import logoAsset from "../assets/stackshield-logo.png.asset.json";
import ogImageAsset from "../assets/stackshield-og.jpg.asset.json";
import { getRequestOrigin } from "../lib/origin.functions";
import { openCookieSettings } from "@/components/sentinel/CookieBanner";
import {
  ShieldCheck,
  Zap,
  ArrowRight,
  ChevronDown,
  Check,
  CheckCircle2,
  Terminal,
  Loader2,
  Globe,
} from "lucide-react";

/* ── asset paths (public/) ── */
const A = (name: string) => `/${name}`;

const imgFavicon = A("1b671.svg");
const imgArrowRight = A("c2564.svg");
const imgGlows1 = A("24d4f.svg");
const imgGlows2 = A("29a4a.svg");
const imgEllipse1 = A("ab1e0.svg");
const imgEllipse2 = A("da8df.svg");
const imgIllustrationRipple = A("f8bbf.svg");
const imgEllipse33 = A("37dbc.svg");
const imgGroup5 = A("e28cd.svg");
const imgEllipse32 = A("6b155.svg");
const imgFigma = A("7f4f1.svg");
const imgReact = A("b33a5.svg");
const imgTypescript = A("40044.svg");
const imgShadcn = A("8b549.svg");
const imgTailwind = A("2630c.svg");
const imgScanFace = A("01921.svg");
const imgMonitorSmartphone = A("2054b.svg");
const imgEclipse = A("15900.svg");
const imgBlocks = A("4244b.svg");
const imgFastForward = A("30984.svg");
const imgRocket = A("f6e2d.svg");
const imgLanguages = A("2e4ce.svg");
const imgSquarePen = A("dc89c.svg");
const imgBlocks1 = A("39384.svg");
const imgSquarePen1 = A("975fd.svg");
const imgPalette = A("82243.svg");
const imgCircleCheckBig = A("f6045.svg");
const imgVector1 = A("eb678.svg");
const imgVector2 = A("fde16.svg");
const imgShine = A("26000.svg");
const imgShine1 = A("83e59.svg");
const imgGlow = A("ef12c.svg");
const imgGlow1 = A("0d6d6.svg");
const imgUser = A("34fbb.svg");
const imgChevronDown1 = A("88f2a.svg");

export const Route = createFileRoute("/")({
  head: ({ loaderData }) => ({
    meta: [
      {
        title:
          "StackShield — Pre-launch security checks for vibe-coded apps",
      },
      {
        name: "description",
        content:
          "Pre-launch security checks for vibe-coded apps. Connect Supabase, GitHub, or Vercel to catch leaked keys, broken RLS, and open CORS before shipping.",
      },
      {
        property: "og:title",
        content:
          "StackShield — Pre-launch security checks for vibe-coded apps",
      },
      {
        property: "og:description",
        content:
          "Catch leaked keys, broken RLS, and open CORS in vibe-coded apps before you ship. Connect Supabase, GitHub, or Vercel.",
      },
      {
        property: "og:url",
        content: `${loaderData?.origin ?? ""}/`,
      },
      {
        property: "og:image",
        content: `${loaderData?.origin ?? ""}${ogImageAsset.url}`,
      },
      { property: "og:image:width", content: "1383" },
      { property: "og:image:height", content: "564" },
      {
        property: "og:image:alt",
        content: "StackShield — Pre-launch security for vibe-coded apps",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      {
        name: "twitter:image",
        content: `${loaderData?.origin ?? ""}${ogImageAsset.url}`,
      },
    ],
    links: [
      { rel: "canonical", href: `${loaderData?.origin ?? ""}/` },
    ],
    scripts: [
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "Organization",
          name: "StackShield",
          url: `${loaderData?.origin ?? ""}/`,
          logo: `${loaderData?.origin ?? ""}${logoAsset.url}`,
          contactPoint: [
            {
              "@type": "ContactPoint",
              email: "contact@stackshield.org",
              contactType: "customer support",
            },
          ],
          sameAs: ["https://www.instagram.com/stackshield.org_official"],
        }),
      },
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "WebSite",
          name: "StackShield",
          url: `${loaderData?.origin ?? ""}/`,
        }),
      },
      {
        // SoftwareApplication: helps AI engines and rich results describe the product
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "SoftwareApplication",
          name: "StackShield",
          applicationCategory: "SecurityApplication",
          operatingSystem: "Web",
          url: `${loaderData?.origin ?? ""}/`,
          description:
            "Pre-launch security checks for vibe-coded apps built with Lovable, Bolt, v0, Cursor, or Replit. Scans Supabase, GitHub, and Vercel for leaked keys, broken RLS, and open CORS.",
          featureList: featureItems.map((f) => f.title).join(", "),
          offers: {
            "@type": "AggregateOffer",
            lowPrice: "0",
            highPrice: "69",
            priceCurrency: "USD",
            offerCount: "3",
          },
        }),
      },
      {
        // FAQPage: makes the existing FAQ eligible for rich results and quotable by AI engines (AEO)
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "FAQPage",
          mainEntity: faqItems.map(({ q, a }) => ({
            "@type": "Question",
            name: q,
            acceptedAnswer: { "@type": "Answer", text: a },
          })),
        }),
      },
    ],
  }),
  loader: async () => {
    const origin = await getRequestOrigin();
    return { origin };
  },
  errorComponent: ({ error, reset }: { error: Error; reset: () => void }) => (
    <div className="flex min-h-screen items-center justify-center bg-background px-4 text-foreground">
      <div className="text-center">
        <p className="text-sm text-red-500">
          Failed to load page: {error.message}
        </p>
        <button
          onClick={reset}
          className="mt-3 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90"
        >
          Retry
        </button>
      </div>
    </div>
  ),
  notFoundComponent: () => (
    <div className="flex min-h-screen items-center justify-center bg-background px-4 text-foreground">
      <div className="text-center">
        <p className="text-sm">Page not found</p>
      </div>
    </div>
  ),
  component: Landing,
});

/* ═══════════════════════ Landing ═══════════════════════ */

function Landing() {
  return (
    <div className="w-full min-h-screen flex flex-col items-center overflow-x-hidden bg-background">
      <div className="w-full">
        <FloatingNav />
        {/* `main` gives screen-reader landmark navigation one destination for
            the page content instead of ten anonymous sections. */}
        <main>
          <HeroSection />
          <LogosSection />
          <BentoSection />
          <FeaturesSection />
          <QualitySection />
          <HowItWorksSection />
          <PricingSection />
          <FAQSection />
          <CTASection />
        </main>
        <Footer />
      </div>
    </div>
  );
}

/* ═══════════════════════ Floating Glass Nav ═══════════════════════ */

function FloatingNav() {
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 20);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header
      className={`fixed top-4 left-1/2 z-50 -translate-x-1/2 w-[calc(100%-2rem)] max-w-[1312px] rounded-2xl transition-all duration-300 ${
        scrolled
          ? "bg-background/70 backdrop-blur-xl border border-border/60 shadow-lg"
          : "bg-background/40 backdrop-blur-md border border-transparent"
      }`}
    >
      <nav className="flex items-center justify-between px-6 py-3">
        {/* Left: Logo + nav links */}
        <div className="flex gap-4 items-center">
          <Link to="/" className="flex gap-2 items-center">
            <div className="relative rounded-md shrink-0 size-7 bg-primary/15 flex items-center justify-center">
              <ShieldCheck className="h-4 w-4 text-primary" />
            </div>
            <span className="font-semibold text-foreground text-base tracking-tight hidden sm:inline">
              StackShield
            </span>
          </Link>
          <div className="hidden md:flex gap-1 items-center">
            <Link
              to="/scan-instant"
              className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-sm font-semibold text-primary hover:bg-primary/10 transition-colors"
            >
              Free scan
            </Link>
            <a
              href="#how"
              className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-sm font-medium text-muted-foreground hover:text-foreground hover:bg-white/5 transition-colors"
            >
              Pre-launch checkup
            </a>
            <a
              href="#how"
              className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-sm font-medium text-muted-foreground hover:text-foreground hover:bg-white/5 transition-colors"
            >
              How it works
              <ChevronDown className="h-3 w-3" />
            </a>
            <a
              href="#fixes"
              className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-sm font-medium text-muted-foreground hover:text-foreground hover:bg-white/5 transition-colors"
            >
              What it fixes
            </a>
          </div>
        </div>

        {/* Right: Auth + CTA */}
        <div className="flex gap-3 items-center">
          <Link
            to="/scan-instant"
            className="md:hidden inline-flex items-center rounded-lg border border-primary/40 px-3 py-1.5 text-xs font-semibold text-primary"
          >
            Free scan
          </Link>
          <Link
            to="/login"
            className="hidden sm:inline-flex items-center px-3 py-1.5 rounded-lg text-sm font-medium text-muted-foreground hover:text-foreground transition-colors"
          >
            Sign in
          </Link>
          <Link
            to="/signup"
            className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground shadow-[0_4px_18px_-6px_oklch(0.85_0.18_165/0.6)] transition-all hover:translate-y-[-1px]"
          >
            <Zap className="h-3.5 w-3.5" />
            Get started
          </Link>
        </div>
      </nav>
    </header>
  );
}

/* ═══════════════════════ Hero ═══════════════════════ */

function HeroSection() {
  const navigate = useNavigate();
  const [heroUrl, setHeroUrl] = useState("");

  const submitHeroScan = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const v = heroUrl.trim();
    if (!v) return;
    const target = /^https?:\/\//i.test(v) ? v : `https://${v}`;
    navigate({ to: "/scan-instant", search: { url: target } });
  };

  return (
    <section className="flex flex-col gap-20 items-center max-w-[1312px] mx-auto pt-32 px-8 w-full isolate">
      {/* Badge */}
      <div className="flex flex-col gap-12 items-center w-full z-[2]">
        <div className="border border-border/60 flex gap-2 items-center justify-center px-3 py-1 rounded-full bg-surface/40">
          <span className="font-medium text-muted-foreground text-xs">
            Now scanning Vercel deployments.
          </span>
          <a
            href="https://stackshield.org"
            className="flex gap-1 items-center"
          >
            <span className="font-semibold text-foreground text-xs hover:underline">
              Learn more
            </span>
            <ArrowRight className="h-3 w-3 text-primary" />
          </a>
        </div>

        {/* Headline */}
        <h1 className="font-semibold text-[clamp(40px,6vw,80px)] text-center leading-[1.05] tracking-tight max-w-[1100px]">
          <span className="block text-gradient">Vibe-coded it fast?</span>
          <span className="block text-foreground">
            StackShield checks it before launch.
          </span>
        </h1>

        {/* Subhead */}
        <p className="font-medium leading-7 text-muted-foreground text-lg text-center max-w-[544px]">
          Pre-launch security for apps built with Lovable, Bolt, v0, Cursor, or
          Replit. Catch leaked keys, broken RLS, and open CORS before your first
          real user does.
        </p>

        {/* Free URL scan */}
        <div className="w-full max-w-xl flex flex-col gap-3 items-center">
          <form
            onSubmit={submitHeroScan}
            className="w-full flex flex-col sm:flex-row gap-2 items-stretch"
          >
            <div className="relative flex-1">
              <Globe className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input
                value={heroUrl}
                onChange={(e) => setHeroUrl(e.target.value)}
                placeholder="https://your-app.com"
                aria-label="Your app URL"
                className="w-full rounded-xl border border-border/60 bg-surface/60 pl-10 pr-4 py-3 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary/60 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={!heroUrl.trim()}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground shadow-[0_4px_18px_-6px_oklch(0.85_0.18_165/0.6)] transition-all hover:translate-y-[-1px] disabled:opacity-50"
            >
              <Zap className="h-4 w-4" />
              Scan free
            </button>
          </form>
          <p className="text-xs text-muted-foreground text-center">
            Free, no signup. Read-only scan: leaked keys, headers, hidden files, DNS, Supabase
            table access, and a score out of 100.
          </p>
        </div>


      </div>

      {/* Dashboard mockup with warm glow accent */}
      <div className="flex-1 min-h-px relative rounded-2xl w-full z-[1]">
        {/* Warm amber glow above dashboard */}
        <div className="absolute -top-32 left-1/2 -translate-x-1/2 w-[800px] h-[300px] pointer-events-none z-[2]">
          <div className="absolute inset-0 rounded-full bg-gradient-to-b from-emerald-500/20 via-primary/10 to-transparent blur-3xl" />
          <div className="absolute top-1/4 left-1/2 -translate-x-1/2 w-[500px] h-[200px] rounded-full bg-emerald-400/15 blur-2xl" />
        </div>
        {/* SVG glow layer */}
        <div className="absolute inset-0 overflow-hidden pointer-events-none">
          <img
            alt=""
            className="absolute block max-w-none size-full opacity-50"
            src={imgGlows1}
          />
        </div>
        <div className="relative bg-surface/40 flex flex-col items-start pt-2 px-2 rounded-2xl border border-border/40">
          <div className="border border-border/30 relative rounded-xl w-full overflow-hidden">
            <img
              alt="StackShield autonomous agent dashboard"
              className="w-full h-auto object-cover"
              src="/dashboard-mockup.webp"
              width={1600}
              height={794}
            />
          </div>
        </div>
        <div className="absolute bg-gradient-to-b from-background/0 inset-0 to-background pointer-events-none rounded-2xl" />
      </div>
    </section>
  );
}

/* ═══════════════════════ Logos ═══════════════════════ */

function LogosSection() {
  const tools = [
    { icon: imgReact, name: "React.js", version: "19" },
    { icon: imgTypescript, name: "Typescript", version: "5.7" },
    { icon: imgShadcn, name: "Shadcn", version: "2.0" },
    { icon: imgTailwind, name: "Tailwind CSS", version: "4" },
  ];

  return (
    <section className="flex flex-col gap-12 items-center max-w-[1312px] mx-auto px-8 py-20 w-full">
      <p className="font-semibold text-foreground text-sm tracking-wide text-center">
        Built with the best tools
      </p>
      <div className="flex flex-wrap gap-8 items-center justify-center w-full">
        {tools.map(({ icon, name, version }) => (
          <div key={name} className="flex gap-2 items-center opacity-70 hover:opacity-100 transition-opacity">
            <img alt={name} className="size-6" src={icon} />
            <span className="font-medium text-foreground text-sm">
              {name}
            </span>
            {version && (
              <span className="font-medium text-muted-foreground text-sm">
                {version}
              </span>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}

/* ═══════════════════════ Bento Features ═══════════════════════ */

/* ── Bento illustration components ── */

function BentoGlobe() {
  return (
    <div className="flex-1 min-h-px relative w-full flex items-center justify-center overflow-hidden">
      <div className="relative size-[260px]">
        {/* Ambient glow */}
        <div className="absolute inset-0 rounded-full bg-primary/8 blur-3xl" />
        {/* SVG wireframe globe */}
        <svg viewBox="0 0 260 260" fill="none" className="absolute inset-0 size-full">
          {/* Outer ring */}
          <circle cx="130" cy="130" r="110" stroke="oklch(0.78 0.18 165 / 0.3)" strokeWidth="1" />
          <circle cx="130" cy="130" r="90" stroke="oklch(0.78 0.18 165 / 0.2)" strokeWidth="0.8" />
          <circle cx="130" cy="130" r="60" stroke="oklch(0.78 0.18 165 / 0.15)" strokeWidth="0.6" />
          {/* Latitude lines */}
          <ellipse cx="130" cy="130" rx="110" ry="40" stroke="oklch(0.78 0.18 165 / 0.25)" strokeWidth="0.8" />
          <ellipse cx="130" cy="130" rx="110" ry="80" stroke="oklch(0.78 0.18 165 / 0.2)" strokeWidth="0.8" />
          <ellipse cx="130" cy="130" rx="40" ry="110" stroke="oklch(0.78 0.18 165 / 0.25)" strokeWidth="0.8" />
          <ellipse cx="130" cy="130" rx="80" ry="110" stroke="oklch(0.78 0.18 165 / 0.2)" strokeWidth="0.8" />
          {/* Diagonal orbit ring */}
          <ellipse cx="130" cy="130" rx="130" ry="50" transform="rotate(-30 130 130)" stroke="oklch(0.85 0.18 165 / 0.35)" strokeWidth="1.2" strokeDasharray="4 6" />
          {/* Highlight arc */}
          <path d="M 60 80 Q 130 20 200 80" stroke="oklch(0.9 0.15 165 / 0.4)" strokeWidth="1.5" fill="none" />
          {/* Key dot markers */}
          <circle cx="95" cy="90" r="3" fill="oklch(0.85 0.18 165 / 0.6)" />
          <circle cx="160" cy="110" r="2.5" fill="oklch(0.78 0.18 165 / 0.5)" />
          <circle cx="120" cy="150" r="2" fill="oklch(0.85 0.18 165 / 0.4)" />
        </svg>
      </div>
    </div>
  );
}

function BentoShield() {
  return (
    <div className="flex-1 min-h-px relative w-full flex items-center justify-center overflow-hidden">
      <div className="relative size-[260px]">
        {/* Concentric ripple circles */}
        <svg viewBox="0 0 260 260" fill="none" className="absolute inset-0 size-full">
          {[120, 100, 80, 60].map((r, i) => (
            <circle key={i} cx="130" cy="130" r={r} stroke="oklch(0.5 0.02 165 / 0.12)" strokeWidth="0.8" />
          ))}
          {/* Glow center */}
          <circle cx="130" cy="130" r="45" fill="oklch(0.85 0.18 165 / 0.08)" />
        </svg>
        {/* Shield with checkmark */}
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="relative">
            <div className="absolute -inset-6 rounded-full bg-primary/10 blur-2xl" />
            <svg viewBox="0 0 64 72" fill="none" className="relative size-16">
              <path
                d="M32 4L6 16v20c0 16.6 11.1 32.1 26 36 14.9-3.9 26-19.4 26-36V16L32 4z"
                fill="oklch(0.85 0.18 165 / 0.15)"
                stroke="oklch(0.85 0.18 165 / 0.5)"
                strokeWidth="1.5"
              />
              <path
                d="M22 36l7 7 14-14"
                stroke="oklch(0.85 0.18 165 / 0.9)"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </div>
        </div>
      </div>
    </div>
  );
}

function BentoTechStack() {
  const icons = [
    { label: "JS", color: "bg-amber-500/20 text-amber-400" },
    { label: "TS", color: "bg-blue-500/20 text-blue-400" },
    { label: "RE", color: "bg-cyan-500/20 text-cyan-400" },
    { label: "SB", color: "bg-emerald-500/20 text-emerald-400" },
    { label: "TW", color: "bg-sky-500/20 text-sky-400" },
    { label: "PY", color: "bg-yellow-500/20 text-yellow-400" },
    { label: "GO", color: "bg-teal-500/20 text-teal-400" },
    { label: "VB", color: "bg-purple-500/20 text-purple-400" },
    { label: "RX", color: "bg-rose-500/20 text-rose-400" },
  ];

  return (
    <div className="flex-1 min-h-px relative w-full flex items-center justify-center overflow-hidden">
      <div className="relative">
        <div className="absolute -inset-8 rounded-full bg-primary/5 blur-3xl" />
        <div className="grid grid-cols-3 gap-3 relative">
          {icons.map(({ label, color }) => (
            <div
              key={label}
              className={`size-14 rounded-xl flex items-center justify-center font-mono text-xs font-bold border border-white/5 ${color}`}
            >
              {label}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function BentoChatBubbles() {
  return (
    <div className="flex-1 min-h-px relative w-full flex items-center justify-center overflow-hidden">
      <div className="relative w-full max-w-[300px] h-[200px]">
        {/* Ambient glow */}
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 size-40 rounded-full bg-amber-500/8 blur-3xl" />

        {/* Chat bubble: left top */}
        <div className="absolute top-2 left-0">
          <div className="bg-white/5 border border-white/10 rounded-xl px-3 py-1.5">
            <p className="text-[11px] text-muted-foreground whitespace-nowrap">
              We need to update this heading before launch
            </p>
          </div>
          <div className="flex items-center gap-1.5 mt-1.5 ml-1">
            <div className="size-5 rounded-full bg-amber-500/30 flex items-center justify-center">
              <span className="text-[8px] font-bold text-amber-300">SG</span>
            </div>
            <span className="text-[10px] font-medium text-amber-400/80">Sofia G.</span>
          </div>
        </div>

        {/* Chat bubble: right middle */}
        <div className="absolute top-16 right-0">
          <div className="bg-white/5 border border-white/10 rounded-xl px-3 py-1.5">
            <p className="text-[11px] text-muted-foreground whitespace-nowrap">
              Let me quickly jump in and fix it
            </p>
          </div>
        </div>

        {/* Chat bubble: right bottom */}
        <div className="absolute top-28 right-4">
          <div className="bg-white/5 border border-white/10 rounded-xl px-3 py-1.5">
            <p className="text-[11px] text-muted-foreground">Done!</p>
          </div>
          <div className="flex items-center gap-1.5 mt-1.5 ml-auto justify-end mr-1">
            <span className="text-[10px] font-medium text-primary/70">Erik D.</span>
            <div className="size-5 rounded-full bg-primary/20 flex items-center justify-center">
              <span className="text-[8px] font-bold text-primary/80">ED</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function BentoSection() {
  return (
    <section className="flex flex-col gap-12 items-start max-w-[1312px] mx-auto px-8 py-20 w-full">
      <h2 className="font-semibold text-foreground text-[clamp(28px,4vw,44px)] leading-tight tracking-tight">
        Ship secure apps, faster.
      </h2>
      <div className="flex flex-col gap-4 w-full">
        {/* Row 1 */}
        <div className="flex flex-wrap gap-4 items-stretch">
          <div className="glass-panel flex flex-col gap-6 items-start min-w-[320px] overflow-hidden p-6 rounded-2xl flex-1 min-h-[400px]">
            <div className="flex flex-col gap-2 items-start w-full">
              <p className="font-semibold text-foreground text-xl leading-7">
                Leaked keys, caught instantly
              </p>
              <p className="text-muted-foreground text-sm leading-6">
                Scans your GitHub repo, Supabase env, and Vercel config for
                exposed API keys, tokens, and secrets before any user hits your
                app.
              </p>
            </div>
            <BentoGlobe />
          </div>
          <div className="glass-panel flex flex-col gap-6 items-start min-w-[320px] overflow-hidden p-6 rounded-2xl flex-1 min-h-[400px]">
            <div className="flex flex-col gap-2 items-start w-full">
              <p className="font-semibold text-foreground text-xl leading-7">
                You review, we fix
              </p>
              <p className="text-muted-foreground text-sm leading-6">
                Every finding comes with an AI-generated fix. You review and
                approve — StackShield applies it directly to your repo, database,
                or deployment.
              </p>
            </div>
            <BentoShield />
          </div>
        </div>
        {/* Row 2 */}
        <div className="flex flex-wrap gap-4 items-stretch">
          <div className="glass-panel flex flex-col gap-6 items-start min-w-[320px] overflow-hidden p-6 rounded-2xl flex-1 min-h-[400px]">
            <div className="flex flex-col gap-2 items-start w-full">
              <p className="font-semibold text-foreground text-xl leading-7">
                Fits your vibe-coded stack
              </p>
              <div className="text-muted-foreground text-sm leading-6">
                <p className="mb-2">
                  Built for Lovable, Bolt, v0, Cursor, and Replit projects — no
                  custom setup or complicated integrations.
                </p>
                <p>Connect in one click, scan in seconds.</p>
              </div>
            </div>
            <BentoTechStack />
          </div>
          <div
            className="glass-panel flex flex-col gap-6 items-start min-w-[320px] overflow-hidden p-6 rounded-2xl flex-1 min-h-[400px]"
            style={{ maxWidth: "560px" }}
          >
            <div className="flex flex-col gap-2 items-start w-full">
              <p className="font-semibold text-foreground text-xl leading-7">
                Your credentials, encrypted and scoped
              </p>
              <div className="text-muted-foreground text-sm leading-6">
                <p className="mb-2">
                  Credentials are stored encrypted (AES-256-GCM) and used only
                  for scanning. Disconnect anytime to revoke access.
                </p>
                <p>Scan results are kept for 30 days to detect security drift. Delete your account to remove all data.</p>
              </div>
            </div>
            <BentoChatBubbles />
          </div>
        </div>
      </div>
    </section>
  );
}

/* ═══════════════════════ Features Grid ═══════════════════════ */

const featureItems = [
  {
    icon: imgScanFace,
    title: "Supabase RLS audits",
    desc: "Automatically checks every Postgres table for missing or broken Row-Level Security policies.",
  },
  {
    icon: imgMonitorSmartphone,
    title: "GitHub secrets sweep",
    desc: "Scans your entire repository for leaked API keys, tokens, passwords, and other sensitive strings.",
  },
  {
    icon: imgEclipse,
    title: "Vercel env inspection",
    desc: "Reviews your Vercel deployment environment variables for exposed secrets and misconfigurations.",
  },
  {
    icon: imgBlocks,
    title: "CORS misconfiguration",
    desc: "Catches open CORS headers that would let any site read your API responses.",
  },
  {
    icon: imgFastForward,
    title: "AI-powered auto-fixes",
    desc: "Every finding ships with a one-click AI fix — review it, approve it, and it's applied instantly.",
  },
  {
    icon: imgRocket,
    title: "Production Readiness PDF",
    desc: "Get a step-by-step hardening checklist you can share with your team or investors.",
  },
  {
    icon: imgLanguages,
    title: "Works with any AI provider",
    desc: "Bring your own Ollama Cloud, OpenAI, or Anthropic key — AI costs stay yours.",
  },
  {
    icon: imgSquarePen,
    title: "Full audit receipt",
    desc: "Download a complete log of every scan, finding, and fix applied for your records.",
  },
];

function FeaturesSection() {
  return (
    <section id="fixes" className="flex flex-col gap-20 items-center max-w-[1312px] mx-auto px-8 py-20 w-full">
      <h2 className="font-semibold text-foreground text-[clamp(28px,4vw,44px)] text-center leading-tight tracking-tight">
        Everything you need.
        <br />
        Nothing you don't.
      </h2>
      <div className="flex flex-wrap gap-12 items-start w-full">
        {featureItems.map(({ icon, title, desc }) => (
          <div
            key={title}
            className="flex flex-col gap-3 items-start min-w-[240px] flex-1"
          >
            <div className="flex gap-2 items-center w-full">
              <img alt="" className="size-5 opacity-80" src={icon} />
              <p className="font-semibold text-foreground text-base leading-6 flex-1 min-w-px">
                {title}
              </p>
            </div>
            <p className="text-muted-foreground text-sm leading-6 w-full">
              {desc}
            </p>
          </div>
        ))}
      </div>
    </section>
  );
}

/* ═══════════════════════ Quality / Trust ═══════════════════════ */

function QualitySection() {
  return (
    <section className="flex flex-col gap-20 isolate items-center max-w-[1312px] mx-auto pt-24 px-8 w-full overflow-hidden">
      <div className="flex flex-col gap-12 items-center text-center w-full z-[2]">
        <p className="font-semibold leading-tight text-[clamp(32px,5vw,64px)] tracking-tight max-w-[1100px]">
          <span className="text-gradient">Security you can trust.</span>
          <br />
          <span className="text-foreground">And ship on.</span>
        </p>
        <p className="font-medium leading-7 text-muted-foreground text-lg max-w-[580px]">
          Every scan is thorough, every fix is reviewed by you, and every
          receipt is yours to keep. StackShield is built on trust — no
          surprises, no lock-in.
        </p>
      </div>

      {/* Decorative rising illustration */}
      <div className="h-[400px] relative shrink-0 w-full z-[1]">
        <div className="absolute inset-0 overflow-hidden">
          <img
            alt=""
            className="absolute block max-w-none size-full opacity-30"
            src={imgEllipse33}
          />
          <img
            alt=""
            className="absolute block inset-0 max-w-none size-full opacity-40"
            src={imgGroup5}
          />
          <div className="absolute inset-[-12%_-6%_-12%_-6%]">
            <img
              alt=""
              className="block max-w-none size-full opacity-25"
              src={imgEllipse32}
            />
          </div>
        </div>
        <div className="absolute bg-gradient-to-b from-background/0 h-full inset-0 to-background pointer-events-none" />
      </div>
    </section>
  );
}

/* ═══════════════════════ How It Works ═══════════════════════ */

function HowItWorksSection() {
  const [activeTab, setActiveTab] = useState(0);
  const tabs = [
    {
      icon: imgBlocks1,
      title: "Connect your integrations",
      desc: "Link Supabase, GitHub, and Vercel in one click using secure sign-in. Credentials are encrypted and scoped.",
    },
    {
      icon: imgSquarePen1,
      title: "Run a scan",
      desc: "StackShield sweeps your stack for leaked keys, broken RLS, open CORS, and exposed env vars.",
    },
    {
      icon: imgPalette,
      title: "Review & apply fixes",
      desc: "Each finding gets an AI-generated fix. Approve the ones you want — we apply them directly.",
    },
  ];

  /**
   * Roving focus for the how-it-works tabs. Without this the three buttons
   * were plain buttons: a screen reader could not tell it was a tab set or
   * which step was selected, and arrow keys did nothing.
   */
  function handleTabKeyDown(event: ReactKeyboardEvent<HTMLButtonElement>, index: number) {
    const { key } = event;
    if (!["ArrowDown", "ArrowRight", "ArrowUp", "ArrowLeft", "Home", "End"].includes(key)) {
      return;
    }
    event.preventDefault();
    let next = index;
    if (key === "ArrowDown" || key === "ArrowRight") next = (index + 1) % tabs.length;
    else if (key === "ArrowUp" || key === "ArrowLeft")
      next = (index - 1 + tabs.length) % tabs.length;
    else if (key === "Home") next = 0;
    else if (key === "End") next = tabs.length - 1;
    setActiveTab(next);
    document.getElementById(`how-tab-${next}`)?.focus();
  }

  return (
    <section
      id="how"
      className="flex flex-col gap-20 isolate items-center max-w-[1312px] mx-auto px-8 py-20 w-full"
    >
      <div className="flex flex-col gap-8 items-center text-center w-full z-[2]">
        <p className="font-semibold leading-tight text-[clamp(28px,4vw,44px)] tracking-tight max-w-[1100px]">
          <span className="text-gradient">Make the right impression</span>
        </p>
        <p className="font-medium leading-7 text-muted-foreground text-lg max-w-[578px]">
          StackShield runs pre-launch security checks so you can ship your
          vibe-coded app with confidence — no pentest required.
        </p>
      </div>
      <div className="flex flex-wrap gap-6 items-start justify-center w-full z-[1]">
        {/* Tab list */}
        <div
          role="tablist"
          aria-label="How StackShield works"
          aria-orientation="vertical"
          className="flex flex-col gap-3 items-start min-w-[240px] w-[373px]"
        >
          {tabs.map((tab, i) => (
            <button
              key={i}
              id={`how-tab-${i}`}
              role="tab"
              aria-selected={i === activeTab}
              aria-label={tab.title}
              aria-controls="how-tabpanel"
              aria-describedby={`how-tab-desc-${i}`}
              tabIndex={i === activeTab ? 0 : -1}
              onClick={() => setActiveTab(i)}
              onKeyDown={(event) => handleTabKeyDown(event, i)}
              className={`flex gap-3 items-start pl-3 pr-5 py-3 rounded-xl w-full text-left transition-all ${
                i === activeTab ? "glass-panel" : "hover:bg-surface/40"
              }`}
            >
              <div className="flex items-center p-1 shrink-0 mt-0.5">
                <img alt="" className="size-4 opacity-80" src={tab.icon} />
              </div>
              <div className="flex flex-col items-start flex-1 min-w-px">
                <p
                  className={`font-semibold text-sm leading-5 ${
                    i === activeTab ? "text-foreground" : "text-muted-foreground"
                  }`}
                >
                  {tab.title}
                </p>
                <p
                  id={`how-tab-desc-${i}`}
                  className="font-medium text-xs leading-4 text-muted-foreground mt-0.5"
                >
                  {tab.desc}
                </p>
              </div>
            </button>
          ))}
        </div>
        {/* Tab panel — changes based on activeTab */}
        <div
          role="tabpanel"
          id="how-tabpanel"
          aria-labelledby={`how-tab-${activeTab}`}
          tabIndex={0}
          className="glass-panel flex flex-col items-start flex-1 min-h-[300px] min-w-[280px] overflow-hidden rounded-2xl relative"
        >
          {activeTab === 0 ? (
            <IntegrationsPreview />
          ) : activeTab === 1 ? (
            <TerminalPreview />
          ) : (
            <FixesPreview />
          )}
        </div>
      </div>
    </section>
  );
}

/* ═══════════════════════ Terminal Preview ═══════════════════════ */

/* ═══════════════════════ Integrations Preview ═══════════════════════ */

function IntegrationsPreview() {
  const providers = [
    { name: "Supabase", icon: "🟢", status: "Connected", detail: "Project: my-app-prod" },
    { name: "GitHub", icon: "⚫", status: "Connected", detail: "Repo: santa4324/my-app" },
    { name: "Vercel", icon: "▲", status: "Connected", detail: "Project: my-app-prod" },
  ];

  return (
    <div className="w-full h-full">
      {/* Title bar */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-border/30">
        <div className="flex items-center gap-2">
          <div className="flex gap-1.5">
            <div className="size-3 rounded-full bg-red-500/80" />
            <div className="size-3 rounded-full bg-yellow-500/80" />
            <div className="size-3 rounded-full bg-green-500/80" />
          </div>
          <span className="text-xs font-medium text-muted-foreground ml-2">Integrations</span>
        </div>
        <span className="text-[10px] font-bold tracking-widest text-emerald-400 uppercase">3 connected</span>
      </div>
      {/* Provider list */}
      <div className="p-5 space-y-3">
        {providers.map((p) => (
          <div key={p.name} className="flex items-center justify-between rounded-xl border border-border/30 bg-surface/30 p-4">
            <div className="flex items-center gap-3">
              <span className="text-lg">{p.icon}</span>
              <div>
                <p className="text-sm font-medium text-foreground">{p.name}</p>
                <p className="text-[11px] text-muted-foreground">{p.detail}</p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-400">
              <CheckCircle2 className="h-3 w-3" /> {p.status}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ═══════════════════════ Fixes Preview ═══════════════════════ */

function FixesPreview() {
  const fixes = [
    { file: "lib/supabase.ts", issue: "Exposed service_role key", action: "Redacted key, moved to env", status: "approved" as const },
    { file: "api/routes.ts", issue: "Open CORS header", action: "Restricted to app domain", status: "approved" as const },
    { file: "schema.sql", issue: "RLS disabled on profiles", action: "Added owner-only SELECT policy", status: "pending" as const },
  ];

  return (
    <div className="w-full h-full">
      {/* Title bar */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-border/30">
        <div className="flex items-center gap-2">
          <div className="flex gap-1.5">
            <div className="size-3 rounded-full bg-red-500/80" />
            <div className="size-3 rounded-full bg-yellow-500/80" />
            <div className="size-3 rounded-full bg-green-500/80" />
          </div>
          <span className="text-xs font-medium text-muted-foreground ml-2">AI Fixes</span>
        </div>
        <span className="text-[10px] font-bold tracking-widest text-amber-400 uppercase">2 approved</span>
      </div>
      {/* Fix list */}
      <div className="p-5 space-y-3">
        {fixes.map((f, i) => (
          <div key={i} className="rounded-xl border border-border/30 bg-surface/30 p-4">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-sm font-medium text-foreground">{f.issue}</p>
                <p className="text-[11px] text-muted-foreground font-mono mt-0.5">{f.file}</p>
                <p className="text-[11px] text-emerald-400/80 mt-1">→ {f.action}</p>
              </div>
              <span className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full ${
                f.status === "approved"
                  ? "bg-emerald-500/20 text-emerald-400"
                  : "bg-amber-500/20 text-amber-400"
              }`}>
                {f.status}
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function TerminalPreview() {
  const lines = [
    { prefix: "$", text: "stackshield scan --surfaces=supabase", color: "text-foreground" },
    { prefix: "⚡", text: "[Agent] Authenticating with service role...", color: "text-muted-foreground" },
    { prefix: "⚡", text: "[Agent] Enumerating public schema (12 tables)", color: "text-muted-foreground" },
    { prefix: "🔴", text: "[Alert] 'profiles' has RLS DISABLED", color: "text-red-400" },
    { prefix: "🔴", text: "[Alert] 'orders' grants anon SELECT", color: "text-red-400" },
    { prefix: "🟢", text: "[Fixed] Added owner-scope policy on profiles", color: "text-emerald-400" },
    { prefix: "🟢", text: "[Fixed] Revoked anon, applied admin-only on orders", color: "text-emerald-400" },
    { prefix: "✓", text: "Scan complete \u2014 receipt rcpt_8f2a1c4 ready", color: "text-emerald-400" },
  ];

  return (
    <div className="w-full h-full">
      {/* Title bar */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-border/30">
        <div className="flex items-center gap-2">
          <div className="flex gap-1.5">
            <div className="size-3 rounded-full bg-red-500/80" />
            <div className="size-3 rounded-full bg-yellow-500/80" />
            <div className="size-3 rounded-full bg-green-500/80" />
          </div>
          <div className="flex items-center gap-1.5 ml-2 text-muted-foreground text-xs font-mono">
            <Terminal className="h-3 w-3" />
            <span>stackshield-agent</span>
          </div>
        </div>
        <span className="text-[10px] font-bold tracking-widest text-emerald-400 uppercase">Live</span>
      </div>
      {/* Terminal body */}
      <div className="p-5 font-mono text-[13px] leading-7 space-y-1">
        {lines.map((line, i) => (
          <div key={i} className="flex gap-2">
            <span className="text-muted-foreground/60 select-none w-4 text-right shrink-0">{line.prefix}</span>
            <span className={line.color}>{line.text}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ═══════════════════════ Pricing (matches /pricing page) ═══════════════════════ */

const LIVE_POLAR_PRODUCT_IDS: Record<"starter" | "pro", string> = {
  starter: "2f015e18-a024-4561-8293-77c8acb4cd95",
  pro: "93dc6139-1c7f-448f-8307-61e7756504fe",
};

const pricingPlans = [
  {
    name: "Free",
    shortName: "Free",
    desc: "For everyone starting out — no card needed, no expiry.",
    price: "0",
    priceLabel: "free",
    priceSub: "forever",
    cta: "Start free",
    ctaStyle: "secondary" as const,
    note: "No credit card required",
    divider: imgVector1,
    shine: imgShine,
    glow: null,
    features: [
      "Supabase, GitHub & Vercel scanning",
      "Manual on-demand scans",
      "Security findings report",
      "No AI auto-fixing",
    ],
  },
  {
    name: "Starter",
    shortName: "Starter",
    desc: "For indie devs and solo founders shipping their first product.",
    price: "20",
    priceLabel: "per month",
    priceSub: "billed monthly",
    cta: "Upgrade to Starter",
    ctaStyle: "primary" as const,
    // Recurring terms belong next to the button, not only in the Terms page.
    note: "Auto-renews monthly at $20.00 until you cancel.",
    divider: imgVector2,
    shine: imgShine1,
    glow: imgGlow,
    features: [
      "Unlimited scanning, all integrations",
      "20 AI auto-fixes per month",
      "Bring your own AI provider key",
      "Email support",
      "Production Readiness Checklist PDF",
    ],
  },
  {
    name: "Pro",
    shortName: "Pro",
    desc: "For teams and agencies shipping multiple products.",
    price: "69",
    priceLabel: "per month",
    priceSub: "billed monthly",
    cta: "Upgrade to Pro",
    ctaStyle: "secondary" as const,
    note: "Auto-renews monthly at $69.00 until you cancel.",
    divider: imgVector1,
    shine: imgShine,
    glow: imgGlow1,
    features: [
      "Unlimited scanning, all integrations",
      "200 AI auto-fixes per month",
      "Bring your own AI provider key",
      "Priority processing & support",
      "Production Readiness Checklist PDF",
    ],
  },
];

function PricingSection() {
  const navigate = useNavigate();
  const startCheckout = useServerFn(startPolarCheckout);
  const getSubscription = useServerFn(getMySubscription);
  const [loading, setLoading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [signedInEmail, setSignedInEmail] = useState<string | null>(null);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSignedInEmail(data.session?.user.email ?? null));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, session) => {
      setSignedInEmail(session?.user.email ?? null);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  async function handleUpgrade(shortName: string) {
    if (shortName === "Free") {
      navigate({ to: signedInEmail ? "/scan" : "/signup" });
      return;
    }
    const plan = shortName.toLowerCase() as "starter" | "pro";
    setError(null);
    setLoading(plan);
    try {
      const { data: sess } = await supabase.auth.getSession();
      if (!sess.session) {
        navigate({ to: "/login", search: { next: "/pricing" } as any });
        return;
      }
      // An existing subscriber is charged off-session by Polar when the plan
      // changes, so any upgrade must go through the order summary that shows
      // the prorated amount first.
      const sub: any = await getSubscription({});
      const activePlan = String(sub?.plan ?? "free").toLowerCase();
      const ranks: Record<string, number> = { free: 0, starter: 1, pro: 2 };
      if ((ranks[activePlan] ?? 0) > 0 && (ranks[plan] ?? 0) > (ranks[activePlan] ?? 0)) {
        navigate({ to: "/upgrade", search: { plan } as any });
        return;
      }
      const res: any = await startCheckout({
        data: { plan, origin: window.location.origin, productId: LIVE_POLAR_PRODUCT_IDS[plan] },
      });
      if (!res?.ok) {
        if (res?.code === "needs-acknowledgement") {
          navigate({ to: "/upgrade", search: { plan } as any });
          return;
        }
        setError(res?.error ?? "Could not start checkout.");
        setLoading(null);
        return;
      }
      if (res.upgraded) {
        window.location.href = "/billing?polar=success&upgraded=1";
        return;
      }
      window.location.href = res.url;
    } catch (e: any) {
      setError(e?.message ?? "Checkout failed.");
      setLoading(null);
    }
  }

  return (
    <section className="flex flex-col gap-12 items-center max-w-[1312px] mx-auto px-8 py-20 w-full">
      <div className="flex flex-col gap-4 items-center text-center">
        <h2 className="font-semibold text-foreground text-[clamp(28px,4vw,44px)] leading-tight tracking-tight">
          Simple, transparent pricing.
        </h2>
        <p className="font-medium leading-7 text-muted-foreground text-lg max-w-[594px]">
          Scan for free, fix with AI on a plan. No hidden fees. AI costs stay
          with your provider.
        </p>
      </div>
      <div className="flex flex-wrap gap-4 items-start justify-center w-full">
        {pricingPlans.map((plan) => (
          <div
            key={plan.name}
            className="glass-panel flex flex-col gap-6 items-start max-w-[420px] min-w-[240px] overflow-hidden p-6 relative rounded-2xl flex-1"
          >
            {/* Plan header */}
            <div className="flex flex-col gap-2 items-start w-full">
              <p className="font-semibold text-foreground text-lg leading-7">
                {plan.name}
              </p>
              <p className="text-muted-foreground text-sm leading-6 w-full">
                {plan.desc}
              </p>
            </div>

            {/* Price */}
            <div className="flex gap-2 items-center w-full">
              <div className="flex gap-1 items-baseline font-semibold whitespace-nowrap">
                <span className="text-muted-foreground text-base leading-6">
                  $
                </span>
                <span className="text-foreground text-[52px] leading-none tracking-tight">
                  {plan.price}
                </span>
              </div>
              <div className="flex flex-col flex-1 min-w-px items-start pt-1.5 text-sm leading-6">
                <span className="text-foreground w-full">
                  {plan.priceLabel}
                </span>
                <span className="text-muted-foreground w-full">
                  {plan.priceSub}
                </span>
              </div>
            </div>

            {/* CTA */}
            <button
              type="button"
              disabled={loading !== null}
              onClick={() => handleUpgrade(plan.shortName)}
              className={`flex gap-2 items-center justify-center px-4 py-2.5 rounded-lg w-full transition-all hover:translate-y-[-1px] disabled:opacity-60 ${
                plan.ctaStyle === "primary"
                  ? "bg-primary text-primary-foreground shadow-[0_4px_18px_-6px_oklch(0.85_0.18_165/0.6)]"
                  : "border border-border/60 bg-surface/40 text-foreground hover:bg-surface/60"
              }`}
            >
              {loading === plan.shortName.toLowerCase() && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span className="font-medium text-sm leading-5">{plan.cta}</span>
            </button>
            {error && loading === null && plan.shortName !== "Free" && (
              <p className="text-[11px] text-red-400">{error}</p>
            )}

            <p className="text-muted-foreground text-sm leading-6 w-full">
              {plan.note}
            </p>

            {/* Divider */}
            <div className="h-px w-full bg-border/40" />

            {/* Features */}
            <div className="flex flex-col gap-2.5 items-start w-full">
              {plan.features.map((f) => (
                <div key={f} className="flex gap-2 items-center w-full">
                  <Check className="h-4 w-4 text-primary shrink-0" />
                  <p className="text-foreground/90 text-sm leading-6 flex-1 min-w-px">
                    {f}
                  </p>
                </div>
              ))}
            </div>

            {/* Glow decoration */}
            {plan.glow && (
              <div className="absolute -top-16 left-0 right-0 h-32 pointer-events-none opacity-50">
                <img
                  alt=""
                  className="block max-w-none size-full"
                  src={plan.glow}
                />
              </div>
            )}

            {/* Shine decoration */}
            <div className="absolute h-px left-[20%] right-[20%] top-0 pointer-events-none opacity-60">
              <img
                alt=""
                className="block max-w-none size-full"
                src={plan.shine}
              />
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

/* ═══════════════════════ FAQ ═══════════════════════ */

const faqItems = [
  {
    q: "Is StackShield easy to set up?",
    a: "Yes — connect Supabase, GitHub, or Vercel using secure sign-in. No API keys to manage, no config files. You can run your first scan in under two minutes.",
  },
  {
    q: "Does StackShield modify my code directly?",
    a: "Only when you approve it. Every fix is proposed by the AI and shown to you before anything is applied. You control what gets changed.",
  },
  {
    q: "How does StackShield compare to a full pentest?",
    a: "A pentest covers a much broader surface area and requires a human expert. StackShield focuses specifically on the automated, repeatable checks that catch the most common vibe-coding vulnerabilities — leaked keys, broken RLS, open CORS — and does it in seconds.",
  },
  {
    q: "What AI providers does it support?",
    a: "You bring your own key. StackShield works with Ollama Cloud, OpenAI, and Anthropic. AI usage costs go directly to your provider account — StackShield doesn't bundle or mark up AI costs.",
  },
  {
    q: "Can I cancel my plan anytime?",
    a: "Yes. You can cancel from your billing dashboard at any time. Your plan stays active until the end of the billing period.",
  },
  {
    q: "What's included in the Production Readiness Checklist PDF?",
    a: "A step-by-step guide to hardening your app beyond automated scanning — covering areas like auth, rate limiting, error handling, and monitoring. Included in Starter and Pro plans.",
  },
];

function FAQSection() {
  const [open, setOpen] = useState<number | null>(null);

  return (
    <section className="flex flex-col isolate items-center max-w-[1312px] mx-auto px-8 py-20 w-full">
      <div className="flex flex-col gap-12 items-center max-w-[720px] w-full z-[1]">
        <h2 className="font-semibold leading-tight text-foreground text-[clamp(28px,4vw,44px)] text-center tracking-tight w-full">
          Questions and Answers
        </h2>
        <div className="flex flex-col items-start w-full">
          {faqItems.map(({ q, a }, i) => (
            <div
              key={i}
              className="border-b border-border/30 flex flex-col items-start overflow-hidden py-4 w-full"
            >
              <button
                className="flex gap-3 items-center w-full text-left"
                onClick={() => setOpen(open === i ? null : i)}
                aria-expanded={open === i}
                aria-controls={`faq-answer-${i}`}
              >
                <div className="flex flex-col flex-1 min-w-px items-start">
                  <p className="font-medium text-foreground text-sm leading-6">
                    {q}
                  </p>
                </div>
                <ChevronDown
                  className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform ${
                    open === i ? "rotate-180" : ""
                  }`}
                />
              </button>
              <p
                id={`faq-answer-${i}`}
                hidden={open !== i}
                className="text-muted-foreground text-sm leading-6 mt-3 w-full"
              >
                {a}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ═══════════════════════ CTA ═══════════════════════ */

function CTASection() {
  return (
    <section className="flex flex-col gap-24 isolate items-center max-w-[1312px] mx-auto overflow-hidden px-8 w-full">
      <div className="flex flex-col gap-12 items-center pb-48 pt-32 w-full z-[2]">
        <h2 className="font-semibold text-foreground text-[clamp(28px,4vw,44px)] text-center leading-tight tracking-tight max-w-[1248px]">
          Start building
        </h2>
      </div>
      {/* Bottom glow ellipses */}
      <div className="absolute bottom-0 h-[280px] left-0 overflow-hidden right-0 z-[1]">
        <div className="-translate-x-1/2 absolute bottom-[-307px] h-[289px] left-1/2 w-[963px]">
          <div className="absolute inset-[-108%_-32%]">
            <img
              alt=""
              className="block max-w-none size-full opacity-20"
              src={imgEllipse1}
            />
          </div>
        </div>
        <div className="-translate-x-1/2 absolute bottom-[-171px] h-[148px] left-1/2 w-[963px]">
          <div className="absolute inset-[-43%_-7%]">
            <img
              alt=""
              className="block max-w-none size-full opacity-15"
              src={imgEllipse2}
            />
          </div>
        </div>
      </div>
    </section>
  );
}

/* ═══════════════════════ Footer ═══════════════════════ */

function Footer() {
  return (
    <footer className="w-full border-t border-border/30 bg-background">
      <div className="max-w-[1312px] mx-auto px-8 py-12">
        <div className="flex flex-wrap gap-12 items-start pb-12 border-b border-border/30">
          {/* Logo */}
          <div className="flex gap-2 items-center min-w-[160px]">
            <div className="relative rounded-md shrink-0 size-7 bg-primary/15 flex items-center justify-center">
              <ShieldCheck className="h-4 w-4 text-primary" />
            </div>
            <span className="font-bold text-foreground text-base tracking-tight">
              StackShield
            </span>
          </div>

          {/* Product */}
          <div className="flex flex-col gap-3 items-start min-w-[120px]">
            <p className="font-semibold text-foreground text-sm">Product</p>
            <Link
              to="/scan-instant"
              className="text-primary text-sm font-medium hover:underline transition-colors"
            >
              Free URL scan
            </Link>
            <Link
              to="/"
              className="text-muted-foreground text-sm hover:text-foreground transition-colors"
            >
              Changelog
            </Link>
            <Link
              to="/receipt-gallery"
              className="text-muted-foreground text-sm hover:text-foreground transition-colors"
            >
              Receipts
            </Link>
            <a
              href="#"
              className="text-muted-foreground text-sm hover:text-foreground transition-colors"
            >
              Roadmap
            </a>
          </div>

          {/* Resources */}
          <div className="flex flex-col gap-3 items-start min-w-[120px]">
            <p className="font-semibold text-foreground text-sm">Resources</p>
            <Link
              to="/guides"
              className="text-muted-foreground text-sm hover:text-foreground transition-colors"
            >
              Security Guides
            </Link>
            <Link
              to="/guides/$slug"
              params={{ slug: "supabase-rls-not-working" }}
              className="text-muted-foreground text-sm hover:text-foreground transition-colors"
            >
              Fix Supabase RLS
            </Link>
            <Link
              to="/guides/$slug"
              params={{ slug: "leaked-api-keys-vibe-coded-app" }}
              className="text-muted-foreground text-sm hover:text-foreground transition-colors"
            >
              Leaked API Keys
            </Link>
            <Link
              to="/guides/$slug"
              params={{ slug: "vibe-coding-security-risks" }}
              className="text-muted-foreground text-sm hover:text-foreground transition-colors"
            >
              Vibe Coding Risks
            </Link>
            <Link
              to="/lovable-security-scan"
              className="text-muted-foreground text-sm hover:text-foreground transition-colors"
            >
              Lovable security scan
            </Link>
            <Link
              to="/bolt-security-scan"
              className="text-muted-foreground text-sm hover:text-foreground transition-colors"
            >
              Bolt security scan
            </Link>
            <Link
              to="/v0-security-scan"
              className="text-muted-foreground text-sm hover:text-foreground transition-colors"
            >
              v0 security scan
            </Link>
            <Link
              to="/cursor-security-scan"
              className="text-muted-foreground text-sm hover:text-foreground transition-colors"
            >
              Cursor security scan
            </Link>
            <Link
              to="/supabase-rls-checker"
              className="text-muted-foreground text-sm hover:text-foreground transition-colors"
            >
              Supabase RLS checker
            </Link>
          </div>

          {/* Company */}
          <div className="flex flex-col gap-3 items-start min-w-[120px]">
            <p className="font-semibold text-foreground text-sm">Company</p>
            <Link
              to="/about"
              className="text-muted-foreground text-sm hover:text-foreground transition-colors"
            >
              About
            </Link>
            <Link
              to="/guides"
              className="text-muted-foreground text-sm hover:text-foreground transition-colors"
            >
              Blog
            </Link>
            <a
              href="#"
              className="text-muted-foreground text-sm hover:text-foreground transition-colors"
            >
              Careers
            </a>
          </div>

          {/* Contact */}
          <div className="flex flex-col gap-3 items-start min-w-[120px]">
            <p className="font-semibold text-foreground text-sm">Contact</p>
            <Link
              to="/pricing"
              className="text-muted-foreground text-sm hover:text-foreground transition-colors"
            >
              Pricing
            </Link>
            <a
              href="https://www.instagram.com/stackshield.org_official"
              target="_blank"
              rel="noopener noreferrer"
              className="text-muted-foreground text-sm hover:text-foreground transition-colors"
            >
              Instagram
            </a>
          </div>

          {/* Support */}
          <div className="flex flex-col gap-3 items-start min-w-[120px]">
            <p className="font-semibold text-foreground text-sm">Support</p>
            <Link
              to="/contact"
              className="text-muted-foreground text-sm hover:text-foreground transition-colors"
            >
              Contact
            </Link>
            <Link
              to="/terms"
              className="text-muted-foreground text-sm hover:text-foreground transition-colors"
            >
              Terms
            </Link>
            <Link
              to="/privacy"
              className="text-muted-foreground text-sm hover:text-foreground transition-colors"
            >
              Privacy
            </Link>
            <Link
              to="/cookies"
              className="text-muted-foreground text-sm hover:text-foreground transition-colors"
            >
              Cookies
            </Link>
            <button
              type="button"
              onClick={openCookieSettings}
              className="text-muted-foreground text-sm hover:text-foreground transition-colors text-left"
            >
              Cookie settings
            </button>
            <Link
              to="/refund"
              className="text-muted-foreground text-sm hover:text-foreground transition-colors"
            >
              Refund
            </Link>
            <Link
              to="/accessibility"
              className="text-muted-foreground text-sm hover:text-foreground transition-colors"
            >
              Accessibility
            </Link>
          </div>
        </div>

        {/* Bottom bar */}
        <div className="flex flex-wrap gap-4 items-center pt-6 text-xs text-muted-foreground">
          <p className="flex-1 min-w-px">
            © {new Date().getFullYear()} StackShield. All rights reserved.
          </p>
          <div className="flex gap-4 items-center whitespace-nowrap">
            <Link
              to="/privacy"
              className="hover:text-foreground transition-colors"
            >
              Privacy Policy
            </Link>
            <Link
              to="/terms"
              className="hover:text-foreground transition-colors"
            >
              Terms of Service
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
