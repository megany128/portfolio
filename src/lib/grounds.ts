/*
  Grounds — the soft, brushed backdrops that Work tiles and case-study
  figures sit on. Each is a painted image (scripts/grounds.mjs writes
  public/images/grounds/<name>.webp) with fine grain laid over it in CSS.
  Put `data-ground="<name>"` on an element to give it one (src/styles/global.css).
*/
export const GROUNDS = ["mist", "rose", "sage", "sand", "lilac", "paper", "night"] as const;
export type Ground = (typeof GROUNDS)[number];

export const GROUND_LABELS: Record<Ground, string> = {
  mist: "Mist",
  rose: "Rose",
  sage: "Sage",
  sand: "Sand",
  lilac: "Lilac",
  paper: "Paper",
  night: "Night",
};

export const isGround = (value: unknown): value is Ground =>
  typeof value === "string" && (GROUNDS as readonly string[]).includes(value);

export const groundImage = (ground: Ground): string => `/images/grounds/${ground}.webp`;

/** The ground a panel gets from its accent when none is chosen for it. */
export const TONE_GROUNDS = { pink: "rose", teal: "mist", green: "sage", orange: "sand" } as const satisfies Record<
  string,
  Ground
>;
export const groundOfTone = (tone: keyof typeof TONE_GROUNDS): Ground => TONE_GROUNDS[tone];
