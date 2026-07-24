// Server-side helper for role checks backed by public.user_roles + has_role().
// Import from server functions only.
//
// SECURITY: EXECUTE on public.has_role() is revoked from anon/authenticated/PUBLIC
// so that signed-in users cannot invoke the SECURITY DEFINER function directly.
// This helper therefore performs the check via the service-role admin client,
// which bypasses that revoke. The `supabase` argument is accepted only for
// backward compatibility and is not used.
export async function isAdmin(_supabase: unknown, userId: string): Promise<boolean> {
  if (!userId) return false;
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin.rpc("has_role", {
      _user_id: userId,
      _role: "admin",
    });
    if (error) return false;
    return data === true;
  } catch {
    return false;
  }
}
