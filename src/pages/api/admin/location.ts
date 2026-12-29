import type { APIContext } from "astro";
import { isAdminAuthorized } from "../../../lib/admin-server";
import { getLocation, getPlace, searchPlaces, setLocation } from "../../../lib/site-server";

export const prerender = false;

const NO_STORE = { "Cache-Control": "no-store" };

/**
 * GET — the currently saved location: { city, timeZone, place }.
 * GET ?search=name — places with that name: [{ name, label, timeZone, lat, lon }].
 */
export async function GET(ctx: APIContext) {
  if (!isAdminAuthorized(ctx)) {
    return new Response("Unauthorized", { status: 401 });
  }
  const search = ctx.url.searchParams.get("search");
  if (search !== null) {
    try {
      return Response.json(await searchPlaces(search), { headers: NO_STORE });
    } catch {
      return new Response("The place search could not be reached", { status: 502 });
    }
  }
  const [location, place] = await Promise.all([getLocation(ctx, { fresh: true }), getPlace(ctx)]);
  return Response.json({ ...location, place }, { headers: NO_STORE });
}

/** POST — set the location. Body: { city, timeZone, place? } → { ok, city, timeZone, place } */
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

  const { city, timeZone, place } = payload as { city?: unknown; timeZone?: unknown; place?: unknown };
  if (typeof city !== "string" || typeof timeZone !== "string") {
    return new Response("Invalid request", { status: 400 });
  }

  let result;
  try {
    result = await setLocation(ctx, city, timeZone, place);
  } catch {
    return new Response("Couldn't save the location", { status: 500 });
  }
  if (!result.ok) {
    return new Response(result.error, { status: 400 });
  }
  return Response.json(
    { ok: true, ...result.location, place: await getPlace(ctx) },
    { headers: NO_STORE }
  );
}
