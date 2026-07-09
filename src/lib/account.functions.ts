import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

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
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { confirm: string }) =>
    z.object({ confirm: z.literal("DELETE") }).parse(data),
  )
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.auth.admin.deleteUser(context.userId);
    if (error) return { ok: false as const, error: error.message };
    return { ok: true as const };
  });
