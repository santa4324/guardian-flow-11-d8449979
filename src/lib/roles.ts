// Server-side helper for role checks backed by public.user_roles + has_role().
// Import from server functions only.

export async function isAdmin(supabase: any, userId: string): Promise<boolean> {
  if (!userId) return false;
  try {
    const { data, error } = await supabase.rpc("has_role", {
      _user_id: userId,
      _role: "admin",
    });
    if (error) return false;
    return data === true;
  } catch {
    return false;
  }
}
