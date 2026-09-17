// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - tanstackStart, viteReact, tailwindcss, tsConfigPaths, nitro (build-only using cloudflare as a default target),
//     componentTagger (dev-only), VITE_* env injection, @ path alias, React/TanStack dedupe,
//     error logger plugins, and sandbox detection (port/host/strictPort).
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import { defineConfig } from "@lovable.dev/vite-tanstack-config";

export default defineConfig({
  tanstackStart: {
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    // nitro/vite builds from this
    server: { entry: "server" },
  },
  vite: {
    // Force-correct env values to override any stale Vite cache
    define: {
      "import.meta.env.VITE_SUPABASE_URL": JSON.stringify("https://ymkoqrdjyxchacwjwrdk.supabase.co"),
      "import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY": JSON.stringify("sb_publishable_wtk7RsT8roMmjDtHKf75ZQ_YQLfcgyx"),
      "import.meta.env.VITE_SUPABASE_PROJECT_ID": JSON.stringify("ymkoqrdjyxchacwjwrdk"),
      "import.meta.env.VITE_TURNSTILE_SITE_KEY": JSON.stringify(process.env.VITE_TURNSTILE_SITE_KEY ?? "0x4AAAAAAEbdefZ_7qKXJFnm"),
      "import.meta.env.VITE_TELEGRAM_BOT_USERNAME": JSON.stringify(process.env.VITE_TELEGRAM_BOT_USERNAME ?? "stackshield_update_bot"),
      "import.meta.env.VITE_BUILD_COMMIT": JSON.stringify(process.env.VITE_BUILD_COMMIT ?? "unknown"),
      "import.meta.env.VITE_RUNTIME_SERVICE": JSON.stringify(process.env.VITE_RUNTIME_SERVICE ?? "stackshield-web"),
      __STACKSHIELD_BUILD_COMMIT__: JSON.stringify(process.env.VITE_BUILD_COMMIT ?? "unknown"),
      __STACKSHIELD_RUNTIME_SERVICE__: JSON.stringify(process.env.VITE_RUNTIME_SERVICE ?? "stackshield-web"),
    },
  },
});
