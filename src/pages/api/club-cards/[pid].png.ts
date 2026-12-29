import type { APIRoute } from "astro";
import { drawingCacheId, getPublicDrawing } from "../../../lib/club-server";
import { matchCachedSignature, putCachedSignature } from "../../../lib/visitor-server";

export const prerender = false;

const PREFIX = "data:image/png;base64,";

/** The address carries the version (`?v=`), so a browser may keep a drawing for a day. */
const png = (dataUrl: string) => {
  const bytes = Uint8Array.from(atob(dataUrl.slice(PREFIX.length)), (c) => c.charCodeAt(0));
  return new Response(bytes, {
    headers: {
      "content-type": "image/png",
      "cache-control": "public, max-age=86400",
      "x-content-type-options": "nosniff",
    },
  });
};

/**
 * GET /api/club-cards/<pid>.png?v=<version> — the approved drawing of one
 * card, at the address the list of approved cards gives. A version that is
 * no longer the one shown (the card was changed, or taken down) is a 404.
 * Served from the edge cache after the first request at a colo, like the
 * earlier site's signatures (same store, its own keys).
 */
export const GET: APIRoute = async (ctx) => {
  const pid = ctx.params.pid ?? "";
  const version = Number(ctx.url.searchParams.get("v"));
  if (!/^[a-z0-9]{6,24}$/.test(pid) || !Number.isSafeInteger(version) || version <= 0) {
    return new Response(null, { status: 404 });
  }
  const cacheId = drawingCacheId(pid, version);

  try {
    const cached = await matchCachedSignature(ctx, cacheId);
    if (cached?.startsWith(PREFIX)) return png(cached);

    const drawing = await getPublicDrawing(ctx, pid, version);
    if (!drawing?.startsWith(PREFIX)) return new Response(null, { status: 404 });
    await putCachedSignature(ctx, cacheId, drawing);
    return png(drawing);
  } catch {
    return new Response(null, { status: 503 });
  }
};
