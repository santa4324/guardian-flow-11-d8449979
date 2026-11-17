import { ShieldCheck } from "lucide-react";

export function MaintenancePage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-zinc-950 px-6 text-center text-zinc-100">
      <div className="flex items-center gap-2 text-sm font-semibold tracking-wide text-zinc-300">
        <ShieldCheck className="h-5 w-5 text-emerald-400" /> STACKSHIELD
      </div>
      <h1 className="mt-6 text-2xl font-semibold tracking-tight sm:text-3xl">
        We are temporarily unavailable
      </h1>
      <p className="mt-3 max-w-md text-sm text-zinc-400">
        StackShield is offline for maintenance right now. Please check back soon.
      </p>
      <p className="mt-6 text-xs text-zinc-400">
        Need help? <a href="mailto:contact@stackshield.org" className="hover:text-zinc-300">contact@stackshield.org</a>
      </p>
    </div>
  );
}
