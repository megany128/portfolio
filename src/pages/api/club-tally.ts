import type { APIRoute } from "astro";
import { addTally, parseTally } from "../../lib/club-server";
import { takeTallySlot } from "../../lib/site-server";

export const prerender = false;

/** A body is a short list of names: anything longer is not one. */
const BODY_MAX = 512;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });

/**
 * POST — count things a browser has done, each of which it sends once:
 * `{ events: ["visited", "found-pet", "party-unlocked", "party-on", …] }`
 * (the names are TALLY_EVENTS in src/lib/stickers.ts). Names it does not know
 * are left out; a body with none it knows is a 400. Answers `{ ok: true }`.
 */
export const POST: APIRoute = async (ctx) => {
  let body: unknown;
  try {
    const text = await ctx.request.text();
    if (text.length > BODY_MAX) return json({ error: "That is too long." }, 413);
    body = JSON.parse(text);
  } catch {
    return json({ error: "Invalid JSON." }, 400);
  }
  const names = parseTally(body);
  if (!names.length) return json({ error: "Nothing to count." }, 400);

  if (!(await takeTallySlot(ctx))) {
    return json({ error: "Too many counts from here for now." }, 429);
  }

  try {
    await addTally(ctx, names);
    return json({ ok: true });
  } catch {
    return json({ error: "That couldn’t be counted right now." }, 503);
  }
};
