import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { createIpRateLimitMiddleware, IP_API_LIMIT, IP_API_WINDOW_SECONDS } from "./rate-limit.server";
import { z } from "zod";
import { isAdmin } from "./roles";
import type { GalleryItem } from "./gallery.server";

export type { GalleryItem };

/** Public: published gallery items with short-lived signed image URLs. */
export const listPublishedGallery = createServerFn({ method: "GET" }).handler(async () => {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { withSignedUrls } = await import("./gallery.server");
  const { data, error } = await supabaseAdmin
    .from("receipt_gallery_items")
    .select("id,title,caption,image_path,redacted,sort_order")
    .eq("published", true)
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: false });
  if (error || !data) return { items: [] as GalleryItem[] };
  return { items: await withSignedUrls(data) };
});

/** Admin: every item, published or not. */
export const adminListGallery = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    if (!(await isAdmin(context.supabase, context.userId))) {
      return { ok: false as const, error: "Admins only.", items: [] as GalleryItem[] };
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { withSignedUrls } = await import("./gallery.server");
    const { data, error } = await supabaseAdmin
      .from("receipt_gallery_items")
      .select("id,title,caption,image_path,redacted,sort_order,published")
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: false });
    if (error) return { ok: false as const, error: error.message, items: [] as GalleryItem[] };
    return { ok: true as const, error: null, items: await withSignedUrls(data ?? []) };
  });

/** Admin: upload a screenshot (base64) and create the gallery row. */
export const adminUploadGalleryItem = createServerFn({ method: "POST" })
  .middleware([
    requireSupabaseAuth,
    createIpRateLimitMiddleware("ip:api", IP_API_LIMIT, IP_API_WINDOW_SECONDS),
  ])
  .inputValidator((input) =>
    z
      .object({
        title: z.string().trim().min(1).max(120),
        caption: z.string().trim().max(400).nullable().optional(),
        redacted: z.boolean(),
        sortOrder: z.number().int().min(0).max(9999),
        published: z.boolean(),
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
    const {
      GALLERY_BUCKET,
      decodeBase64,
      hasAllowedImageSignature,
      imageExtensionForType,
      isAllowedImageType,
    } = await import("./gallery.server");
    if (!isAllowedImageType(data.contentType)) {
      return { ok: false as const, error: "Only PNG, JPEG, WEBP, GIF or AVIF images are allowed." };
    }
    const bytes = decodeBase64(data.dataBase64);
    if (!bytes) return { ok: false as const, error: "Could not read the uploaded image." };
    if (bytes.byteLength > 6 * 1024 * 1024) {
      return { ok: false as const, error: "Image is larger than 6 MB." };
    }
    if (!hasAllowedImageSignature(data.contentType, bytes)) {
      return { ok: false as const, error: "The file content does not match its image type." };
    }

    // Build the object name from the verified MIME type, never from an
    // untrusted filename extension.
    const path = `gallery/${crypto.randomUUID()}.${imageExtensionForType(data.contentType)}`;

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const up = await supabaseAdmin.storage
      .from(GALLERY_BUCKET)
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
      await supabaseAdmin.storage.from(GALLERY_BUCKET).remove([path]);
      return { ok: false as const, error: error.message };
    }
    return { ok: true as const, error: null };
  });

export const adminUpdateGalleryItem = createServerFn({ method: "POST" })
  .middleware([
    requireSupabaseAuth,
    createIpRateLimitMiddleware("ip:api", IP_API_LIMIT, IP_API_WINDOW_SECONDS),
  ])
  .inputValidator((input) =>
    z
      .object({
        id: z.string().uuid(),
        title: z.string().trim().min(1).max(120).optional(),
        caption: z.string().trim().max(400).nullable().optional(),
        redacted: z.boolean().optional(),
        sortOrder: z.number().int().min(0).max(9999).optional(),
        published: z.boolean().optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    if (!(await isAdmin(context.supabase, context.userId))) {
      return { ok: false as const, error: "Admins only." };
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin
      .from("receipt_gallery_items")
      .update({
        ...(data.title !== undefined ? { title: data.title } : {}),
        ...(data.caption !== undefined ? { caption: data.caption } : {}),
        ...(data.redacted !== undefined ? { redacted: data.redacted } : {}),
        ...(data.sortOrder !== undefined ? { sort_order: data.sortOrder } : {}),
        ...(data.published !== undefined ? { published: data.published } : {}),
      })
      .eq("id", data.id);
    if (error) return { ok: false as const, error: error.message };
    return { ok: true as const, error: null };
  });

export const adminDeleteGalleryItem = createServerFn({ method: "POST" })
  .middleware([
    requireSupabaseAuth,
    createIpRateLimitMiddleware("ip:api", IP_API_LIMIT, IP_API_WINDOW_SECONDS),
  ])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    if (!(await isAdmin(context.supabase, context.userId))) {
      return { ok: false as const, error: "Admins only." };
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { GALLERY_BUCKET } = await import("./gallery.server");
    const { data: row } = await supabaseAdmin
      .from("receipt_gallery_items")
      .select("image_path")
      .eq("id", data.id)
      .maybeSingle();
    const { error } = await supabaseAdmin.from("receipt_gallery_items").delete().eq("id", data.id);
    if (error) return { ok: false as const, error: error.message };
    if (row?.image_path) {
      await supabaseAdmin.storage.from(GALLERY_BUCKET).remove([row.image_path]);
    }
    return { ok: true as const, error: null };
  });
