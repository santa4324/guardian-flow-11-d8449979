import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  ShieldCheck,
  KeyRound,
  ArrowLeft,
  CheckCircle2,
  Trash2,
  Loader2,
  ExternalLink,
} from "lucide-react";
import {
  getApiKeyStatus,
  saveApiKey,
  deleteApiKey,
  validateAndListModels,
  listMyModels,
  type AiProvider,
  type ModelOption,
  type ApiKeySlot,
} from "@/lib/byok.functions";
import { StackShieldFooter } from "@/components/sentinel/Footer";

export const Route = createFileRoute("/_authenticated/settings/api-key")({
  head: () => ({ meta: [{ title: "AI Provider — StackShield" }] }),
  component: ApiKeyPage,
});

const PROVIDERS: { id: AiProvider; label: string; help: string; getUrl: string }[] = [
  {
    id: "ollama",
    label: "Ollama Cloud",
    help: "Paste your Ollama Cloud API key. Get one at ollama.com — free and sufficient for security fix generation.",
    getUrl: "https://ollama.com/settings/keys",
  },
];

function ProviderLabel({ p }: { p: AiProvider }) {
  return <>{PROVIDERS.find((x) => x.id === p)?.label ?? p}</>;
}

function TierBadge({ tier }: { tier: ModelOption["tier"] }) {
  const map = {
    free: "border-emerald-500/30 bg-emerald-500/10 text-emerald-300",
    paid: "border-sky-500/30 bg-sky-500/10 text-sky-300",
    cloud: "border-violet-500/30 bg-violet-500/10 text-violet-300",
  } as const;
  const label = tier === "free" ? "Free" : tier === "paid" ? "Paid" : "Cloud";
  return (
    <span className={`rounded-md border px-1.5 py-0.5 text-[10px] uppercase tracking-wide ${map[tier]}`}>
      {label}
    </span>
  );
}

function ApiKeyPage() {
  const getStatus = useServerFn(getApiKeyStatus);
  const validate = useServerFn(validateAndListModels);
  const save = useServerFn(saveApiKey);
  const del = useServerFn(deleteApiKey);
  const listMine = useServerFn(listMyModels);

  const [status, setStatus] = useState<any>(null);
  const [provider, setProvider] = useState<AiProvider>("ollama");
  const [slot, setSlot] = useState<ApiKeySlot>("fixes");
  const [key, setKey] = useState("");
  const [models, setModels] = useState<ModelOption[] | null>(null);
  const [selectedModel, setSelectedModel] = useState<string>("");
  const [validating, setValidating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  async function refresh() {
    const s = await getStatus({ data: { slot } });
    setStatus(s);
    if (s.connected) {
      setProvider(s.provider as AiProvider);
      setSelectedModel(s.model ?? "");
    }
  }
  useEffect(() => {
    refresh();
  }, [slot]);

  async function onValidate(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    setModels(null);
    setValidating(true);
    try {
      const res = await validate({ data: { provider, key } });
      if (!res.ok) {
        setMsg({ kind: "err", text: res.error });
        return;
      }
      setModels(res.models);
      setSelectedModel(res.models[0]?.id ?? "");
    } catch (err: any) {
      setMsg({
        kind: "err",
        text: err?.message || "Validation failed. Please try again.",
      });
    } finally {
      setValidating(false);
    }
  }

  async function onSave() {
    if (!selectedModel) return;
    setSaving(true);
    setMsg(null);
    try {
      const res = await save({ data: { provider, key, model: selectedModel, slot } });
      if (!res.ok) {
        setMsg({ kind: "err", text: res.error });
        return;
      }
      setMsg({
        kind: "ok",
        text: `Connected ${res.provider} · model ${res.model} · key ends in …${res.last4}`,
      });
      setKey("");
      setModels(null);
      refresh();
    } catch (err: any) {
      setMsg({ kind: "err", text: err?.message || "Save failed. Please try again." });
    } finally {
      setSaving(false);
    }
  }

  async function onLoadModelsForCurrent() {
    setValidating(true);
    setMsg(null);
    try {
      const res = await listMine({ data: { slot } });
      if (!res.ok) {
        setMsg({ kind: "err", text: res.error });
        return;
      }
      setModels(res.models);
    } catch (err: any) {
      setMsg({ kind: "err", text: err?.message || "Could not load models." });
    } finally {
      setValidating(false);
    }
  }

  async function onSwitchModel() {
    if (!selectedModel) return;
    setSaving(true);
    // Re-use save path requires the key; instead call setActiveModel via save with no key isn't allowed.
    // Easiest: call the lightweight setActiveModel server fn directly.
    const { setActiveModel } = await import("@/lib/byok.functions");
    const fn = setActiveModel as unknown as (a: { data: { model: string; slot: ApiKeySlot } }) => Promise<any>;
    const res = await fn({ data: { model: selectedModel, slot } });
    setSaving(false);
    if (res?.ok) {
      setMsg({ kind: "ok", text: `Active model updated to ${selectedModel}` });
      refresh();
    } else {
      setMsg({ kind: "err", text: res?.error || "Failed to update model." });
    }
  }

  async function onDelete() {
    if (!confirm("Disconnect your AI provider?")) return;
    await del({ data: { slot } });
    setMsg({ kind: "ok", text: "Provider disconnected." });
    setKey("");
    setModels(null);
    setSelectedModel("");
    refresh();
  }

  const meta = PROVIDERS.find((p) => p.id === provider)!;

  return (
    <div className="flex min-h-screen flex-col bg-zinc-950 text-zinc-100">
      <header className="border-b border-white/5 px-6 py-4">
        <div className="mx-auto flex max-w-4xl items-center justify-between">
          <Link to="/scan" className="flex items-center gap-2 text-sm text-zinc-300 hover:text-white">
            <ArrowLeft className="h-4 w-4" /> Back to scan
          </Link>
          <div className="flex items-center gap-2 text-sm text-zinc-300">
            <ShieldCheck className="h-4 w-4 text-emerald-400" /> STACKSHIELD
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-2xl flex-1 px-6 py-10">
        <h1 className="text-2xl font-semibold tracking-tight">AI Provider</h1>
        <p className="mt-2 text-sm text-zinc-400">
          StackShield uses <strong>your own</strong> AI provider key to generate fixes. We never include
          AI costs in any plan. Your key is encrypted before storage and never returned to the
          browser.
        </p>

        <div className="mt-6 flex gap-2 rounded-lg border border-white/10 bg-zinc-900/40 p-1">
          {(["fixes", "chatbot_agent"] as const).map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => {
                setSlot(value);
                setKey("");
                setModels(null);
                setMsg(null);
              }}
              className={`flex-1 rounded-md px-3 py-2 text-xs ${slot === value ? "bg-emerald-500 text-emerald-950" : "text-zinc-400 hover:bg-white/5"}`}
            >
              {value === "fixes" ? "Primary · scans & fixes" : "Chatbot · optional key"}
            </button>
          ))}
        </div>
        <p className="mt-2 text-xs text-zinc-400">
          {slot === "fixes"
            ? "Used for approved security fixes and existing AI remediation features."
            : "This is a separate, optional Ollama account for the chatbot and visual shield agent, so those conversations do not use the key reserved for security fixes. If you leave it empty, those features use your Security fixes key instead."}
        </p>

        {/* Current connection */}
        <div className="mt-6 rounded-lg border border-white/10 bg-zinc-900/40 p-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm">
              <KeyRound className="h-4 w-4 text-zinc-400" />
              {status?.connected ? (
                <span className="text-emerald-300">
                  Connected · <ProviderLabel p={status.provider} /> · model{" "}
                  <span className="font-mono">{status.model ?? "—"}</span> · …{status.last4}
                </span>
              ) : (
                <span className="text-zinc-400">No provider connected</span>
              )}
            </div>
            {status?.connected && (
              <div className="flex gap-2">
                <button
                  onClick={onLoadModelsForCurrent}
                  className="inline-flex items-center gap-1 rounded-md border border-white/15 px-2 py-1 text-xs text-zinc-200 hover:bg-white/5"
                >
                  Change model
                </button>
                <button
                  onClick={onDelete}
                  className="inline-flex items-center gap-1 rounded-md border border-red-500/30 px-2 py-1 text-xs text-red-300 hover:bg-red-500/10"
                >
                  <Trash2 className="h-3 w-3" /> Disconnect
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Provider + key form */}
        <form onSubmit={onValidate} className="mt-6 space-y-3">
          <label className="block text-xs font-medium text-zinc-300">Provider</label>
          <select
            value={provider}
            onChange={(e) => {
              setProvider(e.target.value as AiProvider);
              setModels(null);
              setMsg(null);
            }}
            className="w-full rounded-md border border-white/10 bg-zinc-900/60 px-3 py-2 text-sm text-zinc-100 focus:border-emerald-400/50 focus:outline-none"
          >
            {PROVIDERS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>

          <label className="block text-xs font-medium text-zinc-300">
            {meta.label} API key
          </label>
          <input
            type="password"
            value={key}
            onChange={(e) => setKey(e.target.value)}
            placeholder="Paste your API key"
            className="w-full rounded-md border border-white/10 bg-zinc-900/60 px-3 py-2 font-mono text-xs text-zinc-100 focus:border-emerald-400/50 focus:outline-none"
            required={!status?.connected || !models}
          />
          <p className="text-xs text-zinc-400">
            {meta.help}{" "}
            <a
              href={meta.getUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-emerald-300 hover:underline"
            >
              Open <ExternalLink className="h-3 w-3" />
            </a>
          </p>

          <button
            type="submit"
            disabled={validating || !key}
            className="inline-flex items-center gap-2 rounded-md bg-emerald-500 px-4 py-2 text-sm font-medium text-emerald-950 hover:bg-emerald-400 disabled:opacity-60"
          >
            {validating && <Loader2 className="h-3 w-3 animate-spin" />}
            {validating ? "Validating…" : "Validate & list models"}
          </button>
        </form>

        {/* Model picker */}
        {models && models.length > 0 && (
          <div className="mt-6 space-y-3 rounded-lg border border-white/10 bg-zinc-900/40 p-5">
            <label className="block text-xs font-medium text-zinc-300">Choose active model</label>
            <select
              value={selectedModel}
              onChange={(e) => setSelectedModel(e.target.value)}
              className="w-full rounded-md border border-white/10 bg-zinc-900/60 px-3 py-2 text-sm text-zinc-100 focus:border-emerald-400/50 focus:outline-none"
            >
              {models.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} {m.tier === "free" ? "· Free" : m.tier === "paid" ? "· Paid" : "· Cloud"}
                  {m.context ? ` · ${Math.round(m.context / 1000)}K ctx` : ""}
                </option>
              ))}
            </select>

            <div className="max-h-48 overflow-auto rounded-md border border-white/5 bg-black/30 p-2 text-xs">
              {models.slice(0, 50).map((m) => (
                <button
                  type="button"
                  key={m.id}
                  onClick={() => setSelectedModel(m.id)}
                  className={`flex w-full items-center justify-between rounded px-2 py-1 text-left hover:bg-white/5 ${
                    m.id === selectedModel ? "bg-emerald-500/10 ring-1 ring-emerald-500/40" : ""
                  }`}
                >
                  <span className="truncate font-mono text-[11px] text-zinc-200">{m.id}</span>
                  <TierBadge tier={m.tier} />
                </button>
              ))}

              {models.length > 50 && (
                <div className="px-2 py-1 text-[11px] text-zinc-400">
                  {models.length - 50} more available in the dropdown above…
                </div>
              )}
            </div>

            <p className="text-[11px] text-zinc-400">
              Paid models are generally more reliable and accurate for generating fixes. Free models
              may be slower, rate-limited, or occasionally unavailable.
            </p>

            <div className="flex gap-2">
              {key ? (
                <button
                  onClick={onSave}
                  disabled={saving || !selectedModel}
                  className="inline-flex items-center gap-2 rounded-md bg-emerald-500 px-4 py-2 text-sm font-medium text-emerald-950 hover:bg-emerald-400 disabled:opacity-60"
                >
                  {saving && <Loader2 className="h-3 w-3 animate-spin" />}
                  {saving ? "Saving…" : "Save provider & model"}
                </button>
              ) : (
                <button
                  onClick={onSwitchModel}
                  disabled={saving || !selectedModel}
                  className="inline-flex items-center gap-2 rounded-md bg-emerald-500 px-4 py-2 text-sm font-medium text-emerald-950 hover:bg-emerald-400 disabled:opacity-60"
                >
                  {saving && <Loader2 className="h-3 w-3 animate-spin" />}
                  Use this model
                </button>
              )}
            </div>
          </div>
        )}

        {msg && (
          <div
            role={msg.kind === "ok" ? "status" : "alert"}
            className={
              "mt-4 rounded-md border px-3 py-2 text-xs " +
              (msg.kind === "ok"
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
                : "border-red-500/30 bg-red-500/10 text-red-200")
            }
          >
            {msg.kind === "ok" && <CheckCircle2 className="mr-1 inline h-3 w-3" />}
            {msg.text}
          </div>
        )}
      </main>
      <StackShieldFooter />
    </div>
  );
}
