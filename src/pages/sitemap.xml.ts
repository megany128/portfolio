import type { APIRoute } from "astro";

// Static sitemap for the portfolio. Listed pages are the durable, indexable
// routes; /api, /admin and the previous portfolio under /v1 are excluded.
const SITE = "https://meganyap.me";

const routes = [
  { path: "/", priority: "1.0" },
  { path: "/about", priority: "0.9" },
  { path: "/sticker-club", priority: "0.7" },
  { path: "/design-system", priority: "0.6" },
  { path: "/work/gcal-wrapped", priority: "0.8" },
  { path: "/work/splunk", priority: "0.8" },
  { path: "/work/lingofable", priority: "0.8" },
  { path: "/work/cu-reviews", priority: "0.6" },
];

export const GET: APIRoute = () => {
  const lastmod = new Date().toISOString().slice(0, 10);
  const body = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${routes
  .map(
    (r) =>
      `  <url><loc>${SITE}${r.path}</loc><lastmod>${lastmod}</lastmod><priority>${r.priority}</priority></url>`,
  )
  .join("\n")}
</urlset>
`;
  return new Response(body, {
    headers: { "content-type": "application/xml; charset=utf-8" },
  });
};
