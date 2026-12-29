import type { APIContext } from "astro";
import { isAdminAuthorized } from "../../../lib/admin-server";
import { getLocation, setLocation } from "../../../lib/site-server";

export const prerender = false;

const NO_STORE = { "Cache-Control": "no-store" };

/** GET — the currently saved location: { city, timeZone }. */
export async function GET(ctx: APIContext) {
  if (!isAdminAuthorized(ctx)) {
    return new Response("Unauthorized", { status: 401 });
  }
  const location = await getLocation(ctx, { fresh: true });
  return Response.json(location, { headers: NO_STORE });
}

/** POST — set the location. Body: { city, timeZone } → { ok, city, timeZone } */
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
  if (typeof payload !== "object" || payload === null) {
    return new Response("Body must be an object", { status: 400 });
  }

  const { city, timeZone } = payload as { city?: unknown; timeZone?: unknown };
  if (typeof city !== "string" || typeof timeZone !== "string") {
    return new Response("Invalid request", { status: 400 });
  }

  let result;
  try {
    result = await setLocation(ctx, city, timeZone);
  } catch {
    return new Response("Couldn't save the location", { status: 500 });
  }
  if (!result.ok) {
    return new Response(result.error, { status: 400 });
  }
  return Response.json({ ok: true, ...result.location }, { headers: NO_STORE });
}
