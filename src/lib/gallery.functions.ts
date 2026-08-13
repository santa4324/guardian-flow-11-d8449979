import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { isAdmin } from "./roles";

const BUCKET = "receipt-gallery";
const SIGNED_URL_TTL = 60 * 60; // 1 hour

const itemInput = z.object({
  title: z.string().trim().min(1).max(120),
  caption: z.string().trim().max(400).optional().nullable(),
  redacted: z.boolean().default(true),
  sortOrder: z.number().int().min(0).max(9999).default(0),
  published: z.boolean().default(true),
});

/** Public: published gallery items with short-lived signed image URLs. */
export const listPublishedGallery = createServerFn({ method: "GET" }).handler(async () => {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin
    .from("receipt_gallery_items")
    .select("id,title,caption,image_path,redacted,sort_order")
    .eq("published", true)
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: false });
  if (error || !data) return { items: [] as GalleryItem[] };
  return { items: await withSignedUrls(supabaseAdmin, data) };
});

export type GalleryItem = {
  id: string;
  title: string;
  caption: string | null;
  redacted: boolean;
  sort_order: number;
  url: string | null;
  published?: boolean;
};

async function withSignedUrls(
  admin: { storage: { from: (b: string) => { createSignedUrl: (p: string, ttl: number) => Promise<{ data: { signedUrl: string } | null }> } } },
  rows: Array<{
    id: string;
    title: string;
    caption: string | null;
    image_path: string;
    redacted: boolean;
    sort_order: number;
    published?: boolean;
  }>,
): Promise<GalleryItem[]> {
  return Promise.all(
    rows.map(async (r) => {
      let url: string | null = null;
      try {
        const signed = await admin.storage.from(BUCKET).createSignedUrl(r.image_path, SIGNED_URL_TTL);
        url = signed.data?.signedUrl ?? null;
      } catch {
        url = null;
      }
      return {
        id: r.id,
        title: r.title,
        caption: r.caption,
        redacted: r.redacted,
        sort_order: r.sort_order,
        published: r.published,
        url,
      };
    }),
  );
}

/** Admin: every item, published or not. */
export const adminListGallery = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    if (!(await isAdmin(context.supabase, context.userId))) {
      return { ok: false as const, error: "Admins only.", items: [] as GalleryItem[] };
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin
      .from("receipt_gallery_items")
      .select("id,title,caption,image_path,redacted,sort_order,published")
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: false });
    if (error) return { ok: false as const, error: error.message, items: [] as GalleryItem[] };
    return { ok: true as const, items: await withSignedUrls(supabaseAdmin, data ?? []) };
  });

/** Admin: upload a screenshot (base64) and create the gallery row. */
export const adminUploadGalleryItem = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    itemInput
      .extend({
        filename: z.string().trim().min(1).max(200),
        contentType: z.string().trim().min(3).max(100),
        dataBase64: z.string().min(16),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    if (!(await isAdmin(context.supabase, context.userId))) {
      return { ok: false as const, error: "Admins only." };
    }
    if (!/^image\/(png|jpeg|webp|gif|avif)$/.test(data.contentType)) {
      return { ok: false as const, error: "Only PNG, JPEG, WEBP, GIF or AVIF images are allowed." };
    }
    const bytes = decodeBase64(data.dataBase64);
    if (!bytes) return { ok: false as const, error: "Could not read the uploaded image." };
    if (bytes.byteLength > 6 * 1024 * 1024) {
      return { ok: false as const, error: "Image is larger than 6 MB." };
    }

    const ext = (data.filename.split(".").pop() ?? "png").toLowerCase().replace(/[^a-z0-9]/g, "");
    const path = `gallery/${crypto.randomUUID()}.${ext || "png"}`;

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const up = await supabaseAdmin.storage
      .from(BUCKET)
      .upload(path, bytes, { contentType: data.contentType, upsert: false });
    if (up.error) return { ok: false as const, error: up.error.message };

    const { error } = await supabaseAdmin.from("receipt_gallery_items").insert({
      title: data.title,
      caption: data.caption ?? null,
      image_path: path,
      redacted: data.redacted,
      sort_order: data.sortOrder,
      published: data.published,
      created_by: context.userId,
    });
    if (error) {
      await supabaseAdmin.storage.from(BUCKET).remove([path]);
      return { ok: false as const, error: error.message };
    }
    return { ok: true as const };
  });

export const adminUpdateGalleryItem = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => itemInput.partial().extend({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    if (!(await isAdmin(context.supabase, context.userId))) {
      return { ok: false as const, error: "Admins only." };
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const patch: Record<string, unknown> = {};
    if (data.title !== undefined) patch["title"] = data.title;
    if (data.caption !== undefined) patch["caption"] = data.caption;
    if (data.redacted !== undefined) patch["redacted"] = data.redacted;
    if (data.sortOrder !== undefined) patch["sort_order"] = data.sortOrder;
    if (data.published !== undefined) patch["published"] = data.published;
    if (Object.keys(patch).length === 0) return { ok: true as const };
    const { error } = await supabaseAdmin
      .from("receipt_gallery_items")
      .update(patch)
      .eq("id", data.id);
    if (error) return { ok: false as const, error: error.message };
    return { ok: true as const };
  });

export const adminDeleteGalleryItem = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    if (!(await isAdmin(context.supabase, context.userId))) {
      return { ok: false as const, error: "Admins only." };
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: row } = await supabaseAdmin
      .from("receipt_gallery_items")
      .select("image_path")
      .eq("id", data.id)
      .maybeSingle();
    const { error } = await supabaseAdmin.from("receipt_gallery_items").delete().eq("id", data.id);
    if (error) return { ok: false as const, error: error.message };
    if (row?.image_path) {
      await supabaseAdmin.storage.from(BUCKET).remove([row.image_path]);
    }
    return { ok: true as const };
  });

function decodeBase64(input: string): Uint8Array | null {
  try {
    const clean = input.includes(",") ? input.slice(input.indexOf(",") + 1) : input;
    const binary = atob(clean);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
}
