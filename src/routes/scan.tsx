import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  Database,
  Github,
  Cloud,
  CheckCircle2,
  Circle,
  ShieldCheck,
  ShieldAlert,
  Zap,
  Lock,
  KeyRound,
  ArrowRight,
  Terminal,
  Activity,
  FileCode,
  RefreshCw,
  ExternalLink,
  Sparkles,
  ChevronRight,
} from "lucide-react";

export const Route = createFileRoute("/scan")({
  head: () => ({
    meta: [
      { title: "Run a Scan — Sentinel" },
      { name: "description", content: "Connect any combination of your stack — Supabase, GitHub, Vercel — and let the agent scan, patch, and verify." },
    ],
  }),
  component: SentinelApp,
});

type Source = "supabase" | "github" | "vercel";
type Step = "connect" | "scan" | "receipt" | "verify";

type Connector = {
  id: "supabase" | "github" | "vercel";
  name: string;
  subtitle: string;
  icon: typeof Database;
  fields: { label: string; placeholder: string; type?: string }[];
  accent: string;
};

const CONNECTORS: Connector[] = [
  {
    id: "supabase",
    name: "Supabase Database",
    subtitle: "Read schema, audit RLS, patch policies",
    icon: Database,
    accent: "from-emerald-400/30 to-teal-400/10",
    fields: [
      { label: "Project URL", placeholder: "https://xyzcompany.supabase.co" },
      { label: "Service Role Key", placeholder: "eyJhbGciOi...", type: "password" },
    ],
  },
  {
    id: "github",
    name: "GitHub Repository",
    subtitle: "Scan codebase for secrets & misconfigurations",
    icon: Github,
    accent: "from-violet-400/30 to-fuchsia-400/10",
    fields: [
      { label: "Repository", placeholder: "acme-inc/web-app" },
      { label: "Personal Access Token", placeholder: "ghp_xxxxxxxxxxxx", type: "password" },
    ],
  },
  {
    id: "vercel",
    name: "Vercel Deployment",
    subtitle: "Rotate env vars, trigger secure rebuilds",
    icon: Cloud,
    accent: "from-sky-400/30 to-indigo-400/10",
    fields: [
      { label: "Team / Project Slug", placeholder: "acme/storefront" },
      { label: "Vercel API Token", placeholder: "vrcl_xxxxxxxxxxxx", type: "password" },
    ],
  },
];

type LogEntry = {
  ts: string;
  kind: "agent" | "alert" | "fix" | "info";
  source: Source | "system";
  text: string;
};

const SCAN_LOGS: Omit<LogEntry, "ts">[] = [
  { source: "system",   kind: "info",  text: "Session bootstrapped • agent_id=stnl_a4f9 • region=iad1" },
  { source: "supabase", kind: "agent", text: "Authenticating with Supabase service role…" },
  { source: "supabase", kind: "agent", text: "Scanning public schema for table permissions…" },
  { source: "supabase", kind: "alert", text: "Table 'profiles' has RLS disabled! Public write access exposed." },
  { source: "supabase", kind: "agent", text: "Generating custom authenticated user ownership policy…" },
  { source: "supabase", kind: "fix",   text: "Patched 'profiles' RLS inside atomic transaction." },
  { source: "supabase", kind: "agent", text: "Auditing 'orders' and 'payments' for anon SELECT grants…" },
  { source: "supabase", kind: "alert", text: "'orders' exposes anon SELECT on customer_email column." },
  { source: "supabase", kind: "fix",   text: "Revoked anon SELECT, added has_role(auth.uid(),'admin') policy." },
  { source: "github",   kind: "agent", text: "Cloning repo acme-inc/web-app @ main (sha 8f2a1c4)…" },
  { source: "github",   kind: "agent", text: "Scanning frontend codebase for hardcoded string constants…" },
  { source: "github",   kind: "alert", text: "Found active Stripe Secret Key exposed in /components/Checkout.tsx!" },
  { source: "github",   kind: "fix",   text: "Opened PR #482: removed inline key from Checkout.tsx." },
  { source: "vercel",   kind: "agent", text: "Moving key to secure Vercel Env Variables and triggering fresh production rebuild…" },
  { source: "vercel",   kind: "fix",   text: "STRIPE_SECRET_KEY migrated • Vercel deployment dpl_92ba queued." },
  { source: "vercel",   kind: "agent", text: "Rotating compromised credential via Stripe API…" },
  { source: "vercel",   kind: "fix",   text: "Old Stripe key revoked. New key issued and synced to production." },
  { source: "vercel",   kind: "agent", text: "Verifying CSP headers and CORS allowlist on vercel.json…" },
  { source: "vercel",   kind: "fix",   text: "Tightened CORS — removed wildcard origin, added strict-origin-when-cross-origin." },
  { source: "system",   kind: "info",  text: "All remediations committed atomically. Generating receipt…" },
];

const RECEIPT_ROWS: { id: string; source: Source; area: string; target: string; before: string; after: string; fix: string }[] = [
  { id: "RLS-001", source: "supabase", area: "Supabase", target: "public.profiles", before: "RLS Disabled", after: "RLS Enforced", fix: "Added owner-scope policy on auth.uid() = user_id" },
  { id: "RLS-002", source: "supabase", area: "Supabase", target: "public.orders",   before: "Anon SELECT", after: "Admin Only",   fix: "Revoked anon, applied has_role(uid,'admin') policy" },
  { id: "RLS-003", source: "supabase", area: "Supabase", target: "public.payments", before: "Public Read", after: "Owner Read",   fix: "Tightened SELECT to user_id = auth.uid()" },
  { id: "SEC-014", source: "github",   area: "GitHub",   target: "Checkout.tsx",    before: "Key Exposed", after: "PR Opened",    fix: "PR #482 removes inline STRIPE_SECRET_KEY" },
  { id: "SEC-015", source: "vercel",   area: "Vercel",   target: "STRIPE_SECRET_KEY", before: "Compromised", after: "Rotated",    fix: "Stored encrypted in Vercel env, old key revoked" },
  { id: "DEP-022", source: "vercel",   area: "Vercel",   target: "vercel.json",     before: "CORS: *",     after: "Strict CORS",  fix: "Replaced wildcard with explicit origin allowlist" },
];

function SentinelApp() {
  const [step, setStep] = useState<Step>("connect");
  const [connected, setConnected] = useState<Record<string, boolean>>({});

  const connectedSources = useMemo(
    () => CONNECTORS.map((c) => c.id).filter((id) => connected[id]) as Source[],
    [connected],
  );
  const anyConnected = connectedSources.length > 0;
  const allConnected = connectedSources.length === CONNECTORS.length;

  return (
    <div className="min-h-screen text-foreground">
      <TopBar step={step} />
      <main className="mx-auto max-w-7xl px-6 pb-24 pt-10 sm:px-8">
        <AnimatePresence mode="wait">
          {step === "connect" && (
            <motion.div
              key="connect"
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -16 }}
              transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
            >
              <ConnectView
                connected={connected}
                setConnected={setConnected}
                anyConnected={anyConnected}
                allConnected={allConnected}
                connectedCount={connectedSources.length}
                onContinue={() => setStep("scan")}
              />
            </motion.div>
          )}
          {step === "scan" && (
            <motion.div
              key="scan"
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -16 }}
              transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
            >
              <ScanView sources={connectedSources} onComplete={() => setStep("receipt")} />
            </motion.div>
          )}
          {step === "receipt" && (
            <motion.div
              key="receipt"
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -16 }}
              transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
            >
              <ReceiptView sources={connectedSources} onVerify={() => setStep("verify")} />
            </motion.div>
          )}
          {step === "verify" && (
            <motion.div
              key="verify"
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -16 }}
              transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
            >
              <VerifyView sources={connectedSources} onRestart={() => { setStep("connect"); setConnected({}); }} />
            </motion.div>
          )}
        </AnimatePresence>
      </main>
    </div>
  );
}

/* ---------------- Top Bar ---------------- */
function TopBar({ step }: { step: Step }) {
  const steps: { id: Step; label: string }[] = [
    { id: "connect", label: "Connect" },
    { id: "scan",    label: "Scan & Fix" },
    { id: "receipt", label: "Receipt" },
    { id: "verify",  label: "Verify" },
  ];
  const idx = steps.findIndex((s) => s.id === step);

  return (
    <header className="sticky top-0 z-30 border-b border-border/60 bg-background/60 backdrop-blur-xl">
      <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-4 sm:px-8">
        <div className="flex items-center gap-2.5">
          <div className="relative grid h-8 w-8 place-items-center rounded-lg bg-primary text-primary-foreground">
            <ShieldCheck className="h-4.5 w-4.5" strokeWidth={2.5} />
            <span className="absolute inset-0 rounded-lg ring-1 ring-primary/40" />
          </div>
          <div className="leading-tight">
            <p className="text-sm font-semibold tracking-tight">Sentinel</p>
            <p className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground">Autonomous Agent</p>
          </div>
        </div>

        <nav className="hidden items-center gap-1 rounded-full border border-border/60 bg-surface/60 p-1 md:flex">
          {steps.map((s, i) => {
            const active = s.id === step;
            const done = i < idx;
            return (
              <div
                key={s.id}
                className={`flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-medium transition-all ${
                  active
                    ? "bg-primary text-primary-foreground shadow-[0_4px_18px_-6px_oklch(0.85_0.18_165/0.6)]"
                    : done
                    ? "text-foreground/80"
                    : "text-muted-foreground"
                }`}
              >
                <span className={`grid h-4 w-4 place-items-center rounded-full text-[10px] ${active ? "bg-primary-foreground/20" : done ? "bg-primary/20 text-primary" : "bg-muted"}`}>
                  {done ? <CheckCircle2 className="h-3 w-3" /> : i + 1}
                </span>
                {s.label}
              </div>
            );
          })}
        </nav>

        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <span className="hidden h-2 w-2 animate-pulse-dot rounded-full bg-primary sm:block" />
          <span className="hidden font-mono sm:block">agent_id: stnl_a4f9</span>
        </div>
      </div>
    </header>
  );
}

/* ---------------- 1. Connect ---------------- */
function ConnectView({
  connected,
  setConnected,
  anyConnected,
  allConnected,
  connectedCount,
  onContinue,
}: {
  connected: Record<string, boolean>;
  setConnected: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  anyConnected: boolean;
  allConnected: boolean;
  connectedCount: number;
  onContinue: () => void;
}) {
  return (
    <section>
      <div className="mb-12 max-w-2xl">
        <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-border/60 bg-surface/60 px-3 py-1 text-[11px] font-medium uppercase tracking-[0.16em] text-muted-foreground">
          <Sparkles className="h-3 w-3 text-primary" />
          Step 01 · Onboarding
        </div>
        <h1 className="text-4xl font-semibold leading-[1.05] tracking-tight sm:text-5xl">
          Link your stack.<br />
          <span className="text-gradient">Sentinel does the rest.</span>
        </h1>
        <p className="mt-4 max-w-xl text-[15px] leading-relaxed text-muted-foreground">
          Connect one, two, or all three surfaces — whichever you've shipped so far.
          Sentinel will only scan what you authorize, operates with least privilege,
          and remediates inside atomic transactions.
        </p>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        {CONNECTORS.map((c, i) => (
          <ConnectorCard
            key={c.id}
            connector={c}
            connected={!!connected[c.id]}
            onConnect={() => setConnected((p) => ({ ...p, [c.id]: true }))}
            onDisconnect={() => setConnected((p) => ({ ...p, [c.id]: false }))}
            delay={i * 0.08}
          />
        ))}
      </div>

      <motion.div
        className="mt-12 flex flex-col items-center justify-between gap-4 rounded-2xl border border-border/60 bg-surface/40 p-5 sm:flex-row"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.4 }}
      >
        <div className="flex items-center gap-3">
          <div className={`grid h-10 w-10 place-items-center rounded-xl ${anyConnected ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"}`}>
            {anyConnected ? <ShieldCheck className="h-5 w-5" /> : <Lock className="h-5 w-5" />}
          </div>
          <div>
            <p className="text-sm font-medium">
              {allConnected
                ? "All three surfaces connected"
                : anyConnected
                ? `${connectedCount} of 3 connected — partial scan ready`
                : "Connect at least one surface to begin"}
            </p>
            <p className="text-xs text-muted-foreground">
              {allConnected
                ? "Sentinel will run a full surface scan."
                : anyConnected
                ? "You can scan now and add the others later."
                : "Pick whichever surfaces are live — database only is fine."}
            </p>
          </div>
        </div>

        <button
          disabled={!anyConnected}
          onClick={onContinue}
          className="group relative inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground shadow-[0_8px_32px_-12px_oklch(0.85_0.18_165/0.6)] transition-all hover:translate-y-[-1px] hover:shadow-[0_12px_36px_-10px_oklch(0.85_0.18_165/0.7)] disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground disabled:shadow-none"
        >
          <Zap className="h-4 w-4" />
          {allConnected ? "Initialize Full Scan" : anyConnected ? `Scan ${connectedCount} surface${connectedCount > 1 ? "s" : ""}` : "Initialize Security Agent"}
          <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
        </button>
      </motion.div>
    </section>
  );
}

function ConnectorCard({
  connector,
  connected,
  onConnect,
  onDisconnect,
  delay,
}: {
  connector: Connector;
  connected: boolean;
  onConnect: () => void;
  onDisconnect: () => void;
  delay: number;
}) {
  const Icon = connector.icon;
  const [busy, setBusy] = useState(false);

  const handleConnect = (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setTimeout(() => {
      setBusy(false);
      onConnect();
    }, 900);
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay, duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
      className="group relative overflow-hidden rounded-2xl border border-border/60 bg-surface/60 p-6 backdrop-blur-xl transition-all hover:border-border"
    >
      <div className={`pointer-events-none absolute inset-0 bg-gradient-to-br opacity-60 ${connector.accent}`} />
      <div className="relative">
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-3">
            <div className="grid h-11 w-11 place-items-center rounded-xl bg-background/60 ring-1 ring-border/60">
              <Icon className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-[15px] font-semibold tracking-tight">{connector.name}</h3>
              <p className="text-xs text-muted-foreground">{connector.subtitle}</p>
            </div>
          </div>
          <StatusBadge connected={connected} />
        </div>

        <AnimatePresence mode="wait">
          {!connected ? (
            <motion.form
              key="form"
              onSubmit={handleConnect}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="mt-6 space-y-3"
            >
              {connector.fields.map((f) => (
                <div key={f.label}>
                  <label className="mb-1.5 block text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                    {f.label}
                  </label>
                  <input
                    type={f.type ?? "text"}
                    placeholder={f.placeholder}
                    className="w-full rounded-lg border border-border/60 bg-background/60 px-3 py-2 font-mono text-[12.5px] placeholder:text-muted-foreground/60 focus:border-primary/60 focus:outline-none focus:ring-2 focus:ring-primary/20"
                    required
                  />
                </div>
              ))}
              <button
                type="submit"
                disabled={busy}
                className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-foreground/95 px-3 py-2.5 text-xs font-semibold text-background transition-all hover:bg-foreground disabled:opacity-60"
              >
                {busy ? (
                  <>
                    <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                    Authenticating…
                  </>
                ) : (
                  <>Authorize {connector.name.split(" ")[0]}</>
                )}
              </button>
            </motion.form>
          ) : (
            <motion.div
              key="ok"
              initial={{ opacity: 0, scale: 0.97 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0 }}
              className="mt-6 rounded-xl border border-primary/30 bg-primary/5 p-4"
            >
              <div className="flex items-center gap-2 text-xs font-medium text-primary">
                <CheckCircle2 className="h-4 w-4" />
                Authorized • token validated
              </div>
              <dl className="mt-3 grid grid-cols-2 gap-2 font-mono text-[11px]">
                <div className="rounded-md bg-background/60 p-2">
                  <dt className="text-muted-foreground">scope</dt>
                  <dd>read · write</dd>
                </div>
                <div className="rounded-md bg-background/60 p-2">
                  <dt className="text-muted-foreground">latency</dt>
                  <dd>42ms</dd>
                </div>
              </dl>
              <button
                onClick={onDisconnect}
                className="mt-3 text-[11px] text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
              >
                Disconnect
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.div>
  );
}

function StatusBadge({ connected }: { connected: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10.5px] font-semibold uppercase tracking-wider transition-all ${
        connected
          ? "bg-primary/15 text-primary ring-1 ring-primary/30"
          : "bg-muted/60 text-muted-foreground ring-1 ring-border/60"
      }`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${connected ? "bg-primary animate-pulse-dot" : "bg-muted-foreground/60"}`} />
      {connected ? "Connected" : "Disconnected"}
    </span>
  );
}

/* ---------------- 2. Scan ---------------- */
function ScanView({ sources, onComplete }: { sources: Source[]; onComplete: () => void }) {
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [done, setDone] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  const filteredLogs = useMemo(
    () => SCAN_LOGS.filter((l) => l.source === "system" || sources.includes(l.source as Source)),
    [sources],
  );

  useEffect(() => {
    let cancelled = false;
    let i = 0;
    const push = () => {
      if (cancelled) return;
      if (i >= filteredLogs.length) {
        setDone(true);
        setTimeout(() => !cancelled && onComplete(), 1800);
        return;
      }
      const now = new Date();
      const ts = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}:${String(now.getSeconds()).padStart(2, "0")}.${String(now.getMilliseconds()).padStart(3, "0").slice(0, 2)}`;
      setLogs((prev) => [...prev, { ...filteredLogs[i], ts }]);
      i++;
      const delay = 480 + Math.random() * 520;
      setTimeout(push, delay);
    };
    const t = setTimeout(push, 400);
    return () => { cancelled = true; clearTimeout(t); };
  }, [onComplete, filteredLogs]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [logs]);

  const stats = useMemo(() => {
    const alerts = logs.filter((l) => l.kind === "alert").length;
    const fixes = logs.filter((l) => l.kind === "fix").length;
    return { alerts, fixes, total: logs.length };
  }, [logs]);

  return (
    <section>
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-[11px] font-medium uppercase tracking-[0.16em] text-primary">
            <span className="h-1.5 w-1.5 animate-pulse-dot rounded-full bg-primary" />
            Step 02 · Agent Active
          </div>
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
            Live scan in progress<span className="animate-caret text-primary">_</span>
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Sentinel is enumerating your stack, identifying exposures, and patching atomically.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <StatPill icon={Activity} label="Events" value={stats.total} />
          <StatPill icon={ShieldAlert} label="Findings" value={stats.alerts} tone="danger" />
          <StatPill icon={ShieldCheck} label="Patched" value={stats.fixes} tone="success" />
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
        {/* Terminal */}
        <div className="relative overflow-hidden rounded-2xl border border-border/60 bg-[oklch(0.13_0.02_260)] shadow-2xl">
          <div className="flex items-center justify-between border-b border-border/40 bg-background/40 px-4 py-2.5">
            <div className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full bg-[oklch(0.68_0.25_18)]" />
              <span className="h-2.5 w-2.5 rounded-full bg-[oklch(0.82_0.17_75)]" />
              <span className="h-2.5 w-2.5 rounded-full bg-[oklch(0.78_0.18_155)]" />
              <span className="ml-3 flex items-center gap-1.5 font-mono text-[11px] text-muted-foreground">
                <Terminal className="h-3 w-3" />
                sentinel-agent — ssh stnl_a4f9@iad1
              </span>
            </div>
            <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
              {done ? "complete" : "streaming"}
            </span>
          </div>

          <div ref={scrollRef} className="relative max-h-[520px] min-h-[520px] overflow-y-auto p-4 font-mono text-[12.5px] leading-[1.7]">
            <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-primary/50 to-transparent" style={{ animation: "scan-line 6s linear infinite", position: "absolute" }} />
            {logs.length === 0 && (
              <div className="text-muted-foreground/60">$ initializing agent runtime…</div>
            )}
            {logs.map((l, i) => (
              <motion.div
                key={i}
                initial={{ opacity: 0, x: -6 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.25 }}
                className="flex gap-3"
              >
                <span className="shrink-0 text-muted-foreground/50">{l.ts}</span>
                <LogLine entry={l} />
              </motion.div>
            ))}
            {!done && (
              <div className="mt-1 flex items-center gap-2 text-muted-foreground/70">
                <span className="inline-block h-3 w-2 animate-caret bg-primary" />
              </div>
            )}
            {done && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="mt-4 rounded-lg border border-primary/40 bg-primary/10 p-3 text-primary"
              >
                ✓ Scan complete — generating remediation receipt…
              </motion.div>
            )}
          </div>
        </div>

        {/* Side panel */}
        <aside className="space-y-4">
          <div className="rounded-2xl border border-border/60 bg-surface/60 p-5 backdrop-blur-xl">
            <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-muted-foreground">Agent Plan</p>
            <ul className="mt-3 space-y-2.5 text-sm">
              {[
                { label: "Enumerate Supabase schema", on: stats.total > 1 },
                { label: "Audit RLS policies", on: stats.total > 4 },
                { label: "Scan repo for secrets", on: stats.total > 9 },
                { label: "Rotate exposed credentials", on: stats.total > 13 },
                { label: "Harden CORS / CSP", on: stats.total > 16 },
              ].map((s) => (
                <li key={s.label} className="flex items-center gap-2.5">
                  {s.on ? (
                    <CheckCircle2 className="h-4 w-4 text-primary" />
                  ) : (
                    <Circle className="h-4 w-4 text-muted-foreground/50" />
                  )}
                  <span className={s.on ? "text-foreground" : "text-muted-foreground"}>{s.label}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-2xl border border-border/60 bg-surface/60 p-5 backdrop-blur-xl">
            <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-muted-foreground">Live Surface</p>
            <div className="mt-3 space-y-2.5">
              {CONNECTORS.map((c) => {
                const Icon = c.icon;
                const active = sources.includes(c.id);
                return (
                  <div key={c.id} className={`flex items-center justify-between rounded-lg p-2.5 ${active ? "bg-background/40" : "bg-background/20 opacity-50"}`}>
                    <div className="flex items-center gap-2.5">
                      <Icon className="h-4 w-4 text-muted-foreground" />
                      <span className="text-xs font-medium">{c.name}</span>
                    </div>
                    <span className={`font-mono text-[10px] ${active ? "text-primary" : "text-muted-foreground"}`}>
                      {active ? (done ? "secured" : "scanning…") : "skipped"}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </aside>
      </div>
    </section>
  );
}

function LogLine({ entry }: { entry: LogEntry }) {
  if (entry.kind === "alert") {
    return (
      <span className="text-[oklch(0.78_0.22_22)]">
        🚨 <span className="font-semibold">[Alert]</span> {entry.text}
      </span>
    );
  }
  if (entry.kind === "fix") {
    return (
      <span className="text-primary">
        🛡️ <span className="font-semibold">[Fixed]</span> {entry.text}
      </span>
    );
  }
  if (entry.kind === "info") {
    return <span className="text-muted-foreground">ℹ <span className="font-semibold">[Info]</span> {entry.text}</span>;
  }
  return (
    <span className="text-foreground/85">
      ⚡ <span className="font-semibold text-accent">[Agent]</span> {entry.text}
    </span>
  );
}

function StatPill({
  icon: Icon, label, value, tone = "default",
}: {
  icon: typeof Activity; label: string; value: number; tone?: "default" | "success" | "danger";
}) {
  const colors =
    tone === "success" ? "text-primary border-primary/30 bg-primary/10"
    : tone === "danger" ? "text-[oklch(0.78_0.22_22)] border-[oklch(0.68_0.25_18/0.3)] bg-[oklch(0.68_0.25_18/0.08)]"
    : "text-foreground border-border/60 bg-surface/60";
  return (
    <div className={`flex items-center gap-2 rounded-xl border px-3 py-2 ${colors}`}>
      <Icon className="h-3.5 w-3.5" />
      <span className="text-[10px] font-medium uppercase tracking-wider opacity-80">{label}</span>
      <span className="font-mono text-sm font-semibold tabular-nums">{value}</span>
    </div>
  );
}

/* ---------------- 3. Receipt ---------------- */
function ReceiptView({ sources, onVerify }: { sources: Source[]; onVerify: () => void }) {
  const rows = RECEIPT_ROWS.filter((r) => sources.includes(r.source));
  const rlsCount = rows.filter((r) => r.source === "supabase").length;
  const keyRotated = rows.filter((r) => /key|secret|stripe/i.test(r.target)).length;
  return (
    <section>
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-border/60 bg-surface/60 px-3 py-1 text-[11px] font-medium uppercase tracking-[0.16em] text-muted-foreground">
            <ShieldCheck className="h-3 w-3 text-primary" />
            Step 03 · Receipt
          </div>
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Remediation Receipt</h1>
          <p className="mt-2 max-w-xl text-sm text-muted-foreground">
            A signed, atomic record of every change Sentinel made across the {sources.length} surface{sources.length > 1 ? "s" : ""} you connected. Reproducible, reversible, auditable.
          </p>
        </div>
        <div className="flex items-center gap-3 font-mono text-[11px] text-muted-foreground">
          <span>receipt_id: rcpt_8f2a1c4</span>
          <span className="hidden h-3 w-px bg-border sm:block" />
          <span>{new Date().toLocaleString()}</span>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <SummaryCard icon={Database} value={String(rlsCount)} label="RLS Tables Secured" tone="primary" />
        <SummaryCard icon={KeyRound} value={String(keyRotated)} label="Leaked Keys Rotated" tone="warning" />
        <SummaryCard icon={ShieldCheck} value={String(rows.length)} label="Total Patches Applied" tone="accent" />
        <SummaryCard icon={FileCode} value="0" label="Codebases Broken" tone="primary" />
      </div>

      <div className="mt-8 overflow-hidden rounded-2xl border border-border/60 bg-surface/40 backdrop-blur-xl">
        <div className="flex items-center justify-between border-b border-border/60 px-5 py-3.5">
          <h2 className="text-sm font-semibold tracking-tight">Targeted Issues · {rows.length} record{rows.length === 1 ? "" : "s"}</h2>
          <span className="font-mono text-[10px] uppercase tracking-wider text-primary">{rows.length === 0 ? "nothing to fix" : "all resolved"}</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border/60 bg-background/30 text-left text-[10.5px] font-medium uppercase tracking-wider text-muted-foreground">
                <th className="px-5 py-3">ID</th>
                <th className="px-5 py-3">Surface</th>
                <th className="px-5 py-3">Target</th>
                <th className="px-5 py-3">Before</th>
                <th className="px-5 py-3">After</th>
                <th className="px-5 py-3">Fix Applied</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <motion.tr
                  key={r.id}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: i * 0.05 }}
                  className="border-b border-border/40 last:border-0 hover:bg-background/30"
                >
                  <td className="px-5 py-4 font-mono text-[11.5px] text-muted-foreground">{r.id}</td>
                  <td className="px-5 py-4 text-[12.5px] font-medium">{r.area}</td>
                  <td className="px-5 py-4 font-mono text-[12px] text-foreground/90">{r.target}</td>
                  <td className="px-5 py-4">
                    <span className="inline-flex items-center gap-1 rounded-md bg-[oklch(0.68_0.25_18/0.12)] px-2 py-0.5 text-[10.5px] font-semibold text-[oklch(0.78_0.22_22)] ring-1 ring-[oklch(0.68_0.25_18/0.35)]">
                      <ShieldAlert className="h-3 w-3" /> {r.before}
                    </span>
                  </td>
                  <td className="px-5 py-4">
                    <span className="inline-flex items-center gap-1 rounded-md bg-primary/12 px-2 py-0.5 text-[10.5px] font-semibold text-primary ring-1 ring-primary/35">
                      <ShieldCheck className="h-3 w-3" /> {r.after}
                    </span>
                  </td>
                  <td className="px-5 py-4 text-[12.5px] text-muted-foreground">{r.fix}</td>
                </motion.tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="mt-8 flex justify-end">
        <button
          onClick={onVerify}
          className="group inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground shadow-[0_8px_32px_-12px_oklch(0.85_0.18_165/0.6)] transition-all hover:translate-y-[-1px]"
        >
          Verify your fixes
          <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
        </button>
      </div>
    </section>
  );
}

function SummaryCard({
  icon: Icon, value, label, tone,
}: { icon: typeof Database; value: string; label: string; tone: "primary" | "warning" | "accent" }) {
  const toneClass =
    tone === "primary" ? "from-primary/25 to-primary/0 text-primary"
    : tone === "warning" ? "from-[oklch(0.82_0.17_75/0.25)] to-transparent text-[oklch(0.86_0.17_82)]"
    : "from-accent/25 to-transparent text-accent";
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      className="relative overflow-hidden rounded-2xl border border-border/60 bg-surface/60 p-5 backdrop-blur-xl"
    >
      <div className={`pointer-events-none absolute -right-10 -top-10 h-36 w-36 rounded-full bg-gradient-radial bg-gradient-to-br opacity-70 blur-2xl ${toneClass}`} />
      <div className="relative">
        <div className={`mb-3 inline-grid h-9 w-9 place-items-center rounded-lg bg-background/50 ring-1 ring-border/60 ${toneClass.split(" ").pop()}`}>
          <Icon className="h-4.5 w-4.5" />
        </div>
        <p className="font-mono text-3xl font-semibold tabular-nums tracking-tight text-foreground">{value}</p>
        <p className="mt-1 text-[12.5px] text-muted-foreground">{label}</p>
      </div>
    </motion.div>
  );
}

/* ---------------- 4. Verify ---------------- */
const VERIFY_TABS: Record<Source, { label: string; icon: typeof Database; title: string; link: { label: string; href: string }; steps: { title: string; body: string }[] }> = {
  supabase: {
    label: "Supabase",
    icon: Database,
    title: "Supabase — Confirm active policies",
    link: { label: "Open Supabase Auth Settings", href: "https://app.supabase.com" },
    steps: [
      { title: "Open your project dashboard", body: "Go to app.supabase.com and select your project." },
      { title: "Navigate to Authentication → Policies", body: "Find the 'profiles' table in the policy list." },
      { title: "Confirm rls_fixer_select is active", body: "You should see a green 'Enabled' badge next to the policy. The rule reads: auth.uid() = user_id." },
      { title: "Spot check other tables", body: "Repeat for 'orders' and 'payments' — each should show admin-only or owner-only policies." },
    ],
  },
  github: {
    label: "GitHub",
    icon: Github,
    title: "GitHub — Review the remediation PR",
    link: { label: "Open Pull Request #482", href: "https://github.com" },
    steps: [
      { title: "Open the repository on github.com", body: "Navigate to the repo Sentinel scanned." },
      { title: "Go to Pull Requests", body: "Find PR #482 opened by sentinel-bot." },
      { title: "Review the diff in Checkout.tsx", body: "The inline STRIPE_SECRET_KEY is removed and replaced with process.env.STRIPE_SECRET_KEY." },
      { title: "Merge to lock it in", body: "Once you've reviewed, merge the PR — Sentinel won't merge without your approval." },
    ],
  },
  vercel: {
    label: "Vercel",
    icon: Cloud,
    title: "Vercel — Confirm secured environment",
    link: { label: "Open Vercel Project Settings", href: "https://vercel.com" },
    steps: [
      { title: "Open your project on vercel.com", body: "Select the project Sentinel connected." },
      { title: "Go to Settings → Environment Variables", body: "You should see STRIPE_SECRET_KEY listed for Production with the value masked." },
      { title: "Check the latest deployment", body: "Under Deployments, verify dpl_92ba is marked 'Ready' — this is the rebuild triggered after secret rotation." },
      { title: "Inspect vercel.json", body: "CORS allowlist is now explicit — no more wildcard origins." },
    ],
  },
};

function VerifyView({ sources, onRestart }: { sources: Source[]; onRestart: () => void }) {
  const available = sources.length > 0 ? sources : (Object.keys(VERIFY_TABS) as Source[]);
  const [tab, setTab] = useState<Source>(available[0]);

  return (
    <section>
      <div className="mb-8 max-w-2xl">
        <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-border/60 bg-surface/60 px-3 py-1 text-[11px] font-medium uppercase tracking-[0.16em] text-muted-foreground">
          <CheckCircle2 className="h-3 w-3 text-primary" />
          Step 04 · Verification
        </div>
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Verify Your Fixes</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Don't take our word for it. Spend two minutes confirming each remediation
          inside your own dashboards — peace of mind, by sight.
        </p>
      </div>

      <div className="grid gap-5 lg:grid-cols-[260px_1fr]">
        <div className="space-y-2 rounded-2xl border border-border/60 bg-surface/40 p-2 backdrop-blur-xl">
          {available.map((id) => {
            const t = VERIFY_TABS[id];
            const Icon = t.icon;
            const active = tab === id;
            return (
              <button
                key={id}
                onClick={() => setTab(id)}
                className={`flex w-full items-center justify-between rounded-xl px-3.5 py-3 text-left text-sm transition-all ${
                  active
                    ? "bg-primary/12 text-foreground ring-1 ring-primary/35"
                    : "text-muted-foreground hover:bg-background/40 hover:text-foreground"
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className={`h-4 w-4 ${active ? "text-primary" : ""}`} />
                  <span className="font-medium">{t.label}</span>
                </span>
                <ChevronRight className={`h-4 w-4 transition-transform ${active ? "translate-x-0.5 text-primary" : ""}`} />
              </button>
            );
          })}
        </div>

        <div className="rounded-2xl border border-border/60 bg-surface/40 p-6 backdrop-blur-xl">
          <AnimatePresence mode="wait">
            <motion.div
              key={tab}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
            >
              <VerifySection title={VERIFY_TABS[tab].title} link={VERIFY_TABS[tab].link} steps={VERIFY_TABS[tab].steps} />
            </motion.div>
          </AnimatePresence>
        </div>
      </div>

      <div className="mt-10 flex flex-col items-center justify-between gap-4 rounded-2xl border border-primary/30 bg-primary/5 p-6 sm:flex-row">
        <div className="flex items-center gap-3">
          <div className="grid h-10 w-10 place-items-center rounded-xl bg-primary text-primary-foreground">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <p className="text-sm font-semibold">You're secured.</p>
            <p className="text-xs text-muted-foreground">Sentinel will continue watching in the background. We'll alert you the moment anything new appears.</p>
          </div>
        </div>
        <button
          onClick={onRestart}
          className="inline-flex items-center gap-2 rounded-xl border border-border/60 bg-background/60 px-4 py-2.5 text-xs font-semibold transition-all hover:bg-background"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Run another scan
        </button>
      </div>
    </section>
  );
}

function VerifySection({
  title, steps, link,
}: { title: string; steps: { title: string; body: string }[]; link: { label: string; href: string } }) {
  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-lg font-semibold tracking-tight">{title}</h3>
        <a
          href={link.href}
          className="inline-flex items-center gap-1.5 rounded-lg border border-border/60 bg-background/60 px-3 py-1.5 text-xs font-medium transition-all hover:bg-background"
        >
          {link.label}
          <ExternalLink className="h-3 w-3" />
        </a>
      </div>
      <ol className="space-y-3">
        {steps.map((s, i) => (
          <motion.li
            key={i}
            initial={{ opacity: 0, x: -8 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: i * 0.06 }}
            className="flex gap-4 rounded-xl border border-border/40 bg-background/30 p-4"
          >
            <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-primary/15 font-mono text-xs font-semibold text-primary ring-1 ring-primary/30">
              {String(i + 1).padStart(2, "0")}
            </span>
            <div>
              <p className="text-[13.5px] font-medium">{s.title}</p>
              <p className="mt-1 text-[12.5px] leading-relaxed text-muted-foreground">{s.body}</p>
            </div>
          </motion.li>
        ))}
      </ol>
    </div>
  );
}
