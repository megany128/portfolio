import type { APIContext } from "astro";
import { isAdminAuthorized } from "../../../lib/admin-server";
import { getWorkOrder, setWorkOrder } from "../../../lib/case-server";
import { KINDS, PROJECTS, inOrder, keyOf } from "../../../lib/work";

export const prerender = false;

const NO_STORE = { "Cache-Control": "no-store" };

/** The Work page's projects as the admin lists them, in their saved order. */
async function listed(ctx: APIContext) {
  return inOrder(await getWorkOrder(ctx, { fresh: true })).map((project) => ({
    key: keyOf(project),
    title: project.title,
    kind: KINDS[project.kind],
    note: project.meta ?? null,
  }));
}

/** GET — the projects of the Work page, in order: { projects: [{ key, title, kind, note }] }. */
export async function GET(ctx: APIContext) {
  if (!isAdminAuthorized(ctx)) {
    return new Response("Unauthorized", { status: 401 });
  }
  return Response.json({ projects: await listed(ctx) }, { headers: NO_STORE });
}

/** POST — set the order. Body: { order: string[] }, every project's key once → { projects }. */
export async function POST(ctx: APIContext) {
  if (!isAdminAuthorized(ctx)) {
    return new Response("Unauthorized", { status: 401 });
  }
  let payload: unknown;
  try {
    payload = await ctx.request.json();
  } catch {
    return new Response("Invalid JSON", { status: 400 });
  }
  const order = (payload as { order?: unknown } | null)?.order;
  const keys = PROJECTS.map(keyOf);
  const valid =
    Array.isArray(order) &&
    order.length === keys.length &&
    order.every((key) => typeof key === "string" && keys.includes(key)) &&
    new Set(order).size === keys.length;
  if (!valid) {
    return new Response("The order must name every project once", { status: 400 });
  }
  try {
    await setWorkOrder(ctx, order as string[]);
  } catch {
    return new Response("Couldn't save the order", { status: 500 });
  }
  return Response.json({ projects: await listed(ctx) }, { headers: NO_STORE });
}
