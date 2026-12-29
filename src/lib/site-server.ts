/*
 * Site settings + game leaderboards — server-side (D1, migrations/0011).
 * Read paths here never throw: a missing binding or table (fresh checkout,
 * migration not applied yet) degrades to defaults / empty lists so pages
 * still render.
 */

import type { APIContext } from "astro";
import { DEFAULT_LOCATION } from "./site";
import { db } from "./visitor-server";

/* ------------------------------------------------------------------ */
/*  Location                                                          */
/* ------------------------------------------------------------------ */

export type SiteLocation = { city: string; timeZone: string };

export const LOCATION_CITY_MAX = 60;
const TIME_ZONE_MAX = 64;

/** How long one isolate reuses the location it last read. Every page shows
 *  it, so this saves a D1 read per view; a change made on the admin page
 *  reaches other isolates within this window. */
const LOCATION_TTL_MS = 60_000;
let locationMemo: { value: SiteLocation; at: number } | null = null;

/** True for a time zone `Intl` accepts (IANA names such as "Europe/Prague"). */
export function isValidTimeZone(timeZone: unknown): timeZone is string {
  if (typeof timeZone !== "string" || !timeZone || timeZone.length > TIME_ZONE_MAX) return false;
  try {
    new Intl.DateTimeFormat(undefined, { timeZone });
    return true;
  } catch {
    return false;
  }
}

/** Trimmed single-line city name, or null if it isn't 1–60 characters. */
function cleanCity(city: unknown): string | null {
  if (typeof city !== "string") return null;
  const cleaned = stripControlChars(city).replace(/\s+/g, " ").trim();
  const length = [...cleaned].length;
  return length >= 1 && length <= LOCATION_CITY_MAX ? cleaned : null;
}

/**
 * Megan's current location. Never throws: falls back to DEFAULT_LOCATION when
 * the DB binding or `settings` table is missing, or the stored pair is invalid.
 * Pass `{ fresh: true }` to skip the short per-isolate memo (admin page).
 */
export async function getLocation(
  ctx: APIContext,
  opts: { fresh?: boolean } = {}
): Promise<SiteLocation> {
  if (!opts.fresh && locationMemo && Date.now() - locationMemo.at < LOCATION_TTL_MS) {
    return { ...locationMemo.value };
  }
  try {
    const rows = await db(ctx)
      .prepare(`SELECT key, value FROM settings WHERE key IN ('location_city', 'location_tz')`)
      .all<{ key: string; value: string }>();
    const stored = new Map(rows.results.map((r) => [r.key, r.value]));
    const city = cleanCity(stored.get("location_city"));
    const timeZone = stored.get("location_tz");
    // A city with the wrong clock is worse than the default, so it's both or neither.
    const value: SiteLocation =
      city && isValidTimeZone(timeZone) ? { city, timeZone } : { ...DEFAULT_LOCATION };
    locationMemo = { value, at: Date.now() };
    return { ...value };
  } catch {
    return { ...DEFAULT_LOCATION };
  }
}

export type SetLocationResult =
  | { ok: true; location: SiteLocation }
  | { ok: false; error: string };

/**
 * Save the current location. Returns `{ ok: false, error }` for invalid input
 * (city must be 1–60 characters, time zone a valid IANA name). Throws only if
 * the write itself fails (e.g. the `settings` table doesn't exist).
 */
export async function setLocation(
  ctx: APIContext,
  city: string,
  timeZone: string
): Promise<SetLocationResult> {
  const cleanedCity = cleanCity(city);
  if (!cleanedCity) {
    return { ok: false, error: `City must be 1–${LOCATION_CITY_MAX} characters` };
  }
  const tz = typeof timeZone === "string" ? timeZone.trim() : "";
  if (!isValidTimeZone(tz)) {
    return { ok: false, error: "Unknown time zone — use an IANA name like Europe/Prague" };
  }

  const d = db(ctx);
  const now = Date.now();
  const upsert = `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
                  ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`;
  await d.batch([
    d.prepare(upsert).bind("location_city", cleanedCity, now),
    d.prepare(upsert).bind("location_tz", tz, now),
  ]);

  const location: SiteLocation = { city: cleanedCity, timeZone: tz };
  locationMemo = { value: location, at: now };
  return { ok: true, location: { ...location } };
}

/* ------------------------------------------------------------------ */
/*  Game scores                                                       */
/* ------------------------------------------------------------------ */

export const GAMES = ["invaders", "trivia"] as const;
export type Game = (typeof GAMES)[number];

export function isGame(value: unknown): value is Game {
  return typeof value === "string" && (GAMES as readonly string[]).includes(value);
}

export type ScoreEntry = { name: string; score: number };

export const SCORE_NAME_MAX = 24;
export const SCORE_MAX = 100_000;
/** Leaderboard size returned by the API. */
export const TOP_SCORES = 10;
/** Rows kept per game; anything ranked below this is pruned on insert so the
 *  table (and the rank count) stays bounded however many scores are posted. */
const SCORES_KEPT_PER_GAME = 1000;

/** Control characters plus zero-width / bidi-override marks, which could
 *  otherwise hide or reorder text in a public leaderboard row. */
function stripControlChars(input: string): string {
  // Tab and newline are left for the callers' whitespace collapse.
  return input.replace(
    /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g,
    ""
  );
}

/** Player name as stored: control characters stripped, whitespace collapsed,
 *  trimmed. Null unless the result is 1–24 characters. */
export function cleanScoreName(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const cleaned = stripControlChars(raw).replace(/\s+/g, " ").trim();
  const length = [...cleaned].length;
  return length >= 1 && length <= SCORE_NAME_MAX ? cleaned : null;
}

/** True for an integer score in 0–100000. */
export function isValidScore(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= SCORE_MAX;
}

const TOP_SCORES_SQL = `SELECT name, score FROM scores WHERE game = ?
                        ORDER BY score DESC, created_at ASC, id ASC LIMIT ?`;

function clampLimit(limit: number): number {
  return Math.min(Math.max(1, Math.floor(limit) || TOP_SCORES), 100);
}

/** Best scores for a game, highest first (earliest wins a tie). Never throws:
 *  a missing binding or table yields an empty list. */
export async function topScores(
  ctx: APIContext,
  game: Game,
  limit = TOP_SCORES
): Promise<ScoreEntry[]> {
  if (!isGame(game)) return [];
  try {
    const rows = await db(ctx)
      .prepare(TOP_SCORES_SQL)
      .bind(game, clampLimit(limit))
      .all<ScoreEntry>();
    return rows.results.map((r) => ({ name: r.name, score: r.score }));
  } catch {
    return [];
  }
}

/**
 * Record a score and return the updated top list plus the 1-based rank the new
 * score landed at (counted among the rows kept for that game). Callers
 * validate `name` / `score` first (cleanScoreName, isValidScore). Never
 * throws: if the score couldn't be saved the result is `{ scores: [], rank: null }`.
 */
export async function addScore(
  ctx: APIContext,
  game: Game,
  name: string,
  score: number
): Promise<{ scores: ScoreEntry[]; rank: number | null }> {
  if (!isGame(game) || !isValidScore(score)) return { scores: [], rank: null };
  try {
    const d = db(ctx);
    const [, rankRes, topRes] = await d.batch([
      d
        .prepare(`INSERT INTO scores (game, name, score, created_at) VALUES (?, ?, ?, ?)`)
        .bind(game, name, score, Date.now()),
      // The new row is the latest, so it sorts after every equal score:
      // its rank is the number of rows at or above it, itself included.
      d.prepare(`SELECT COUNT(*) AS rank FROM scores WHERE game = ? AND score >= ?`).bind(game, score),
      d.prepare(TOP_SCORES_SQL).bind(game, TOP_SCORES),
      d
        .prepare(
          `DELETE FROM scores WHERE id IN (
             SELECT id FROM scores WHERE game = ?
             ORDER BY score DESC, created_at ASC, id ASC LIMIT -1 OFFSET ?
           )`
        )
        .bind(game, SCORES_KEPT_PER_GAME),
    ]);
    const rank = (rankRes as D1Result<{ rank: number }>).results[0]?.rank ?? null;
    const scores = (topRes as D1Result<ScoreEntry>).results.map((r) => ({
      name: r.name,
      score: r.score,
    }));
    return { scores, rank };
  } catch {
    return { scores: [], rank: null };
  }
}

/* ------------------------------------------------------------------ */
/*  Score submission rate limit                                       */
/* ------------------------------------------------------------------ */

/** Scores one IP may post per UTC hour. A game takes a minute or more to
 *  play, so this only bites scripts. */
export const SCORE_POSTS_PER_IP_PER_HOUR = 20;

async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Count one score submission against the caller's IP for this hour and report
 * whether it's within the cap. Also prunes rows from earlier hours. Same
 * approach as takeVisitCreateSlot (visitor-server.ts). Fails open if the
 * `score_rate` table is unavailable — the insert that follows needs the same
 * migration, so nothing gets stored in that case anyway.
 */
export async function takeScoreSlot(ctx: APIContext): Promise<boolean> {
  const header = ctx.request.headers.get("cf-connecting-ip");
  // Cloudflare always sets the header in production. Local dev has none, and
  // one shared "unknown" bucket would lock out anyone testing the games.
  if (!header && import.meta.env.DEV) return true;
  const ip = header ?? "unknown";
  const hour = new Date().toISOString().slice(0, 13);
  try {
    const ipHash = await sha256Hex(`${hour}:${ip}`);
    const d = db(ctx);
    const [counted] = await d.batch([
      d
        .prepare(
          `INSERT INTO score_rate (hour, ip_hash, count) VALUES (?, ?, 1)
           ON CONFLICT(hour, ip_hash) DO UPDATE SET count = count + 1
           RETURNING count`
        )
        .bind(hour, ipHash),
      d.prepare(`DELETE FROM score_rate WHERE hour < ?`).bind(hour),
    ]);
    const count = (counted as D1Result<{ count: number }>).results[0]?.count ?? 1;
    return count <= SCORE_POSTS_PER_IP_PER_HOUR;
  } catch {
    return true;
  }
}
