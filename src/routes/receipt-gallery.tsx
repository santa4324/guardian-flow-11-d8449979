import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Eye, EyeOff, Loader2, Trash2, Upload, ImageIcon } from "lucide-react";
import { StackShieldFooter } from "@/components/sentinel/Footer";
import { isOwnerAccount } from "@/lib/billing.functions";
import {
  listPublishedGallery,
  adminListGallery,
  adminUploadGalleryItem,
  adminUpdateGalleryItem,
  adminDeleteGalleryItem,
  type GalleryItem,
} from "@/lib/gallery.functions";

export const Route = createFileRoute("/receipt-gallery")({
  head: () => ({
    meta: [
      { title: "Receipt Gallery — StackShield" },
      {
        name: "description",
        content:
          "Real StackShield fix receipts, redacted. See exactly what a scan finds and what an approved fix changes before you connect anything.",
      },
      { property: "og:title", content: "Receipt Gallery — StackShield" },
      {
        property: "og:description",
        content: "Redacted examples of StackShield scan findings and approved fix receipts.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { property: "og:url", content: "https://stackshield.org/receipt-gallery" },
    ],
    links: [{ rel: "canonical", href: "https://stackshield.org/receipt-gallery" }],
  }),
  component: ReceiptGalleryPage,
});

function ReceiptGalleryPage() {
  const loadPublic = useServerFn(listPublishedGallery);
  const checkOwner = useServerFn(isOwnerAccount);
  const [items, setItems] = useState<GalleryItem[] | null>(null);
  const [isOwner, setIsOwner] = useState(false);

  async function refresh() {
    const res = await loadPublic({});
    setItems(res.items);
  }

  useEffect(() => {
    refresh();
    checkOwner({})
      .then((r: { isOwner: boolean }) => setIsOwner(r.isOwner))
      .catch(() => setIsOwner(false));
  }, []);

  return (
    <div className="flex min-h-screen flex-col bg-black text-zinc-100">
      <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-14">
        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-emerald-400">
          Receipt gallery
        </p>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">
          Real receipts, redacted
        </h1>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-zinc-400">
          Every StackShield fix produces a receipt: what was found, what changed, and the exact
          before/after. These are real examples with project refs, repo names, URLs, and key
          fragments masked. Want your own?{" "}
          <Link to="/signup" className="text-emerald-400 hover:text-emerald-300">
            Run a free scan
          </Link>
          .
        </p>

        {items === null ? (
          <div className="mt-10 flex items-center gap-2 text-sm text-zinc-400">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading gallery…
          </div>
        ) : items.length === 0 ? (
          <div className="mt-10 rounded-lg border border-white/10 bg-zinc-950/60 p-8 text-center text-sm text-zinc-400">
            <ImageIcon className="mx-auto mb-3 h-6 w-6 text-zinc-400" />
            No receipts published yet — check back soon.
          </div>
        ) : (
          <div className="mt-10 grid gap-6 sm:grid-cols-2">
            {items.map((it) => (
              <figure
                key={it.id}
                className="overflow-hidden rounded-lg border border-white/10 bg-zinc-950/60"
              >
                {it.url ? (
                  <img
                    src={it.url}
                    alt={it.title}
                    loading="lazy"
                    className="w-full border-b border-white/5 bg-black object-cover"
                  />
                ) : (
                  <div className="flex h-40 items-center justify-center border-b border-white/5 text-xs text-zinc-400">
                    Image unavailable
                  </div>
                )}
                <figcaption className="p-4">
                  <div className="flex items-start justify-between gap-3">
                    <h2 className="text-sm font-medium text-zinc-100">{it.title}</h2>
                    <span
                      className={
                        "inline-flex shrink-0 items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] " +
                        (it.redacted
                          ? "border-emerald-500/30 bg-emerald-500/5 text-emerald-300"
                          : "border-amber-500/30 bg-amber-500/5 text-amber-200")
                      }
                    >
                      {it.redacted ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                      {it.redacted ? "Redacted" : "Unredacted"}
                    </span>
                  </div>
                  {it.caption && (
                    <p className="mt-2 text-xs leading-relaxed text-zinc-400">{it.caption}</p>
                  )}
                </figcaption>
              </figure>
            ))}
          </div>
        )}

        {isOwner && <AdminGalleryPanel onChanged={refresh} />}
      </main>
      <StackShieldFooter />
    </div>
  );
}

function AdminGalleryPanel({ onChanged }: { onChanged: () => void }) {
  const list = useServerFn(adminListGallery);
  const upload = useServerFn(adminUploadGalleryItem);
  const update = useServerFn(adminUpdateGalleryItem);
  const remove = useServerFn(adminDeleteGalleryItem);

  const [rows, setRows] = useState<GalleryItem[]>([]);
  const [title, setTitle] = useState("");
  const [caption, setCaption] = useState("");
  const [redacted, setRedacted] = useState(true);
  const [published, setPublished] = useState(true);
  const [sortOrder, setSortOrder] = useState(0);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function refreshAdmin() {
    const res = await list({});
    setRows(res.items);
  }

  useEffect(() => {
    refreshAdmin();
  }, []);

  async function submit() {
    if (!file || !title.trim()) {
      setMsg("Pick an image and enter a title.");
      return;
    }
    setBusy(true);
    setMsg(null);
    try {
      const dataBase64 = await fileToBase64(file);
      const res = await upload({
        data: {
          title: title.trim(),
          caption: caption.trim() ? caption.trim() : null,
          redacted,
          published,
          sortOrder,
          filename: file.name,
          contentType: file.type || "image/png",
          dataBase64,
        },
      });
      if (!res.ok) {
        setMsg(res.error ?? "Upload failed.");
      } else {
        setMsg("Screenshot uploaded.");
        setTitle("");
        setCaption("");
        setFile(null);
        await refreshAdmin();
        onChanged();
      }
    } catch {
      setMsg("Upload failed.");
    } finally {
      setBusy(false);
    }
  }

  async function toggle(item: GalleryItem, patch: { published?: boolean; redacted?: boolean }) {
    await update({ data: { id: item.id, ...patch } });
    await refreshAdmin();
    onChanged();
  }

  async function del(item: GalleryItem) {
    await remove({ data: { id: item.id } });
    await refreshAdmin();
    onChanged();
  }

  return (
    <section className="mt-16 rounded-lg border border-emerald-500/20 bg-emerald-500/[0.03] p-6">
      <h2 className="text-sm font-semibold text-emerald-300">Admin · manage gallery</h2>
      <p className="mt-1 text-xs text-zinc-400">
        Only admin accounts can see this panel. Uploads go to a private bucket and are served through
        signed URLs.
      </p>

      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Title (e.g. SUP-003 · RLS enabled)"
          className="rounded-md border border-white/10 bg-black/60 px-3 py-2 text-sm outline-none focus:border-emerald-400/40"
        />
        <input
          value={caption}
          onChange={(e) => setCaption(e.target.value)}
          placeholder="Caption (optional)"
          className="rounded-md border border-white/10 bg-black/60 px-3 py-2 text-sm outline-none focus:border-emerald-400/40"
        />
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          className="rounded-md border border-white/10 bg-black/60 px-3 py-2 text-xs text-zinc-400"
        />
        <input
          type="number"
          value={sortOrder}
          onChange={(e) => setSortOrder(Number(e.target.value) || 0)}
          placeholder="Sort order"
          className="rounded-md border border-white/10 bg-black/60 px-3 py-2 text-sm outline-none focus:border-emerald-400/40"
        />
        <label className="flex items-center gap-2 text-xs text-zinc-400">
          <input type="checkbox" checked={redacted} onChange={(e) => setRedacted(e.target.checked)} />
          Marked as redacted
        </label>
        <label className="flex items-center gap-2 text-xs text-zinc-400">
          <input
            type="checkbox"
            checked={published}
            onChange={(e) => setPublished(e.target.checked)}
          />
          Published
        </label>
      </div>

      <div className="mt-4 flex items-center gap-3">
        <button
          onClick={submit}
          disabled={busy}
          className="inline-flex items-center gap-2 rounded-md bg-emerald-500 px-3 py-2 text-xs font-semibold text-black hover:bg-emerald-400 disabled:opacity-60"
        >
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
          Upload screenshot
        </button>
        {msg && <span className="text-xs text-zinc-400">{msg}</span>}
      </div>

      <div className="mt-6 divide-y divide-white/5 border-t border-white/5">
        {rows.length === 0 && <p className="pt-4 text-xs text-zinc-400">No items yet.</p>}
        {rows.map((r) => (
          <div key={r.id} className="flex items-center gap-3 py-3">
            {r.url ? (
              <img src={r.url} alt={r.title || "Receipt thumbnail"} className="h-12 w-20 rounded border border-white/10 object-cover" />
            ) : (
              <div className="h-12 w-20 rounded border border-white/10 bg-black" />
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-medium text-zinc-200">{r.title}</p>
              <p className="truncate text-[11px] text-zinc-400">{r.caption ?? "—"}</p>
            </div>
            <button
              onClick={() => toggle(r, { published: !r.published })}
              className="rounded-md border border-white/10 px-2 py-1 text-[11px] text-zinc-300 hover:border-emerald-400/40"
            >
              {r.published ? "Unpublish" : "Publish"}
            </button>
            <button
              onClick={() => toggle(r, { redacted: !r.redacted })}
              className="rounded-md border border-white/10 px-2 py-1 text-[11px] text-zinc-300 hover:border-emerald-400/40"
            >
              {r.redacted ? "Mark unredacted" : "Mark redacted"}
            </button>
            <button
              onClick={() => del(r)}
              className="rounded-md border border-red-500/30 px-2 py-1 text-[11px] text-red-300 hover:bg-red-500/10"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>
    </section>
  );
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("read failed"));
    reader.readAsDataURL(file);
  });
}
