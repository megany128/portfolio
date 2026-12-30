import type { APIContext } from "astro";
import { isAdminAuthorized } from "../../../../lib/admin-server";
import { isCaseSlug, validateCaseDoc } from "../../../../lib/case-blocks";
import {
  CASE_JSON_MAX,
  PUBLISHED_IS_PUBLIC,
  getCaseState,
  seedCase,
  listMedia,
  listRevisions,
  mediaBucket,
  publishCase,
  restoreRevision,
  saveDraft,
} from "../../../../lib/case-server";

export const prerender = false;

const NO_STORE = { "Cache-Control": "no-store" };

async function body(ctx: APIContext): Promise<unknown | Response> {
  const text = await ctx.request.text();
  if (text.length > CASE_JSON_MAX) return new Response("Too large", { status: 413 });
  try {
    return JSON.parse(text);
  } catch {
    return new Response("Invalid JSON", { status: 400 });
  }
}

/** GET — the draft, the published version, where it stands, its revisions and the media it can use. */
export async function GET(ctx: APIContext) {
  if (!isAdminAuthorized(ctx)) return new Response("Unauthorized", { status: 401 });
  const { slug } = ctx.params;
  if (!isCaseSlug(slug)) return new Response("Not found", { status: 404 });

  const [state, revisions] = await Promise.all([getCaseState(slug), listRevisions(slug)]);
  return Response.json(
    {
      doc: state.draft,
      // What Publish would replace: the published version, or the one in git.
      published: state.published ?? seedCase(slug),
      publishedIsPublic: PUBLISHED_IS_PUBLIC,
      updatedAt: state.updatedAt,
      publishedAt: state.publishedAt,
      changed: state.changed,
      revisions,
      media: listMedia(slug),
      uploads: mediaBucket() !== null,
    },
    { headers: NO_STORE }
  );
}

/** PUT — save the draft. Body: the case study → { ok, updatedAt, changed } */
export async function PUT(ctx: APIContext) {
  if (!isAdminAuthorized(ctx)) return new Response("Unauthorized", { status: 401 });
  const { slug } = ctx.params;
  if (!isCaseSlug(slug)) return new Response("Not found", { status: 404 });

  const payload = await body(ctx);
  if (payload instanceof Response) return payload;
  const result = validateCaseDoc(payload, slug);
  if (!result.ok) return new Response(result.error, { status: 400 });

  try {
    const updatedAt = await saveDraft(slug, result.doc);
    const state = await getCaseState(slug);
    return Response.json({ ok: true, updatedAt, changed: state.changed }, { headers: NO_STORE });
  } catch {
    return new Response("Couldn't save the draft", { status: 500 });
  }
}

/**
 * POST — publish the draft or restore a revision.
 * Body: { action: "publish" } → { ok, publishedAt, published, revisions }
 *       { action: "restore", id: number | "seed" } → { ok, doc, revisions }
 */
export async function POST(ctx: APIContext) {
  if (!isAdminAuthorized(ctx)) return new Response("Unauthorized", { status: 401 });
  const { slug } = ctx.params;
  if (!isCaseSlug(slug)) return new Response("Not found", { status: 404 });

  const payload = await body(ctx);
  if (payload instanceof Response) return payload;
  if (typeof payload !== "object" || payload === null) return new Response("Invalid request", { status: 400 });
  const { action, id } = payload as { action?: unknown; id?: unknown };

  try {
    if (action === "publish") {
      const { at, doc } = await publishCase(ctx, slug);
      return Response.json({ ok: true, publishedAt: at, published: doc, revisions: await listRevisions(slug) }, { headers: NO_STORE });
    }
    if (action === "restore") {
      if (id !== "seed" && !(typeof id === "number" && Number.isInteger(id) && id > 0)) {
        return new Response("Invalid request", { status: 400 });
      }
      const doc = await restoreRevision(slug, id);
      if (!doc) return new Response("That version is gone", { status: 404 });
      const state = await getCaseState(slug);
      return Response.json(
        { ok: true, doc, updatedAt: state.updatedAt, changed: state.changed, revisions: await listRevisions(slug) },
        { headers: NO_STORE }
      );
    }
  } catch {
    return new Response("Couldn't do that", { status: 500 });
  }
  return new Response("Invalid request", { status: 400 });
}
