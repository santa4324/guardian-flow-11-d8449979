/**
 * Canonical public origin used for redirects and externally visible URLs.
 *
 * Request Host / X-Forwarded-Host headers are attacker-controlled unless a
 * proxy explicitly overwrites them. Never construct an OAuth callback,
 * checkout return URL, or canonical link from those headers.
 */
const DEFAULT_APP_ORIGIN = "https://stackshield.org";

function normalizeOrigin(value: string): string | null {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.pathname !== "/" || url.search || url.hash) {
      return null;
    }
    return url.origin;
  } catch {
    return null;
  }
}

export function trustedAppOrigin(): string {
  return normalizeOrigin(process.env.STACKSHIELD_APP_ORIGIN ?? "") ?? DEFAULT_APP_ORIGIN;
}

/** True only for the exact deployed origin. */
export function isTrustedAppOrigin(value: string): boolean {
  return normalizeOrigin(value) === trustedAppOrigin();
}
