// One-off verification of the GSC service-account credential chain.
// Mints an OAuth2 token from the JWT and calls the Search Console sites API.
// Never prints secrets — only HTTP status and property URLs.
import { createSign } from "node:crypto";
import { readFileSync } from "node:fs";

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

const header = { alg: "RS256", typ: "JWT" };
const unsigned = `${b64u(JSON.stringify(header))}.${b64u(JSON.stringify(claim))}`;
const signer = createSign("RSA-SHA256");
signer.update(unsigned);
const signature = b64u(signer.sign(key.private_key));

const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
  method: "POST",
  headers: { "Content-Type": "application/x-www-form-urlencoded" },
  body: new URLSearchParams({
    grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
    assertion: `${unsigned}.${signature}`,
  }),
});

if (!tokenRes.ok) {
  console.error("token endpoint failed:", tokenRes.status, await tokenRes.text());
  process.exit(1);
}
const { access_token } = await tokenRes.json();

const sitesRes = await fetch("https://www.googleapis.com/webmasters/v3/sites", {
  headers: { Authorization: `Bearer ${access_token}` },
});

console.log("sites API status:", sitesRes.status);
if (sitesRes.ok) {
  const data = await sitesRes.json();
  const sites = (data.siteEntry ?? []).map((s) => `${s.permissionLevel}: ${s.siteUrl}`);
  console.log(sites.length ? sites.join("\n") : "(no properties visible yet — add the service account as a user in Search Console)");
}
