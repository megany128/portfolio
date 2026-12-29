/** Content of the About page. */
import type { TimelineItem } from "../components/ui/Timeline.astro";
import type { Thumb } from "../components/ui/ThumbStrip.astro";

/** The five photos, all one height. `ratio` is each one's width to its height: together
    they fill the strip, and the first three end where the caption's column begins. */
export const PHOTOS: Thumb[] = [
  {
    src: "/images/about/megan.jpg",
    ratio: 0.76,
    alt: "Megan smiling at the camera, her laptop open behind her",
    caption: "Image 1: That’s me!",
  },
  {
    src: "/images/about/hats.jpg",
    ratio: 1.8,
    alt: "Painted conical hats and red lanterns hung on a sunlit, weathered wall beside a doorway",
    caption: "Image 2: My home, Malaysia",
  },
  {
    src: "/images/about/theatre.jpg",
    ratio: 2,
    alt: "The stage and chandelier at the Orpheum Theatre in San Francisco, seen over the audience",
    caption: "Image 3: The Phantom of the Opera at the Orpheum in San Francisco",
  },
  {
    src: "/images/about/mountain.jpg",
    ratio: 1.76,
    alt: "A snow-covered mountain beyond green fields and a red barn",
    caption: "Image 4: A view of Vancouver by train",
  },
  {
    src: "/images/about/arcs.jpg",
    ratio: 1.28,
    alt: "The board game Arcs mid-game, the board covered in coloured pieces",
    caption: "Image 5: One of my favorite board games, Arcs",
  },
];

export const EXPERIENCE: TimelineItem[] = [
  { when: "Soon", title: "Google", sub: "Product Designer", href: "https://about.google/" },
  { when: "2026", title: "Google", sub: "Product Design Intern", href: "https://about.google/" },
  { when: "2025", title: "RxPost", sub: "Associate Product Manager & Designer (Contract)", href: "https://www.rx-post.com" },
  { when: "2025", title: "Splunk", sub: "Product Design Intern", href: "https://www.splunk.com" },
  { when: "2022", title: "Clear (YC W21)", sub: "Software Engineering Intern", href: "https://getclearapp.com" },
];

/** Add `href` to make a row a link, and `preview.image` for its picture. */
export const APPEARANCES: TimelineItem[] = [
  {
    when: "2026",
    title: "Florian Boelter’s Best of 2026 Portfolios",
    href: "https://blog.opendoorscareers.com/p/favorite-design-portfolios-2026",
    preview: { title: "Best of 2026 Portfolios", meta: "Article by Florian Boelter", image: "/images/about/appearances/florian-boelter.jpg" },
  },
  {
    when: "2026",
    title: "Femke van Schoonhoven’s Best of 2026 Portfolios",
    href: "https://www.youtube.com/watch?v=qBu8FWs-hjQ&t=289s",
    preview: { title: "Best of 2026 Portfolios", meta: "Video on YouTube", image: "/images/about/appearances/femke.jpg" },
  },
  {
    when: "2026",
    title: "Jan Haaland’s Featured Portfolios of 2026",
    href: "https://www.casestudy.club/issues/025/",
    preview: { title: "Featured portfolios of 2026", meta: "Newsletter by Jan Haaland", image: "/images/about/appearances/jan-haaland.jpg" },
  },
  {
    when: "2026",
    title: "Minjun Chen’s Designer Interview",
    href: "https://www.youtube.com/watch?v=7o-axwNnSac",
    preview: { title: "This UX Designer Shipped 3 Side Projects to 12K+ Users", meta: "Interview on YouTube", image: "/images/about/appearances/minjun-chen.jpg" },
  },
  {
    when: "2026",
    title: "Bestfolios Editors’ Pick",
    href: "https://www.bestfolios.com/portfolio/meganyap",
    preview: { title: "Editors’ Pick", meta: "Feature on Bestfolios", image: "/images/about/appearances/bestfolios.jpg" },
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
