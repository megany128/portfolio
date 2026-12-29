/*
  What the editor offers for each kind of block: the options in its panel,
  the text that can be edited in place, and what a new block starts as.

  Every choice of look is one of the fixed lists in case-blocks, which are the
  props the casestudy-v2 components already take: there is no field for a
  colour, a font, a size, a class or CSS anywhere. A background is one of the
  painted grounds (lib/grounds), picked from swatches of the paintings. A text field holds words
  (a caption, a label, an address), never a style.
*/
import {
  CUSTOM_PART_OF,
  CUSTOM_PARTS,
  FIGURE_FITS,
  FIGURE_RATIOS,
  FIGURE_SIZES,
  TABS_LAYOUTS,
  TEXT_STYLES,
  TONES,
  VISUALS,
  newBlockId,
  type Block,
  type BlockType,
  type CaseSlug,
} from "../../lib/case-blocks";

export type ChoiceValue = string | number | boolean | undefined;

export type Option =
  | { kind: "text"; key: string; label: string; multiline?: boolean; placeholder?: string; when?: When }
  | { kind: "choice"; key: string; label: string; options: { value: ChoiceValue; label: string }[]; when?: When }
  | { kind: "toggle"; key: string; label: string; when?: When }
  /** One of the painted grounds, as swatches. `auto` names the choice of none, the default. */
  | { kind: "ground"; key: string; label: string; auto: string; when?: When }
  | { kind: "media"; key: string; label: string; optional?: boolean; when?: When }
  | { kind: "lines"; key: string; label: string; when?: When }
  /** Whether a top-level section is in the contents list (its `anchor`). */
  | { kind: "contents"; key: "anchor"; label: string; when?: When }
  | { kind: "rows"; key: string; label: string; fields: Option[]; addLabel: string; make: () => Record<string, unknown>; when?: When };

type When = (block: Record<string, unknown>, parent: BlockType | null) => boolean;

const title = (value: string) => value.charAt(0).toUpperCase() + value.slice(1).replace(/-/g, " ");

/* A fixed list as choices, each named in plain words. The first of a list is
   what the component does when nothing is set, so it is stored as nothing. */
function named<T extends string>(list: readonly T[], names: Record<T, string>, firstIsDefault = true) {
  return list.map((value, i) => ({ value: firstIsDefault && i === 0 ? undefined : value, label: names[value] }));
}

const SIZE: Option = {
  kind: "choice",
  key: "size",
  label: "Width",
  options: named(FIGURE_SIZES, { full: "Full", "two-thirds": "Two thirds", half: "Half", third: "A third" }),
};
/* The painted ground of a block that has no colour of its own to choose. */
const BACKGROUND: Option = { kind: "ground", key: "ground", label: "Background", auto: "Automatic" };
const TONE_NAMES = Object.fromEntries(TONES.map((tone) => [tone, title(tone)])) as Record<(typeof TONES)[number], string>;

const VISUAL_LABELS: Record<(typeof VISUALS)[number], string> = {
  CalendarSpread: "Calendar spread",
  ContentGap: "Content gap",
  IdeaMessage: "Idea message",
  IdeaOverlap: "Idea overlap",
  IdeaPare: "Idea pare-down",
  ViralSpread: "Viral spread",
  LongLatencyTable: "Long-latency table",
  RootCauseTree: "Root-cause tree",
  SchemaDrift: "Schema drift",
  SmeFindings: "SME findings",
  SentimentMismatch: "Sentiment mismatch",
  TestProgress: "Test progress",
};
const CUSTOM_LABELS: Record<(typeof CUSTOM_PARTS)[number], string> = {
  "gcal-pare": "Pare-down image swap",
  "gcal-stickers": "Stickers to play with",
};
/** A custom part belongs to one case study. */
export const customPartsFor = (slug: CaseSlug) => CUSTOM_PARTS.filter((name) => CUSTOM_PART_OF[name] === slug);

const TEXT_STYLE_LABELS: Record<(typeof TEXT_STYLES)[number], string> = {
  body: "Paragraph",
  heading: "Heading",
  label: "Label",
  "label-ink": "Label, dark",
  aside: "Aside",
};

export const OPTIONS: Record<BlockType, Option[]> = {
  header: [
    { kind: "text", key: "title", label: "Title" },
    { kind: "lines", key: "tags", label: "Tags, one per line" },
    { kind: "media", key: "hero.src", label: "Banner image, for a project with no tile", optional: true },
    {
      kind: "text",
      key: "hero.alt",
      label: "Banner description, for screen readers",
      when: (b) => Boolean((b.hero as { src?: string })?.src),
    },
    { kind: "text", key: "link.label", label: "Link text", placeholder: "Visit the site" },
    { kind: "text", key: "link.href", label: "Link address", placeholder: "https://" },
    {
      kind: "rows",
      key: "facts",
      label: "Facts",
      addLabel: "Add a fact",
      make: () => ({ label: "Label", lines: [] }),
      fields: [
        { kind: "text", key: "label", label: "Label" },
        { kind: "lines", key: "lines", label: "Lines, one per line" },
      ],
    },
  ],
  section: [
    { kind: "text", key: "label", label: "Small label", placeholder: "Context" },
    { kind: "text", key: "heading", label: "Heading", multiline: true, placeholder: "What this part is about" },
    { kind: "contents", key: "anchor", label: "Listed in the page contents", when: (_b, parent) => parent === null },
  ],
  text: [
    {
      kind: "choice",
      key: "style",
      label: "Style",
      options: named(TEXT_STYLES, TEXT_STYLE_LABELS),
    },
    {
      kind: "choice",
      key: "level",
      label: "Heading size",
      options: [
        { value: undefined, label: "Small" },
        { value: 3, label: "Large" },
      ],
      when: (b) => b.style === "heading",
    },
  ],
  list: [{ kind: "toggle", key: "ordered", label: "Numbered" }],
  figure: [
    { kind: "media", key: "src", label: "Media" },
    { kind: "text", key: "caption", label: "Caption" },
    { kind: "text", key: "note", label: "Second caption line", when: (b) => Boolean(b.caption) },
    { kind: "text", key: "alt", label: "Description, for screen readers", multiline: true },
    { ...SIZE, when: (_b, parent) => parent !== "columns" && parent !== "group" },
    { kind: "toggle", key: "wide", label: "All but one column wide", when: (_b, parent) => parent === "columns" },
    {
      kind: "choice",
      key: "ratio",
      label: "Shape",
      options: [
        { value: undefined, label: "As it is" },
        ...named(FIGURE_RATIOS, { tile: "Tile", card: "Card", wide: "Banner" }, false),
      ],
    },
    {
      kind: "choice",
      key: "fit",
      label: "In that shape",
      options: named(FIGURE_FITS, { cover: "Fill it, cropped", contain: "Show all of it" }),
      when: (b) => b.ratio === "tile" || b.ratio === "card",
    },
    {
      kind: "choice",
      key: "panel",
      label: "Painted background",
      options: [
        { value: undefined, label: "Automatic" },
        { value: true, label: "On" },
        { value: false, label: "Off" },
      ],
    },
    { kind: "ground", key: "ground", label: "Background", auto: "Follows the colour", when: (b) => b.panel !== false },
    {
      kind: "choice",
      key: "tone",
      label: "Colour",
      options: [{ value: undefined, label: "Automatic" }, ...named(TONES, TONE_NAMES, false)],
      // The colour only picks the background, so it is asked for while none is picked.
      when: (b) => b.panel !== false && !b.ground,
    },
    { kind: "media", key: "smallSrc", label: "Shown instead on small screens", optional: true },
    {
      kind: "media",
      key: "poster",
      label: "Still shown before the video plays",
      optional: true,
      when: (b) => typeof b.src === "string" && b.src.endsWith(".mp4"),
    },
  ],
  columns: [
    {
      kind: "choice",
      key: "cols",
      label: "Columns",
      options: [
        { value: 2, label: "Two" },
        { value: 3, label: "Three" },
        { value: 4, label: "Four" },
      ],
    },
  ],
  group: [
    {
      kind: "choice",
      key: "gap",
      label: "Spacing",
      options: [
        { value: undefined, label: "Close together" },
        { value: "wide", label: "Apart" },
      ],
    },
  ],
  mediaTabs: [
    { kind: "text", key: "name", label: "Name, for screen readers" },
    {
      kind: "choice",
      key: "layout",
      label: "Layout",
      options: named(TABS_LAYOUTS, {
        below: "Tabs under the media",
        side: "Tabs beside the media",
        rows: "One row each, in a phone",
      }),
    },
    { ...SIZE, when: (b) => b.layout !== "side" && b.layout !== "rows" },
    BACKGROUND,
    {
      kind: "rows",
      key: "items",
      label: "Tabs",
      addLabel: "Add a tab",
      make: () => ({ label: "Tab", src: "", alt: "" }),
      fields: [
        { kind: "text", key: "label", label: "Tab name" },
        { kind: "text", key: "body", label: "A line under the name" },
        { kind: "media", key: "src", label: "Media" },
        { kind: "text", key: "alt", label: "Description, for screen readers" },
        { kind: "media", key: "poster", label: "Still shown before the video plays", optional: true },
      ],
    },
  ],
  statement: [
    { kind: "text", key: "label", label: "Label" },
    { kind: "toggle", key: "accent", label: "Bold" },
    { kind: "toggle", key: "quote", label: "Set as a quotation" },
    { kind: "toggle", key: "note", label: "A coloured note" },
    { kind: "ground", key: "ground", label: "Background", auto: "None" },
  ],
  prosCons: [
    { kind: "lines", key: "pros", label: "For, one per line" },
    { kind: "lines", key: "cons", label: "Against, one per line" },
  ],
  metrics: [
    { kind: "text", key: "label", label: "Label", placeholder: "Impact" },
    {
      kind: "rows",
      key: "metrics",
      label: "Numbers",
      addLabel: "Add a number",
      make: () => ({ value: "0", label: "what it counts" }),
      fields: [
        { kind: "text", key: "value", label: "Number" },
        { kind: "text", key: "suffix", label: "Suffix" },
        { kind: "text", key: "label", label: "Label" },
      ],
    },
  ],
  visual: [
    {
      kind: "choice",
      key: "name",
      label: "Visual",
      options: VISUALS.map((value) => ({ value, label: VISUAL_LABELS[value] })),
    },
    BACKGROUND,
  ],
  link: [
    { kind: "text", key: "label", label: "Link text" },
    { kind: "text", key: "href", label: "Address", placeholder: "https://" },
  ],
  nextCase: [
    { kind: "text", key: "title", label: "Title" },
    { kind: "text", key: "href", label: "Address", placeholder: "/work/…" },
    { kind: "text", key: "blurb", label: "Blurb", multiline: true },
    { kind: "media", key: "image", label: "Image", optional: true },
  ],
  custom: [
    {
      kind: "choice",
      key: "name",
      label: "Part",
      options: CUSTOM_PARTS.map((value) => ({ value, label: CUSTOM_LABELS[value] })),
    },
    BACKGROUND,
  ],
};

export const PAGE_OPTIONS: Option[] = [
  { kind: "text", key: "title", label: "Page title" },
  { kind: "text", key: "description", label: "Description, for search and link previews", multiline: true },
  { kind: "ground", key: "tile.ground", label: "Background of the tile and the banner", auto: "Automatic" },
];

/* ── Text edited in place ─────────────────────────────────────────────── */

export interface InlineField {
  /** Selector from the block's element; ":scope" is the element itself. */
  selector: string;
  /** Key on the block. With `each`, the key of a list and one element per item. */
  key: string;
  rich?: boolean;
  each?: boolean;
  placeholder: string;
}

export function inlineFields(block: Block): InlineField[] {
  switch (block.type) {
    case "text":
      return [{ selector: ":scope", key: "html", rich: true, placeholder: "Write something" }];
    case "list":
      return [{ selector: ":scope > li", key: "items", rich: true, each: true, placeholder: "List item" }];
    case "section": {
      const head = ":scope > .section__head";
      if (block.label && block.heading) {
        return [
          { selector: `${head} > p`, key: "label", placeholder: "Small label" },
          { selector: `${head} > :is(h2, h3)`, key: "heading", placeholder: "Heading" },
        ];
      }
      if (block.label) return [{ selector: `${head} > :is(h2, h3)`, key: "label", placeholder: "Heading" }];
      if (block.heading) return [{ selector: `${head} > :is(h2, h3)`, key: "heading", placeholder: "Heading" }];
      // With neither, the editor's drawing keeps a place for both.
      return [
        { selector: `${head} > p`, key: "label", placeholder: "Small label" },
        { selector: `${head} > :is(h2, h3)`, key: "heading", placeholder: "Heading" },
      ];
    }
    case "statement":
      return [
        ...(block.label ? [{ selector: ":scope > .statement__label", key: "label", placeholder: "Label" }] : []),
        {
          selector: ":scope > :is(p, blockquote):not(.statement__label)",
          key: "html",
          rich: true,
          placeholder: "Statement",
        },
      ];
    case "header":
      return [
        { selector: ":scope h1", key: "title", placeholder: "Title" },
        { selector: ":scope .head__intro > p", key: "intro", rich: true, placeholder: "Introduction" },
      ];
    case "figure":
      return [
        ...(block.caption ? [{ selector: ":scope > figcaption > span:first-child", key: "caption", placeholder: "Caption" }] : []),
        ...(block.caption && block.note
          ? [{ selector: ":scope > figcaption > span:nth-child(2)", key: "note", placeholder: "Second line" }]
          : []),
      ];
    default:
      return [];
  }
}

/* ── New blocks ───────────────────────────────────────────────────────── */

/** Kinds that need a media file chosen before they can exist. */
export const NEEDS_MEDIA: BlockType[] = ["figure", "mediaTabs"];

export function makeBlock(type: BlockType, slug: CaseSlug, src = ""): Block {
  const id = newBlockId();
  const text = (html = ""): Block => ({ type: "text", id: newBlockId(), html });
  switch (type) {
    case "header":
      return { type, id, title: "Title", tags: [], facts: [], intro: "" };
    case "section":
      return { type, id, children: [text()] };
    case "text":
      return { type, id, html: "" };
    case "list":
      return { type, id, items: ["List item"] };
    case "figure":
      return { type, id, src, alt: "" };
    case "columns":
      return {
        type,
        id,
        cols: 2,
        children: [
          { type: "group", id: newBlockId(), children: [text()] },
          { type: "group", id: newBlockId(), children: [text()] },
        ],
      };
    case "group":
      return { type, id, children: [text()] };
    case "mediaTabs":
      return { type, id, name: "Media", items: [{ label: "Tab", src, alt: "" }] };
    case "statement":
      return { type, id, html: "" };
    case "prosCons":
      return { type, id, pros: ["A point for"], cons: ["A point against"] };
    case "metrics":
      return { type, id, metrics: [{ value: "0", label: "what it counts" }] };
    case "visual":
      return { type, id, name: VISUALS[0] };
    case "link":
      return { type, id, href: "/", label: "Link text" };
    case "nextCase":
      return { type, id, title: "Next case study", href: "/" };
    case "custom":
      return { type, id, name: customPartsFor(slug)[0] ?? CUSTOM_PARTS[0] };
  }
}

/** The kinds offered in the Add menu, in order. The header is always there already. */
export const ADDABLE: BlockType[] = [
  "text",
  "list",
  "figure",
  "section",
  "columns",
  "group",
  "statement",
  "prosCons",
  "mediaTabs",
  "visual",
  "metrics",
  "link",
  "custom",
  "nextCase",
];

/** One line on what each kind is, for the Add menu and the outline. */
export const HINTS: Record<BlockType, string> = {
  header: "The title, tags, banner, introduction and facts at the top",
  section: "A part of the page with its own heading",
  text: "A paragraph, a small heading, a label or an aside",
  list: "Bulleted or numbered points",
  figure: "An image or a video, with a caption if you like",
  columns: "Two or three things side by side",
  group: "Several things stacked in one column",
  mediaTabs: "Several images or videos, one shown at a time",
  statement: "One sentence set apart: a problem, a goal, a quote",
  prosCons: "Plus and minus points",
  metrics: "Big numbers with what they count",
  visual: "One of the diagrams drawn for these case studies",
  link: "A link on a line of its own, with an arrow",
  nextCase: "The card at the end that leads to another case study",
  custom: "A piece built specially for this case study",
};

/** The name of a special part, where a case study has one. */
export const customLabel = (name: (typeof CUSTOM_PARTS)[number]): string => CUSTOM_LABELS[name];
