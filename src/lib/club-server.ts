/*
 * Sticker Club cards — server-side (D1, migrations/0013).
 *
 * A visitor's card is saved under a cookie of its own (`mp_cid`). What other visitors
 * see is the last approved version of it (the `live_*` columns): a change to
 * the name or the drawing waits for review while the approved version stays
 * up, and a rejected card is shown to nobody.
 *
 * The earlier site's cards (`visitors`) are a separate table and keep their
 * own code in visitor-server; the admin queue here lists both.
 */

import type { APIContext } from "astro";
import { STICKER_IDS, TALLY_COUNT, TALLY_EVENTS, type StickerId, type TallyEvent } from "./stickers";
import { isGeneratedVisitorName } from "./visitor-name";
import { containsProfanity } from "./profanity";
import { cardMark } from "./club-mark";
import {
  approveAllVisitors,
  approveVisitor,
  cachedJson,
  db,
  dropCachedJson,
  invalidateSignatureCache,
  readVisitorId,
  rejectVisitor,
} from "./visitor-server";

/* ------------------------------------------------------------------ */
/*  The card                                                          */
/* ------------------------------------------------------------------ */

export const CLUB_COLORS = ["pink", "teal", "green", "orange", "ink"] as const;
export type ClubColor = (typeof CLUB_COLORS)[number];
export type ClubStatus = "pending" | "approved" | "rejected";

export interface Placement {
  x: number;
  y: number;
  r: number;
}

/** A card as the visitor's browser sends it. */
export interface CardInput {
  name: string;
  color: ClubColor;
  /** MM/DD/YY, as printed on the card. */
  issued: string;
  /** PNG data URL, or null when nothing is drawn. */
  drawing: string | null;
  /**
   * Set when the browser left the drawing out because the server already has
   * it: the fingerprint (cardMark) of that drawing. `drawing` is then null
   * until saveCard has put the stored one in its place.
   */
  keep?: string;
  found: StickerId[];
  placements: Partial<Record<StickerId, Placement>>;
}

/** The longest name the Sticker Club page lets a visitor type. */
export const CARD_NAME_MAX = 24;
/** The drawing canvas is 992 × 608. Line art that size is tens of kilobytes. */
export const DRAWING_MAX_BYTES = 256_000;
const DRAWING_MAX_WIDTH = 992 * 2;
const DRAWING_MAX_HEIGHT = 608 * 2;
/** Compressed bytes per pixel. A drawing is mostly empty; noise is not. */
const DRAWING_MAX_BYTES_PER_PIXEL = 0.5;
/** The whole request body, drawing included. */
export const CARD_BODY_MAX_BYTES = DRAWING_MAX_BYTES + 8_000;

const DRAWING_PREFIX = "data:image/png;base64,";
const DRAWING_RE = /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/;
const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const ISSUED_RE = /^(0[1-9]|1[0-2])\/(0[1-9]|[12]\d|3[01])\/\d{2}$/;

/** Width and height from a PNG's IHDR chunk (always first, bytes 16–23). */
function pngSize(base64: string): { w: number; h: number } | null {
  let head: string;
  try {
    head = atob(base64.slice(0, 32)); // 24 bytes
  } catch {
    return null;
  }
  if (head.length < 24) return null;
  for (let i = 0; i < PNG_MAGIC.length; i++) {
    if (head.charCodeAt(i) !== PNG_MAGIC[i]) return null;
  }
  if (head.slice(12, 16) !== "IHDR") return null;
  const u32 = (o: number) =>
    ((head.charCodeAt(o) << 24) |
      (head.charCodeAt(o + 1) << 16) |
      (head.charCodeAt(o + 2) << 8) |
      head.charCodeAt(o + 3)) >>>
    0;
  const w = u32(16);
  const h = u32(20);
  return w > 0 && h > 0 ? { w, h } : null;
}

type Parsed<T> = { ok: true; value: T } | { ok: false; status: number; message: string };
const bad = (message: string, status = 400): Parsed<never> => ({ ok: false, status, message });

function parseDrawing(raw: unknown): Parsed<string | null> {
  if (raw === null || raw === undefined) return { ok: true, value: null };
  if (typeof raw !== "string") return bad("Invalid drawing");
  if (raw.length > DRAWING_MAX_BYTES) return bad("Drawing too large", 413);
  if (!DRAWING_RE.test(raw)) return bad("Invalid drawing");
  const base64 = raw.slice(DRAWING_PREFIX.length);
  const size = pngSize(base64);
  if (!size || size.w > DRAWING_MAX_WIDTH || size.h > DRAWING_MAX_HEIGHT) return bad("Invalid drawing");
  if ((base64.length * 3) / 4 / (size.w * size.h) > DRAWING_MAX_BYTES_PER_PIXEL) {
    return bad("That doesn’t look like a drawing");
  }
  return { ok: true, value: raw };
}

function isSticker(value: unknown): value is StickerId {
  return typeof value === "string" && (STICKER_IDS as string[]).includes(value);
}

function parsePlacements(raw: unknown): Partial<Record<StickerId, Placement>> {
  const out: Partial<Record<StickerId, Placement>> = {};
  if (!raw || typeof raw !== "object") return out;
  const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
  const round = (n: number) => Math.round(n * 10_000) / 10_000;
  for (const id of STICKER_IDS) {
    const at = (raw as Record<string, unknown>)[id];
    if (!at || typeof at !== "object") continue;
    const { x, y, r } = at as Record<string, unknown>;
    if (![x, y, r].every((n) => typeof n === "number" && Number.isFinite(n))) continue;
    // A sticker only sticks to the card itself.
    out[id] = {
      x: round(clamp(x as number, 0, 1)),
      y: round(clamp(y as number, 0, 1)),
      r: round(clamp(r as number, -45, 45)),
    };
  }
  return out;
}

/** Check a card sent by a browser. Everything kept is a known shape and size. */
export function parseCardInput(body: unknown): Parsed<CardInput> {
  if (!body || typeof body !== "object") return bad("Body must be an object");
  const raw = body as Record<string, unknown>;

  if (typeof raw.name !== "string") return bad("Invalid name");
  const name = raw.name
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202f\u2060-\u206f\ufeff]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!name || [...name].length > CARD_NAME_MAX) return bad("Invalid name");
  if (containsProfanity(name)) return bad("Please choose a different name", 422);

  if (!(CLUB_COLORS as readonly unknown[]).includes(raw.color)) return bad("Invalid color");
  if (typeof raw.issued !== "string" || !ISSUED_RE.test(raw.issued)) return bad("Invalid date");

  const found = Array.isArray(raw.found) ? [...new Set(raw.found.filter(isSticker))] : [];
  // A card is issued with its first sticker.
  if (!found.length) return bad("A card needs a sticker");

  const drawing = parseDrawing(raw.drawing);
  if (!drawing.ok) return drawing;
  // No drawing sent, but the fingerprint of one: "the drawing you already have".
  const keep =
    raw.drawing === undefined && typeof raw.drawingMark === "string" && /^[0-9a-z.]{5,40}$/.test(raw.drawingMark)
      ? raw.drawingMark
      : undefined;

  return {
    ok: true,
    value: {
      name,
      color: raw.color as ClubColor,
      issued: raw.issued,
      drawing: drawing.value,
      ...(keep ? { keep } : {}),
      // In slot order, whatever order they were found in.
      found: STICKER_IDS.filter((id) => found.includes(id)),
      placements: parsePlacements(raw.placements),
    },
  };
}

async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function newPid(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(9));
  return [...bytes].map((b) => (b % 36).toString(36)).join("") + Date.now().toString(36).slice(-3);
}

/**
 * A name nobody needs to look at: one the generator hands out, give or take
 * capitals, extra spaces and closing punctuation ("Quiet Fern!").
 */
function nameIsPlain(name: string): boolean {
  const plain = name
    .trim()
    .toLowerCase()
    .replace(/[.!?~\s]+$/u, "")
    .replace(/\s+/g, " ");
  return isGeneratedVisitorName(plain);
}

/** A name that has been approved on a card before, whatever its capitals. */
async function nameApprovedBefore(d: D1Database, name: string): Promise<boolean> {
  const row = await d
    .prepare(`SELECT 1 AS ok FROM club_cards WHERE live_at IS NOT NULL AND live_name = ? COLLATE NOCASE LIMIT 1`)
    .bind(name.trim())
    .first<{ ok: number }>();
  return !!row;
}

/**
 * Whether someone has to look at the card before others see it. A drawing
 * always waits (the plain ones, a line or a dot, are cleared on the admin
 * page, which can see the pixels). A name waits unless it is plain or has
 * been approved before.
 */
async function needsReview(d: D1Database, card: Pick<CardInput, "name" | "drawing">): Promise<boolean> {
  if (card.drawing !== null) return true;
  return !(nameIsPlain(card.name) || (await nameApprovedBefore(d, card.name)));
}

/* ------------------------------------------------------------------ */
/*  The visitor's own card                                            */
/* ------------------------------------------------------------------ */

/**
 * The cookie a visitor's card is kept under. It is the card's own, and secret:
 * whoever sends it may change the card. The visitor cookie will not do. The
 * earlier site gives a visitor a new one when they make a card there, and its
 * ids are shown to everyone (the gallery lists them).
 */
const CLUB_ID_COOKIE = "mp_cid";
const CLUB_ID_SECONDS = 60 * 60 * 24 * 365;

function writeClubId(ctx: APIContext, id: string) {
  ctx.cookies.set(CLUB_ID_COOKIE, id, {
    path: "/",
    maxAge: CLUB_ID_SECONDS,
    sameSite: "lax",
    httpOnly: true,
    secure: import.meta.env.PROD,
  });
}

/**
 * The id the visitor's card is kept under, and whether it came from the card's
 * own cookie. Cards from before there was one are under the visitor cookie.
 */
function readClubId(ctx: APIContext): { id: string; own: boolean } | null {
  const own = ctx.cookies.get(CLUB_ID_COOKIE)?.value;
  if (own) return { id: own, own: true };
  const earlier = readVisitorId(ctx);
  return earlier ? { id: earlier, own: false } : null;
}

type OwnRow = { pid: string; status: ClubStatus; hash: string; live_hash: string | null; drawing?: string | null };

export type SaveResult =
  | { ok: true; pid: string; status: ClubStatus; created: boolean }
  /** "stale": the drawing was left out, and the one stored is not the one meant. */
  | { ok: false; reason: "limit" | "stale" };

/**
 * Save the visitor's card. `mayStart` is asked only when this is a new card,
 * and answers whether one more may be started from this network.
 *
 * - Nothing to review (no drawing, and a generated name or one approved before): approved as it is.
 * - Name or drawing changed: back to pending. The approved version stays up
 *   for other visitors until the new one is approved, or the card is rejected.
 * - Changed back to exactly the approved version: approved again, no review.
 * - Stickers, their places and the colour are not reviewed: they update the
 *   card without touching its status.
 * - A card sent without its drawing (`keep`) takes the drawing stored, if it
 *   is the one meant; if not, the answer is "stale" and nothing is saved.
 */
export async function saveCard(
  ctx: APIContext,
  input: CardInput,
  mayStart: () => Promise<boolean>
): Promise<SaveResult> {
  const d = db(ctx);
  const now = Date.now();

  const known = readClubId(ctx);
  let id = known?.id ?? null;
  const existing = id
    ? await (
        input.keep
          ? d.prepare(`SELECT pid, status, hash, live_hash, drawing FROM club_cards WHERE id = ?`)
          : d.prepare(`SELECT pid, status, hash, live_hash FROM club_cards WHERE id = ?`)
      )
        .bind(id)
        .first<OwnRow>()
    : null;
  // A card from before it had a cookie of its own: it has one from now on, so a
  // new visitor cookie does not leave the card behind.
  if (existing && id && !known?.own) writeClubId(ctx, id);

  let card = input;
  if (input.keep) {
    const stored = existing?.drawing ?? null;
    if (!stored || cardMark(stored) !== input.keep) return { ok: false, reason: "stale" };
    card = { ...input, drawing: stored };
  }

  const hash = await sha256Hex(`${card.name}\n${card.drawing ?? ""}`);
  const review = await needsReview(d, card);
  const found = JSON.stringify(card.found);
  const placements = JSON.stringify(card.placements);
  const hasDrawing = card.drawing ? 1 : 0;

  if (!existing) {
    if (!(await mayStart())) return { ok: false, reason: "limit" };
    // A new card is never kept under the visitor cookie's id (see CLUB_ID_COOKIE).
    if (!id || !known?.own) {
      id = crypto.randomUUID();
      writeClubId(ctx, id);
    }
    const pid = newPid();
    const status: ClubStatus = review ? "pending" : "approved";
    await d
      .prepare(
        `INSERT INTO club_cards
           (id, pid, name, color, issued, drawing, has_drawing, found, placements, status, hash,
            live_name, live_drawing, live_has_drawing, live_hash, live_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, 0, ?, ?, ?, ?)`
      )
      .bind(
        id,
        pid,
        card.name,
        card.color,
        card.issued,
        card.drawing,
        hasDrawing,
        found,
        placements,
        status,
        hash,
        review ? null : card.name,
        review ? null : hash,
        review ? null : now,
        now,
        now
      )
      .run();
    return { ok: true, pid, status, created: true };
  }

  if (hash === existing.hash) {
    // Same name and drawing: only what is not reviewed can have changed.
    await d
      .prepare(`UPDATE club_cards SET color = ?, issued = ?, found = ?, placements = ? WHERE id = ?`)
      .bind(card.color, card.issued, found, placements, id)
      .run();
    return { ok: true, pid: existing.pid, status: existing.status, created: false };
  }

  if (!review) {
    await d
      .prepare(
        `UPDATE club_cards
            SET name = ?, color = ?, issued = ?, drawing = NULL, has_drawing = 0, found = ?, placements = ?,
                hash = ?, status = 'approved', live_name = ?, live_drawing = NULL, live_has_drawing = 0,
                live_hash = ?, live_at = ?, updated_at = ?
          WHERE id = ?`
      )
      .bind(card.name, card.color, card.issued, found, placements, hash, card.name, hash, now, now, id)
      .run();
    return { ok: true, pid: existing.pid, status: "approved", created: false };
  }

  const status: ClubStatus = hash === existing.live_hash ? "approved" : "pending";
  await d
    .prepare(
      `UPDATE club_cards
          SET name = ?, color = ?, issued = ?, drawing = ?, has_drawing = ?, found = ?, placements = ?,
              hash = ?, status = ?, updated_at = ?
        WHERE id = ?`
    )
    .bind(card.name, card.color, card.issued, card.drawing, hasDrawing, found, placements, hash, status, now, id)
    .run();
  return { ok: true, pid: existing.pid, status, created: false };
}

/** Where the visitor's own card stands, or null if they have none saved. */
export async function getOwnCard(ctx: APIContext): Promise<{ pid: string; status: ClubStatus } | null> {
  const id = readClubId(ctx)?.id;
  if (!id) return null;
  return db(ctx)
    .prepare(`SELECT pid, status FROM club_cards WHERE id = ?`)
    .bind(id)
    .first<{ pid: string; status: ClubStatus }>();
}

/* ------------------------------------------------------------------ */
/*  Approved cards, for other visitors                                */
/* ------------------------------------------------------------------ */

/** A card as other visitors see it: the approved name and drawing. */
export interface PublicCard {
  pid: string;
  name: string;
  /** MM/DD/YY */
  date: string;
  color: ClubColor;
  found: StickerId[];
  /** Where the visitor moved their stickers to. A sticker not listed sits on its slot. */
  placements: Partial<Record<StickerId, Placement>>;
  /** Address of the drawing (a PNG), or null when the card has none. */
  ink: string | null;
}

/** The most cards one list may ask for. */
export const PUBLIC_CARDS_MAX = 24;
const PUBLIC_CACHE_SECONDS = 60;

function parseFound(json: string): StickerId[] {
  try {
    const list = JSON.parse(json) as unknown;
    return Array.isArray(list) ? STICKER_IDS.filter((id) => list.includes(id)) : [];
  } catch {
    return [];
  }
}

function parseStoredPlacements(json: string | null): Partial<Record<StickerId, Placement>> {
  try {
    return parsePlacements(JSON.parse(json ?? "{}"));
  } catch {
    return {};
  }
}

const safeColor = (color: string): ClubColor =>
  (CLUB_COLORS as readonly string[]).includes(color) ? (color as ClubColor) : "ink";

const PUBLIC_CACHE_NAME = "club-cards";
/** What the drawing of one approved version is kept under at the edge. */
export const drawingCacheId = (pid: string, version: number | string) => `club:${pid}:${version}`;

/**
 * Whose turn it is in the public list, by how many stickers the card has. Two
 * places in five go to cards with all four; the rest are shared out evenly.
 */
const PUBLIC_MIX = [4, 3, 4, 2, 1] as const;
const PUBLIC_MIX_COUNTS = [...new Set<number>(PUBLIC_MIX)];

type PublicRow = {
  pid: string;
  live_name: string;
  issued: string;
  color: string;
  found: string;
  placements: string | null;
  live_has_drawing: number;
  live_at: number;
};

/**
 * Approved cards, mixed by how many stickers they have: cards with all four
 * come up most often, and cards with fewer sit between them (see PUBLIC_MIX).
 * Among cards with the same number, the ones with a drawing come first, then newest.
 */
export async function listPublicCards(ctx: APIContext, limit = 12): Promise<PublicCard[]> {
  const n = Math.max(1, Math.min(PUBLIC_CARDS_MAX, Math.round(limit) || 12));
  // One list is kept, the longest anyone may ask for, and cut to length.
  const all = await cachedJson(
    ctx,
    PUBLIC_CACHE_NAME,
    async () => {
      const d = db(ctx);
      // A pile for each number of stickers, each long enough to fill the list alone
      // if the others run out.
      const piles = (
        await d.batch<PublicRow>(
          PUBLIC_MIX_COUNTS.map((count) =>
            d
              .prepare(
                `SELECT pid, live_name, issued, color, found, placements, live_has_drawing, live_at
                   FROM club_cards
                  WHERE live_at IS NOT NULL AND found_count = ?
                  ORDER BY live_has_drawing DESC, live_at DESC
                  LIMIT ?`
              )
              .bind(count, PUBLIC_CARDS_MAX)
          )
        )
      ).map((pile) => pile.results);
      // Deal from the piles in turn. A pile that has run out misses its turn.
      const rows: PublicRow[] = [];
      let left = piles.reduce((sum, pile) => sum + pile.length, 0);
      for (let turn = 0; rows.length < PUBLIC_CARDS_MAX && left > 0; turn++) {
        const row = piles[PUBLIC_MIX_COUNTS.indexOf(PUBLIC_MIX[turn % PUBLIC_MIX.length]!)]!.shift();
        if (!row) continue;
        rows.push(row);
        left--;
      }
      return rows.map(
        (row): PublicCard => ({
          pid: row.pid,
          name: row.live_name,
          date: row.issued,
          color: safeColor(row.color),
          found: parseFound(row.found),
          placements: parseStoredPlacements(row.placements),
          // The version in the address makes a newly approved drawing a new file.
          ink: row.live_has_drawing ? `/api/club-cards/${row.pid}.png?v=${row.live_at}` : null,
        })
      );
    },
    PUBLIC_CACHE_SECONDS
  );
  return all.slice(0, n);
}

/** The drawing of one approved version of a card as a PNG data URL, or null if that version is not up. */
export async function getPublicDrawing(ctx: APIContext, pid: string, version: number): Promise<string | null> {
  const row = await db(ctx)
    .prepare(`SELECT live_drawing FROM club_cards WHERE pid = ? AND live_at = ?`)
    .bind(pid, version)
    .first<{ live_drawing: string | null }>();
  return row?.live_drawing ?? null;
}

/** A card in the row on the Sticker Club page. */
export interface PastCard {
  name: string;
  /** MM/DD/YY */
  date: string;
  color: ClubColor;
  found: StickerId[];
  /** Where the visitor moved their stickers to. */
  placements?: Partial<Record<StickerId, Placement>>;
  /** A full-card drawing (a visitor's own). */
  ink?: string;
}

/** The most cards from other visitors the Sticker Club page shows; the ring loops round them. */
export const PAST_CARDS_MAX = 20;

/**
 * The cards beside the visitor's own on the Sticker Club page: approved cards
 * from other visitors, at most `count`. Never throws: with no database there
 * are none.
 */
export async function getPastCards(ctx: APIContext, count = PAST_CARDS_MAX): Promise<PastCard[]> {
  try {
    const [cards, own] = await Promise.all([listPublicCards(ctx, count + 1), getOwnCard(ctx)]);
    return cards
      .filter((card) => card.pid !== own?.pid)
      .slice(0, count)
      .map((card) => ({
        name: card.name,
        date: card.date,
        color: card.color,
        found: card.found,
        placements: card.placements ?? {},
        ...(card.ink ? { ink: card.ink } : {}),
      }));
  } catch {
    return [];
  }
}

/* ------------------------------------------------------------------ */
/*  Moderation: one queue for both kinds of card                      */
/* ------------------------------------------------------------------ */

/** Where a card came from: the Sticker Club, or the earlier site. */
export type CardSource = "club" | "v1";

/** A card in the admin queue. `key` is `club:<pid>` or `v1:<visitor id>`. */
export interface AdminCard {
  key: string;
  source: CardSource;
  status: ClubStatus;
  name: string;
  /** False when the name is one the generator hands out. */
  nameEdited: boolean;
  /** Card colour. The earlier site's "neutral" is the Sticker Club's "ink". */
  color: ClubColor;
  /** As printed on the card: MM/DD/YY, or the day for the earlier site. */
  date: string;
  found: StickerId[];
  hasDrawing: boolean;
  /** When it was last sent in, Unix epoch milliseconds. */
  at: number;
  /** Other visitors can see a version of this card now. */
  live: boolean;
  /** The name or drawing changed after approval: the approved version is up while this one waits. */
  resubmitted: boolean;
  /** Of a resubmitted card: the name is not the approved one. */
  nameChanged: boolean;
  /** Of a resubmitted card: the approved version had a drawing. */
  liveHasDrawing: boolean;
  /** Versions of this card rejected before. */
  rejections: number;
  /** Earlier site only: its number, and how many visitors reported it. */
  number?: number;
  reports?: number;
}

export interface AdminCounts {
  pending: number;
  approved: number;
  rejected: number;
  /** How much of `pending` is from the earlier site. */
  pendingV1: number;
}

export interface AdminQuery {
  status: ClubStatus;
  source?: CardSource | null;
  /** "drawing": cards with a drawing. "name": cards without one. */
  kind?: "drawing" | "name" | null;
  /** Part of a name. */
  q?: string | null;
  limit?: number;
  offset?: number;
}

export const ADMIN_PAGE_MAX = 120;

/** An ISO date as a card prints it: MM/DD/YY. Anything else is left as it is. */
function cardDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? `${m[2]}/${m[3]}/${m[1]!.slice(2)}` : iso.slice(0, 10);
}

const like = (q: string) => `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

export async function countAdminCards(ctx: APIContext): Promise<AdminCounts> {
  const d = db(ctx);
  const [club, v1] = await d.batch([
    d.prepare(`SELECT status, COUNT(*) AS n FROM club_cards GROUP BY status`),
    d.prepare(`SELECT COUNT(*) AS n FROM visitors WHERE approved = 0`),
  ]);
  const by = new Map((club as D1Result<{ status: ClubStatus; n: number }>).results.map((r) => [r.status, r.n]));
  const pendingV1 = (v1 as D1Result<{ n: number }>).results[0]?.n ?? 0;
  return {
    pending: (by.get("pending") ?? 0) + pendingV1,
    approved: by.get("approved") ?? 0,
    rejected: by.get("rejected") ?? 0,
    pendingV1,
  };
}

type ClubAdminRow = {
  pid: string;
  status: ClubStatus;
  name: string;
  color: string;
  issued: string;
  found: string;
  has_drawing: number;
  updated_at: number;
  live_at: number | null;
  live_name: string | null;
  live_has_drawing: number;
  changed: number;
  rejections: number;
};
type V1AdminRow = {
  id: string;
  number: number;
  name: string;
  color: string;
  issued_at: string;
  has_sig: number;
  report_count: number;
};

/** The most cards from the earlier site one list carries. */
const ADMIN_V1_MAX = 500;

/**
 * One page of the queue, newest first, and whether there is more behind it.
 * `limit` and `offset` count Sticker Club cards. The earlier site's pending
 * cards all come with the first page (offset 0), in their place by time.
 * Approved and rejected are Sticker Club cards only: the earlier site deletes
 * a rejected card, and its approved cards are its whole gallery.
 */
export async function listAdminCards(
  ctx: APIContext,
  query: AdminQuery
): Promise<{ cards: AdminCard[]; more: boolean }> {
  const d = db(ctx);
  const limit = Math.max(1, Math.min(ADMIN_PAGE_MAX, Math.round(query.limit ?? 60) || 60));
  const offset = Math.max(0, Math.round(query.offset ?? 0) || 0);
  const q = query.q?.trim() ? like(query.q.trim().slice(0, 60)) : null;
  const drawn = query.kind === "drawing" ? 1 : query.kind === "name" ? 0 : null;

  const wantClub = query.source !== "v1";
  const wantV1 = query.source !== "club" && query.status === "pending" && offset === 0;

  const [clubRows, v1Rows] = await Promise.all([
    wantClub
      ? d
          .prepare(
            `SELECT pid, status, name, color, issued, found, has_drawing, updated_at, live_at,
                    live_name, live_has_drawing, (live_hash IS NOT hash) AS changed, rejections
               FROM club_cards
              WHERE status = ?1
                AND (?2 IS NULL OR has_drawing = ?2)
                AND (?3 IS NULL OR name LIKE ?3 ESCAPE '\\')
              ORDER BY updated_at DESC
              LIMIT ?4 OFFSET ?5`
          )
          .bind(query.status, drawn, q, limit + 1, offset)
          .all<ClubAdminRow>()
          .then((r) => r.results)
      : Promise.resolve([] as ClubAdminRow[]),
    wantV1
      ? d
          .prepare(
            `SELECT v.id, v.number, v.name, v.color, v.issued_at,
                    (v.signature_png IS NOT NULL) AS has_sig,
                    COALESCE(r.cnt, 0) AS report_count
               FROM visitors v
               LEFT JOIN (SELECT card_id, COUNT(*) AS cnt FROM reports GROUP BY card_id) r
                 ON r.card_id = v.id
              WHERE v.approved = 0
                AND (?1 IS NULL OR (v.signature_png IS NOT NULL) = ?1)
                AND (?2 IS NULL OR v.name LIKE ?2 ESCAPE '\\')
              ORDER BY v.issued_at DESC
              LIMIT ?3`
          )
          .bind(drawn, q, ADMIN_V1_MAX)
          .all<V1AdminRow>()
          .then((r) => r.results)
      : Promise.resolve([] as V1AdminRow[]),
  ]);

  const cards: AdminCard[] = [
    ...clubRows.slice(0, limit).map(
      (row): AdminCard => ({
        key: `club:${row.pid}`,
        source: "club",
        status: row.status,
        name: row.name,
        nameEdited: !isGeneratedVisitorName(row.name),
        color: safeColor(row.color),
        date: row.issued,
        found: parseFound(row.found),
        hasDrawing: row.has_drawing === 1,
        at: row.updated_at,
        live: row.live_at !== null,
        resubmitted: row.status === "pending" && row.live_at !== null && row.changed === 1,
        nameChanged: row.live_at === null || row.live_name !== row.name,
        liveHasDrawing: row.live_at !== null && row.live_has_drawing === 1,
        rejections: row.rejections,
      })
    ),
    ...v1Rows.map(
      (row): AdminCard => ({
        key: `v1:${row.id}`,
        source: "v1",
        status: "pending",
        name: row.name,
        nameEdited: !isGeneratedVisitorName(row.name),
        color: row.color === "neutral" ? "ink" : safeColor(row.color),
        date: cardDate(row.issued_at),
        found: [],
        hasDrawing: row.has_sig === 1,
        at: Date.parse(row.issued_at) || 0,
        live: false,
        resubmitted: false,
        nameChanged: true,
        liveHasDrawing: false,
        rejections: 0,
        number: row.number,
        reports: row.report_count,
      })
    ),
  ].sort((a, b) => b.at - a.at);

  return { cards, more: clubRows.length > limit };
}

/** The most drawings one request may ask for. */
export const ADMIN_DRAWINGS_MAX = 24;

/**
 * Drawings by queue key: as they are now, or with `live` the approved version
 * that other visitors see (Sticker Club cards only).
 */
export async function getAdminDrawings(ctx: APIContext, keys: string[], live = false): Promise<Record<string, string>> {
  const d = db(ctx);
  const out: Record<string, string> = {};
  const wanted = [...new Set(keys)].slice(0, ADMIN_DRAWINGS_MAX);
  const stmts: D1PreparedStatement[] = [];
  const order: string[] = [];
  for (const key of wanted) {
    const [source, id] = splitKey(key);
    if (!id || (live && source !== "club")) continue;
    order.push(key);
    stmts.push(
      source === "club"
        ? (live
            ? d.prepare(`SELECT live_drawing AS png FROM club_cards WHERE pid = ?`)
            : d.prepare(`SELECT drawing AS png FROM club_cards WHERE pid = ?`)
          ).bind(id)
        : d.prepare(`SELECT signature_png AS png FROM visitors WHERE id = ?`).bind(id)
    );
  }
  if (!stmts.length) return out;
  const results = await d.batch(stmts);
  results.forEach((res, i) => {
    const png = (res as D1Result<{ png: string | null }>).results[0]?.png;
    if (png) out[order[i]!] = png;
  });
  return out;
}

function splitKey(key: string): [CardSource | null, string] {
  const at = key.indexOf(":");
  const source = key.slice(0, at);
  const id = key.slice(at + 1);
  if ((source !== "club" && source !== "v1") || !/^[A-Za-z0-9-]{1,64}$/.test(id)) return [null, ""];
  return [source, id];
}

export type AdminAction = "approve" | "reject" | "pending";
/** The most cards one request may act on. */
export const ADMIN_ACTION_MAX = 200;

/**
 * Approve, reject or send back to pending. Returns the keys it changed.
 *
 * Sticker Club cards: approving makes the card as it is now the version
 * others see; rejecting takes the card down altogether and keeps the row, so
 * it can be looked at again; pending takes nothing down.
 * Earlier site: approve and reject as before (a rejected card is deleted),
 * through visitor-server, which keeps the gallery's counters right.
 */
export async function moderateCards(
  ctx: APIContext,
  action: AdminAction,
  keys: string[],
  seen: Record<string, number> = {}
): Promise<string[]> {
  const d = db(ctx);
  const now = Date.now();
  const done: string[] = [];
  const clubStmts: D1PreparedStatement[] = [];
  const clubKeys: string[] = [];

  for (const key of [...new Set(keys)].slice(0, ADMIN_ACTION_MAX)) {
    const [source, id] = splitKey(key);
    if (!source) continue;
    if (source === "v1") {
      if (action === "pending") continue;
      const ok = action === "approve" ? await approveVisitor(ctx, id) : await rejectVisitor(ctx, id);
      if (ok) done.push(key);
      continue;
    }
    clubKeys.push(key);
    clubStmts.push(
      action === "approve"
        ? d
            .prepare(
              `UPDATE club_cards
                  SET status = 'approved', live_name = name, live_drawing = drawing,
                      live_has_drawing = has_drawing, live_hash = hash, live_at = ?1, reviewed_at = ?2
                WHERE pid = ?3 AND (status != 'approved' OR live_hash IS NOT hash)
                  AND (?4 IS NULL OR updated_at <= ?4)
                RETURNING pid`
            )
            .bind(now, now, id, Number.isFinite(seen[key]) ? seen[key]! : null)
        : action === "reject"
          ? d
              .prepare(
                `UPDATE club_cards
                    SET status = 'rejected', live_name = NULL, live_drawing = NULL, live_has_drawing = 0,
                        live_hash = NULL, live_at = NULL, rejections = rejections + 1, reviewed_at = ?
                  WHERE pid = ? AND status != 'rejected'
                  RETURNING pid`
              )
              .bind(now, id)
          : d
              .prepare(
                `UPDATE club_cards SET status = 'pending', reviewed_at = ?
                  WHERE pid = ? AND status != 'pending'
                  RETURNING pid`
              )
              .bind(now, id)
    );
  }

  if (clubStmts.length) {
    // What is up now, so that a drawing replaced or taken down can be dropped from the edge too.
    const pids = clubKeys.map((key) => splitKey(key)[1]);
    const before =
      action !== "pending"
        ? await d.batch(pids.map((pid) => d.prepare(`SELECT live_at FROM club_cards WHERE pid = ?`).bind(pid)))
        : [];
    const results = await d.batch(clubStmts);
    const drops: Promise<void>[] = [dropCachedJson(ctx, PUBLIC_CACHE_NAME)];
    results.forEach((res, i) => {
      if (!(res as D1Result<{ pid: string }>).results.length) return;
      done.push(clubKeys[i]!);
      const was = (before[i] as D1Result<{ live_at: number | null }> | undefined)?.results[0]?.live_at;
      if (was) drops.push(invalidateSignatureCache(ctx, drawingCacheId(pids[i]!, was)));
    });
    await Promise.all(drops);
  }
  return done;
}

/** Approve everything that is pending, from both sites. Returns how many. */
export async function approveAllPending(ctx: APIContext): Promise<number> {
  const now = Date.now();
  const club = await db(ctx)
    .prepare(
      `UPDATE club_cards
          SET status = 'approved', live_name = name, live_drawing = drawing,
              live_has_drawing = has_drawing, live_hash = hash, live_at = ?, reviewed_at = ?
        WHERE status = 'pending'`
    )
    .bind(now, now)
    .run();
  await dropCachedJson(ctx, PUBLIC_CACHE_NAME);
  const v1 = await approveAllVisitors(ctx);
  return Number(club.meta.changes ?? 0) + v1;
}

/* ------------------------------------------------------------------ */
/*  The tally                                                         */
/* ------------------------------------------------------------------ */

/*
 * How many browsers came, found each sticker, earned the party switch and
 * turned the party on. Each browser reports each of these once
 * (src/lib/club-tally.ts); they are kept in `counters` as club2_<name>, with
 * club2_since holding when the first one arrived (Unix epoch milliseconds).
 * Unlike the cards, this counts visitors who never open the Sticker Club page.
 */

/* The second count: it was begun again when the games' starts were added, so every row
   covers the same visitors. The first is still there as club_<name>, no longer read or added to. */
const tallyKey = (name: TallyEvent) => `club2_${name.replace(/-/g, "_")}`;
const TALLY_SINCE = "club2_since";

/** Whether a posted body is telling the count the tally is on now, not one that is over. */
export function tellsThisCount(body: unknown): boolean {
  return (body as { count?: unknown } | null)?.count === TALLY_COUNT;
}

/** The names in a posted body that are things the tally counts, each once. */
export function parseTally(body: unknown): TallyEvent[] {
  const sent = (body as { events?: unknown } | null)?.events;
  if (!Array.isArray(sent)) return [];
  return TALLY_EVENTS.filter((name) => sent.includes(name));
}

/** Add one to each of these counts. */
export async function addTally(ctx: APIContext, names: TallyEvent[]): Promise<void> {
  if (!names.length) return;
  const d = db(ctx);
  await d.batch([
    d.prepare(`INSERT OR IGNORE INTO counters (key, value) VALUES (?, ?)`).bind(TALLY_SINCE, Date.now()),
    ...names.map((name) =>
      d
        .prepare(
          `INSERT INTO counters (key, value) VALUES (?, 1)
           ON CONFLICT(key) DO UPDATE SET value = value + 1`
        )
        .bind(tallyKey(name))
    ),
  ]);
}

/** Take one off each of these counts: a browser of Megan's own had added them. */
export async function removeTally(ctx: APIContext, names: TallyEvent[]): Promise<void> {
  if (!names.length) return;
  const d = db(ctx);
  await d.batch(
    names.map((name) => d.prepare(`UPDATE counters SET value = MAX(0, value - 1) WHERE key = ?`).bind(tallyKey(name)))
  );
}

export interface Tally {
  counts: Record<TallyEvent, number>;
  /** When counting began, or null before the first count. */
  since: number | null;
  /** Cards saved, whatever their status: these go back to the launch. */
  cards: number;
}

export async function readTally(ctx: APIContext): Promise<Tally> {
  const d = db(ctx);
  const keys = [TALLY_SINCE, ...TALLY_EVENTS.map(tallyKey)];
  const [counted, cards] = await d.batch([
    d.prepare(`SELECT key, value FROM counters WHERE key IN (${keys.map(() => "?").join(", ")})`).bind(...keys),
    d.prepare(`SELECT COUNT(*) AS n FROM club_cards`),
  ]);
  const by = new Map((counted as D1Result<{ key: string; value: number }>).results.map((r) => [r.key, r.value]));
  return {
    counts: Object.fromEntries(TALLY_EVENTS.map((name) => [name, by.get(tallyKey(name)) ?? 0])) as Record<
      TallyEvent,
      number
    >,
    since: by.get(TALLY_SINCE) ?? null,
    cards: (cards as D1Result<{ n: number }>).results[0]?.n ?? 0,
  };
}
