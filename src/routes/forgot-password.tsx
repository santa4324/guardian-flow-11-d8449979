import { createFileRoute, Link } from "@tanstack/react-router";
import { useState, useRef, useEffect, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";
import { reportAuthFailure } from "@/lib/auth-log";
import { ShieldCheck } from "lucide-react";
import { StackShieldFooter } from "@/components/sentinel/Footer";

const TURNSTILE_SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY ?? "";

declare global {
  interface Window {
    turnstile?: {
      render: (container: string | HTMLElement, options: Record<string, unknown>) => string;
      reset: (widgetId: string) => void;
      getResponse: (widgetId: string) => string | undefined;
    };
  }
}

export const Route = createFileRoute("/forgot-password")({
  head: () => ({
    meta: [
      { title: "Reset password — StackShield" },
      {
        name: "description",
        content: "Reset your StackShield account password via a secure email link.",
      },
      { property: "og:title", content: "Reset password — StackShield" },
      { property: "og:description", content: "Reset your StackShield password via email." },
      { property: "og:url", content: "https://stackshield.org/forgot-password" },
    ],
    links: [{ rel: "canonical", href: "https://stackshield.org/forgot-password" }],
  }),
  component: ForgotPage,
});

function ForgotPage() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const turnstileRef = useRef<HTMLDivElement>(null);
  const turnstileWidgetId = useRef<string | null>(null);

  const onTurnstileSuccess = useCallback((token: string) => {
    if (turnstileRef.current) {
      turnstileRef.current.dataset.turnstileToken = token;
    }
  }, []);

  // Load Turnstile script dynamically — React does not execute <script> tags in JSX
  useEffect(() => {
    if (!TURNSTILE_SITE_KEY) return;
    if (window.turnstile && turnstileRef.current && !turnstileWidgetId.current) {
      turnstileWidgetId.current = window.turnstile.render(turnstileRef.current, {
        sitekey: TURNSTILE_SITE_KEY,
        callback: onTurnstileSuccess,
        theme: "dark",
        "error-callback": () => {
          setError("Security check failed to load. Please refresh and try again.");
        },
      });
      return;
    }
    const script = document.createElement("script");
    script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    script.async = true;
    script.defer = true;
    script.onload = () => {
      if (window.turnstile && turnstileRef.current && !turnstileWidgetId.current) {
        turnstileWidgetId.current = window.turnstile.render(turnstileRef.current, {
          sitekey: TURNSTILE_SITE_KEY,
          callback: onTurnstileSuccess,
          theme: "dark",
          "error-callback": () => {
            setError("Security check failed to load. Please refresh and try again.");
          },
        });
      }
    };
    document.head.appendChild(script);
  }, [onTurnstileSuccess]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (TURNSTILE_SITE_KEY) {
      const token = turnstileRef.current?.dataset?.turnstileToken;
      if (!token) {
        setError("Please complete the security check.");
        return;
      }
    }

    setBusy(true);
    const redirectTo = "https://stackshield.org/reset-password";
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo });
    setBusy(false);
    if (error) {
      reportAuthFailure({
        step: "password_reset_request",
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
          <h1 className="text-2xl font-semibold tracking-tight">Reset password</h1>
          {sent ? (
            <p
              role="status"
              className="mt-3 rounded-md border border-emerald-500/20 bg-emerald-500/5 p-3 text-sm text-emerald-200"
            >
              If an account exists for {email}, we sent a password reset link.
            </p>
          ) : (
            <form onSubmit={onSubmit} className="mt-6 space-y-4">
              <label htmlFor="reset-email" className="sr-only">
                Email address
              </label>
              <input
                id="reset-email"
                type="email"
                required
                placeholder="you@company.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-md border border-white/10 bg-zinc-900/60 px-3 py-2 text-sm text-zinc-100 focus:border-emerald-400/50 focus:outline-none"
              />
              {TURNSTILE_SITE_KEY && (
                <div className="flex justify-center">
                  <div
                    ref={turnstileRef}
                    className="cf-turnstile"
                    data-sitekey={TURNSTILE_SITE_KEY}
                    data-theme="dark"
                  />
                </div>
              )}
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
                {busy ? "Sending…" : "Send reset link"}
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
