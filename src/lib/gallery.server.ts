// Server-only helpers for the receipt gallery. The bucket is private, so
// images are always served through short-lived signed URLs.
export const GALLERY_BUCKET = "receipt-gallery";
const SIGNED_URL_TTL = 60 * 60; // 1 hour

export type GalleryItem = {
  id: string;
  title: string;
  caption: string | null;
  redacted: boolean;
  sort_order: number;
  published?: boolean;
  url: string | null;
};

type GalleryRow = {
  id: string;
  title: string;
  caption: string | null;
  image_path: string;
  redacted: boolean;
  sort_order: number;
  published?: boolean;
};

export async function withSignedUrls(rows: GalleryRow[]): Promise<GalleryItem[]> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return Promise.all(
    rows.map(async (r) => {
      let url: string | null = null;
      try {
        const signed = await supabaseAdmin.storage
          .from(GALLERY_BUCKET)
          .createSignedUrl(r.image_path, SIGNED_URL_TTL);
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

export function decodeBase64(input: string): Uint8Array | null {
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

export function isAllowedImageType(contentType: string): boolean {
  return /^image\/(png|jpeg|webp|gif|avif)$/.test(contentType);
}
