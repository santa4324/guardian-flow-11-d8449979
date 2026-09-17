import assert from "node:assert/strict";
import test from "node:test";
import {
  decodeJwtRole,
  findSecretMatches,
  REDACT_PLACEHOLDER,
  redactSecretsOnLine,
} from "../src/lib/secret-detection.ts";

// --- helpers -------------------------------------------------------------

function b64url(obj: object): string {
  return Buffer.from(JSON.stringify(obj), "utf-8")
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function makeJwt(payload: object): string {
  return `${b64url({ alg: "HS256", typ: "JWT" })}.${b64url(payload)}.sig_${"x".repeat(24)}`;
}

const ANON_KEY = makeJwt({
  iss: "supabase",
  ref: "demo-project",
  role: "anon",
  iat: 1_758_000_000,
  exp: 1_900_000_000,
});

const SERVICE_ROLE_KEY = makeJwt({
  iss: "supabase",
  ref: "demo-project",
  role: "service_role",
  iat: 1_758_000_000,
  exp: 1_900_000_000,
});

// --- role decoding ---------------------------------------------------------

test("decodeJwtRole reads the role claim from a Supabase-style token", () => {
  assert.equal(decodeJwtRole(ANON_KEY), "anon");
  assert.equal(decodeJwtRole(SERVICE_ROLE_KEY), "service_role");
});

test("decodeJwtRole returns null for garbage and role-less tokens", () => {
  assert.equal(decodeJwtRole("not-a-jwt"), null);
  assert.equal(decodeJwtRole("a.b.c"), null);
  assert.equal(decodeJwtRole(makeJwt({ sub: "user-1" })), null);
});

// --- the exact dogfood regressions -----------------------------------------

test("committed anon/publishable Supabase key is NOT flagged (was SEC-004/007 false critical)", () => {
  const line = `SUPABASE_PUBLISHABLE_KEY="${ANON_KEY}"`;
  const matches = findSecretMatches(line, true);
  assert.equal(matches.length, 0, `expected no matches, got: ${JSON.stringify(matches)}`);
});

test("VITE_ publishable key is NOT flagged either", () => {
  const line = `VITE_SUPABASE_PUBLISHABLE_KEY=${ANON_KEY}`;
  assert.equal(findSecretMatches(line, true).length, 0);
});

test("verified service_role JWT is flagged once as critical", () => {
  const line = `SUPABASE_SERVICE_ROLE_KEY="${SERVICE_ROLE_KEY}"`;
  const matches = findSecretMatches(line, true);
  assert.equal(matches.length, 1);
  assert.equal(matches[0].severity, "critical");
  assert.equal(matches[0].kind, "jwt_service_role");
  assert.match(matches[0].pattern, /verified/i);
});

test("non-Supabase JWT still reported as Exposed JWT (high, not critical)", () => {
  const line = `AUTH_COOKIE=${makeJwt({ sub: "someone", scope: "read" })}`;
  const matches = findSecretMatches(line, true);
  assert.ok(matches.length >= 1);
  assert.equal(matches[0].pattern, "Exposed JWT");
  assert.equal(matches[0].severity, "high");
});

test("env-var heuristic catches secrets the provider patterns missed (OAUTH_TOKEN_ENCRYPTION_KEY, POLAR_WEBHOOK_SECRET_SANDBOX)", () => {
  const encryptionKey = `OAUTH_TOKEN_ENCRYPTION_KEY="${"k".repeat(43)}"`;
  const webhookSecret = `POLAR_WEBHOOK_SECRET_SANDBOX="whsec_${"y".repeat(36)}"`;

  const km = findSecretMatches(encryptionKey, true);
  assert.equal(km.length, 1);
  assert.match(km[0].pattern, /OAUTH_TOKEN_ENCRYPTION_KEY/);
  assert.equal(km[0].severity, "critical"); // encryption key of stored tokens

  const wm = findSecretMatches(webhookSecret, true);
  assert.equal(wm.length, 1);
  assert.match(wm[0].pattern, /POLAR_WEBHOOK_SECRET_SANDBOX/);
  assert.equal(wm[0].severity, "high");
});

test("hardcoded provider secrets still detected (GitHub PAT, client secret)", () => {
  const pat = findSecretMatches(`GITHUB_TOKEN=ghp_${"A".repeat(36)}`, true);
  assert.equal(pat[0].pattern, "GitHub PAT");
  assert.equal(pat[0].severity, "critical");

  const clientSecret = findSecretMatches(`GITHUB_CLIENT_SECRET=${"s".repeat(34)}p80`, true);
  assert.ok(clientSecret.length >= 1);
  assert.equal(clientSecret[0].severity, "high"); // name-based match: real, not infra-granting
});

// --- allowlists -------------------------------------------------------------

test("public/placeholder names and values are never flagged", () => {
  assert.equal(findSecretMatches(`VITE_TURNSTILE_SITE_KEY="0x4AAAAAAA_site"`, true).length, 0);
  assert.equal(findSecretMatches(`SUPABASE_ANON_KEY=${ANON_KEY}`, true).length, 0);
  assert.equal(findSecretMatches(`OPENAI_API_KEY="your-key-here"`, true).length, 0);
  assert.equal(findSecretMatches(`STRIPE_SECRET_KEY="<paste-your-secret-key>"`, true).length, 0);
  assert.equal(findSecretMatches(`POLAR_ACCESS_TOKEN="${"x".repeat(10)}"`, true).length, 0); // too short
});

test("harmless *_URL / *_ID names are not flagged even though they contain the word TOKEN/SECRET", () => {
  assert.equal(
    findSecretMatches(`GITHUB_TOKEN_URL="https://github.com/login/token"`, true).length,
    0,
  );
  assert.equal(findSecretMatches(`POLAR_WEBHOOK_SECRET_ID="whid_1234567890"`, true).length, 0);
});

test("name heuristic is disabled outside .env files", () => {
  const line = `const OAUTH_TOKEN_ENCRYPTION_KEY = "${"k".repeat(43)}";`;
  const matches = findSecretMatches(line, false);
  assert.ok(!matches.some((m) => m.kind === "env_credential"));
});

// --- dedupe -----------------------------------------------------------------

test("one finding per line: a line matching two patterns yields a single strongest match", () => {
  const line = `api_key = "${SERVICE_ROLE_KEY}"`; // matches Hardcoded API Key AND the JWT
  const matches = findSecretMatches(line, true);
  assert.equal(matches.length, 1);
  assert.equal(matches[0].severity, "critical");
});

// --- redaction --------------------------------------------------------------

test("redactSecretsOnLine replaces only the secret span and keeps the assignment valid", () => {
  const line = `GITHUB_CLIENT_SECRET=${"s".repeat(34)}p80`;
  const out = redactSecretsOnLine(line);
  assert.match(out, /^GITHUB_CLIENT_SECRET=REDACTED_BY_STACKSHIELD$/);
  assert.ok(!out.includes("s".repeat(10)));
});

test("redactSecretsOnLine handles a service_role JWT value and strips quotes", () => {
  const line = `SUPABASE_SERVICE_ROLE_KEY="${SERVICE_ROLE_KEY}"`;
  const out = redactSecretsOnLine(line);
  assert.match(out, /^SUPABASE_SERVICE_ROLE_KEY="?REDACTED_BY_STACKSHIELD"?$/);
  assert.ok(!out.includes(b64url({ role: "service_role" }).slice(0, 12)));
});

test("redactSecretsOnLine leaves clean lines untouched", () => {
  const line = `SUPABASE_PUBLISHABLE_KEY="${ANON_KEY}"`;
  assert.equal(redactSecretsOnLine(line), line);
});

// --- regression: auto-fix must never corrupt the variable name --------------
// Dogfood incident 2026-09-17: merging redact PRs for quoted values produced
// `POLAR_SANDBOX_REDACTED_BY_STACKSHIELD` — the generic "Hardcoded Token"
// pattern had matched `TOKEN="…"` starting INSIDE the variable name, and
// redaction replaced the name suffix along with the value.

test("redaction of a quoted value keeps the variable name intact (name ends in TOKEN)", () => {
  const secret = `polar_oa_${"x".repeat(40)}OVT3`;
  const line = `POLAR_SANDBOX_TOKEN="${secret}"`;
  const matches = findSecretMatches(line, true);
  assert.equal(matches.length, 1, `expected exactly the value match, got ${JSON.stringify(matches)}`);
  assert.equal(line.slice(matches[0].start, matches[0].end), secret, "match span must be the value only");
  const out = redactSecretsOnLine(line);
  assert.match(out, /^POLAR_SANDBOX_TOKEN="REDACTED_BY_STACKSHIELD"$/);
});

test("redaction of a quoted value keeps the variable name intact (name ends in SECRET_KEY)", () => {
  const secret = `0x4AAAA${"A".repeat(22)}MfM`;
  const line = `TURNSTILE_SECRET_KEY="${secret}"`;
  const matches = findSecretMatches(line, true);
  assert.equal(matches.length, 1);
  assert.equal(line.slice(matches[0].start, matches[0].end), secret);
  assert.equal(redactSecretsOnLine(line), `TURNSTILE_SECRET_KEY="REDACTED_BY_STACKSHIELD"`);
});

test("value matches inside the assignment win over name-spanning generic matches", () => {
  // The JWT is a real value match; the generic pattern would span from inside
  // the name to the end of the value — it must be dropped, not reported.
  const line = `SUPABASE_SERVICE_ROLE_KEY="${SERVICE_ROLE_KEY}"`;
  const matches = findSecretMatches(line, true);
  assert.equal(matches.length, 1);
  assert.equal(matches[0].kind, "jwt_service_role");
  assert.equal(redactSecretsOnLine(line), `SUPABASE_SERVICE_ROLE_KEY="${REDACT_PLACEHOLDER}"`);
});
