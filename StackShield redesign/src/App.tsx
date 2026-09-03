import { useState } from "react";
import dashboardImg from "@/imports/Image_27-08-2026_at_12.38_PM.png";

const assetPathPrefix = "";

const imgFavicon = `${assetPathPrefix}/1b671.svg`;
const imgChevronDown = `${assetPathPrefix}/9c64c.svg`;
const imgChevronDown1 = `${assetPathPrefix}/88f2a.svg`;
const imgArrowRight = `${assetPathPrefix}/c2564.svg`;
const imgGlows1 = `${assetPathPrefix}/24d4f.svg`;
const imgGlows2 = `${assetPathPrefix}/29a4a.svg`;
const imgEllipse1 = `${assetPathPrefix}/ab1e0.svg`;
const imgEllipse2 = `${assetPathPrefix}/da8df.svg`;
const imgIllustrationGlobe = `${assetPathPrefix}/06910.svg`;
const imgIllustrationRipple = `${assetPathPrefix}/f8bbf.svg`;
const imgEllipse30 = `${assetPathPrefix}/33f19.svg`;
const imgEllipse31 = `${assetPathPrefix}/675a4.svg`;
const imgGlows = `${assetPathPrefix}/b3d05.svg`;
const imgEllipse33 = `${assetPathPrefix}/37dbc.svg`;
const imgGroup5 = `${assetPathPrefix}/e28cd.svg`;
const imgEllipse32 = `${assetPathPrefix}/6b155.svg`;
const imgFigma = `${assetPathPrefix}/7f4f1.svg`;
const imgReact = `${assetPathPrefix}/b33a5.svg`;
const imgTypescript = `${assetPathPrefix}/40044.svg`;
const imgShadcn = `${assetPathPrefix}/8b549.svg`;
const imgTailwind = `${assetPathPrefix}/2630c.svg`;
const imgScanFace = `${assetPathPrefix}/01921.svg`;
const imgMonitorSmartphone = `${assetPathPrefix}/2054b.svg`;
const imgEclipse = `${assetPathPrefix}/15900.svg`;
const imgBlocks = `${assetPathPrefix}/4244b.svg`;
const imgFastForward = `${assetPathPrefix}/30984.svg`;
const imgRocket = `${assetPathPrefix}/f6e2d.svg`;
const imgLanguages = `${assetPathPrefix}/2e4ce.svg`;
const imgSquarePen = `${assetPathPrefix}/dc89c.svg`;
const imgBlocks1 = `${assetPathPrefix}/39384.svg`;
const imgSquarePen1 = `${assetPathPrefix}/975fd.svg`;
const imgPalette = `${assetPathPrefix}/82243.svg`;
const imgCircleCheckBig = `${assetPathPrefix}/f6045.svg`;
const imgVector1 = `${assetPathPrefix}/eb678.svg`;
const imgVector2 = `${assetPathPrefix}/fde16.svg`;
const imgVector3 = `${assetPathPrefix}/f387b.svg`;
const imgShine = `${assetPathPrefix}/26000.svg`;
const imgShine1 = `${assetPathPrefix}/83e59.svg`;
const imgGlow = `${assetPathPrefix}/ef12c.svg`;
const imgGlow1 = `${assetPathPrefix}/0d6d6.svg`;
const imgUser = `${assetPathPrefix}/34fbb.svg`;

function Avatar({ initials, color }: { initials: string; color: string }) {
  return (
    <div
      className="relative rounded-full shrink-0 size-[48px] flex items-center justify-center text-white font-semibold text-[14px]"
      style={{ backgroundColor: color }}
    >
      {initials}
    </div>
  );
}

function IllustrationGlobe({ className }: { className?: string }) {
  return (
    <div className={className || "relative size-[512px]"}>
      <div className="absolute inset-[-63.28%]">
        <img alt="" className="block max-w-none size-full" src={imgIllustrationGlobe} />
      </div>
    </div>
  );
}

function IllustrationChat({ className }: { className?: string }) {
  return (
    <div className={className || "content-stretch flex flex-col gap-2 items-center justify-center px-6 relative size-[512px]"}>
      <div className="h-[261px] relative shrink-0 w-full">
        <div className="-translate-y-1/2 absolute bg-gradient-to-t border border-[rgba(9,9,11,0.2)] border-solid flex flex-col from-[rgba(9,9,11,0.05)] items-center justify-center overflow-clip px-3 py-2 right-0 rounded-xl to-[rgba(9,9,11,0.1)] top-[calc(50%+32.5px)]">
          <p className="font-['Inter'] font-medium text-[#71717a] text-xs leading-4">Let me quickly jump into Sanity and fix it</p>
        </div>
        <div className="-translate-y-1/2 absolute bg-gradient-to-t border border-[rgba(9,9,11,0.2)] border-solid flex flex-col from-[rgba(9,9,11,0.05)] items-center justify-center overflow-clip px-3 py-2 right-0 rounded-xl to-[rgba(9,9,11,0.1)] top-[calc(50%+72.5px)]">
          <p className="font-['Inter'] font-medium text-[#71717a] text-xs leading-4">Done!</p>
        </div>
        <div className="-translate-y-1/2 absolute bg-[#18181b] border-[#09090b] border border-solid flex items-center justify-center px-2 py-1 right-[145px] rounded-[7.2px] top-[calc(50%+118.9px)]">
          <p className="font-['Inter'] font-medium leading-4 text-[#fafafa] text-xs whitespace-nowrap">Erik D.</p>
        </div>
        <div className="-translate-y-1/2 absolute h-[27px] right-[187px] top-[calc(50%+97px)] w-5">
          <div className="absolute inset-[9%_13%_9%_0]">
            <img alt="" className="block max-w-none size-full" src={imgEllipse30} />
          </div>
        </div>
        <div className="-translate-y-1/2 absolute bg-gradient-to-t border border-[rgba(9,9,11,0.2)] border-solid flex flex-col from-[rgba(9,9,11,0.05)] items-center justify-center left-0 overflow-clip px-3 py-2 rounded-xl to-[rgba(9,9,11,0.1)] top-[calc(50%-106.5px)]">
          <p className="font-['Inter'] font-medium text-[#71717a] text-xs leading-4">We need to update this heading before launch</p>
        </div>
        <div className="-translate-y-1/2 absolute bg-[#fdba74] border-[#fb923c] border drop-shadow-[0px_0px_4px_rgba(253,186,116,0.5),0px_0px_32px_#fdba74] flex items-center justify-center left-0 px-2 py-1 rounded-[7.2px] top-[calc(50%-39.1px)]">
          <p className="font-['Inter'] font-medium leading-4 text-[#09090b] text-xs whitespace-nowrap">Sofia G.</p>
        </div>
        <div className="-translate-y-1/2 absolute flex h-[27px] items-center justify-center left-[50px] top-[calc(50%-60.92px)] w-5">
          <div className="-scale-y-100 rotate-180">
            <div className="h-[27px] relative w-5">
              <div className="absolute inset-[9%_13%_9%_0]">
                <img alt="" className="block max-w-none size-full" src={imgEllipse31} />
              </div>
            </div>
          </div>
        </div>
      </div>
      <div className="-translate-x-1/2 -translate-y-1/2 absolute left-1/2 size-[360px] top-1/2">
        <div className="absolute inset-[-111.11%]">
          <img alt="" className="block max-w-none size-full" src={imgGlows} />
        </div>
      </div>
    </div>
  );
}

function IllustrationRisingLarge({ className }: { className?: string }) {
  return (
    <div className={className || "h-[535px] relative w-full"}>
      <div className="absolute h-[1069px] left-[-217px] overflow-clip right-[-216px] top-[-285px]">
        <div className="absolute h-[289px] left-[375px] top-[298px] w-[963px]">
          <div className="absolute inset-[-107.96%_-32.4%]">
            <img alt="" className="block max-w-none size-full" src={imgEllipse1} />
          </div>
        </div>
      </div>
      <div className="absolute h-[539px] left-[101px] right-[101px] top-[-4px]">
        <img alt="" className="absolute block inset-0 max-w-none size-full" src={imgEllipse33} />
      </div>
      <div className="absolute h-[539px] left-[101px] right-[101px] top-[-4px]">
        <img alt="" className="absolute block inset-0 max-w-none size-full" src={imgGroup5} />
      </div>
      <div className="absolute h-[539px] left-[101px] right-[101px] top-[-4px]">
        <div className="absolute inset-[-12.34%_-6.17%_-11.87%_-6.17%]">
          <img alt="" className="block max-w-none size-full" src={imgEllipse32} />
        </div>
      </div>
      <div className="absolute bg-gradient-to-b bottom-0 from-[rgba(255,255,255,0)] h-[434px] left-0 right-0 to-[85.5%] to-white" />
    </div>
  );
}

function Navbar() {
  return (
    <nav className="bg-white flex items-center justify-between max-w-[1312px] mx-auto px-8 py-4 w-full">
      <div className="flex gap-4 items-center">
        <div className="flex gap-2 items-center w-[116px]">
          <div className="relative rounded-[4px] shrink-0 size-6">
            <div className="absolute inset-[-16.67%]">
              <img alt="" className="absolute block inset-0 max-w-none size-full" src={imgFavicon} />
            </div>
          </div>
          <span className="font-['Inter'] font-bold text-[#09090b] text-[18px] leading-7">StackShield</span>
        </div>
        <button className="flex gap-2 items-center justify-center px-4 py-2 rounded-md hover:bg-black/5 transition-colors">
          <span className="font-['Inter'] font-medium text-[#09090b] text-sm leading-5">Pre-launch checkup</span>
          <div className="relative shrink-0 size-3">
            <img alt="" className="absolute block inset-0 max-w-none size-full" src={imgChevronDown} />
          </div>
        </button>
        <button className="flex gap-2 items-center justify-center px-4 py-2 rounded-md hover:bg-black/5 transition-colors">
          <span className="font-['Inter'] font-medium text-[#09090b] text-sm leading-5">How it works</span>
          <div className="relative shrink-0 size-3">
            <img alt="" className="absolute block inset-0 max-w-none size-full" src={imgChevronDown} />
          </div>
        </button>
        <button className="flex gap-2 items-center justify-center px-4 py-2 rounded-md hover:bg-black/5 transition-colors">
          <span className="font-['Inter'] font-medium text-[#09090b] text-sm leading-5">What it fixes</span>
        </button>
      </div>
      <div className="flex gap-4 items-center">
        <button className="flex gap-2 items-center justify-center px-4 py-2 rounded-md hover:bg-black/5 transition-colors">
          <span className="font-['Inter'] font-medium text-[#09090b] text-sm leading-5">Sign in</span>
        </button>
        <a
          href="/login"
          className="bg-gradient-to-b from-[#18181b] to-[rgba(9,9,11,0.8)] flex gap-2 items-center justify-center px-4 py-2 rounded-md shadow-[0px_1px_2px_0px_rgba(0,0,0,0.1),0px_1px_3px_0px_rgba(0,0,0,0.1)] hover:opacity-90 transition-opacity"
        >
          <span className="font-['Inter'] font-medium text-[#fafafa] text-sm leading-5">Get started</span>
        </a>
      </div>
    </nav>
  );
}

function HeroSection() {
  return (
    <section className="bg-white flex flex-col gap-24 isolate items-center max-w-[1312px] mx-auto pt-20 px-8 w-full">
      <div className="flex flex-col gap-12 items-center w-full z-[2]">
        <div className="border border-[rgba(9,9,11,0.2)] flex gap-2 items-center justify-center px-[10px] py-1 rounded-full">
          <span className="font-['Inter'] font-semibold text-[#71717a] text-xs leading-4">Now scanning Vercel deployments.</span>
          <a href="https://stackshield.org" className="flex gap-1 items-center">
            <span className="font-['Inter'] font-semibold text-[#09090b] text-xs leading-4 hover:underline">Learn more</span>
            <div className="relative shrink-0 size-3">
              <img alt="" className="absolute block inset-0 max-w-none size-full" src={imgArrowRight} />
            </div>
          </a>
        </div>
        <h1
          className="bg-clip-text font-['Inter'] font-semibold text-[clamp(48px,7vw,96px)] text-transparent text-center text-shadow-[0px_25px_50px_rgba(0,0,0,0.25)] w-full max-w-[1248px]"
          style={{ backgroundImage: "linear-gradient(110deg, rgb(9,9,11) 24%, rgb(113,113,122) 74%)" }}
        >
          <span className="block leading-none">Vibe-coded it fast?</span>
          <span className="block leading-none">StackShield checks it before launch.</span>
        </h1>
        <p className="font-['Inter'] font-medium leading-7 text-[#71717a] text-xl text-center max-w-[544px]">
          Pre-launch security for apps built with Lovable, Bolt, v0, Cursor, or Replit. Catch leaked keys, broken RLS, and open CORS before your first real user does.
        </p>
      </div>
      {/* Mockup */}
      <div className="flex-1 min-h-px relative rounded-xl w-full z-[1] mb-0">
        <div className="absolute h-[1069px] left-[-217px] right-[-248px] top-[-285px]">
          <img alt="" className="absolute block inset-0 max-w-none size-full" src={imgGlows1} />
        </div>
        <div className="relative bg-[rgba(9,9,11,0.05)] flex flex-col items-start pt-2 px-2 rounded-2xl">
          <div className="aspect-[1232/753] border border-solid border-white relative rounded-lg w-full overflow-hidden">
            <img
              alt="StackShield autonomous agent dashboard"
              className="w-full h-full object-cover"
              src={dashboardImg}
            />
          </div>
        </div>
        <div className="absolute bg-gradient-to-b from-[rgba(255,255,255,0)] inset-0 to-[85.5%] to-[rgba(255,255,255,0.9)] pointer-events-none" />
      </div>
    </section>
  );
}

function LogosSection() {
  return (
    <section className="bg-white flex flex-col gap-12 items-center max-w-[1312px] mx-auto px-8 py-20 w-full">
      <p className="font-['Inter'] font-semibold text-[#09090b] text-sm leading-5 text-center">Built with the best tools</p>
      <div className="flex flex-wrap gap-6 items-center justify-center w-full">
        {[
          { icon: imgFigma, name: "Figma" },
          { icon: imgReact, name: "React.js", version: "19" },
          { icon: imgTypescript, name: "Typescript", version: "5.7" },
          { icon: imgShadcn, name: "Shadcn", version: "2.0" },
          { icon: imgTailwind, name: "Tailwind CSS", version: "4" },
        ].map(({ icon, name, version }) => (
          <div key={name} className="flex gap-2 items-center">
            <div className="relative shrink-0 size-6">
              <img alt={name} className="absolute block inset-0 max-w-none size-full" src={icon} />
            </div>
            <span className="font-['Inter'] font-medium text-[#09090b] text-sm leading-5">{name}</span>
            {version && <span className="font-['Inter'] font-medium text-[#71717a] text-sm leading-5">{version}</span>}
          </div>
        ))}
      </div>
    </section>
  );
}

function BentoSection() {
  return (
    <section className="bg-white flex flex-col gap-12 items-start max-w-[1312px] mx-auto px-8 py-20 w-full">
      <h2 className="font-['Inter'] font-semibold text-[#09090b] text-[clamp(32px,4vw,48px)] leading-none">
        Ship secure apps, faster.
      </h2>
      <div className="flex flex-col gap-4 w-full">
        <div className="flex flex-wrap gap-4 items-stretch">
          <div className="bg-white border border-[rgba(9,9,11,0.2)] flex flex-col gap-6 items-start min-w-[320px] overflow-clip p-6 rounded-xl flex-1 min-h-[400px]">
            <div className="flex flex-col gap-2 items-start w-full">
              <p className="font-['Inter'] font-semibold text-[#09090b] text-2xl leading-8">Leaked keys, caught instantly</p>
              <p className="font-['Inter'] font-normal text-[#71717a] text-base leading-6">
                Scans your GitHub repo, Supabase env, and Vercel config for exposed API keys, tokens, and secrets before any user hits your app.
              </p>
            </div>
            <div className="flex-1 min-h-px relative w-full">
              <IllustrationGlobe className="flex-1 min-h-px relative w-full" />
            </div>
          </div>
          <div className="bg-white border border-[rgba(9,9,11,0.2)] flex flex-col gap-6 items-start min-w-[320px] overflow-clip p-6 rounded-xl flex-1 min-h-[400px]">
            <div className="flex flex-col gap-2 items-start w-full">
              <p className="font-['Inter'] font-semibold text-[#09090b] text-2xl leading-8">You review, we fix</p>
              <p className="font-['Inter'] font-normal text-[#71717a] text-base leading-6">
                Every finding comes with an AI-generated fix. You review and approve — StackShield applies it directly to your repo, database, or deployment.
              </p>
            </div>
            <div className="flex-1 min-h-px relative w-full pt-16">
              <div className="flex-1 min-h-px relative w-full">
                <div className="absolute inset-[-109%_-82%]">
                  <img alt="" className="block max-w-none size-full" src={imgIllustrationRipple} />
                </div>
              </div>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap gap-4 items-stretch">
          <div className="bg-white border border-[rgba(9,9,11,0.2)] flex flex-col gap-6 items-start min-w-[320px] overflow-clip p-6 rounded-xl flex-1 min-h-[400px]">
            <div className="flex flex-col gap-2 items-start w-full">
              <p className="font-['Inter'] font-semibold text-[#09090b] text-2xl leading-8">Fits your vibe-coded stack</p>
              <div className="font-['Inter'] font-normal text-[#71717a] text-base leading-6">
                <p className="mb-2">Built for Lovable, Bolt, v0, Cursor, and Replit projects — no custom setup or complicated integrations.</p>
                <p>Connect in one click, scan in seconds.</p>
              </div>
            </div>
            <div className="flex-1 min-h-px relative w-full">
              <div className="absolute inset-[-109%_-82%]">
                <img alt="" className="block max-w-none size-full" src={imgIllustrationRipple} />
              </div>
            </div>
          </div>
          <div className="bg-white border border-[rgba(9,9,11,0.2)] flex flex-col gap-6 items-start min-w-[320px] overflow-clip p-6 rounded-xl flex-1 min-h-[400px]" style={{ maxWidth: "560px" }}>
            <div className="flex flex-col gap-2 items-start w-full">
              <p className="font-['Inter'] font-semibold text-[#09090b] text-2xl leading-8">Your credentials, encrypted and scoped</p>
              <div className="font-['Inter'] font-normal text-[#71717a] text-base leading-6">
                <p className="mb-2">Credentials are stored encrypted (AES-256-GCM) and used only for scanning. Disconnect anytime to revoke access.</p>
                <p>Scan results are kept for 30 days to detect security drift. Delete your account to remove all data.</p>
              </div>
            </div>
            <div className="flex-1 min-h-px relative w-full">
              <IllustrationChat className="flex-1 min-h-px relative w-full" />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

const featureItems = [
  { icon: imgScanFace, title: "Supabase RLS audits", desc: "Automatically checks every Postgres table for missing or broken Row-Level Security policies." },
  { icon: imgMonitorSmartphone, title: "GitHub secrets sweep", desc: "Scans your entire repository for leaked API keys, tokens, passwords, and other sensitive strings." },
  { icon: imgEclipse, title: "Vercel env inspection", desc: "Reviews your Vercel deployment environment variables for exposed secrets and misconfigurations." },
  { icon: imgBlocks, title: "CORS misconfiguration", desc: "Catches open CORS headers that would let any site read your API responses." },
  { icon: imgFastForward, title: "AI-powered auto-fixes", desc: "Every finding ships with a one-click AI fix — review it, approve it, and it's applied instantly." },
  { icon: imgRocket, title: "Production Readiness PDF", desc: "Get a step-by-step hardening checklist you can share with your team or investors." },
  { icon: imgLanguages, title: "Works with any AI provider", desc: "Bring your own Ollama Cloud, OpenAI, or Anthropic key — AI costs stay yours." },
  { icon: imgSquarePen, title: "Full audit receipt", desc: "Download a complete log of every scan, finding, and fix applied for your records." },
];

function FeaturesSection() {
  return (
    <section className="bg-white flex flex-col gap-20 items-center max-w-[1312px] mx-auto px-8 py-20 w-full">
      <h2 className="font-['Inter'] font-semibold text-[#09090b] text-[clamp(32px,4vw,48px)] text-center leading-none">
        Everything you need.<br />Nothing you don't.
      </h2>
      <div className="flex flex-wrap gap-12 items-start w-full">
        {featureItems.map(({ icon, title, desc }) => (
          <div key={title} className="flex flex-col gap-2 items-start min-w-[240px] flex-1">
            <div className="flex gap-2 items-center w-full">
              <div className="relative shrink-0 size-6">
                <img alt="" className="absolute block inset-0 max-w-none size-full" src={icon} />
              </div>
              <p className="font-['Inter'] font-semibold text-[#09090b] text-[18px] leading-7 flex-1 min-w-px">{title}</p>
            </div>
            <p className="font-['Inter'] font-normal text-[#71717a] text-base leading-6 w-full">{desc}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

function QualitySection() {
  return (
    <section className="bg-white flex flex-col gap-24 isolate items-center max-w-[1312px] mx-auto pt-32 px-8 w-full overflow-hidden">
      <div className="flex flex-col gap-12 items-center text-center w-full z-[2]">
        <p
          className="bg-clip-text font-['Inter'] font-semibold leading-none text-[clamp(40px,5.5vw,72px)] text-transparent text-shadow-[0px_25px_50px_rgba(0,0,0,0.25)] max-w-[1248px]"
          style={{ backgroundImage: "linear-gradient(116deg, rgb(9,9,11) 24%, rgb(113,113,122) 74%)" }}
        >
          Security you can trust.<br />And ship on.
        </p>
        <p className="font-['Inter'] font-medium leading-7 text-[#71717a] text-xl max-w-[580px]">
          Every scan is thorough, every fix is reviewed by you, and every receipt is yours to keep. StackShield is built on trust — no surprises, no lock-in.
        </p>
      </div>
      <IllustrationRisingLarge className="h-[535px] relative shrink-0 w-full z-[1]" />
    </section>
  );
}

function HowItWorksSection() {
  const [activeTab, setActiveTab] = useState(0);
  const tabs = [
    {
      icon: imgBlocks1,
      title: "Connect your integrations",
      desc: "Link Supabase, GitHub, and Vercel in one click using secure sign-in. Your credentials stay in-browser only.",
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

  return (
    <section className="bg-white flex flex-col gap-24 isolate items-center max-w-[1312px] mx-auto px-8 py-20 w-full">
      <div className="flex flex-col gap-8 items-center text-center w-full z-[2]">
        <p
          className="bg-clip-text font-['Inter'] font-semibold leading-none text-[clamp(32px,4vw,48px)] text-transparent text-shadow-[0px_25px_50px_rgba(0,0,0,0.25)] max-w-[1248px]"
          style={{ backgroundImage: "linear-gradient(146deg, rgb(9,9,11) 24%, rgb(113,113,122) 74%)" }}
        >
          Make the right impression
        </p>
        <p className="font-['Inter'] font-medium leading-7 text-[#71717a] text-xl max-w-[578px]">
          StackShield runs pre-launch security checks so you can ship your vibe-coded app with confidence — no pentest required.
        </p>
      </div>
      <div className="flex flex-wrap gap-4 items-start justify-center w-full z-[1]">
        <div className="flex flex-col gap-3 items-start min-w-[240px] w-[373px]">
          {tabs.map((tab, i) => (
            <button
              key={i}
              onClick={() => setActiveTab(i)}
              className={`flex gap-2 items-start pl-3 pr-5 py-3 rounded-md w-full text-left transition-colors ${i === activeTab ? "bg-gradient-to-t border border-[rgba(9,9,11,0.2)] from-[rgba(9,9,11,0.05)] to-[rgba(9,9,11,0.1)]" : "hover:bg-black/5"}`}
            >
              <div className="flex items-center p-0.5 shrink-0">
                <div className="relative size-4">
                  <img alt="" className="absolute block inset-0 max-w-none size-full" src={tab.icon} />
                </div>
              </div>
              <div className="flex flex-col items-start flex-1 min-w-px">
                <p className={`font-['Inter'] font-semibold text-sm leading-5 ${i === activeTab ? "text-[#09090b]" : "text-[#71717a]"}`}>{tab.title}</p>
                <p className={`font-['Inter'] font-medium text-xs leading-4 ${i === activeTab ? "text-[#71717a]" : "text-[#71717a]"}`}>{tab.desc}</p>
              </div>
            </button>
          ))}
        </div>
        <div className="aspect-[859/482] bg-white border border-[rgba(9,9,11,0.1)] flex flex-col items-start flex-1 min-h-[240px] min-w-[240px] overflow-clip p-8 relative rounded-xl">
          <div className="relative rounded-xl shrink-0 w-full" style={{ height: "600px" }}>
            <div className="absolute h-[1069px] left-[-217px] right-[-248px] top-[-285px]">
              <img alt="" className="absolute block inset-0 max-w-none size-full" src={imgGlows2} />
            </div>
            <div className="absolute bg-[rgba(9,9,11,0.05)] flex flex-col items-start left-0 pt-2 px-2 right-0 rounded-2xl top-0">
              <div className="border border-solid border-white relative rounded-lg w-full overflow-hidden" style={{ aspectRatio: "1232/753" }}>
                <img
                  alt="StackShield dashboard"
                  className="w-full h-full object-cover"
                  src={dashboardImg}
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

const testimonials = [
  { name: "Zara Qadir", handle: "@zara_q", color: "#8b5cf6", initials: "ZQ", text: "Caught an exposed Supabase key in my Lovable app before it went live. Would have been a nightmare to clean up. StackShield is now mandatory in my launch checklist." },
  { name: "Fabrizio Fernandez", handle: "@fab3304", color: "#f59e0b", initials: "FF", text: "The RLS audit alone is worth it. Found three tables with no policies on a production Supabase project. Fixed in minutes with the AI suggestions." },
  { name: "Felix Beaumont", handle: "@felixbs", color: "#10b981", initials: "FB", text: "I vibe-code everything with Bolt and always worried about security. StackShield gives me the confidence to actually ship." },
  { name: "Olivia Blackwood", handle: "@olivia1992", color: "#ef4444", initials: "OB", text: "Found a GitHub secret I'd committed six months ago buried in an old branch. Couldn't have found that manually. Incredible." },
  { name: "Esme Rothschild", handle: "@EsmeRothArt", color: "#ec4899", initials: "ER", text: "Set up in under two minutes. Connected Supabase, ran the scan, got the report, fixed three issues. That's a product." },
  { name: "Darius Flynn", handle: "@flynnn", color: "#3b82f6", initials: "DF", text: "The audit receipt PDF is perfect for showing clients and investors that you've actually thought about security." },
  { name: "Kai Nakamura", handle: "@KaiNakWaves", color: "#14b8a6", initials: "KN", text: "Open CORS headers on my v0 project were discovered in seconds. The fix was right there — reviewed it, approved it, done." },
];

function TestimonialsSection() {
  const row1 = testimonials.slice(0, 4);
  const row2 = testimonials.slice(4);

  return (
    <section className="bg-white flex flex-col gap-20 items-center max-w-[1312px] mx-auto px-8 py-20 w-full">
      <div className="flex flex-col gap-9 items-center text-center">
        <h2 className="font-['Inter'] font-semibold text-[#09090b] text-[clamp(32px,4vw,48px)] leading-none">
          Loved by builders<br />across the planet
        </h2>
        <p className="font-['Inter'] font-medium leading-7 text-[#71717a] text-xl max-w-[580px]">
          {"Here's what builders are saying about StackShield"}
        </p>
      </div>
      <div className="flex flex-col gap-6 items-center overflow-clip relative w-full">
        <div className="flex flex-wrap gap-6 items-start justify-center w-full">
          {row1.map(({ name, handle, color, initials, text }) => (
            <div key={name} className="bg-gradient-to-b border border-[rgba(9,9,11,0.1)] flex flex-col from-[rgba(9,9,11,0.04)] items-start overflow-clip p-6 rounded-xl flex-1 min-w-[280px] max-w-[421px] to-[rgba(9,9,11,0.02)]">
              <div className="flex flex-col gap-2 items-start w-full">
                <div className="flex gap-3 items-center w-full">
                  <Avatar initials={initials} color={color} />
                  <div className="flex flex-col items-start">
                    <p className="font-['Inter'] font-semibold text-[#09090b] text-[18px] leading-7">{name}</p>
                    <p className="font-['Inter'] font-normal text-[#71717a] text-base leading-6">{handle}</p>
                  </div>
                </div>
                <p className="font-['Inter'] font-normal text-[#71717a] text-base leading-6">{text}</p>
              </div>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap gap-6 items-start justify-center w-full">
          {row2.map(({ name, handle, color, initials, text }) => (
            <div key={name} className="bg-gradient-to-b border border-[rgba(9,9,11,0.1)] flex flex-col from-[rgba(9,9,11,0.04)] items-start overflow-clip p-6 rounded-xl flex-1 min-w-[280px] max-w-[421px] to-[rgba(9,9,11,0.02)]">
              <div className="flex flex-col gap-2 items-start w-full">
                <div className="flex gap-3 items-center w-full">
                  <Avatar initials={initials} color={color} />
                  <div className="flex flex-col items-start">
                    <p className="font-['Inter'] font-semibold text-[#09090b] text-[18px] leading-7">{name}</p>
                    <p className="font-['Inter'] font-normal text-[#71717a] text-base leading-6">{handle}</p>
                  </div>
                </div>
                <p className="font-['Inter'] font-normal text-[#71717a] text-base leading-6">{text}</p>
              </div>
            </div>
          ))}
        </div>
        <div className="absolute bottom-0 right-0 top-0 w-[200px] pointer-events-none" style={{ containerType: "size" }}>
          <div className="-rotate-90 h-[100cqw] w-[100cqh]">
            <div className="bg-gradient-to-b from-[rgba(255,255,255,0)] size-full to-[85.5%] to-white" />
          </div>
        </div>
        <div className="absolute bottom-0 left-0 top-0 w-[200px] pointer-events-none" style={{ containerType: "size" }}>
          <div className="rotate-90 h-[100cqw] w-[100cqh]">
            <div className="bg-gradient-to-b from-[rgba(255,255,255,0)] size-full to-[85.5%] to-white" />
          </div>
        </div>
      </div>
    </section>
  );
}

function PricingSection() {
  const plans = [
    {
      name: "Free",
      icon: null,
      desc: "For everyone starting out — no card needed, no expiry.",
      price: "0",
      priceLabel: "free",
      priceSub: "forever",
      cta: "Start free",
      ctaStyle: "secondary",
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
      icon: imgUser,
      desc: "For indie devs and solo founders shipping their first product.",
      price: "20",
      priceLabel: "per month",
      priceSub: "billed monthly",
      cta: "Upgrade to Starter",
      ctaStyle: "primary",
      note: "Cancel anytime",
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
      icon: imgUser,
      desc: "For teams and agencies shipping multiple products.",
      price: "69",
      priceLabel: "per month",
      priceSub: "billed monthly",
      cta: "Upgrade to Pro",
      ctaStyle: "secondary",
      note: "Cancel anytime",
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

  return (
    <section className="bg-white flex flex-col gap-12 items-center max-w-[1312px] mx-auto px-8 py-20 w-full">
      <div className="flex flex-col gap-4 items-center text-center">
        <h2 className="font-['Inter'] font-semibold text-[#09090b] text-[clamp(32px,4vw,48px)] leading-none">
          Simple, transparent pricing.
        </h2>
        <p className="font-['Inter'] font-medium leading-7 text-[#71717a] text-xl max-w-[594px]">
          Scan for free, fix with AI on a plan. No hidden fees. AI costs stay with your provider.
        </p>
      </div>
      <div className="flex flex-wrap gap-4 items-start justify-center w-full">
        {plans.map((plan) => (
          <div
            key={plan.name}
            className="bg-white border border-[rgba(9,9,11,0.2)] flex flex-col gap-6 items-start max-w-[420px] min-w-[240px] overflow-clip p-6 relative rounded-xl flex-1"
          >
            {/* Plan header */}
            <div className="flex flex-col gap-2 items-start w-full">
              <div className="flex gap-2 items-center w-full">
                {plan.icon && (
                  <div className="relative shrink-0 size-4">
                    <img alt="" className="absolute block inset-0 max-w-none size-full" src={plan.icon} />
                  </div>
                )}
                <p className="font-['Inter'] font-semibold text-[#09090b] text-xl leading-7 flex-1 min-w-px">{plan.name}</p>
              </div>
              <p className="font-['Inter'] font-normal text-[#71717a] text-base leading-6 w-full">{plan.desc}</p>
            </div>

            {/* Price */}
            <div className="flex gap-2 items-center w-full">
              <div className="flex gap-2 items-baseline h-[66px] font-['Inter'] font-semibold whitespace-nowrap">
                <span className="text-[#71717a] text-base leading-6">$</span>
                <span className="text-[#09090b] text-[60px] leading-none">{plan.price}</span>
              </div>
              <div className="flex flex-col flex-1 min-w-px items-start pt-1.5 font-['Inter'] font-normal text-base leading-6">
                <span className="text-[#18181b] w-full">{plan.priceLabel}</span>
                <span className="text-[#71717a] w-full">{plan.priceSub}</span>
              </div>
            </div>

            {/* CTA */}
            <a
              href="https://stackshield.org/pricing"
              className={`flex gap-2 items-center justify-center px-4 py-[10px] rounded-md w-full transition-opacity hover:opacity-90 ${
                plan.ctaStyle === "primary"
                  ? "bg-gradient-to-b from-[#18181b] to-[rgba(9,9,11,0.8)] shadow-[0px_1px_2px_0px_rgba(0,0,0,0.1),0px_1px_3px_0px_rgba(0,0,0,0.1)]"
                  : "bg-gradient-to-t border border-[rgba(9,9,11,0.2)] from-[rgba(9,9,11,0.05)] to-[rgba(9,9,11,0.1)]"
              }`}
            >
              <span className={`font-['Inter'] font-medium text-sm leading-5 ${plan.ctaStyle === "primary" ? "text-[#fafafa]" : "text-[#09090b]"}`}>
                {plan.cta}
              </span>
            </a>

            <p className="font-['Inter'] font-normal text-[#71717a] text-base leading-6 w-full">{plan.note}</p>

            {/* Divider */}
            <div className="h-0 relative shrink-0 w-full">
              <div className="absolute inset-[-0.5px_0]">
                <img alt="" className="block max-w-none size-full" src={plan.divider} />
              </div>
            </div>

            {/* Features */}
            <div className="flex flex-col gap-2 items-start w-full">
              {plan.features.map((f) => (
                <div key={f} className="flex gap-2 items-center w-full">
                  <div className="relative shrink-0 size-4">
                    <img alt="" className="absolute block inset-0 max-w-none size-full" src={imgCircleCheckBig} />
                  </div>
                  <p className="font-['Inter'] font-normal text-[#18181b] text-base leading-6 flex-1 min-w-px">{f}</p>
                </div>
              ))}
            </div>

            {/* Glow decoration */}
            {plan.glow && (
              <div className="absolute h-[144.5px] left-[2.5px] top-[-80px] w-[481.5px] pointer-events-none">
                <div className="absolute inset-[-107.96%_-32.4%]">
                  <img alt="" className="block max-w-none size-full" src={plan.glow} />
                </div>
              </div>
            )}

            {/* Shine decoration */}
            <div className="absolute h-0 left-[75px] right-[75px] top-0 pointer-events-none">
              <div className="absolute inset-[-1px_0]">
                <img alt="" className="block max-w-none size-full" src={plan.shine} />
              </div>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

const faqItems = [
  { q: "Is StackShield easy to set up?", a: "Yes — connect Supabase, GitHub, or Vercel using secure sign-in. No API keys to manage, no config files. You can run your first scan in under two minutes." },
  { q: "Does StackShield modify my code directly?", a: "Only when you approve it. Every fix is proposed by the AI and shown to you before anything is applied. You control what gets changed." },
  { q: "How does StackShield compare to a full pentest?", a: "A pentest covers a much broader surface area and requires a human expert. StackShield focuses specifically on the automated, repeatable checks that catch the most common vibe-coding vulnerabilities — leaked keys, broken RLS, open CORS — and does it in seconds." },
  { q: "What AI providers does it support?", a: "You bring your own key. StackShield works with Ollama Cloud, OpenAI, and Anthropic. AI usage costs go directly to your provider account — StackShield doesn't bundle or mark up AI costs." },
  { q: "Can I cancel my plan anytime?", a: "Yes. You can cancel from your billing dashboard at any time. Your plan stays active until the end of the billing period." },
  { q: "What's included in the Production Readiness Checklist PDF?", a: "A step-by-step guide to hardening your app beyond automated scanning — covering areas like auth, rate limiting, error handling, and monitoring. Included in Starter and Pro plans." },
];

function FAQSection() {
  const [open, setOpen] = useState<number | null>(null);

  return (
    <section className="bg-white flex flex-col isolate items-center max-w-[1312px] mx-auto px-8 py-20 w-full">
      <div className="flex flex-col gap-12 items-center max-w-[720px] w-full z-[1]">
        <h2 className="font-['Inter'] font-semibold leading-none text-[#09090b] text-[clamp(32px,4vw,48px)] text-center text-shadow-[0px_25px_50px_rgba(0,0,0,0.25)] w-full">
          Questions and Answers
        </h2>
        <div className="flex flex-col items-start w-full">
          {faqItems.map(({ q, a }, i) => (
            <div key={i} className="border-[rgba(9,9,11,0.1)] border-b flex flex-col items-start overflow-clip py-4 w-full">
              <button
                className="flex gap-3 items-center w-full text-left"
                onClick={() => setOpen(open === i ? null : i)}
              >
                <div className="flex flex-col flex-1 min-w-px items-start">
                  <p className="font-['Inter'] font-medium text-[#09090b] text-base leading-6">{q}</p>
                </div>
                <div className={`relative shrink-0 size-4 transition-transform ${open === i ? "rotate-180" : ""}`}>
                  <img alt="" className="absolute block inset-0 max-w-none size-full" src={imgChevronDown1} />
                </div>
              </button>
              {open === i && (
                <p className="font-['Inter'] font-normal text-[#71717a] text-base leading-6 mt-3 w-full">{a}</p>
              )}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function CTASection() {
  return (
    <section className="bg-white flex flex-col gap-24 isolate items-center max-w-[1312px] mx-auto overflow-clip px-8 w-full">
      <div className="flex flex-col gap-12 items-center pb-48 pt-32 w-full z-[2]">
        <h2 className="font-['Inter'] font-semibold text-[#09090b] text-[clamp(32px,4vw,48px)] text-center leading-none max-w-[1248px]">
          Start building
        </h2>
      </div>
      <div className="absolute bottom-0 h-[280px] left-0 overflow-clip right-0 z-[1]">
        <div className="-translate-x-1/2 absolute bottom-[-307px] h-[289px] left-1/2 w-[963px]">
          <div className="absolute inset-[-107.96%_-32.4%]">
            <img alt="" className="block max-w-none size-full" src={imgEllipse1} />
          </div>
        </div>
        <div className="-translate-x-1/2 absolute bottom-[-171px] h-[148px] left-1/2 w-[963px]">
          <div className="absolute inset-[-43.24%_-6.65%]">
            <img alt="" className="block max-w-none size-full" src={imgEllipse2} />
          </div>
        </div>
      </div>
    </section>
  );
}

function Footer() {
  return (
    <footer className="bg-white flex flex-col gap-4 items-start max-w-[1312px] mx-auto p-8 w-full">
      <div className="border-[rgba(9,9,11,0.1)] border-b flex flex-wrap gap-4 items-start pb-24 pt-12 w-full">
        <div className="flex flex-1 gap-2 items-center min-w-[104px]">
          <div className="relative rounded-[4px] shrink-0 size-6">
            <div className="absolute inset-[-16.67%]">
              <img alt="" className="absolute block inset-0 max-w-none size-full" src={imgFavicon} />
            </div>
          </div>
          <span className="font-['Inter'] font-bold text-[#09090b] text-[18px] leading-7">StackShield</span>
        </div>
        {[
          { title: "Product", links: ["Changelog", "Receipts", "Roadmap"] },
          { title: "Company", links: ["About", "Blog", "Careers"] },
          { title: "Contact", links: ["Pricing", "Discord", "Twitter"] },
        ].map(({ title, links }) => (
          <div key={title} className="flex flex-col flex-1 gap-4 items-start min-w-[104px] font-['Inter'] text-sm leading-5">
            <p className="font-semibold text-[#09090b]">{title}</p>
            {links.map((l) => (
              <p key={l} className="font-normal text-[#71717a] hover:text-[#09090b] cursor-pointer transition-colors">{l}</p>
            ))}
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-4 items-start font-['Inter'] font-normal text-[#71717a] text-xs leading-4 w-full">
        <p className="flex-1 min-w-px">© 2025 StackShield. All rights reserved.</p>
        <div className="flex gap-4 items-start whitespace-nowrap">
          <span className="hover:text-[#09090b] cursor-pointer transition-colors">Privacy Policy</span>
          <span className="hover:text-[#09090b] cursor-pointer transition-colors">Terms of Service</span>
        </div>
      </div>
    </footer>
  );
}

export default function App() {
  return (
    <div className="bg-white w-full min-h-screen flex flex-col items-center overflow-x-hidden">
      <div className="w-full">
        <Navbar />
        <HeroSection />
        <LogosSection />
        <BentoSection />
        <FeaturesSection />
        <QualitySection />
        <HowItWorksSection />
        <TestimonialsSection />
        <PricingSection />
        <FAQSection />
        <CTASection />
        <Footer />
      </div>
    </div>
  );
}
