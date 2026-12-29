import type { APIContext } from "astro";
import { isAdminAuthorized } from "../../../lib/admin-server";
import { PET_GROUP_MAX, PET_LINE_MAX, PET_LINES, PET_SECTIONS, isPetGroup } from "../../../lib/pet-lines";
import { listPetGroups, resetPetGroup, savePetGroup } from "../../../lib/pet-lines-server";

export const prerender = false;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });

/**
 * GET — every group of the pet's lines.
 *   → { sections: [{ id, title }], groups: [{ id, section, title, when, how?, values?, needs?,
 *        defaults, lines, changed, updatedAt }], max: { line, group } }
 */
export async function GET(ctx: APIContext) {
  if (!isAdminAuthorized(ctx)) return new Response("Unauthorized", { status: 401 });
  return json({
    sections: PET_SECTIONS,
    groups: await listPetGroups(ctx),
    max: { line: PET_LINE_MAX, group: PET_GROUP_MAX },
  });
}

/**
 * PUT — save one group. Body: { id, lines: string[] }
 *   → { ok, id, lines, changed }
 *   400 { error, lines: [{ index, error }] } when a line does not pass.
 */
export async function PUT(ctx: APIContext) {
  if (!isAdminAuthorized(ctx)) return new Response("Unauthorized", { status: 401 });
  let body: unknown;
  try {
    body = await ctx.request.json();
  } catch {
    return json({ error: "Invalid JSON" }, 400);
  }
  const { id, lines } = (body && typeof body === "object" ? body : {}) as { id?: unknown; lines?: unknown };
  if (!isPetGroup(id)) return json({ error: "Unknown group" }, 400);
  try {
    const saved = await savePetGroup(ctx, id, lines);
    if (!saved.ok) return json({ error: saved.error, lines: saved.lines }, 400);
    return json({ ok: true, id, lines: saved.lines, changed: saved.changed ?? false });
  } catch {
    return json({ error: "The lines could not be saved." }, 500);
  }
}

/**
 * DELETE — put one group back to the lines in the code. ?id=<group>
 *   → { ok, id, lines, changed: false }
 */
export async function DELETE(ctx: APIContext) {
  if (!isAdminAuthorized(ctx)) return new Response("Unauthorized", { status: 401 });
  const id = ctx.url.searchParams.get("id");
  if (!isPetGroup(id)) return json({ error: "Unknown group" }, 400);
  try {
    await resetPetGroup(ctx, id);
    return json({ ok: true, id, lines: [...PET_LINES[id]], changed: false });
  } catch {
    return json({ error: "The lines could not be reset." }, 500);
  }
}
