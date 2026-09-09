import { createFileRoute } from "@tanstack/react-router";
import { logInfo, logError } from "@/lib/observability";

async function getRuntimeSecret(name: string): Promise<string | undefined> {
  // Cloudflare Pages exposes production secrets through the per-request env
  // binding. Keep process.env as a fallback for local/Node deployments. This
  // is intentionally resolved inside the request handler after deployment.
  const fromProcess = process.env[name];
  if (fromProcess) return fromProcess;
  try {
    const { env } = await import("cloudflare:workers");
    return (env as Record<string, unknown>)[name] as string | undefined;
  } catch {
    return undefined;
  }
}

/**
 * Cron endpoint: triggers scheduled scans for all connections with active schedules.
 * Protected by a secret query parameter to prevent unauthorized triggering.
 *
 * Usage: GET /api/public/cron/scan?secret=CRON_SECRET_VALUE
 *
 * In production, configure this as a cron job in your hosting provider
 * (e.g., Vercel Cron, Supabase Edge Function, or external cron service).
 */
export const Route = createFileRoute("/api/public/cron/scan")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        const secret = url.searchParams.get("secret");

        // Verify the cron secret
        const expectedSecret = await getRuntimeSecret("CRON_SECRET");
        if (!expectedSecret) {
          return new Response("CRON_SECRET not configured", { status: 500 });
        }
        if (secret !== expectedSecret) {
          return new Response("Unauthorized", { status: 401 });
        }

        try {
          const { runScheduledScans } = await import("@/lib/scheduled-scan");
          const result = await runScheduledScans();

          logInfo(
            { event: "cron.scan.completed" },
            {
              scanned: result.scanned,
              driftDetected: result.driftDetected,
              errors: result.errors.length,
            },
          );

          return new Response(
            JSON.stringify({
              ok: true,
              scanned: result.scanned,
              driftDetected: result.driftDetected,
              errors: result.errors,
            }),
            {
              status: 200,
              headers: { "Content-Type": "application/json" },
            },
          );
        } catch (e) {
          logError({ event: "cron.scan.failed" }, e);
          return new Response(
            JSON.stringify({ ok: false, error: (e as Error).message }),
            {
              status: 500,
              headers: { "Content-Type": "application/json" },
            },
          );
        }
      },
    },
  },
});
