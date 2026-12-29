/** Content of the About page. */
import type { TimelineItem } from "../components/ui/Timeline.astro";
import type { Thumb } from "../components/ui/ThumbStrip.astro";

/** The five photos. `src` is added as each photo is supplied. */
export const PHOTOS: Thumb[] = [
  { caption: "Image 1: description", alt: "Photo 1" },
  { caption: "Image 2: description", alt: "Photo 2" },
  { caption: "Image 3: description", alt: "Photo 3" },
  { caption: "Image 4: description", alt: "Photo 4" },
  { caption: "Image 5: description", alt: "Photo 5" },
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
