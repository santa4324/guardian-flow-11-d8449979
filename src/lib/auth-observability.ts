// Structured logging for pre-auth (401) rejections.
//
// `requireSupabaseAuth` lives in generated code and throws before any handler
// runs, so `withOpLog` never sees those failures. This global function
// middleware wraps the whole server-function chain, so its `next()` also covers
// the generated auth middleware — letting us log rejections through the same
// structured logger as everything else.

import { createMiddleware } from "@tanstack/react-start";
import { getRequest, getRequestIP } from "@tanstack/react-start/server";

import { logWarn } from "./observability";

function newRequestId(): string {
  try {
    return crypto.randomUUID();
  } catch {
    return Math.random().toString(36).slice(2, 12);
  }
}

function isAuthRejection(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error ?? "");
  return /unauthorized|missing supabase environment variable/i.test(message);
}

export const logAuthRejections = createMiddleware({ type: "function" }).server(
  async ({ next }) => {
    try {
      return await next();
    } catch (error) {
      if (!isAuthRejection(error)) throw error;

      const requestId = newRequestId();
      let endpoint: string | undefined;
      let method: string | undefined;
      let ip: string | null = null;
      let hasAuthHeader = false;
      let userAgent: string | null = null;

      try {
        const request = getRequest();
        if (request) {
          method = request.method;
          try {
            const url = new URL(request.url);
            endpoint = `${url.pathname}${url.search}`;
          } catch {
            endpoint = request.url;
          }
          hasAuthHeader = Boolean(request.headers?.get("authorization"));
          userAgent = request.headers?.get("user-agent") ?? null;
        }
      } catch {
        // request context unavailable — keep whatever we collected
      }

      try {
        ip = getRequestIP({ xForwardedFor: true }) ?? null;
      } catch {
        ip = null;
      }

      // Note: the reason string comes from our own middleware, never user input.
      logWarn({
        event: "auth.rejected",
        endpoint: endpoint ?? "unknown",
        requestId,
        userId: null,
        method,
        ip,
        userAgent,
        hasAuthHeader,
        reason: error instanceof Error ? error.message : String(error),
      });

      throw error;
    }
  },
);
