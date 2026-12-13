import type { APIContext } from "astro";
import {
  listPendingVisitors,
  countPendingVisitors,
  approveVisitor,
  approveAllVisitors,
  rejectVisitor,
  resyncGalleryStats,
} from "../../../lib/visitor-server";
import { isAdminAuthorized as isAuthorized } from "../../../lib/admin-server";

export const prerender = false;

/** GET — list pending cards (newest first, capped) plus the true total. */
export async function GET(ctx: APIContext) {
  if (!isAuthorized(ctx)) {
    return new Response("Unauthorized", { status: 401 });
  }
  // The list is capped, so the true backlog size comes from its own count.
  const [pending, total] = await Promise.all([
    listPendingVisitors(ctx),
    countPendingVisitors(ctx),
  ]);
  return Response.json({ pending, total });
}

/** POST — moderate. Body: { id, action: "approve"|"reject" } | { action: "approve-all"|"resync-stats" } */
export async function POST(ctx: APIContext) {
  if (!isAuthorized(ctx)) {
    return new Response("Unauthorized", { status: 401 });
  }

  let body: unknown;
  try {
    body = await ctx.request.json();
  } catch {
    return new Response("Invalid JSON", { status: 400 });
  }

  const { id, action } = body as { id?: string; action?: string };

  if (action === "approve-all") {
    const count = await approveAllVisitors(ctx);
    return Response.json({ ok: true, count });
  }

  // Rebuild the incrementally maintained gallery stats counters from a full
  // scan (see migrations/0008). Use if the counters ever drift from the data.
  if (action === "resync-stats") {
    const stats = await resyncGalleryStats(ctx);
    return Response.json({ ok: true, stats });
  }

  if (typeof id !== "string" || !["approve", "reject"].includes(action ?? "")) {
    return new Response("Invalid request", { status: 400 });
  }

  const ok =
    action === "approve"
      ? await approveVisitor(ctx, id)
      : await rejectVisitor(ctx, id);

  return Response.json({ ok });
}
