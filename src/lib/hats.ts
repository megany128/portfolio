/*
  The pet's hats. Each is drawn in its own box whose width is his head and
  whose bottom edge rests on the top of it; brims and leaves may reach past
  the sides. `fill` names a colour from Hat.astro, so a hat can be recoloured
  where its own colour would vanish (pink on the pink footer).
*/
/**
 * Hats the pet can wear. `secret` hats do not count towards the hats sticker.
 * `page` names where the hat lies waiting (its HatSpot), for the admin's counts.
 */
export const HATS = [
  { id: "sprout", name: "Sprout", secret: false, page: "Home" },
  { id: "party", name: "Party hat", secret: false, page: "Case studies" },
  { id: "bucket", name: "Yellow hat", secret: false, page: "About" },
  { id: "wizard", name: "Wizard hat", secret: true, page: "Design system, Colour" },
] as const;
export type HatId = (typeof HATS)[number]["id"];
export const HAT_IDS = HATS.map((h) => h.id) as HatId[];

export type HatFill = "yellow" | "leaf" | "stem" | "pink" | "teal" | "ink" | "detail";

export type HatShape =
  | { is: "rect"; x: number; y: number; w: number; h: number; r?: number; fill: HatFill }
  | { is: "ellipse"; cx: number; cy: number; rx: number; ry: number; turn?: number; fill: HatFill }
  | { is: "circle"; cx: number; cy: number; r: number; fill: HatFill }
  | { is: "poly"; points: string; fill: HatFill };

export interface HatArt {
  /** Height above his head, where his head is HAT_UNITS wide. */
  h: number;
  /** min-x, min-y, width, height of the drawing. */
  box: readonly [number, number, number, number];
  /** Square pixels, like the pet, rather than smooth edges. */
  crisp?: boolean;
  shapes: readonly HatShape[];
}

/** Width of the pet's head in the units `h` is measured in. */
export const HAT_UNITS = 30;

/** The first three are drawn on a head 36 wide that starts at x 4, y 6. */
const tall = (top: number): Pick<HatArt, "h" | "box"> => ({
  h: ((6 - top) * HAT_UNITS) / 36,
  box: [4, top, 36, 6 - top],
});

const block = (fill: HatFill, x: number, y: number, w: number, h: number): HatShape => ({ is: "rect", x, y, w, h, fill });

export const HAT_ART: Record<HatId, HatArt> = {
  sprout: {
    ...tall(-11),
    shapes: [
      { is: "rect", x: 21.2, y: -6, w: 1.6, h: 12, fill: "stem" },
      { is: "ellipse", cx: 17, cy: -7, rx: 5, ry: 2.8, turn: 28, fill: "leaf" },
      { is: "ellipse", cx: 27, cy: -7, rx: 5, ry: 2.8, turn: -28, fill: "leaf" },
    ],
  },
  party: {
    ...tall(-10),
    shapes: [
      { is: "poly", points: "22.5,-8 14,4 31,4", fill: "pink" },
      { is: "rect", x: 14, y: 4, w: 17, h: 2, r: 1, fill: "pink" },
      { is: "circle", cx: 22.5, cy: -8, r: 2, fill: "teal" },
    ],
  },
  bucket: {
    ...tall(-7),
    shapes: [
      { is: "rect", x: 10, y: -7, w: 24, h: 10, r: 3, fill: "yellow" },
      { is: "rect", x: -1, y: 0, w: 46, h: 6, r: 3, fill: "yellow" },
    ],
  },
  wizard: {
    h: 30,
    box: [0, 0, 30, 30],
    crisp: true,
    shapes: [
      block("ink", 23, 0, 6, 3),
      block("ink", 17, 3, 10, 4),
      block("ink", 13, 7, 11, 4),
      block("ink", 9, 11, 14, 5),
      block("ink", 6, 16, 18, 5),
      block("ink", 3, 21, 24, 6),
      block("ink", -5, 27, 40, 3),
      block("detail", 3, 23, 24, 2),
      block("detail", 13, 13, 2, 6),
      block("detail", 11, 15, 6, 2),
      block("detail", 19, 8, 2, 2),
      block("detail", 20, 18, 2, 2),
    ],
  },
};
