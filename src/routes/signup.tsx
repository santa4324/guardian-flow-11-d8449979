import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { reportAuthFailure } from "@/lib/auth-log";
import { ShieldCheck, CheckCircle2 } from "lucide-react";
import { StackShieldFooter } from "@/components/sentinel/Footer";

export const Route = createFileRoute("/signup")({
  head: () => ({
    meta: [
      { title: "Create account — StackShield" },
      {
        name: "description",
        content:
          "Create a StackShield account to run pre-launch security scans on your Supabase, GitHub, and Vercel projects.",
      },
      { property: "og:title", content: "Create account — StackShield" },
      {
        property: "og:description",
        content: "Sign up for StackShield to scan your vibe-coded apps before you ship.",
      },
      { property: "og:url", content: "https://stackshield.org/signup" },
    ],
    links: [{ rel: "canonical", href: "https://stackshield.org/signup" }],
  }),
  beforeLoad: async () => {
    const { data } = await supabase.auth.getSession();
    if (data.session) throw redirect({ to: "/scan" });
  },
  component: SignupPage,
});

function SignupPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    const emailRedirectTo = "https://stackshield.org/login";
    const { error } = await supabase.auth.signUp({
      email,
      password,
      options: { emailRedirectTo },
    });
    setBusy(false);
    if (error) {
      reportAuthFailure({
        step: "sign_up",
        message: error.message,
        code: (error as { code?: string }).code,
        status: error.status,
        email,
      });
      return setError(error.message);
    }
    setSent(true);
  }

  return (
    <div className="flex min-h-screen flex-col bg-zinc-950 text-zinc-100">
      <main className="flex flex-1 items-center justify-center px-6 py-16">
        <div className="w-full max-w-sm">
          <Link to="/" className="mb-8 flex items-center justify-center gap-2 text-zinc-200">
            <ShieldCheck className="h-5 w-5 text-emerald-400" />
            <span className="text-sm font-semibold tracking-wide">STACKSHIELD</span>
          </Link>

          {sent ? (
            <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/5 p-5 text-sm text-emerald-100">
              <CheckCircle2 className="h-5 w-5 text-emerald-400" />
              <h2 className="mt-2 text-base font-semibold">Check your email</h2>
              <p className="mt-1 text-emerald-200/80">
                We sent a verification link to <strong>{email}</strong>. Click it to activate your
                account, then sign in.
              </p>
              <Link
                to="/login"
                className="mt-4 inline-block rounded-md border border-emerald-400/30 px-3 py-1.5 text-xs text-emerald-200 hover:bg-emerald-400/10"
              >
                Go to sign in
              </Link>
            </div>
          ) : (
            <>
              <h1 className="text-2xl font-semibold tracking-tight">Create your account</h1>
              <p className="mt-1 text-sm text-zinc-400">
                Email verification required before first sign in.
              </p>
              <form onSubmit={onSubmit} className="mt-6 space-y-4">
                <Field label="Email">
                  <input
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className={inputCls}
                  />
                </Field>
                <Field label="Password">
                  <input
                    type="password"
                    required
                    minLength={8}
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className={inputCls}
                  />
                  <span className="mt-1 block text-[11px] text-zinc-500">
                    Minimum 8 characters. We check against known leaked passwords.
                  </span>
                </Field>
                {error && (
                  <div className="rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
                    {error}
                  </div>
                )}
                <button
                  disabled={busy}
                  className="w-full rounded-md bg-emerald-500 px-4 py-2 text-sm font-medium text-emerald-950 hover:bg-emerald-400 disabled:opacity-60"
                >
                  {busy ? "Creating account…" : "Create account"}
                </button>
                <p className="text-center text-[11px] text-zinc-500">
                  By creating an account you agree to our{" "}
                  <Link to="/terms" className="underline hover:text-zinc-300">
                    Terms
                  </Link>{" "}
                  and{" "}
                  <Link to="/privacy" className="underline hover:text-zinc-300">
                    Privacy Policy
                  </Link>
                  .
                </p>
              </form>
              <div className="mt-4 text-center text-xs text-zinc-400">
                Already have an account?{" "}
                <Link to="/login" className="text-zinc-200 hover:underline">
                  Sign in
                </Link>
              </div>
            </>
          )}
        </div>
      </main>
      <StackShieldFooter />
    </div>
  );
}

const inputCls =
  "w-full rounded-md border border-white/10 bg-zinc-900/60 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-emerald-400/50 focus:outline-none";

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-medium text-zinc-300">{label}</span>
      {children}
    </label>
  );
}
