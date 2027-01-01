import assert from "node:assert/strict";
import test from "node:test";
import { runPassiveScan, scoreFindings } from "../src/lib/passive-scan.ts";
import type { Finding } from "../src/lib/instant-scan-core.ts";

// Synthetic fixtures only. No real host or credential is contacted.

type Fixture = {
  status?: number;
  body?: string | null;
  headers?: Record<string, string>;
  setCookie?: string[];
};

const CLEAN_HEADERS: Record<string, string> = {
  "content-type": "text/html",
  "content-security-policy": "default-src 'self'",
  "x-frame-options": "DENY",
  "x-content-type-options": "nosniff",
  "strict-transport-security": "max-age=31536000",
  "referrer-policy": "no-referrer",
};

function fixtureFetch(routes: Record<string, Fixture>) {
  return (async (input: RequestInfo | URL): Promise<Response> => {
    const url =
      typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const route =
      routes[url] ?? routes[url.replace(/\/$/, "")] ?? routes[`${url.replace(/\/$/, "")}/`];
    if (!route) return new Response("not found", { status: 404 });
    const headers = new Headers(route.headers ?? {});
    for (const cookie of route.setCookie ?? []) headers.append("set-cookie", cookie);
    return new Response(route.body ?? null, { status: route.status ?? 200, headers });
  }) as unknown as typeof fetch;
}

async function scan(routes: Record<string, Fixture>, url = "https://shop.example/") {
  const res = await runPassiveScan(url, {
    fetchImpl: fixtureFetch(routes),
    resolver: async () => ["93.184.216.34"],
    now: new Date("2027-01-01T00:00:00Z"),
  });
  assert.ok(res.ok, !res.ok ? res.error : "");
  return res;
}

function b64url(obj: object): string {
  return Buffer.from(JSON.stringify(obj), "utf-8")
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

const ANON_JWT = `${b64url({ alg: "HS256", typ: "JWT" })}.${b64url({
  iss: "supabase",
  ref: "demo",
  role: "anon",
  exp: 1_900_000_000,
})}.sig_${"x".repeat(24)}`;

const FAKE_STRIPE = `sk_live_${"A1".repeat(12)}`;

function baseRoutes(): Record<string, Fixture> {
  return {
    "https://shop.example/": {
      status: 200,
      headers: CLEAN_HEADERS,
      body: "<!doctype html><html><head><title>Shop</title></head><body>store</body></html>",
    },
    "https://shop.example/.env": { status: 404, body: "" },
    "https://shop.example/.git/HEAD": { status: 404, body: "" },
    "http://shop.example/": { status: 301, headers: { location: "https://shop.example/" } },
  };
}

test("score and grade reflect findings and never treat info as risk", () => {
  const infoOnly: Finding[] = [
    {
      id: "1",
      severity: "info",
      confidence: "high",
      category: "config",
      message: "x",
      detail: "x",
    },
  ];
  const clean = scoreFindings(infoOnly);
  assert.equal(clean.score, 100);
  assert.equal(clean.grade, "A");

  const withCritical: Finding[] = [
    {
      id: "1",
      severity: "critical",
      confidence: "high",
      category: "secret",
      message: "x",
      detail: "x",
    },
  ];
  const bad = scoreFindings(withCritical);
  assert.ok(bad.score <= 75);
  assert.equal(bad.grade, "F");
});

test("multi-page crawl finds a secret on a linked page", async () => {
  const routes = baseRoutes();
  routes["https://shop.example/"] = {
    status: 200,
    headers: CLEAN_HEADERS,
    body: `<!doctype html><html><head></head><body>
      <a href="/about">About</a>
      <script src="/assets/app.js"></script>
    </body></html>`,
  };
  routes["https://shop.example/about"] = {
    status: 200,
    headers: CLEAN_HEADERS,
    body: `<!doctype html><html><body>About <script>const k="${FAKE_STRIPE}"</script></body></html>`,
  };
  routes["https://shop.example/assets/app.js"] = { body: "console.log(1)" };

  const res = await scan(routes);
  assert.ok(res.checked.some((c) => /Pages scanned \(2\)/.test(c)));
  assert.ok(res.findings.some((f) => f.ruleId === "secret.stripe_live_key"));
  assert.ok(!JSON.stringify(res).includes(FAKE_STRIPE));
});

test("extra sensitive paths: /.git/config and /backup.sql are reported", async () => {
  const routes = baseRoutes();
  routes["https://shop.example/.git/config"] = {
    status: 200,
    body: "[core]\n\trepositoryformatversion = 0\n\tfilemode = true\n",
  };
  routes["https://shop.example/backup.sql"] = {
    status: 200,
    body: "CREATE TABLE users (id int);\nINSERT INTO users VALUES (1);\n",
  };
  const res = await scan(routes);
  assert.ok(res.findings.some((f) => f.ruleId === "exposure.git_config"));
  assert.ok(res.findings.some((f) => f.ruleId === "exposure.sql_dump"));
  assert.ok(res.checked.some((c) => /Sensitive paths \(10 checked\)/.test(c)));
});

test("DNS and domain checks: missing SPF/DMARC and an expiring domain", async () => {
  const routes = baseRoutes();
  routes["https://cloudflare-dns.com/dns-query?name=shop.example&type=TXT"] = {
    status: 200,
    headers: { "content-type": "application/dns-json" },
    body: JSON.stringify({ Status: 0, Answer: [] }),
  };
  routes["https://cloudflare-dns.com/dns-query?name=_dmarc.shop.example&type=TXT"] = {
    status: 200,
    headers: { "content-type": "application/dns-json" },
    body: JSON.stringify({ Status: 0, Answer: [] }),
  };
  routes["https://rdap.org/domain/shop.example"] = {
    status: 200,
    headers: { "content-type": "application/rdap+json" },
    body: JSON.stringify({
      events: [{ eventAction: "expiration", eventDate: "2027-01-10T00:00:00Z" }],
    }),
  };
  const res = await scan(routes);
  assert.ok(res.findings.some((f) => f.ruleId === "dns.missing_spf"));
  assert.ok(res.findings.some((f) => f.ruleId === "dns.missing_dmarc"));
  const exp = res.findings.find((f) => f.ruleId === "domain.expiring");
  assert.ok(exp);
  assert.match(exp.message, /expires in 9 days/);
});

test("visibility reports AI crawler blocks and noindex", async () => {
  const routes = baseRoutes();
  routes["https://shop.example/"] = {
    status: 200,
    headers: { ...CLEAN_HEADERS, "x-robots-tag": "noindex" },
    body: `<!doctype html><html><head><title>Shop</title>
      <meta name="description" content="A shop"></head><body>store</body></html>`,
  };
  routes["https://shop.example/robots.txt"] = {
    status: 200,
    body: "User-agent: GPTBot\nDisallow: /\n\nUser-agent: *\nAllow: /\n",
  };
  routes["https://shop.example/sitemap.xml"] = {
    status: 200,
    body: `<?xml version="1.0"?><urlset></urlset>`,
  };

  const res = await scan(routes);
  assert.ok(res.visibility);
  assert.equal(res.visibility.robotsTxt, true);
  assert.equal(res.visibility.sitemap, true);
  assert.equal(res.visibility.noindex, true);
  assert.equal(res.visibility.title, "Shop");
  assert.equal(res.visibility.description, "A shop");
  assert.deepEqual(res.visibility.robotsBlocksAi, ["GPTBot"]);
});

test("Supabase read-only count flags public tables without naming them", async () => {
  const routes = baseRoutes();
  routes["https://shop.example/"] = {
    status: 200,
    headers: CLEAN_HEADERS,
    body: `<!doctype html><html><head><script src="/assets/app.js"></script></head><body>store</body></html>`,
  };
  routes["https://shop.example/assets/app.js"] = {
    body: `const url="https://abcdefghijklmnop.supabase.co";const key="${ANON_JWT}";`,
  };
  routes["https://abcdefghijklmnop.supabase.co/rest/v1/"] = {
    status: 200,
    headers: { "content-type": "application/openapi+json" },
    body: JSON.stringify({ openapi: "3.0", paths: { "/profiles": {}, "/secret": {} } }),
  };
  routes["https://abcdefghijklmnop.supabase.co/rest/v1/profiles?select=id&limit=0"] = {
    status: 200,
    headers: { "content-range": "*/42" },
    body: "[]",
  };
  routes["https://abcdefghijklmnop.supabase.co/rest/v1/secret?select=id&limit=0"] = {
    status: 200,
    headers: { "content-range": "*/0" },
    body: "[]",
  };

  const res = await scan(routes);
  const open = res.findings.find((f) => f.ruleId === "exposure.supabase_open_table");
  assert.ok(open, JSON.stringify(res.findings.map((f) => f.ruleId)));
  assert.equal(open.severity, "high");
  assert.match(open.message, /1 Supabase table can be read by anonymous visitors/);
  assert.ok(!JSON.stringify(res).includes("profiles"), "table name leaked before ownership proof");
  assert.ok(res.checked.some((c) => /Supabase anonymous table access \(2 tables counted\)/.test(c)));
  assert.ok(!JSON.stringify(res).includes(ANON_JWT));
});

test("source map source content is scanned for secrets", async () => {
  const routes = baseRoutes();
  routes["https://shop.example/"] = {
    status: 200,
    headers: CLEAN_HEADERS,
    body: `<!doctype html><html><head><script src="/assets/app.js"></script></head><body>store</body></html>`,
  };
  routes["https://shop.example/assets/app.js"] = {
    body: "console.log(1)\n//# sourceMappingURL=app.js.map",
  };
  routes["https://shop.example/assets/app.js.map"] = {
    status: 200,
    body: JSON.stringify({
      version: 3,
      sources: ["src/app.ts"],
      sourcesContent: [`const stripe = "${FAKE_STRIPE}";`],
    }),
  };

  const res = await scan(routes);
  assert.ok(res.findings.some((f) => f.ruleId === "secret.stripe_live_key"));
  assert.ok(!JSON.stringify(res).includes(FAKE_STRIPE));
});
