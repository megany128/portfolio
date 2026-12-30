// @ts-check
import { defineConfig } from "astro/config";
import cloudflare from "@astrojs/cloudflare";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  site: "https://meganyap.me",
  output: "server",
  // Astro 7's HTML compression strips newline-only whitespace between tags,
  // which eats the spaces around inline links/spans that wrap across source
  // lines ("Ilincevand", "to5,000+"). Cloudflare gzips anyway — keep it off.
  compressHTML: false,
  adapter: cloudflare(),
  // 301 redirects for stale Webflow URLs that Google still has indexed.
  // Each entry maps an old slug to its closest equivalent on the new portfolio
  // so SEO signals consolidate instead of leaking into 404s.
  redirects: {
    "/lingofable": { status: 301, destination: "/work/lingofable" },
    "/splunk-case-study": { status: 301, destination: "/work/splunk" },
    "/microsoft-copilot": {
      status: 301,
      destination: "https://www.behance.net/gallery/229681695/Microsoft-x-DCC-SP25",
    },
    "/cu-reviews": { status: 301, destination: "/work/cu-reviews" },
    "/gcal-wrapped": { status: 301, destination: "/work/gcal-wrapped" },
    // Routes of the previous portfolio, which now lives under /v1. Each one
    // goes to the page that replaced it; /logs has no replacement.
    "/home": { status: 301, destination: "/" },
    "/playground": { status: 301, destination: "/" },
    "/play": { status: 301, destination: "/" },
    "/visitor-gallery": { status: 301, destination: "/sticker-club" },
    "/onboarding": { status: 301, destination: "/sticker-club" },
    "/logs": { status: 301, destination: "/v1/logs" },
    "/design-system/colour": { status: 301, destination: "/design-system/color" },
  },
  vite: {
    plugins: [/** @type {any} */ (tailwindcss())],
    server: {
      // Miniflare (platformProxy) churns SQLite WAL/SHM files under
      // .wrangler/state on every D1 read. Without this, each /onboarding
      // SSR hits D1 → WAL writes → Vite HMR full-reload → next SSR, in an
      // ~10s loop that re-rolls the visitor name on its own.
      watch: {
        ignored: [
          (/** @type {string} */ p) => p.includes(".wrangler"),
          "**/dist/**",
        ],
      },
    },
  },
});
