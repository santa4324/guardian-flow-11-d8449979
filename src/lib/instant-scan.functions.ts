/**
 * Public instant scanner — limited, passive, read-only scan of any public URL.
 * No authentication required. Rate-limited by IP.
 *
 * The work happens in ./passive-scan.ts: it reads the public page, the scripts
 * the page references, two well-known paths, and sends one CORS probe — all
 * through the SSRF-safe fetcher in ./ssrf-guard.ts. It never probes databases,
 * never uses a discovered key or token, and never sends exploit payloads.
 *
 * Results are coverage-aware: no letter grade, an explicit "Checked" /
 * "Not checked" list, and a result level in words.
 */
import { createServerFn } from "@tanstack/react-start";
import { createIpRateLimitMiddleware } from "./rate-limit.server";
import { runPassiveScan } from "./passive-scan";
import { z } from "zod";

export const instantScan = createServerFn({ method: "POST" })
  .middleware([
    createIpRateLimitMiddleware("ip:instant-scan", 5, 60), // 5 scans per minute per IP
  ])
  .inputValidator((input) =>
    z.object({ url: z.string().url("Please enter a valid URL") }).parse(input),
  )
  .handler(async ({ data }) => {
    try {
      return await runPassiveScan(data.url.trim());
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : "unknown error";
      return { ok: false as const, error: `Could not scan ${data.url.trim()}: ${message}` };
    }
  });
