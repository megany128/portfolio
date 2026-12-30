/*
  Case studies on the server: the draft and published versions in D1, the
  JSON in src/content/case-studies/ as the fallback, revisions, and the media
  a case study can use.
*/
import type { APIContext } from "astro";
import { env } from "cloudflare:workers";
import { isAdminAuthorized } from "./admin-server";
import { CASE_SLUGS, isCaseSlug, validateCaseDoc, type CaseDoc, type CaseSlug } from "./case-blocks";
import { isGround, type Ground } from "./grounds";
import { forget, kept } from "./kept";
import { MEDIA_ON_WHITE, MEDIA_SIZES } from "../components/casestudy-v2/media-sizes";
import cuReviews from "../content/case-studies/cu-reviews.json";
import gcalWrapped from "../content/case-studies/gcal-wrapped.json";
import lingofable from "../content/case-studies/lingofable.json";
import splunk from "../content/case-studies/splunk.json";

const SEED_JSON: Record<CaseSlug, unknown> = {
  "cu-reviews": cuReviews,
  "gcal-wrapped": gcalWrapped,
  lingofable,
  splunk,
};

/** Revisions kept per case study; older ones are dropped at publish. */
export const REVISIONS_KEPT = 50;
/** A case study's JSON is a few tens of kilobytes; this is far above that. */
export const CASE_JSON_MAX = 400_000;

/** The admin bearer-token check, for .astro pages (which have no APIContext). */
export function isAdminRequest(request: Request): boolean {
  // The check reads the address too (under `astro dev` this machine's own is let in).
  return isAdminAuthorized({ request, url: new URL(request.url) } as APIContext);
}

/** The case study as it is in git: the fallback and the first draft. */
export function seedCase(slug: CaseSlug): CaseDoc {
  const result = validateCaseDoc(SEED_JSON[slug], slug);
  if (!result.ok) throw new Error(`Seed for ${slug} is invalid: ${result.error}`);
  return result.doc;
}

function parseDoc(json: string | null | undefined, slug: CaseSlug): CaseDoc | null {
  if (!json) return null;
  try {
    const result = validateCaseDoc(JSON.parse(json), slug);
    return result.ok ? result.doc : null;
  } catch {
    return null;
  }
}

interface CaseRow {
  draft_json: string;
  published_json: string | null;
  updated_at: number;
  published_at: number | null;
}

async function row(slug: CaseSlug): Promise<CaseRow | null> {
  try {
    return await env.DB.prepare(
      `SELECT draft_json, published_json, updated_at, published_at FROM case_studies WHERE slug = ?`
    )
      .bind(slug)
      .first<CaseRow>();
  } catch {
    // No table yet (migration not applied): behave as if nothing was saved.
    return null;
  }
}

export interface CaseState {
  draft: CaseDoc;
  /** Null until the case study has been published from the editor. */
  published: CaseDoc | null;
  updatedAt: number | null;
  publishedAt: number | null;
  /** The draft differs from what is published (or from git, when never published). */
  changed: boolean;
}

export async function getCaseState(slug: CaseSlug): Promise<CaseState> {
  const stored = await row(slug);
  const seed = seedCase(slug);
  const draft = parseDoc(stored?.draft_json, slug) ?? seed;
  const published = parseDoc(stored?.published_json, slug);
  return {
    draft,
    published,
    updatedAt: stored?.updated_at ?? null,
    publishedAt: stored?.published_at ?? null,
    changed: JSON.stringify(draft) !== JSON.stringify(published ?? seed),
  };
}

/* What the public pages read on every view is kept (lib/kept), and forgotten when it is saved anew. */
const publishedKept = (slug: CaseSlug) => `case/${slug}`;
const TILE_GROUNDS_KEPT = "tile-grounds";
const WORK_ORDER_KEPT = "work-order";

/** `fresh` reads the database now, whatever is kept: for the admin pages. */
type ReadOptions = { fresh?: boolean };

/** What the public page shows: the published version, or the one in git. */
export async function getPublishedCase(ctx: APIContext, slug: CaseSlug, opts: ReadOptions = {}): Promise<CaseDoc> {
  let json: string | null = null;
  try {
    json = await kept(
      ctx,
      publishedKept(slug),
      async () => {
        const stored = await env.DB.prepare(`SELECT published_json FROM case_studies WHERE slug = ?`)
          .bind(slug)
          .first<{ published_json: string | null }>();
        return stored?.published_json ?? null;
      },
      opts
    );
  } catch {
    // No table yet (migration not applied), or no database: the one in git stands.
  }
  return parseDoc(json, slug) ?? seedCase(slug);
}

/**
 * The background each case study chose for its tile on the Work grid, for the
 * ones that chose one: from the published version, or the one in git for a
 * case study never published. One query at most; never throws.
 */
export async function getTileGrounds(
  ctx: APIContext,
  opts: ReadOptions = {}
): Promise<Partial<Record<CaseSlug, Ground>>> {
  const grounds: Partial<Record<CaseSlug, Ground>> = {};
  try {
    for (const slug of CASE_SLUGS) {
      const ground = (SEED_JSON[slug] as { tile?: { ground?: unknown } } | null)?.tile?.ground;
      if (isGround(ground)) grounds[slug] = ground;
    }
    const rows = await kept(
      ctx,
      TILE_GROUNDS_KEPT,
      async () =>
        (
          await env.DB.prepare(
            `SELECT slug,
                    CASE WHEN json_valid(published_json) THEN json_extract(published_json, '$.tile.ground') END AS ground
               FROM case_studies
              WHERE published_json IS NOT NULL`
          ).all<{ slug: string; ground: unknown }>()
        ).results.map(({ slug, ground }) => ({ slug, ground })),
      opts
    );
    for (const { slug, ground } of rows) {
      if (!isCaseSlug(slug)) continue;
      if (isGround(ground)) grounds[slug] = ground;
      else delete grounds[slug];
    }
  } catch {
    // No table yet (migration not applied), or no database: what is in git stands.
  }
  return grounds;
}

/** Save the draft. `doc` must already be validated. */
export async function saveDraft(slug: CaseSlug, doc: CaseDoc): Promise<number> {
  const now = Date.now();
  await env.DB.prepare(
    `INSERT INTO case_studies (slug, draft_json, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(slug) DO UPDATE SET draft_json = excluded.draft_json, updated_at = excluded.updated_at`
  )
    .bind(slug, JSON.stringify(doc), now)
    .run();
  return now;
}

async function addRevision(slug: CaseSlug, json: string, note: string, now: number): Promise<void> {
  await env.DB.batch([
    env.DB.prepare(`INSERT INTO case_revisions (slug, json, created_at, note) VALUES (?, ?, ?, ?)`).bind(
      slug,
      json,
      now,
      note
    ),
    env.DB.prepare(
      `DELETE FROM case_revisions WHERE slug = ? AND id NOT IN
         (SELECT id FROM case_revisions WHERE slug = ? ORDER BY created_at DESC, id DESC LIMIT ?)`
    ).bind(slug, slug, REVISIONS_KEPT),
  ]);
}

/**
 * Publish the current draft and keep a copy of it as a revision. Gives back what was
 * published: the stored draft, which may be older than what the editor has on screen.
 *
 * One statement does it: what is published is the draft as it is stored at that moment, and
 * the draft itself is left alone, so a save that lands just before or after is never undone.
 * A case study never saved has no row yet: its draft is the one in git.
 */
export async function publishCase(
  ctx: APIContext,
  slug: CaseSlug,
  note = "Published"
): Promise<{ at: number; doc: CaseDoc }> {
  const seed = seedCase(slug);
  const now = Date.now();
  const stored = await env.DB.prepare(
    `INSERT INTO case_studies (slug, draft_json, published_json, updated_at, published_at) VALUES (?1, ?2, ?2, ?3, ?3)
     ON CONFLICT(slug) DO UPDATE SET published_json = case_studies.draft_json, published_at = excluded.published_at
     RETURNING published_json`
  )
    .bind(slug, JSON.stringify(seed), now)
    .first<{ published_json: string }>();
  const json = stored?.published_json ?? JSON.stringify(seed);
  // The page and its tile's background are both read from what was just replaced.
  await Promise.all([forget(ctx, publishedKept(slug)), forget(ctx, TILE_GROUNDS_KEPT)]);
  await addRevision(slug, json, note.slice(0, 120), now);
  return { at: now, doc: parseDoc(json, slug) ?? seed };
}

export interface RevisionSummary {
  id: number;
  createdAt: number;
  note: string;
}

export async function listRevisions(slug: CaseSlug): Promise<RevisionSummary[]> {
  try {
    const rows = await env.DB.prepare(
      `SELECT id, created_at, note FROM case_revisions WHERE slug = ? ORDER BY created_at DESC, id DESC LIMIT ?`
    )
      .bind(slug, REVISIONS_KEPT)
      .all<{ id: number; created_at: number; note: string }>();
    return rows.results.map((r) => ({ id: r.id, createdAt: r.created_at, note: r.note }));
  } catch {
    return [];
  }
}

/** One kept version, to look at before restoring it. */
export async function getRevision(slug: CaseSlug, id: number): Promise<CaseDoc | null> {
  try {
    const found = await env.DB.prepare(`SELECT json FROM case_revisions WHERE id = ? AND slug = ?`)
      .bind(id, slug)
      .first<{ json: string }>();
    return parseDoc(found?.json, slug);
  } catch {
    return null;
  }
}

/**
 * Whether the public /work pages are drawn from published case studies: true
 * while src/pages/work/[slug].astro is the route. Without it publishing only
 * keeps a version ready.
 */
export const PUBLISHED_IS_PUBLIC = Object.keys(import.meta.glob("/src/pages/work/*.astro")).some((path) =>
  path.endsWith("/[slug].astro")
);

/**
 * Make a revision (or the version in git, for "seed") the draft again. The
 * draft it replaces is kept as a revision first, so a restore can be undone.
 */
export async function restoreRevision(slug: CaseSlug, id: number | "seed"): Promise<CaseDoc | null> {
  let doc: CaseDoc | null;
  if (id === "seed") {
    doc = seedCase(slug);
  } else {
    doc = await getRevision(slug, id);
  }
  if (!doc) return null;
  const { draft } = await getCaseState(slug);
  const before = JSON.stringify(draft);
  if (before !== JSON.stringify(doc)) {
    await addRevision(slug, before, "Draft before a restore", Date.now());
  }
  await saveDraft(slug, doc);
  return doc;
}

/* ── Media ────────────────────────────────────────────────────────────── */

/* The files in public/images/work, known at build time. Only the paths are
   used: nothing is imported. */
const PUBLIC_MEDIA = Object.keys(import.meta.glob("/public/images/work/*/*"))
  .map((path) => path.replace(/^\/public/, ""))
  .filter((path) => /\.(png|jpe?g|webp|gif|avif|mp4)$/i.test(path))
  .sort();

export interface MediaItem {
  src: string;
  width?: number;
  height?: number;
  onWhite?: boolean;
}

/** The media a case study can pick from: its own folder in public/images/work. */
export function listMedia(slug: CaseSlug): MediaItem[] {
  const prefix = `/images/work/${slug}/`;
  return PUBLIC_MEDIA.filter((src) => src.startsWith(prefix)).map((src) => {
    const size = MEDIA_SIZES[src];
    return { src, width: size?.[0], height: size?.[1], onWhite: MEDIA_ON_WHITE.has(src) || undefined };
  });
}

/* Just what is used of an R2 bucket, so @cloudflare/workers-types is not needed. */
export interface MediaObject {
  body: ReadableStream;
  httpEtag: string;
  size: number;
}
export interface MediaBucket {
  put(
    key: string,
    value: ArrayBuffer | ReadableStream,
    options?: { httpMetadata?: { contentType?: string } }
  ): Promise<unknown>;
  get(key: string): Promise<MediaObject | null>;
}

/** The uploads bucket (an R2 binding named MEDIA), or null when there is none. */
export function mediaBucket(): MediaBucket | null {
  const bucket = (env as unknown as { MEDIA?: MediaBucket }).MEDIA;
  return bucket && typeof bucket.put === "function" && typeof bucket.get === "function" ? bucket : null;
}

export const UPLOAD_TYPES: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
  avif: "image/avif",
  mp4: "video/mp4",
};
export const UPLOAD_MAX_BYTES = 25 * 1024 * 1024;
/** Keys in the bucket: work/{slug}/{file}. Served at /media/{key}. */
export const MEDIA_KEY = /^work\/[a-z0-9-]+\/[a-z0-9][a-z0-9._-]*\.(png|jpe?g|webp|gif|avif|mp4)$/;

/* The order of the Work page, kept in `settings` (migrations/0011) under `work_order`. */
const WORK_ORDER_KEY = "work_order";

/** The saved order of the Work page, as project keys; empty when none is saved. */
export async function getWorkOrder(ctx: APIContext, opts: ReadOptions = {}): Promise<string[]> {
  try {
    const value = await kept(
      ctx,
      WORK_ORDER_KEPT,
      async () => {
        const row = await env.DB.prepare(`SELECT value FROM settings WHERE key = ?`)
          .bind(WORK_ORDER_KEY)
          .first<{ value: string }>();
        return row?.value ?? null;
      },
      opts
    );
    const order: unknown = value ? JSON.parse(value) : [];
    return Array.isArray(order) ? order.filter((key): key is string => typeof key === "string") : [];
  } catch {
    // No table, no database, or a value that is not JSON: the order in git stands.
    return [];
  }
}

/** Save the order of the Work page. Throws when the write fails. */
export async function setWorkOrder(ctx: APIContext, order: readonly string[]): Promise<void> {
  await env.DB.prepare(
    `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
  )
    .bind(WORK_ORDER_KEY, JSON.stringify(order), Date.now())
    .run();
  await forget(ctx, WORK_ORDER_KEPT);
}
