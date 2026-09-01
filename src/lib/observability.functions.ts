import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { logError, logWarn } from "./observability";
import { checkIpRateLimit, extractClientIp, IP_API_LIMIT, IP_API_WINDOW_SECONDS } from "./rate-limit.server";
import { getRequest } from "@tanstack/react-start/server";

/**
 * Records auth-flow failures (sign-in, sign-up, password reset, verification)
 * server-side with structured context so they can be debugged from logs.
 * Never accepts or logs passwords.
 */
export const logAuthFailure = createServerFn({ method: "POST" })
  .inputValidator((input) =>
    z
      .object({
        step: z.enum([
          "sign_in",
          "sign_up",
          "sign_out",
          "password_reset_request",
          "password_reset_complete",
          "email_verification",
          "session_restore",
        ]),
        message: z.string().trim().max(500),
        code: z.string().trim().max(120).optional(),
        status: z.number().int().optional(),
        email: z.string().trim().max(255).optional(),
        userId: z.string().trim().max(64).optional(),
        route: z.string().trim().max(200).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data }) => {
    // Per-IP rate limit: same as general API to prevent logging spam
    try {
      const ip = extractClientIp(getRequest());
      const rl = await checkIpRateLimit(ip, "ip:api", IP_API_LIMIT, IP_API_WINDOW_SECONDS);
      if (!rl.ok) return { ok: true as const }; // Silently drop to avoid giving attackers info
    } catch {
      // If rate limiting is unavailable, proceed
    }

    // Log the email domain only — enough to correlate without storing PII in logs.
    const emailDomain = data.email?.includes("@") ? data.email.split("@").pop() : undefined;
    const ctx = {
      event: "auth.failure",
      endpoint: `auth:${data.step}`,
      userId: data.userId ?? null,
      input: {
        step: data.step,
        route: data.route,
        emailDomain,
        code: data.code,
        status: data.status,
      },
    };
    if (data.status && data.status >= 500) {
      logError(ctx, new Error(data.message));
    } else {
      logWarn(ctx, { reason: data.message });
    }
    return { ok: true as const };
  });
