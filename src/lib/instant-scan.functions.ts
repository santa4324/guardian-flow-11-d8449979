/**
 * Public instant scanner — limited read-only scan of any URL.
 * No authentication required. Rate-limited by IP.
 *
 * Checks performed:
 * - Exposed API keys/secrets in HTML source
 * - Missing security headers
 * - Common misconfigurations
 */
import { createServerFn } from "@tanstack/react-start";
import { createIpRateLimitMiddleware, IP_API_LIMIT, IP_API_WINDOW_SECONDS } from "./rate-limit.server";
import { fetchWithTimeout, TIMEOUT_MS } from "./fetch-timeout";
import { z } from "zod";

/** Patterns that look like leaked secrets in source code */
const SECRET_PATTERNS = [
  { pattern: /(?:api[_-]?key|apikey)\s*[:=]\s*["']([A-Za-z0-9_\-]{20,})["']/gi, name: "API Key" },
  { pattern: /(?:secret|client[_-]?secret)\s*[:=]\s*["']([A-Za-z0-9_\-]{20,})["']/gi, name: "Secret" },
  { pattern: /(?:token|access[_-]?token|auth[_-]?token)\s*[:=]\s*["']([A-Za-z0-9_\-\.]{20,})["']/gi, name: "Token" },
  { pattern: /(?:password|passwd|pwd)\s*[:=]\s*["']([^"']{8,})["']/gi, name: "Password" },
  { pattern: /(?:supabase|firebase|aws|gcp)[_-]?(?:key|secret|token)\s*[:=]\s*["']([A-Za-z0-9_\-]{20,})["']/gi, name: "Cloud Secret" },
  { pattern: /sk_live_[A-Za-z0-9]+/g, name: "Stripe Live Key" },
  { pattern: /sk_test_[A-Za-z0-9]+/g, name: "Stripe Test Key" },
  { pattern: /ghp_[A-Za-z0-9]+/g, name: "GitHub PAT" },
  { pattern: /sbp_[A-Za-z0-9]+/g, name: "Supabase PAT" },
  { pattern: /AIza[A-Za-z0-9_\-]{35}/g, name: "Google API Key" },
  { pattern: /AKIA[A-Z0-9]{16}/g, name: "AWS Access Key" },
];

/** Security headers that should be present */
const SECURITY_HEADERS = [
  { header: "content-security-policy", name: "Content-Security-Policy", severity: "high" as const },
  { header: "x-frame-options", name: "X-Frame-Options", severity: "medium" as const },
  { header: "x-content-type-options", name: "X-Content-Type-Options", severity: "medium" as const },
  { header: "strict-transport-security", name: "Strict-Transport-Security", severity: "high" as const },
  { header: "x-xss-protection", name: "X-XSS-Protection", severity: "low" as const },
  { header: "referrer-policy", name: "Referrer-Policy", severity: "low" as const },
];

type Finding = {
  id: string;
  severity: "critical" | "high" | "medium" | "low";
  category: "secret" | "header" | "config";
  message: string;
  detail: string;
};

/** Generate a grade based on findings */
function calculateGrade(findings: Finding[]): string {
  const critical = findings.filter((f) => f.severity === "critical").length;
  const high = findings.filter((f) => f.severity === "high").length;
  const medium = findings.filter((f) => f.severity === "medium").length;

  if (critical > 0) return "F";
  if (high > 2) return "D";
  if (high > 0) return "C";
  if (medium > 2) return "C";
  if (medium > 0) return "B";
  if (findings.length > 0) return "B+";
  return "A";
}

export const instantScan = createServerFn({ method: "POST" })
  .middleware([
    createIpRateLimitMiddleware("ip:instant-scan", 5, 60), // 5 scans per minute per IP
  ])
  .inputValidator((input) =>
    z.object({ url: z.string().url("Please enter a valid URL") }).parse(input),
  )
  .handler(async ({ data }) => {
    const url = data.url.trim();

    // Fetch the page
    let html: string;
    let headers: Record<string, string>;
    try {
      const res = await fetchWithTimeout(url, {}, TIMEOUT_MS.github, "Instant scan");
      headers = {};
      res.headers.forEach((v, k) => {
        headers[k.toLowerCase()] = v;
      });
      html = await res.text();
    } catch (e: any) {
      return {
        ok: false as const,
        error: `Could not fetch ${url}: ${e?.message ?? "unknown error"}`,
      };
    }

    const findings: Finding[] = [];
    let id = 0;

    // Check for leaked secrets in source
    for (const { pattern, name } of SECRET_PATTERNS) {
      const regex = new RegExp(pattern.source, pattern.flags);
      let match;
      while ((match = regex.exec(html)) !== null) {
        const context = html.slice(
          Math.max(0, match.index - 30),
          Math.min(html.length, match.index + match[0].length + 30),
        );
        findings.push({
          id: `secret-${++id}`,
          severity: "critical",
          category: "secret",
          message: `${name} found in page source`,
          detail: `Pattern: ...${context.replace(/\n/g, " ")}...`,
        });
      }
    }

    // Check for missing security headers
    for (const { header, name, severity } of SECURITY_HEADERS) {
      if (!headers[header]) {
        findings.push({
          id: `header-${++id}`,
          severity,
          category: "header",
          message: `Missing ${name} header`,
          detail: `The ${name} header should be set to protect against common attacks.`,
        });
      }
    }

    // Check for open CORS
    const corsHeader = headers["access-control-allow-origin"];
    if (corsHeader === "*") {
      findings.push({
        id: `cors-${++id}`,
        severity: "high",
        category: "config",
        message: "Open CORS policy (Access-Control-Allow-Origin: *)",
        detail: "Any website can read API responses from this origin. Restrict to your domain.",
      });
    }

    // Check for exposed server info
    const serverHeader = headers["server"];
    if (serverHeader) {
      findings.push({
        id: `server-${++id}`,
        severity: "low",
        category: "config",
        message: `Server header exposes version: ${serverHeader}`,
        detail: "Remove or obfuscate the Server header to avoid fingerprinting.",
      });
    }

    // Check for X-Powered-By
    const poweredBy = headers["x-powered-by"];
    if (poweredBy) {
      findings.push({
        id: `powered-${++id}`,
        severity: "low",
        category: "config",
        message: `X-Powered-By header exposes: ${poweredBy}`,
        detail: "Remove the X-Powered-By header to avoid fingerprinting.",
      });
    }

    const grade = calculateGrade(findings);
    const summary = {
      critical: findings.filter((f) => f.severity === "critical").length,
      high: findings.filter((f) => f.severity === "high").length,
      medium: findings.filter((f) => f.severity === "medium").length,
      low: findings.filter((f) => f.severity === "low").length,
    };

    return {
      ok: true as const,
      url,
      grade,
      findings,
      summary,
      scannedAt: new Date().toISOString(),
    };
  });
