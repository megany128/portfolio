/** Content of the About page. */
import type { TimelineItem } from "../components/ui/Timeline.astro";
import type { Thumb } from "../components/ui/ThumbStrip.astro";

/** The five photos. `src` is added as each photo is supplied. */
export const PHOTOS: Thumb[] = [
  { caption: "Image 1: description", alt: "Photo 1" },
  { caption: "Image 2: description", alt: "Photo 2" },
  { caption: "Image 3: description", alt: "Photo 3" },
  { caption: "Image 4: description", alt: "Photo 4" },
  // The fifth has no caption: its slot is where the pet's trivia game starts.
  { caption: "", alt: "Photo 5", special: "spots" },
];

export const EXPERIENCE: TimelineItem[] = [
  { when: "Soon", title: "Google", sub: "Product Designer" },
  { when: "2026", title: "Google", sub: "Product Design Intern" },
  { when: "2025", title: "RxPost", sub: "Associate Product Manager & Designer (Contract)" },
  { when: "2025", title: "Splunk", sub: "Product Design Intern" },
  { when: "2022", title: "Clear (YC W21)", sub: "Software Engineering Intern" },
];

/** Add `href` to make a row a link, and `preview.image` for its picture. */
export const APPEARANCES: TimelineItem[] = [
  {
    when: "2026",
    title: "Florian Boelter’s Best of 2026 Portfolios",
    preview: { title: "Best of 2026 Portfolios", meta: "List by Florian Boelter" },
  },
  {
    when: "2026",
    title: "Femke van Schoonhoven’s Best of 2026 Portfolios",
    preview: { title: "Best of 2026 Portfolios", meta: "List by Femke van Schoonhoven" },
  },
  {
    when: "2026",
    title: "Minjun Chen’s Designer Interview",
    preview: { title: "This UX Designer Shipped 3 Side Projects to 12K+ Users", meta: "Interview on YouTube" },
  },
  {
    when: "2026",
    title: "Bestfolios Editor's Pick",
    preview: { title: "Editor's Pick", meta: "Feature on Bestfolios" },
  },
];

export const IDEAS = [
  "Designing a board or card game",
  "Designing a book",
  "Starting a creative/art Instagram",
  "Learning how to draw",
  "Learning game design",
  "Writing/designing a travel log",
];
