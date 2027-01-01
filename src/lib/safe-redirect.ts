/** Allow only same-site paths, so a ?redirect= value cannot send users to another site. */
export function safeRedirectPath(raw: string | null | undefined, fallback = "/scan"): string {
  if (!raw) return fallback;
  const v = raw.trim();
  if (!v.startsWith("/") || v.startsWith("//") || v.includes("\\")) return fallback;
  if (v.startsWith("/login") || v.startsWith("/signup")) return fallback;
  return v;
}
