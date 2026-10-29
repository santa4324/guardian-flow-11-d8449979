import assert from "node:assert/strict";
import test from "node:test";
import {
  analyzePage,
  calculateGrade,
  classifyJwtToken,
  findSecretFindings,
  redactSecret,
} from "../src/lib/instant-scan-core.ts";
import { fetchPublicPage, validateTargetUrl } from "../src/lib/ssrf-guard.ts";

// --- helpers ---------------------------------------------------------------
// Synthetic values only. Never put a real credential in this file.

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

const FAKE_SK_LIVE = `sk_live_${"A1".repeat(12)}`;
const FAKE_AWS_KEY = `AKIA${"Q".repeat(16)}`;

/** The URL that started this: Lovable injects this on every project page. */
const LOVABLE_CONTEXT_TOKEN = makeJwt({
  project_id: "0f0f0f0f-0000-0000-0000-000000000000",
  artifact_kind: "web_app",
  artifact_id: "11111111-1111-1111-1111-111111111111",
  commit_sha: "0".repeat(40),
  exp: 1_900_000_000,
});

const LOVABLE_HTML = `<!doctype html><html><body>
<div data-context-token="v1.${LOVABLE_CONTEXT_TOKEN}"></div>
<script>window.__APP__ = {}</script>
</body></html>`;

const LOVABLE_HEADERS: Record<string, string> = {
  server: "cloudflare",
  "content-type": "text/html; charset=utf-8",
  "x-powered-by": "lovable",
};

function severities(findings: Array<{ severity: string }>): string[] {
  return findings.map((f) => f.severity);
}

// --- 1. JWT / token false positives ---------------------------------------

test("platform-injected data-context-token JWT is not reported as a secret", () => {
  const findings = findSecretFindings(LOVABLE_HTML);
  assert.equal(
    findings.length,
    0,
    `expected no secret findings, got ${JSON.stringify(findings.map((f) => f.message))}`,
  );
});

test("metadata-only JWT outside an attribute is still ignored", () => {
  const bare = `<script>window.t = "${LOVABLE_CONTEXT_TOKEN}";</script>`;
  assert.equal(findSecretFindings(bare).length, 0);
});

test("synthetic service_role JWT is critical", () => {
  const jwt = makeJwt({ iss: "supabase", ref: "demo", role: "service_role", exp: 1_900_000_000 });
  const findings = findSecretFindings(`<script>const k = "${jwt}"</script>`);
  assert.equal(findings.length, 1);
  assert.equal(findings[0].severity, "critical");
  assert.equal(findings[0].confidence, "high");
});

test("synthetic anon JWT is info only, never critical", () => {
  const jwt = makeJwt({ iss: "supabase", ref: "demo", role: "anon", exp: 1_900_000_000 });
  const findings = findSecretFindings(`<script>const k = "${jwt}"</script>`);
  assert.equal(findings.length, 1);
  assert.equal(findings[0].severity, "info");
  assert.match(findings[0].detail, /RLS/i);
});

test("unknown JWT with no clear role is low confidence and needs manual review", () => {
  const jwt = makeJwt({ sub: "someone", tenant: "acme", exp: 1_900_000_000 });
  const findings = findSecretFindings(`<script>const k = "${jwt}"</script>`);
  assert.equal(findings.length, 1);
  assert.equal(findings[0].severity, "low");
  assert.equal(findings[0].confidence, "low");
  assert.match(findings[0].message, /needs manual review/i);
});

test("classifyJwtToken returns null for a malformed token instead of throwing", () => {
  assert.equal(classifyJwtToken("eyJhbGci.eyJ@@@not-base64.sig"), null);
  assert.equal(classifyJwtToken("not-a-jwt"), null);
});

test("fake live payment key and AWS key ID are critical", () => {
  const html = `<script>const s = "${FAKE_SK_LIVE}"; const a = "${FAKE_AWS_KEY}";</script>`;
  const findings = findSecretFindings(html);
  assert.equal(findings.length, 2);
  assert.deepEqual(severities(findings).sort(), ["critical", "critical"]);
  for (const f of findings) assert.equal(f.confidence, "high");
});

test("private key blocks are critical", () => {
  const findings = findSecretFindings("-----BEGIN RSA PRIVATE KEY-----\nMIIE...");
  assert.equal(findings.length, 1);
  assert.equal(findings[0].severity, "critical");
});

test("a generic long string that matches no known format is not a finding", () => {
  const html = `<script>const token = "${"z".repeat(64)}";</script>`;
  assert.equal(findSecretFindings(html).length, 0);
});

test("findings never contain the full secret", () => {
  const findings = findSecretFindings(`<script>const s = "${FAKE_SK_LIVE}";</script>`);
  assert.equal(findings.length, 1);
  const serialized = JSON.stringify(findings[0]);
  assert.ok(!serialized.includes(FAKE_SK_LIVE), "full secret leaked into finding");
  assert.ok(findings[0].detail.includes(FAKE_SK_LIVE.slice(0, 6)));
  assert.ok(findings[0].detail.includes(FAKE_SK_LIVE.slice(-4)));
});

test("redactSecret keeps only the first 6 and last 4 characters", () => {
  assert.equal(redactSecret(FAKE_SK_LIVE), `${FAKE_SK_LIVE.slice(0, 6)}…${FAKE_SK_LIVE.slice(-4)}`);
});

// --- 2. Security headers ---------------------------------------------------

test("lovable-style headers on *.lovable.app produce info-level findings only, never F", () => {
  const result = analyzePage({
    url: "https://your-fitness-tribe.lovable.app/",
    html: LOVABLE_HTML,
    headers: LOVABLE_HEADERS,
  });
  assert.ok(result.findings.length > 0, "expected missing-header findings");
  assert.deepEqual([...new Set(severities(result.findings))], ["info"]);
  assert.notEqual(result.grade, "F");
});

test("missing headers on a non-platform host keep their real severity", () => {
  const result = analyzePage({
    url: "https://example.com/",
    html: "<html></html>",
    headers: { "content-type": "text/html" },
  });
  const header = result.findings.filter((f) => f.category === "header");
  assert.ok(header.some((f) => f.severity === "high"));
  assert.ok(!header.some((f) => f.severity === "info"));
});

test("X-XSS-Protection is no longer checked", () => {
  const result = analyzePage({
    url: "https://example.com/",
    html: "<html></html>",
    headers: {
      "content-security-policy": "default-src 'self'",
      "x-frame-options": "DENY",
      "x-content-type-options": "nosniff",
      "strict-transport-security": "max-age=31536000",
      "referrer-policy": "no-referrer",
    },
  });
  assert.ok(!result.findings.some((f) => /x-xss/i.test(f.message)));
});

test("Server header with a version number is a finding; a bare product name is not", () => {
  const base = { url: "https://example.com/", html: "<html></html>" };
  const withVersion = analyzePage({ ...base, headers: { server: "nginx/1.18.0" } });
  assert.ok(withVersion.findings.some((f) => /server/i.test(f.message) && f.category === "config"));

  const bareName = analyzePage({ ...base, headers: { server: "cloudflare" } });
  assert.ok(!bareName.findings.some((f) => /server header/i.test(f.message)));
});

// --- 3. Grading ------------------------------------------------------------

test("header findings alone can never produce an F", () => {
  const result = analyzePage({
    url: "https://example.com/",
    html: "<html></html>",
    headers: { server: "nginx/1.18.0", "x-powered-by": "PHP/7.4.3" },
  });
  assert.ok(result.findings.every((f) => f.category !== "secret"));
  assert.notEqual(result.grade, "F");
});

test("a critical secret produces F", () => {
  const grade = calculateGrade([
    {
      id: "secret-1",
      severity: "critical",
      confidence: "high",
      category: "secret",
      message: "Stripe Live Secret Key found in page source",
      detail: "",
    },
  ]);
  assert.equal(grade, "F");
});

test("a clean page grades A", () => {
  const result = analyzePage({
    url: "https://example.com/",
    html: "<html><head><title>ok</title></head></html>",
    headers: {
      "content-security-policy": "default-src 'self'",
      "x-frame-options": "DENY",
      "x-content-type-options": "nosniff",
      "strict-transport-security": "max-age=31536000",
      "referrer-policy": "no-referrer",
    },
  });
  assert.deepEqual(result.findings, []);
  assert.equal(result.grade, "A");
});

test("every finding carries a confidence value and low confidence is never critical", () => {
  const result = analyzePage({
    url: "https://your-fitness-tribe.lovable.app/",
    html: `<script>const t = "${makeJwt({ sub: "someone", tenant: "acme" })}"</script>`,
    headers: LOVABLE_HEADERS,
  });
  for (const f of result.findings) {
    assert.ok(["high", "medium", "low"].includes(f.confidence), `bad confidence: ${f.confidence}`);
    if (f.confidence === "low") assert.notEqual(f.severity, "critical");
  }
});

// --- 4. SSRF ---------------------------------------------------------------

const privateResolver = async (): Promise<string[]> => ["10.1.2.3"];
const publicResolver = async (): Promise<string[]> => ["93.184.216.34"];

test("loopback, private, link-local and metadata literals are rejected", async () => {
  for (const url of [
    "http://localhost/",
    "http://127.0.0.1/",
    "http://10.0.0.1/",
    "http://192.168.1.1/",
    "http://172.16.0.1/",
    "http://169.254.169.254/latest/meta-data/",
    "http://[::1]/",
    "http://[fd00::1]/",
  ]) {
    await assert.rejects(() => validateTargetUrl(url, publicResolver), /blocked|not allowed/i, url);
  }
});

test("non-HTTP schemes and non-standard ports are rejected", async () => {
  await assert.rejects(() => validateTargetUrl("ftp://example.com/", publicResolver));
  await assert.rejects(() => validateTargetUrl("file:///etc/passwd", publicResolver));
  await assert.rejects(() => validateTargetUrl("https://example.com:8443/", publicResolver));
});

test("a hostname resolving to a private IP is rejected", async () => {
  await assert.rejects(
    () => validateTargetUrl("https://rebind.example.com/", privateResolver),
    /blocked/i,
  );
});

test("a public hostname passes validation", async () => {
  const url = await validateTargetUrl("https://example.com/", publicResolver);
  assert.equal(url.hostname, "example.com");
});

test("a redirect into the private network is rejected", async () => {
  const fetchImpl = (async () =>
    new Response(null, {
      status: 302,
      headers: { location: "http://169.254.169.254/latest/meta-data/" },
    })) as unknown as typeof fetch;

  await assert.rejects(
    () =>
      fetchPublicPage("https://example.com/", {
        resolver: publicResolver,
        fetchImpl,
      }),
    /blocked/i,
  );
});

test("more than 3 redirects is rejected", async () => {
  let hop = 0;
  const fetchImpl = (async () => {
    hop += 1;
    return new Response(null, {
      status: 302,
      headers: { location: `https://example.com/hop-${hop}` },
    });
  }) as unknown as typeof fetch;

  await assert.rejects(
    () => fetchPublicPage("https://example.com/", { resolver: publicResolver, fetchImpl }),
    /redirect/i,
  );
});

test("response body is truncated at the configured byte cap", async () => {
  const big = "a".repeat(50_000);
  const fetchImpl = (async () =>
    new Response(big, {
      status: 200,
      headers: { "content-type": "text/html" },
    })) as unknown as typeof fetch;

  const page = await fetchPublicPage("https://example.com/", {
    resolver: publicResolver,
    fetchImpl,
    maxBytes: 1024,
  });
  assert.equal(page.html.length, 1024);
});
