/*
  What the games share: only one of them (or its results panel) is ever
  active, and whatever is active can be told to quit, which is how Escape and
  page navigation clean up.
*/
import type { PetApi } from "../../lib/pet-api";
import { tally } from "../../lib/club-tally";

export type GameId = "invaders" | "pong" | "maze";

export const GAME_NAMES: Record<GameId, string> = {
  invaders: "Sprout invaders",
  pong: "Sprout pong",
  maze: "404",
};

let active: { id: GameId; quit: () => void } | null = null;

/** Take the stage. False when a game or its results panel is already up. */
export function claim(id: GameId, quit: () => void): boolean {
  if (active) return false;
  active = { id, quit };
  return true;
}

const begun = new Set<GameId>();

/** Counts that this browser started a game, whether or not it goes on to win the sticker. */
export function played(id: GameId) {
  if (begun.has(id)) return;
  begun.add(id);
  tally([`played-${id}`]);
}

/** Swap what quitting means as a game moves from playing to its results. */
export function setQuit(id: GameId, quit: () => void) {
  if (active?.id === id) active.quit = quit;
}

export function release(id: GameId) {
  if (active?.id === id) active = null;
}

/** Stop whatever is running. Safe to call when nothing is. */
export function quitActive() {
  active?.quit();
}

/** The pet, if it has loaded. Games work without him, just with nobody on stage. */
export function pet(): PetApi | undefined {
  return window.pet;
}

export function reducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** A design token's computed value, for the canvas. */
export function token(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

/** Tells the pet (and anyone else) that a game ended with this score. */
export function announceGameOver(game: GameId, score: number) {
  document.dispatchEvent(new CustomEvent("pet:game-over", { detail: { game, score } }));
}
