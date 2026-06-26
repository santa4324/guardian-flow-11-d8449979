import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { ShieldCheck, KeyRound, ArrowLeft, CheckCircle2, Trash2 } from "lucide-react";
import { getApiKeyStatus, saveApiKey, deleteApiKey } from "@/lib/byok.functions";
import { SentinelFooter } from "@/components/sentinel/Footer";

export const Route = createFileRoute("/_authenticated/settings/api-key")({
  head: () => ({ meta: [{ title: "API Key — Sentinel" }] }),
  component: ApiKeyPage,
});

function ApiKeyPage() {
  const getStatus = useServerFn(getApiKeyStatus);
  const save = useServerFn(saveApiKey);
  const del = useServerFn(deleteApiKey);
  const [status, setStatus] = useState<any>(null);
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  async function refresh() {
    setStatus(await getStatus({}));
  }
  useEffect(() => {
    refresh();
  }, []);

  async function onSave(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const res = await save({ data: { key } });
    setBusy(false);
    if (res.ok) {
      setMsg({ kind: "ok", text: `Saved ${res.provider} key ending …${res.last4}` });
      setKey("");
      refresh();
    } else {
      setMsg({ kind: "err", text: res.error });
    }
  }

  async function onDelete() {
    if (!confirm("Remove your stored API key?")) return;
    await del({});
    setMsg({ kind: "ok", text: "Key removed." });
    refresh();
  }

  return (
    <div className="flex min-h-screen flex-col bg-zinc-950 text-zinc-100">
      <header className="border-b border-white/5 px-6 py-4">
        <div className="mx-auto flex max-w-4xl items-center justify-between">
          <Link to="/scan" className="flex items-center gap-2 text-sm text-zinc-300 hover:text-white">
            <ArrowLeft className="h-4 w-4" /> Back to scan
          </Link>
          <div className="flex items-center gap-2 text-sm text-zinc-300">
            <ShieldCheck className="h-4 w-4 text-emerald-400" /> SENTINEL
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-2xl flex-1 px-6 py-10">
        <h1 className="text-2xl font-semibold tracking-tight">AI Provider API Key</h1>
        <p className="mt-2 text-sm text-zinc-400">
          Sentinel uses <strong>your own</strong> Anthropic or OpenAI key to apply fixes. We never
          include AI costs in any plan, so you're never rate-limited by us. Your key is encrypted
          before storage and never returned to the browser.
        </p>

        <div className="mt-6 rounded-lg border border-white/10 bg-zinc-900/40 p-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm">
              <KeyRound className="h-4 w-4 text-zinc-400" />
              {status?.connected ? (
                <span className="text-emerald-300">
                  Connected · {status.provider} · ends in …{status.last4}
                </span>
              ) : (
                <span className="text-zinc-400">No key connected</span>
              )}
            </div>
            {status?.connected && (
              <button
                onClick={onDelete}
                className="inline-flex items-center gap-1 rounded-md border border-red-500/30 px-2 py-1 text-xs text-red-300 hover:bg-red-500/10"
              >
                <Trash2 className="h-3 w-3" /> Remove
              </button>
            )}
          </div>
        </div>

        <form onSubmit={onSave} className="mt-6 space-y-3">
          <label className="block text-xs font-medium text-zinc-300">
            Paste new key (sk-ant-… or sk-…)
          </label>
          <input
            type="password"
            value={key}
            onChange={(e) => setKey(e.target.value)}
            placeholder="sk-ant-… or sk-…"
            className="w-full rounded-md border border-white/10 bg-zinc-900/60 px-3 py-2 font-mono text-xs text-zinc-100 focus:border-emerald-400/50 focus:outline-none"
            required
          />
          {msg && (
            <div
              className={
                msg.kind === "ok"
                  ? "rounded-md border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200"
                  : "rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-200"
              }
            >
              {msg.kind === "ok" && <CheckCircle2 className="mr-1 inline h-3 w-3" />}
              {msg.text}
            </div>
          )}
          <button
            disabled={busy || !key}
            className="rounded-md bg-emerald-500 px-4 py-2 text-sm font-medium text-emerald-950 hover:bg-emerald-400 disabled:opacity-60"
          >
            {busy ? "Saving…" : "Save key"}
          </button>
        </form>
      </main>
      <SentinelFooter />
    </div>
  );
}
