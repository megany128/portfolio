/** The Work grid, in order. Images are added as they are supplied. */
export interface Project {
  title: string;
  /** Shown after the title on hover: " / metric". */
  meta?: string;
  href?: string;
  external?: boolean;
  image?: string;
}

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
  { title: "Google" },
  { title: "RxPost" },
];
