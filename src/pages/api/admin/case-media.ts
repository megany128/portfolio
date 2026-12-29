import type { APIContext } from "astro";
import { isAdminAuthorized } from "../../../lib/admin-server";
import { isCaseSlug } from "../../../lib/case-blocks";
import { mediaBucket, UPLOAD_MAX_BYTES, UPLOAD_TYPES } from "../../../lib/case-server";

export const prerender = false;

const NO_STORE = { "Cache-Control": "no-store" };

/**
 * POST — upload an image or video for a case study. Multipart form:
 * file, slug, and what the browser measured (width, height, onWhite).
 * → { src, width, height, onWhite }. 501 when there is no uploads bucket.
 */
export async function POST(ctx: APIContext) {
  if (!isAdminAuthorized(ctx)) return new Response("Unauthorized", { status: 401 });
  const bucket = mediaBucket();
  if (!bucket) return new Response("Uploads are not set up", { status: 501 });

  let form: FormData;
  try {
    form = await ctx.request.formData();
  } catch {
    return new Response("Invalid upload", { status: 400 });
  }
  const slug = form.get("slug");
  const file = form.get("file");
  if (!isCaseSlug(slug) || !(file instanceof File)) return new Response("Invalid upload", { status: 400 });
  if (file.size === 0 || file.size > UPLOAD_MAX_BYTES) {
    return new Response("That file is too large (25 MB at most)", { status: 413 });
  }

  const ext = (/\.([a-z0-9]+)$/i.exec(file.name)?.[1] ?? "").toLowerCase();
  const contentType = UPLOAD_TYPES[ext];
  if (!contentType) return new Response("Use a PNG, JPEG, WebP, GIF, AVIF or MP4 file", { status: 415 });

  const stem =
    file.name
      .replace(/\.[^.]+$/, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "media";
  const unique = crypto.randomUUID().slice(0, 8);
  const key = `work/${slug}/${stem}-${unique}.${ext}`;

  try {
    await bucket.put(key, await file.arrayBuffer(), { httpMetadata: { contentType } });
  } catch {
    return new Response("Couldn't store the file", { status: 500 });
  }

  const size = (name: string) => {
    const value = Number(form.get(name));
    return Number.isInteger(value) && value > 0 && value <= 20000 ? value : undefined;
  };
  return Response.json(
    { src: `/media/${key}`, width: size("width"), height: size("height"), onWhite: form.get("onWhite") === "1" },
    { headers: NO_STORE }
  );
}
