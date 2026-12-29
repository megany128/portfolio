/** The Work grid, in order. Images are added as they are supplied. */
export interface Project {
  title: string;
  /** Shown after the title on hover: " / metric". */
  meta?: string;
  href?: string;
  external?: boolean;
  image?: string;
  /** A short silent loop for the tile; `image` is its poster. */
  video?: TileVideo;
}

/** A base path ("/images/x" → x.webm + x.mp4) or the files themselves. */
export type TileVideo = string | { mp4: string; webm?: string };

export const PROJECTS: Project[] = [
  {
    title: "GCal Wrapped",
    meta: "14M+ hours analyzed",
    href: "/work/gcal-wrapped",
    image: "/images/work/tiles/gcal-wrapped.webp",
  },
  {
    title: "Splunk",
    meta: "95% faster resolution",
    href: "/work/splunk",
    image: "/images/work/tiles/splunk.webp",
  },
  {
    title: "Lingofable",
    meta: "1K+ stories read",
    href: "/work/lingofable",
    image: "/images/work/tiles/lingofable.webp",
  },
  {
    title: "Skloňuj",
    meta: "350K+ drills completed",
    href: "https://sklonuj.com",
    external: true,
    image: "/images/work/tiles/sklonuj.webp",
  },
  /* Not written up yet: no page to go to. */
  { title: "Google", meta: "Coming soon", image: "/images/work/tiles/google.svg" },
  { title: "RxPost", meta: "Coming soon" },
];
