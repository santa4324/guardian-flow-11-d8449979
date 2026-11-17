import { Link } from "@tanstack/react-router";
import { Sparkles, X } from "lucide-react";

export function UpgradeModal({
  open,
  plan,
  limit,
  onClose,
}: {
  open: boolean;
  plan: string;
  limit: number;
  onClose: () => void;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-xl border border-white/10 bg-zinc-950 p-6 shadow-2xl">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
            <Sparkles className="h-4 w-4 text-emerald-400" /> Project limit reached
          </div>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="text-zinc-400 hover:text-zinc-200"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        <p className="text-sm text-zinc-300">
          You've reached your plan's project limit ({limit} on the <strong>{plan}</strong> plan).
          Upgrade to connect more projects.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <button
            onClick={onClose}
            className="rounded-md border border-white/15 px-3 py-1.5 text-xs text-zinc-200 hover:bg-white/5"
          >
            Not now
          </button>
          <Link
            to="/pricing"
            className="rounded-md bg-emerald-500 px-3 py-1.5 text-xs font-medium text-emerald-950 hover:bg-emerald-400"
          >
            View plans
          </Link>
        </div>
      </div>
    </div>
  );
}
