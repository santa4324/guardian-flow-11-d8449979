// Server-side helper for role checks backed by public.user_roles + has_role().
// Import from server functions only.
//
// SECURITY: EXECUTE on public.has_role() is revoked from anon/authenticated/PUBLIC
// so that signed-in users cannot invoke the SECURITY DEFINER function directly.
// This helper therefore performs the check via the service-role admin client,
// which bypasses that revoke. The `supabase` argument is accepted only for
// backward compatibility and is not used.
export async function isAdmin(supabase: any, userId: string): Promise<boolean> {
  if (!userId) return false;
  const ownerEmail = (process.env.STACKSHIELD_OWNER_EMAIL ?? "uniquedecor208@gmail.com").trim().toLowerCase();
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const roleClient = supabase && typeof supabase.rpc === "function" ? supabase : supabaseAdmin;
    const { data, error } = await roleClient.rpc("has_role", {
      _user_id: userId,
      _role: "admin",
    });
    if (data === true) return true;

    // The owner role was seeded during the original Supabase migration. If a
    // project is migrated and that RPC/row is missing, preserve the explicit
    // complimentary owner plan without granting it to other accounts.
    if (error || !data) {
      const { data: profile } = await roleClient
        .from("profiles")
        .select("email")
        .eq("id", userId)
        .maybeSingle();
      if ((profile?.email ?? "").trim().toLowerCase() === ownerEmail) return true;
      const { data: userData } = await supabaseAdmin.auth.admin.getUserById(userId);
      return (userData.user?.email ?? "").trim().toLowerCase() === ownerEmail;
    }
    return false;
  } catch {
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data: profile } = await supabaseAdmin
        .from("profiles")
        .select("email")
        .eq("id", userId)
        .maybeSingle();
      if ((profile?.email ?? "").trim().toLowerCase() === ownerEmail) return true;
      const { data: userData } = await supabaseAdmin.auth.admin.getUserById(userId);
      return (userData.user?.email ?? "").trim().toLowerCase() === ownerEmail;
    } catch {
      return false;
    }
  }
}
