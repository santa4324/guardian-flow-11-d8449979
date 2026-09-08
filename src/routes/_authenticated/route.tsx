import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";

/**
 * In the preview iframe the Supabase session is read through an async
 * postMessage broker, which can transiently answer "no session" (broker not
 * listening yet, or a 2s timeout). A single miss used to bounce a signed-in
 * user straight back to /login. So: retry a few times, and only redirect when
 * there is genuinely no stored session at all.
 */
function hasStoredSession(): boolean {
  if (typeof window === "undefined") return false;
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && /^sb-.*-auth-token$/.test(key)) {
        const raw = localStorage.getItem(key);
        if (raw && raw !== "" && raw !== "null") return true;
      }
    }
  } catch {
    /* storage unavailable */
  }
  return false;
}

async function resolveUser(attempts = 3) {
  for (let i = 0; i < attempts; i++) {
    const { data } = await supabase.auth.getSession();
    if (data.session?.user) return data.session.user;

    const { data: userData } = await supabase.auth.getUser();
    if (userData.user) return userData.user;

    if (i < attempts - 1) await new Promise((r) => setTimeout(r, 300));
  }
  return null;
}

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async ({ location }) => {
    const user = await resolveUser();
    if (user) return { userId: user.id, email: user.email };

    // A stored token that we simply could not read right now is not a
    // sign-out — keep the user on the page instead of looping to /login.
    if (hasStoredSession()) return { userId: undefined, email: undefined };

    throw redirect({
      to: "/login",
      search: { redirect: `${location.pathname}${location.searchStr || ""}` } as any,
    });
  },
  component: () => <Outlet />,
});
