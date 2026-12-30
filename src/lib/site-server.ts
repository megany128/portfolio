/*
 * Site settings + game leaderboards — server-side (D1, migrations/0011).
 * Read paths here never throw: a missing binding or table (fresh checkout,
 * migration not applied yet) degrades to defaults / empty lists so pages
 * still render.
 */

import type { APIContext } from "astro";
import { DEFAULT_LOCATION, type WeatherKind } from "./site";
import { keep, kept } from "./kept";
import { db } from "./visitor-server";

/* ------------------------------------------------------------------ */
/*  Location                                                          */
/* ------------------------------------------------------------------ */

export type SiteLocation = { city: string; timeZone: string };

/** The exact spot picked on the admin page: the weather is read there, whatever the city is called. */
export type SitePlace = { lat: number; lon: number; label: string };

const PLACE_LABEL_MAX = 120;

function cleanPlace(raw: unknown): SitePlace | null {
  if (!raw || typeof raw !== "object") return null;
  const { lat, lon, label } = raw as Record<string, unknown>;
  if (typeof lat !== "number" || typeof lon !== "number") return null;
  if (!(Math.abs(lat) <= 90) || !(Math.abs(lon) <= 180)) return null;
  const text = typeof label === "string" ? stripControlChars(label).replace(/\s+/g, " ").trim() : "";
  return { lat, lon, label: [...text].slice(0, PLACE_LABEL_MAX).join("") };
}

/** The picked spot, if one is saved. Never throws. */
export async function getPlace(ctx: APIContext): Promise<SitePlace | null> {
  try {
    const row = await db(ctx)
      .prepare(`SELECT value FROM settings WHERE key = 'location_place'`)
      .first<{ value: string }>();
    return row ? cleanPlace(JSON.parse(row.value)) : null;
  } catch {
    return null;
  }
}

export type PlaceMatch = SitePlace & { name: string; timeZone: string };

/** Places whose name matches, most populous first. Throws if the service cannot be reached. */
export async function searchPlaces(query: string): Promise<PlaceMatch[]> {
  const name = stripControlChars(query).replace(/\s+/g, " ").trim().slice(0, LOCATION_CITY_MAX);
  if (name.length < 2) return [];
  const url = new URL("https://geocoding-api.open-meteo.com/v1/search");
  url.searchParams.set("name", name);
  url.searchParams.set("count", "8");
  url.searchParams.set("language", "en");
  url.searchParams.set("format", "json");
  const data = (await fetchJson(url.href)) as { results?: Record<string, unknown>[] };
  const matches: PlaceMatch[] = [];
  for (const r of data.results ?? []) {
    if (typeof r.name !== "string" || !isValidTimeZone(r.timezone)) continue;
    const parts = [r.name, r.admin1, r.country].filter(
      (part, i, all): part is string => typeof part === "string" && part !== "" && all.indexOf(part) === i
    );
    const place = cleanPlace({ lat: r.latitude, lon: r.longitude, label: parts.join(", ") });
    if (place) matches.push({ ...place, name: r.name, timeZone: r.timezone });
  }
  return matches;
}

export const LOCATION_CITY_MAX = 60;
const TIME_ZONE_MAX = 64;

/* Every page with the rail shows the location and the weather, so what is
   read for them is kept (lib/kept) rather than asked of D1 on each view. */
const LOCATION_KEPT = "location";
const WEATHER_KEPT = "weather";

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
 * Pass `{ fresh: true }` to read the database now, whatever is kept (admin page).
 */
export async function getLocation(
  ctx: APIContext,
  opts: { fresh?: boolean } = {}
): Promise<SiteLocation> {
  try {
    const rows = await kept(
      ctx,
      LOCATION_KEPT,
      async () =>
        (
          await db(ctx)
            .prepare(`SELECT key, value FROM settings WHERE key IN ('location_city', 'location_tz')`)
            .all<{ key: string; value: string }>()
        ).results.map(({ key, value }) => ({ key, value })),
      opts
    );
    const stored = new Map(rows.map((r) => [r.key, r.value]));
    const city = cleanCity(stored.get("location_city"));
    const timeZone = stored.get("location_tz");
    // A city with the wrong clock is worse than the default, so it's both or neither.
    return city && isValidTimeZone(timeZone) ? { city, timeZone } : { ...DEFAULT_LOCATION };
  } catch {
    return { ...DEFAULT_LOCATION };
  }
}

/* ------------------------------------------------------------------ */
/*  Weather                                                           */
/* ------------------------------------------------------------------ */

/** One reading, kept in `settings` under the key `weather`. */
type WeatherRow = {
  city: string;
  tz: string;
  lat: number;
  lon: number;
  code: number;
  day: boolean;
  /** When it was read, Unix epoch milliseconds. */
  at: number;
};

/** A reading is shown as it is for this long, then refreshed behind the page. */
const WEATHER_FRESH_MS = 30 * 60_000;
/** Past this it says nothing about the sky any more, and is not shown. */
const WEATHER_STALE_MS = 3 * 60 * 60_000;
/** One isolate asks the weather service at most this often, whatever happens. */
const WEATHER_RETRY_MS = 5 * 60_000;
const WEATHER_TIMEOUT_MS = 4000;

let weatherAsked = 0;

/** A stored reading, or null when there is none or it is not one. */
function parseWeather(json: string | null): WeatherRow | null {
  try {
    const row: unknown = json ? JSON.parse(json) : null;
    return isWeatherRow(row) ? row : null;
  } catch {
    return null;
  }
}

/** WMO weather code to one of the seven icons. */
function weatherKind(code: number, day: boolean): WeatherKind {
  if (code >= 95) return "storm";
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return "snow";
  if (code >= 51) return "rain";
  if (code === 45 || code === 48) return "fog";
  if (code >= 2) return "cloud";
  return day ? "sun" : "moon";
}

function isWeatherRow(v: unknown): v is WeatherRow {
  if (!v || typeof v !== "object") return false;
  const r = v as Record<string, unknown>;
  return (
    typeof r.city === "string" &&
    typeof r.tz === "string" &&
    [r.lat, r.lon, r.code, r.at].every((n) => typeof n === "number" && Number.isFinite(n)) &&
    typeof r.day === "boolean"
  );
}

async function fetchJson(url: string): Promise<unknown> {
  const res = await fetch(url, { signal: AbortSignal.timeout(WEATHER_TIMEOUT_MS) });
  if (!res.ok) throw new Error(`weather: ${res.status}`);
  return res.json();
}

/** Where a city is. The time zone picks between places that share a name. */
async function locate(location: SiteLocation): Promise<{ lat: number; lon: number } | null> {
  const url = new URL("https://geocoding-api.open-meteo.com/v1/search");
  url.searchParams.set("name", location.city);
  url.searchParams.set("count", "10");
  url.searchParams.set("format", "json");
  const data = (await fetchJson(url.href)) as {
    results?: { latitude?: unknown; longitude?: unknown; timezone?: unknown }[];
  };
  const places = (data.results ?? []).filter(
    (p) => typeof p.latitude === "number" && typeof p.longitude === "number"
  );
  const place = places.find((p) => p.timezone === location.timeZone) ?? null;
  return place ? { lat: place.latitude as number, lon: place.longitude as number } : null;
}

/** Ask for the weather now and keep the answer. Never throws. */
async function refreshWeather(
  ctx: APIContext,
  location: SiteLocation,
  last: WeatherRow | null
): Promise<void> {
  try {
    const known = last && last.city === location.city && last.tz === location.timeZone;
    const at = known
      ? { lat: last.lat, lon: last.lon }
      : ((await getPlace(ctx)) ?? (await locate(location)));
    if (!at) return;
    const url = new URL("https://api.open-meteo.com/v1/forecast");
    url.searchParams.set("latitude", at.lat.toFixed(2));
    url.searchParams.set("longitude", at.lon.toFixed(2));
    url.searchParams.set("current", "weather_code,is_day");
    const data = (await fetchJson(url.href)) as {
      current?: { weather_code?: unknown; is_day?: unknown };
    };
    const code = data.current?.weather_code;
    if (typeof code !== "number" || !Number.isFinite(code)) return;
    const row: WeatherRow = {
      city: location.city,
      tz: location.timeZone,
      lat: at.lat,
      lon: at.lon,
      code,
      day: data.current?.is_day !== 0,
      at: Date.now(),
    };
    await db(ctx)
      .prepare(
        `INSERT INTO settings (key, value, updated_at) VALUES ('weather', ?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
      )
      .bind(JSON.stringify(row), row.at)
      .run();
    keep(ctx, WEATHER_KEPT, JSON.stringify(row));
  } catch {
    /* No weather this time: the clock shows without it. */
  }
}

/**
 * The weather where Megan is, or null when there is no recent reading. Never
 * throws and never waits on the weather service: a page is given the last
 * reading, and an old one is refreshed after the response has gone out.
 */
export async function getWeather(
  ctx: APIContext,
  location: SiteLocation
): Promise<WeatherKind | null> {
  const now = Date.now();
  let row: WeatherRow | null;
  try {
    row = parseWeather(
      await kept(
        ctx,
        WEATHER_KEPT,
        async () =>
          (await db(ctx).prepare(`SELECT value FROM settings WHERE key = 'weather'`).first<{ value: string }>())
            ?.value ?? null,
        {
          // A kept reading too old to show may have been replaced since: look before showing nothing.
          usable: (json) => now - (parseWeather(json)?.at ?? 0) <= WEATHER_STALE_MS,
        }
      )
    );
  } catch {
    return null;
  }
  const here = row && row.city === location.city && row.tz === location.timeZone ? row : null;
  const age = here ? now - here.at : Infinity;

  if (age > WEATHER_FRESH_MS && now - weatherAsked > WEATHER_RETRY_MS) {
    weatherAsked = now;
    const work = refreshWeather(ctx, location, row);
    const cf = (ctx.locals as { cfContext?: { waitUntil?: (p: Promise<unknown>) => void } }).cfContext;
    if (cf?.waitUntil) cf.waitUntil(work);
  }
  return here && age <= WEATHER_STALE_MS ? weatherKind(here.code, here.day) : null;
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
  timeZone: string,
  place?: unknown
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
  const spot = cleanPlace(place);
  await d.batch([
    d.prepare(upsert).bind("location_city", cleanedCity, now),
    d.prepare(upsert).bind("location_tz", tz, now),
    spot
      ? d.prepare(upsert).bind("location_place", JSON.stringify(spot), now)
      : d.prepare(`DELETE FROM settings WHERE key = ?`).bind("location_place"),
    // The last reading belongs to the place before this one.
    d.prepare(`DELETE FROM settings WHERE key = ?`).bind("weather"),
  ]);
  weatherAsked = 0;
  keep(ctx, LOCATION_KEPT, [
    { key: "location_city", value: cleanedCity },
    { key: "location_tz", value: tz },
  ]);
  keep(ctx, WEATHER_KEPT, null);

  const location: SiteLocation = { city: cleanedCity, timeZone: tz };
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

const PLAYER_COOKIE = "mp_pid";
const PLAYER_COOKIE_SECONDS = 60 * 60 * 24 * 365;
const PLAYER_ID = /^[0-9a-f-]{36}$/;

/** The id of the browser saving a score: read from its cookie, or made now and
 *  kept there for a year. It is what makes a second save the same person's. */
export function playerId(ctx: APIContext): string {
  const known = ctx.cookies.get(PLAYER_COOKIE)?.value;
  const id = known && PLAYER_ID.test(known) ? known : crypto.randomUUID();
  ctx.cookies.set(PLAYER_COOKIE, id, {
    path: "/",
    maxAge: PLAYER_COOKIE_SECONDS,
    sameSite: "lax",
    httpOnly: true,
    secure: import.meta.env.PROD,
  });
  return id;
}

type ScoreResult = { scores: ScoreEntry[]; rank: number | null; best: number | null };

/** A person's one entry, and how many entries stand at or above it (itself included). */
const OWN_SCORE_SQL = `SELECT me.name AS name, me.score AS best,
                              (SELECT COUNT(*) FROM scores s
                                WHERE s.game = me.game
                                  AND (s.score > me.score
                                    OR (s.score = me.score AND s.created_at < me.created_at)
                                    OR (s.score = me.score AND s.created_at = me.created_at AND s.id <= me.id))) AS rank
                         FROM scores me WHERE me.game = ? AND me.player = ?`;

export type OwnScore = { name: string; score: number; rank: number };

/** The entry this browser already has for a game, if it has saved one. Reads the
 *  cookie without setting it. Never throws: no cookie, no entry or no table is null. */
export async function ownScore(ctx: APIContext, game: Game): Promise<OwnScore | null> {
  const player = ctx.cookies.get(PLAYER_COOKIE)?.value;
  if (!isGame(game) || !player || !PLAYER_ID.test(player)) return null;
  try {
    const row = await db(ctx)
      .prepare(OWN_SCORE_SQL)
      .bind(game, player)
      .first<{ name: string; best: number; rank: number }>();
    return row ? { name: row.name, score: row.best, rank: row.rank } : null;
  } catch {
    return null;
  }
}

const PRUNE_SCORES_SQL = `DELETE FROM scores WHERE id IN (
                            SELECT id FROM scores WHERE game = ?
                            ORDER BY score DESC, created_at ASC, id ASC LIMIT -1 OFFSET ?
                          )`;

/**
 * Record a score and return the top list, the 1-based rank of this person's
 * entry and the score it holds. A person (a browser, by `player`) has one entry
 * per game: saving again keeps their best score, under the name they gave last.
 * Callers validate `name` / `score` first (cleanScoreName, isValidScore). Never
 * throws: if the score couldn't be saved the result has `rank: null`.
 */
export async function addScore(
  ctx: APIContext,
  game: Game,
  name: string,
  score: number,
  player: string
): Promise<ScoreResult> {
  if (!isGame(game) || !isValidScore(score)) return { scores: [], rank: null, best: null };
  try {
    const d = db(ctx);
    const [, mineRes, topRes] = await d.batch([
      // A better score takes its own time, so it sorts after equal scores already there.
      d
        .prepare(
          `INSERT INTO scores (game, name, score, created_at, player) VALUES (?, ?, ?, ?, ?)
           ON CONFLICT (game, player) WHERE player IS NOT NULL DO UPDATE SET
             name = excluded.name,
             created_at = CASE WHEN excluded.score > scores.score THEN excluded.created_at ELSE scores.created_at END,
             score = MAX(scores.score, excluded.score)`
        )
        .bind(game, name, score, Date.now(), player),
      d.prepare(OWN_SCORE_SQL).bind(game, player),
      d.prepare(TOP_SCORES_SQL).bind(game, TOP_SCORES),
      d.prepare(PRUNE_SCORES_SQL).bind(game, SCORES_KEPT_PER_GAME),
    ]);
    const mine = (mineRes as D1Result<{ best: number; rank: number }>).results[0];
    const scores = (topRes as D1Result<ScoreEntry>).results.map((r) => ({
      name: r.name,
      score: r.score,
    }));
    return { scores, rank: mine?.rank ?? null, best: mine?.best ?? null };
  } catch {
    // A database from before migration 0015 has no `player`: every save is a new row there.
    return addScoreRow(ctx, game, name, score);
  }
}

async function addScoreRow(ctx: APIContext, game: Game, name: string, score: number): Promise<ScoreResult> {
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
      d.prepare(PRUNE_SCORES_SQL).bind(game, SCORES_KEPT_PER_GAME),
    ]);
    const rank = (rankRes as D1Result<{ rank: number }>).results[0]?.rank ?? null;
    const scores = (topRes as D1Result<ScoreEntry>).results.map((r) => ({
      name: r.name,
      score: r.score,
    }));
    return { scores, rank, best: rank === null ? null : score };
  } catch {
    return { scores: [], rank: null, best: null };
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
  return takeSlot(ctx, "", SCORE_POSTS_PER_IP_PER_HOUR);
}

/** Poke posts one IP may make per UTC hour. The pet sends pokes in batches of
 *  up to 20, a few seconds apart, so this only bites scripts. */
export const POKE_POSTS_PER_IP_PER_HOUR = 120;

/**
 * The same count for posts to the pet's poke counter. It shares the
 * `score_rate` table: the bucket's name is part of the hash, so the two
 * counts never meet.
 */
export async function takePokeSlot(ctx: APIContext): Promise<boolean> {
  return takeSlot(ctx, "pokes:", POKE_POSTS_PER_IP_PER_HOUR);
}

/** Sticker Club card saves one IP may make per UTC hour. The page saves a
 *  few seconds after the last change, so a long drawing session is a few dozen. */
export const CARD_SAVES_PER_IP_PER_HOUR = 240;
/** New Sticker Club cards one IP may start per UTC hour. */
export const CARD_STARTS_PER_IP_PER_HOUR = 10;

/** The same count for Sticker Club cards: every save, and each new card. */
export async function takeCardSlot(ctx: APIContext, kind: "save" | "start"): Promise<boolean> {
  return kind === "save"
    ? takeSlot(ctx, "card-save:", CARD_SAVES_PER_IP_PER_HOUR)
    : takeSlot(ctx, "card-start:", CARD_STARTS_PER_IP_PER_HOUR);
}

/** Tally posts one IP may make per UTC hour. A browser sends a handful in its
 *  whole life (src/lib/club-tally.ts), so this leaves room for a shared address. */
export const TALLY_POSTS_PER_IP_PER_HOUR = 60;

/** The same count for posts to the Sticker Club tally. */
export async function takeTallySlot(ctx: APIContext): Promise<boolean> {
  return takeSlot(ctx, "tally:", TALLY_POSTS_PER_IP_PER_HOUR);
}

async function takeSlot(ctx: APIContext, bucket: string, cap: number): Promise<boolean> {
  const header = ctx.request.headers.get("cf-connecting-ip");
  // Cloudflare always sets the header in production. Local dev has none, and
  // one shared "unknown" bucket would lock out anyone testing the games.
  if (!header && import.meta.env.DEV) return true;
  const ip = header ?? "unknown";
  const hour = new Date().toISOString().slice(0, 13);
  try {
    const ipHash = await sha256Hex(`${bucket}${hour}:${ip}`);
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
    return count <= cap;
  } catch {
    return true;
  }
}
