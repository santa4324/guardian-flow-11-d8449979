import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  ShieldCheck,
  KeyRound,
  ArrowLeft,
  CheckCircle2,
  Trash2,
  Loader2,
  Copy,
  ExternalLink,
  Plus,
} from "lucide-react";
import {
  listApiKeys,
  generateApiKey,
  revokeApiKey,
} from "@/lib/mcp-api-key.functions";
import { StackShieldFooter } from "@/components/sentinel/Footer";

export const Route = createFileRoute("/_authenticated/settings/mcp-keys")({
  head: () => ({ meta: [{ title: "MCP API Keys — StackShield" }] }),
  component: McpKeysPage,
});

function McpKeysPage() {
  const [keys, setKeys] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [newKey, setNewKey] = useState<string | null>(null);
  const [newKeyName, setNewKeyName] = useState("");
  const [generating, setGenerating] = useState(false);
  const [copied, setCopied] = useState(false);
  const [showDocs, setShowDocs] = useState(false);

  const listKeysFn = useServerFn(listApiKeys);
  const generateKeyFn = useServerFn(generateApiKey);
  const revokeKeyFn = useServerFn(revokeApiKey);

  const loadKeys = async () => {
    try {
      const r = await listKeysFn({});
      setKeys(r.keys);
    } catch {}
    setLoading(false);
  };

  useEffect(() => {
    void loadKeys();
  }, []);

  const handleGenerate = async () => {
    setGenerating(true);
    try {
      const r = await generateKeyFn({ data: { name: newKeyName || undefined } });
      if (r.ok) {
        setNewKey(r.rawKey);
        setNewKeyName("");
        await loadKeys();
      }
    } catch (error: any) {
      alert(error?.message ?? "Could not generate an MCP key.");
    }
    setGenerating(false);
  };

  const handleRevoke = async (keyId: string) => {
    if (!confirm("Revoke this key? It will immediately stop working.")) return;
    try {
      await revokeKeyFn({ data: { keyId } });
      await loadKeys();
    } catch {}
  };

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <nav className="flex items-center gap-4 border-b border-border/60 px-6 py-4">
        <Link to="/scan" className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-4 w-4" /> Back to scan
        </Link>
        <span className="text-sm font-semibold">Settings</span>
      </nav>

      <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-10">
        <div className="flex items-center gap-3 mb-6">
          <div className="grid h-10 w-10 place-items-center rounded-xl bg-primary/10 text-primary">
            <KeyRound className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-semibold">MCP API Keys</h1>
            <p className="text-sm text-muted-foreground">
              Manage API keys for connecting StackShield to Claude Code, Cursor, or other AI tools.
            </p>
          </div>
        </div>

        {/* Generate new key */}
        <div className="rounded-xl border border-border/60 bg-surface/40 p-5 mb-6">
          <p className="text-sm font-medium mb-3">Generate new key</p>
          <div className="flex gap-3">
            <label htmlFor="mcp-key-name" className="sr-only">
              Key name
            </label>
            <input
              id="mcp-key-name"
              value={newKeyName}
              onChange={(e) => setNewKeyName(e.target.value)}
              placeholder="Key name (optional)"
              className="flex-1 rounded-lg border border-border/60 bg-background/60 px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground"
            />
            <button
              onClick={handleGenerate}
              disabled={generating}
              className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50"
            >
              {generating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
              Generate
            </button>
          </div>

          {newKey && (
            <div className="mt-4 rounded-lg border border-amber-500/30 bg-amber-500/10 p-4">
              <p className="text-xs font-semibold text-amber-200 mb-2">
                ⚠️ Save this key now — it won't be shown again.
              </p>
              <div className="flex items-center gap-2">
                <code className="flex-1 truncate rounded-lg bg-black/30 px-3 py-2 font-mono text-xs text-amber-100">
                  {newKey}
                </code>
                <button
                  onClick={() => {
                    navigator.clipboard.writeText(newKey);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 2000);
                  }}
                  className="rounded-lg border border-amber-500/30 px-3 py-2 text-xs font-medium text-amber-200 hover:bg-amber-500/20"
                >
                  {copied ? "Copied!" : <Copy className="h-3.5 w-3.5" />}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Existing keys */}
        <div className="rounded-xl border border-border/60 bg-surface/40 p-5 mb-6">
          <p className="text-sm font-medium mb-3">Your keys</p>
          {loading ? (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading…
            </div>
          ) : keys.length === 0 ? (
            <p className="text-sm text-muted-foreground">No API keys yet. Generate one above.</p>
          ) : (
            <div className="space-y-3">
              {keys.map((k) => (
                <div key={k.id} className="flex items-center justify-between rounded-lg border border-border/40 bg-background/40 px-4 py-3">
                  <div>
                    <p className="text-sm font-medium">{k.name}</p>
                    <p className="text-xs text-muted-foreground font-mono">{k.key_prefix}…</p>
                    <p className="text-[11px] text-muted-foreground mt-0.5">
                      Created {new Date(k.created_at).toLocaleDateString()}
                      {k.last_used_at && ` · Last used ${new Date(k.last_used_at).toLocaleDateString()}`}
                    </p>
                  </div>
                  <button
                    onClick={() => handleRevoke(k.id)}
                    className="rounded-lg border border-border/60 p-2 text-muted-foreground hover:text-destructive hover:border-destructive/50 transition-colors"
                    title="Revoke key"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Documentation */}
        <div className="rounded-xl border border-border/60 bg-surface/40 p-5">
          <button
            onClick={() => setShowDocs(!showDocs)}
            className="flex items-center gap-2 text-sm font-medium w-full text-left"
          >
            <ExternalLink className="h-4 w-4 text-primary" />
            How to connect Claude Code / Cursor
          </button>
          {showDocs && (
            <div className="mt-4 space-y-4 text-sm text-muted-foreground">
              <div>
                <p className="font-medium text-foreground mb-1">1. Get your API key</p>
                <p>Generate a key above and copy it. Store it securely.</p>
              </div>
              <div>
                <p className="font-medium text-foreground mb-1">2. Configure your AI tool</p>
                <p className="mb-2">Add to your MCP configuration (e.g. <code className="rounded bg-background/60 px-1 py-0.5 text-xs">.cursor/mcp.json</code>):</p>
                <pre className="rounded-lg bg-black/30 p-3 font-mono text-xs overflow-x-auto">{`{
  "mcpServers": {
    "stackshield": {
      "url": "https://stackshield.org/api/mcp",
      "headers": {
        "Authorization": "Bearer ss_YOUR_KEY_HERE"
      }
    }
  }
}`}</pre>
              </div>
              <div>
                <p className="font-medium text-foreground mb-1">3. Available tools</p>
                <ul className="list-disc list-inside space-y-1">
                  <li><code className="text-xs">stackshield_scan</code> — Run a security scan on a connected project</li>
                  <li><code className="text-xs">stackshield_get_findings</code> — Get latest scan results</li>
                  <li><code className="text-xs">stackshield_list_projects</code> — List all connected projects</li>
                </ul>
              </div>
              <div>
                <p className="font-medium text-foreground mb-1">4. Example usage</p>
                <p>In Claude Code, you can ask:</p>
                <pre className="rounded-lg bg-black/30 p-3 font-mono text-xs">"Run a StackShield scan on my supabase project my-project-ref"</pre>
              </div>
            </div>
          )}
        </div>
      </main>

      <StackShieldFooter />
    </div>
  );
}
