import { HAT_IDS } from "./hats";

/**
 * The four hidden stickers, in the order their slots appear on a card, which is
 * also the order hints are given in: the first one a visitor has not found is
 * the one "Give me a hint" is about. Each builds on the one before: get him
 * out, throw him, shake him, then the one that has nothing to do with him.
 * The hint for each is with the words Megan can change (pet-lines:
 * sticker-hint-<id>).
 */
export const STICKERS = [
  {
    id: "pet",
    name: "The pet",
    /** How it is earned. */
    how: "Drag the pet out of his box onto the page.",
    art: "/images/stickers-club/pet.svg",
  },
  {
    id: "pong",
    name: "The sprout pong",
    how: "Fling the pet at the side of the screen and win a game of sprout pong.",
    art: "/images/stickers-club/pong.svg",
  },
  {
    id: "invaders",
    name: "The sprout invaders",
    how: "Shake the pet until he's dizzy, then fend off the spaceships.",
    art: "/images/stickers-club/rocket.svg",
  },
  {
    id: "maze",
    name: "The 404",
    how: "Find a page that doesn't exist, and take the pet through the dark to the sticker.",
    art: "/images/stickers-club/lost.svg",
  },
] as const;

export type StickerId = (typeof STICKERS)[number]["id"];
export const STICKER_IDS = STICKERS.map((s) => s.id) as StickerId[];

/** The stickers that are won in a game: every one but the pet's own. */
export const GAME_IDS = ["pong", "invaders", "maze"] as const satisfies readonly StickerId[];

/**
 * What is counted across all visitors, once for each browser: that it came,
 * each sticker it found, each game it started (pong and invaders when they open,
 * the maze when he is first walked), each hat it collected, the party switch it earned
 * (every sticker), and the party turned on for the first time. Sent by club-tally.ts, kept in
 * `counters` as club2_<name>, read on the admin Counts page.
 */
export const TALLY_EVENTS = [
  "visited",
  ...STICKER_IDS.map((id) => `found-${id}` as const),
  ...GAME_IDS.map((id) => `played-${id}` as const),
  ...HAT_IDS.map((id) => `hat-${id}` as const),
  "party-unlocked",
  "party-on",
] as const;
export type TallyEvent = (typeof TALLY_EVENTS)[number];

/**
 * Which count the tally is on: the second, begun when the games' starts were added. A
 * browser says which count it is telling and the server takes only this one, so a page
 * left open from before the count began again adds nothing to it.
 */
export const TALLY_COUNT = 2;
