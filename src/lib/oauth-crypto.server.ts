/**
 * AES-256-GCM encryption for provider OAuth tokens.
 *
 * Server-only. Never import from a route component or *.functions.ts module
 * scope — it reads secrets from process.env.
 *
 * Key: OAUTH_TOKEN_ENCRYPTION_KEY — a dedicated secret, independent of
 * BYOK_ENCRYPTION_KEY, so rotating one store never breaks the other.
 * Fails loudly when unset — we never persist a token in plaintext.
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "crypto";

function key(): Buffer {
  const secret = process.env["OAUTH_TOKEN_ENCRYPTION_KEY"];
  if (!secret || secret.length < 16) {
    throw new Error("OAUTH_TOKEN_ENCRYPTION_KEY is not configured");
  }
  return createHash("sha256").update(secret, "utf8").digest();
}

export function encryptToken(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const ct = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  // Envelope: v1 | iv(12) | tag(16) | ciphertext
  return "v1:" + Buffer.concat([iv, cipher.getAuthTag(), ct]).toString("base64");
}

export function decryptToken(blob: string): string {
  if (!blob || !blob.startsWith("v1:")) {
    throw new Error("Stored token uses an unsupported format. Reconnect required.");
  }
  const buf = Buffer.from(blob.slice(3), "base64");
  const decipher = createDecipheriv("aes-256-gcm", key(), buf.subarray(0, 12));
  decipher.setAuthTag(buf.subarray(12, 28));
  try {
    return Buffer.concat([decipher.update(buf.subarray(28)), decipher.final()]).toString("utf8");
  } catch {
    // Wrong key (e.g. OAUTH_TOKEN_ENCRYPTION_KEY was rotated) or corrupted blob —
    // GCM auth fails. Surface a user-actionable error instead of a raw crypto
    // failure; reconnecting re-encrypts the token with the current key.
    throw new Error("Stored token could not be decrypted. Please reconnect the provider.");
  }
}

export function encryptionConfigured(): boolean {
  try {
    key();
    return true;
  } catch {
    return false;
  }
}
