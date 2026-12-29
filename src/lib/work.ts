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
  { title: "GCal Wrapped", meta: "14M+ hours analyzed", href: "/work/gcal-wrapped" },
  { title: "Splunk", meta: "95% faster resolution", href: "/work/splunk" },
  { title: "Lingofable", meta: "1K+ stories read", href: "/work/lingofable" },
  { title: "Skloňuj", meta: "350K+ drills completed", href: "https://sklonuj.com", external: true },
  { title: "Google" },
  { title: "RxPost" },
];
