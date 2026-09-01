import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { createIpRateLimitMiddleware, IP_BILLING_LIMIT, IP_BILLING_WINDOW_SECONDS } from "./rate-limit.server";
import { logError, logInfo } from "./observability";

const usernameRe = /^[a-zA-Z0-9_.-]{3,32}$/;

export const getAccount = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId, claims } = context;
    const { data, error } = await supabase
      .from("profiles")
      .select("id, email, username, full_name, plan, report_brand_name")
      .eq("id", userId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return {
      id: userId,
      email: (claims as any)?.email ?? data?.email ?? null,
      username: data?.username ?? null,
      full_name: data?.full_name ?? null,
      plan: data?.plan ?? "free",
      report_brand_name: data?.report_brand_name ?? null,
    };
  });

/**
 * Mass-assignment protection:
 * The Zod schema below acts as a strict whitelist — only `username`,
 * `full_name` and `report_brand_name` can ever reach the database. Any other
 * field in the request body (e.g. `plan`, `id`, `email`) is stripped by
 * `.parse()` and never included in the built `patch` object, so a crafted
 * payload cannot escalate a plan or take over another row. Adding a new
 * editable profile field requires explicitly adding it here.
 */
export const updateProfile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { username?: string | null; full_name?: string | null; report_brand_name?: string | null }) =>
    z
      .object({
        username: z.string().trim().regex(usernameRe, "3–32 chars: letters, numbers, . _ -").nullable().optional(),
        full_name: z.string().trim().max(80).nullable().optional(),
        report_brand_name: z.string().trim().max(80).nullable().optional(),
      })
      .parse(data),
  )
  .handler(async ({ context, data }) => {
    const patch: {
      username?: string | null;
      full_name?: string | null;
      report_brand_name?: string | null;
    } = {};
    if (data.username !== undefined) patch.username = data.username || null;
    if (data.full_name !== undefined) patch.full_name = data.full_name || null;
    if (data.report_brand_name !== undefined) patch.report_brand_name = data.report_brand_name || null;

    const { error } = await context.supabase.from("profiles").update(patch).eq("id", context.userId);
    if (error) {
      if (/duplicate|unique/i.test(error.message)) {
        return { ok: false as const, error: "That username is taken." };
      }
      return { ok: false as const, error: error.message };
    }
    return { ok: true as const };
  });

export const deleteMyAccount = createServerFn({ method: "POST" })
  .middleware([
    requireSupabaseAuth,
    createIpRateLimitMiddleware("ip:account", 5, 60 * 60), // 5 deletions per hour per IP
  ])
  .inputValidator((data: { confirm: string }) =>
    z.object({ confirm: z.literal("DELETE") }).parse(data),
  )
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // Cancel billing FIRST. Once the auth user is gone we lose the mapping to
    // the Polar subscription, so a failure here must block deletion rather than
    // leave an un-cancellable subscription billing a user who can't log in.
    const { data: sub, error: subError } = await supabaseAdmin
      .from("subscriptions")
      .select("polar_subscription_id, status")
      .eq("user_id", context.userId)
      .maybeSingle();

    if (subError) {
      logError(
        { event: "account.delete.billing_lookup_failed", endpoint: "deleteMyAccount", userId: context.userId },
        subError,
      );
      return {
        ok: false as const,
        error:
          "We couldn't verify your billing status, so your account was not deleted. Please try again shortly.",
      };
    }

    const polarSubscriptionId = sub?.polar_subscription_id ?? null;
    if (polarSubscriptionId && sub?.status !== "canceled" && sub?.status !== "revoked") {
      try {
        const { polarRevokeSubscriptionNow } = await import("./polar.server");
        await polarRevokeSubscriptionNow(polarSubscriptionId);
        logInfo({
          event: "account.delete.subscription_revoked",
          endpoint: "deleteMyAccount",
          userId: context.userId,
        });
      } catch (error) {
        logError(
          { event: "account.delete.subscription_revoke_failed", endpoint: "deleteMyAccount", userId: context.userId },
          error,
        );
        return {
          ok: false as const,
          error:
            "We couldn't cancel your active subscription, so your account was not deleted (you would have kept being billed). Please cancel under Billing or contact contact@stackshield.org, then try again.",
        };
      }
    }

    const { error } = await supabaseAdmin.auth.admin.deleteUser(context.userId);
    if (error) {
      logError(
        { event: "account.delete.failed", endpoint: "deleteMyAccount", userId: context.userId },
        error,
      );
      return { ok: false as const, error: error.message };
    }
    logInfo({ event: "account.delete.success", endpoint: "deleteMyAccount", userId: context.userId });
    return { ok: true as const };
  });

