import assert from "node:assert/strict";
import test from "node:test";
import { runPassiveScan } from "../src/lib/passive-scan.ts";
import { checkSecurityHeaders } from "../src/lib/instant-scan-core.ts";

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

  // A wildcard alone is informational (see the dedicated test below); it is no
  // longer reported as a reflected origin.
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
  assert.ok(
    !wildcardScan.res.findings.some((f) => f.ruleId?.startsWith("cors.reflected_origin")),
    "a wildcard is not a reflected origin",
  );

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

/* -------------------------------------------------------------------------- */
/*  Fix 1 — redirects and login walls                                         */
/* -------------------------------------------------------------------------- */

test("a cross-domain redirect results in Scan not performed", async () => {
  const routes: Record<string, Fixture> = {
    "https://shop.example/": {
      status: 302,
      headers: { location: "https://account.elsewhere.example/signin" },
    },
    "https://account.elsewhere.example/signin": {
      status: 200,
      headers: CLEAN_HEADERS,
      body: "<!doctype html><html><body>protected preview</body></html>",
    },
  };

  const { res } = await scan(routes);
  assert.ok(res.ok);
  assert.equal(res.level, "notPerformed");
  assert.equal(res.levelLabel, "Scan not performed");
  assert.match(res.message ?? "", /account\.elsewhere\.example/);
  assert.match(res.message ?? "", /verify ownership/i);
  assert.equal(res.findings.length, 0);
  assert.equal(res.badge, null);
  assert.deepEqual(res.checked, []);
  assert.deepEqual(res.endpoints, []);
});

test("a login form on the final URL results in Scan not performed", async () => {
  const routes: Record<string, Fixture> = {
    "https://shop.example/": { status: 301, headers: { location: "/login" } },
    "https://shop.example/login": {
      status: 200,
      headers: CLEAN_HEADERS,
      body: `<!doctype html><html><body><form><input type="email" name="email">
        <input type="password" name="password"><button>Sign in</button></form></body></html>`,
    },
  };

  const { res } = await scan(routes);
  assert.ok(res.ok);
  assert.equal(res.level, "notPerformed");
  assert.equal(res.levelLabel, "Scan not performed");
  assert.equal(res.findings.length, 0);
  assert.equal(res.badge, null);
  assert.deepEqual(res.checked, []);
});

test("a password form on a non-login path is treated as a login wall", async () => {
  const routes: Record<string, Fixture> = {
    "https://shop.example/": {
      status: 200,
      headers: CLEAN_HEADERS,
      body: `<!doctype html><html><head><title>Welcome</title></head><body>
        <h1>Welcome back</h1>
        <form><input type="email" name="email"><input type="password" name="password">
        <button>Continue</button></form></body></html>`,
    },
  };

  const { res } = await scan(routes);
  assert.ok(res.ok);
  assert.equal(res.level, "notPerformed");
  assert.match(res.message ?? "", /login page/i);
  assert.deepEqual(res.checked, []);
});

test("a thin sign-in wall without a password field is detected from its text", async () => {
  const routes: Record<string, Fixture> = {
    "https://shop.example/": {
      status: 200,
      headers: CLEAN_HEADERS,
      body: `<!doctype html><html><head><title>Sign in</title></head><body>
        <script>window.__protect = 1;</script>
        <div class="card"><p>Sign in to continue</p>
        <a href="https://accounts.shop.example/start">Continue with Google</a></div>
        </body></html>`,
    },
  };

  const { res } = await scan(routes);
  assert.ok(res.ok);
  assert.equal(res.level, "notPerformed");
});

test("a password field inside the app shell is not mistaken for a login wall", async () => {
  const routes: Record<string, Fixture> = {
    "https://shop.example/": {
      status: 200,
      headers: CLEAN_HEADERS,
      body: `<!doctype html><html><head><title>Shop</title></head><body>
        <nav><a href="/">Home</a><a href="/cart">Cart</a><a href="/help">Help</a>
        <a href="/account">Account</a></nav>
        <main id="root"><h1>Shop</h1>
        <form><input type="email" name="email"><input type="password" name="password"></form>
        </main></body></html>`,
    },
    "https://shop.example/.env": {
      status: 200,
      headers: { "content-type": "text/html" },
      body: HTML_SHELL,
    },
    "https://shop.example/.git/HEAD": { status: 404, body: "" },
    "http://shop.example/": { status: 301, headers: { location: "https://shop.example/" } },
  };

  const { res } = await scan(routes);
  assert.ok(res.ok);
  assert.notEqual(res.level, "notPerformed");
  assert.ok(res.checked.some((c) => /HTML/i.test(c)));
});

test("a long marketing page that mentions signing in is still scanned", async () => {
  const paragraph =
    "<p>Build faster with a hosted backend, automatic previews, and team workspaces. ".repeat(12) +
    "Sign in when you are ready to deploy.</p>";
  const routes: Record<string, Fixture> = {
    "https://shop.example/": {
      status: 200,
      headers: CLEAN_HEADERS,
      body: `<!doctype html><html><head><title>Product</title></head><body>${paragraph}</body></html>`,
    },
    "https://shop.example/.env": {
      status: 200,
      headers: { "content-type": "text/html" },
      body: HTML_SHELL,
    },
    "https://shop.example/.git/HEAD": { status: 404, body: "" },
    "http://shop.example/": { status: 301, headers: { location: "https://shop.example/" } },
  };

  const { res } = await scan(routes);
  assert.ok(res.ok);
  assert.notEqual(res.level, "notPerformed");
});

test("app-builder subdomains are scanned like any other public site", async () => {
  const hosts = [
    "my-app.lovable.app",
    "abc123.lovableproject.com",
    "mysite.bolt.host",
    "mysite.replit.app",
    "mysite.replit.dev",
    "mysite.base44.app",
    "my-app.vercel.app",
    "my-app.netlify.app",
    "my-app.pages.dev",
  ];

  for (const host of hosts) {
    const routes: Record<string, Fixture> = {
      [`https://${host}/`]: {
        status: 200,
        headers: { "content-type": "text/html" },
        body: `<!doctype html><html><body>${host}</body></html>`,
      },
      [`https://${host}/.env`]: {
        status: 200,
        headers: { "content-type": "text/html" },
        body: HTML_SHELL,
      },
      [`https://${host}/.git/HEAD`]: { status: 404, body: "" },
      [`http://${host}/`]: { status: 301, headers: { location: `https://${host}/` } },
    };

    const { res } = await scan(routes, `https://${host}/`);
    assert.ok(res.ok, host);
    assert.notEqual(res.level, "notPerformed", `${host} was refused`);
    assert.equal(res.level, "none", `${host}: ${JSON.stringify(res.findings)}`);
    assert.ok(res.levelLabel.startsWith("No issues found in passive checks"), host);

    const headerFindings = res.findings.filter((f) => f.category === "header");
    assert.ok(headerFindings.length >= 4, `${host} reported no header checks`);
    for (const f of headerFindings) {
      assert.equal(f.severity, "info", `${host} ${f.ruleId} was not platform-managed`);
    }
  }
});

test("an unpublished Lovable preview link gets an actionable message", async () => {
  const routes: Record<string, Fixture> = {
    "https://id-preview--abc123.lovable.app/": {
      status: 302,
      headers: { location: "https://lovable.dev/login" },
    },
    "https://lovable.dev/login": {
      status: 200,
      headers: { "content-type": "text/html" },
      body: "<!doctype html><html><body><p>Sign in to Lovable</p></body></html>",
    },
  };

  const { res } = await scan(routes, "https://id-preview--abc123.lovable.app/");
  assert.ok(res.ok);
  assert.equal(res.level, "notPerformed");
  assert.match(res.message ?? "", /preview link/i);
  assert.match(res.message ?? "", /publish/i);
  assert.match(res.message ?? "", /custom domain/i);
  assert.equal(res.badge, null);
});

test("same-domain redirects (http -> https, www -> apex) are scanned normally", async () => {
  const routes: Record<string, Fixture> = {
    "https://www.shop.example/": {
      status: 301,
      headers: { location: "https://shop.example/" },
    },
    ...baseRoutes(),
  };

  const { res } = await scan(routes, "https://www.shop.example/");
  assert.ok(res.ok);
  assert.notEqual(res.level, "notPerformed");
  assert.equal(res.url, "https://shop.example/");
  assert.ok(res.checked.some((c) => /HTML/i.test(c)));
});

/* -------------------------------------------------------------------------- */
/*  Fix 2 — CORS severity                                                     */
/* -------------------------------------------------------------------------- */

test("wildcard ACAO alone is informational with the explanatory wording", async () => {
  const routes = baseRoutes();
  routes["https://shop.example/"] = {
    ...routes["https://shop.example/"],
    headers: { ...CLEAN_HEADERS, "access-control-allow-origin": "*" },
  };

  const { res } = await scan(routes);
  assert.ok(res.ok);
  const cors = res.findings.find((f) => f.ruleId === "config.cors_wildcard");
  assert.ok(cors, JSON.stringify(res.findings.map((f) => f.ruleId)));
  assert.equal(cors.severity, "info");
  assert.match(cors.detail, /Any origin can read this response/);
  assert.match(cors.detail, /only a concern if the endpoint returns private data/);
  assert.ok(
    !res.findings.some((f) => f.severity === "medium" && f.ruleId?.includes("cors")),
    "a wildcard alone must not be medium",
  );
});

test("a reflected origin plus credentials is medium", async () => {
  const routes = baseRoutes();
  routes["https://shop.example/"] = {
    ...routes["https://shop.example/"],
    headers: {
      ...CLEAN_HEADERS,
      "access-control-allow-origin": "https://example.invalid",
      "access-control-allow-credentials": "true",
    },
  };

  const { res } = await scan(routes);
  assert.ok(res.ok);
  const cors = res.findings.find(
    (f) => f.ruleId === "cors.reflected_origin_credentials" || f.ruleId === "cors.reflected_origin",
  );
  assert.ok(cors, JSON.stringify(res.findings.map((f) => f.ruleId)));
  assert.equal(cors.severity, "medium");
  assert.ok(!res.findings.some((f) => f.severity === "high" && f.ruleId?.includes("cors")));
});

test("no CORS finding is shown when the probe could not run", async () => {
  const calls: Call[] = [];
  const inner = fixtureFetch(baseRoutes(), calls);
  const failing = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const headers = new Headers((init?.headers as HeadersInit | undefined) ?? {});
    if (headers.get("origin")) throw new TypeError("network down");
    return inner(input, init);
  }) as unknown as typeof fetch;

  const res = await runPassiveScan("https://shop.example/", {
    fetchImpl: failing,
    resolver: async () => ["93.184.216.34"],
    now: new Date("2026-10-29T00:00:00Z"),
  });
  assert.ok(res.ok);
  assert.ok(
    !res.findings.some((f) => f.ruleId?.startsWith("cors.reflected_origin")),
    "probe finding without a probe",
  );
  assert.ok(
    res.notChecked.some((c) => /CORS/i.test(c)),
    JSON.stringify(res.notChecked),
  );
});

/* -------------------------------------------------------------------------- */
/*  Fix 3 — header wording per host                                           */
/* -------------------------------------------------------------------------- */

test("missing-header wording and severity differ per host", () => {
  const hsts = (host: string) =>
    checkSecurityHeaders({}, host).find(
      (f) => f.ruleId === "header.missing.strict-transport-security",
    );

  const lovable = hsts("app.lovable.app");
  assert.ok(lovable);
  assert.equal(lovable.severity, "info");
  assert.match(lovable.detail, /set by the platform/);
  assert.match(lovable.detail, /without a custom domain/);

  const vercel = hsts("my-app.vercel.app");
  assert.ok(vercel);
  assert.equal(vercel.severity, "info");
  assert.match(vercel.detail, /vercel\.json/);

  const netlify = hsts("my-app.netlify.app");
  assert.ok(netlify);
  assert.equal(netlify.severity, "info");
  assert.match(netlify.detail, /netlify\.toml/);
  assert.match(netlify.detail, /_headers/);

  const other = hsts("shop.example");
  assert.ok(other);
  assert.equal(other.severity, "high");
  assert.match(other.detail, /should be set/);

  assert.ok(!JSON.stringify(checkSecurityHeaders({}, "shop.example")).includes("X-XSS-Protection"));
});

/* -------------------------------------------------------------------------- */
/*  Fix 4 — Supabase headline and badge                                       */
/* -------------------------------------------------------------------------- */

test("Supabase usage suppresses the plain headline and the badge", async () => {
  const routes = withScripts(["/assets/app.js"], {
    "https://shop.example/assets/app.js": {
      body: `const url = "https://abcdefghijklmnopqrst.supabase.co"; console.log(url);`,
    },
  });

  const { res } = await scan(routes);
  assert.ok(res.ok);
  assert.equal(res.level, "none");
  assert.equal(res.levelLabel, "No issues found in passive checks. Database rules not verified.");
  assert.equal(res.badge, null);
  assert.ok(res.findings.some((f) => f.ruleId === "info.supabase_usage"));
});

test("Firebase usage also suppresses the plain headline and the badge", async () => {
  const routes = withScripts(["/assets/app.js"], {
    "https://shop.example/assets/app.js": {
      body: `const url = "https://demo-project.firebaseio.com";`,
    },
  });

  const { res } = await scan(routes);
  assert.ok(res.ok);
  assert.equal(res.level, "none");
  assert.match(res.levelLabel, /Database rules not verified/);
  assert.equal(res.badge, null);
});

/* -------------------------------------------------------------------------- */
/*  Fix 5 — Checked / Not checked cleanup                                     */
/* -------------------------------------------------------------------------- */

test("source maps: none referenced belongs under Checked", async () => {
  const { res } = await scan(
    withScripts(["/assets/app.js"], {
      "https://shop.example/assets/app.js": { body: "console.log(1)" },
    }),
  );
  assert.ok(res.ok);
  assert.ok(
    res.checked.some((c) => /Source maps: none referenced/.test(c)),
    JSON.stringify(res.checked),
  );
  assert.ok(!res.notChecked.some((c) => /Source maps/i.test(c)), JSON.stringify(res.notChecked));
});

test("TLS certificate validity stays under Not checked with a reason", async () => {
  const { res } = await scan(baseRoutes());
  assert.ok(res.ok);
  assert.ok(
    res.notChecked.some(
      (c) => /TLS certificate/i.test(c) && c.length > "TLS certificate validity".length,
    ),
    JSON.stringify(res.notChecked),
  );
});

/* -------------------------------------------------------------------------- */
/*  Fix 6 — endpoints list filtering                                          */
/* -------------------------------------------------------------------------- */

test("endpoints drop documentation, social and localhost noise, keep queries, cap at 20", async () => {
  const noise = [
    "https://nextjs.org/docs",
    "https://react.dev/learn",
    "https://stackoverflow.com/questions/1",
    "https://github.com/vercel/next.js",
    "https://fonts.googleapis.com/css2?family=Inter",
    "https://fonts.gstatic.com/s/inter/x.woff2",
    "http://localhost:3000/api",
    "http://127.0.0.1:8080/x",
    "https://x.com/acme",
    "https://twitter.com/acme",
    "https://www.linkedin.com/company/acme",
    "https://instagram.com/acme",
    "https://youtube.com/watch",
    "https://tiktok.com/@acme",
    "https://facebook.com/acme",
    "https://schema.org/WebSite",
    "https://www.w3.org/2000/svg",
  ];
  const api = Array.from({ length: 25 }, (_, i) => `https://api.shop.example/v1/items${i}`);
  const body = [
    ...noise.map((u) => `a("${u}");`),
    `fetch("https://api.shop.example/v1/items?page=2&sort=asc");`,
    ...api.map((u) => `fetch("${u}");`),
  ].join("\n");

  const { res } = await scan(
    withScripts(["/assets/app.js"], { "https://shop.example/assets/app.js": { body } }),
  );
  assert.ok(res.ok);

  assert.equal(res.endpoints.length, 20);
  assert.ok(
    res.endpoints.includes("https://api.shop.example/v1/items?page=2&sort=asc"),
    JSON.stringify(res.endpoints.slice(0, 3)),
  );
  assert.equal(new Set(res.endpoints).size, res.endpoints.length, "duplicate endpoints");
  for (const url of res.endpoints) {
    assert.match(url, /^https:\/\/api\.shop\.example\/v1\//, url);
    assert.ok(!/['"`,;()[\]{}<>\s]/.test(url), `garbled entry: ${url}`);
  }
  for (const bad of noise) {
    assert.ok(!res.endpoints.some((e) => e.includes(bad)), `listed ${bad}`);
  }
});

test("endpoints keep clearly delimited URLs and drop truncated guesses", async () => {
  const body = [
    `const quoted = 'https://api.shop.example/v1/token';`,
    `const messy = "https://api.shop.example/v1/list);fetch('https://tracker.other.example/pixel";`,
    `const tpl = \`https://api.shop.example/v1/users?id=1&x=2\`;`,
    // Template hole: the real path continues past ${id}, so the prefix is a guess.
    `const dyn = \`https://api.shop.example/v1/users/\${id}/posts\`;`,
    // Bare URL cut by a comma: the rest of the URL is unknown.
    `handlers.push(https://api.shop.example/v1/joined, other);`,
    // Bare URL cut by an apostrophe that does not close a literal.
    `const cut = https://api.shop.example/v1/broken'path;`,
    // Bare URL inside prose/markdown parentheses is a real end.
    `const prose = "see (https://api.shop.example/v1/health)";`,
  ].join("\n");

  const { res } = await scan(
    withScripts(["/assets/app.js"], { "https://shop.example/assets/app.js": { body } }),
  );
  assert.ok(res.ok);

  assert.ok(res.endpoints.includes("https://api.shop.example/v1/token"));
  assert.ok(res.endpoints.includes("https://api.shop.example/v1/list"));
  assert.ok(res.endpoints.includes("https://api.shop.example/v1/users?id=1&x=2"));
  assert.ok(res.endpoints.includes("https://api.shop.example/v1/health"));

  for (const guessed of [
    "https://api.shop.example/v1/joined",
    "https://api.shop.example/v1/broken",
    "https://api.shop.example/v1/users/$",
    "https://api.shop.example/v1/users/",
  ]) {
    assert.ok(!res.endpoints.includes(guessed), `listed a guessed prefix: ${guessed}`);
  }
  for (const url of res.endpoints) {
    assert.ok(!/['"`,;()[\]{}<>\s]/.test(url), `garbled entry: ${url}`);
  }
});

/* -------------------------------------------------------------------------- */
/*  Regression — planted-secrets fixture                                      */
/* -------------------------------------------------------------------------- */

test("publishable client keys are informational, not findings", async () => {
  const posthog = `phc_${"A".repeat(32)}`;
  const mapbox = `pk_${"B".repeat(40)}`;
  const body = [
    `const analytics = { apiKey: "${posthog}" };`,
    `const maps = { apiKey: "${mapbox}" };`,
  ].join("\n");

  const { res } = await scan(
    withScripts(["/assets/app.js"], { "https://shop.example/assets/app.js": { body } }),
  );
  assert.ok(res.ok);

  const keys = res.findings.filter((f) => f.ruleId === "secret.api_key_assignment");
  assert.equal(keys.length, 2, JSON.stringify(res.findings.map((f) => f.ruleId)));
  for (const f of keys) {
    assert.equal(f.severity, "info");
    assert.match(f.message, /publishable/i);
  }
  assert.equal(res.level, "none");
  assert.ok(!allFindingsText(res).includes(posthog));
  assert.ok(!allFindingsText(res).includes(mapbox));
});

test("a real provider key in an apiKey assignment stays critical and is reported once", async () => {
  const body = `const stripe = { apiKey: "${FAKE_STRIPE}" };`;
  const { res } = await scan(
    withScripts(["/assets/app.js"], { "https://shop.example/assets/app.js": { body } }),
  );
  assert.ok(res.ok);

  const stripe = res.findings.filter((f) => f.ruleId === "secret.stripe_live_key");
  assert.equal(stripe.length, 1);
  assert.equal(stripe[0].severity, "critical");
  assert.ok(
    !res.findings.some((f) => f.ruleId === "secret.api_key_assignment"),
    "the weaker assignment claim duplicated a verified finding",
  );
  assert.equal(res.level, "issues");
});

test("a typical Lovable app yields info only and never a plain no-issues headline", async () => {
  const routes: Record<string, Fixture> = {
    "https://app.lovable.app/": {
      headers: { "content-type": "text/html", server: "cloudflare" },
      body: `<!doctype html><html><head><script src="/assets/index-abc.js"></script></head>
        <body><div id="root">app</div></body></html>`,
    },
    "https://app.lovable.app/assets/index-abc.js": {
      body: [
        `const url = "https://abcdefghijklmnopqrst.supabase.co";`,
        `const supabaseKey = "${ANON_JWT}";`,
        `const posthog = { apiKey: "phc_${"A".repeat(32)}" };`,
      ].join("\n"),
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

  assert.equal(res.level, "none");
  assert.equal(res.levelLabel, "No issues found in passive checks. Database rules not verified.");
  assert.equal(res.badge, null);
  assert.ok(
    res.findings.every((f) => f.severity === "info"),
    JSON.stringify(res.findings.map((f) => `${f.severity}:${f.ruleId}`)),
  );

  const headers = res.findings.filter((f) => f.category === "header");
  assert.ok(headers.length > 0);
  for (const f of headers) assert.match(f.detail, /platform/);
});

test("regression: planted secrets in a bundle still produce the expected result", async () => {
  const bundle = [
    `const stripe = "${FAKE_STRIPE}";`,
    `const aws = "${FAKE_AWS}";`,
    `const service = "${SERVICE_ROLE_JWT}";`,
    `const anon = "${ANON_JWT}";`,
    `const supabase = "https://abcdefghijklmnopqrst.supabase.co";`,
  ].join("\n");

  const { res } = await scan(
    withScripts(["/assets/app.js"], { "https://shop.example/assets/app.js": { body: bundle } }),
  );
  assert.ok(res.ok);

  const criticals = res.findings.filter((f) => f.severity === "critical");
  assert.equal(criticals.length, 3, JSON.stringify(res.findings.map((f) => f.message)));

  const anon = res.findings.filter((f) => f.ruleId === "secret.jwt_public");
  assert.equal(anon.length, 1);
  assert.equal(anon[0].severity, "info");

  assert.ok(res.findings.some((f) => f.ruleId === "info.supabase_usage"));
  assert.equal(res.level, "issues");
  assert.equal(res.levelLabel, "Issues found");
  assert.equal(res.badge, null);

  const serialized = allFindingsText(res);
  for (const secret of [FAKE_STRIPE, FAKE_AWS, SERVICE_ROLE_JWT]) {
    assert.ok(!serialized.includes(secret), "full secret leaked into the result");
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
