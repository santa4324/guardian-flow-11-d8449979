import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { createIpRateLimitMiddleware, IP_API_LIMIT, IP_API_WINDOW_SECONDS } from "./rate-limit.server";
import { z } from "zod";
import { isAdmin } from "./roles";

export type Plan = "free" | "starter" | "pro" | "team";

// All plans include unlimited scanning / project connections, per pricing page.
// Paid tiers differ by AI auto-fix quota, not by number of connected projects.
export const PLAN_PROJECT_LIMIT: Record<Plan, number> = {
  free: Number.POSITIVE_INFINITY,
  starter: Number.POSITIVE_INFINITY,
  pro: Number.POSITIVE_INFINITY,
  team: Number.POSITIVE_INFINITY,
};

async function getPlan(supabase: any, userId: string, _claims?: any): Promise<Plan> {
  if (await isAdmin(supabase, userId)) return "pro";
  const { data } = await supabase.from("subscriptions").select("plan,status").eq("user_id", userId).maybeSingle();
  if (data?.status === "active") return (data.plan as Plan) ?? "free";
  return "free";
}

export const listConnectedProjects = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data } = await context.supabase
      .from("connected_projects")
      .select("id,kind,identifier,created_at")
      .eq("user_id", context.userId)
      .order("created_at", { ascending: false });
    const plan = await getPlan(context.supabase, context.userId, context.claims);
    return { projects: data ?? [], plan, limit: PLAN_PROJECT_LIMIT[plan] };
  });

export const registerConnectedProject = createServerFn({ method: "POST" })
  .middleware([
    requireSupabaseAuth,
    createIpRateLimitMiddleware("ip:api", IP_API_LIMIT, IP_API_WINDOW_SECONDS),
  ])
  .inputValidator((input) =>
    z
      .object({
        kind: z.enum(["supabase", "github", "vercel"]),
        identifier: z.string().min(1).max(200),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const plan = await getPlan(context.supabase, context.userId, context.claims);
    const limit = PLAN_PROJECT_LIMIT[plan];

    const { count } = await context.supabase
      .from("connected_projects")
      .select("id", { count: "exact", head: true })
      .eq("user_id", context.userId);

    // Allow re-registering the same project (upsert)
    const { data: existing } = await context.supabase
      .from("connected_projects")
      .select("id")
      .eq("user_id", context.userId)
      .eq("kind", data.kind)
      .eq("identifier", data.identifier)
      .maybeSingle();

    if (!existing && (count ?? 0) >= limit) {
      return { ok: false as const, error: "limit_reached", plan, limit };
    }

    if (!existing) {
      const { error } = await context.supabase
        .from("connected_projects")
        .insert({ user_id: context.userId, kind: data.kind, identifier: data.identifier });
      if (error) return { ok: false as const, error: error.message, plan, limit };
    }
    return { ok: true as const, plan, limit };
  });

export const removeConnectedProject = createServerFn({ method: "POST" })
  .middleware([
    requireSupabaseAuth,
    createIpRateLimitMiddleware("ip:api", IP_API_LIMIT, IP_API_WINDOW_SECONDS),
  ])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await context.supabase.from("connected_projects").delete().eq("id", data.id).eq("user_id", context.userId);
    return { ok: true as const };
  });
