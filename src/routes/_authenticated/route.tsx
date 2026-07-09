import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async ({ location }) => {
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
