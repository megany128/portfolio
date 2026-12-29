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
    id: "hats",
    name: "The hats",
    how: "Find the pet's missing hats around the site.",
    hint: "He's lost his hats. They're lying around somewhere.",
    art: "/images/stickers-club/hat.svg",
  },
  {
    id: "invaders",
    name: "The invaders",
    how: "Shake the pet until he's dizzy, then fend off the spaceships.",
    hint: "Shake him up and see what falls from the sky.",
    art: "/images/stickers-club/rocket.svg",
  },
  {
    id: "trivia",
    name: "The trivia",
    how: "Drop the pet on the fifth photo's caption on About and get three right.",
    hint: "The fifth photo on About has room for a visitor.",
    art: "/images/stickers-club/trivia.svg",
  },
] as const;

export type StickerId = (typeof STICKERS)[number]["id"];
export const STICKER_IDS = STICKERS.map((s) => s.id) as StickerId[];
