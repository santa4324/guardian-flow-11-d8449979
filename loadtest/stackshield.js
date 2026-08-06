/**
 * StackShield load test — signup, login, scan trigger.
 *
 * Run:
 *   BASE_URL=https://project--<project-id>-dev.lovable.app \
 *   SUPABASE_URL=https://<ref>.supabase.co \
 *   SUPABASE_ANON_KEY=<anon key> \
 *   LOADTEST_SECRET=<same value as the deployment env var> \
 *   LOGIN_EMAIL=loadtest@example.com LOGIN_PASSWORD=... \
 *   k6 run loadtest/stackshield.js
 *
 * Notes:
 *  - The scan endpoint is /api/public/loadtest/scan, which STUBS the outbound
 *    BYOK/AI provider call. No third-party API is contacted.
 *  - Signup is exercised against the real auth endpoint. On staging that will
 *    create accounts and consume the 100-account beta cap; set
 *    SIGNUP_ENABLED=0 to skip it, or reset the staging cutoff first.
 *  - Page routes (/pricing) are only reachable on a deployment without the
 *    Lovable preview auth gate. On a gated preview URL they answer 302/403, so
 *    they are reported as "gated" and skipped instead of counted as failures.
 *    Set PAGES_ENABLED=0 to skip them entirely.
 *  - Auth endpoints are IP rate limited by the auth service (~30 requests per
 *    5 minutes for token/signup). Each VU therefore logs in AT MOST ONCE and
 *    reuses the token; HTTP 429 is tracked separately (auth_rate_limited) and
 *    is NOT counted as a login/signup failure.
 */
import http from "k6/http";
import { check, group, sleep } from "k6";
import { Counter, Rate, Trend } from "k6/metrics";
import { randomString } from "https://jslib.k6.io/k6-utils/1.4.0/index.js";

const BASE_URL = __ENV.BASE_URL || "http://localhost:8080";
const SUPABASE_URL = __ENV.SUPABASE_URL;
const ANON_KEY = __ENV.SUPABASE_ANON_KEY;
const LOADTEST_SECRET = __ENV.LOADTEST_SECRET || "";
const LOGIN_EMAIL = __ENV.LOGIN_EMAIL || "";
const LOGIN_PASSWORD = __ENV.LOGIN_PASSWORD || "";
const SIGNUP_ENABLED = (__ENV.SIGNUP_ENABLED || "1") === "1";
const PAGES_ENABLED = (__ENV.PAGES_ENABLED || "1") === "1";

const signupFail = new Rate("signup_failed");
const loginFail = new Rate("login_failed");
const scanFail = new Rate("scan_failed");
const authRateLimited = new Counter("auth_rate_limited");
const pagesGated = new Counter("pages_gated");
const scanCapReached = new Counter("signup_cap_reached");
const scanProviderMs = new Trend("scan_provider_ms", true);

/** Per-VU cached session so we hit the auth endpoint once, not every iteration. */
let vuToken = "";
let vuLoginDone = false;


export const options = {
  scenarios: {
    ramp: {
      executor: "ramping-vus",
      startVUs: 20,
      stages: [
        { duration: "1m", target: 20 }, // warm-up / baseline at 20 VUs
        { duration: "2m", target: 60 },
        { duration: "2m", target: 100 },
        { duration: "3m", target: 150 }, // peak
        { duration: "3m", target: 150 }, // hold at peak
        { duration: "1m", target: 0 }, // ramp down
      ],
      gracefulRampDown: "30s",
    },
  },
  thresholds: {
    http_req_failed: ["rate<0.02"],
    "http_req_duration{name:login}": ["p(95)<1500"],
    "http_req_duration{name:scan}": ["p(95)<3000"],
    "http_req_duration{name:pricing}": ["p(95)<1500"],
    signup_failed: ["rate<0.05"],
    login_failed: ["rate<0.05"],
    scan_failed: ["rate<0.05"],
  },
};

/** Bumped whenever the script changes, so a run proves which version executed. */
const SCRIPT_VERSION = "2026-08-06.2";

export function setup() {
  console.log(
    `stackshield loadtest ${SCRIPT_VERSION} | base=${BASE_URL} pages=${PAGES_ENABLED} signup=${SIGNUP_ENABLED} login=${Boolean(LOGIN_EMAIL && LOGIN_PASSWORD)}`,
  );
  return {};
}

function authHeaders() {
  return { apikey: ANON_KEY, Authorization: `Bearer ${ANON_KEY}`, "Content-Type": "application/json" };
}


export default function () {
  if (PAGES_ENABLED) {
    group("public pages", () => {
      // redirects: "manual" — otherwise a preview auth gate (302 -> lovable.dev)
      // makes us measure the login bridge instead of our own app.
      const res = http.get(`${BASE_URL}/pricing`, {
        tags: { name: "pricing" },
        redirects: 0,
      });
      const gated = res.status === 302 || res.status === 401 || res.status === 403;
      if (gated) pagesGated.add(1);
      check(res, { "pricing 200 or gated": (r) => r.status === 200 || gated });
    });
  }

  if (SIGNUP_ENABLED && SUPABASE_URL && ANON_KEY) {
    group("signup", () => {
      const email = `loadtest+${randomString(12)}@example.com`;
      const res = http.post(
        `${SUPABASE_URL}/auth/v1/signup`,
        JSON.stringify({ email, password: `Lt-${randomString(16)}!aA1` }),
        { headers: authHeaders(), tags: { name: "signup" } },
      );
      // 200/201 = created; 4xx mentioning the cap is expected once the beta is full.
      const capped = res.status >= 400 && /signup_cap_reached|Database error saving new user/i.test(res.body || "");
      if (capped) scanCapReached.add(1);
      // 429 = auth service IP rate limit, not an app failure.
      const limited = res.status === 429;
      if (limited) authRateLimited.add(1);
      const ok = res.status === 200 || res.status === 201 || capped || limited;
      signupFail.add(!ok);
      check(res, { "signup accepted, capped or rate limited": () => ok });
    });
  }

  // Log in AT MOST ONCE per VU and reuse the token. Logging in on every
  // iteration trips the auth service's per-IP rate limit (~30 req / 5 min) and
  // reports as 100% login failure even when credentials are valid.
  if (!vuLoginDone && LOGIN_EMAIL && LOGIN_PASSWORD && SUPABASE_URL && ANON_KEY) {
    vuLoginDone = true;
    group("login", () => {
      const res = http.post(
        `${SUPABASE_URL}/auth/v1/token?grant_type=password`,
        JSON.stringify({ email: LOGIN_EMAIL, password: LOGIN_PASSWORD }),
        { headers: authHeaders(), tags: { name: "login" } },
      );
      const limited = res.status === 429;
      if (limited) authRateLimited.add(1);
      const ok = res.status === 200;
      // A 429 is an infrastructure guardrail, not a login defect.
      if (!limited) loginFail.add(!ok);
      check(res, { "login 200 or rate limited": () => ok || limited });
      if (ok) {
        try {
          vuToken = res.json("access_token") || "";
        } catch (_) {
          vuToken = "";
        }
      } else if (!limited) {
        console.error(`login failed: ${res.status} ${String(res.body).slice(0, 200)}`);
      }
    });
  }
  const accessToken = vuToken;


  group("scan trigger (provider stubbed)", () => {
    const surfaces = ["supabase", "github", "vercel"];
    const surface = surfaces[Math.floor(Math.random() * surfaces.length)];
    const res = http.post(
      `${BASE_URL}/api/public/loadtest/scan`,
      JSON.stringify({ surface, providerLatencyMs: 250, providerHang: false }),
      {
        headers: {
          "Content-Type": "application/json",
          "x-loadtest-secret": LOADTEST_SECRET,
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
        tags: { name: "scan" },
        timeout: "30s",
      },
    );
    const ok = res.status === 200;
    scanFail.add(!ok);
    check(res, { "scan 200": () => ok });
    if (ok) {
      try {
        scanProviderMs.add(res.json("provider.ms"));
      } catch (_) {
        /* ignore */
      }
    }
  });

  sleep(Math.random() * 2 + 1); // 1–3s think time
}
