/**
 * Render-time redaction helpers.
 *
 * Used by the remediation receipt so a user can screenshot / share a receipt
 * without leaking their Supabase project ref, repo name, deployment URLs or
 * any key fragment that survived into a target/detail string.
 *
 * Purely cosmetic: nothing here touches stored data, it only masks strings
 * at render time.
 */

const MASK = "\u2022\u2022\u2022\u2022\u2022\u2022";

const RULES: { re: RegExp; to: string }[] = [
  // Provider / API keys and tokens (before generic rules).
  { re: /\b(sk|pk)-[A-Za-z0-9_-]{8,}/g, to: `$1-${MASK}` },
  { re: /\b(ghp|gho|ghu|ghs|ghr|github_pat)_[A-Za-z0-9_]{8,}/gi, to: `$1_${MASK}` },
  { re: /\b(sbp|sb_secret|sb_publishable|eyJ)[A-Za-z0-9._-]{8,}/g, to: `$1_${MASK}` },
  // URLs -> scheme + mask (keeps the reader oriented, hides the host/path).
  { re: /\bhttps?:\/\/[^\s"'<>)\]]+/gi, to: `https://${MASK}` },
  // Bare hostnames like abcd1234.supabase.co / my-app.vercel.app
  {
    re: /\b[a-z0-9][a-z0-9-]*\.(supabase\.(co|com)|vercel\.app|lovable\.app)\b/gi,
    to: `${MASK}.$1`,
  },
  // GitHub owner/repo pairs.
  {
    re: /\b[A-Za-z0-9](?:[A-Za-z0-9._-]{0,38})\/[A-Za-z0-9](?:[A-Za-z0-9._-]{0,99})\b/g,
    to: `${MASK}/${MASK}`,
  },
  // Supabase project refs: exactly 20 lowercase letters.
  { re: /\b[a-z]{20}\b/g, to: MASK },
  // Trailing key fragments such as "…a1b2" or "ends in a1b2".
  { re: /(\u2026|\.\.\.)\s*[A-Za-z0-9]{3,6}\b/g, to: `$1${MASK}` },
  // Long opaque hex / base64-ish blobs.
  { re: /\b[A-Fa-f0-9]{16,}\b/g, to: MASK },
  { re: /\b[A-Za-z0-9_-]{28,}\b/g, to: MASK },
];

export function redactText(input: string): string {
  let out = input;
  for (const { re, to } of RULES) out = out.replace(re, to);
  return out;
}

/** Convenience: mask only when the redacted flag is on. */
export function redactIf(redacted: boolean, value: string | null | undefined): string {
  const s = value ?? "";
  return redacted ? redactText(s) : s;
}
