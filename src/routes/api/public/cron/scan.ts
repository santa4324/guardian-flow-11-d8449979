import { createFileRoute } from "@tanstack/react-router";
import { logInfo, logError } from "@/lib/observability";
import { getRuntimeEnv } from "@/lib/runtime-env";
import { secretsMatch } from "@/lib/secure-compare.server";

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

        // Verify the cron secret (finding M2): timing-safe comparison, and a
        // generic 401 so unauthenticated callers cannot distinguish "not
        // configured" from "wrong secret".
        const expectedSecret = await getRuntimeEnv("CRON_SECRET");
        if (!expectedSecret || !secretsMatch(secret, expectedSecret)) {
          return new Response("Unauthorized", { status: 401 });
        }

        try {
          const { runScheduledScans } = await import("@/lib/scheduled-scan");
          // Optional ?force=provider/project_ref runs that connection now,
          // bypassing the once-per-day/week dedupe (used for end-to-end tests).
          const force = url.searchParams.get("force") ?? undefined;
          const result = await runScheduledScans({ force });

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
              // Which DB this worker reads — catches a worker still pointed at
              // a pre-migration database.
              dbProjectRef: result.dbProjectRef,
              // Per-connection outcomes (scanned/skipped_not_due/failed) so the
              // GitHub Actions log shows WHY a tick did nothing.
              details: result.details,
            }),
            {
              status: 200,
              headers: { "Content-Type": "application/json" },
            },
          );
        } catch (e) {
          logError({ event: "cron.scan.failed" }, e);
          return new Response(JSON.stringify({ ok: false, error: (e as Error).message }), {
            status: 500,
            headers: { "Content-Type": "application/json" },
          });
        }
      },
    },
  },
});
