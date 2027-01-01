import type { APIRoute } from "astro";
import { listPublicCards, PUBLIC_CARDS_MAX } from "../../../lib/club-server";

export const prerender = false;

/**
 * GET ?limit=1–24 → `{ cards: [{ pid, name, date, color, found, ink }] }`.
 * Approved Sticker Club cards: the ones with the most stickers first, then the
 * ones with a drawing, then newest. `ink` is the address of the drawing (a PNG), or null.
 */
export const GET: APIRoute = async (ctx) => {
  const asked = Number(ctx.url.searchParams.get("limit"));
  const limit = Number.isFinite(asked) && asked > 0 ? Math.min(PUBLIC_CARDS_MAX, Math.round(asked)) : 12;
  try {
    const cards = await listPublicCards(ctx, limit);
    return new Response(JSON.stringify({ cards }), {
      headers: { "content-type": "application/json", "cache-control": "public, max-age=60" },
    });
  } catch {
    return new Response(JSON.stringify({ cards: [] }), {
      status: 503,
      headers: { "content-type": "application/json", "cache-control": "no-store" },
    });
  }
};
