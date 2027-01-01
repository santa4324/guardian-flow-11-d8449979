import { createFileRoute, Link, redirect, useRouter } from "@tanstack/react-router";
import { useEffect, useRef, useState, useCallback } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { reportAuthFailure } from "@/lib/auth-log";
import { ShieldCheck } from "lucide-react";
import { StackShieldFooter } from "@/components/sentinel/Footer";
import { safeRedirectPath } from "@/lib/safe-redirect";

function clearSupabaseBrowserSessions() {
  if (typeof window === "undefined") return;
  for (const key of Object.keys(window.localStorage)) {
    if (/^sb-.+-auth-token$/.test(key)) window.localStorage.removeItem(key);
  }
}

/**
 * Cloudflare Turnstile CAPTCHA helper.
 * Site key is public by design and baked into the client bundle.
 */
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

export const Route = createFileRoute("/login")({
  ssr: false,
  validateSearch: (search: Record<string, unknown>): { redirect?: string } => ({
    redirect: typeof search.redirect === "string" && search.redirect.trim() ? search.redirect : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Sign in — StackShield" },
      {
        name: "description",
        content:
          "Sign in to StackShield to run pre-launch security scans on your connected projects.",
      },
      { property: "og:title", content: "Sign in — StackShield" },
      {
        property: "og:description",
        content: "Sign in to StackShield to scan your connected projects.",
      },
      { property: "og:url", content: "https://stackshield.org/login" },
    ],
    links: [{ rel: "canonical", href: "https://stackshield.org/login" }],
  }),
  beforeLoad: async () => {
    if (
      typeof window !== "undefined" &&
      new URLSearchParams(window.location.search).get("session_reset") === "1"
    ) {
      clearSupabaseBrowserSessions();
      await supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
    }
    const { data } = await supabase.auth.getSession();
    if (data.session) {
      const raw = typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("redirect") : null;
      throw redirect({ href: safeRedirectPath(raw) });
    }
  },
  component: LoginPage,
});

function LoginPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const turnstileRef = useRef<HTMLDivElement>(null);
  const turnstileWidgetId = useRef<string | null>(null);

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_IN" && session) {
        window.location.replace(
          safeRedirectPath(new URLSearchParams(window.location.search).get("redirect")),
        );
      }
    });

    return () => data.subscription.unsubscribe();
  }, []);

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

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);

    // Verify Turnstile token if configured
    if (TURNSTILE_SITE_KEY) {
      const token = turnstileRef.current?.dataset?.turnstileToken;
      if (!token) {
        setError("Please complete the security check.");
        return;
      }
    }

    const form = new FormData(e.currentTarget);
    const submittedEmail = String(form.get("email") ?? email).trim();
    const submittedPassword = String(form.get("password") ?? password);

    setEmail(submittedEmail);
    setPassword(submittedPassword);

    if (!submittedEmail || !submittedPassword) {
      setError("Enter your email and password to sign in.");
      return;
    }

    setBusy(true);
    const { data, error: signInError } = await supabase.auth.signInWithPassword({
      email: submittedEmail,
      password: submittedPassword,
    });
    if (signInError || !data.session) {
      setBusy(false);
      reportAuthFailure({
        step: "sign_in",
        message: signInError?.message ?? "No session returned from signInWithPassword",
        code: (signInError as { code?: string } | null)?.code,
        status: signInError?.status,
        email: submittedEmail,
      });
      setError(
        signInError?.message.toLowerCase().includes("confirm")
          ? "Please confirm your email first — check your inbox for the verification link."
          : (signInError?.message ?? "Sign in failed. Please try again."),
      );
      return;
    }

    // Ensure the session is readable from storage before handing off to the
    // protected dashboard route. This makes manual entry and browser autofill
    // behave the same way as clicking Sign in with an existing session.
    await supabase.auth.setSession({
      access_token: data.session.access_token,
      refresh_token: data.session.refresh_token,
    });

    await queryClient.cancelQueries();
    queryClient.clear();

    await router.invalidate();
    window.location.replace(
      safeRedirectPath(new URLSearchParams(window.location.search).get("redirect")),
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-zinc-950 text-zinc-100">
      <main className="flex flex-1 items-center justify-center px-6 py-16">
        <div className="w-full max-w-sm">
          <Link to="/" className="mb-8 flex items-center justify-center gap-2 text-zinc-200">
            <ShieldCheck className="h-5 w-5 text-emerald-400" />
            <span className="text-sm font-semibold tracking-wide">STACKSHIELD</span>
          </Link>
          <h1 className="text-2xl font-semibold tracking-tight">Sign in</h1>
          <p className="mt-1 text-sm text-zinc-400">Welcome back.</p>

          <form onSubmit={onSubmit} className="mt-6 space-y-4">
            <Field label="Email">
              <input
                type="email"
                name="email"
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
                name="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={inputCls}
              />
            </Field>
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
            <p className="sr-only" role="status">
              {busy ? "Signing in…" : ""}
            </p>
            <button
              disabled={busy}
              aria-busy={busy}
              className="w-full rounded-md bg-emerald-500 px-4 py-2 text-sm font-medium text-emerald-950 hover:bg-emerald-400 disabled:opacity-60"
            >
              {busy ? "Signing in…" : "Sign in"}
            </button>
          </form>

          <div className="mt-4 flex items-center justify-between text-xs text-zinc-400">
            <Link to="/forgot-password" className="hover:text-zinc-200">
              Forgot password?
            </Link>
            <Link to="/signup" className="hover:text-zinc-200">
              Create account
            </Link>
          </div>
        </div>
      </main>
      <StackShieldFooter />
    </div>
  );
}

const inputCls =
  "w-full rounded-md border border-white/10 bg-zinc-900/60 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-400 focus:border-emerald-400/50 focus:outline-none";

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-medium text-zinc-300">{label}</span>
      {children}
    </label>
  );
}
