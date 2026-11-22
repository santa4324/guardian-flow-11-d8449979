import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  ArrowLeft,
  ShieldCheck,
  User as UserIcon,
  Mail,
  Lock,
  LogOut,
  Trash2,
  Loader2,
  CheckCircle2,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { getAccount, updateProfile, deleteMyAccount } from "@/lib/account.functions";
import { StackShieldFooter } from "@/components/sentinel/Footer";
import { PASSWORD_REQUIREMENTS, passwordMeetsRequirements } from "@/lib/password-policy";

export const Route = createFileRoute("/_authenticated/settings/account")({
  head: () => ({ meta: [{ title: "Account Settings — StackShield" }] }),
  component: AccountSettingsPage,
});

type Msg = { kind: "ok" | "err"; text: string } | null;

function AccountSettingsPage() {
  const load = useServerFn(getAccount);
  const save = useServerFn(updateProfile);
  const del = useServerFn(deleteMyAccount);
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [loading, setLoading] = useState(true);
  const [account, setAccount] = useState<any>(null);

  const [username, setUsername] = useState("");
  const [fullName, setFullName] = useState("");
  const [brand, setBrand] = useState("");
  const [profileMsg, setProfileMsg] = useState<Msg>(null);
  const [savingProfile, setSavingProfile] = useState(false);

  const [newEmail, setNewEmail] = useState("");
  const [emailMsg, setEmailMsg] = useState<Msg>(null);
  const [savingEmail, setSavingEmail] = useState(false);

  const [currentPw, setCurrentPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [confirmPw, setConfirmPw] = useState("");
  const [pwMsg, setPwMsg] = useState<Msg>(null);
  const [savingPw, setSavingPw] = useState(false);

  const [confirmDelete, setConfirmDelete] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [deleteMsg, setDeleteMsg] = useState<Msg>(null);

  async function refresh() {
    setLoading(true);
    const a = await load({});
    setAccount(a);
    setUsername(a.username ?? "");
    setFullName(a.full_name ?? "");
    setBrand(a.report_brand_name ?? "");
    setLoading(false);
  }
  useEffect(() => {
    refresh();
  }, []);

  async function onSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setProfileMsg(null);

    const trimmedUsername = username.trim();
    if (trimmedUsername && !/^[a-zA-Z0-9_.-]{3,32}$/.test(trimmedUsername)) {
      setProfileMsg({
        kind: "err",
        text: "Username must be 3–32 characters using only letters, numbers, and . _ -",
      });
      return;
    }
    if (fullName.trim().length > 80) {
      setProfileMsg({ kind: "err", text: "Full name must be 80 characters or fewer." });
      return;
    }
    if (brand.trim().length > 80) {
      setProfileMsg({ kind: "err", text: "Report brand name must be 80 characters or fewer." });
      return;
    }

    setSavingProfile(true);
    try {
      const res = await save({
        data: {
          username: trimmedUsername || null,
          full_name: fullName.trim() || null,
          report_brand_name: brand.trim() || null,
        },
      });
      if (res.ok) {
        setProfileMsg({ kind: "ok", text: "Profile updated." });
        refresh();
      } else {
        setProfileMsg({ kind: "err", text: res.error });
      }
    } catch (err: any) {
      setProfileMsg({
        kind: "err",
        text: err?.message || "Could not save profile. Please check your inputs and try again.",
      });
    } finally {
      setSavingProfile(false);
    }
  }

  async function onChangeEmail(e: React.FormEvent) {
    e.preventDefault();
    setEmailMsg(null);
    setSavingEmail(true);
    const { error } = await supabase.auth.updateUser(
      { email: newEmail },
      { emailRedirectTo: "https://stackshield.org/login" },
    );
    setSavingEmail(false);
    if (error) {
      setEmailMsg({ kind: "err", text: error.message });
      return;
    }
    setEmailMsg({
      kind: "ok",
      text: `Confirmation link sent to ${newEmail}. Also check your current inbox — both must be confirmed to complete the change.`,
    });
    setNewEmail("");
  }

  async function onChangePassword(e: React.FormEvent) {
    e.preventDefault();
    setPwMsg(null);
    if (!passwordMeetsRequirements(newPw)) {
      setPwMsg({ kind: "err", text: PASSWORD_REQUIREMENTS });
      return;
    }
    if (newPw !== confirmPw) {
      setPwMsg({ kind: "err", text: "New password and confirmation don't match." });
      return;
    }
    setSavingPw(true);
    // Re-verify current password
    const { error: verifyErr } = await supabase.auth.signInWithPassword({
      email: account?.email ?? "",
      password: currentPw,
    });
    if (verifyErr) {
      setSavingPw(false);
      setPwMsg({ kind: "err", text: "Current password is incorrect." });
      return;
    }
    const { error } = await supabase.auth.updateUser({ password: newPw });
    setSavingPw(false);
    if (error) {
      setPwMsg({ kind: "err", text: error.message });
      return;
    }
    setPwMsg({ kind: "ok", text: "Password updated." });
    setCurrentPw("");
    setNewPw("");
    setConfirmPw("");
  }

  async function onSignOutEverywhere() {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut({ scope: "global" });
    navigate({ to: "/", replace: true });
  }

  async function onDelete() {
    setDeleteMsg(null);
    if (confirmDelete !== "DELETE") {
      setDeleteMsg({ kind: "err", text: 'Type DELETE to confirm.' });
      return;
    }
    if (!confirm("Permanently delete your account and all associated data? This cannot be undone.")) return;
    setDeleting(true);
    const res = await del({ data: { confirm: "DELETE" } });
    if (!res.ok) {
      setDeleting(false);
      setDeleteMsg({ kind: "err", text: res.error });
      return;
    }
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    navigate({ to: "/", replace: true });
  }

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
        <h1 className="text-2xl font-semibold tracking-tight">Account Settings</h1>
        <p className="mt-2 text-sm text-zinc-400">
          Manage your profile, sign-in credentials, security, and account lifecycle.
        </p>

        {loading ? (
          <div className="mt-8 flex items-center gap-2 text-sm text-zinc-400">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading…
          </div>
        ) : (
          <div className="mt-8 space-y-8">
            {/* Profile */}
            <Section icon={<UserIcon className="h-4 w-4 text-emerald-400" />} title="Profile">
              <form onSubmit={onSaveProfile} className="space-y-3">
                <Field label="Username" hint="3–32 characters: letters, numbers, . _ -">
                  <input
                    className={inputCls}
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="jane_doe"
                    maxLength={32}
                  />
                </Field>
                <Field label="Full name">
                  <input
                    className={inputCls}
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Jane Doe"
                    maxLength={80}
                  />
                </Field>
                <Field label="Report brand name" hint="Shown on generated PDF security reports.">
                  <input
                    className={inputCls}
                    value={brand}
                    onChange={(e) => setBrand(e.target.value)}
                    placeholder="Acme Inc."
                    maxLength={80}
                  />
                </Field>
                {profileMsg && <Note msg={profileMsg} />}
                <button
                  disabled={savingProfile}
                  className="inline-flex items-center gap-2 rounded-md bg-emerald-500 px-4 py-2 text-sm font-medium text-emerald-950 hover:bg-emerald-400 disabled:opacity-60"
                >
                  {savingProfile && <Loader2 className="h-3 w-3 animate-spin" />}
                  Save profile
                </button>
              </form>
            </Section>

            {/* Email */}
            <Section icon={<Mail className="h-4 w-4 text-emerald-400" />} title="Email address">
              <p className="mb-3 text-xs text-zinc-400">
                Current email: <span className="font-mono text-zinc-200">{account?.email ?? "—"}</span>
              </p>
              <form onSubmit={onChangeEmail} className="space-y-3">
                <Field label="New email">
                  <input
                    type="email"
                    className={inputCls}
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                    placeholder="new@example.com"
                    required
                  />
                </Field>
                <p className="text-[11px] text-zinc-400">
                  We'll send a confirmation link to both your current and new email addresses. The
                  change completes once you confirm from the new inbox.
                </p>
                {emailMsg && <Note msg={emailMsg} />}
                <button
                  disabled={savingEmail || !newEmail}
                  className="inline-flex items-center gap-2 rounded-md border border-white/15 bg-zinc-900 px-4 py-2 text-sm font-medium text-zinc-100 hover:border-emerald-400/40 disabled:opacity-60"
                >
                  {savingEmail && <Loader2 className="h-3 w-3 animate-spin" />}
                  Send confirmation
                </button>
              </form>
            </Section>

            {/* Password */}
            <Section icon={<Lock className="h-4 w-4 text-emerald-400" />} title="Password">
              <form onSubmit={onChangePassword} className="space-y-3">
                <Field label="Current password">
                  <input
                    type="password"
                    autoComplete="current-password"
                    className={inputCls}
                    value={currentPw}
                    onChange={(e) => setCurrentPw(e.target.value)}
                    required
                  />
                </Field>
                <Field label="New password" hint={PASSWORD_REQUIREMENTS}>
                  <input
                    type="password"
                    autoComplete="new-password"
                    className={inputCls}
                    value={newPw}
                    onChange={(e) => setNewPw(e.target.value)}
                    minLength={8}
                    required
                  />
                </Field>
                <Field label="Confirm new password">
                  <input
                    type="password"
                    autoComplete="new-password"
                    className={inputCls}
                    value={confirmPw}
                    onChange={(e) => setConfirmPw(e.target.value)}
                    minLength={8}
                    required
                  />
                </Field>
                {pwMsg && <Note msg={pwMsg} />}
                <button
                  disabled={savingPw}
                  className="inline-flex items-center gap-2 rounded-md bg-emerald-500 px-4 py-2 text-sm font-medium text-emerald-950 hover:bg-emerald-400 disabled:opacity-60"
                >
                  {savingPw && <Loader2 className="h-3 w-3 animate-spin" />}
                  Update password
                </button>
                <p className="pt-1 text-[11px] text-zinc-400">
                  Forgot your current password?{" "}
                  <Link to="/forgot-password" className="text-emerald-300 hover:underline">
                    Reset it via email
                  </Link>
                  .
                </p>
              </form>
            </Section>

            {/* Sessions */}
            <Section icon={<LogOut className="h-4 w-4 text-emerald-400" />} title="Sessions">
              <p className="mb-3 text-xs text-zinc-400">
                Sign out from every device where you're currently signed in.
              </p>
              <button
                onClick={onSignOutEverywhere}
                className="inline-flex items-center gap-2 rounded-md border border-white/15 bg-zinc-900 px-4 py-2 text-sm font-medium text-zinc-100 hover:border-emerald-400/40"
              >
                <LogOut className="h-3.5 w-3.5" /> Sign out everywhere
              </button>
            </Section>

            {/* Plan shortcut */}
            <Section icon={<ShieldCheck className="h-4 w-4 text-emerald-400" />} title="Plan & billing">
              <p className="mb-3 text-xs text-zinc-400">
                Current plan: <span className="font-mono text-zinc-200">{account?.plan ?? "free"}</span>
              </p>
              <Link
                to="/billing"
                className="inline-flex items-center gap-2 rounded-md border border-white/15 bg-zinc-900 px-4 py-2 text-sm font-medium text-zinc-100 hover:border-emerald-400/40"
              >
                Manage billing
              </Link>
            </Section>

            {/* Danger zone */}
            <Section
              icon={<Trash2 className="h-4 w-4 text-red-400" />}
              title="Delete account"
              danger
            >
              <p className="mb-3 text-xs text-zinc-400">
                Permanently delete your account, connected projects, API keys, and subscription
                records. This cannot be undone. Active subscriptions should be cancelled from
                billing first.
              </p>
              <Field label='Type "DELETE" to confirm'>
                <input
                  className={inputCls}
                  value={confirmDelete}
                  onChange={(e) => setConfirmDelete(e.target.value)}
                  placeholder="DELETE"
                />
              </Field>
              {deleteMsg && <Note msg={deleteMsg} />}
              <button
                onClick={onDelete}
                disabled={deleting || confirmDelete !== "DELETE"}
                className="mt-2 inline-flex items-center gap-2 rounded-md border border-red-500/40 bg-red-500/10 px-4 py-2 text-sm font-medium text-red-200 hover:bg-red-500/20 disabled:opacity-60"
              >
                {deleting && <Loader2 className="h-3 w-3 animate-spin" />}
                <Trash2 className="h-3.5 w-3.5" /> Delete my account
              </button>
            </Section>
          </div>
        )}
      </main>
      <StackShieldFooter />
    </div>
  );
}

const inputCls =
  "w-full rounded-md border border-white/10 bg-zinc-900/60 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-400 focus:border-emerald-400/50 focus:outline-none";

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-medium text-zinc-300">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[11px] text-zinc-400">{hint}</span>}
    </label>
  );
}

function Section({
  icon,
  title,
  children,
  danger,
}: {
  icon: React.ReactNode;
  title: string;
  children: React.ReactNode;
  danger?: boolean;
}) {
  return (
    <section
      className={
        "rounded-lg border p-5 " +
        (danger
          ? "border-red-500/20 bg-red-500/5"
          : "border-white/10 bg-zinc-900/40")
      }
    >
      <div className="mb-4 flex items-center gap-2">
        {icon}
        <h2 className="text-sm font-semibold tracking-tight text-zinc-100">{title}</h2>
      </div>
      {children}
    </section>
  );
}

function Note({ msg }: { msg: Exclude<Msg, null> }) {
  return (
    <div
      role={msg.kind === "ok" ? "status" : "alert"}
      className={
        "rounded-md border px-3 py-2 text-xs " +
        (msg.kind === "ok"
          ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
          : "border-red-500/30 bg-red-500/10 text-red-200")
      }
    >
      {msg.kind === "ok" && <CheckCircle2 className="mr-1 inline h-3 w-3" />}
      {msg.text}
    </div>
  );
}
