import assert from "node:assert/strict";
import test from "node:test";
import { runPassiveScan } from "../src/lib/passive-scan.ts";

// Synthetic fixtures only: no real host, no real credential is contacted or used.

/* -------------------------------------------------------------------------- */
/*  Fixture server (in-memory; every request is recorded)                     */
/* -------------------------------------------------------------------------- */

type Fixture = {
  status?: number;
  body?: string | null;
  headers?: Record<string, string>;
  setCookie?: string[];
};

type Call = { url: string; origin?: string };

const HTML_SHELL = "<!doctype html><html><body>app shell</body></html>";

const CLEAN_HEADERS: Record<string, string> = {
  "content-type": "text/html",
  "content-security-policy": "default-src 'self'",
  "x-frame-options": "DENY",
  "x-content-type-options": "nosniff",
  "strict-transport-security": "max-age=31536000",
  "referrer-policy": "no-referrer",
};

function fixtureFetch(routes: Record<string, Fixture>, calls: Call[]) {
  const impl = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url =
      typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const reqHeaders = new Headers((init?.headers as HeadersInit | undefined) ?? {});
    calls.push({ url, origin: reqHeaders.get("origin") ?? undefined });

    const route =
      routes[url] ?? routes[url.replace(/\/$/, "")] ?? routes[`${url.replace(/\/$/, "")}/`];

    if (!route) return new Response("not found", { status: 404 });

    const headers = new Headers(route.headers ?? {});
    for (const cookie of route.setCookie ?? []) headers.append("set-cookie", cookie);
    return new Response(route.body ?? null, { status: route.status ?? 200, headers });
  };
  return impl as unknown as typeof fetch;
}

function baseRoutes(): Record<string, Fixture> {
  return {
    "https://shop.example/": {
      status: 200,
      headers: CLEAN_HEADERS,
      body: "<!doctype html><html><head></head><body>store</body></html>",
    },
    "https://shop.example/.env": {
      status: 200,
      headers: { "content-type": "text/html" },
      body: HTML_SHELL,
    },
    "https://shop.example/.git/HEAD": { status: 404, body: "" },
    "http://shop.example/": { status: 301, headers: { location: "https://shop.example/" } },
  };
}

function withScripts(
  scriptSrcs: string[],
  extra: Record<string, Fixture> = {},
  pageHeaders: Record<string, string> = CLEAN_HEADERS,
): Record<string, Fixture> {
  const routes = baseRoutes();
  routes["https://shop.example/"] = {
    status: 200,
    headers: pageHeaders,
    body: `<!doctype html><html><head>${scriptSrcs
      .map((src) => `<script src="${src}"></script>`)
      .join("")}</head><body>store</body></html>`,
  };
  return { ...routes, ...extra };
}

async function scan(
  routes: Record<string, Fixture>,
  url = "https://shop.example/",
  now = new Date("2026-10-29T00:00:00Z"),
) {
  const calls: Call[] = [];
  const res = await runPassiveScan(url, {
    fetchImpl: fixtureFetch(routes, calls),
    resolver: async () => ["93.184.216.34"],
    now,
  });
  return { res, calls };
}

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

const SERVICE_ROLE_JWT = makeJwt({
  iss: "supabase",
  ref: "demo",
  role: "service_role",
  exp: 1_900_000_000,
});
const ANON_JWT = makeJwt({ iss: "supabase", ref: "demo", role: "anon", exp: 1_900_000_000 });
const PLATFORM_JWT = makeJwt({
  project_id: "00000000-0000-0000-0000-000000000000",
  artifact_kind: "web_app",
  artifact_id: "11111111-1111-1111-1111-111111111111",
  commit_sha: "0".repeat(40),
  exp: 1_900_000_000,
});

const FAKE_STRIPE = `sk_live_${"A1".repeat(12)}`;
const FAKE_AWS = `AKIA${"Q".repeat(16)}`;
const FAKE_GITHUB = `github_pat_${"G".repeat(30)}`;
const FAKE_ANTHROPIC = `sk-ant-api03-${"Z".repeat(30)}`;
const FAKE_PRIVATE_KEY = "-----BEGIN RSA PRIVATE KEY-----";
const FAKE_DB_URL = `postgres://app:${"p".repeat(12)}@db.shop.example:5432/app`;

function allFindingsText(res: unknown): string {
  return JSON.stringify(res);
}

/* -------------------------------------------------------------------------- */
/*  Part A — bundle scanning                                                  */
/* -------------------------------------------------------------------------- */

test("flags known-format secrets in same-origin bundles with file url, rule id and redaction", async () => {
  const bundle = `const a="${SERVICE_ROLE_JWT}";const b="${FAKE_STRIPE}";const c="${FAKE_AWS}";const d="${FAKE_PRIVATE_KEY}";`;
  const routes = withScripts(["/assets/app.js"], {
    "https://shop.example/assets/app.js": {
      body: bundle,
      headers: { "content-type": "application/javascript" },
    },
  });

  const { res } = await scan(routes);
  assert.ok(res.ok, !res.ok ? res.error : "");

  const secrets = res.findings.filter((f) => f.category === "secret");
  assert.equal(secrets.length, 4, JSON.stringify(secrets.map((f) => f.message)));
  for (const f of secrets) {
    assert.equal(f.severity, "critical");
    assert.equal(f.confidence, "high");
    assert.equal(f.fileUrl, "https://shop.example/assets/app.js");
    assert.ok(f.ruleId, "every finding must carry a rule id");
  }

  const serialized = allFindingsText(res);
  for (const secret of [SERVICE_ROLE_JWT, FAKE_STRIPE, FAKE_AWS]) {
    assert.ok(!serialized.includes(secret), "full secret leaked into the result");
  }
  assert.equal(res.level, "issues");
});

test("new high-confidence formats are detected: github_pat_, sk-ant-, ASIA, database URL", async () => {
  const body = `x="${FAKE_GITHUB}";y="${FAKE_ANTHROPIC}";z="ASIA${"B".repeat(16)}";w="${FAKE_DB_URL}"`;
  const routes = withScripts(["/assets/app.js"], {
    "https://shop.example/assets/app.js": { body },
  });

  const { res } = await scan(routes);
  assert.ok(res.ok);
  const messages = res.findings.map((f) => f.message).join(" | ");
  assert.match(messages, /GitHub/i);
  assert.match(messages, /Anthropic/i);
  assert.match(messages, /AWS/i);
  assert.match(messages, /database connection string/i);
  assert.ok(!allFindingsText(res).includes(FAKE_DB_URL), "connection string leaked in full");
  assert.ok(!allFindingsText(res).includes(FAKE_ANTHROPIC));
});

test("anon JWT in a bundle is informational only", async () => {
  const routes = withScripts(["/assets/app.js"], {
    "https://shop.example/assets/app.js": { body: `const k="${ANON_JWT}"` },
  });
  const { res } = await scan(routes);
  assert.ok(res.ok);
  const jwts = res.findings.filter((f) => f.category === "secret");
  assert.equal(jwts.length, 1);
  assert.equal(jwts[0].severity, "info");
  assert.equal(jwts[0].fileUrl, "https://shop.example/assets/app.js");
});

test("platform-metadata JWT in a bundle produces no finding", async () => {
  const routes = withScripts(["/assets/app.js"], {
    "https://shop.example/assets/app.js": { body: `const k="${PLATFORM_JWT}"` },
  });
  const { res } = await scan(routes);
  assert.ok(res.ok);
  assert.equal(res.findings.filter((f) => f.category === "secret").length, 0);
});

/* -------------------------------------------------------------------------- */
/*  Part B — other passive checks                                             */
/* -------------------------------------------------------------------------- */

test("a real source map is reported as medium: source code publicly readable", async () => {
  const routes = withScripts(["/assets/app.js"], {
    "https://shop.example/assets/app.js": {
      body: "console.log(1)\n//# sourceMappingURL=app.js.map",
    },
    "https://shop.example/assets/app.js.map": {
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ version: 3, sources: ["src/app.ts"] }),
    },
  });

  const { res, calls } = await scan(routes);
  assert.ok(res.ok);
  const map = res.findings.find((f) => f.ruleId === "bundle.source_map");
  assert.ok(map, "expected a source map finding");
  assert.equal(map.severity, "medium");
  assert.equal(map.confidence, "high");
  assert.match(map.message, /publicly readable/i);
  assert.equal(calls.filter((c) => c.url === "https://shop.example/assets/app.js.map").length, 1);
});

test("/.env returning the HTML app shell is not a finding", async () => {
  const { res } = await scan(baseRoutes());
  assert.ok(res.ok);
  assert.ok(!res.findings.some((f) => f.ruleId === "exposure.dotenv"));
});

test("/.env returning dotenv lines is a finding", async () => {
  const routes = baseRoutes();
  routes["https://shop.example/.env"] = {
    status: 200,
    headers: { "content-type": "text/plain" },
    body: `DATABASE_URL=postgres://user:pass@db/app\nAPI_KEY=fake-value\n`,
  };
  const { res } = await scan(routes);
  assert.ok(res.ok);
  const env = res.findings.find((f) => f.ruleId === "exposure.dotenv");
  assert.ok(env, "expected a .env exposure finding");
  assert.match(env.message, /\.env/);
});

test("/.git/HEAD returning a ref is a finding", async () => {
  const routes = baseRoutes();
  routes["https://shop.example/.git/HEAD"] = { status: 200, body: "ref: refs/heads/main\n" };
  const { res } = await scan(routes);
  assert.ok(res.ok);
  assert.ok(res.findings.some((f) => f.ruleId === "exposure.git_head"));
});

test("Supabase usage is reported as info and never contacted", async () => {
  const routes = withScripts(["/assets/app.js"], {
    "https://shop.example/assets/app.js": {
      body: `const url = "https://abcdefghijklmnopqrst.supabase.co";`,
    },
  });
  const { res, calls } = await scan(routes);
  assert.ok(res.ok);
  const supa = res.findings.find((f) => f.ruleId === "info.supabase_usage");
  assert.ok(supa, "expected a Supabase info finding");
  assert.equal(supa.severity, "info");
  assert.match(supa.message, /RLS/i);
  assert.ok(!calls.some((c) => c.url.includes("supabase.co")), "scanner contacted Supabase");
});

test("API base URLs are listed without being requested", async () => {
  const routes = withScripts(["/assets/app.js"], {
    "https://shop.example/assets/app.js": {
      body: `fetch("https://api.shop.example/v1/items"); import("https://shop.example/assets/chunk.js");`,
    },
  });
  const { res, calls } = await scan(routes);
  assert.ok(res.ok);
  assert.ok(
    res.endpoints.includes("https://api.shop.example/v1/items"),
    JSON.stringify(res.endpoints),
  );
  assert.ok(
    !calls.some((c) => c.url.startsWith("https://api.shop.example")),
    "scanner called an endpoint",
  );
});

test("third-party scripts are skipped and oversized bundles are listed under Not checked", async () => {
  const routes = withScripts(["/assets/app.js", "https://cdn.thirdparty.example/lib.js"], {
    "https://shop.example/assets/app.js": { body: "console.log(1)" },
    "https://shop.example/assets/huge.js": { body: "x", headers: { "content-length": "5000000" } },
  });
  // Reference the oversized bundle too.
  routes["https://shop.example/"] = {
    ...routes["https://shop.example/"],
    body: `<!doctype html><html><head>
      <script src="/assets/app.js"></script>
      <script src="https://cdn.thirdparty.example/lib.js"></script>
      <script src="/assets/huge.js"></script>
    </head></html>`,
  };

  const { res, calls } = await scan(routes);
  assert.ok(res.ok);
  assert.ok(
    !calls.some((c) => c.url.includes("thirdparty.example")),
    "third-party CDN was contacted",
  );
  assert.ok(
    res.notChecked.some((n) => /third-party/i.test(n)),
    JSON.stringify(res.notChecked),
  );
  assert.ok(
    res.notChecked.some((n) => /size|large|limit/i.test(n)),
    JSON.stringify(res.notChecked),
  );
  assert.ok(
    !res.findings.some((f) => f.fileUrl === "https://shop.example/assets/huge.js"),
    "oversized bundle was analysed",
  );
});

test("SSRF: script targets on loopback, private, link-local and metadata IPs are rejected", async () => {
  const routes = withScripts([
    "http://127.0.0.1/x.js",
    "http://10.0.0.1/x.js",
    "http://169.254.169.254/latest/meta-data/",
  ]);
  const { res, calls } = await scan(routes);
  assert.ok(res.ok);
  for (const blocked of ["127.0.0.1", "10.0.0.1", "169.254.169.254"]) {
    assert.ok(!calls.some((c) => c.url.includes(blocked)), `fetched ${blocked}`);
  }
  assert.ok(
    res.notChecked.some((n) => /blocked/i.test(n)),
    JSON.stringify(res.notChecked),
  );
});

test("SSRF: a script redirect into the private network is rejected", async () => {
  const routes = withScripts(["/assets/redir.js"], {
    "https://shop.example/assets/redir.js": {
      status: 302,
      headers: { location: "http://169.254.169.254/latest/meta-data/" },
    },
  });
  const { res, calls } = await scan(routes);
  assert.ok(res.ok);
  assert.ok(!calls.some((c) => c.url.includes("169.254.169.254")));
});

/* -------------------------------------------------------------------------- */
/*  Part C — coverage-aware result                                            */
/* -------------------------------------------------------------------------- */

test("a failed bundle fetch removes bundles from Checked and blocks the badge", async () => {
  const routes = withScripts(["/assets/broken.js"], {
    "https://shop.example/assets/broken.js": { status: 500, body: "boom" },
  });
  const { res } = await scan(routes);
  assert.ok(res.ok);
  assert.ok(!res.checked.some((c) => /bundle/i.test(c)), JSON.stringify(res.checked));
  assert.notEqual(res.levelLabel, "No issues found in passive checks");
  assert.equal(res.badge, null);
});

test("a clean page reports the coverage-aware result and an eligible badge", async () => {
  const { res } = await scan(
    withScripts(["/assets/app.js"], {
      "https://shop.example/assets/app.js": { body: "console.log(1)" },
    }),
  );
  assert.ok(res.ok);

  assert.equal(res.level, "none");
  assert.equal(res.levelLabel, "No issues found in passive checks");
  assert.equal(res.summaryLine, "Passive scan: 0 critical, 0 high, 0 medium, 0 informational");
  assert.ok(res.badge, "expected a badge on a fully-covered clean scan");
  assert.match(res.badge!.text, /^No exposed secrets found in passive scan - \d{4}-\d{2}-\d{2}$/);
  assert.ok(res.checked.some((c) => /HTML/i.test(c)));
  assert.ok(res.checked.some((c) => /header/i.test(c)));
  assert.ok(res.checked.some((c) => /bundle/i.test(c)));
});

test("Not checked always names the things a passive scan cannot see", async () => {
  const { res } = await scan(baseRoutes());
  assert.ok(res.ok);
  const text = res.notChecked.join(" | ");
  assert.match(text, /RLS|database access rules/i);
  assert.match(text, /login|authentication/i);
  assert.match(text, /server-side/i);
  assert.match(text, /behind a login/i);
});

test("the words secure and safe never appear in generated result text", async () => {
  const routes = baseRoutes();
  routes["https://shop.example/"] = {
    ...routes["https://shop.example/"],
    setCookie: ["session=abc123; Path=/", "theme=dark; Path=/"],
    headers: {
      "content-type": "text/html",
      server: "nginx/1.18.0",
      "access-control-allow-origin": "https://example.invalid",
    },
  };
  const { res } = await scan(routes);
  assert.ok(res.ok);
  const text = [
    res.levelLabel,
    res.summaryLine,
    res.badge?.text ?? "",
    ...res.checked,
    ...res.notChecked,
    ...res.findings.flatMap((f) => [f.message, f.detail]),
  ].join(" | ");
  assert.ok(!/\b(secure|safe)\b/i.test(text), text);
});

test("no full secret value reaches logs or the serialized result", async () => {
  const logged: string[] = [];
  const originals = { log: console.log, warn: console.warn, error: console.error };
  const spy = (...args: unknown[]) => {
    logged.push(args.map((a) => (typeof a === "string" ? a : JSON.stringify(a))).join(" "));
  };
  console.log = spy;
  console.warn = spy;
  console.error = spy;

  let res;
  try {
    res = await scan(
      withScripts(["/assets/app.js"], {
        "https://shop.example/assets/app.js": {
          body: `a="${SERVICE_ROLE_JWT}";b="${FAKE_STRIPE}";c="${FAKE_AWS}"`,
        },
      }),
    );
  } finally {
    console.log = originals.log;
    console.warn = originals.warn;
    console.error = originals.error;
  }

  assert.ok(res.res.ok);
  const everything = `${allFindingsText(res.res)} ${logged.join(" ")}`;
  for (const secret of [SERVICE_ROLE_JWT, FAKE_STRIPE, FAKE_AWS]) {
    assert.ok(!everything.includes(secret), "full secret appeared in logs or results");
  }
  assert.match(everything, /sk_liv…/);
});

test("at most 15 bundles are fetched", async () => {
  const scriptSrcs = Array.from({ length: 20 }, (_, i) => `/s${i}.js`);
  const extras: Record<string, Fixture> = {};
  for (const src of scriptSrcs) extras[`https://shop.example${src}`] = { body: "console.log(1)" };

  const { calls } = await scan(withScripts(scriptSrcs, extras));
  const bundleCalls = calls.filter((c) => /\/s\d+\.js$/.test(c.url));
  assert.equal(bundleCalls.length, 15);
});

test("CORS is probed once with a fake origin and only reflected origins are flagged", async () => {
  const reflected = baseRoutes();
  reflected["https://shop.example/"] = {
    ...reflected["https://shop.example/"],
    headers: { ...CLEAN_HEADERS, "access-control-allow-origin": "https://example.invalid" },
  };
  const reflectedScan = await scan(reflected);
  assert.ok(reflectedScan.res.ok);
  assert.ok(reflectedScan.res.findings.some((f) => f.ruleId === "cors.reflected_origin"));
  const probes = reflectedScan.calls.filter((c) => c.origin === "https://example.invalid");
  assert.equal(probes.length, 1);

  const wildcard = baseRoutes();
  wildcard["https://shop.example/"] = {
    ...wildcard["https://shop.example/"],
    headers: {
      ...CLEAN_HEADERS,
      "access-control-allow-origin": "*",
      "access-control-allow-credentials": "true",
    },
  };
  const wildcardScan = await scan(wildcard);
  assert.ok(wildcardScan.res.ok);
  assert.ok(wildcardScan.res.findings.some((f) => f.ruleId === "cors.reflected_origin"));

  const clean = await scan(baseRoutes());
  assert.ok(clean.res.ok);
  assert.ok(!clean.res.findings.some((f) => f.category === "config" && /cors/i.test(f.message)));
});

test("cookies are only flagged when they look like session cookies", async () => {
  const withSession = baseRoutes();
  withSession["https://shop.example/"] = {
    ...withSession["https://shop.example/"],
    setCookie: ["session=abc123; Path=/", "theme=dark; Path=/"],
  };
  const sessionScan = await scan(withSession);
  assert.ok(sessionScan.res.ok);
  const cookieFindings = sessionScan.res.findings.filter(
    (f) => f.ruleId === "cookies.session_flags",
  );
  assert.equal(cookieFindings.length, 1);
  assert.match(cookieFindings[0].message, /session/i);
  assert.equal(cookieFindings[0].severity, "medium");

  const themeOnly = baseRoutes();
  themeOnly["https://shop.example/"] = {
    ...themeOnly["https://shop.example/"],
    setCookie: ["theme=dark; Path=/"],
  };
  const themeScan = await scan(themeOnly);
  assert.ok(themeScan.res.ok);
  assert.equal(
    themeScan.res.findings.filter((f) => f.ruleId === "cookies.session_flags").length,
    0,
  );
});

test("session cookies on a platform host are informational", async () => {
  const routes: Record<string, Fixture> = {
    "https://app.lovable.app/": {
      headers: { "content-type": "text/html", server: "cloudflare" },
      body: HTML_SHELL,
      setCookie: ["session=abc123; Path=/"],
    },
    "https://app.lovable.app/.env": {
      status: 200,
      headers: { "content-type": "text/html" },
      body: HTML_SHELL,
    },
    "https://app.lovable.app/.git/HEAD": { status: 404, body: "" },
    "http://app.lovable.app/": { status: 301, headers: { location: "https://app.lovable.app/" } },
  };
  const { res } = await scan(routes, "https://app.lovable.app/");
  assert.ok(res.ok);
  const cookie = res.findings.find((f) => f.ruleId === "cookies.session_flags");
  assert.ok(cookie, "expected a cookie finding");
  assert.equal(cookie.severity, "info");
});

test("an http:// URL that never redirects to https:// is a medium finding", async () => {
  const routes = baseRoutes();
  routes["http://shop.example/"] = {
    status: 200,
    headers: { "content-type": "text/html" },
    body: HTML_SHELL,
  };
  const { res } = await scan(routes);
  assert.ok(res.ok);
  const tls = res.findings.find((f) => f.ruleId === "tls.no_https_redirect");
  assert.ok(tls, "expected an https redirect finding");
  assert.equal(tls.severity, "medium");
});

test("a working http:// to https:// redirect is recorded as checked", async () => {
  const { res } = await scan(baseRoutes());
  assert.ok(res.ok);
  assert.ok(
    res.checked.some((c) => /https/i.test(c)),
    JSON.stringify(res.checked),
  );
  assert.ok(!res.findings.some((f) => f.ruleId === "tls.no_https_redirect"));
});

test("every finding carries severity, confidence, rule id and a source file", async () => {
  const routes = withScripts(["/assets/app.js"], {
    "https://shop.example/assets/app.js": { body: `const b="${FAKE_STRIPE}"` },
  });
  const { res } = await scan(routes);
  assert.ok(res.ok);
  assert.ok(res.findings.length > 0);
  for (const f of res.findings) {
    assert.ok(["critical", "high", "medium", "low", "info"].includes(f.severity));
    assert.ok(["high", "medium", "low"].includes(f.confidence));
    assert.ok(typeof f.ruleId === "string" && f.ruleId.length > 0);
    assert.ok(typeof f.fileUrl === "string" && f.fileUrl.startsWith("https://"));
    if (f.confidence === "low") assert.notEqual(f.severity, "critical");
  }
});

test("request budget stays under the per-scan cap", async () => {
  const scriptSrcs = Array.from({ length: 15 }, (_, i) => `/s${i}.js`);
  const extras: Record<string, Fixture> = {};
  for (const src of scriptSrcs) extras[`https://shop.example${src}`] = { body: "console.log(1)" };

  const { res, calls } = await scan(withScripts(scriptSrcs, extras));
  assert.ok(res.ok);
  assert.ok(calls.length <= 40, `made ${calls.length} requests`);
  assert.equal(res.requestsMade, calls.length);
});
