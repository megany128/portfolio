import type { APIContext } from "astro";
import { isAdminAuthorized } from "../../../../lib/admin-server";
import { CASE_SLUGS } from "../../../../lib/case-blocks";
import { getCaseState } from "../../../../lib/case-server";

export const prerender = false;

const NO_STORE = { "Cache-Control": "no-store" };

/** GET — the case studies and where each one stands. */
export async function GET(ctx: APIContext) {
  if (!isAdminAuthorized(ctx)) {
    return new Response("Unauthorized", { status: 401 });
  }
  const cases = await Promise.all(
    CASE_SLUGS.map(async (slug) => {
      const state = await getCaseState(slug);
      const header = state.draft.blocks.find((block) => block.type === "header");
      return {
        slug,
        title: header?.type === "header" ? header.title : state.draft.title,
        image: header?.type === "header" ? (header.hero?.src ?? null) : null,
        updatedAt: state.updatedAt,
        publishedAt: state.publishedAt,
        changed: state.changed,
      };
    })
  );
  return Response.json({ cases }, { headers: NO_STORE });
}
