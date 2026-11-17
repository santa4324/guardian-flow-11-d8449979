import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import {
  KeyRound,
  LogOut,
  User as UserIcon,
  CreditCard,
  Settings,
  Images,
  MessageCircle,
  Menu,
  X,
  Send,
  Loader2,
  Sparkles,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { getApiKeyStatus } from "@/lib/byok.functions";
import { isOwnerAccount } from "@/lib/billing.functions";
import { prepareChatKnowledge, sendChatMessage } from "@/lib/chat.functions";

type PanelMessage = { role: "user" | "assistant"; content: string };

export function UserMenu() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const getStatus = useServerFn(getApiKeyStatus);
  const checkOwner = useServerFn(isOwnerAccount);
  const [email, setEmail] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [isOwner, setIsOwner] = useState(false);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [info, setInfo] = useState<{
    connected: boolean;
    provider?: string;
    model?: string | null;
  } | null>(null);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setEmail(data.session?.user.email ?? null));
    getStatus({ data: { slot: "fixes" } })
      .then((s: any) =>
        setInfo({ connected: s.connected, provider: s.provider, model: s.model ?? null }),
      )
      .catch(() => setInfo({ connected: false }));
    checkOwner({})
      .then((r: { isOwner: boolean }) => setIsOwner(r.isOwner))
      .catch(() => setIsOwner(false));
  }, []);

  async function signOut() {
    setOpen(false);
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    navigate({ to: "/", replace: true });
  }

  const providerLabel = info?.provider === "ollama" ? "Ollama Cloud" : "—";

  return (
    <div className="flex items-center gap-3">
      <Link
        to="/settings/api-key"
        className={
          "inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] " +
          (info?.connected
            ? "border-emerald-500/30 bg-emerald-500/5 text-emerald-300"
            : "border-amber-500/30 bg-amber-500/5 text-amber-200")
        }
        title="AI provider"
      >
        <KeyRound className="h-3 w-3" />
        {info === null
          ? "AI: …"
          : info.connected
            ? `Provider: ${providerLabel} · Model: ${info.model ?? "—"} · ✓`
            : "AI: Not connected"}
      </Link>

      <div className="relative">
        <button
          type="button"
          aria-label="Account menu"
          aria-expanded={open}
          aria-controls="account-menu"
          onClick={() => setOpen((o) => !o)}
          onKeyDown={(event) => {
            if (event.key === "Escape" && open) {
              event.stopPropagation();
              setOpen(false);
            }
          }}
          className="flex h-8 w-8 items-center justify-center rounded-full border border-white/10 bg-zinc-900 text-xs text-zinc-200 hover:border-emerald-400/40"
        >
          <UserIcon className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
        {open && (
          <div
            id="account-menu"
            className="absolute right-0 z-30 mt-2 w-56 overflow-hidden rounded-md border border-white/10 bg-zinc-950 text-sm shadow-xl"
          >
            <div className="border-b border-white/5 px-3 py-2 text-xs text-zinc-400 truncate">
              {email ?? "—"}
            </div>
            <Link
              to="/settings/account"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2 px-3 py-2 text-zinc-200 hover:bg-white/5"
            >
              <Settings className="h-3.5 w-3.5" /> Account Settings
            </Link>
            {isOwner && (
              <Link
                to="/receipt-gallery"
                onClick={() => setOpen(false)}
                className="flex items-center gap-2 px-3 py-2 text-zinc-200 hover:bg-white/5"
              >
                <Images className="h-3.5 w-3.5" /> Gallery Management
              </Link>
            )}

            <Link
              to="/chat"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2 px-3 py-2 text-zinc-200 hover:bg-white/5"
            >
              <MessageCircle className="h-3.5 w-3.5" /> StackShield Assistant
            </Link>
            <Link
              to="/settings/api-key"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2 px-3 py-2 text-zinc-200 hover:bg-white/5"
            >
              <KeyRound className="h-3.5 w-3.5" /> AI Provider Key
            </Link>
            <Link
              to="/settings/mcp-keys"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2 px-3 py-2 text-zinc-200 hover:bg-white/5"
            >
              <KeyRound className="h-3.5 w-3.5" /> MCP API Keys
            </Link>
            <Link
              to="/billing"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2 px-3 py-2 text-zinc-200 hover:bg-white/5"
            >
              <CreditCard className="h-3.5 w-3.5" /> Billing
            </Link>
            <button
              onClick={signOut}
              className="flex w-full items-center gap-2 border-t border-white/5 px-3 py-2 text-left text-zinc-200 hover:bg-white/5"
            >
              <LogOut className="h-3.5 w-3.5" /> Sign out
            </button>
          </div>
        )}
      </div>
      <button
        type="button"
        aria-label="Open StackShield Assistant"
        title="Open StackShield Assistant"
        onClick={() => setAssistantOpen((value) => !value)}
        className={`flex h-8 w-8 items-center justify-center rounded-md border text-zinc-200 transition-colors ${assistantOpen ? "border-emerald-400/50 bg-emerald-400/10 text-emerald-300" : "border-white/10 bg-zinc-900 hover:border-emerald-400/40"}`}
      >
        {assistantOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
      </button>
      {assistantOpen && <AssistantPanel onClose={() => setAssistantOpen(false)} />}
    </div>
  );
}

function AssistantPanel({ onClose }: { onClose: () => void }) {
  const prepare = useServerFn(prepareChatKnowledge);
  const send = useServerFn(sendChatMessage);
  const [ready, setReady] = useState(false);
  const [status, setStatus] = useState("Preparing StackShield knowledge…");
  const [messages, setMessages] = useState<PanelMessage[]>([]);
  const [prompt, setPrompt] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    prepare({})
      .then((result) => {
        setReady(result.ready);
        setStatus(result.ready ? "Knowledge prepared" : "Add Markdown knowledge files first");
      })
      .catch(() => setStatus("Could not prepare knowledge"));
  }, []);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!ready || !prompt.trim() || busy) return;
    const userMessage: PanelMessage = { role: "user", content: prompt.trim() };
    setMessages((items) => [...items, userMessage]);
    setPrompt("");
    setBusy(true);
    try {
      const result = await send({ data: { messages: [...messages, userMessage] } });
      if (!result.ok) throw new Error("The assistant could not answer.");
      setMessages((items) => [...items, { role: "assistant", content: result.content }]);
    } catch (error: any) {
      setMessages((items) => [
        ...items,
        { role: "assistant", content: error?.message ?? "The assistant could not answer." },
      ]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        aria-label="Close assistant"
        onClick={onClose}
        className="fixed inset-0 z-40 cursor-default bg-black/30"
      />
      <aside className="fixed right-0 top-0 z-50 flex h-dvh w-[min(420px,100vw)] flex-col border-l border-white/10 bg-zinc-950 shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <div>
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <Sparkles className="h-4 w-4 text-emerald-400" /> StackShield Assistant
            </div>
            <p role="status" className="mt-1 text-xs text-zinc-400">
              {status}
            </p>
          </div>
          <button
            type="button"
            title="Close assistant"
            aria-label="Close assistant"
            onClick={onClose}
            className="rounded-md p-2 text-zinc-400 hover:bg-white/5 hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        <div
          role="log"
          aria-live="polite"
          aria-relevant="additions"
          aria-label="Conversation"
          className="flex-1 space-y-3 overflow-y-auto p-4"
        >
          {messages.length === 0 && (
            <div className="mt-16 text-center text-sm text-zinc-400">
              {ready
                ? "Ask about your scan, code, or security posture."
                : "The assistant is preparing its knowledge."}
            </div>
          )}
          {messages.map((message, index) => (
            <div
              key={`${message.role}-${index}`}
              className={`whitespace-pre-wrap rounded-lg px-3 py-2 text-sm ${message.role === "user" ? "ml-8 bg-emerald-500/15 text-emerald-50" : "mr-4 bg-white/5 text-zinc-200"}`}
            >
              {message.content}
            </div>
          ))}
        </div>
        <form onSubmit={submit} className="flex items-end gap-2 border-t border-white/10 p-3">
          <textarea
            value={prompt}
            onChange={(event) => setPrompt(event.target.value)}
            disabled={!ready || busy}
            aria-label="Ask StackShield"
            rows={2}
            placeholder={ready ? "Ask StackShield…" : "Preparing knowledge…"}
            className="min-h-10 flex-1 resize-none rounded-md border border-white/10 bg-zinc-900 px-3 py-2 text-sm text-white outline-none placeholder:text-zinc-400 focus:border-emerald-400/50"
          />
          <button
            type="submit"
            aria-label="Send message"
            title="Send message"
            disabled={!ready || busy || !prompt.trim()}
            className="rounded-md bg-emerald-500 p-2 text-emerald-950 disabled:opacity-40"
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          </button>
        </form>
      </aside>
    </>
  );
}
