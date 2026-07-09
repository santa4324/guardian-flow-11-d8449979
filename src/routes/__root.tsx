import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";

import appCss from "../styles.css?url";
import logoAsset from "../assets/stackshield-logo.png.asset.json";
import { reportLovableError } from "../lib/lovable-error-reporting";

import { CookieBanner } from "../components/sentinel/CookieBanner";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: { error: Error; reset: () => void }) {
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          This page didn't load
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Something went wrong on our end. You can try refreshing or head back home.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Try again
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Go home
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "StackShield — Pre-launch security checks for vibe-coded apps" },
      { name: "description", content: "StackShield is a pre-launch safety net for apps built with vibe-coding tools like Lovable, Bolt, v0, and Cursor. Connect Supabase, GitHub, or Vercel and catch the basics — leaked keys, broken RLS, open CORS — before you go live." },
      { name: "author", content: "StackShield" },
      { property: "og:title", content: "StackShield — Pre-launch security checks for vibe-coded apps" },
      { property: "og:description", content: "StackShield is a pre-launch safety net for apps built with vibe-coding tools like Lovable, Bolt, v0, and Cursor. Connect Supabase, GitHub, or Vercel and catch the basics — leaked keys, broken RLS, open CORS — before you go live." },
      { property: "og:type", content: "website" },
      { property: "og:site_name", content: "StackShield" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:site", content: "@StackShield" },
      { name: "twitter:title", content: "StackShield — Pre-launch security checks for vibe-coded apps" },
      { name: "twitter:description", content: "StackShield is a pre-launch safety net for apps built with vibe-coding tools like Lovable, Bolt, v0, and Cursor. Connect Supabase, GitHub, or Vercel and catch the basics — leaked keys, broken RLS, open CORS — before you go live." },
      { property: "og:image", content: "https://pub-bb2e103a32db4e198524a2e9ed8f35b4.r2.dev/bd411dcc-86d5-4757-bd07-a6abce198292/id-preview-efcb8b3e--3fdb9af3-207a-4774-9372-fbabcf812f86.lovable.app-1783589813940.png" },
      { name: "twitter:image", content: "https://pub-bb2e103a32db4e198524a2e9ed8f35b4.r2.dev/bd411dcc-86d5-4757-bd07-a6abce198292/id-preview-efcb8b3e--3fdb9af3-207a-4774-9372-fbabcf812f86.lovable.app-1783589813940.png" },
    ],
    links: [
      {
        rel: "stylesheet",
        href: appCss,
      },
      { rel: "icon", type: "image/x-icon", href: "/favicon.ico" },
      { rel: "shortcut icon", type: "image/x-icon", href: "/favicon.ico" },
      { rel: "apple-touch-icon", href: logoAsset.url },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  const authHashRedirectScript = `
    (function () {
      var hash = window.location.hash || "";
      var isAuthCallback = hash.indexOf("access_token=") !== -1 || hash.indexOf("refresh_token=") !== -1 || hash.indexOf("type=signup") !== -1 || hash.indexOf("type=magiclink") !== -1 || hash.indexOf("type=recovery") !== -1;
      if (isAuthCallback && window.location.hostname !== "stackshield.org") {
        window.location.replace("https://stackshield.org/login" + hash);
      }
    })();
  `;

  return (
    <html lang="en">
      <head>
        <HeadContent />
        <script dangerouslySetInnerHTML={{ __html: authHashRedirectScript }} />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();

  return (
    <QueryClientProvider client={queryClient}>
      {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
      <Outlet />
      <CookieBanner />
    </QueryClientProvider>
  );
}
