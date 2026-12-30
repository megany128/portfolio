import type { APIContext } from "astro";
import { isAdminAuthorized } from "../../../lib/admin-server";
import { getOwnCard, parseTally, readTally, removeTally, type Tally } from "../../../lib/club-server";

export const prerender = false;

/** The tally without Megan herself: the card of the browser asking is not one of the cards saved. */
async function tallyWithoutOwn(ctx: APIContext): Promise<Tally> {
  const [tally, own] = await Promise.all([readTally(ctx), getOwnCard(ctx).catch(() => null)]);
  return own ? { ...tally, cards: Math.max(0, tally.cards - 1) } : tally;
}

const answer = (tally: Tally) => Response.json(tally, { headers: { "Cache-Control": "no-store" } });

/**
 * GET — the Sticker Club tally: `{ counts: { visited, found-pet, …, party-unlocked,
 * party-on }, since, cards }`. `since` is when counting began (Unix epoch
 * milliseconds, null before the first count); `cards` is every card saved,
 * but for the one that belongs to the browser asking.
 */
export async function GET(ctx: APIContext) {
  if (!isAdminAuthorized(ctx)) return new Response("Unauthorized", { status: 401 });
  try {
    return answer(await tallyWithoutOwn(ctx));
  } catch {
    return new Response("The counts can’t be read right now", { status: 503 });
  }
}

/**
 * POST — take Megan's own browser off the tally: `{ events: [...] }`, the things
 * that browser had told (src/lib/club-tally.ts, leaveOut). One comes off each.
 * Answers the tally as GET does.
 */
export async function POST(ctx: APIContext) {
  if (!isAdminAuthorized(ctx)) return new Response("Unauthorized", { status: 401 });
  let body: unknown;
  try {
    body = await ctx.request.json();
  } catch {
    return new Response("Invalid JSON", { status: 400 });
  }
  const names = parseTally(body);
  if (!names.length) return new Response("Nothing to take off", { status: 400 });
  try {
    await removeTally(ctx, names);
    return answer(await tallyWithoutOwn(ctx));
  } catch {
    return new Response("The counts can’t be changed right now", { status: 503 });
  }
}
