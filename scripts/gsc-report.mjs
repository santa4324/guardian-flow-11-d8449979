// Weekly striking-distance report from Google Search Console.
// Usage: node scripts/gsc-report.mjs [days] [minImpressions]
//   days            lookback window (default 90)
//   minImpressions  minimum impressions to consider (default 20)
// Prints only aggregated search data — no secrets.
import { createSign } from "node:crypto";
import { readFileSync } from "node:fs";

const DAYS = Number(process.argv[2] ?? 90);
const MIN_IMPR = Number(process.argv[3] ?? 20);
const SITE = "https://stackshield.org/";

const key = JSON.parse(
  readFileSync(new URL("../.secrets/gsc-service-account.json", import.meta.url), "utf8"),
);

const b64u = (buf) =>
  Buffer.from(buf).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

async function getToken() {
  const claim = {
    iss: key.client_email,
    scope: "https://www.googleapis.com/auth/webmasters.readonly",
    aud: "https://oauth2.googleapis.com/token",
    iat: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + 3600,
  };
  const unsigned = `${b64u(JSON.stringify({ alg: "RS256", typ: "JWT" }))}.${b64u(JSON.stringify(claim))}`;
  const signer = createSign("RSA-SHA256");
  signer.update(unsigned);
  const sig = b64u(signer.sign(key.private_key));
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${unsigned}.${sig}`,
    }),
  });
  if (!res.ok) throw new Error(`token failed: ${res.status}`);
  const { access_token } = await res.json();
  return access_token;
}

async function query(token, dims, extra = {}) {
  const end = new Date(Date.now() - 3 * 86400e3); // GSC data lag ~3 days
  const start = new Date(end.getTime() - DAYS * 86400e3);
  const res = await fetch(
    `https://searchconsole.googleapis.com/webmasters/v3/sites/${encodeURIComponent(SITE)}/searchAnalytics/query`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        startDate: start.toISOString().slice(0, 10),
        endDate: end.toISOString().slice(0, 10),
        dimensions: dims,
        rowLimit: 25000,
        ...extra,
      }),
    },
  );
  if (!res.ok) throw new Error(`query failed: ${res.status} ${await res.text()}`);
  return (await res.json()).rows ?? [];
}

const token = await getToken();

// ── 1. Striking distance: position 4–20 ──
const qp = await query(token, ["query", "page"]);
const striking = qp
  .filter((r) => r.position >= 4 && r.position <= 20 && r.impressions >= MIN_IMPR)
  .sort((a, b) => b.impressions - a.impressions)
  .slice(0, 25);

console.log(`\n══ Striking distance (pos 4–20, ≥${MIN_IMPR} impressions, last ${DAYS}d) ══`);
console.log("clicks  imps   pos   CTR    query → page");
for (const r of striking) {
  const page = r.keys[1].replace("https://stackshield.org", "") || "/";
  console.log(
    `${String(r.clicks).padStart(5)}  ${String(r.impressions).padStart(5)}  ${r.position.toFixed(1).padStart(5)}  ${(r.ctr * 100).toFixed(1).padStart(4)}%  ${r.keys[0]} → ${page}`,
  );
}

// ── 2. Snippet opportunities: top-3 rank but weak CTR ──
const snippet = qp
  .filter((r) => r.position < 4 && r.impressions >= 100 && r.ctr < 0.05)
  .sort((a, b) => b.impressions - a.impressions)
  .slice(0, 10);

console.log(`\n══ Snippet opportunities (top-3 rank, <5% CTR, ≥100 imps) ══`);
for (const r of snippet) {
  const page = r.keys[1].replace("https://stackshield.org", "") || "/";
  console.log(
    `pos ${r.position.toFixed(1)}  ${(r.ctr * 100).toFixed(1)}%  ${String(r.impressions).padStart(5)} imps  "${r.keys[0]}" → ${page}`,
  );
}

// ── 3. Page totals ──
const pages = await query(token, ["page"]);
const topPages = [...pages].sort((a, b) => b.clicks - a.clicks).slice(0, 10);
console.log(`\n══ Top pages by clicks (last ${DAYS}d) ══`);
for (const r of topPages) {
  const page = r.keys[0].replace("https://stackshield.org", "") || "/";
  console.log(`${String(r.clicks).padStart(6)} clicks  ${String(r.impressions).padStart(7)} imps  pos ${r.position.toFixed(1)}  ${page}`);
}
