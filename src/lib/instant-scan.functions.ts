/**
 * Public instant scanner — limited, passive, read-only scan of any public URL.
 * No authentication required. Rate-limited by IP.
 *
 * Checks performed (see ./instant-scan-core.ts):
 * - Known-format secrets in the publicly served HTML, with JWTs classified by
 *   their decoded payload so platform tokens are not reported as leaks
 * - Missing security headers (downgraded on platform-managed hosts)
 * - Common misconfigurations
 *
 * The fetch goes through ./ssrf-guard.ts: http/https on ports 80/443 only,
 * DNS answers validated against private/internal ranges on every redirect,
 * max 3 redirects, 2 MB cap, no cookies or credentials.
 *
 * The scanner stays passive: it reads the public page and nothing else. It does
 * not probe databases, try discovered keys, or send exploit payloads.
 */
import { createServerFn } from "@tanstack/react-start";
import { createIpRateLimitMiddleware } from "./rate-limit.server";
import { analyzePage } from "./instant-scan-core";
import { fetchPublicPage, SsrfError } from "./ssrf-guard";
import { z } from "zod";

export const instantScan = createServerFn({ method: "POST" })
  .middleware([
    createIpRateLimitMiddleware("ip:instant-scan", 5, 60), // 5 scans per minute per IP
  ])
  .inputValidator((input) =>
    z.object({ url: z.string().url("Please enter a valid URL") }).parse(input),
  )
  .handler(async ({ data }) => {
    const url = data.url.trim();

    let page;
    try {
      page = await fetchPublicPage(url);
    } catch (e: unknown) {
      if (e instanceof SsrfError) {
        return { ok: false as const, error: e.message };
      }
      const message = e instanceof Error ? e.message : "unknown error";
      return { ok: false as const, error: `Could not fetch ${url}: ${message}` };
    }

    if (page.status >= 400) {
      return {
        ok: false as const,
        error: `The target returned HTTP ${page.status}. Only publicly reachable pages can be scanned.`,
      };
    }

    const { grade, findings, summary } = analyzePage({
      url: page.finalUrl,
      html: page.html,
      headers: page.headers,
    });

    return {
      ok: true as const,
      url: page.finalUrl,
      grade,
      findings,
      summary,
      scannedAt: new Date().toISOString(),
    };
  });
