import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useRef, useState, useEffect, Fragment } from "react";
import { useServerFn } from "@tanstack/react-start";
import { AnimatePresence, motion } from "motion/react";
import {
  Database,
  Github,
  Cloud,
  CheckCircle2,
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
  Loader2,
  AlertTriangle,
  XCircle,
  FileText,
  Download,
  Eye,
  EyeOff,
  Send,
} from "lucide-react";
import { redactIf } from "@/lib/redact";
import { downloadChecklist, getChecklistDownload } from "@/lib/checklist.functions";
import {
  scanSupabase,
  applySupabaseFix,
  type SupabaseFinding,
} from "@/lib/supabase-scan.functions";
import {
  scanGithub,
  applyGithubFix,
  fetchPrDiff,
  mergePr,
  type GithubFinding,
} from "@/lib/github-scan.functions";
import { scanVercel, applyVercelFix, type VercelFinding } from "@/lib/vercel-scan.functions";
import { saveScanResult } from "@/lib/save-scan-result";
import {
  manualScanTrigger,
  sendTelegramTestAlert,
  createTelegramLinkCode,
} from "@/lib/manual-scan.functions";
import { getApiKeyStatus } from "@/lib/byok.functions";
import { registerConnectedProject } from "@/lib/projects.functions";
import { getAiFixQuota } from "@/lib/ai-fix-quota.functions";
import { generateBadge } from "@/lib/badge.functions";
import {
  getProviderConnections,
  startProviderOAuth,
  disconnectProvider,
  listGithubRepos,
  listSupabaseProjects,
  listVercelProjects,
  saveConnectionProjectRef,
  loadConnectionProjectRef,
  saveScanSchedule,
  setAutoMergeLowRisk,
} from "@/lib/provider-oauth.functions";
import { Link } from "@tanstack/react-router";
import { UserMenu } from "@/components/sentinel/UserMenu";
import { AiDisclaimerBanner } from "@/components/sentinel/AiDisclaimerBanner";
import { FixConfirmDialog, type FixConfirmDetails } from "@/components/sentinel/FixConfirmDialog";
import { UpgradeModal } from "@/components/sentinel/UpgradeModal";
import { StackShieldFooter } from "@/components/sentinel/Footer";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/_authenticated/scan")({
  head: () => ({
    meta: [
      { title: "Run a Scan — StackShield" },
      {
        name: "description",
        content:
          "Connect Supabase, GitHub, or Vercel. StackShield finds security issues, asks before fixing, and shows you what changed.",
      },
    ],
  }),
  component: StackShieldApp,
});

/* ------------------------------------------------------------------ */
/*  Types                                                              */
/* ------------------------------------------------------------------ */

type Source = "supabase" | "github" | "vercel";
type Step = "connect" | "scan" | "confirm" | "apply" | "receipt" | "verify";

type SupabaseCreds = { accessToken?: string; projectRef: string };
type GithubCreds = { token?: string; repo: string };
type VercelCreds = { projectId: string };

type Creds = {
  supabase?: SupabaseCreds;
  github?: GithubCreds;
  vercel?: VercelCreds;
};

type ScanResult = {
  supabase?: { findings: SupabaseFinding[]; scannedTables: number };
  github?: { findings: GithubFinding[]; scannedFiles: number; repo: string };
  vercel?: { findings: VercelFinding[]; scannedEnvs: number; projectId: string };
  errors: Record<string, string>;
};

// Per-finding decisions
type Decision = { kind: "skip" } | { kind: "apply"; optionId: string }; // for supabase
type Decisions = Record<string, Decision>;

type LogEntry = {
  ts: string;
  kind: "agent" | "alert" | "fix" | "info" | "error";
  source: Source | "system";
  text: string;
};

type ApplyResult = {
  findingId: string;
  source: Source;
  target: string;
  before: string;
  after: string;
  status: "applied" | "skipped" | "failed";
  detail: string;
  prUrl?: string;
  prNumber?: number;
  risk?: "low-risk" | "needs-review";
  /** True when the PR was already merged automatically (low-risk + auto-merge on). */
  autoMerged?: boolean;
};

/* ------------------------------------------------------------------ */
/*  Connector metadata                                                 */
/* ------------------------------------------------------------------ */

const CONNECTORS = [
  {
    id: "supabase" as const,
    name: "Supabase Database",
    subtitle: "Real RLS audit + auto-fix via Postgres",
    icon: Database,
    accent: "from-emerald-400/30 to-teal-400/10",
  },
  {
    id: "github" as const,
    name: "GitHub Repository",
    subtitle: "Scan repo files for leaked secrets",
    icon: Github,
    accent: "from-violet-400/30 to-fuchsia-400/10",
  },
  {
    id: "vercel" as const,
    name: "Vercel Deployment",
    subtitle: "Audit environment variables",
    icon: Cloud,
    accent: "from-sky-400/30 to-indigo-400/10",
  },
];

/* ------------------------------------------------------------------ */
/*  Root                                                               */
/* ------------------------------------------------------------------ */

function StackShieldApp() {
  const [step, setStep] = useState<Step>("connect");
  const [creds, setCreds] = useState<Creds>({});
  const [scanResult, setScanResult] = useState<ScanResult | null>(null);
  const [decisions, setDecisions] = useState<Decisions>({});
  const [applyResults, setApplyResults] = useState<ApplyResult[]>([]);
  const [logs, setLogs] = useState<LogEntry[]>([]);

  // ---------- BYOK + upgrade gating ----------
  const getKeyStatus = useServerFn(getApiKeyStatus);
  const registerProject = useServerFn(registerConnectedProject);
  const [hasApiKey, setHasApiKey] = useState<boolean | null>(null);
  const getQuota = useServerFn(getAiFixQuota);
  const [quota, setQuota] = useState<{
    plan: string;
    limit: number;
    used: number;
    remaining: number;
    allowed: boolean;
  } | null>(null);
  const refreshQuota = () =>
    getQuota({})
      .then(setQuota)
      .catch(() => setQuota(null));
  const [upgradeModal, setUpgradeModal] = useState<{ open: boolean; plan: string; limit: number }>({
    open: false,
    plan: "free",
    limit: 1,
  });
  const [confirmDialog, setConfirmDialog] = useState<{
    open: boolean;
    details: FixConfirmDetails | null;
  }>({ open: false, details: null });
  const [registering, setRegistering] = useState(false);

  useEffect(() => {
    // Pass the same explicit slot used by the settings page. A malformed
    // server-function call was being caught as "not connected" here.
    getKeyStatus({ data: { slot: "fixes" } })
      .then((s) => setHasApiKey(s.connected))
      .catch(() => setHasApiKey(false));
    refreshQuota();
  }, []);

  const sources = useMemo(
    () => (Object.keys(creds) as Source[]).filter((s) => !!creds[s]),
    [creds],
  );

  const pushLog = (l: Omit<LogEntry, "ts">) => {
    const now = new Date();
    const ts =
      String(now.getHours()).padStart(2, "0") +
      ":" +
      String(now.getMinutes()).padStart(2, "0") +
      ":" +
      String(now.getSeconds()).padStart(2, "0");
    setLogs((p) => [...p, { ...l, ts }]);
  };

  async function handleConnectContinue() {
    setRegistering(true);
    try {
      // Register each connected surface against the user's project quota.
      const items: Array<{ kind: "supabase" | "github" | "vercel"; identifier: string }> = [];
      if (creds.supabase) items.push({ kind: "supabase", identifier: creds.supabase.projectRef });
      if (creds.github) items.push({ kind: "github", identifier: creds.github.repo });
      if (creds.vercel) items.push({ kind: "vercel", identifier: creds.vercel.projectId });

      for (const item of items) {
        const res = await registerProject({ data: item });
        if (!res.ok && res.error === "limit_reached") {
          setUpgradeModal({ open: true, plan: res.plan, limit: res.limit });
          return;
        }
      }

      setLogs([]);
      setScanResult(null);
      setDecisions({});
      setApplyResults([]);
      setStep("scan");
    } finally {
      setRegistering(false);
    }
  }

  function handleConfirmProceed() {
    // Build a summary diff of approved actions for the non-skippable confirmation dialog.
    const lines: string[] = [];
    let firstSource: "supabase" | "github" | "vercel" = "supabase";
    let firstTarget = "";
    let firstStrategy = "";
    let count = 0;

    for (const f of scanResult?.supabase?.findings ?? []) {
      const d = decisions[f.id];
      if (d?.kind !== "apply") continue;
      const opt = f.fixOptions.find((o) => o.id === d.optionId);
      if (!opt) continue;
      count++;
      if (count === 1) {
        firstSource = "supabase";
        firstTarget = `${f.schema}.${f.table}`;
        firstStrategy = opt.label;
      }
      lines.push(`-- Supabase · ${f.schema}.${f.table} · ${opt.label}`);
      lines.push(opt.sql);
      lines.push("");
    }
    for (const f of scanResult?.github?.findings ?? []) {
      const d = decisions[f.id];
      if (d?.kind !== "apply") continue;
      count++;
      if (count === 1) {
        firstSource = "github";
        firstTarget = `${f.path}:${f.line}`;
        firstStrategy = d.optionId;
      }
      lines.push(
        `# GitHub · ${f.path}:${f.line} · ${d.optionId === "delete_file" ? "Delete file" : "Redact line"}`,
      );
      lines.push(`Pattern: ${f.pattern} — match: ${f.match}`);
      lines.push("");
    }
    for (const f of scanResult?.vercel?.findings ?? []) {
      const d = decisions[f.id];
      if (d?.kind !== "apply") continue;
      const opt = f.fixOptions.find((o) => o.id === d.optionId);
      count++;
      const labelMap: Record<string, string> = {
        delete_env: `env ${f.envKey} · Delete env var`,
        remove_preview_target: `env ${f.envKey} · Remove preview target`,
        delete_preview_deployment: `deployment ${f.envKey} · Delete preview deployment`,
        advisory: `${f.envKey} · Manual fix (no API action)`,
      };
      if (count === 1) {
        firstSource = "vercel";
        firstTarget = f.envKey;
        firstStrategy = opt?.label ?? d.optionId;
      }
      lines.push(`# Vercel · ${labelMap[d.optionId] ?? d.optionId}`);
      if (d.optionId === "advisory") {
        lines.push("No automated fix — manual change required.");
        if (opt?.description) lines.push(opt.description);
      }
      lines.push("");
    }

    setConfirmDialog({
      open: true,
      details: {
        source: firstSource,
        target: count > 1 ? `${count} approved actions` : firstTarget,
        strategy: count > 1 ? "Batch apply" : firstStrategy,
        diff: lines.join("\n") || "(no actions)",
      },
    });
  }

  return (
    <div className="flex min-h-screen flex-col text-foreground">
      <TopBar step={step} />
      <main className="mx-auto w-full max-w-7xl flex-1 px-6 pb-16 pt-10 sm:px-8">
        {(step === "scan" || step === "confirm" || step === "apply" || step === "receipt") && (
          <AiDisclaimerBanner />
        )}
        <AnimatePresence mode="wait">
          {step === "connect" && (
            <Motion key="connect">
              <ConnectView
                creds={creds}
                setCreds={setCreds}
                sources={sources}
                onContinue={handleConnectContinue}
                continuing={registering}
              />
            </Motion>
          )}
          {step === "scan" && (
            <Motion key="scan">
              <ScanView
                creds={creds}
                sources={sources}
                logs={logs}
                pushLog={pushLog}
                onDone={(r) => {
                  setScanResult(r);
                  setStep("confirm");
                }}
              />
            </Motion>
          )}
          {step === "confirm" && scanResult && (
            <Motion key="confirm">
              <ConfirmView
                scanResult={scanResult}
                decisions={decisions}
                setDecisions={setDecisions}
                quota={quota}
                onCancel={() => setStep("connect")}
                onProceed={handleConfirmProceed}
              />
            </Motion>
          )}
          {step === "apply" && scanResult && (
            <Motion key="apply">
              <ApplyView
                creds={creds}
                scanResult={scanResult}
                decisions={decisions}
                logs={logs}
                pushLog={pushLog}
                onDone={(results) => {
                  setApplyResults(results);
                  refreshQuota();
                  setStep("receipt");
                }}
              />
            </Motion>
          )}
          {step === "receipt" && (
            <Motion key="receipt">
              <ReceiptView
                results={applyResults}
                sources={sources}
                githubRepo={creds.github?.repo}
                onVerify={() => setStep("verify")}
              />
            </Motion>
          )}
          {step === "verify" && (
            <Motion key="verify">
              <VerifyView
                sources={sources}
                results={applyResults}
                onRestart={() => {
                  setStep("connect");
                  setCreds({});
                }}
              />
            </Motion>
          )}
        </AnimatePresence>
      </main>

      <FixConfirmDialog
        open={confirmDialog.open}
        details={confirmDialog.details}
        hasApiKey={hasApiKey === true}
        onCancel={() => setConfirmDialog({ open: false, details: null })}
        onConfirm={() => {
          setConfirmDialog({ open: false, details: null });
          setStep("apply");
        }}
      />
      <UpgradeModal
        open={upgradeModal.open}
        plan={upgradeModal.plan}
        limit={upgradeModal.limit}
        onClose={() => setUpgradeModal((m) => ({ ...m, open: false }))}
      />

      <StackShieldFooter />
    </div>
  );
}

function Motion({ children, ...rest }: { children: React.ReactNode; key?: string }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -16 }}
      transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
      {...rest}
    >
      {children}
    </motion.div>
  );
}

/* ------------------------------------------------------------------ */
/*  Top bar                                                            */
/* ------------------------------------------------------------------ */

function TopBar({ step }: { step: Step }) {
  const steps: { id: Step; label: string }[] = [
    { id: "connect", label: "Connect" },
    { id: "scan", label: "Scan" },
    { id: "confirm", label: "Review" },
    { id: "apply", label: "Apply" },
    { id: "receipt", label: "Receipt" },
    { id: "verify", label: "Verify" },
  ];
  const idx = steps.findIndex((s) => s.id === step);

  return (
    <header className="sticky top-0 z-30 border-b border-border/60 bg-background/60 backdrop-blur-xl">
      <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-4 sm:px-8">
        <div className="flex items-center gap-2.5">
          <div className="relative grid h-8 w-8 place-items-center rounded-lg bg-primary text-primary-foreground">
            <ShieldCheck className="h-4.5 w-4.5" strokeWidth={2.5} />
          </div>
          <div className="leading-tight">
            <p className="text-sm font-semibold tracking-tight">StackShield</p>
            <p className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
              Autonomous Agent
            </p>
          </div>
        </div>

        <nav className="hidden items-center gap-1 rounded-full border border-border/60 bg-surface/60 p-1 md:flex">
          {steps.map((s, i) => {
            const active = s.id === step;
            const done = i < idx;
            return (
              <div
                key={s.id}
                className={`flex items-center gap-2 rounded-full px-3 py-1.5 text-[11px] font-medium transition-all ${
                  active
                    ? "bg-primary text-primary-foreground"
                    : done
                      ? "text-foreground/80"
                      : "text-muted-foreground"
                }`}
              >
                <span
                  className={`grid h-4 w-4 place-items-center rounded-full text-[10px] ${
                    active
                      ? "bg-primary-foreground/20"
                      : done
                        ? "bg-primary/20 text-primary"
                        : "bg-muted"
                  }`}
                >
                  {done ? <CheckCircle2 className="h-3 w-3" /> : i + 1}
                </span>
                {s.label}
              </div>
            );
          })}
        </nav>

        <div className="flex items-center gap-3 text-xs text-muted-foreground">
          <UserMenu />
        </div>
      </div>
    </header>
  );
}

// (legacy markers removed)
const _stnl = "agent_id: stnl_a4f9";
void _stnl;

/* ------------------------------------------------------------------ */
/*  1. Connect                                                         */
/* ------------------------------------------------------------------ */

/** Shape returned per provider by getProviderConnections (see provider-oauth.functions.ts). */
type ProviderConnection = {
  provider: string;
  label?: string;
  available: boolean;
  connected: boolean;
  projectRef: string | null;
  autoMergeLowRisk: boolean;
};
type ProviderConnectionMap = Record<string, ProviderConnection>;

function ConnectView({
  creds,
  setCreds,
  sources,
  onContinue,
  continuing = false,
}: {
  creds: Creds;
  setCreds: React.Dispatch<React.SetStateAction<Creds>>;
  sources: Source[];
  onContinue: () => void;
  continuing?: boolean;
}) {
  // Fetch every provider's connection state once, here, and hand each card its
  // row. Each card used to run its own copy of the same query on mount, so the
  // three of them revealed themselves one after another as separate round trips
  // landed. `null` means "still loading" — the same meaning the cards already
  // use for their own pending state.
  const listConnectionsFn = useServerFn(getProviderConnections);
  const [connections, setConnections] = useState<ProviderConnectionMap | null>(null);
  useEffect(() => {
    let alive = true;
    listConnectionsFn()
      .then((rows) => {
        if (alive) setConnections(Object.fromEntries(rows.map((r) => [r.provider, r])));
      })
      .catch(() => {
        // A failed lookup must not leave the cards spinning forever.
        if (alive) setConnections({});
      });
    return () => {
      alive = false;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const count = sources.length;
  void continuing;
  return (
    <section>
      <div className="mb-12 max-w-2xl">
        <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-border/60 bg-surface/60 px-3 py-1 text-[11px] font-medium uppercase tracking-[0.16em] text-muted-foreground">
          <Sparkles className="h-3 w-3 text-primary" />
          Step 01 · Connect
        </div>
        <h1 className="text-4xl font-semibold leading-[1.05] tracking-tight sm:text-5xl">
          Link your stack.
          <br />
          <span className="text-gradient">StackShield reads, you approve, we fix.</span>
        </h1>
        <p className="mt-4 max-w-xl text-[15px] leading-relaxed text-muted-foreground">
          Credentials are sent to our backend only to run the scan and are stored encrypted until
          you disconnect. Scan results are saved for 30 days to detect security drift. Delete your
          account to remove all data.
        </p>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <SupabaseCard
          value={creds.supabase}
          onSave={(v) => setCreds((c) => ({ ...c, supabase: v }))}
          onClear={() => setCreds((c) => ({ ...c, supabase: undefined }))}
          connections={connections}
        />
        <div className="space-y-5">
          <GithubCard
            value={creds.github}
            onSave={(v) => setCreds((c) => ({ ...c, github: v }))}
            onClear={() => setCreds((c) => ({ ...c, github: undefined }))}
            connections={connections}
          />
          <ScanScheduleCard />
        </div>
        <div className="space-y-5">
          <VercelCard
            value={creds.vercel}
            onSave={(v) => setCreds((c) => ({ ...c, vercel: v }))}
            onClear={() => setCreds((c) => ({ ...c, vercel: undefined }))}
            connections={connections}
          />
          <ChecklistCard />
          <TelegramCard />
        </div>
      </div>

      <motion.div
        className="mt-12 flex flex-col items-center justify-between gap-4 rounded-2xl border border-border/60 bg-surface/40 p-5 sm:flex-row"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.4 }}
      >
        <div className="flex items-center gap-3">
          <div
            className={`grid h-10 w-10 place-items-center rounded-xl ${
              count > 0 ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"
            }`}
          >
            {count > 0 ? <ShieldCheck className="h-5 w-5" /> : <Lock className="h-5 w-5" />}
          </div>
          <div>
            <p className="text-sm font-medium">
              {count === 0
                ? "Connect at least one surface to begin"
                : `${count} of 3 connected — ${count === 3 ? "full" : "partial"} scan ready`}
            </p>
            <p className="text-xs text-muted-foreground">
              StackShield only touches the surfaces you authorize.
            </p>
          </div>
        </div>

        <button
          disabled={count === 0}
          onClick={onContinue}
          className="group relative inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground shadow-[0_8px_32px_-12px_oklch(0.85_0.18_165/0.6)] transition-all hover:translate-y-[-1px] disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground disabled:shadow-none"
        >
          <Zap className="h-4 w-4" />
          {count === 0 ? "Awaiting credentials" : `Scan ${count} surface${count > 1 ? "s" : ""}`}
          <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
        </button>
      </motion.div>
    </section>
  );
}

function CardShell({
  connector,
  connected,
  onClear,
  onDisconnect,
  children,
}: {
  connector: (typeof CONNECTORS)[number];
  connected: boolean;
  onClear: () => void;
  onDisconnect?: () => void;
  children: React.ReactNode;
}) {
  const Icon = connector.icon;
  const [disconnecting, setDisconnecting] = useState(false);
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="group relative overflow-hidden rounded-2xl border border-border/60 bg-surface/60 p-6 backdrop-blur-xl"
    >
      <div
        className={`pointer-events-none absolute inset-0 bg-gradient-to-br opacity-60 ${connector.accent}`}
      />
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

        <div className="mt-6">{children}</div>

        {connected && (
          <button
            disabled={disconnecting}
            onClick={async () => {
              setDisconnecting(true);
              onDisconnect?.();
              onClear();
              setDisconnecting(false);
            }}
            className="mt-3 text-[11px] text-muted-foreground underline-offset-2 hover:text-foreground hover:underline disabled:opacity-60"
          >
            {disconnecting ? "Disconnecting…" : "Disconnect"}
          </button>
        )}
      </div>
    </motion.div>
  );
}

function StatusBadge({ connected }: { connected: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10.5px] font-semibold uppercase tracking-wider ${
        connected
          ? "bg-primary/15 text-primary ring-1 ring-primary/30"
          : "bg-muted/60 text-muted-foreground ring-1 ring-border/60"
      }`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${connected ? "bg-primary animate-pulse-dot" : "bg-muted-foreground/60"}`}
      />
      {connected ? "Connected" : "Disconnected"}
    </span>
  );
}

function FieldLabel({ children }: { children: React.ReactNode }) {
  return (
    <label className="mb-1.5 block text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
      {children}
    </label>
  );
}
function FieldHint({ children }: { children: React.ReactNode }) {
  return <p className="mt-1 text-[10.5px] text-muted-foreground/80">{children}</p>;
}
const inputClass =
  "w-full rounded-lg border border-border/60 bg-background/60 px-3 py-2 font-mono text-[12.5px] placeholder:text-muted-foreground/60 focus:border-primary/60 focus:outline-none focus:ring-2 focus:ring-primary/20";

/**
 * Scoped provider sign-in (OAuth). The grant is short-lived, auto-refreshed
 * server-side, and revocable from here.
 */
function SecureSignIn({
  provider,
  blurb,
}: {
  provider: "supabase" | "github" | "vercel";
  blurb: string;
}) {
  const list = useServerFn(getProviderConnections);
  const start = useServerFn(startProviderOAuth);
  const disconnect = useServerFn(disconnectProvider);
  const [state, setState] = useState<
    | { status: "loading" }
    | { status: "ready"; available: boolean; connected: boolean }
    | { status: "error" }
  >({ status: "loading" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [disconnected, setDisconnected] = useState(false);
  const [revokeUrl, setRevokeUrl] = useState<string | null>(null);

  const load = async () => {
    try {
      const rows = await list();
      const row = rows.find((r) => r.provider === provider);
      setError(null);
      setState({
        status: "ready",
        available: !!row?.available,
        connected: !!row?.connected,
      });
    } catch (e) {
      console.error("[SecureSignIn] load failed:", e);
      const message = e instanceof Error ? e.message : String(e ?? "");
      if (/unauthorized: invalid token/i.test(message)) {
        // A Supabase project migration invalidates sessions issued by the old project.
        // Clear the local session so the user can authenticate against the new project.
        for (const key of Object.keys(window.localStorage)) {
          if (/^sb-.+-auth-token$/.test(key)) window.localStorage.removeItem(key);
        }
        // The Auth API may return 403 for an already-invalid token. Local cleanup
        // must not depend on that network logout succeeding.
        void supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
        setError(
          "Your StackShield session is no longer valid. Sign out and sign in again from the account menu.",
        );
        setState({ status: "error" });
        return;
      }
      setError("Secure sign-in status could not be loaded. Please retry.");
      setState({ status: "error" });
    }
  };

  useEffect(() => {
    void load();
    const params = new URLSearchParams(window.location.search);
    const err = params.get("connect_error");
    if (err) setError(err);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (state.status === "error") {
    return (
      <div className="mb-4 rounded-xl border border-destructive/30 bg-destructive/[0.04] p-4">
        <div className="flex items-center gap-2 text-xs font-semibold text-destructive">
          <Lock className="h-3.5 w-3.5" /> Secure sign-in is temporarily unavailable
        </div>
        <p className="mt-1.5 text-[11px] leading-relaxed text-muted-foreground">
          {error ?? "The connection status could not be checked."}
        </p>
        <button
          type="button"
          onClick={() => {
            setState({ status: "loading" });
            void load();
          }}
          className="mt-3 rounded-lg border border-border/60 px-2.5 py-1.5 text-[11px] font-medium transition-colors hover:bg-muted/50"
        >
          Retry secure sign-in
        </button>
      </div>
    );
  }

  if (state.status === "ready" && !state.available) {
    return (
      <div className="mb-4 rounded-xl border border-amber-500/30 bg-amber-500/[0.04] p-4">
        <div className="flex items-center gap-2 text-xs font-semibold text-amber-200">
          <Lock className="h-3.5 w-3.5" /> Secure sign-in is not configured
        </div>
        <p className="mt-1.5 text-[11px] leading-relaxed text-muted-foreground">
          This provider is not ready on the server yet. Please contact the StackShield
          administrator.
        </p>
      </div>
    );
  }

  if (state.status !== "ready") return null;

  return (
    <div className="mb-4 rounded-xl border border-primary/25 bg-primary/[0.04] p-4">
      <div className="flex items-center gap-2 text-xs font-semibold text-primary">
        <Lock className="h-3.5 w-3.5" /> Recommended: connect with secure sign-in
      </div>
      <p className="mt-1.5 text-[11px] leading-relaxed text-muted-foreground">{blurb}</p>
      {error && (
        <p role="alert" className="mt-2 text-[11px] text-destructive">
          {error}
        </p>
      )}
      {disconnected && revokeUrl && (
        <div className="mt-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-[11px] text-amber-200">
          <p className="font-semibold">Wrong account?</p>
          <p className="mt-1">
            If you authorized the wrong account, go to your provider settings and revoke the app
            access, then connect again:
          </p>
          <a
            href={revokeUrl}
            target="_blank"
            rel="noreferrer"
            className="mt-1 inline-flex items-center gap-1 font-semibold underline hover:text-amber-100"
          >
            Revoke app on{" "}
            {provider === "github" ? "GitHub" : provider === "supabase" ? "Supabase" : "Vercel"}
            <ExternalLink className="h-3 w-3" />
          </a>
        </div>
      )}
      {state.connected ? (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-primary">
            <CheckCircle2 className="h-3.5 w-3.5" /> Connected — no token needed
          </span>
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setError(null);
              const r = await disconnect({ data: { provider } });
              if (r.ok) {
                setDisconnected(true);
                setRevokeUrl((r as any).revokeUrl ?? null);
              } else {
                setError(r.error);
              }
              setBusy(false);
              void load();
            }}
            className="rounded-lg border border-border/60 px-2.5 py-1.5 text-[11px] font-medium transition-colors hover:bg-muted/50 disabled:opacity-60"
          >
            {busy ? "Disconnecting…" : "Disconnect & revoke"}
          </button>
        </div>
      ) : (
        <button
          type="button"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setError(null);
            setDisconnected(false);
            setRevokeUrl(null);
            try {
              const r = await start({ data: { provider, redirectPath: "/scan" } });
              if (r.ok) {
                window.location.assign(r.url);
                return;
              }
              setError(r.error);
            } catch (e) {
              console.error("[SecureSignIn] start failed:", e);
              setError("Secure sign-in could not be started. Please retry.");
            } finally {
              setBusy(false);
            }
          }}
          className="mt-3 inline-flex items-center gap-2 rounded-lg bg-primary px-3 py-2 text-[11.5px] font-semibold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-60"
        >
          {busy ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <ShieldCheck className="h-3.5 w-3.5" />
          )}
          Connect with secure sign-in
        </button>
      )}
    </div>
  );
}

function SupabaseCard({
  value,
  onSave,
  onClear,
  connections,
}: {
  value?: SupabaseCreds;
  onSave: (v: SupabaseCreds) => void;
  onClear: () => void;
  /** Shared provider state from ConnectView; null while it loads, undefined when absent. */
  connections?: ProviderConnectionMap | null;
}) {
  const [token, setToken] = useState(value?.accessToken ?? "");
  const [ref, setRef] = useState(value?.projectRef ?? "");
  const [oauthConnected, setOauthConnected] = useState<boolean | null>(null);
  const [projects, setProjects] = useState<{ id: string; name: string }[]>([]);
  const [projectsLoading, setProjectsLoading] = useState(false);
  const [selectedProject, setSelectedProject] = useState("");
  const c = CONNECTORS[0];
  const listProjectsFn = useServerFn(listSupabaseProjects);
  const listConnectionsFn = useServerFn(getProviderConnections);
  const disconnectFn = useServerFn(disconnectProvider);
  const [dcBusy, setDcBusy] = useState(false);
  const [dcError, setDcError] = useState<string | null>(null);
  const [dcDisconnected, setDcDisconnected] = useState(false);
  const [revokeUrl, setRevokeUrl] = useState<string | null>(null);

  const saveProjectRefFn = useServerFn(saveConnectionProjectRef);
  const loadProjectRefFn = useServerFn(loadConnectionProjectRef);
  const [savedProjectRef, setSavedProjectRef] = useState<string | null>(null);

  // Check if Supabase OAuth is connected and load saved project
  useEffect(() => {
    if (connections === null) return; // shared request still in flight
    const check = async () => {
      try {
        const sb =
          connections === undefined
            ? (await listConnectionsFn()).find((r) => r.provider === "supabase")
            : connections.supabase;
        const connected = !!sb?.connected;
        setOauthConnected(connected);
        if (connected) {
          // The shared query already carries the saved ref; skip the round trip.
          const cachedRef = sb?.projectRef ?? null;
          if (cachedRef) {
            setSavedProjectRef(cachedRef);
            setSelectedProject(cachedRef);
            onSave({ projectRef: cachedRef });
            return;
          }
          // Load saved project_ref first
          const saved = await loadProjectRefFn({ data: { provider: "supabase" } });
          if (saved.ok && saved.projectRef) {
            setSavedProjectRef(saved.projectRef);
            setSelectedProject(saved.projectRef);
            // Also hydrate the parent creds state
            onSave({ projectRef: saved.projectRef });
            return; // Skip project list fetch — already have saved selection
          }
          setProjectsLoading(true);
          try {
            const { projects: fetched } = await listProjectsFn();
            setProjects(fetched);
          } catch {
            setProjects([]);
          }
          setProjectsLoading(false);
        }
      } catch {
        setOauthConnected(false);
      }
    };
    void check();
  }, [connections]); // eslint-disable-line react-hooks/exhaustive-deps

  if (value) {
    return (
      <CardShell
        connector={c}
        connected
        onClear={onClear}
        onDisconnect={async () => {
          await disconnectFn({ data: { provider: "supabase" } });
        }}
      >
        <div className="rounded-xl border border-primary/30 bg-primary/5 p-4 text-xs text-primary">
          <CheckCircle2 className="mr-1 inline h-3.5 w-3.5" />{" "}
          {value.accessToken ? "Access token saved" : "Secure sign-in connected"} for project{" "}
          <span className="font-mono">{value.projectRef}</span>.
        </div>
      </CardShell>
    );
  }

  // Still checking OAuth status — show skeleton (prevents flash of legacy form)
  if (oauthConnected === null) {
    return (
      <CardShell connector={c} connected={false} onClear={onClear}>
        <div className="flex items-center gap-2 rounded-xl border border-border/40 bg-surface/40 p-4 text-xs text-muted-foreground">
          <Loader2 className="h-3.5 w-3.5 animate-spin" /> Checking secure sign-in status…
        </div>
      </CardShell>
    );
  }

  // OAuth connected — show project picker
  if (oauthConnected) {
    return (
      <CardShell connector={c} connected={false} onClear={onClear}>
        <div className="rounded-xl border border-primary/25 bg-primary/[0.04] p-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-semibold text-primary">
              <CheckCircle2 className="h-3.5 w-3.5" /> Supabase connected — pick a project
            </div>
            <button
              type="button"
              disabled={dcBusy}
              onClick={async () => {
                setDcBusy(true);
                setDcError(null);
                const r = await disconnectFn({ data: { provider: "supabase" } });
                if (r.ok) {
                  setDcDisconnected(true);
                  setRevokeUrl((r as any).revokeUrl ?? null);
                } else {
                  setDcError(r.error);
                }
                setDcBusy(false);
                setOauthConnected(false);
                setProjects([]);
              }}
              className="rounded-lg border border-border/60 px-2.5 py-1.5 text-[11px] font-medium transition-colors hover:bg-muted/50 disabled:opacity-60"
            >
              {dcBusy ? "Disconnecting…" : "Disconnect & switch account"}
            </button>
          </div>
          {dcError && (
            <p role="alert" className="mt-2 text-[11px] text-destructive">
              {dcError}
            </p>
          )}
          {dcDisconnected && revokeUrl && (
            <div className="mt-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-[11px] text-amber-200">
              <p className="font-semibold">Wrong account?</p>
              <p className="mt-1">
                If you authorized the wrong account, go to Supabase settings and revoke the token,
                then connect again:
              </p>
              <a
                href={revokeUrl}
                target="_blank"
                rel="noreferrer"
                className="mt-1 inline-flex items-center gap-1 font-semibold underline hover:text-amber-100"
              >
                Revoke token on Supabase <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          )}
          <p className="mt-1.5 text-[11px] leading-relaxed text-muted-foreground">
            Choose which project to scan from your connected Supabase organisation.
          </p>
          {projectsLoading ? (
            <div className="mt-3 inline-flex items-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading projects…
            </div>
          ) : projects.length === 0 ? (
            <p className="mt-3 text-[11px] text-destructive">
              No projects found. Make sure your Supabase account owns at least one project.
            </p>
          ) : (
            <div className="mt-3 space-y-3">
              <FieldLabel>Select Project</FieldLabel>
              <div className="max-h-[180px] overflow-y-auto rounded-lg border border-border/60 bg-background/60">
                {projects.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setSelectedProject(p.id)}
                    className={`flex w-full items-center justify-between px-3 py-2 text-left text-[12px] transition-colors hover:bg-muted/50 ${
                      selectedProject === p.id
                        ? "bg-primary/10 text-primary ring-1 ring-primary/30"
                        : "text-foreground"
                    }`}
                  >
                    <span className="font-medium">{p.name}</span>
                    <span className="font-mono text-[10px] text-muted-foreground">{p.id}</span>
                  </button>
                ))}
              </div>
              <button
                disabled={!selectedProject}
                onClick={async () => {
                  // Persist the selection to DB so it survives page reload
                  if (selectedProject) {
                    await saveProjectRefFn({
                      data: { provider: "supabase", projectRef: selectedProject },
                    });
                  }
                  onSave({ projectRef: selectedProject });
                }}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-foreground/95 px-3 py-2.5 text-xs font-semibold text-background transition-all hover:bg-foreground disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground"
              >
                <Zap className="h-3.5 w-3.5" /> Scan this project
              </button>
            </div>
          )}
        </div>
      </CardShell>
    );
  }

  // Not connected — secure sign-in is the only supported path.
  return (
    <CardShell connector={c} connected={false} onClear={onClear}>
      <SecureSignIn
        provider="supabase"
        blurb="Sign in and approve access to your Supabase projects."
      />
    </CardShell>
  );
}

function GithubCard({
  value,
  onSave,
  onClear,
  connections,
}: {
  value?: GithubCreds;
  onSave: (v: GithubCreds) => void;
  onClear: () => void;
  /** Shared provider state from ConnectView; null while it loads, undefined when absent. */
  connections?: ProviderConnectionMap | null;
}) {
  const [repo, setRepo] = useState(value?.repo ?? "");
  const [token, setToken] = useState(value?.token ?? "");
  const [oauthConnected, setOauthConnected] = useState<boolean | null>(null);
  const [repos, setRepos] = useState<{ full_name: string; name: string; private: boolean }[]>([]);
  const [reposLoading, setReposLoading] = useState(false);
  const [selectedRepo, setSelectedRepo] = useState("");
  const c = CONNECTORS[1];
  const listReposFn = useServerFn(listGithubRepos);
  const listConnectionsFn = useServerFn(getProviderConnections);
  const disconnectFn = useServerFn(disconnectProvider);
  const setAutoMergeFn = useServerFn(setAutoMergeLowRisk);
  const [dcBusy, setDcBusy] = useState(false);
  const [dcError, setDcError] = useState<string | null>(null);
  const [dcDisconnected, setDcDisconnected] = useState(false);
  const [autoMerge, setAutoMerge] = useState(false);

  const saveProjectRefFn = useServerFn(saveConnectionProjectRef);
  const loadProjectRefFn = useServerFn(loadConnectionProjectRef);
  const [savedProjectRef, setSavedProjectRef] = useState<string | null>(null);

  // Check if GitHub OAuth is connected and load saved repo
  useEffect(() => {
    if (connections === null) return; // shared request still in flight
    const check = async () => {
      try {
        const gh =
          connections === undefined
            ? (await listConnectionsFn()).find((r) => r.provider === "github")
            : connections.github;
        const connected = !!gh?.connected;
        setOauthConnected(connected);
        setAutoMerge(!!gh?.autoMergeLowRisk);
        if (connected) {
          // The shared query already carries the saved repo; skip the round trip.
          const cachedRef = gh?.projectRef ?? null;
          if (cachedRef) {
            setSavedProjectRef(cachedRef);
            setSelectedRepo(cachedRef);
            onSave({ repo: cachedRef });
            return;
          }
          // Load saved project_ref first
          const saved = await loadProjectRefFn({ data: { provider: "github" } });
          if (saved.ok && saved.projectRef) {
            setSavedProjectRef(saved.projectRef);
            setSelectedRepo(saved.projectRef);
            onSave({ repo: saved.projectRef });
            return; // Skip repo list fetch — already have saved selection
          }
          setReposLoading(true);
          try {
            const { repos: fetched } = await listReposFn();
            setRepos(fetched);
          } catch {
            setRepos([]);
          }
          setReposLoading(false);
        }
      } catch {
        setOauthConnected(false);
      }
    };
    void check();
  }, [connections]); // eslint-disable-line react-hooks/exhaustive-deps

  if (value) {
    return (
      <CardShell
        connector={c}
        connected
        onClear={onClear}
        onDisconnect={async () => {
          await disconnectFn({ data: { provider: "github" } });
        }}
      >
        <div className="rounded-xl border border-primary/30 bg-primary/5 p-4 text-xs text-primary">
          <CheckCircle2 className="mr-1 inline h-3.5 w-3.5" /> Ready to scan{" "}
          <span className="font-mono">{value.repo}</span>
        </div>
        <button
          type="button"
          onClick={async () => {
            const next = !autoMerge;
            setAutoMerge(next);
            try {
              const res: any = await setAutoMergeFn({
                data: { provider: "github", enabled: next },
              });
              setAutoMerge(!!res?.enabled);
            } catch {
              setAutoMerge(!next);
            }
          }}
          aria-pressed={autoMerge}
          className={`mt-3 flex w-full items-center justify-between gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors ${
            autoMerge
              ? "border-emerald-500/30 bg-emerald-500/10"
              : "border-border/60 bg-surface/40 hover:bg-muted/40"
          }`}
        >
          <span className="text-[11px] leading-snug">
            <span className="block font-semibold text-foreground/90">
              Auto-merge low-risk fixes
            </span>
            <span className="mt-0.5 block text-[10px] text-muted-foreground">
              {autoMerge
                ? "On — new low-risk fix PRs merge automatically. Needs-review fixes always wait for you."
                : "Off — every fix PR waits for your review and merge click."}
            </span>
          </span>
          <span
            className={`relative h-5 w-9 flex-shrink-0 rounded-full transition-colors ${
              autoMerge ? "bg-emerald-500" : "bg-muted-foreground/30"
            }`}
          >
            <span
              className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${
                autoMerge ? "left-[18px]" : "left-0.5"
              }`}
            />
          </span>
        </button>
      </CardShell>
    );
  }

  // Still checking OAuth status — show skeleton (prevents flash of legacy form)
  if (oauthConnected === null) {
    return (
      <CardShell connector={c} connected={false} onClear={onClear}>
        <div className="flex items-center gap-2 rounded-xl border border-border/40 bg-surface/40 p-4 text-xs text-muted-foreground">
          <Loader2 className="h-3.5 w-3.5 animate-spin" /> Checking secure sign-in status…
        </div>
      </CardShell>
    );
  }

  // OAuth connected — show repo picker
  if (oauthConnected) {
    return (
      <CardShell connector={c} connected={false} onClear={onClear}>
        <div className="rounded-xl border border-primary/25 bg-primary/[0.04] p-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-semibold text-primary">
              <CheckCircle2 className="h-3.5 w-3.5" /> GitHub connected — pick a repository
            </div>
            <button
              type="button"
              disabled={dcBusy}
              onClick={async () => {
                setDcBusy(true);
                setDcError(null);
                const r = await disconnectFn({ data: { provider: "github" } });
                if (r.ok) {
                  setDcDisconnected(true);
                } else {
                  setDcError(r.error);
                }
                setDcBusy(false);
                setOauthConnected(false);
                setRepos([]);
              }}
              className="rounded-lg border border-border/60 px-2.5 py-1.5 text-[11px] font-medium transition-colors hover:bg-muted/50 disabled:opacity-60"
            >
              {dcBusy ? "Disconnecting…" : "Disconnect & switch account"}
            </button>
          </div>
          {dcError && (
            <p role="alert" className="mt-2 text-[11px] text-destructive">
              {dcError}
            </p>
          )}
          {dcDisconnected && (
            <div className="mt-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-[11px] text-amber-200">
              <p className="font-semibold">Switching accounts?</p>
              <p className="mt-1">GitHub remembers which account authorized this app. To switch:</p>
              <ol className="mt-1.5 list-decimal space-y-1.5 pl-4">
                <li>
                  Revoke the app access for <strong>StackShield</strong> in your GitHub settings:{" "}
                  <a
                    href="https://github.com/settings/connections/applications"
                    target="_blank"
                    rel="noreferrer"
                    className="font-semibold underline hover:text-amber-100"
                  >
                    GitHub → Settings → Applications
                  </a>
                </li>
                <li>
                  Find <strong>StackShield</strong> and click <strong>Disconnect</strong>
                </li>
                <li>
                  Come back here and press "Connect with secure sign-in" again — you can now choose
                  a different account
                </li>
              </ol>
            </div>
          )}
          <p className="mt-1.5 text-[11px] leading-relaxed text-muted-foreground">
            Choose which repository to scan. Only repos the GitHub App has access to are shown.
          </p>
          {reposLoading ? (
            <div className="mt-3 inline-flex items-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading repositories…
            </div>
          ) : repos.length === 0 ? (
            <p className="mt-3 text-[11px] text-destructive">
              No repositories found. Make sure the GitHub App is installed on the repo you want to
              scan.
            </p>
          ) : (
            <div className="mt-3 space-y-3">
              <FieldLabel>Select Repository</FieldLabel>
              <div className="max-h-[180px] overflow-y-auto rounded-lg border border-border/60 bg-background/60">
                {repos.map((r) => (
                  <button
                    key={r.full_name}
                    type="button"
                    onClick={() => setSelectedRepo(r.full_name)}
                    className={`flex w-full items-center justify-between px-3 py-2 text-left text-[12px] transition-colors hover:bg-muted/50 ${
                      selectedRepo === r.full_name
                        ? "bg-primary/10 text-primary ring-1 ring-primary/30"
                        : "text-foreground"
                    }`}
                  >
                    <span className="font-medium">{r.full_name}</span>
                    <span className="text-[10px] text-muted-foreground">
                      {r.private ? "🔒 private" : "public"}
                    </span>
                  </button>
                ))}
              </div>
              <button
                disabled={!selectedRepo}
                onClick={async () => {
                  // Persist the selection to DB so it survives page reload
                  if (selectedRepo) {
                    await saveProjectRefFn({
                      data: { provider: "github", projectRef: selectedRepo },
                    });
                  }
                  onSave({ repo: selectedRepo });
                }}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-foreground/95 px-3 py-2.5 text-xs font-semibold text-background transition-all hover:bg-foreground disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground"
              >
                <Zap className="h-3.5 w-3.5" /> Scan this repository
              </button>
            </div>
          )}
        </div>
      </CardShell>
    );
  }

  // Not connected — show OAuth sign-in only
  return (
    <CardShell connector={c} connected={false} onClear={onClear}>
      {dcDisconnected && (
        <div className="mb-3 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-[11px] text-amber-200">
          <p className="font-semibold">Switching accounts?</p>
          <p className="mt-1">GitHub remembers which account authorized this app. To switch:</p>
          <ol className="mt-1.5 list-decimal space-y-1.5 pl-4">
            <li>
              Revoke the app access for <strong>StackShield</strong> in your GitHub settings:{" "}
              <a
                href="https://github.com/settings/connections/applications"
                target="_blank"
                rel="noreferrer"
                className="font-semibold underline hover:text-amber-100"
              >
                GitHub → Settings → Applications
              </a>
            </li>
            <li>
              Find <strong>StackShield</strong> and click <strong>Disconnect</strong>
            </li>
            <li>Come back here and press "Connect with secure sign-in" again</li>
          </ol>
        </div>
      )}
      <SecureSignIn
        provider="github"
        blurb="Sign in and approve access to scan your repositories."
      />
    </CardShell>
  );
}

function toUtcTime(localHhmm: string): string {
  const d = new Date();
  const [h, m] = localHhmm.split(":").map(Number);
  d.setHours(h, m, 0, 0);
  return d.toISOString().slice(11, 16);
}

function fromUtcTime(utcHhmm: string | null): string {
  if (!utcHhmm) return "09:00";
  const [h, m] = utcHhmm.split(":").map(Number);
  const d = new Date();
  d.setUTCHours(h, m, 0, 0);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

/**
 * Describe when the cron will next act on this schedule. The previous copy
 * hardcoded "Tomorrow at …", which claimed a run was scheduled even when the
 * save had silently failed, and was simply wrong when today's run was ahead.
 */
function describeNextScan(schedule: string | null, utcTime: string | null): string | null {
  if (!schedule) return null;
  const now = new Date();

  if (schedule === "daily") {
    // A daily schedule with no stored time runs at the first cron tick after
    // midnight UTC, not at the picker's cosmetic default — describe it honestly.
    const [h, m] = (utcTime ?? "00:00").split(":").map(Number);
    // Next occurrence of the stored UTC time; today's slot if it hasn't passed.
    const next = new Date();
    next.setUTCHours(h, m, 0, 0);
    if (next.getTime() <= now.getTime()) next.setUTCDate(next.getUTCDate() + 1);
    const dayDiff = Math.round(
      (new Date(next.getFullYear(), next.getMonth(), next.getDate()).getTime() -
        new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) /
        86_400_000,
    );
    const local = next.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
    const when = dayDiff <= 0 ? "today" : dayDiff === 1 ? "tomorrow" : `in ${dayDiff} days`;
    return `${when} at ${local} (your time)`;
  }

  // Weekly runs fire on the UTC week boundary (Monday 00:00), per isScanDue.
  const next = new Date();
  next.setUTCHours(0, 0, 0, 0);
  next.setUTCDate(next.getUTCDate() + ((8 - next.getUTCDay()) % 7 || 7));
  return `${next.toLocaleString(undefined, { weekday: "long", hour: "2-digit", minute: "2-digit" })} (weekly)`;
}

function ScanScheduleCard() {
  const [schedule, setSchedule] = useState<string | null>(null);
  const [scanTime, setScanTime] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [connectedCount, setConnectedCount] = useState(0);
  const [connectedProviders, setConnectedProviders] = useState<string[]>([]);
  const [rows, setRows] = useState<any[]>([]);
  const [saveMsg, setSaveMsg] = useState<"saved" | "error" | null>(null);
  // Surfaced verbatim: a failed save used to be a 2-second "Failed" badge while
  // the card kept showing the optimistic schedule as if it were live.
  const [saveError, setSaveError] = useState<string | null>(null);
  const [runState, setRunState] = useState<{ busy: boolean; ok: boolean; message: string | null }>({
    busy: false,
    ok: true,
    message: null,
  });
  const listFn = useServerFn(getProviderConnections);
  const saveScheduleFn = useServerFn(saveScanSchedule);
  const runNowFn = useServerFn(manualScanTrigger);

  useEffect(() => {
    const load = async () => {
      try {
        // Read only from the database. The old localStorage cache was shared
        // across accounts in the same browser, so it could show one account's
        // schedule on another — and resurrect a schedule that never saved.
        const rows = await listFn();
        setRows(rows);
        const connected = rows.filter((r: any) => r.connected);
        setConnectedCount(connected.length);
        setConnectedProviders(connected.map((r: any) => r.label));
        // DB value takes priority over localStorage
        const scheduled = rows.find((r: any) => r.scanSchedule);
        if (scheduled) {
          setSchedule(scheduled.scanSchedule);
          if (scheduled.scanScheduleTime) setScanTime(scheduled.scanScheduleTime);
        }
      } catch {}
    };
    void load();
  }, []);

  const handleChange = async (val: string) => {
    const newSchedule = val === "off" ? null : val;
    const previous = schedule;
    // Selecting Daily before touching the picker used to persist `time: null`
    // while the picker displayed 09:00 — and a null time means "midnight UTC".
    // Store whatever the picker is showing so the two agree.
    const effectiveTime =
      newSchedule === "daily" ? (scanTime ?? toUtcTime(fromUtcTime(null))) : null;
    // Optimistic update — show the selection immediately
    setSchedule(newSchedule);
    setSaveMsg(null);
    setSaveError(null);
    setSaving(true);
    try {
      await saveScheduleFn({ data: { schedule: newSchedule, time: effectiveTime } });
      if (newSchedule === "daily" && effectiveTime) setScanTime(effectiveTime);
      setSaveMsg("saved");
      setTimeout(() => setSaveMsg(null), 2000);
    } catch (e) {
      setSchedule(previous);
      setSaveMsg("error");
      setSaveError((e as Error)?.message ?? "Could not save the schedule.");
    }
    setSaving(false);
  };

  const handleTimeChange = async (localTime: string) => {
    const utc = toUtcTime(localTime);
    const previous = scanTime;
    setScanTime(utc);
    setSaveMsg(null);
    setSaveError(null);
    setSaving(true);
    try {
      await saveScheduleFn({ data: { schedule: "daily", time: utc } });
      setSaveMsg("saved");
      setTimeout(() => setSaveMsg(null), 2000);
    } catch (e) {
      setScanTime(previous);
      setSaveMsg("error");
      setSaveError((e as Error)?.message ?? "Could not save the scan time.");
    }
    setSaving(false);
  };

  const nextScanText = describeNextScan(schedule, scanTime);

  return (
    <div className="rounded-2xl border border-border/60 bg-surface/40 p-4">
      <div className="flex items-start gap-3">
        <div className="grid h-9 w-9 flex-shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
          <RefreshCw className={`h-4 w-4 ${saving ? "animate-spin" : ""}`} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between">
            <p className="text-sm font-medium">Scheduled Scans</p>
            {saveMsg === "saved" && (
              <span className="inline-flex items-center gap-1 text-[10px] font-medium text-emerald-400">
                <CheckCircle2 className="h-3 w-3" /> Saved
              </span>
            )}
            {saveMsg === "error" && (
              <span className="inline-flex items-center gap-1 text-[10px] font-medium text-red-400">
                <XCircle className="h-3 w-3" /> Failed
              </span>
            )}
          </div>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            Automatically re-scan connected projects and get Telegram alerts when new issues appear.
          </p>
        </div>
      </div>

      {/* Connected providers indicator */}
      <div className="mt-3 flex items-center gap-2">
        <div className="flex items-center gap-1.5">
          {["supabase", "github", "vercel"].map((p) => {
            const isConnected = connectedProviders.some((cp) => cp.toLowerCase().includes(p));
            return (
              <span
                key={p}
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[9px] font-medium ${
                  isConnected
                    ? "bg-primary/15 text-primary ring-1 ring-primary/30"
                    : "bg-muted/40 text-muted-foreground/50 ring-1 ring-border/40"
                }`}
              >
                <span
                  className={`h-1 w-1 rounded-full ${isConnected ? "bg-primary" : "bg-muted-foreground/40"}`}
                />
                {p === "supabase" ? "Supa" : p === "github" ? "GH" : "Vercel"}
              </span>
            );
          })}
        </div>
        <span className="text-[10px] text-muted-foreground/60">
          {connectedCount === 0 ? "None connected" : `${connectedCount} connected`}
        </span>
      </div>

      {/* Schedule selector */}
      <div className="mt-3 grid grid-cols-3 gap-1.5">
        {["off", "daily", "weekly"].map((opt) => (
          <button
            key={opt}
            disabled={saving}
            onClick={() => handleChange(opt)}
            className={`relative rounded-lg px-3 py-2.5 text-[11px] font-medium transition-all ${
              (schedule ?? "off") === opt
                ? "bg-primary text-primary-foreground shadow-lg shadow-primary/20"
                : "border border-border/60 bg-background/60 text-muted-foreground hover:bg-muted/50 hover:text-foreground"
            }`}
          >
            <span className="flex flex-col items-center gap-0.5">
              <span>{opt === "off" ? "Off" : opt === "daily" ? "Daily" : "Weekly"}</span>
              {opt === "daily" && <span className="text-[8px] opacity-60">every 24h</span>}
              {opt === "weekly" && <span className="text-[8px] opacity-60">every 7d</span>}
            </span>
          </button>
        ))}
      </div>

      {/* Daily scan-time picker (stored as UTC) */}
      {schedule === "daily" && (
        <div className="mt-3 flex items-center gap-2 rounded-lg border border-border/40 bg-background/40 px-3 py-2">
          <Activity className="h-3.5 w-3.5 flex-shrink-0 text-primary" />
          <span className="text-[10px] font-medium text-muted-foreground">Scan time</span>
          <input
            type="time"
            value={fromUtcTime(scanTime)}
            onChange={(e) => handleTimeChange(e.target.value)}
            className="rounded-md border border-border/60 bg-background/60 px-2 py-1 text-[11px] text-foreground"
          />
          <span className="text-[10px] text-muted-foreground/50">
            your local time, stored in UTC
          </span>
        </div>
      )}

      {saveError && (
        <p className="mt-2 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-[10px] leading-relaxed text-red-300">
          {saveError}
        </p>
      )}

      {/* Status info */}
      {schedule && nextScanText && (
        <div className="mt-3 flex items-center gap-2 rounded-lg border border-primary/20 bg-primary/[0.04] px-3 py-2">
          <Activity className="h-3 w-3 flex-shrink-0 text-primary" />
          <p className="text-[10px] text-primary/80">
            Next scan: {nextScanText}
            {connectedCount === 0 && (
              <span className="ml-1 text-muted-foreground/60">
                · connect a provider to activate
              </span>
            )}
          </p>
        </div>
      )}
      {!schedule && (
        <p className="mt-2.5 text-[10px] text-muted-foreground/50">
          Scans are off. Select a frequency to enable automatic scanning.
        </p>
      )}

      {/* Run now — manual trigger, same path as the cron worker */}
      <div className="mt-4 border-t border-border/40 pt-3">
        <button
          onClick={async () => {
            // Re-read connections first: a repo or project chosen in another card
            // after this one mounted was invisible here, so the scan silently
            // skipped a provider the user had just configured.
            let current = rows;
            try {
              current = await listFn();
              setRows(current);
              const connectedNow = current.filter((r) => r.connected);
              setConnectedCount(connectedNow.length);
              setConnectedProviders(connectedNow.map((r) => r.label ?? r.provider));
            } catch {
              // Fall back to the last known rows.
            }
            const targets = current.filter((r) => r.connected && r.projectRef);
            // Connected but with no project/repo chosen: nothing to scan. Say so —
            // silently scanning fewer projects than are connected looked like the
            // scan had failed for the rest.
            const unscanned = current
              .filter((r) => r.connected && !r.projectRef)
              .map((r) => String(r.label ?? r.provider));
            if (targets.length === 0) return;
            setRunState({
              busy: true,
              ok: true,
              message: `Scanning ${targets.length} project(s)…`,
            });
            let scanned = 0;
            let newTotal = 0;
            let telegram = false;
            let telegramError: string | null = null;
            const errors: string[] = [];
            for (const t of targets) {
              try {
                const res: any = await runNowFn({
                  data: { provider: t.provider, projectRef: t.projectRef },
                });
                scanned++;
                if ((res?.newFindings?.length ?? 0) > 0) newTotal += res.newFindings.length;
                if (res?.telegramSent) telegram = true;
                if (!telegramError && res?.telegramError) telegramError = res.telegramError;
              } catch (e: any) {
                errors.push(`${t.provider}: ${e?.message ?? "scan failed"}`);
              }
            }
            setRunState({
              busy: false,
              ok: errors.length === 0,
              message:
                errors.length > 0
                  ? `${scanned}/${targets.length} scanned · ${errors.join("; ")}`
                  : `${scanned} project(s) scanned · ${newTotal} new finding(s) · Telegram: ${
                      telegram ? "sent" : (telegramError ?? "not sent")
                    }${unscanned.length > 0 ? ` · not scanned (no project selected): ${unscanned.join(", ")}` : ""}`,
            });
          }}
          disabled={
            runState.busy ||
            connectedCount === 0 ||
            !rows.some((r: any) => r.connected && r.projectRef)
          }
          className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-primary/30 bg-primary/10 px-3 py-2 text-xs font-semibold text-primary transition-colors hover:bg-primary/20 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {runState.busy ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <RefreshCw className="h-3.5 w-3.5" />
          )}
          {runState.busy ? "Scanning…" : "Run scan now"}
        </button>
        {runState.message && (
          <p
            className={`mt-2 flex items-start gap-1.5 text-[10px] leading-relaxed ${
              runState.ok ? "text-emerald-400" : "text-red-400"
            }`}
          >
            {runState.ok ? (
              <CheckCircle2 className="mt-0.5 h-3 w-3 flex-shrink-0" />
            ) : (
              <XCircle className="mt-0.5 h-3 w-3 flex-shrink-0" />
            )}
            {runState.message}
          </p>
        )}
        <p className="mt-1.5 text-[9px] text-muted-foreground/50">
          Runs the same scan as the daily/weekly worker — handy for testing drift alerts without
          waiting for the cron.
        </p>
      </div>
    </div>
  );
}

function ChecklistCard() {
  const fetchChecklist = useServerFn(getChecklistDownload);
  const fetchChecklistPdf = useServerFn(downloadChecklist);
  const [state, setState] = useState<{ loading: boolean; allowed: boolean }>({
    loading: true,
    allowed: false,
  });
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  useEffect(() => {
    fetchChecklist({})
      .then((r) => setState({ loading: false, allowed: !!r.allowed }))
      .catch(() => setState({ loading: false, allowed: false }));
  }, []);

  // The PDF has no public URL — fetch its bytes through the gated server
  // function and hand the browser a local blob.
  async function handleDownload() {
    setDownloading(true);
    setDownloadError(null);
    try {
      const r = await fetchChecklistPdf({});
      if (!r?.ok || typeof r?.base64 !== "string") {
        setState({ loading: false, allowed: false });
        return;
      }
      const binary = atob(r.base64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = r.filename ?? "stackshield-production-readiness-checklist.pdf";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch {
      setDownloadError("Couldn't prepare the download. Please try again.");
    } finally {
      setDownloading(false);
    }
  }

  return (
    <div className="rounded-2xl border border-border/60 bg-surface/40 p-4">
      <div className="flex items-start gap-3">
        <div className="grid h-9 w-9 flex-shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
          <FileText className="h-4 w-4" />
        </div>
        <div className="min-w-0">
          <p className="text-sm font-medium">Production Readiness Checklist</p>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            A step-by-step checklist you can work through to harden your app beyond what an
            automated scan can reach — auth, secrets, database rules, deployment and monitoring.
          </p>
        </div>
      </div>

      {state.loading ? (
        <div className="mt-3 inline-flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="h-3.5 w-3.5 animate-spin" /> Checking access…
        </div>
      ) : state.allowed ? (
        <div className="mt-3">
          <button
            type="button"
            onClick={handleDownload}
            disabled={downloading}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-foreground/95 px-3 py-2 text-xs font-semibold text-background hover:bg-foreground disabled:opacity-60"
          >
            {downloading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Download className="h-3.5 w-3.5" />
            )}
            {downloading ? "Preparing PDF…" : "Download PDF"}
          </button>
          {downloadError && (
            <p role="alert" className="mt-2 text-[11px] text-destructive">
              {downloadError}
            </p>
          )}
        </div>
      ) : (
        <div className="mt-3 flex items-center justify-between gap-3 rounded-lg border border-border/60 bg-background/40 px-3 py-2">
          <span className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground">
            <Lock className="h-3.5 w-3.5" /> Starter &amp; Pro only
          </span>
          <a href="/pricing" className="text-[11px] font-semibold text-primary hover:underline">
            View plans
          </a>
        </div>
      )}
    </div>
  );
}

// Public bot handle users message to link their chat. Override with
// VITE_TELEGRAM_BOT_USERNAME (no @ prefix) if the bot is ever renamed.
const TELEGRAM_BOT_USERNAME =
  (import.meta.env.VITE_TELEGRAM_BOT_USERNAME as string | undefined) ?? "stackshield_update_bot";

function TelegramCard() {
  const [chatLinked, setChatLinked] = useState<boolean | null>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [flowOpen, setFlowOpen] = useState(false);
  const [flowDone, setFlowDone] = useState(false);
  const [testState, setTestState] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [testError, setTestError] = useState<string | null>(null);
  const sendTestFn = useServerFn(sendTelegramTestAlert);
  // SECURITY: one-time link code (finding C1). The webhook no longer trusts
  // raw user IDs — linking requires a single-use code minted here.
  const [linkCode, setLinkCode] = useState<string | null>(null);
  const [codeState, setCodeState] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const createCodeFn = useServerFn(createTelegramLinkCode);

  const ensureLinkCode = async (): Promise<string | null> => {
    if (linkCode) return linkCode;
    setCodeState("loading");
    try {
      const r: any = await createCodeFn();
      if (r?.ok && r?.code) {
        setLinkCode(r.code as string);
        setCodeState("ready");
        return r.code as string;
      }
      setCodeState("error");
      return null;
    } catch {
      setCodeState("error");
      return null;
    }
  };

  const hasLinkedChat = async (uid: string): Promise<boolean> => {
    try {
      const { supabase } = await import("@/integrations/supabase/client");
      const { data } = await (supabase as any)
        .from("profiles")
        .select("telegram_chat_id")
        .eq("id", uid)
        .maybeSingle();
      return !!(data as any)?.telegram_chat_id;
    } catch {
      return false;
    }
  };

  // Initial status
  useEffect(() => {
    const check = async () => {
      try {
        const { supabase } = await import("@/integrations/supabase/client");
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (user) {
          setUserId(user.id);
          setChatLinked(await hasLinkedChat(user.id));
        }
      } catch {
        setChatLinked(false);
      }
    };
    void check();
  }, []);

  // While the connect flow is open, poll until the user taps Start in Telegram.
  useEffect(() => {
    if (!flowOpen || !userId) return;
    let tries = 0;
    const id = window.setInterval(async () => {
      tries++;
      if (await hasLinkedChat(userId)) {
        window.clearInterval(id);
        setChatLinked(true);
        setFlowOpen(false);
        setFlowDone(true);
        setTimeout(() => setFlowDone(false), 5000);
      } else if (tries > 48) {
        window.clearInterval(id); // give up quietly after ~2 min; Cancel is always available
      }
    }, 2500);
    return () => window.clearInterval(id);
  }, [flowOpen, userId]);

  return (
    <div className="rounded-2xl border border-border/60 bg-surface/40 p-4">
      <div className="flex items-start gap-3">
        <div className="grid h-9 w-9 flex-shrink-0 place-items-center rounded-xl bg-sky-500/10 text-sky-400">
          <svg viewBox="0 0 24 24" fill="currentColor" className="h-4 w-4">
            <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm4.64 6.8c-.15 1.58-.8 5.42-1.13 7.19-.14.75-.42 1-.68 1.03-.58.05-1.02-.38-1.58-.75-.88-.58-1.38-.94-2.23-1.5-.99-.65-.35-1.01.22-1.59.15-.15 2.71-2.48 2.76-2.69.01-.03.01-.14-.07-.2-.08-.06-.19-.04-.28-.02-.12.02-2.02 1.28-5.7 3.76-.54.37-1.03.55-1.47.54-.48-.01-1.41-.27-2.1-.5-.85-.29-1.52-.44-1.46-.93.03-.25.38-.51 1.04-.78 4.1-1.78 6.83-2.96 8.13-3.53 3.71-1.62 4.49-1.9 5-1.91.11 0 .36.03.53.16.14.11.18.26.2.45-.01.06.01.24 0 .37z" />
          </svg>
        </div>
        <div className="min-w-0">
          <p className="text-sm font-medium">Drift Alerts via Telegram</p>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            Get notified on Telegram when new security issues are detected in your projects.
          </p>
        </div>
      </div>

      {chatLinked === null ? (
        <div className="mt-3 inline-flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="h-3.5 w-3.5 animate-spin" /> Checking status…
        </div>
      ) : chatLinked ? (
        <div className="mt-3 space-y-2">
          <div className="flex items-center gap-2 text-xs text-sky-400">
            <CheckCircle2 className="h-3.5 w-3.5" /> Connected — alerts are active
          </div>
          {flowDone && (
            <p className="text-[10px] font-medium text-emerald-400">
              ✓ Linked! Drift alerts will now arrive in this chat.
            </p>
          )}
          <button
            type="button"
            disabled={testState === "sending"}
            onClick={async () => {
              setTestState("sending");
              setTestError(null);
              try {
                const r: any = await sendTestFn();
                setTestState(r?.ok && r?.sent ? "sent" : "error");
                if (!r?.sent) setTestError(r?.reason ?? "Send failed");
              } catch {
                setTestState("error");
                setTestError("Request failed");
              }
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/30 bg-sky-500/10 px-2.5 py-1.5 text-[10.5px] font-semibold text-sky-400 transition-colors hover:bg-sky-500/20 disabled:opacity-50"
          >
            {testState === "sending" ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : (
              <Send className="h-3 w-3" />
            )}
            {testState === "sending" ? "Sending…" : "Send test alert"}
          </button>
          {testState === "sent" && (
            <p className="text-[10px] text-emerald-400">Test alert sent — check your Telegram.</p>
          )}
          {testState === "error" && (
            <p className="text-[10px] text-red-400">Couldn't send: {testError ?? "unknown"}</p>
          )}
        </div>
      ) : userId ? (
        !flowOpen ? (
          <div className="mt-3 space-y-2">
            <button
              type="button"
              onClick={() => {
                setFlowOpen(true);
                void ensureLinkCode();
              }}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-sky-500 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-sky-600"
            >
              <Send className="h-3.5 w-3.5" /> Connect Telegram
            </button>
            <p className="text-[10px] leading-relaxed text-muted-foreground">
              Get a Telegram alert the moment a new security issue appears in your projects.
            </p>
          </div>
        ) : (
          <div className="mt-3 space-y-2.5 rounded-xl border border-sky-500/25 bg-sky-500/[0.06] p-3">
            <p className="text-[11px] font-semibold text-sky-300">Connect your Telegram</p>
            <div className="flex gap-2">
              <span className="grid h-4 w-4 flex-shrink-0 place-items-center rounded-full bg-sky-500 text-[9px] font-bold text-white">
                1
              </span>
              <p className="text-[10.5px] leading-relaxed text-muted-foreground">
                Open the StackShield bot — your private code is already attached:
              </p>
            </div>
            {linkCode ? (
              <a
                href={`https://t.me/${TELEGRAM_BOT_USERNAME}?start=${encodeURIComponent(linkCode)}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-sky-500 px-3 py-2 text-[11px] font-semibold text-white transition-colors hover:bg-sky-600"
              >
                <Send className="h-3.5 w-3.5" /> Open Telegram
              </a>
            ) : codeState === "error" ? (
              <button
                type="button"
                onClick={() => void ensureLinkCode()}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-[11px] font-semibold text-sky-300 transition-colors hover:bg-sky-500/20"
              >
                Couldn't create a secure code — tap to retry
              </button>
            ) : (
              <div className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-sky-500/10 px-3 py-2 text-[11px] font-medium text-sky-300">
                <Loader2 className="h-3.5 w-3.5 animate-spin" /> Generating your secure code…
              </div>
            )}
            <div className="rounded-lg border border-sky-500/20 bg-background/50 p-2.5">
              <p className="text-[10px] leading-relaxed text-muted-foreground">
                If Telegram sends only <span className="font-semibold text-foreground">/start</span>
                , paste this complete command into the bot chat:
              </p>
              <div className="mt-2 flex items-center gap-2">
                <code className="min-w-0 flex-1 truncate rounded-md border border-border/60 bg-background/70 px-2 py-1.5 text-[10px] font-mono text-sky-200">
                  /start {linkCode ?? "···"}
                </code>
                <button
                  type="button"
                  onClick={() => {
                    if (linkCode) {
                      navigator.clipboard.writeText(`/start ${linkCode}`);
                      setCopied(true);
                      setTimeout(() => setCopied(false), 2000);
                    }
                  }}
                  className="rounded-md border border-border/60 px-2 py-1.5 text-[10px] font-medium transition-colors hover:bg-muted/50"
                >
                  {copied ? "Copied" : "Copy"}
                </button>
              </div>
            </div>
            <div className="flex gap-2">
              <span className="grid h-4 w-4 flex-shrink-0 place-items-center rounded-full bg-sky-500 text-[9px] font-bold text-white">
                2
              </span>
              <p className="text-[10.5px] leading-relaxed text-muted-foreground">
                In the chat, tap <span className="font-semibold text-foreground">Start</span> —
                that's it. This card updates itself once you do.
              </p>
            </div>
            <div className="flex items-center gap-1.5 text-[10px] text-sky-300/90">
              <Loader2 className="h-3 w-3 animate-spin" /> Waiting for you to tap Start…
            </div>
            <details className="group">
              <summary className="cursor-pointer text-[10px] font-medium text-muted-foreground/70 transition-colors hover:text-foreground">
                No Telegram app? Use your code manually
              </summary>
              <div className="mt-2 flex items-center gap-2">
                <code className="flex-1 truncate rounded-lg border border-border/60 bg-background/60 px-2 py-1.5 text-[10.5px] font-mono">
                  /start {linkCode ?? "···"}
                </code>
                <button
                  onClick={() => {
                    if (linkCode) {
                      navigator.clipboard.writeText(`/start ${linkCode}`);
                      setCopied(true);
                      setTimeout(() => setCopied(false), 2000);
                    }
                  }}
                  className="rounded-lg border border-border/60 px-2.5 py-1.5 text-[10px] font-medium transition-colors hover:bg-muted/50"
                >
                  {copied ? "Copied!" : "Copy"}
                </button>
              </div>
              <p className="mt-1.5 text-[9px] text-muted-foreground/60">
                Paste it into the chat with @{TELEGRAM_BOT_USERNAME}.
              </p>
            </details>
            <button
              type="button"
              onClick={() => setFlowOpen(false)}
              className="text-[10px] font-medium text-muted-foreground/60 transition-colors hover:text-foreground"
            >
              Cancel
            </button>
          </div>
        )
      ) : null}
    </div>
  );
}

function VercelCard({
  value,
  onSave,
  onClear,
  connections,
}: {
  value?: VercelCreds;
  onSave: (v: VercelCreds) => void;
  onClear: () => void;
  /** Shared provider state from ConnectView; null while it loads, undefined when absent. */
  connections?: ProviderConnectionMap | null;
}) {
  const [oauthConnected, setOauthConnected] = useState<boolean | null>(null);
  const [projects, setProjects] = useState<{ id: string; name: string }[]>([]);
  const [projectsLoading, setProjectsLoading] = useState(false);
  const [selectedProject, setSelectedProject] = useState("");
  const c = CONNECTORS[2];
  const listConnectionsFn = useServerFn(getProviderConnections);
  const listProjectsFn = useServerFn(listVercelProjects);
  const loadProjectRefFn = useServerFn(loadConnectionProjectRef);
  const saveProjectRefFn = useServerFn(saveConnectionProjectRef);
  const disconnectFn = useServerFn(disconnectProvider);
  const [dcBusy, setDcBusy] = useState(false);
  const [dcError, setDcError] = useState<string | null>(null);
  const [dcDisconnected, setDcDisconnected] = useState(false);

  useEffect(() => {
    if (connections === null) return; // shared request still in flight
    const check = async () => {
      try {
        const v =
          connections === undefined
            ? (await listConnectionsFn()).find((r) => r.provider === "vercel")
            : connections.vercel;
        const connected = !!v?.connected;
        setOauthConnected(connected);
        if (connected) {
          // The shared query already carries the saved project; skip the round trip.
          const cachedRef = v?.projectRef ?? null;
          if (cachedRef) {
            setSelectedProject(cachedRef);
            onSave({ projectId: cachedRef });
            return;
          }
          const saved = await loadProjectRefFn({ data: { provider: "vercel" } });
          if (saved.ok && saved.projectRef) {
            setSelectedProject(saved.projectRef);
            onSave({ projectId: saved.projectRef });
            return;
          }
          setProjectsLoading(true);
          try {
            const { projects: fetched } = await listProjectsFn();
            setProjects(fetched);
          } catch {
            setProjects([]);
          }
          setProjectsLoading(false);
        }
      } catch {
        setOauthConnected(false);
      }
    };
    void check();
  }, [connections]); // eslint-disable-line react-hooks/exhaustive-deps

  if (value) {
    return (
      <CardShell
        connector={c}
        connected
        onClear={onClear}
        onDisconnect={async () => {
          await disconnectFn({ data: { provider: "vercel" } });
        }}
      >
        <div className="rounded-xl border border-primary/30 bg-primary/5 p-4 text-xs text-primary">
          <CheckCircle2 className="mr-1 inline h-3.5 w-3.5" /> Project{" "}
          <span className="font-mono">{value.projectId}</span> queued
        </div>
      </CardShell>
    );
  }

  if (oauthConnected === null) {
    return (
      <CardShell connector={c} connected={false} onClear={onClear}>
        <div className="flex items-center gap-2 rounded-xl border border-border/40 bg-surface/40 p-4 text-xs text-muted-foreground">
          <Loader2 className="h-3.5 w-3.5 animate-spin" /> Checking secure sign-in status…
        </div>
      </CardShell>
    );
  }

  if (oauthConnected) {
    return (
      <CardShell connector={c} connected={false} onClear={onClear}>
        <div className="rounded-xl border border-primary/25 bg-primary/[0.04] p-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-semibold text-primary">
              <CheckCircle2 className="h-3.5 w-3.5" /> Vercel connected — pick a project
            </div>
            <button
              type="button"
              disabled={dcBusy}
              onClick={async () => {
                setDcBusy(true);
                setDcError(null);
                const r = await disconnectFn({ data: { provider: "vercel" } });
                if (r.ok) {
                  setDcDisconnected(true);
                } else {
                  setDcError(r.error);
                }
                setDcBusy(false);
                setOauthConnected(false);
                setProjects([]);
              }}
              className="rounded-lg border border-border/60 px-2.5 py-1.5 text-[11px] font-medium transition-colors hover:bg-muted/50 disabled:opacity-60"
            >
              {dcBusy ? "Disconnecting…" : "Disconnect & switch account"}
            </button>
          </div>
          {dcError && (
            <p role="alert" className="mt-2 text-[11px] text-destructive">
              {dcError}
            </p>
          )}
          <p className="mt-1.5 text-[11px] leading-relaxed text-muted-foreground">
            Choose which project to scan. Only projects you have access to are shown.
          </p>
          {projectsLoading ? (
            <div className="mt-3 inline-flex items-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading projects…
            </div>
          ) : projects.length === 0 ? (
            <p className="mt-3 text-[11px] text-destructive">
              No projects found. Make sure you have access to a Vercel project.
            </p>
          ) : (
            <div className="mt-3 space-y-3">
              <FieldLabel>Select Project</FieldLabel>
              <div className="max-h-[180px] overflow-y-auto rounded-lg border border-border/60 bg-background/60">
                {projects.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setSelectedProject(p.id)}
                    className={`flex w-full items-center justify-between px-3 py-2 text-left text-[12px] transition-colors hover:bg-muted/50 ${
                      selectedProject === p.id
                        ? "bg-primary/10 text-primary ring-1 ring-primary/30"
                        : "text-foreground"
                    }`}
                  >
                    <span className="font-medium">{p.name}</span>
                    <span className="text-[10px] text-muted-foreground font-mono">{p.id}</span>
                  </button>
                ))}
              </div>
              <button
                disabled={!selectedProject}
                onClick={async () => {
                  if (selectedProject) {
                    await saveProjectRefFn({
                      data: { provider: "vercel", projectRef: selectedProject },
                    });
                  }
                  onSave({ projectId: selectedProject });
                }}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-foreground/95 px-3 py-2.5 text-xs font-semibold text-background transition-all hover:bg-foreground disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground"
              >
                <Zap className="h-3.5 w-3.5" /> Scan this project
              </button>
            </div>
          )}
        </div>
      </CardShell>
    );
  }

  return (
    <CardShell connector={c} connected={false} onClear={onClear}>
      <SecureSignIn
        provider="vercel"
        blurb="Sign in and approve access to scan your Vercel projects."
      />
    </CardShell>
  );
}

/* ------------------------------------------------------------------ */
/*  2. Scan                                                            */
/* ------------------------------------------------------------------ */

function ScanView({
  creds,
  sources,
  logs,
  pushLog,
  onDone,
}: {
  creds: Creds;
  sources: Source[];
  logs: LogEntry[];
  pushLog: (l: Omit<LogEntry, "ts">) => void;
  onDone: (r: ScanResult) => void;
}) {
  const scanSupabaseFn = useServerFn(scanSupabase);
  const scanGithubFn = useServerFn(scanGithub);
  const scanVercelFn = useServerFn(scanVercel);
  const saveScanResultFn = useServerFn(saveScanResult);
  const scrollRef = useRef<HTMLDivElement>(null);
  const startedRef = useRef(false);

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;

    const result: ScanResult = { errors: {} };
    pushLog({
      kind: "info",
      source: "system",
      text: `Agent online · scanning ${sources.length} surface(s)…`,
    });

    Promise.allSettled([
      creds.supabase
        ? (async () => {
            pushLog({
              kind: "agent",
              source: "supabase",
              text: "Connecting to Postgres over TLS…",
            });
            const r = await scanSupabaseFn({ data: creds.supabase! });
            pushLog({
              kind: "agent",
              source: "supabase",
              text: `Inspected ${r.scannedTables} table(s) in public schema.`,
            });
            if (r.findings.length === 0) {
              pushLog({ kind: "fix", source: "supabase", text: "No RLS issues found. Nice." });
            } else {
              for (const f of r.findings) {
                pushLog({ kind: "alert", source: "supabase", text: `${f.id} ${f.message}` });
              }
            }
            result.supabase = r;
            // Persist scan results + detect drift (new findings vs last scan)
            saveScanResultFn({
              data: {
                provider: "supabase",
                projectRef: creds.supabase!.projectRef,
                findings: r.findings,
              },
            })
              .then((res: any) => {
                if (res?.newFindingsCount > 0) {
                  pushLog({
                    kind: "alert",
                    source: "supabase",
                    text: `${res.newFindingsCount} new finding(s) since last scan — flagged as drift.`,
                  });
                }
              })
              .catch((e: any) => console.error("[scan] save failed supabase:", e));
          })()
        : Promise.resolve(),
      creds.github
        ? (async () => {
            pushLog({
              kind: "agent",
              source: "github",
              text: `Cloning tree of ${creds.github!.repo}…`,
            });
            const r = await scanGithubFn({ data: creds.github! });
            pushLog({
              kind: "agent",
              source: "github",
              text: `Scanned ${r.scannedFiles} text file(s) on ${r.defaultBranch}.`,
            });
            if (r.findings.length === 0) {
              pushLog({ kind: "fix", source: "github", text: "No leaked credentials detected." });
            } else {
              for (const f of r.findings) {
                pushLog({
                  kind: "alert",
                  source: "github",
                  text: `${f.id} ${f.pattern} in ${f.path}:${f.line} (${f.match})`,
                });
              }
            }
            result.github = r;
            // Persist scan results + detect drift (new findings vs last scan)
            saveScanResultFn({
              data: { provider: "github", projectRef: creds.github!.repo, findings: r.findings },
            })
              .then((res: any) => {
                if (res?.newFindingsCount > 0) {
                  pushLog({
                    kind: "alert",
                    source: "github",
                    text: `${res.newFindingsCount} new finding(s) since last scan — flagged as drift.`,
                  });
                }
              })
              .catch((e: any) => console.error("[scan] save failed github:", e));
          })()
        : Promise.resolve(),
      creds.vercel
        ? (async () => {
            pushLog({
              kind: "agent",
              source: "vercel",
              text: `Listing env vars for ${creds.vercel!.projectId}…`,
            });
            const r = await scanVercelFn({ data: creds.vercel! });
            pushLog({
              kind: "agent",
              source: "vercel",
              text: `Inspected ${r.scannedEnvs} env var(s).`,
            });
            if (r.findings.length === 0) {
              pushLog({ kind: "fix", source: "vercel", text: "No risky env vars found." });
            } else {
              for (const f of r.findings) {
                pushLog({ kind: "alert", source: "vercel", text: `${f.id} ${f.message}` });
              }
            }
            result.vercel = r;
            // Persist scan results + detect drift (new findings vs last scan)
            saveScanResultFn({
              data: {
                provider: "vercel",
                projectRef: creds.vercel!.projectId,
                findings: r.findings,
              },
            })
              .then((res: any) => {
                if (res?.newFindingsCount > 0) {
                  pushLog({
                    kind: "alert",
                    source: "vercel",
                    text: `${res.newFindingsCount} new finding(s) since last scan — flagged as drift.`,
                  });
                }
              })
              .catch((e: any) => console.error("[scan] save failed vercel:", e));
          })()
        : Promise.resolve(),
    ]).then((settled) => {
      const surfaces: Source[] = ["supabase", "github", "vercel"];
      settled.forEach((s, i) => {
        if (s.status === "rejected") {
          const src = surfaces[i];
          const msg = String(s.reason?.message ?? s.reason ?? "Unknown error");
          result.errors[src] = msg;
          pushLog({ kind: "error", source: src, text: msg });
        }
      });
      pushLog({
        kind: "info",
        source: "system",
        text: "Scan complete — awaiting your approval to apply fixes.",
      });
      setTimeout(() => onDone(result), 900);
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [logs]);

  const stats = {
    total: logs.length,
    alerts: logs.filter((l) => l.kind === "alert").length,
    errors: logs.filter((l) => l.kind === "error").length,
  };

  return (
    <section>
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-[11px] font-medium uppercase tracking-[0.16em] text-primary">
            <span className="h-1.5 w-1.5 animate-pulse-dot rounded-full bg-primary" />
            Step 02 · Read-Only Scan
          </div>
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
            Reading your stack<span className="animate-caret text-primary">_</span>
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Nothing is being modified — we're inspecting tables, files, and env vars.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <StatPill icon={Activity} label="Events" value={stats.total} />
          <StatPill icon={ShieldAlert} label="Findings" value={stats.alerts} tone="danger" />
          {stats.errors > 0 && (
            <StatPill icon={XCircle} label="Errors" value={stats.errors} tone="danger" />
          )}
        </div>
      </div>

      <Terminal_ scrollRef={scrollRef} logs={logs} />
    </section>
  );
}

function Terminal_({
  scrollRef,
  logs,
  done,
}: {
  scrollRef: React.RefObject<HTMLDivElement | null>;
  logs: LogEntry[];
  done?: boolean;
}) {
  return (
    <div className="relative overflow-hidden rounded-2xl border border-border/60 bg-[oklch(0.13_0.02_260)] shadow-2xl">
      <div className="flex items-center justify-between border-b border-border/40 bg-background/40 px-4 py-2.5">
        <div className="flex items-center gap-2">
          <span className="h-2.5 w-2.5 rounded-full bg-[oklch(0.68_0.25_18)]" />
          <span className="h-2.5 w-2.5 rounded-full bg-[oklch(0.82_0.17_75)]" />
          <span className="h-2.5 w-2.5 rounded-full bg-[oklch(0.78_0.18_155)]" />
          <span className="ml-3 flex items-center gap-1.5 font-mono text-[11px] text-muted-foreground">
            <Terminal className="h-3 w-3" />
            stackshield-agent — live
          </span>
        </div>
        <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
          {done ? "complete" : "streaming"}
        </span>
      </div>
      <div
        ref={scrollRef}
        role="log"
        aria-live="polite"
        aria-relevant="additions"
        aria-label="Scan progress"
        aria-busy={done === false ? true : undefined}
        className="relative max-h-[520px] min-h-[420px] overflow-y-auto p-4 font-mono text-[12.5px] leading-[1.7]"
      >
        {logs.length === 0 && (
          <div className="text-muted-foreground/60">$ initializing agent runtime…</div>
        )}
        {logs.map((l, i) => (
          <motion.div
            key={i}
            initial={{ opacity: 0, x: -6 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.2 }}
            className="flex gap-3"
          >
            <span className="shrink-0 text-muted-foreground/50">{l.ts}</span>
            <LogLine entry={l} />
          </motion.div>
        ))}
      </div>
    </div>
  );
}

function LogLine({ entry }: { entry: LogEntry }) {
  if (entry.kind === "alert")
    return (
      <span className="text-[oklch(0.78_0.22_22)]">
        🚨 <span className="font-semibold">[Finding]</span> {entry.text}
      </span>
    );
  if (entry.kind === "fix")
    return (
      <span className="text-primary">
        🛡️ <span className="font-semibold">[OK]</span> {entry.text}
      </span>
    );
  if (entry.kind === "error")
    return (
      <span className="text-[oklch(0.78_0.22_22)]">
        ✖ <span className="font-semibold">[Error]</span> {entry.text}
      </span>
    );
  if (entry.kind === "info")
    return (
      <span className="text-muted-foreground">
        ℹ <span className="font-semibold">[Info]</span> {entry.text}
      </span>
    );
  return (
    <span className="text-foreground/85">
      ⚡ <span className="font-semibold text-accent">[Agent]</span> {entry.text}
    </span>
  );
}

function StatPill({
  icon: Icon,
  label,
  value,
  tone = "default",
}: {
  icon: typeof Activity;
  label: string;
  value: number;
  tone?: "default" | "success" | "danger";
}) {
  const colors =
    tone === "success"
      ? "text-primary border-primary/30 bg-primary/10"
      : tone === "danger"
        ? "text-[oklch(0.78_0.22_22)] border-[oklch(0.68_0.25_18/0.3)] bg-[oklch(0.68_0.25_18/0.08)]"
        : "text-foreground border-border/60 bg-surface/60";
  return (
    <div className={`flex items-center gap-2 rounded-xl border px-3 py-2 ${colors}`}>
      <Icon className="h-3.5 w-3.5" />
      <span className="text-[10px] font-medium uppercase tracking-wider opacity-80">{label}</span>
      <span className="font-mono text-sm font-semibold tabular-nums">{value}</span>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  3. Confirm — pick fixes                                            */
/* ------------------------------------------------------------------ */

function ConfirmView({
  scanResult,
  decisions,
  setDecisions,
  quota,
  onCancel,
  onProceed,
}: {
  scanResult: ScanResult;
  decisions: Decisions;
  setDecisions: React.Dispatch<React.SetStateAction<Decisions>>;
  quota: {
    plan: string;
    limit: number;
    used: number;
    remaining: number;
    allowed: boolean;
  } | null;
  onCancel: () => void;
  onProceed: () => void;
}) {
  const sb = scanResult.supabase?.findings ?? [];
  const gh = scanResult.github?.findings ?? [];
  const vc = scanResult.vercel?.findings ?? [];
  const totalFindings = sb.length + gh.length + vc.length;
  const errorEntries = Object.entries(scanResult.errors);

  const approvedCount = Object.values(decisions).filter((d) => d.kind === "apply").length;
  const autofixBlocked = quota ? !quota.allowed : false; // Free plan: AI auto-fix disabled
  const quotaExhausted = quota ? quota.allowed && quota.remaining <= 0 : false;
  const overQuota = quota ? approvedCount > quota.remaining : false;

  const setDecision = (id: string, optionId: string | "skip") => {
    if (optionId !== "skip" && (autofixBlocked || quotaExhausted)) return;
    setDecisions((p) => ({
      ...p,
      [id]: optionId === "skip" ? { kind: "skip" } : { kind: "apply", optionId },
    }));
  };

  return (
    <section>
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-border/60 bg-surface/60 px-3 py-1 text-[11px] font-medium uppercase tracking-[0.16em] text-muted-foreground">
            <AlertTriangle className="h-3 w-3 text-[oklch(0.86_0.17_82)]" />
            Step 03 · Review & Approve
          </div>
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
            {totalFindings === 0
              ? "No findings — you're clean."
              : `${totalFindings} finding${totalFindings === 1 ? "" : "s"}. Approve what to fix.`}
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
            Nothing is changed until you click <strong>Apply approved fixes</strong>. Pick a
            strategy per finding — StackShield will run the corresponding action against Supabase,
            GitHub, or Vercel. You can also choose to skip any row.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={onCancel}
            className="rounded-xl border border-border/60 bg-surface/60 px-4 py-2.5 text-xs font-semibold hover:bg-background"
          >
            Cancel
          </button>
          <button
            onClick={onProceed}
            disabled={approvedCount === 0 || autofixBlocked || quotaExhausted || overQuota}
            className="group inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground shadow-[0_8px_32px_-12px_oklch(0.85_0.18_165/0.6)] hover:translate-y-[-1px] disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground disabled:shadow-none"
          >
            <ShieldCheck className="h-4 w-4" />
            {autofixBlocked
              ? "AI auto-fix requires a paid plan"
              : quotaExhausted
                ? "Monthly AI auto-fix limit reached"
                : approvedCount === 0
                  ? "Approve fixes to continue"
                  : `Apply ${approvedCount} approved fix${approvedCount > 1 ? "es" : ""}`}
            <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
          </button>
        </div>
      </div>

      {quota && (autofixBlocked || quotaExhausted || overQuota) && (
        <div className="mb-6 flex items-start justify-between gap-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-100">
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0 text-amber-300" />
            <div>
              <p className="font-semibold">
                {autofixBlocked
                  ? "AI auto-fix is not included in the Free plan."
                  : quotaExhausted
                    ? `You've used all ${quota.limit} AI auto-fixes this month (${quota.plan} plan).`
                    : `Only ${quota.remaining} AI auto-fix${quota.remaining === 1 ? "" : "es"} left this month — you approved ${approvedCount}.`}
              </p>
              <p className="mt-1 text-amber-200/80">
                {autofixBlocked
                  ? "Scanning across Supabase, GitHub, and Vercel stays unlimited on Free. Upgrade to Starter (20/mo) or Pro (200/mo) to enable auto-fixes."
                  : "Your monthly quota resets at the start of the next billing cycle, or you can upgrade for a higher cap."}
              </p>
            </div>
          </div>
          <Link
            to="/pricing"
            className="whitespace-nowrap rounded-md border border-amber-300/30 px-3 py-1.5 text-xs font-medium text-amber-100 hover:bg-amber-400/10"
          >
            {autofixBlocked ? "Upgrade to enable" : "View plans"}
          </Link>
        </div>
      )}

      {quota && !autofixBlocked && !quotaExhausted && (
        <div className="mb-6 rounded-xl border border-border/60 bg-surface/40 px-4 py-2.5 text-xs text-muted-foreground">
          AI auto-fixes this month: <strong className="text-foreground">{quota.used}</strong> /{" "}
          {quota.limit} on <strong className="text-foreground capitalize">{quota.plan}</strong>.
          Scanning stays unlimited on every plan.
        </div>
      )}

      {errorEntries.length > 0 && (
        <div className="mb-6 space-y-2">
          {errorEntries.map(([k, v]) => (
            <div
              key={k}
              className="rounded-xl border border-[oklch(0.68_0.25_18/0.35)] bg-[oklch(0.68_0.25_18/0.08)] p-4 text-xs text-[oklch(0.86_0.18_22)]"
            >
              <strong className="font-semibold uppercase tracking-wider">{k} error: </strong>
              <span className="font-mono">{v}</span>
            </div>
          ))}
        </div>
      )}

      {sb.length > 0 && (
        <SectionCard
          icon={Database}
          title={`Supabase · ${sb.length} table${sb.length > 1 ? "s" : ""} need attention`}
        >
          <div className="divide-y divide-border/40">
            {sb.map((f) => {
              const choice =
                decisions[f.id]?.kind === "apply"
                  ? (decisions[f.id] as any).optionId
                  : decisions[f.id]?.kind === "skip"
                    ? "skip"
                    : "";
              return (
                <div key={f.id} className="grid gap-4 p-5 lg:grid-cols-[1fr_320px]">
                  <div>
                    <div className="flex items-center gap-2">
                      <SeverityBadge sev={f.severity} />
                      <span className="font-mono text-[11px] text-muted-foreground">{f.id}</span>
                      <span className="font-mono text-xs font-semibold">
                        {f.schema}.{f.table}
                      </span>
                    </div>
                    <p className="mt-2 text-sm text-foreground/90">{f.message}</p>
                    {choice && choice !== "skip" && (
                      <pre className="mt-3 max-h-48 overflow-auto rounded-lg border border-border/60 bg-background/60 p-3 font-mono text-[11px] leading-[1.6] text-foreground/80">
                        {f.fixOptions.find((o) => o.id === choice)?.sql}
                      </pre>
                    )}
                  </div>
                  <div className="space-y-2">
                    <FieldLabel>Fix strategy</FieldLabel>
                    <select
                      value={choice}
                      onChange={(e) => setDecision(f.id, e.target.value)}
                      className={inputClass}
                    >
                      <option value="">— choose —</option>
                      {f.fixOptions.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.label}
                        </option>
                      ))}
                      <option value="skip">Skip this finding</option>
                    </select>
                    {choice && choice !== "skip" && (
                      <p className="text-[11px] text-muted-foreground">
                        {f.fixOptions.find((o) => o.id === choice)?.description}
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </SectionCard>
      )}

      {gh.length > 0 && (
        <SectionCard
          icon={Github}
          title={`GitHub · ${gh.length} potential secret${gh.length > 1 ? "s" : ""} found`}
        >
          <div className="divide-y divide-border/40">
            {gh.map((f) => {
              const choice =
                decisions[f.id]?.kind === "apply"
                  ? (decisions[f.id] as any).optionId
                  : decisions[f.id]?.kind === "skip"
                    ? "skip"
                    : "";
              const selected = f.fixOptions.find((o) => o.id === choice);
              return (
                <div key={f.id} className="grid gap-4 p-5 lg:grid-cols-[1fr_320px]">
                  <div>
                    <div className="flex items-center gap-2">
                      <SeverityBadge sev={f.severity} />
                      <span className="font-mono text-[11px] text-muted-foreground">{f.id}</span>
                      <span className="font-mono text-xs font-semibold">
                        {f.path}:{f.line}
                      </span>
                    </div>
                    <p className="mt-2 text-sm text-foreground/90">{f.message}</p>
                    <p className="mt-1 font-mono text-[11px] text-muted-foreground">
                      Pattern: {f.pattern} · Match (redacted): {f.match}
                    </p>
                    <p className="mt-2 text-[11px] text-muted-foreground">
                      Auto-fix opens a pull request on your default branch — StackShield never
                      pushes directly. You must still rotate the credential at the provider.
                    </p>
                  </div>
                  <div className="space-y-2">
                    <FieldLabel>Fix strategy</FieldLabel>
                    <select
                      value={choice}
                      onChange={(e) => setDecision(f.id, e.target.value)}
                      className={inputClass}
                    >
                      <option value="">— choose —</option>
                      {f.fixOptions.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.label}
                        </option>
                      ))}
                      <option value="skip">Skip this finding</option>
                    </select>
                    {selected && (
                      <p className="text-[11px] text-muted-foreground">{selected.description}</p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </SectionCard>
      )}

      {vc.length > 0 && (
        <SectionCard
          icon={Cloud}
          title={`Vercel · ${vc.length} risky env var${vc.length > 1 ? "s" : ""}`}
        >
          <div className="divide-y divide-border/40">
            {vc.map((f) => {
              const choice =
                decisions[f.id]?.kind === "apply"
                  ? (decisions[f.id] as any).optionId
                  : decisions[f.id]?.kind === "skip"
                    ? "skip"
                    : "";
              const selected = f.fixOptions.find((o) => o.id === choice);
              return (
                <div key={f.id} className="grid gap-4 p-5 lg:grid-cols-[1fr_320px]">
                  <div>
                    <div className="flex items-center gap-2">
                      <SeverityBadge sev={f.severity} />
                      <span className="font-mono text-[11px] text-muted-foreground">{f.id}</span>
                      <span className="font-mono text-xs font-semibold">{f.envKey}</span>
                      <span className="font-mono text-[10px] text-muted-foreground">
                        [{f.targets.join(", ")}]
                      </span>
                    </div>
                    <p className="mt-2 text-sm text-foreground/90">{f.message}</p>
                    <p className="mt-1 text-[11px] text-muted-foreground">{f.recommendation}</p>
                  </div>
                  <div className="space-y-2">
                    <FieldLabel>Fix strategy</FieldLabel>
                    <select
                      value={choice}
                      onChange={(e) => setDecision(f.id, e.target.value)}
                      className={inputClass}
                    >
                      <option value="">— choose —</option>
                      {f.fixOptions.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.label}
                        </option>
                      ))}
                      <option value="skip">Skip this finding</option>
                    </select>
                    {selected && (
                      <p className="text-[11px] text-muted-foreground">{selected.description}</p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </SectionCard>
      )}

      {totalFindings === 0 && errorEntries.length === 0 && (
        <div className="rounded-2xl border border-primary/30 bg-primary/5 p-8 text-center">
          <ShieldCheck className="mx-auto h-10 w-10 text-primary" />
          <p className="mt-3 text-sm font-semibold">
            No issues detected on the surfaces you scanned.
          </p>
          <button
            onClick={onCancel}
            className="mt-4 rounded-lg border border-border/60 bg-background/60 px-4 py-2 text-xs font-semibold"
          >
            Run another scan
          </button>
        </div>
      )}
    </section>
  );
}

function SectionCard({
  icon: Icon,
  title,
  children,
}: {
  icon: typeof Database;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="mb-6 overflow-hidden rounded-2xl border border-border/60 bg-surface/40 backdrop-blur-xl">
      <div className="flex items-center gap-2 border-b border-border/60 px-5 py-3.5">
        <Icon className="h-4 w-4 text-muted-foreground" />
        <h2 className="text-sm font-semibold tracking-tight">{title}</h2>
      </div>
      {children}
    </div>
  );
}

function SeverityBadge({ sev }: { sev: "critical" | "high" | "medium" | "low" }) {
  const styles: Record<string, string> = {
    critical:
      "bg-[oklch(0.68_0.25_18/0.12)] text-[oklch(0.78_0.22_22)] ring-[oklch(0.68_0.25_18/0.35)]",
    high: "bg-[oklch(0.82_0.17_75/0.15)] text-[oklch(0.86_0.17_82)] ring-[oklch(0.82_0.17_75/0.35)]",
    medium: "bg-accent/15 text-accent ring-accent/30",
    low: "bg-muted/60 text-muted-foreground ring-border/60",
  };
  return (
    <span
      className={`inline-flex items-center rounded-md px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider ring-1 ${styles[sev]}`}
    >
      {sev}
    </span>
  );
}

/* ------------------------------------------------------------------ */
/*  4. Apply                                                           */
/* ------------------------------------------------------------------ */

/* ------------------------------------------------------------------ */
/*  4a. Apply runner helpers                                           */

/** Hard deadline for one fix call. A stalled server fn (DB, middleware,
 * provider API) becomes a visible retryable failure instead of an eternal
 * "Committing…" line — the loop continues with the remaining findings. */
const APPLY_DEADLINE_MS = 60_000;
const AUTO_MERGE_DEADLINE_MS = 30_000;

async function runWithDeadline<T>(
  p: Promise<T>,
  deadlineMs: number,
  onTimeout: () => Error,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      p,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(onTimeout()), deadlineMs);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

function ApplyView({
  creds,
  scanResult,
  decisions,
  logs,
  pushLog,
  onDone,
}: {
  creds: Creds;
  scanResult: ScanResult;
  decisions: Decisions;
  logs: LogEntry[];
  pushLog: (l: Omit<LogEntry, "ts">) => void;
  onDone: (results: ApplyResult[]) => void;
}) {
  const applyFix = useServerFn(applySupabaseFix);
  const applyGh = useServerFn(applyGithubFix);
  const applyVc = useServerFn(applyVercelFix);
  const listConnectionsFn = useServerFn(getProviderConnections);
  const mergePrFn = useServerFn(mergePr);
  const startedRef = useRef(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;

    const out: ApplyResult[] = [];
    (async () => {
      pushLog({ kind: "info", source: "system", text: "Applying approved fixes…" });

      // Supabase fixes
      for (const f of scanResult.supabase?.findings ?? []) {
        const d = decisions[f.id];
        if (!d || d.kind === "skip") {
          out.push({
            findingId: f.id,
            source: "supabase",
            target: `${f.schema}.${f.table}`,
            before: f.kind === "rls_disabled" ? "RLS off" : "no policies",
            after: "skipped",
            status: "skipped",
            detail: "User skipped this finding.",
          });
          continue;
        }
        const opt = f.fixOptions.find((o) => o.id === d.optionId);
        if (!opt || !creds.supabase) continue;
        if (d.optionId === "advisory") {
          pushLog({
            kind: "info",
            source: "supabase",
            text: `${f.id} ${f.schema}.${f.table} → manual review required (no automated fix)`,
          });
          out.push({
            findingId: f.id,
            source: "supabase",
            target: `${f.schema}.${f.table}`,
            before: f.message,
            after: "No automated fix — manual change required",
            status: "skipped",
            detail: opt.description,
          });
          continue;
        }
        pushLog({
          kind: "agent",
          source: "supabase",
          text: `Applying ${opt.label} to ${f.schema}.${f.table}…`,
        });
        let res: Awaited<ReturnType<typeof applyFix>>;
        try {
          res = await runWithDeadline(
            applyFix({
              data: {
                accessToken: creds.supabase.accessToken,
                projectRef: creds.supabase.projectRef,
                // Server resolves the SQL from the saved scan (finding H2) —
                // the client never sends SQL.
                findingId: f.id,
                fixOptionId: d.optionId,
              },
            }),
            APPLY_DEADLINE_MS,
            () =>
              new Error(
                "Timed out waiting for Supabase. Re-run the scan and approve this fix again.",
              ),
          );
        } catch (e: any) {
          res = { ok: false as const, error: e?.message ?? "Fix failed" };
        }
        if (res.ok) {
          pushLog({
            kind: "fix",
            source: "supabase",
            text: `${f.id} ${f.schema}.${f.table} → ${opt.label}`,
          });
          out.push({
            findingId: f.id,
            source: "supabase",
            target: `${f.schema}.${f.table}`,
            before: f.kind === "rls_disabled" ? "RLS Disabled" : "RLS Enabled, 0 policies",
            after: opt.label,
            status: "applied",
            detail: opt.description,
          });
        } else {
          pushLog({ kind: "error", source: "supabase", text: `${f.id} failed: ${res.error}` });
          out.push({
            findingId: f.id,
            source: "supabase",
            target: `${f.schema}.${f.table}`,
            before: f.kind === "rls_disabled" ? "RLS Disabled" : "RLS Enabled, 0 policies",
            after: "failed",
            status: "failed",
            detail: res.error,
          });
        }
      }

      // GitHub fixes
      for (const f of scanResult.github?.findings ?? []) {
        const d = decisions[f.id];
        if (!d || d.kind === "skip" || !creds.github) {
          out.push({
            findingId: f.id,
            source: "github",
            target: `${f.path}:${f.line}`,
            before: `${f.pattern} (${f.match})`,
            after: "skipped",
            status: "skipped",
            detail: d?.kind === "skip" ? "User skipped this finding." : "Not approved.",
          });
          continue;
        }
        if (d.optionId === "advisory") {
          const optAdv = f.fixOptions.find((o) => o.id === "advisory");
          pushLog({
            kind: "info",
            source: "github",
            text: `${f.id} ${f.path} → manual review required (no automated fix)`,
          });
          out.push({
            findingId: f.id,
            source: "github",
            target: `${f.path}${f.line ? `:${f.line}` : ""}`,
            before: f.message ?? `${f.pattern}${f.match ? ` (${f.match})` : ""}`,
            after: "No automated fix — manual change required",
            status: "skipped",
            detail: optAdv?.description ?? "Manual change required.",
          });
          continue;
        }
        pushLog({
          kind: "agent",
          source: "github",
          text: `Committing ${d.optionId} for ${f.path}:${f.line}…`,
        });
        let res: Awaited<ReturnType<typeof applyGh>>;
        try {
          res = await runWithDeadline(
            applyGh({
              data: {
                token: creds.github.token,
                repo: creds.github.repo,
                path: f.path,
                line: f.line,
                action: d.optionId as
                  "redact_line" | "delete_file" | "enable_branch_protection" | "advisory",
              },
            }),
            APPLY_DEADLINE_MS,
            () =>
              new Error(
                "Timed out waiting for GitHub. Re-run the scan and approve this fix again.",
              ),
          );
        } catch (e: any) {
          res = { ok: false as const, error: e?.message ?? "Fix failed" };
        }
        if (res.ok) {
          const risk: "low-risk" | "needs-review" =
            d.optionId === "redact_line" &&
            !f.path.toLowerCase().includes("rls") &&
            !f.path.toLowerCase().includes("auth")
              ? "low-risk"
              : "needs-review";

          // Auto-merge low-risk PRs when the per-project setting is on.
          // Needs-review fixes always wait for a manual click.
          let autoMerged = false;
          if (risk === "low-risk" && (res as any).prNumber && creds.github) {
            try {
              const rows: any = await runWithDeadline(
                listConnectionsFn(),
                AUTO_MERGE_DEADLINE_MS,
                () => new Error("connection lookup timed out"),
              );
              const gh = rows.find((r: any) => r.provider === "github");
              if (gh?.autoMergeLowRisk) {
                const m: any = await runWithDeadline(
                  mergePrFn({
                    data: { repo: creds.github.repo, prNumber: (res as any).prNumber },
                  }),
                  AUTO_MERGE_DEADLINE_MS,
                  () => new Error("auto-merge timed out"),
                );
                autoMerged = !!m.ok;
                if (!m.ok) {
                  pushLog({
                    kind: "error",
                    source: "github",
                    text: `${f.id} auto-merge failed for PR #${(res as any).prNumber}: ${m.error ?? "unknown"} — merge it manually.`,
                  });
                }
              }
            } catch {
              // Auto-merge is best-effort — the PR stays open for manual merge
            }
          }

          const after = autoMerged
            ? "PR merged automatically"
            : d.optionId === "delete_file"
              ? "PR opened: delete file"
              : d.optionId === "redact_line"
                ? "PR opened: redact line"
                : d.optionId === "enable_branch_protection"
                  ? "branch protection enabled"
                  : "acknowledged";
          pushLog({
            kind: "fix",
            source: "github",
            text: `${f.id} ${f.path} → ${after}${autoMerged ? ` (#${(res as any).prNumber})` : ""}`,
          });
          const prBit = (res as any).prUrl ? ` · ${(res as any).prUrl}` : "";
          out.push({
            findingId: f.id,
            source: "github",
            target: `${f.path}${f.line ? `:${f.line}` : ""}`,
            before: `${f.pattern} (${f.match})`,
            after,
            status: "applied",
            detail: autoMerged
              ? `Low-risk fix PR #${(res as any).prNumber} merged automatically (auto-merge is on).`
              : `${(res as any).prUrl ? "Pull request opened" : "Change applied"} on ${res.branch}${prBit}. Rotate any exposed credential at the provider now.`,
            prUrl: (res as any).prUrl ?? undefined,
            prNumber: (res as any).prNumber ?? undefined,
            risk,
            autoMerged,
          });
        } else {
          pushLog({ kind: "error", source: "github", text: `${f.id} failed: ${res.error}` });
          out.push({
            findingId: f.id,
            source: "github",
            target: `${f.path}:${f.line}`,
            before: `${f.pattern} (${f.match})`,
            after: "failed",
            status: "failed",
            detail: res.error,
          });
        }
      }

      // Vercel fixes
      for (const f of scanResult.vercel?.findings ?? []) {
        const d = decisions[f.id];
        if (!d || d.kind === "skip" || !creds.vercel) {
          out.push({
            findingId: f.id,
            source: "vercel",
            target: f.envKey,
            before: f.message,
            after: "skipped",
            status: "skipped",
            detail: d?.kind === "skip" ? "User skipped this finding." : "Not approved.",
          });
          continue;
        }
        if (d.optionId === "advisory") {
          const optAdv = f.fixOptions.find((o) => o.id === "advisory");
          pushLog({
            kind: "info",
            source: "vercel",
            text: `${f.id} ${f.envKey} → manual review required (no automated fix)`,
          });
          out.push({
            findingId: f.id,
            source: "vercel",
            target: f.envKey,
            before: f.message,
            after: "No automated fix — manual change required",
            status: "skipped",
            detail: optAdv?.description ?? f.recommendation,
          });
          continue;
        }
        pushLog({
          kind: "agent",
          source: "vercel",
          text: `Applying ${d.optionId} to ${f.envKey}…`,
        });
        let res: Awaited<ReturnType<typeof applyVc>>;
        try {
          res = await runWithDeadline(
            applyVc({
              data: {
                projectId: creds.vercel.projectId,
                envId: f.envId,
                currentTargets: f.targets,
                action: d.optionId as
                  "delete_env" | "remove_preview_target" | "delete_preview_deployment" | "advisory",
              },
            }),
            APPLY_DEADLINE_MS,
            () =>
              new Error(
                "Timed out waiting for Vercel. Re-run the scan and approve this fix again.",
              ),
          );
        } catch (e: any) {
          res = { ok: false as const, error: e?.message ?? "Fix failed" };
        }
        if (res.ok) {
          const after = d.optionId === "delete_env" ? "env var deleted" : "preview target removed";
          pushLog({ kind: "fix", source: "vercel", text: `${f.id} ${f.envKey} → ${after}` });
          out.push({
            findingId: f.id,
            source: "vercel",
            target: f.envKey,
            before: f.targets.join(", "),
            after,
            status: "applied",
            detail: f.recommendation,
          });
        } else {
          pushLog({ kind: "error", source: "vercel", text: `${f.id} failed: ${res.error}` });
          out.push({
            findingId: f.id,
            source: "vercel",
            target: f.envKey,
            before: f.targets.join(", "),
            after: "failed",
            status: "failed",
            detail: res.error,
          });
        }
      }

      pushLog({
        kind: "info",
        source: "system",
        text: "All actions complete. Generating receipt…",
      });
      setTimeout(() => onDone(out), 800);
    })().catch((e: any) => {
      // Last-resort guard: an unexpected throw (stalled middleware, dropped
      // network) must surface instead of freezing the UI at "Committing…".
      pushLog({ kind: "error", source: "system", text: `Apply run stopped: ${e?.message ?? e}` });
      pushLog({
        kind: "info",
        source: "system",
        text: "Completed fixes are already saved. Refresh and re-run to retry the remaining findings.",
      });
      setTimeout(() => onDone(out), 1200);
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [logs]);

  return (
    <section>
      <div className="mb-8">
        <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-[11px] font-medium uppercase tracking-[0.16em] text-primary">
          <Loader2 className="h-3 w-3 animate-spin" />
          Step 04 · Applying
        </div>
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
          Executing transactions
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Each Supabase fix runs inside a Postgres transaction — all or nothing per finding.
        </p>
      </div>
      <Terminal_ scrollRef={scrollRef} logs={logs} />
    </section>
  );
}

/* ------------------------------------------------------------------ */
/*  5. Receipt                                                         */
/* ------------------------------------------------------------------ */

function ReceiptView({
  results,
  sources,
  githubRepo,
  onVerify,
}: {
  results: ApplyResult[];
  sources: Source[];
  githubRepo?: string;
  onVerify: () => void;
}) {
  const applied = results.filter((r) => r.status === "applied");
  const fetchDiffFn = useServerFn(fetchPrDiff);
  const mergePrFn = useServerFn(mergePr);
  const [diffs, setDiffs] = useState<Record<number, string>>({});
  const [diffLoading, setDiffLoading] = useState<Record<number, boolean>>({});
  const [mergeStatus, setMergeStatus] = useState<Record<number, "loading" | "done" | "error">>({});
  const [mergeErrors, setMergeErrors] = useState<Record<number, string>>({});

  const loadDiff = async (prNumber: number, repo: string) => {
    if (diffs[prNumber]) return;
    setDiffLoading((p) => ({ ...p, [prNumber]: true }));
    try {
      const r = await fetchDiffFn({ data: { repo, prNumber } });
      if (r.ok) setDiffs((p) => ({ ...p, [prNumber]: r.diff }));
    } catch {}
    setDiffLoading((p) => ({ ...p, [prNumber]: false }));
  };

  const doMerge = async (prNumber: number, repo: string) => {
    setMergeStatus((p) => ({ ...p, [prNumber]: "loading" }));
    try {
      const r = await mergePrFn({ data: { repo, prNumber } });
      if (r.ok) {
        setMergeStatus((p) => ({ ...p, [prNumber]: "done" }));
      } else {
        setMergeStatus((p) => ({ ...p, [prNumber]: "error" }));
        setMergeErrors((p) => ({ ...p, [prNumber]: r.error }));
      }
    } catch {
      setMergeStatus((p) => ({ ...p, [prNumber]: "error" }));
      setMergeErrors((p) => ({ ...p, [prNumber]: "Merge failed" }));
    }
  };
  const failed = results.filter((r) => r.status === "failed");
  const skipped = results.filter((r) => r.status === "skipped");
  const [redacted, setRedacted] = useState(true);
  const mask = (v: string) => redactIf(redacted, v);

  return (
    <section>
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-border/60 bg-surface/60 px-3 py-1 text-[11px] font-medium uppercase tracking-[0.16em] text-muted-foreground">
            <ShieldCheck className="h-3 w-3 text-primary" />
            Step 05 · Receipt
          </div>
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Remediation Receipt</h1>
          <p className="mt-2 max-w-xl text-sm text-muted-foreground">
            A full record of what changed across the {sources.length} surface
            {sources.length > 1 ? "s" : ""} you connected.
          </p>
        </div>
        <div className="flex flex-col items-end gap-2">
          <button
            type="button"
            onClick={() => setRedacted((r) => !r)}
            aria-pressed={redacted}
            className={
              "inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-[11.5px] font-medium transition-colors " +
              (redacted
                ? "border-primary/40 bg-primary/10 text-primary"
                : "border-border/60 bg-surface/60 text-muted-foreground hover:text-foreground")
            }
            title="Mask project refs, repo names, URLs and key fragments"
          >
            {redacted ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
            {redacted ? "Redacted view · on" : "Redacted view · off"}
          </button>
          <div className="font-mono text-[11px] text-muted-foreground">
            {new Date().toLocaleString()}
          </div>
        </div>
      </div>

      {redacted && (
        <p className="mb-6 rounded-lg border border-border/60 bg-surface/40 px-3 py-2 text-[12px] text-muted-foreground">
          Project refs, repo names, URLs and key fragments are masked for safe sharing. Turn
          redaction off to see the raw values.
        </p>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <SummaryCard
          icon={ShieldCheck}
          value={String(applied.length)}
          label="Fixes Applied"
          tone="primary"
        />
        <SummaryCard icon={XCircle} value={String(failed.length)} label="Failed" tone="warning" />
        <SummaryCard
          icon={KeyRound}
          value={String(skipped.length)}
          label="Skipped / Manual"
          tone="accent"
        />
        <SummaryCard
          icon={FileCode}
          value={String(results.length)}
          label="Total Findings"
          tone="primary"
        />
      </div>

      <div className="mt-8 overflow-hidden rounded-2xl border border-border/60 bg-surface/40 backdrop-blur-xl">
        <div className="flex items-center justify-between border-b border-border/60 px-5 py-3.5">
          <h2 className="text-sm font-semibold tracking-tight">
            Actions · {results.length} record{results.length === 1 ? "" : "s"}
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border/60 bg-background/30 text-left text-[10.5px] font-medium uppercase tracking-wider text-muted-foreground">
                <th scope="col" className="px-5 py-3">
                  ID
                </th>
                <th scope="col" className="px-5 py-3">
                  Surface
                </th>
                <th scope="col" className="px-5 py-3">
                  Target
                </th>
                <th scope="col" className="px-5 py-3">
                  Before
                </th>
                <th scope="col" className="px-5 py-3">
                  After
                </th>
                <th scope="col" className="px-5 py-3">
                  Detail
                </th>
              </tr>
            </thead>
            <tbody>
              {results.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-5 py-8 text-center text-muted-foreground">
                    No actions taken.
                  </td>
                </tr>
              )}
              {results.map((r, i) => (
                <Fragment key={r.findingId + i}>
                  <motion.tr
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: i * 0.04 }}
                    className="border-b border-border/40 last:border-0 hover:bg-background/30"
                  >
                    <td className="px-5 py-4 font-mono text-[11.5px] text-muted-foreground">
                      {r.findingId}
                    </td>
                    <td className="px-5 py-4 text-[12.5px] font-medium capitalize">{r.source}</td>
                    <td className="px-5 py-4 font-mono text-[12px] text-foreground/90">
                      {mask(r.target)}
                    </td>
                    <td className="px-5 py-4">
                      <span className="inline-flex items-center gap-1 rounded-md bg-[oklch(0.68_0.25_18/0.12)] px-2 py-0.5 text-[10.5px] font-semibold text-[oklch(0.78_0.22_22)] ring-1 ring-[oklch(0.68_0.25_18/0.35)]">
                        {mask(r.before)}
                      </span>
                    </td>
                    <td className="px-5 py-4">
                      <StatusPill status={r.status} label={mask(r.after)} />
                    </td>
                    <td className="px-5 py-4 text-[12.5px] text-muted-foreground">
                      {mask(r.detail)}
                    </td>
                  </motion.tr>
                  {r.prUrl && r.prNumber && githubRepo && (
                    <tr
                      key={r.findingId + "-pr"}
                      className="border-b border-border/40 last:border-0"
                    >
                      <td colSpan={6} className="px-5 py-3">
                        <div className="flex flex-wrap items-center gap-3">
                          <a
                            href={r.prUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-primary hover:underline"
                          >
                            <ExternalLink className="h-3 w-3" /> View PR #{r.prNumber}
                          </a>
                          {r.risk && (
                            <span
                              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                r.risk === "low-risk"
                                  ? "bg-emerald-500/15 text-emerald-400 ring-1 ring-emerald-500/30"
                                  : "bg-amber-500/15 text-amber-400 ring-1 ring-amber-500/30"
                              }`}
                            >
                              {r.risk === "low-risk" ? "✓ low-risk" : "⚠ needs-review"}
                            </span>
                          )}
                          {!diffs[r.prNumber] && !diffLoading[r.prNumber] && (
                            <button
                              onClick={() => loadDiff(r.prNumber!, githubRepo!)}
                              className="text-[11px] text-muted-foreground hover:text-foreground transition-colors"
                            >
                              Show diff
                            </button>
                          )}
                          {diffLoading[r.prNumber] && (
                            <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                              <Loader2 className="h-3 w-3 animate-spin" /> Loading diff…
                            </span>
                          )}
                          {r.autoMerged && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-400">
                              <CheckCircle2 className="h-3 w-3" /> Merged automatically
                            </span>
                          )}
                          {!r.autoMerged && mergeStatus[r.prNumber] !== "done" && (
                            <button
                              disabled={mergeStatus[r.prNumber] === "loading"}
                              onClick={() => doMerge(r.prNumber!, githubRepo!)}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-400 ring-1 ring-emerald-500/30 transition-colors hover:bg-emerald-500/25 disabled:opacity-50"
                            >
                              {mergeStatus[r.prNumber] === "loading" ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <Zap className="h-3 w-3" />
                              )}
                              Merge PR
                            </button>
                          )}
                          {!r.autoMerged && mergeStatus[r.prNumber] === "done" && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-400">
                              <CheckCircle2 className="h-3 w-3" /> Merged
                            </span>
                          )}
                          {mergeStatus[r.prNumber] === "error" && (
                            <span className="text-[11px] text-destructive">
                              {mergeErrors[r.prNumber] ?? "Merge failed"}
                            </span>
                          )}
                        </div>
                        {diffs[r.prNumber] && (
                          <pre className="mt-2 max-h-[200px] overflow-auto rounded-lg border border-border/40 bg-background/60 p-3 font-mono text-[10.5px] leading-relaxed text-muted-foreground">
                            {diffs[r.prNumber]}
                          </pre>
                        )}
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* ---- Revert instructions ---- */}
      {applied.length > 0 && (
        <div className="mt-8 rounded-2xl border border-border/60 bg-surface/40 backdrop-blur-xl">
          <div className="flex items-center gap-2 border-b border-border/60 px-5 py-3.5">
            <AlertTriangle className="h-4 w-4 text-amber-400" />
            <h2 className="text-sm font-semibold tracking-tight">
              How to revert if something broke
            </h2>
          </div>
          <div className="space-y-4 p-5">
            {applied.some((r) => r.source === "github") && (
              <RevertBlock
                source="GitHub"
                icon={Github}
                steps={[
                  "StackShield opens a PR for every fix — it never merges silently.",
                  "If a fix broke something, go to your repo's Pull Requests tab.",
                  "Close the PR without merging, or click 'Revert' on the merged commit.",
                  "Your code returns to its previous state instantly.",
                  "You can always re-run the scan and apply the fix manually instead.",
                ]}
              />
            )}
            {applied.some((r) => r.source === "supabase") && (
              <RevertBlock
                source="Supabase"
                icon={Database}
                steps={[
                  "StackShield shows the exact SQL before you approve — review it in the receipt above.",
                  "If a fix broke your app, open Supabase Dashboard → SQL Editor.",
                  "Drop the policies StackShield added: DROP POLICY IF EXISTS <policy_name> ON <table>;",
                  "Re-run the scan — it will show the same finding and you can pick a different strategy.",
                  "Alternatively, run your app in staging first to test before applying to production.",
                ]}
              />
            )}
            {applied.some((r) => r.source === "vercel") && (
              <RevertBlock
                source="Vercel"
                icon={Cloud}
                steps={[
                  "StackShield only deletes env vars you approved — the receipt above shows which ones.",
                  "If a deletion broke your deployment, go to Vercel → Settings → Environment Variables.",
                  "Re-add the env var with the same key and value, then redeploy.",
                  "For preview deployment deletions, trigger a new deploy from the branch.",
                  "StackShield never touches production env vars without your explicit approval.",
                ]}
              />
            )}
            <p className="text-[12px] leading-relaxed text-muted-foreground">
              <strong className="text-foreground">Can't fix it yourself?</strong> Re-run the scan
              with unlimited free scans, review the finding again, and choose a different approach —
              or skip the fix and handle it manually.
            </p>
          </div>
        </div>
      )}

      {/* ---- Badge Generator ---- */}
      <BadgeGenerator />

      <div className="mt-8 flex justify-end">
        <button
          onClick={onVerify}
          className="group inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground shadow-[0_8px_32px_-12px_oklch(0.85_0.18_165/0.6)] hover:translate-y-[-1px]"
        >
          Verify your fixes
          <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
        </button>
      </div>
    </section>
  );
}

function BadgeGenerator() {
  const [grade, setGrade] = useState("");
  const [projectName, setProjectName] = useState("");
  const [badgeSvg, setBadgeSvg] = useState("");
  const [embedCode, setEmbedCode] = useState("");
  const [copied, setCopied] = useState(false);
  const generateBadgeFn = useServerFn(generateBadge);

  const handleGenerate = async () => {
    if (!grade.trim()) return;
    try {
      const r = await generateBadgeFn({
        data: { grade: grade.trim(), projectName: projectName.trim() || undefined },
      });
      if (r.ok) {
        setBadgeSvg(r.svg);
        setEmbedCode(r.embedCode);
      }
    } catch {}
  };

  return (
    <div className="mt-8 rounded-2xl border border-border/60 bg-surface/40 p-5">
      <div className="flex items-start gap-3">
        <div className="grid h-9 w-9 flex-shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
          <ShieldCheck className="h-4 w-4" />
        </div>
        <div className="min-w-0">
          <p className="text-sm font-medium">Shareable Security Badge</p>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            Generate a badge to show your security grade on your landing page.
          </p>
        </div>
      </div>
      <div className="mt-4 flex flex-wrap gap-3">
        <div className="flex-1 min-w-[140px]">
          <FieldLabel>Grade</FieldLabel>
          <select
            value={grade}
            onChange={(e) => setGrade(e.target.value)}
            className="w-full rounded-lg border border-border/60 bg-background/60 px-3 py-2 text-sm text-foreground"
          >
            <option value="">Select grade…</option>
            <option value="A">A — Secure</option>
            <option value="B+">B+ — Good</option>
            <option value="B">B — Good</option>
            <option value="C">C — Fair</option>
            <option value="D">D — Needs Work</option>
            <option value="F">F — Critical</option>
          </select>
        </div>
        <div className="flex-1 min-w-[140px]">
          <FieldLabel>Project name (optional)</FieldLabel>
          <input
            value={projectName}
            onChange={(e) => setProjectName(e.target.value)}
            placeholder="my-app"
            className="w-full rounded-lg border border-border/60 bg-background/60 px-3 py-2 text-sm text-foreground"
          />
        </div>
        <div className="flex items-end">
          <button
            onClick={handleGenerate}
            disabled={!grade.trim()}
            className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground disabled:opacity-50"
          >
            Generate
          </button>
        </div>
      </div>
      {badgeSvg && (
        <div className="mt-4 space-y-3">
          <div className="flex justify-center rounded-lg border border-border/40 bg-background/60 p-4">
            <div dangerouslySetInnerHTML={{ __html: badgeSvg }} />
          </div>
          <div>
            <FieldLabel>Embed code</FieldLabel>
            <div className="flex gap-2">
              <pre className="flex-1 overflow-auto rounded-lg border border-border/40 bg-background/60 p-2 font-mono text-[10px] text-muted-foreground">
                {embedCode}
              </pre>
              <button
                onClick={() => {
                  navigator.clipboard.writeText(embedCode);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 2000);
                }}
                className="shrink-0 rounded-lg border border-border/60 px-3 py-1.5 text-[11px] font-medium transition-colors hover:bg-muted/50"
              >
                {copied ? "Copied!" : "Copy"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function StatusPill({ status, label }: { status: ApplyResult["status"]; label: string }) {
  if (status === "applied")
    return (
      <span className="inline-flex items-center gap-1 rounded-md bg-primary/12 px-2 py-0.5 text-[10.5px] font-semibold text-primary ring-1 ring-primary/35">
        <ShieldCheck className="h-3 w-3" /> {label}
      </span>
    );
  if (status === "failed")
    return (
      <span className="inline-flex items-center gap-1 rounded-md bg-[oklch(0.68_0.25_18/0.12)] px-2 py-0.5 text-[10.5px] font-semibold text-[oklch(0.78_0.22_22)] ring-1 ring-[oklch(0.68_0.25_18/0.35)]">
        <XCircle className="h-3 w-3" /> {label}
      </span>
    );
  return (
    <span className="inline-flex items-center gap-1 rounded-md bg-muted/60 px-2 py-0.5 text-[10.5px] font-semibold text-muted-foreground ring-1 ring-border/60">
      {label}
    </span>
  );
}

function SummaryCard({
  icon: Icon,
  value,
  label,
  tone,
}: {
  icon: typeof Database;
  value: string;
  label: string;
  tone: "primary" | "warning" | "accent";
}) {
  const toneClass =
    tone === "primary"
      ? "from-primary/25 to-primary/0 text-primary"
      : tone === "warning"
        ? "from-[oklch(0.82_0.17_75/0.25)] to-transparent text-[oklch(0.86_0.17_82)]"
        : "from-accent/25 to-transparent text-accent";
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      className="relative overflow-hidden rounded-2xl border border-border/60 bg-surface/60 p-5 backdrop-blur-xl"
    >
      <div
        className={`pointer-events-none absolute -right-10 -top-10 h-36 w-36 rounded-full bg-gradient-to-br opacity-70 blur-2xl ${toneClass}`}
      />
      <div className="relative">
        <div
          className={`mb-3 inline-grid h-9 w-9 place-items-center rounded-lg bg-background/50 ring-1 ring-border/60 ${toneClass.split(" ").pop()}`}
        >
          <Icon className="h-4.5 w-4.5" />
        </div>
        <p className="font-mono text-3xl font-semibold tabular-nums tracking-tight text-foreground">
          {value}
        </p>
        <p className="mt-1 text-[12.5px] text-muted-foreground">{label}</p>
      </div>
    </motion.div>
  );
}

function RevertBlock({
  source,
  icon: Icon,
  steps,
}: {
  source: string;
  icon: typeof Database;
  steps: string[];
}) {
  return (
    <div className="rounded-xl border border-border/40 bg-background/30 p-4">
      <div className="mb-3 flex items-center gap-2">
        <Icon className="h-4 w-4 text-primary" />
        <span className="text-[13px] font-semibold">{source}</span>
      </div>
      <ol className="space-y-1.5">
        {steps.map((s, i) => (
          <li key={i} className="flex gap-2 text-[12px] leading-relaxed text-muted-foreground">
            <span className="mt-1 h-1 w-1 shrink-0 rounded-full bg-primary/60" />
            {s}
          </li>
        ))}
      </ol>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  6. Verify                                                          */
/* ------------------------------------------------------------------ */

const VERIFY_TABS: Record<
  Source,
  {
    label: string;
    icon: typeof Database;
    title: string;
    link: { label: string; href: string };
    steps: { title: string; body: string }[];
  }
> = {
  supabase: {
    label: "Supabase",
    icon: Database,
    title: "Supabase — Confirm RLS is live",
    link: { label: "Open Supabase Dashboard", href: "https://app.supabase.com" },
    steps: [
      {
        title: "Open your project dashboard",
        body: "Go to app.supabase.com and select the project.",
      },
      {
        title: "Navigate to Authentication → Policies",
        body: "You should see the tables StackShield patched listed with their new policies (owner_select_*, owner_insert_*, etc.).",
      },
      {
        title: "Run a probe query",
        body: "From the SQL editor as anon: `select * from <table> limit 1;` — should return zero rows if RLS is doing its job.",
      },
      {
        title: "Test as an authenticated user",
        body: "Sign in to your app and confirm the user can still see their own rows. If not, switch the table to a different fix strategy and re-run.",
      },
    ],
  },
  github: {
    label: "GitHub",
    icon: Github,
    title: "GitHub — Rotate and purge",
    link: { label: "Open repository", href: "https://github.com" },
    steps: [
      {
        title: "Rotate the credential at the provider",
        body: "Stripe, AWS, OpenAI etc. — invalidate the leaked key first. StackShield will not do this for you in v1.",
      },
      {
        title: "Remove from current code",
        body: "Replace the inline value with an environment variable read.",
      },
      {
        title: "Purge git history",
        body: "Use `git filter-repo --invert-paths --path <file>` or BFG Repo-Cleaner, then force-push and notify collaborators to re-clone.",
      },
      {
        title: "Re-run the scan",
        body: "Come back here and run the GitHub scan again to confirm no matches remain.",
      },
    ],
  },
  vercel: {
    label: "Vercel",
    icon: Cloud,
    title: "Vercel — Lock down env vars",
    link: { label: "Open Vercel Project Settings", href: "https://vercel.com" },
    steps: [
      {
        title: "Open Settings → Environment Variables",
        body: "Locate the keys StackShield flagged.",
      },
      {
        title: "Rename any public-prefixed secret",
        body: "If a key starts with NEXT_PUBLIC_ / VITE_ but is actually secret, rename it — the prefix means the value is bundled into the browser.",
      },
      {
        title: "Separate preview from production",
        body: "Issue a lower-privilege credential for the preview target so a leaked preview key can't touch production data.",
      },
      {
        title: "Redeploy",
        body: "Trigger a fresh production build so the new env vars take effect.",
      },
    ],
  },
};

function VerifyView({
  sources,
  results,
  onRestart,
}: {
  sources: Source[];
  results: ApplyResult[];
  onRestart: () => void;
}) {
  const available = sources.length > 0 ? sources : (Object.keys(VERIFY_TABS) as Source[]);
  const [tab, setTab] = useState<Source>(available[0]);

  return (
    <section>
      <div className="mb-8 max-w-2xl">
        <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-border/60 bg-surface/60 px-3 py-1 text-[11px] font-medium uppercase tracking-[0.16em] text-muted-foreground">
          <CheckCircle2 className="h-3 w-3 text-primary" />
          Step 06 · Verify
        </div>
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Verify the changes</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Don't take StackShield's word for it. Two minutes of double-checking inside your own
          dashboards.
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
                <ChevronRight
                  className={`h-4 w-4 transition-transform ${active ? "translate-x-0.5 text-primary" : ""}`}
                />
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
              <VerifySection
                title={VERIFY_TABS[tab].title}
                link={VERIFY_TABS[tab].link}
                steps={VERIFY_TABS[tab].steps}
                appliedHere={results.filter((r) => r.source === tab && r.status === "applied")}
              />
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
            <p className="text-sm font-semibold">Done. Credentials cleared from session.</p>
            <p className="text-xs text-muted-foreground">
              Re-run any time — StackShield doesn't keep your tokens.
            </p>
          </div>
        </div>
        <button
          onClick={onRestart}
          className="inline-flex items-center gap-2 rounded-xl border border-border/60 bg-background/60 px-4 py-2.5 text-xs font-semibold hover:bg-background"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Run another scan
        </button>
      </div>
    </section>
  );
}

function VerifySection({
  title,
  steps,
  link,
  appliedHere,
}: {
  title: string;
  steps: { title: string; body: string }[];
  link: { label: string; href: string };
  appliedHere: ApplyResult[];
}) {
  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-lg font-semibold tracking-tight">{title}</h3>
        <a
          href={link.href}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 rounded-lg border border-border/60 bg-background/60 px-3 py-1.5 text-xs font-medium hover:bg-background"
        >
          {link.label}
          <ExternalLink className="h-3 w-3" />
        </a>
      </div>

      {appliedHere.length > 0 && (
        <div className="mb-4 rounded-xl border border-primary/30 bg-primary/5 p-4">
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-primary">
            StackShield applied here
          </p>
          <ul className="space-y-1 font-mono text-[12px]">
            {appliedHere.map((r) => (
              <li key={r.findingId} className="text-foreground/85">
                {r.target} → <span className="text-primary">{r.after}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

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
