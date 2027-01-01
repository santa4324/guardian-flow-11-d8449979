/**
 * Plain-language fix steps shown under each finding on `/scan-instant`.
 * Kept free of framework imports so it can be reused by landing pages.
 */

export type FixTarget = { ruleId?: string; category?: string; message?: string };

const CONNECT_STEP = "Connect your project in StackShield to apply the fix automatically.";

export function fixStepsFor(finding: FixTarget): string[] {
  const id = finding.ruleId ?? "";
  const category = finding.category ?? "";

  if (id === "secret.jwt_service_role" || id === "secret.supabase_pat") {
    return [
      "Open your Supabase dashboard, go to Project Settings, then API keys.",
      "Rotate the service_role key or access token. The old one stops working at once.",
      "Move the key to a server-only environment variable and redeploy.",
    ];
  }
  if (id === "secret.stripe_live_key" || id === "secret.stripe_restricted_key") {
    return [
      "Open the Stripe dashboard, go to Developers, then API keys.",
      "Roll the live key. The old key stops working at once.",
      "Keep the new key in a server-only variable, never a VITE_ or NEXT_PUBLIC_ one.",
    ];
  }
  if (id === "secret.aws_access_key") {
    return [
      "Open the AWS console, go to IAM, then Security credentials.",
      "Deactivate and delete the exposed access key, then create a new one.",
      "Store the new key on your server only.",
    ];
  }
  if (id === "secret.database_url") {
    return [
      "Open your database dashboard and reset the password for the exposed user.",
      "Update the connection string in your server environment variables.",
      "Remove it from any browser-side code and redeploy.",
    ];
  }
  if (id.startsWith("secret.")) {
    return [
      "Rotate the key or token in the provider's dashboard now.",
      "Move it out of browser code into a server-only environment variable.",
      "Redeploy, then run the scan again to confirm the key is gone.",
    ];
  }
  if (id === "exposure.dotenv" || id === "exposure.git_config" || id === "exposure.git_head") {
    return [
      "Remove the file from your public web root.",
      "Rotate any keys it contained.",
      "Block dot-files and .git in your host config, then redeploy.",
    ];
  }
  if (id === "exposure.sql_dump") {
    return ["Delete the dump file from your public web root.", "Rotate any credentials it held.", "Run the scan again."];
  }
  if (id === "exposure.api_spec") {
    return [
      "Serve the API description only to logged-in developers.",
      "Or turn it off in production.",
    ];
  }
  if (id === "bundle.source_map") {
    return [
      "Turn off source maps in your production build.",
      "Or do not upload the .map files to your host.",
      "Redeploy so the .map URL returns 404.",
    ];
  }
  if (id === "exposure.supabase_open_table") {
    return [
      "Connect your Supabase project to see which tables returned rows to anonymous visitors.",
      "Turn on Row Level Security for each of those tables in Supabase.",
      "Add policies for the rows each role should read, then run the scan again.",
    ];
  }
  if (id.startsWith("header.missing.")) {
    const header = id.slice("header.missing.".length);
    return [
      `Add the ${header} header on your host. On Vercel use vercel.json headers; on Netlify use _headers.`,
      "Or set the header in your framework middleware.",
      "Redeploy, then run the scan again.",
    ];
  }
  if (id.startsWith("cookies.")) {
    return [
      "Add HttpOnly, SameSite=Lax or Strict, and Secure to your session cookie.",
      "Redeploy and check the cookie in your browser dev tools.",
    ];
  }
  if (id === "tls.no_https_redirect") {
    return [
      "Turn on automatic HTTPS redirect in your host (Cloudflare, Vercel, Netlify).",
      "Run the scan again to confirm http:// goes to https://.",
    ];
  }
  if (id.startsWith("cors.") || id === "config.cors_wildcard") {
    return [
      "Replace the wildcard or reflected origin with a list of your real domains.",
      "Only allow credentials for those origins.",
      "Redeploy and run the scan again.",
    ];
  }
  if (id === "dns.missing_spf") {
    return [
      "Add a TXT record on your domain root starting with v=spf1.",
      "List only the services that send your email, then end with -all.",
    ];
  }
  if (id === "dns.missing_dmarc") {
    return [
      "Add a TXT record named _dmarc on your domain with v=DMARC1; p=none; rua=mailto:you@yourdomain.",
      "Check reports for a week, then move p= to quarantine or reject.",
    ];
  }
  if (id === "domain.expiring") {
    return ["Renew the domain in your registrar now.", "Turn on auto-renew so it does not lapse again."];
  }
  if (category === "secret") {
    return ["Rotate the key in the provider dashboard.", CONNECT_STEP];
  }
  if (category === "exposure") {
    return ["Remove the exposed file from public access.", CONNECT_STEP];
  }
  return [CONNECT_STEP];
}

/**
 * Copy-paste prompt for an AI builder (Lovable, Bolt, Cursor, v0, Claude Code).
 * Uses only the finding message and fix steps, never the secret value.
 */
export function fixPromptFor(finding: FixTarget): string {
  const problem = finding.message
    ? `My web app has this security issue: ${finding.message}`
    : "My web app has a security issue found by an external scan";
  const steps = fixStepsFor(finding)
    .map((step, i) => `${i + 1}. ${step}`)
    .join("\n");
  return `${problem}.\n\nPlease fix it:\n${steps}\n\nThen redeploy and tell me what you changed so I can run the scan again.`;
}
