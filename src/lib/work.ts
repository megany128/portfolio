import type { Ground } from "./grounds";

/** The Work grid, in order. Images are added as they are supplied. */
/** What the Work grid can be narrowed to. */
export const KINDS = { internship: "Internships/Contract", side: "Side projects" } as const;
export type Kind = keyof typeof KINDS;

/** A project's picture: the UI, the ground it sits on and how it sits there. */
export interface TileArt {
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
  /** Two more screens for a banner: smaller phones standing lower, left and right of the
   *  first. They are stills: only the first phone moves. */
  sides?: [TileScreen, TileScreen];
}

/** One still screen and its pixel size. */
export interface TileScreen {
  image: string;
  size: [number, number];
}

export interface Project extends TileArt {
  title: string;
  kind: Kind;
  /** Shown after the title on hover: " / metric". */
  meta?: string;
  href?: string;
  external?: boolean;
  /** The picture for the case study's banner, where it is not the tile's. */
  banner?: TileArt;
}

/**
 * window: inset from the top left, running off the right and bottom.
 * window-side: inset from the left with the same room above and below, running off the right.
 * phone: standing, outline drawn in CSS, running off the bottom.
 * phone-low: the same, its top a fifth of the way down.
 * phone-whole: the whole phone, in the middle, with room all round.
 * card: centred.
 * mark: a logo, small, in the middle.
 * fill: the whole tile. The clip is a scene with its ground painted in, not one piece of UI.
 */
export type TileFrame = "window" | "window-side" | "phone" | "phone-low" | "phone-whole" | "card" | "mark" | "fill";

/** A base path ("/images/x" → x.webm + x.mp4) or the files themselves. */
export type TileVideo = string | { mp4: string; webm?: string };

export const PROJECTS: Project[] = [
  {
    title: "Lingofable",
    kind: "side",
    meta: "1.3K+ stories read",
    href: "/work/lingofable",
    image: "/images/work/tiles/variants/lingofable-r4-motion2.webp",
    video: { mp4: "/images/work/tiles/variants/lingofable-r4-motion2.mp4" },
    ground: "sage",
    frame: "fill",
    size: [760, 720],
    banner: {
      image: "/images/work/tiles/variants/lingofable-r3-progress.webp",
      video: { mp4: "/images/work/tiles/variants/lingofable-r3-progress.mp4" },
      frame: "phone",
      size: [624, 1352],
      sides: [
        {
          image: "/images/work/tiles/variants/lingofable-r3-stories.webp",
          size: [624, 1352],
        },
        {
          image: "/images/work/tiles/variants/lingofable-r3-tap-word-tapped.webp",
          size: [624, 1352],
        },
      ],
    },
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
    title: "GCal Wrapped",
    kind: "side",
    meta: "14M+ hours analyzed",
    href: "/work/gcal-wrapped",
    image: "/images/work/tiles/variants/gcal-wrapped-r2b.webp",
    video: "/images/work/tiles/variants/gcal-wrapped-r2b",
    ground: "lilac",
    frame: "phone-low",
    size: [540, 858],
    sides: [
      {
        image: "/images/work/tiles/variants/gcal-wrapped-hours.webp",
        size: [540, 858],
      },
      {
        image: "/images/work/tiles/variants/gcal-wrapped-roast.webp",
        size: [484, 926],
      },
    ],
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

/** A project's name in a saved order: its title in plain lowercase ("sklonuj"). */
export const keyOf = (project: Pick<Project, "title">): string =>
  project.title
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

/** The projects in a saved order. Any the order does not name follow, in their own order. */
export function inOrder(order: readonly string[], projects: readonly Project[] = PROJECTS): Project[] {
  const place = (project: Project) => {
    const at = order.indexOf(keyOf(project));
    return at < 0 ? order.length : at;
  };
  return projects
    .map((project, i) => ({ project, at: place(project), i }))
    .sort((a, b) => a.at - b.at || a.i - b.i)
    .map(({ project }) => project);
}

/**
 * The picture of the project at `href` ("/work/splunk", or just "splunk"), for its
 * banner and for the way on to it from another case study. `grounds` holds the
 * backgrounds the case studies have chosen for themselves, by slug.
 */
export function artOf(href: string, grounds: Record<string, Ground | undefined> = {}): TileArt | undefined {
  const slug = href.replace(/^\/work\//, "").replace(/\/$/, "");
  const project = PROJECTS.find((p) => p.href === `/work/${slug}`);
  if (!project?.frame) return undefined;
  const { image, video, frame, size, glow, reveal, sides } = project.banner ?? project;
  return { image, video, ground: grounds[slug] ?? project.ground, frame, size, glow, reveal, sides };
}
