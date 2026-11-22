import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { reportAuthFailure } from "@/lib/auth-log";
import { ShieldCheck } from "lucide-react";
import { StackShieldFooter } from "@/components/sentinel/Footer";
import { PASSWORD_REQUIREMENTS, passwordMeetsRequirements } from "@/lib/password-policy";

export const Route = createFileRoute("/reset-password")({
  head: () => ({
    meta: [
      { title: "Set a new password — StackShield" },
      {
        name: "description",
        content: "Choose a new password for your StackShield account using your secure reset link.",
      },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "Set a new password — StackShield" },
      {
        property: "og:description",
        content: "Choose a new password for your StackShield account.",
      },
      { property: "og:url", content: "https://stackshield.org/reset-password" },
    ],
    links: [{ rel: "canonical", href: "https://stackshield.org/reset-password" }],
  }),
  component: ResetPasswordPage,
});

type Phase = "checking" | "ready" | "invalid" | "done";

function ResetPasswordPage() {
  const navigate = useNavigate();
  const [phase, setPhase] = useState<Phase>("checking");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The recovery link lands here with tokens in the URL hash. The Supabase
  // client parses that hash and emits PASSWORD_RECOVERY / SIGNED_IN, which
  // gives us a short-lived recovery session that can call updateUser().
  useEffect(() => {
    let settled = false;

    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY" || (session && !settled)) {
        settled = true;
        setPhase("ready");
      }
    });

    supabase.auth.getSession().then(({ data }) => {
      if (data.session) {
        settled = true;
        setPhase("ready");
      } else {
        // Give the client a moment to consume the hash before giving up.
        setTimeout(() => {
          if (!settled) setPhase("invalid");
        }, 2500);
      }
    });

    return () => sub.subscription.unsubscribe();
  }, []);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!passwordMeetsRequirements(password)) {
      return setError(PASSWORD_REQUIREMENTS);
    }
    if (password !== confirm) {
      return setError("Passwords don't match.");
    }
    setBusy(true);
    const { error: updateError } = await supabase.auth.updateUser({ password });
    if (updateError) {
      setBusy(false);
      reportAuthFailure({
        step: "password_reset_complete",
        message: updateError.message,
        code: (updateError as { code?: string }).code,
        status: updateError.status,
      });
      return setError(updateError.message);
    }
    // Drop the recovery session so the user must sign in with the new password.
    await supabase.auth.signOut();
    setBusy(false);
    setPhase("done");
    setTimeout(() => navigate({ to: "/login", replace: true }), 1800);
  }

  return (
    <div className="flex min-h-screen flex-col bg-zinc-950 text-zinc-100">
      <main className="flex flex-1 items-center justify-center px-6 py-16">
        <div className="w-full max-w-sm">
          <Link to="/" className="mb-8 flex items-center justify-center gap-2 text-zinc-200">
            <ShieldCheck className="h-5 w-5 text-emerald-400" />
            <span className="text-sm font-semibold tracking-wide">STACKSHIELD</span>
          </Link>
          <h1 className="text-2xl font-semibold tracking-tight">Set a new password</h1>

          {phase === "checking" && (
            <p className="mt-4 text-sm text-zinc-400">Verifying your reset link…</p>
          )}

          {phase === "invalid" && (
            <div className="mt-4 space-y-4">
              <p className="rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300">
                This reset link is invalid or has expired. Request a new one to continue.
              </p>
              <Link
                to="/forgot-password"
                className="block w-full rounded-md bg-emerald-500 px-4 py-2 text-center text-sm font-medium text-emerald-950 hover:bg-emerald-400"
              >
                Request a new link
              </Link>
            </div>
          )}

          {phase === "done" && (
            <p
              role="status"
              className="mt-4 rounded-md border border-emerald-500/20 bg-emerald-500/5 p-3 text-sm text-emerald-200"
            >
              Password updated. Your old password no longer works — redirecting you to sign in…
            </p>
          )}

          {phase === "ready" && (
            <form onSubmit={onSubmit} className="mt-6 space-y-4">
              <label htmlFor="new-password" className="sr-only">
                New password
              </label>
              <input
                id="new-password"
                type="password"
                required
                autoComplete="new-password"
                placeholder="New password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-md border border-white/10 bg-zinc-900/60 px-3 py-2 text-sm text-zinc-100 focus:border-emerald-400/50 focus:outline-none"
              />
              <label htmlFor="confirm-password" className="sr-only">
                Confirm new password
              </label>
              <input
                id="confirm-password"
                type="password"
                required
                autoComplete="new-password"
                placeholder="Confirm new password"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                className="w-full rounded-md border border-white/10 bg-zinc-900/60 px-3 py-2 text-sm text-zinc-100 focus:border-emerald-400/50 focus:outline-none"
              />
              {error && (
                <div
                  role="alert"
                  className="rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300"
                >
                  {error}
                </div>
              )}
              <button
                disabled={busy}
                aria-busy={busy}
                className="w-full rounded-md bg-emerald-500 px-4 py-2 text-sm font-medium text-emerald-950 hover:bg-emerald-400 disabled:opacity-60"
              >
                {busy ? "Updating…" : "Update password"}
              </button>
              <Link
                to="/login"
                className="block text-center text-xs text-zinc-400 hover:text-zinc-200"
              >
                Back to sign in
              </Link>
            </form>
          )}
        </div>
      </main>
      <StackShieldFooter />
    </div>
  );
}
