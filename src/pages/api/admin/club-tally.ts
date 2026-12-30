import type { APIContext } from "astro";
import { isAdminAuthorized } from "../../../lib/admin-server";
import { readTally } from "../../../lib/club-server";

export const prerender = false;

/**
 * GET — the Sticker Club tally: `{ counts: { visited, found-pet, …, party-unlocked,
 * party-on }, since, cards }`. `since` is when counting began (Unix epoch
 * milliseconds, null before the first count); `cards` is every card saved.
 */
export async function GET(ctx: APIContext) {
  if (!isAdminAuthorized(ctx)) return new Response("Unauthorized", { status: 401 });
  try {
    return Response.json(await readTally(ctx), { headers: { "Cache-Control": "no-store" } });
  } catch {
    return new Response("The counts can’t be read right now", { status: 503 });
  }
}
