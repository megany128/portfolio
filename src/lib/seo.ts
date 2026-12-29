/*
  What search engines and assistants are told about the site, in one place:
  who Megan is, each page's share image, and the structured data (schema.org
  JSON-LD) the layouts write into the page.
*/
import { SOCIALS } from "./site";
import type { CaseDoc } from "./case-blocks";

export const SITE_URL = "https://meganyap.me";
export const SITE_NAME = "Megan Yap";
export const SITE_SUMMARY =
  "Megan Yap is a product designer and builder who loves tinkering with delightful software. She studied Computer Science at Cornell and has worked at Google, Splunk and several startups.";

/** A share image: 1200 × 630, made by scripts/og.mjs into public/og. */
export interface ShareImage {
  src: string;
  alt: string;
}
export const SITE_IMAGE: ShareImage = {
  src: "/og/site.jpg",
  alt: "Megan Yap’s portfolio: her bio beside a grid of projects, among them Lingofable, Splunk and GCal Wrapped.",
};
/** The case studies with a banner of their own photographed. */
const CASE_IMAGES: Record<string, string> = {
  "gcal-wrapped": "Three phone screens from GCal Wrapped: hours planned this semester, the Dive in button, and a chat roasting a calendar.",
  splunk: "Splunk’s data management screen with an AI summary of an ingestion alert and its suspected root cause.",
  lingofable: "Three phone screens from Lingofable: the story library, reading progress, and a story with a word looked up.",
};
export function caseImage(slug: string): ShareImage {
  const alt = CASE_IMAGES[slug];
  return alt ? { src: `/og/${slug}.jpg`, alt } : SITE_IMAGE;
}

const abs = (path: string) => new URL(path, SITE_URL).href;
const PERSON_ID = `${SITE_URL}/#megan`;
const WEBSITE_ID = `${SITE_URL}/#website`;

/** Megan, as schema.org describes a person. The same @id everywhere, so the pages agree it is one person. */
export function personLd() {
  return {
    "@type": "Person",
    "@id": PERSON_ID,
    name: SITE_NAME,
    url: SITE_URL,
    jobTitle: "Product Designer",
    description: SITE_SUMMARY,
    image: abs(SITE_IMAGE.src),
    alumniOf: { "@type": "CollegeOrUniversity", name: "Cornell University" },
    knowsAbout: ["Product design", "Interaction design", "Design engineering", "Prototyping"],
    sameAs: Object.values(SOCIALS),
  };
}

/** The home page: the site and whose it is. */
export function homeLd() {
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebSite",
        "@id": WEBSITE_ID,
        url: SITE_URL,
        name: SITE_NAME,
        description: SITE_SUMMARY,
        inLanguage: "en",
        author: { "@id": PERSON_ID },
      },
      personLd(),
    ],
  };
}

/** The About page: a profile of her. */
export function aboutLd() {
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "ProfilePage",
        url: abs("/about"),
        name: "About Megan Yap",
        isPartOf: { "@id": WEBSITE_ID },
        mainEntity: { "@id": PERSON_ID },
      },
      personLd(),
    ],
  };
}

/** A case study: an article by her, and where it sits in the site. */
export function caseLd(doc: CaseDoc) {
  const header = doc.blocks.find((block) => block.type === "header");
  const headline = header?.type === "header" && header.title ? header.title : doc.title;
  const tags = header?.type === "header" ? header.tags : [];
  const url = abs(`/work/${doc.slug}`);
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Article",
        "@id": `${url}#article`,
        headline,
        description: doc.description,
        image: abs(caseImage(doc.slug).src),
        url,
        mainEntityOfPage: url,
        inLanguage: "en",
        isPartOf: { "@id": WEBSITE_ID },
        author: { "@id": PERSON_ID },
        publisher: { "@id": PERSON_ID },
        ...(tags.length ? { keywords: tags.join(", ") } : {}),
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Work", item: SITE_URL },
          { "@type": "ListItem", position: 2, name: headline, item: url },
        ],
      },
      personLd(),
    ],
  };
}
