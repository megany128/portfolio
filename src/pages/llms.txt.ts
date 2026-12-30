/*
  /llms.txt — the site in plain words for AI assistants: who Megan is, then each
  page with a line on what it holds. Case studies are described by what is
  published.
*/
import type { APIRoute } from "astro";
import { CASE_SLUGS } from "../lib/case-blocks";
import { getPublishedCase } from "../lib/case-server";
import { PROJECTS } from "../lib/work";
import { SOCIALS } from "../lib/site";
import { SITE_NAME, SITE_SUMMARY, SITE_URL } from "../lib/seo";

export const prerender = false;

export const GET: APIRoute = async (ctx) => {
  const linked = new Set(PROJECTS.map((project) => project.href));
  const studies = await Promise.all(CASE_SLUGS.filter((slug) => linked.has(`/work/${slug}`)).map((slug) => getPublishedCase(ctx, slug)));
  const elsewhere = PROJECTS.filter((project) => project.external && project.href);
  const lines = [
    `# ${SITE_NAME}`,
    "",
    `> ${SITE_SUMMARY}`,
    "",
    "This is her portfolio. The case studies below are written by her, in the first person.",
    "",
    "## Case studies",
    "",
    ...studies.map((doc) => {
      const header = doc.blocks.find((block) => block.type === "header");
      const name = header?.type === "header" && header.title ? header.title : doc.title;
      return `- [${name}](${SITE_URL}/work/${doc.slug}): ${doc.description}`;
    }),
    "",
    "## Other projects",
    "",
    ...elsewhere.map((project) => `- [${project.title}](${project.href}): ${project.meta}`),
    "",
    "## About",
    "",
    `- [About Megan](${SITE_URL}/about): her background, what she is working on and how to reach her.`,
    `- [Sticker Club](${SITE_URL}/sticker-club): hidden stickers to find around the site, collected on a visitor card.`,
    `- [Design system](${SITE_URL}/design-system): the colour, type, spacing and components the site is built from.`,
    "",
    "## Elsewhere",
    "",
    `- [LinkedIn](${SOCIALS.linkedin})`,
    `- [GitHub](${SOCIALS.github})`,
    `- [X](${SOCIALS.x})`,
    "",
  ];
  return new Response(lines.join("\n"), {
    headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=3600" },
  });
};
