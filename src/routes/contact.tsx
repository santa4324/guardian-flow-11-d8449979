import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { ShieldCheck, Mail } from "lucide-react";
import { submitContactMessage } from "@/lib/contact.functions";
import { StackShieldFooter } from "@/components/sentinel/Footer";

export const Route = createFileRoute("/contact")({
  head: () => ({ meta: [{ title: "Contact — StackShield" }] }),
  component: ContactPage,
});

const SUPPORT_EMAIL = "support@stackshield.org";

function ContactPage() {
  const submit = useServerFn(submitContactMessage);
  const [form, setForm] = useState({ name: "", email: "", message: "" });
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    const res = await submit({ data: form });
    setBusy(false);
    if (res.ok) setDone(true);
    else setErr(res.error ?? "Something went wrong");
  }

  return (
    <div className="flex min-h-screen flex-col bg-zinc-950 text-zinc-100">
      <header className="border-b border-white/5 px-6 py-4">
        <div className="mx-auto flex max-w-3xl items-center justify-between">
          <Link to="/" className="flex items-center gap-2 text-sm text-zinc-300 hover:text-white">
            <ShieldCheck className="h-4 w-4 text-emerald-400" /> STACKSHIELD
          </Link>
        </div>
      </header>
      <main className="mx-auto w-full max-w-2xl flex-1 px-6 py-12">
        <h1 className="text-3xl font-semibold tracking-tight">Contact</h1>
        <p className="mt-2 text-sm text-zinc-400">
          Questions, security reports, or feedback. We read everything.
        </p>
        <div className="mt-3 inline-flex items-center gap-2 text-sm text-zinc-300">
          <Mail className="h-4 w-4 text-emerald-400" />
          <a href={`mailto:${SUPPORT_EMAIL}`} className="hover:underline">
            {SUPPORT_EMAIL}
          </a>
        </div>

        {done ? (
          <div className="mt-8 rounded-md border border-emerald-500/20 bg-emerald-500/5 p-4 text-sm text-emerald-200">
            Thanks — we got your message and will reply at the email you provided.
          </div>
        ) : (
          <form onSubmit={onSubmit} className="mt-8 space-y-4">
            <Field label="Your name">
              <input
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className={inputCls}
              />
            </Field>
            <Field label="Email">
              <input
                type="email"
                required
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className={inputCls}
              />
            </Field>
            <Field label="Message">
              <textarea
                required
                rows={6}
                value={form.message}
                onChange={(e) => setForm({ ...form, message: e.target.value })}
                className={inputCls}
              />
            </Field>
            {err && (
              <div className="rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-200">
                {err}
              </div>
            )}
            <button
              disabled={busy}
              className="rounded-md bg-emerald-500 px-4 py-2 text-sm font-medium text-emerald-950 hover:bg-emerald-400 disabled:opacity-60"
            >
              {busy ? "Sending…" : "Send message"}
            </button>
          </form>
        )}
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
