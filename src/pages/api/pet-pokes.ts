import type { APIRoute } from "astro";
import { takePokeSlot } from "../../lib/site-server";
import { db } from "../../lib/visitor-server";

export const prerender = false;

/** The most pokes one request may add: the pet sends them in batches. */
const MAX_PER_POST = 20;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });

/** GET — the global poke count: `{ pokes }`. */
export const GET: APIRoute = async (ctx) => {
  try {
    const row = await db(ctx)
      .prepare(`SELECT value FROM counters WHERE key = 'pet_pokes'`)
      .first<{ value: number }>();
    return json({ pokes: row?.value ?? 0 });
  } catch {
    return json({ error: "The count can’t be read right now." }, 503);
  }
};

/**
 * POST — add pokes and return the new total: `{ pokes }`.
 * The body is optional JSON `{ n }`: how many to add, a whole number from 1
 * to 20. Anything else, or no body, adds one.
 */
export const POST: APIRoute = async (ctx) => {
  let n = 1;
  try {
    const body = (await ctx.request.json()) as { n?: unknown } | null;
    const asked = Number(body?.n);
    if (Number.isFinite(asked)) n = Math.max(1, Math.min(MAX_PER_POST, Math.round(asked)));
  } catch {
    /* No body, or not JSON: one poke. */
  }

  if (!(await takePokeSlot(ctx))) {
    return json({ error: "Too many pokes from here for now." }, 429);
  }

  try {
    const row = await db(ctx)
      .prepare(
        `INSERT INTO counters (key, value) VALUES ('pet_pokes', ?1)
         ON CONFLICT(key) DO UPDATE SET value = value + ?1
         RETURNING value`,
      )
      .bind(n)
      .first<{ value: number }>();
    return json({ pokes: row?.value ?? 0 });
  } catch {
    return json({ error: "The poke couldn’t be counted right now." }, 503);
  }
};
