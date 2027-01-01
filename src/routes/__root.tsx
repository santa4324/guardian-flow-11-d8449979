import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MotionConfig } from "motion/react";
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
import { MaintenancePage } from "../components/sentinel/MaintenancePage";
import { MAINTENANCE_MODE } from "../lib/maintenance";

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
      {
        name: "description",
        content:
          "Pre-launch security checks for vibe-coded apps. Connect Supabase, GitHub, or Vercel to catch leaked keys, broken RLS, and open CORS before shipping.",
      },
      { name: "author", content: "StackShield" },
      { name: "google-site-verification", content: "PljdtsLvVUBwq5MkCk5iURdyzU4H_zg9W8iwyj5sAwU" },
      {
        property: "og:title",
        content: "StackShield — Pre-launch security checks for vibe-coded apps",
      },
      {
        property: "og:description",
        content:
          "Catch leaked keys, broken RLS, and open CORS in vibe-coded apps before you ship. Connect Supabase, GitHub, or Vercel.",
      },
      { property: "og:type", content: "website" },
      { property: "og:site_name", content: "StackShield" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:site", content: "@StackShield" },
      {
        name: "twitter:title",
        content: "StackShield — Pre-launch security checks for vibe-coded apps",
      },
      {
        name: "twitter:description",
        content: "Catch leaked keys, broken RLS, and open CORS in vibe-coded apps before you ship.",
      },
      { property: "og:image", content: "https://stackshield.org/og-image.png" },
      { property: "og:image:width", content: "1216" },
      { property: "og:image:height", content: "640" },
      {
        property: "og:image:alt",
        content: "StackShield — Pre-launch security checks for vibe-coded apps",
      },
      { name: "twitter:image", content: "https://stackshield.org/og-image.png" },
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
      var isRecovery = hash.indexOf("type=recovery") !== -1;
      var isAuthCallback = hash.indexOf("access_token=") !== -1 || hash.indexOf("refresh_token=") !== -1 || hash.indexOf("type=signup") !== -1 || hash.indexOf("type=magiclink") !== -1 || isRecovery;
      if (isAuthCallback && window.location.hostname !== "stackshield.org") {
        window.location.replace("https://stackshield.org/" + (isRecovery ? "reset-password" : "login") + hash);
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
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:text-primary-foreground focus:shadow-lg"
        >
          Skip to main content
        </a>
        <div id="main-content" tabIndex={-1}>
          {children}
        </div>
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();

  if (MAINTENANCE_MODE) {
    return <MaintenancePage />;
  }

  return (
    <MotionConfig reducedMotion="user">
      <QueryClientProvider client={queryClient}>
        {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
        <Outlet />
        <CookieBanner />
      </QueryClientProvider>
    </MotionConfig>
  );
}
