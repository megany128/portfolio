import type { APIContext } from "astro";
import { MEDIA_KEY, mediaBucket, UPLOAD_TYPES } from "../../lib/case-server";

export const prerender = false;

/** GET — a file from the uploads bucket. 404 when there is no bucket or no such file. */
export async function GET(ctx: APIContext) {
  const key = ctx.params.key ?? "";
  const bucket = mediaBucket();
  if (!bucket || !MEDIA_KEY.test(key)) return new Response("Not found", { status: 404 });

  const object = await bucket.get(key);
  if (!object) return new Response("Not found", { status: 404 });

  const ext = key.slice(key.lastIndexOf(".") + 1);
  return new Response(object.body, {
    headers: {
      "Content-Type": UPLOAD_TYPES[ext] ?? "application/octet-stream",
      "Content-Length": String(object.size),
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
      ETag: object.httpEtag,
    },
  });
}
