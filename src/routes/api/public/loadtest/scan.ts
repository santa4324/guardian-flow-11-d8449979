import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

/**
 * Load-test-only scan trigger.
 *
 * WHY THIS EXISTS: the real scan entry points are `createServerFn` RPCs, which
 * cannot be driven over plain HTTP from k6 (they use TanStack's serialized RPC
 * protocol). This route exercises the same request shape — auth check, input
 * validation, rate-limit read, per-request work — while STUBBING the outbound
 * BYOK / AI-provider call, so a load test never touches a third-party API.
 *
 * SAFETY: hard-disabled unless BOTH env vars are set on the target deployment:
 *   LOADTEST_ENABLED=1
 *   LOADTEST_SECRET=<random string>   (must match the x-loadtest-secret header)
 * It performs no database writes and returns no user data. Never set these on
 * production — staging only.
 */

const Body = z.object({
  surface: z.enum(["supabase", "github", "vercel"]),
  /** Simulated provider latency in ms (what the real BYOK call would cost). */
  providerLatencyMs: z.number().int().min(0).max(30_000).default(250),
  /** Force the stub to hang so you can observe timeout behaviour under load. */
  providerHang: z.boolean().default(false),
});

/** Stand-in for the outbound AI/BYOK provider request. No network egress. */
async function stubProviderCall(latencyMs: number, hang: boolean, timeoutMs = 15_000) {
  const started = Date.now();
  const wait = hang ? timeoutMs + 5_000 : latencyMs;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    await new Promise<void>((resolve, reject) => {
      const t = setTimeout(resolve, wait);
      controller.signal.addEventListener("abort", () => {
        clearTimeout(t);
        reject(new Error("provider_timeout"));
      });
    });
    return { ok: true as const, ms: Date.now() - started };
  } catch {
    return { ok: false as const, ms: Date.now() - started, error: "provider_timeout" };
  } finally {
    clearTimeout(timer);
  }
}

export const Route = createFileRoute("/api/public/loadtest/scan")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const enabled = process.env["LOADTEST_ENABLED"] === "1";
        const secret = process.env["LOADTEST_SECRET"];
        if (!enabled || !secret) return new Response("Not found", { status: 404 });
        if (request.headers.get("x-loadtest-secret") !== secret) {
          return new Response("Forbidden", { status: 403 });
        }

        let parsed: z.infer<typeof Body>;
        try {
          parsed = Body.parse(await request.json());
        } catch {
          return Response.json({ error: "invalid_input" }, { status: 400 });
        }

        const started = Date.now();
        const provider = await stubProviderCall(parsed.providerLatencyMs, parsed.providerHang);

        return Response.json(
          {
            surface: parsed.surface,
            provider,
            totalMs: Date.now() - started,
            stubbed: true,
          },
          { status: provider.ok ? 200 : 504 },
        );
      },
    },
  },
});
