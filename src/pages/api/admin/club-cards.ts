import type { APIContext } from "astro";
import { isAdminAuthorized as isAuthorized } from "../../../lib/admin-server";
import {
  ADMIN_ACTION_MAX,
  approveAllPending,
  countAdminCards,
  getAdminDrawings,
  listAdminCards,
  moderateCards,
  type AdminAction,
  type CardSource,
  type ClubStatus,
} from "../../../lib/club-server";

export const prerender = false;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });

const STATUSES: ClubStatus[] = ["pending", "approved", "rejected"];

/**
 * GET — the moderation queue, for both the Sticker Club and the earlier site.
 *   ?status=pending|approved|rejected  &source=club|v1  &kind=drawing|name
 *   &q=<part of a name>  &limit=1–120  &offset=n
 *     → { cards, more, counts: { pending, approved, rejected, pendingV1 } }
 *   ?drawings=<key>,<key>,…  (at most 24)   &live → the approved versions instead
 *     → { drawings: { <key>: <PNG data URL> } }
 *   ?counts=1
 *     → { counts }   (what every admin page asks on arrival, for the number beside "Cards")
 */
export async function GET(ctx: APIContext) {
  if (!isAuthorized(ctx)) return new Response("Unauthorized", { status: 401 });
  const params = ctx.url.searchParams;

  try {
    const drawings = params.get("drawings");
    if (drawings !== null) {
      return json({ drawings: await getAdminDrawings(ctx, drawings.split(",").filter(Boolean), params.has("live")) });
    }

    if (params.has("counts")) return json({ counts: await countAdminCards(ctx) });

    const status = params.get("status") as ClubStatus;
    const source = params.get("source");
    const kind = params.get("kind");
    const [list, counts] = await Promise.all([
      listAdminCards(ctx, {
        status: STATUSES.includes(status) ? status : "pending",
        source: source === "club" || source === "v1" ? (source as CardSource) : null,
        kind: kind === "drawing" || kind === "name" ? kind : null,
        q: params.get("q"),
        limit: Number(params.get("limit")) || undefined,
        offset: Number(params.get("offset")) || undefined,
      }),
      countAdminCards(ctx),
    ]);
    return json({ ...list, counts });
  } catch {
    return json({ error: "The cards can’t be read right now." }, 503);
  }
}

/**
 * POST — moderate.
 *   { action: "approve" | "reject" | "pending", keys: [<key>, …], seen?: { <key>: <at> } }
 *     → { done: [<key>, …], counts }   (with `seen`, a card changed after `at` is not approved)
 *   { action: "approve-all" }                                        → { count, counts }
 * `pending` sends a Sticker Club card back to the queue; it does nothing to
 * a card from the earlier site, where a rejected card is deleted.
 */
export async function POST(ctx: APIContext) {
  if (!isAuthorized(ctx)) return new Response("Unauthorized", { status: 401 });

  let body: unknown;
  try {
    body = await ctx.request.json();
  } catch {
    return new Response("Invalid JSON", { status: 400 });
  }
  const { action, keys, seen } = (body ?? {}) as { action?: unknown; keys?: unknown; seen?: unknown };

  try {
    if (action === "approve-all") {
      const count = await approveAllPending(ctx);
      return json({ count, counts: await countAdminCards(ctx) });
    }
    if (
      (action !== "approve" && action !== "reject" && action !== "pending") ||
      !Array.isArray(keys) ||
      !keys.length ||
      keys.length > ADMIN_ACTION_MAX ||
      !keys.every((k) => typeof k === "string")
    ) {
      return new Response("Invalid request", { status: 400 });
    }
    // When each card was last sent in, as the admin saw it: an approval skips a card changed since.
    const seenAt: Record<string, number> = {};
    if (seen && typeof seen === "object") {
      for (const [key, at] of Object.entries(seen as Record<string, unknown>)) {
        if (typeof at === "number" && Number.isFinite(at)) seenAt[key] = at;
      }
    }
    const done = await moderateCards(ctx, action as AdminAction, keys as string[], seenAt);
    return json({ done, counts: await countAdminCards(ctx) });
  } catch {
    return json({ error: "That couldn’t be saved right now." }, 503);
  }
}
