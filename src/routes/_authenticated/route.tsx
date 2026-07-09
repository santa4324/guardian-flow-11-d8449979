import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async ({ location }) => {
    // Read session from localStorage first (synchronous, no network race
    // after a fresh sign-in). Fall back to getUser() for revalidation only
    // when no local session exists.
    const { data: sessionData } = await supabase.auth.getSession();
    if (sessionData.session?.user) {
      return { userId: sessionData.session.user.id, email: sessionData.session.user.email };
    }

    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) {
      throw redirect({
        to: "/login",
        search: { redirect: `${location.pathname}${location.searchStr || ""}` } as any,
      });
    }
    return { userId: data.user.id, email: data.user.email };
  },
  component: () => <Outlet />,
});

