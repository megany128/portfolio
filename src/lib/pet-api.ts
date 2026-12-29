/*
  The contract between the pet and the games.
  The pet (src/components/site/Pet.astro) owns the sprite, its bubble and all
  pointer handling, and publishes this API on `window.pet`. The games
  (src/scripts/games/*) never touch the pet's DOM; they drive it through here.
*/

import type { HatId } from "./club";

/** `roam` is the pet's normal life. The others hand control to a game. */
export type PetMode = "roam" | "invaders" | "pong" | "maze" | "carry";

export interface PetApi {
  /** The pet's box in viewport coordinates. */
  rect(): DOMRect;
  /** Show a line in the bubble. `ms` defaults to a length-based duration. */
  say(text: string, ms?: number): void;
  /**
   * `invaders`: he does not move himself. He is carried with the pointer (or
   * pushed with the left/right arrow keys) and drops when let go.
   * `pong`: he is the ball. Legs and hat tucked in, held against the screen,
   * untouchable; the game places him every frame with ball().
   * `maze`: held against the screen, untouchable and above the maze; the game
   * walks him about with stand(). (He is drawn paper-on-ink on the 404 page,
   * whatever he is doing there.)
   * `carry`: he is bringing something to a page: held against the screen and
   * untouchable, walked about with stand(). If he arrives on the Sticker Club
   * still holding a picture he waits off the left of the screen in this mode.
   * `roam`: back to normal; the pet falls to the nearest floor and walks on.
   */
  setMode(mode: PetMode): void;
  mode(): PetMode;
  /** Glide to a viewport position (the pet's bottom-centre). Resolves on arrival. */
  moveTo(x: number, y: number, ms?: number): Promise<void>;
  /**
   * In a game: stand him at a viewport position (his bottom-centre) at once.
   * `dir` is the way he is walking: -1 left, 1 right, 0 standing still.
   * `run` quickens his step while he walks.
   */
  stand(x: number, y: number, dir?: -1 | 0 | 1, run?: boolean): void;
  /**
   * In `pong` only: put the centre of his body (a square, `rect().width` on a
   * side) at a viewport position, turned by `deg` degrees.
   */
  ball(cx: number, cy: number, deg: number): void;
  /** Eyes: "dizzy" spins them, "happy" and "sad" are brief reactions. */
  face(expression: "normal" | "dizzy" | "happy" | "sad"): void;
  /**
   * Hold a picture over his head (a sticker he has found), in any mode. `null`
   * puts it down and returns where on screen it was, or null if he held nothing.
   * Going back to `roam` puts it down too.
   */
  carry(src: string | null): DOMRect | null;
}

declare global {
  interface Window {
    pet?: PetApi;
  }
  interface DocumentEventMap {
    /** The pet was shaken until dizzy. The invaders game starts on this. */
    "pet:shaken": CustomEvent<void>;
    /** The pet was dropped on a `[data-pet-drop]` element. `zone` is that attribute's value. */
    "pet:drop": CustomEvent<{ zone: string; target: HTMLElement }>;
    /** A hat on the page was clicked. The pet flies it over from `from` and collects it. */
    "pet:hat": CustomEvent<{ hat: HatId; from: HTMLElement }>;
    /** A page moved or changed one of his perches; he reads the floors again. */
    "pet:layout": CustomEvent<void>;
    /**
     * The pet was thrown hard into the left or right edge of the screen. `y` is
     * the viewport height of his middle when he hit. Sprout pong starts on this.
     */
    "pet:walled": CustomEvent<{ side: "left" | "right"; y: number; speed: number; vy: number }>;
    /** A game finished and handed the pet back. */
    "pet:game-over": CustomEvent<{ game: "invaders" | "pong" | "maze"; score: number }>;
  }
}

export {};
