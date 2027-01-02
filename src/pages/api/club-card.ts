import type { APIRoute } from "astro";
import { CARD_BODY_MAX_BYTES, getOwnCard, parseCardInput, saveCard } from "../../lib/club-server";
import { takeCardSlot } from "../../lib/site-server";

export const prerender = false;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });

/** GET — where the visitor's own card stands: `{ pid, status }`, or 404. */
export const GET: APIRoute = async (ctx) => {
  try {
    const own = await getOwnCard(ctx);
    return own ? json(own) : json({ error: "No card saved." }, 404);
  } catch {
    return json({ error: "The card can’t be read right now." }, 503);
  }
};

/**
 * POST — save the visitor's own Sticker Club card: `{ pid, status }`.
 * Body: `{ name, color, issued, drawing, found, placements }` as the Sticker
 * Club page keeps them. In place of `drawing`, `drawingMark` (its cardMark)
 * says "the drawing you already have"; 409 if that is not the one stored. The card is tied to a cookie of its own, which is set
 * here if the visitor has none yet. A changed name or drawing waits for
 * review before anyone else sees it.
 */
export const POST: APIRoute = async (ctx) => {
  const declared = Number(ctx.request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > CARD_BODY_MAX_BYTES) {
    return json({ error: "That card is too large." }, 413);
  }
  let body: unknown;
  try {
    const text = await ctx.request.text();
    if (text.length > CARD_BODY_MAX_BYTES) return json({ error: "That card is too large." }, 413);
    body = JSON.parse(text);
  } catch {
    return json({ error: "Invalid JSON." }, 400);
  }

  const card = parseCardInput(body);
  if (!card.ok) return json({ error: card.message }, card.status);

  if (!(await takeCardSlot(ctx, "save"))) {
    return json({ error: "Too many saves from here for now." }, 429);
  }

  try {
    const saved = await saveCard(ctx, card.value, () => takeCardSlot(ctx, "start"));
    if (!saved.ok) {
      return saved.reason === "stale"
        ? json({ error: "Send the drawing with the card." }, 409)
        : json({ error: "Too many new cards from here for now." }, 429);
    }
    return json({ pid: saved.pid, status: saved.status }, saved.created ? 201 : 200);
  } catch {
    return json({ error: "The card can’t be saved right now." }, 503);
  }
};
