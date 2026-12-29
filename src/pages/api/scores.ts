import type { APIContext } from "astro";
import { containsProfanity } from "../../lib/profanity";
import {
  addScore,
  cleanScoreName,
  isGame,
  isValidScore,
  takeScoreSlot,
  topScores,
} from "../../lib/site-server";

export const prerender = false;

/** A valid body is ~80 bytes; anything much larger isn't a score. */
const MAX_BODY_CHARS = 1024;

function json(data: unknown, status = 200): Response {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

function text(message: string, status: number): Response {
  return new Response(message, { status, headers: { "Cache-Control": "no-store" } });
}

/** GET ?game=invaders|trivia → { scores: [{ name, score }] } (top 10). */
export async function GET(ctx: APIContext) {
  const game = ctx.url.searchParams.get("game");
  if (!isGame(game)) return text("Invalid game", 400);
  return json({ scores: await topScores(ctx, game) });
}

/** POST { game, name, score } → { scores, rank }. */
export async function POST(ctx: APIContext) {
  let body: unknown;
  try {
    const raw = await ctx.request.text();
    if (raw.length > MAX_BODY_CHARS) return text("Body too large", 413);
    body = JSON.parse(raw);
  } catch {
    return text("Invalid JSON", 400);
  }
  if (typeof body !== "object" || body === null) {
    return text("Body must be an object", 400);
  }

  const { game, name, score } = body as { game?: unknown; name?: unknown; score?: unknown };
  if (!isGame(game)) return text("Invalid game", 400);
  const cleanName = cleanScoreName(name);
  if (!cleanName) return text("Invalid name", 400);
  // Names are shown to everyone, same filter as visitor cards.
  if (containsProfanity(cleanName)) return text("Please choose a different name", 400);
  if (!isValidScore(score)) return text("Invalid score", 400);

  if (!(await takeScoreSlot(ctx))) {
    return text("Too many scores from this network — try again in an hour", 429);
  }

  return json(await addScore(ctx, game, cleanName, score));
}
