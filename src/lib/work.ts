import type { Ground } from "./grounds";

/** The Work grid, in order. Images are added as they are supplied. */
/** What the Work grid can be narrowed to. */
export const KINDS = { internship: "Internships/Contract", side: "Side projects" } as const;
export type Kind = keyof typeof KINDS;

export interface Project {
  title: string;
  kind: Kind;
  /** Shown after the title on hover: " / metric". */
  meta?: string;
  href?: string;
  external?: boolean;
  image?: string;
  /** A short silent loop for the tile; `image` is its poster. */
  video?: TileVideo;
  /** The painted ground the tile sits on. It shows once the tile has a `frame`. */
  ground?: Ground;
  /** How the UI sits on the ground; `image` and `video` are then the UI alone. */
  frame?: TileFrame;
  /** Pixel size of that image or clip. */
  size?: [number, number];
  /** Colours of a soft light that turns slowly behind the picture, in order round the circle. */
  glow?: string[];
  /** For a card that grows with its clip: [seconds, share of its height showing]. */
  reveal?: [number, number][];
}

/**
 * window: inset from the top left, running off the right and bottom.
 * window-side: inset from the left with the same room above and below, running off the right.
 * phone: standing, outline drawn in CSS, running off the bottom.
 * phone-low: the same, its top a fifth of the way down.
 * card: centred.
 * mark: a logo, small, in the middle.
 */
export type TileFrame = "window" | "window-side" | "phone" | "phone-low" | "card" | "mark";

/** A base path ("/images/x" → x.webm + x.mp4) or the files themselves. */
export type TileVideo = string | { mp4: string; webm?: string };

export const PROJECTS: Project[] = [
  {
    title: "GCal Wrapped",
    kind: "side",
    meta: "14M+ hours analyzed",
    href: "/work/gcal-wrapped",
    image: "/images/work/tiles/variants/gcal-wrapped-r2b.webp",
    video: "/images/work/tiles/variants/gcal-wrapped-r2b",
    ground: "lilac",
    frame: "phone-low",
    size: [540, 858],
  },
  {
    title: "Splunk",
    kind: "internship",
    meta: "95% faster resolution",
    href: "/work/splunk",
    image: "/images/work/tiles/variants/splunk-r2.webp",
    video: "/images/work/tiles/variants/splunk-r2",
    ground: "rose",
    frame: "window-side",
    size: [970, 642],
  },
  {
    title: "Lingofable",
    kind: "side",
    meta: "1K+ stories read",
    href: "/work/lingofable",
    image: "/images/work/tiles/variants/lingofable-r3-progress.webp",
    video: { mp4: "/images/work/tiles/variants/lingofable-r3-progress.mp4" },
    ground: "sage",
    frame: "phone",
    size: [624, 1352],
  },
  {
    title: "Skloňuj",
    kind: "side",
    meta: "350K+ drills completed",
    href: "https://sklonuj.com",
    external: true,
    image: "/images/work/tiles/variants/sklonuj-r3.webp",
    video: "/images/work/tiles/variants/sklonuj-r3",
    ground: "mist",
    frame: "card",
    size: [640, 640],
    /* The drill card is 213.6 of 479 tall until the answer lands. */
    reveal: [
      [0, 213.6 / 479],
      [1.17, 1],
      [4.07, 213.6 / 479],
    ],
  },
  /* Not written up yet: no page to go to. */
  {
    title: "Google",
    kind: "internship",
    meta: "Coming soon",
    image: "/images/work/tiles/google-mark.svg",
    ground: "night",
    frame: "mark",
    size: [268.1522, 273.8827],
    /* The logo's own four colours. */
    glow: ["#4285f4", "#34a853", "#fbbc05", "#ea4335"],
  },
  {
    title: "RxPost",
    kind: "internship",
    meta: "Coming soon",
    image: "/images/work/tiles/rxpost.webp",
    video: { mp4: "/images/work/tiles/rxpost.mp4" },
    ground: "sand",
    frame: "window",
    size: [1480, 1280],
  },
];
