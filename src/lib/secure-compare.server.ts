/**
 * Timing-safe secret comparison for server-side checks.
 *
 * Comparing secrets with `===` leaks timing information about the shared
 * prefix. Hashing both sides with SHA-256 first normalizes the length and
 * distributes differences evenly, then timingSafeEqual performs the actual
 * constant-time comparison.
 *
 * Server-only (node:crypto via nodejs_compat). Import from route handlers
 * and server functions only.
 */
import { createHash, timingSafeEqual } from "crypto";

export function secretsMatch(a: string | null | undefined, b: string | null | undefined): boolean {
  if (typeof a !== "string" || typeof b !== "string" || a.length === 0 || b.length === 0) {
    return false;
  }
  const ha = createHash("sha256").update(a, "utf8").digest();
  const hb = createHash("sha256").update(b, "utf8").digest();
  return timingSafeEqual(ha, hb);
}
