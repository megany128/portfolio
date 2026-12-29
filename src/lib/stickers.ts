/** The four hidden stickers, in the order their slots appear on a card. */
export const STICKERS = [
  {
    id: "pet",
    name: "The pet",
    /** How it is earned. */
    how: "Drag the pet out of the footer onto the page.",
    hint: "Someone in the footer wants out.",
    art: "/images/stickers-club/pet.svg",
  },
  {
    id: "invaders",
    name: "The invaders",
    how: "Shake the pet until he's dizzy, then fend off the spaceships.",
    hint: "Shake him up and see what falls from the sky.",
    art: "/images/stickers-club/rocket.svg",
  },
  {
    id: "pong",
    name: "The ping pong",
    how: "Fling the pet at the side of the screen and win a game of ping pong.",
    hint: "He bounces. Try throwing him at the side of the screen.",
    art: "/images/stickers-club/pong.svg",
  },
  {
    id: "maze",
    name: "The 404",
    how: "Find a page that doesn't exist, and take the pet through the dark to the sticker.",
    hint: "Not every address leads somewhere. Try one that doesn't.",
    art: "/images/stickers-club/lost.svg",
  },
] as const;

export type StickerId = (typeof STICKERS)[number]["id"];
export const STICKER_IDS = STICKERS.map((s) => s.id) as StickerId[];
