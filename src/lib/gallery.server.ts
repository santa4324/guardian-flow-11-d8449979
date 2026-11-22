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

/**
 * Do not trust the MIME type supplied by a browser. Confirm the decoded bytes
 * have the expected image signature before they are written to Storage.
 */
export function hasAllowedImageSignature(contentType: string, bytes: Uint8Array): boolean {
  const startsWith = (...expected: number[]) =>
    bytes.length >= expected.length && expected.every((byte, index) => bytes[index] === byte);

  switch (contentType) {
    case "image/png":
      return startsWith(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
    case "image/jpeg":
      return startsWith(0xff, 0xd8, 0xff);
    case "image/gif":
      return (
        startsWith(0x47, 0x49, 0x46, 0x38, 0x37, 0x61) ||
        startsWith(0x47, 0x49, 0x46, 0x38, 0x39, 0x61)
      );
    case "image/webp":
      return (
        bytes.length >= 12 &&
        String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" &&
        String.fromCharCode(...bytes.slice(8, 12)) === "WEBP"
      );
    case "image/avif":
      // ISO Base Media files begin with a box length followed by `ftyp`. AVIF
      // uses either the avif or avis compatible brand in that first box.
      return (
        bytes.length >= 16 &&
        String.fromCharCode(...bytes.slice(4, 8)) === "ftyp" &&
        ["avif", "avis"].includes(String.fromCharCode(...bytes.slice(8, 12)))
      );
    default:
      return false;
  }
}

export function imageExtensionForType(contentType: string): string {
  return contentType === "image/jpeg" ? "jpg" : contentType.slice("image/".length);
}
