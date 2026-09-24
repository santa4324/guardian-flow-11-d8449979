// One-off GSC diagnostics: sitemap status + index coverage of key pages.
import { createSign } from "node:crypto";
import { readFileSync } from "node:fs";

const SITE = "https://stackshield.org/";
const key = JSON.parse(
  readFileSync(new URL("../.secrets/gsc-service-account.json", import.meta.url), "utf8"),
);
const b64u = (buf) =>
  Buffer.from(buf).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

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
const token = await fetch("https://oauth2.googleapis.com/token", {
  method: "POST",
  headers: { "Content-Type": "application/x-www-form-urlencoded" },
  body: new URLSearchParams({
    grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
    assertion: `${unsigned}.${b64u(signer.sign(key.private_key))}`,
  }),
}).then((r) => r.json()).then((d) => d.access_token);

// Sitemap submission status
const sm = await fetch(
  `https://searchconsole.googleapis.com/webmasters/v3/sites/${encodeURIComponent(SITE)}/sitemaps`,
  { headers: { Authorization: `Bearer ${token}` } },
).then((r) => r.json());
console.log("══ Sitemaps submitted in GSC ══");
for (const s of sm.sitemap ?? []) {
  console.log(`${s.path}  type=${s.type}  lastRead=${s.lastdownloaddate}  errors=${s.errors}  pending=${s.isPending}`);
}
if (!sm.sitemap?.length) console.log("(none submitted yet!)");

// Index inspection of priority pages
const pages = [
  "https://stackshield.org/",
  "https://stackshield.org/scan-instant",
  "https://stackshield.org/guides",
  "https://stackshield.org/guides/supabase-rls-not-working",
  "https://stackshield.org/guides/leaked-api-keys-vibe-coded-app",
  "https://stackshield.org/guides/vibe-coding-security-risks",
  "https://stackshield.org/guides/is-my-lovable-app-secure",
  "https://stackshield.org/guides/supabase-security-checklist",
];
console.log("\n══ Index status ══");
for (const url of pages) {
  const res = await fetch("https://searchconsole.googleapis.com/v1/urlInspection/index:inspect", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ inspectionUrl: url, siteUrl: SITE }),
  });
  if (!res.ok) {
    console.log(`${url} → inspect failed: ${res.status}`);
    continue;
  }
  const r = await res.json();
  const idx = r.inspectionResult?.indexStatusResult;
  console.log(
    `${url.replace("https://stackshield.org", "") || "/"} → ${idx?.verdict ?? "?"} (${idx?.indexingState ?? "?"})  coverage=${idx?.coverageState ?? "?"}  fetched=${idx?.lastCrawlTime ?? "never"}`,
  );
}
