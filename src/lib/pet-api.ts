/*
  The contract between the pet and the two games.
  The pet (src/components/site/Pet.astro) owns the sprite, its bubble and all
  pointer handling, and publishes this API on `window.pet`. The games
  (src/scripts/games/*) never touch the pet's DOM; they drive it through here.
*/

import type { HatId } from "./club";

/** `roam` is the pet's normal life. The others hand control to a game. */
export type PetMode = "roam" | "invaders" | "trivia";

export interface PetApi {
  /** The pet's box in viewport coordinates. */
  rect(): DOMRect;
  /** Show a line in the bubble. `ms` defaults to a length-based duration. */
  say(text: string, ms?: number): void;
  /**
   * `invaders`: he does not move himself. He is carried with the pointer (or
   * pushed with the left/right arrow keys) and drops when let go.
   * `trivia`: no gravity, no dragging; the game places him with moveTo() and stand().
   * `roam`: back to normal; the pet falls to the nearest floor and walks on.
   */
  setMode(mode: PetMode): void;
  mode(): PetMode;
  /** Glide to a viewport position (the pet's bottom-centre). Resolves on arrival. */
  moveTo(x: number, y: number, ms?: number): Promise<void>;
  /**
   * In a game: stand him at a viewport position (his bottom-centre) at once.
   * `dir` is the way he is walking: -1 left, 1 right, 0 standing still.
   */
  stand(x: number, y: number, dir?: -1 | 0 | 1): void;
  /** Eyes: "dizzy" spins them, "happy" and "sad" are brief reactions. */
  face(expression: "normal" | "dizzy" | "happy" | "sad"): void;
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
    /** A game finished and handed the pet back. */
    "pet:game-over": CustomEvent<{ game: "invaders" | "trivia"; score: number }>;
  }
}

export {};
