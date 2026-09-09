import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { KeyRound, LogOut, User as UserIcon, CreditCard, Settings, Images, MessageCircle } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { getApiKeyStatus } from "@/lib/byok.functions";
import { isOwnerAccount } from "@/lib/billing.functions";

export function UserMenu() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const getStatus = useServerFn(getApiKeyStatus);
  const checkOwner = useServerFn(isOwnerAccount);
  const [email, setEmail] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [isOwner, setIsOwner] = useState(false);
  const [info, setInfo] = useState<{ connected: boolean; provider?: string; model?: string | null } | null>(null);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setEmail(data.session?.user.email ?? null));
    getStatus({}).then((s: any) =>
      setInfo({ connected: s.connected, provider: s.provider, model: s.model ?? null }),
    );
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

  const providerLabel =
    info?.provider === "ollama"
      ? "Ollama Cloud"
          : "—";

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
          onClick={() => setOpen((o) => !o)}
          className="flex h-8 w-8 items-center justify-center rounded-full border border-white/10 bg-zinc-900 text-xs text-zinc-200 hover:border-emerald-400/40"
        >
          <UserIcon className="h-3.5 w-3.5" />
        </button>
        {open && (
          <div className="absolute right-0 z-30 mt-2 w-56 overflow-hidden rounded-md border border-white/10 bg-zinc-950 text-sm shadow-xl">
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
    </div>
  );
}
