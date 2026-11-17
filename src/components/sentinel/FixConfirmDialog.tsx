import { useEffect } from "react";
import { AlertTriangle, X } from "lucide-react";
import { Link } from "@tanstack/react-router";

export type FixConfirmDetails = {
  source: "supabase" | "github" | "vercel";
  target: string;
  strategy: string;
  diff: string;
};

export function FixConfirmDialog({
  open,
  details,
  hasApiKey,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  details: FixConfirmDetails | null;
  hasApiKey: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape" && open) onCancel();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onCancel]);

  if (!open || !details) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="w-full max-w-2xl overflow-hidden rounded-xl border border-white/10 bg-zinc-950 shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
            <AlertTriangle className="h-4 w-4 text-amber-400" />
            Confirm fix
          </div>
          <button
            type="button"
            aria-label="Close"
            onClick={onCancel}
            className="text-zinc-400 hover:text-zinc-200"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="space-y-4 px-5 py-5">
          {!hasApiKey ? (
            <div className="rounded-md border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-100">
              <p className="font-semibold">Connect an AI provider to enable fixes.</p>
              <p className="mt-1 text-amber-200/80">
                Connect Ollama Cloud in Settings to enable fixes. You can use a
                free or paid model from any of them — StackShield never includes AI costs in any plan.
              </p>
              <Link
                to="/settings/api-key"
                className="mt-3 inline-block rounded-md border border-amber-300/30 px-3 py-1.5 text-xs text-amber-100 hover:bg-amber-400/10"
              >
                Connect provider
              </Link>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-3 gap-3 text-xs">
                <Meta label="Source" value={details.source} />
                <Meta label="Target" value={details.target} />
                <Meta label="Strategy" value={details.strategy} />
              </div>

              <div>
                <div className="mb-1.5 text-xs font-medium text-zinc-300">Exact change</div>
                <pre className="max-h-[280px] overflow-auto rounded-md border border-white/10 bg-black/60 p-3 font-mono text-[11px] leading-relaxed text-zinc-200">
                  {details.diff}
                </pre>
              </div>

              <p className="text-xs leading-relaxed text-zinc-400">
                StackShield will apply this exact change using your connected API key. Review it
                carefully — you are approving this specific action only.
              </p>
            </>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-white/10 bg-zinc-900/50 px-5 py-3">
          <button
            onClick={onCancel}
            className="rounded-md border border-white/15 px-3 py-1.5 text-xs text-zinc-200 hover:bg-white/5"
          >
            Cancel
          </button>
          <button
            disabled={!hasApiKey}
            onClick={onConfirm}
            className="rounded-md bg-emerald-500 px-3 py-1.5 text-xs font-medium text-emerald-950 hover:bg-emerald-400 disabled:opacity-40"
          >
            Confirm and apply
          </button>
        </div>
      </div>
    </div>
  );
}

function Meta({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border border-white/10 bg-zinc-900/50 px-3 py-2">
      <div className="text-[10px] uppercase tracking-wide text-zinc-400">{label}</div>
      <div className="mt-0.5 truncate font-mono text-[11px] text-zinc-200">{value}</div>
    </div>
  );
}
