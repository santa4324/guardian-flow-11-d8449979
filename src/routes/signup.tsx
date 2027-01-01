import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { useState, useRef, useCallback, useEffect } from "react";
import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { reportAuthFailure } from "@/lib/auth-log";
import { getSignupCapacity, isSignupCapError, joinWaitlist } from "@/lib/signup.functions";
import { ShieldCheck, CheckCircle2, Users } from "lucide-react";
import { StackShieldFooter } from "@/components/sentinel/Footer";
import { PASSWORD_REQUIREMENTS, passwordMeetsRequirements } from "@/lib/password-policy";
import { safeRedirectPath } from "@/lib/safe-redirect";

/**
 * Cloudflare Turnstile CAPTCHA helper.
 * Renders a hidden widget that verifies the user is human.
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

const capacityQuery = queryOptions({
  queryKey: ["signup-capacity"],
  queryFn: () => getSignupCapacity(),
  staleTime: 30_000,
});

export const Route = createFileRoute("/signup")({
  validateSearch: (search: Record<string, unknown>): { redirect?: string } => ({
    redirect: typeof search.redirect === "string" && search.redirect.trim() ? search.redirect : undefined,
  }),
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
    if (data.session) {
      const raw = typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("redirect") : null;
      throw redirect({ href: safeRedirectPath(raw) });
    }
  },
  loader: ({ context }) => context.queryClient.ensureQueryData(capacityQuery),
  component: SignupPage,
});

function SignupPage() {
  const { data: capacity } = useSuspenseQuery(capacityQuery);
  const search = Route.useSearch();
  const redirectParam = search.redirect ?? null;
  const loginHref = redirectParam
    ? `/login?redirect=${encodeURIComponent(redirectParam)}`
    : "/login";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [capBlocked, setCapBlocked] = useState(false);
  // Explicit, affirmative acceptance of the legal terms. Required before the
  // account is created, so consent is obtained rather than implied by signing up.
  const [agreed, setAgreed] = useState(false);
  // Age self-certification. The Privacy Policy states the Service is not for
  // under-18s, so the account cannot be created without this affirmation. No
  // date of birth is collected or stored.
  const [ofAge, setOfAge] = useState(false);
  const turnstileRef = useRef<HTMLDivElement>(null);
  const turnstileWidgetId = useRef<string | null>(null);
  const isFull = capacity.full || capBlocked;

  const onTurnstileSuccess = useCallback((token: string) => {
    // Store token for submission — Turnstile verified the user is human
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

    if (!agreed) {
      setError("Please accept the Terms of Service and Privacy Policy to create an account.");
      return;
    }

    if (!ofAge) {
      setError("You must confirm that you are at least 18 years old to create an account.");
      return;
    }

    if (!passwordMeetsRequirements(password)) {
      setError(PASSWORD_REQUIREMENTS);
      return;
    }

    // Verify Turnstile token if configured
    if (TURNSTILE_SITE_KEY) {
      const token = turnstileRef.current?.dataset?.turnstileToken;
      if (!token) {
        setError("Please complete the security check.");
        return;
      }
    }

    setBusy(true);
    const emailRedirectTo = `https://stackshield.org/login?redirect=${encodeURIComponent(
      safeRedirectPath(redirectParam),
    )}`;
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
      // The database cap rejected the insert (someone reached the form before
      // the cap closed, or bypassed the UI entirely).
      if (isSignupCapError(error.message)) {
        setCapBlocked(true);
        return setError(null);
      }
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

          {isFull ? (
            <WaitlistPanel cap={capacity.cap} initialEmail={email} />
          ) : sent ? (
            <div
              role="status"
              className="rounded-lg border border-emerald-500/20 bg-emerald-500/5 p-5 text-sm text-emerald-100"
            >
              <CheckCircle2 className="h-5 w-5 text-emerald-400" />
              <h2 className="mt-2 text-base font-semibold">Check your email</h2>
              <p className="mt-1 text-emerald-200/80">
                We sent a verification link to <strong>{email}</strong>. Click it to activate your
                account, then sign in.
              </p>
              <a
                href={loginHref}
                className="mt-4 inline-block rounded-md border border-emerald-400/30 px-3 py-1.5 text-xs text-emerald-200 hover:bg-emerald-400/10"
              >
                Go to sign in
              </a>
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
                  <span className="mt-1 block text-[11px] text-zinc-400">
                    {PASSWORD_REQUIREMENTS} We also check against known leaked passwords.
                  </span>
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
                <label className="flex items-start gap-2 text-[11px] leading-relaxed text-zinc-300">
                  <input
                    type="checkbox"
                    checked={agreed}
                    onChange={(e) => setAgreed(e.target.checked)}
                    className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 accent-emerald-500"
                  />
                  <span>
                    I have read and agree to the{" "}
                    <Link
                      to="/terms"
                      target="_blank"
                      rel="noreferrer"
                      className="underline hover:text-zinc-100"
                    >
                      Terms of Service
                    </Link>{" "}
                    and{" "}
                    <Link
                      to="/privacy"
                      target="_blank"
                      rel="noreferrer"
                      className="underline hover:text-zinc-100"
                    >
                      Privacy Policy
                    </Link>
                    , including the billing and plan-change terms for paid plans (Terms, Section
                    10).
                  </span>
                </label>
                <label className="flex items-start gap-2 text-[11px] leading-relaxed text-zinc-300">
                  <input
                    type="checkbox"
                    checked={ofAge}
                    onChange={(e) => setOfAge(e.target.checked)}
                    className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 accent-emerald-500"
                  />
                  <span>I am at least 18 years old.</span>
                </label>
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
                  {busy ? "Creating account…" : "Create account"}
                </button>
                <p className="text-center text-[11px] text-zinc-400">
                  You must accept the terms and confirm your age before your account can be created.
                </p>
              </form>
              <div className="mt-4 text-center text-xs text-zinc-400">
                Already have an account?{" "}
                <Link to="/login" className="underline text-zinc-200 hover:text-zinc-100">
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
  "w-full rounded-md border border-white/10 bg-zinc-900/60 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-400 focus:border-emerald-400/50 focus:outline-none";

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-medium text-zinc-300">{label}</span>
      {children}
    </label>
  );
}

function WaitlistPanel({ cap, initialEmail }: { cap: number; initialEmail: string }) {
  const [email, setEmail] = useState(initialEmail);
  const [busy, setBusy] = useState(false);
  const [joined, setJoined] = useState(false);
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
    const res = await joinWaitlist({ data: { email, source: "signup_page" } }).catch(() => null);
    setBusy(false);
    if (!res?.ok) return setError(res?.error ?? "Could not save your email. Please try again.");
    setJoined(true);
  }

  if (joined) {
    return (
      <div
        role="status"
        className="rounded-lg border border-emerald-500/20 bg-emerald-500/5 p-5 text-sm text-emerald-100"
      >
        <CheckCircle2 className="h-5 w-5 text-emerald-400" />
        <h2 className="mt-2 text-base font-semibold">You&apos;re on the list</h2>
        <p className="mt-1 text-emerald-200/80">
          We&apos;ll email <strong>{email}</strong> as soon as a spot opens up.
        </p>
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-amber-500/20 bg-amber-500/5 p-5">
      <Users className="h-5 w-5 text-amber-400" />
      <h1 className="mt-2 text-xl font-semibold tracking-tight text-amber-50">Beta is full</h1>
      <p className="mt-1 text-sm text-amber-200/80">
        All {cap} beta spots are taken, so new accounts are closed for now. Leave your email and
        we&apos;ll let you know the moment a spot opens.
      </p>
      <form onSubmit={onSubmit} className="mt-5 space-y-3">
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
          className="w-full rounded-md bg-amber-400 px-4 py-2 text-sm font-medium text-amber-950 hover:bg-amber-300 disabled:opacity-60"
        >
          {busy ? "Adding you…" : "Join the waitlist"}
        </button>
      </form>
      <div className="mt-4 text-center text-xs text-amber-200/70">
        Already have an account?{" "}
        <Link to="/login" className="text-amber-100 hover:underline">
          Sign in
        </Link>
      </div>
    </div>
  );
}
