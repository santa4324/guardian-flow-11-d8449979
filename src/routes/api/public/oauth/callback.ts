import { createFileRoute } from "@tanstack/react-router";
import { logInfo, logWarn } from "@/lib/observability";

/**
 * Provider OAuth redirect target.
 *
 * Public by necessity (the provider redirects the browser here with no app
 * session guarantees), so it authenticates the request through the single-use,
 * expiring `state` row created when the flow started — that row carries the
 * user id. No user id is ever read from the query string.
 */
export const Route = createFileRoute("/api/public/oauth/callback")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        const state = url.searchParams.get("state") ?? "";
        const code = url.searchParams.get("code") ?? "";
        const providerParam = url.searchParams.get("provider") ?? "";
        const teamId = url.searchParams.get("teamId") ?? null;
        const providerError = url.searchParams.get("error");

        const fail = (message: string) =>
          new Response(null, {
            status: 302,
            headers: {
              Location: `/scan?connect_error=${encodeURIComponent(message)}`,
              "Cache-Control": "no-store",
            },
          });

        if (providerError) return fail("Sign-in was cancelled or denied.");
        if (!state || !code) return fail("The provider redirect was incomplete.");

        const { consumeState, completeOAuth, callbackUrl } = await import(
          "@/lib/provider-oauth.server"
        );

        try {
          logInfo(
            { event: "oauth.callback.start", endpoint: "oauthCallback" },
            { provider: providerParam, hasCode: !!code, hasState: !!state, hasTeamId: !!teamId },
          );
          const consumed = await consumeState(state);
          logInfo(
            { event: "oauth.callback.consumed", endpoint: "oauthCallback", userId: consumed.userId },
            { provider: consumed.provider, redirectPath: consumed.redirectPath },
          );
          // Guard against a mismatched/forged provider hint in the URL.
          if (providerParam && providerParam !== consumed.provider) {
            return fail("The provider redirect did not match the request.");
          }
          const proto = request.headers.get("x-forwarded-proto") ?? url.protocol.replace(":", "");
          const host = request.headers.get("x-forwarded-host") ?? url.host;
          const origin = `${proto}://${host}`;
          // Same URL string the authorize step registered.
          void callbackUrl(origin, consumed.provider);

          logInfo(
            { event: "oauth.callback.exchange", endpoint: "oauthCallback", userId: consumed.userId },
            { provider: consumed.provider, origin },
          );
          await completeOAuth({
            provider: consumed.provider,
            code,
            userId: consumed.userId,
            codeVerifier: consumed.codeVerifier,
            origin,
            teamId,
          });
          logInfo(
            { event: "oauth.callback.complete", endpoint: "oauthCallback", userId: consumed.userId },
            { provider: consumed.provider },
          );

          return new Response(null, {
            status: 302,
            headers: {
              Location: `${consumed.redirectPath}?connected=${consumed.provider}`,
              "Cache-Control": "no-store",
            },
          });
        } catch (e: any) {
          logWarn(
            { event: "oauth.callback_failed", endpoint: "oauthCallback", userId: null },
            { reason: e?.message ?? "unknown", provider: providerParam },
          );
          return fail(e?.message ?? "Secure sign-in could not be completed.");
        }
      },
    },
  },
});
