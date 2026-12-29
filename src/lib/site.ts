/** Site-wide content and navigation for the redesigned shell. */

export type NavKey = "work" | "club" | "about" | "design-system";

export const NAV: { key: NavKey; label: string; href: string }[] = [
  { key: "work", label: "Work", href: "/" },
  { key: "club", label: "Sticker Club", href: "/sticker-club" },
  { key: "about", label: "About", href: "/about" },
];

export const EMAIL = "megan@meganyap.me";

export const SOCIALS = {
  x: "https://x.com/maqzyap",
  linkedin: "https://www.linkedin.com/in/megan-qz-yap/",
  github: "https://github.com/megany128",
} as const;

export const RESUME_URL =
  "https://drive.google.com/file/d/1P7hNfuNp0-RYu6j4RtvulAVfVpvHy9-1/view?usp=sharing";

/** Where "Visit the old portfolio" points. */
export const OLD_PORTFOLIO_URL = "/v1";

export const BIO = [
  "Megan is a designer and builder who loves tinkering with delightful software.",
  "Currently shipping side projects and traveling the world.",
  "Previously at Google, Splunk, and various startups.",
];

export const FOOTER_QUOTE = "Discoveries are out there, waiting to be made. Why not by you?";

export const ACCENTS = ["pink", "teal", "green", "orange"] as const;
export type Accent = (typeof ACCENTS)[number];

/** Megan's current location; the admin page will be able to change it. */
export const DEFAULT_LOCATION = { city: "Kuala Lumpur", timeZone: "Asia/Kuala_Lumpur" };
