/*
  Case-study blocks — a case study as data: a list of blocks, each one a
  casestudy-v2 component and its content. Shared by the server (validation on
  every write, rendering) and the editor (the same types and fixed lists).

  Rich text is a small subset of HTML kept as a string: text, <strong>, <em>
  and <a href>. `sanitizeRich` is the only way in.
*/

import { GROUNDS, type Ground } from "./grounds";

export const CASE_SLUGS = ["cu-reviews", "gcal-wrapped", "lingofable", "splunk"] as const;
export type CaseSlug = (typeof CASE_SLUGS)[number];
export const isCaseSlug = (value: unknown): value is CaseSlug =>
  typeof value === "string" && (CASE_SLUGS as readonly string[]).includes(value);

/* ── Fixed lists: every option the editor offers comes from here ──────── */
export const TONES = ["pink", "teal", "green", "orange"] as const;
export const FIGURE_SIZES = ["full", "two-thirds", "half", "third"] as const;
export const FIGURE_RATIOS = ["tile", "card", "wide"] as const;
export const FIGURE_FITS = ["cover", "contain"] as const;
export const TABS_LAYOUTS = ["below", "side", "rows"] as const;
export const TEXT_STYLES = ["body", "heading", "label", "label-ink", "aside"] as const;
export const VISUALS = [
  "CalendarSpread",
  "ContentGap",
  "IdeaMessage",
  "IdeaOverlap",
  "IdeaPare",
  "ViralSpread",
  "LongLatencyTable",
  "RootCauseTree",
  "SchemaDrift",
  "SmeFindings",
  "SentimentMismatch",
  "TestProgress",
] as const;
/** Parts that stay in code: one-offs with their own markup and behaviour. */
export const CUSTOM_PARTS = ["gcal-pare", "gcal-stickers"] as const;

export type Tone = (typeof TONES)[number];
export type FigureSize = (typeof FIGURE_SIZES)[number];
export type FigureRatio = (typeof FIGURE_RATIOS)[number];
export type FigureFit = (typeof FIGURE_FITS)[number];
export type TextStyle = (typeof TEXT_STYLES)[number];
export type VisualName = (typeof VISUALS)[number];
export type CustomPart = (typeof CUSTOM_PARTS)[number];
/** A special part is built for one case study and belongs to no other. */
export const CUSTOM_PART_OF: Record<CustomPart, (typeof CASE_SLUGS)[number]> = {
  "gcal-pare": "gcal-wrapped",
  "gcal-stickers": "gcal-wrapped",
};

/** Sanitised rich text: text, <strong>, <em>, <a href="…">. */
export type Rich = string;

interface Base {
  /** Unique within the case study; the editor addresses blocks by it. */
  id: string;
}

export interface HeaderBlock extends Base {
  type: "header";
  title: string;
  tags: string[];
  hero?: { src: string; alt: string };
  link?: { href: string; label: string };
  facts: { label: string; lines: string[] }[];
  intro: Rich;
}
export interface SectionBlock extends Base {
  type: "section";
  /** The id the contents list links to (top-level sections). */
  anchor?: string;
  label?: string;
  heading?: string;
  children: Block[];
}
export interface TextBlock extends Base {
  type: "text";
  html: Rich;
  /** body: a paragraph. heading: a small ink heading. label / label-ink: mono caps. aside: italic. */
  style?: TextStyle;
  /** Heading level, for `style: "heading"`. */
  level?: 3 | 4;
}
export interface ListBlock extends Base {
  type: "list";
  ordered?: boolean;
  items: Rich[];
}
export interface FigureBlock extends Base {
  type: "figure";
  src: string;
  alt: string;
  caption?: string;
  /** A second caption line. */
  note?: string;
  smallSrc?: string;
  poster?: string;
  size?: FigureSize;
  ratio?: FigureRatio;
  fit?: FigureFit;
  /** Takes all but one column inside Columns: two of three, three of four. */
  wide?: boolean;
  /** Forces the tinted panel on or off; unset follows the media. */
  panel?: boolean;
  tone?: Tone;
  /** The painted ground of the panel; unset follows the tone. */
  ground?: Ground;
  /** Intrinsic size and background of uploaded media, measured at upload. */
  width?: number;
  height?: number;
  onWhite?: boolean;
}
export interface ColumnsBlock extends Base {
  type: "columns";
  cols: 2 | 3 | 4;
  children: Block[];
}
/** One cell of Columns holding several blocks. */
export interface GroupBlock extends Base {
  type: "group";
  /** "wide": stacked media on the grid's row gap. */
  gap?: "wide";
  children: Block[];
}
export interface MediaTabsBlock extends Base {
  type: "mediaTabs";
  name: string;
  layout?: (typeof TABS_LAYOUTS)[number];
  size?: FigureSize;
  /** The painted ground behind media drawn on white; unset follows the tone. */
  ground?: Ground;
  items: { label: string; body?: string; src: string; alt: string; poster?: string }[];
}
export interface StatementBlock extends Base {
  type: "statement";
  label?: string;
  accent?: boolean;
  quote?: boolean;
  /** An aside on a small panel of the study's own ground. */
  note?: boolean;
  /** A painted ground to set the sentence in the middle of; unset is plain. */
  ground?: Ground;
  html: Rich;
}
export interface ProsConsBlock extends Base {
  type: "prosCons";
  pros: string[];
  cons: string[];
}
export interface MetricsBlock extends Base {
  type: "metrics";
  label?: string;
  metrics: { value: string; suffix?: string; label: string }[];
}
export interface VisualBlock extends Base {
  type: "visual";
  name: VisualName;
  /** The painted ground the drawing sits on; unset follows the drawing's tone. */
  ground?: Ground;
}
/** A standalone link on its own line, with an arrow. */
export interface LinkBlock extends Base {
  type: "link";
  href: string;
  label: string;
}
export interface NextCaseBlock extends Base {
  type: "nextCase";
  title: string;
  href: string;
  blurb?: string;
  image?: string;
}
export interface CustomBlock extends Base {
  type: "custom";
  name: CustomPart;
  /** The painted ground behind the part; unset is the part's own. */
  ground?: Ground;
}

export type Block =
  | HeaderBlock
  | SectionBlock
  | TextBlock
  | ListBlock
  | FigureBlock
  | ColumnsBlock
  | GroupBlock
  | MediaTabsBlock
  | StatementBlock
  | ProsConsBlock
  | MetricsBlock
  | VisualBlock
  | LinkBlock
  | NextCaseBlock
  | CustomBlock;
export type BlockType = Block["type"];
export type ContainerBlock = SectionBlock | ColumnsBlock | GroupBlock;

export interface CaseDoc {
  slug: CaseSlug;
  /** <title> and description of the page. */
  title: string;
  description: string;
  /** The case study's thumbnail on the Work grid. */
  tile?: { ground?: Ground };
  blocks: Block[];
}

export const BLOCK_LABELS: Record<BlockType, string> = {
  header: "Header",
  section: "Section",
  text: "Text",
  list: "List",
  figure: "Figure",
  columns: "Columns",
  group: "Stack",
  mediaTabs: "Media tabs",
  statement: "Statement",
  prosCons: "Pros and cons",
  metrics: "Metrics",
  visual: "Drawn visual",
  link: "Link",
  nextCase: "Next case study",
  custom: "Special part",
};

export const isContainer = (block: Block): block is ContainerBlock =>
  block.type === "section" || block.type === "columns" || block.type === "group";

/** Where a block may sit. `null` is the top level of the case study. */
export function canContain(parent: BlockType | null, child: BlockType): boolean {
  if (child === "header" || child === "nextCase") return parent === null;
  if (child === "metrics") return parent === null || parent === "section";
  if (child === "section") return parent === null || parent === "section";
  if (child === "columns") return parent === null || parent === "section";
  if (child === "group") return parent === "columns";
  if (parent === "columns" || parent === "group") {
    return ["text", "list", "figure", "statement", "prosCons", "link"].includes(child);
  }
  return parent === null || parent === "section";
}

/* ── Rich text ────────────────────────────────────────────────────────── */

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  rsquo: "\u2019",
  lsquo: "\u2018",
  rdquo: "\u201d",
  ldquo: "\u201c",
  mdash: "\u2014",
  ndash: "\u2013",
  hellip: "\u2026",
};

function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (whole, body: string) => {
    if (body[0] === "#") {
      const code = body[1]?.toLowerCase() === "x" ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
    }
    return ENTITIES[body.toLowerCase()] ?? whole;
  });
}

export function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
const escapeAttr = (text: string) => escapeHtml(text).replace(/"/g, "&quot;");

/** Links may go to the web, an email address, a page of this site or an anchor. */
export function isSafeHref(href: string): boolean {
  return /^(https?:\/\/[^\s"<>]+|mailto:[^\s"<>]+|\/(?!\/)[^\s"<>]*|#[\w-]*)$/i.test(href) && href.length <= 500;
}

const RICH_TAGS: Record<string, "strong" | "em" | "a"> = {
  strong: "strong",
  b: "strong",
  em: "em",
  i: "em",
  a: "a",
};
/* Tags a browser adds while editing that mean "a break": they become a space. */
const BREAKING = new Set(["br", "div", "p", "li"]);

/**
 * Reduce any HTML to the rich-text subset. Unknown tags are dropped and their
 * text kept, attributes other than a safe href are dropped, whitespace is
 * collapsed, and every tag left is properly closed.
 */
export function sanitizeRich(input: unknown, max = 6000): Rich {
  if (typeof input !== "string") return "";
  const source = input.slice(0, max).replace(/<!--[\s\S]*?-->/g, "");
  const open: string[] = [];
  let out = "";
  const token = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)\b([^>]*)>|<|[^<]+/g;
  let match: RegExpExecArray | null;
  while ((match = token.exec(source))) {
    const [whole, slash, rawName, attrs] = match;
    if (rawName === undefined) {
      out += escapeHtml(decodeEntities(whole));
      continue;
    }
    const lower = rawName.toLowerCase();
    if (lower === "script" || lower === "style") {
      // Drop the element with what it holds.
      const end = source.toLowerCase().indexOf(`</${lower}`, token.lastIndex);
      token.lastIndex = end < 0 ? source.length : end;
      continue;
    }
    const name = RICH_TAGS[lower];
    if (!name) {
      if (BREAKING.has(lower)) out += " ";
      continue;
    }
    if (slash) {
      const at = open.lastIndexOf(name);
      if (at < 0) continue;
      while (open.length > at) out += `</${open.pop()}>`;
      continue;
    }
    if (open.includes(name)) continue;
    if (name === "a") {
      const href = /href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(attrs ?? "");
      const url = decodeEntities(href?.[1] ?? href?.[2] ?? href?.[3] ?? "").trim();
      if (!isSafeHref(url)) continue;
      out += `<a href="${escapeAttr(url)}">`;
    } else {
      out += `<${name}>`;
    }
    open.push(name);
  }
  while (open.length) out += `</${open.pop()}>`;
  return out
    .replace(/\s+/g, " ")
    .replace(/<(strong|em)>\s*<\/\1>/g, "")
    .trim();
}

const EMOJI = /\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic})*/gu;

/**
 * Rich text as the page shows it: links open in a new tab in the inline link
 * style, and emoji are hidden from screen readers.
 */
export function renderRich(rich: Rich): string {
  return sanitizeRich(rich)
    .split(/(<[^>]+>)/)
    .map((part) => {
      if (part.startsWith("<a ")) {
        return part.replace("<a ", '<a class="link-inline" target="_blank" rel="noopener noreferrer" ');
      }
      if (part.startsWith("<")) return part;
      return part.replace(EMOJI, (emoji) => `<span aria-hidden="true">${emoji}</span>`);
    })
    .join("");
}

/** Rich text with the tags taken out. */
export const richToText = (rich: Rich): string => decodeEntities(rich.replace(/<[^>]+>/g, ""));

/* ── Walking ──────────────────────────────────────────────────────────── */

export function walkBlocks(
  blocks: Block[],
  visit: (block: Block, parent: ContainerBlock | null, index: number, siblings: Block[]) => void,
  parent: ContainerBlock | null = null
): void {
  blocks.forEach((block, index) => {
    visit(block, parent, index, blocks);
    if (isContainer(block)) walkBlocks(block.children, visit, block);
  });
}

/** The contents list in the rail: the header, then every top-level section with an anchor. */
export function tocOf(doc: CaseDoc): { id: string; label: string }[] {
  const toc: { id: string; label: string }[] = [];
  for (const block of doc.blocks) {
    if (block.type === "header") toc.push({ id: HEADER_ANCHOR, label: "Overview" });
    if (block.type === "section" && block.anchor && (block.label || block.heading)) {
      toc.push({ id: block.anchor, label: block.label || block.heading || "" });
    }
  }
  return toc;
}

/** The header's place in the contents list. */
export const HEADER_ANCHOR = "overview";

/** Words as an address: lowercase, joined by hyphens. */
export function slugify(text: string): string {
  return text
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48)
    .replace(/-+$/, "");
}

export const newBlockId = (): string => `b${Math.random().toString(36).slice(2, 10)}`;

/* ── Validation ───────────────────────────────────────────────────────── */

export type Validation = { ok: true; doc: CaseDoc } | { ok: false; error: string };

const MAX_BLOCKS = 600;
const MAX_DEPTH = 6;

class Invalid extends Error {}
const fail = (message: string): never => {
  throw new Invalid(message);
};

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** A trimmed single-line string, or a failure. */
function str(value: unknown, what: string, max = 300, required = true): string {
  if (value === undefined || value === null) {
    return required ? fail(`${what} is missing`) : "";
  }
  if (typeof value !== "string") return fail(`${what} must be text`);
  // eslint-disable-next-line no-control-regex
  const cleaned = value.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
  if (required && !cleaned) return fail(`${what} is empty`);
  if (cleaned.length > max) return fail(`${what} is too long (${max.toLocaleString("en")} characters at most)`);
  return cleaned;
}
const optStr = (value: unknown, what: string, max = 300): string | undefined =>
  str(value, what, max, false) || undefined;

function oneOf<T extends string>(value: unknown, list: readonly T[], what: string): T | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  return (list as readonly unknown[]).includes(value) ? (value as T) : fail(`${what} is not one of the options`);
}
function bool(value: unknown, what: string): boolean | undefined {
  if (value === undefined || value === null) return undefined;
  return typeof value === "boolean" ? value : fail(`${what} must be on or off`);
}
function strList(value: unknown, what: string, max = 40): string[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > max) return fail(`${what} must be a short list`);
  return value.map((item, i) => str(item, `${what} ${i + 1}`, 400, false)).filter(Boolean);
}
function rich(value: unknown, what: string, required = true): Rich {
  if (typeof value !== "string") return required ? fail(`${what} must be text`) : "";
  const cleaned = sanitizeRich(value);
  if (required && !richToText(cleaned).trim()) return fail(`${what} is empty`);
  if (cleaned.length > 5000) return fail(`${what} is too long (5,000 characters at most)`);
  return cleaned;
}

/** Media lives in /public/images or in the uploads bucket (served at /media). */
export function isMediaPath(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length <= 300 &&
    /^\/(images|media)\/[A-Za-z0-9._+\-/ ]+\.(png|jpe?g|webp|gif|svg|avif|mp4)$/i.test(value) &&
    !value.includes("..")
  );
}
function media(value: unknown, what: string): string {
  return isMediaPath(value) ? value : fail(`${what} is not a media file of this site`);
}
const optMedia = (value: unknown, what: string): string | undefined =>
  value === undefined || value === null || value === "" ? undefined : media(value, what);

function href(value: unknown, what: string): string {
  const url = str(value, what, 500);
  return isSafeHref(url) ? url : fail(`${what} is not a link`);
}
function level(value: unknown, what: string): 3 | 4 | undefined {
  if (value === undefined || value === null) return undefined;
  return value === 3 || value === 4 ? value : fail(`${what} is not one of the options`);
}
function dimension(value: unknown): number | undefined {
  return typeof value === "number" && Number.isInteger(value) && value > 0 && value <= 20000 ? value : undefined;
}

/** Drop keys whose value is undefined, so stored JSON stays small and stable. */
function compact<T extends object>(value: T): T {
  for (const key of Object.keys(value) as (keyof T)[]) {
    if (value[key] === undefined) delete value[key];
  }
  return value;
}

function cleanBlocks(
  input: unknown,
  parent: BlockType | null,
  depth: number,
  seen: Set<string>,
  where: string
): Block[] {
  if (!Array.isArray(input)) return fail(`${where} must be a list of blocks`);
  if (depth > MAX_DEPTH) return fail("Blocks are nested too deep");
  return input.map((raw, i) => cleanBlock(raw, parent, depth, seen, `${where} › block ${i + 1}`));
}

function cleanBlock(raw: unknown, parent: BlockType | null, depth: number, seen: Set<string>, where: string): Block {
  if (!isObject(raw)) return fail(`${where} is not a block`);
  const type = raw.type as BlockType;
  if (typeof type !== "string" || !(type in BLOCK_LABELS)) return fail(`${where} has an unknown type`);
  if (!canContain(parent, type)) {
    return fail(`${where}: a ${BLOCK_LABELS[type].toLowerCase()} cannot go there`);
  }
  const id = str(raw.id, `${where} id`, 40);
  if (!/^[A-Za-z0-9_-]+$/.test(id)) return fail(`${where} has a bad id`);
  if (seen.has(id)) return fail(`${where} repeats the id ${id}`);
  seen.add(id);
  if (seen.size > MAX_BLOCKS) return fail("Too many blocks");
  const at = `${where} (${BLOCK_LABELS[type].toLowerCase()})`;

  switch (type) {
    case "header": {
      const hero = isObject(raw.hero)
        ? { src: media(raw.hero.src, `${at} hero`), alt: str(raw.hero.alt, `${at} hero description`, 400, false) }
        : undefined;
      const link =
        isObject(raw.link) && raw.link.href
          ? { href: href(raw.link.href, `${at} link`), label: str(raw.link.label, `${at} link label`, 80) }
          : undefined;
      const facts = (Array.isArray(raw.facts) ? raw.facts : []).slice(0, 8).map((fact, i) => {
        if (!isObject(fact)) return fail(`${at} fact ${i + 1} is not a fact`);
        return { label: str(fact.label, `${at} fact ${i + 1} label`, 60), lines: strList(fact.lines, `${at} fact line`, 8) };
      });
      return compact<HeaderBlock>({
        type,
        id,
        title: str(raw.title, `${at} title`, 200),
        tags: strList(raw.tags, `${at} tag`, 8),
        hero,
        link,
        facts,
        intro: rich(raw.intro, `${at} introduction`, false),
      });
    }
    case "section": {
      const anchor = optStr(raw.anchor, `${at} anchor`, 60);
      if (anchor && !/^[a-z0-9][a-z0-9-]*$/.test(anchor)) return fail(`${at} anchor must be lowercase words joined by hyphens`);
      if (anchor) {
        // The contents list links to it, so it must be the only one; the header owns "overview".
        // (Kept with the ids: an id cannot start with "#".)
        if (anchor === HEADER_ANCHOR || seen.has(`#${anchor}`)) {
          return fail(`${at} has the same place in the contents list as another part`);
        }
        seen.add(`#${anchor}`);
      }
      return compact<SectionBlock>({
        type,
        id,
        anchor,
        label: optStr(raw.label, `${at} label`, 200),
        heading: optStr(raw.heading, `${at} heading`, 300),
        children: cleanBlocks(raw.children ?? [], type, depth + 1, seen, at),
      });
    }
    case "text": {
      const style = oneOf(raw.style, TEXT_STYLES, `${at} style`);
      return compact<TextBlock>({
        type,
        id,
        html: rich(raw.html, at, false),
        style: style === "body" ? undefined : style,
        level: level(raw.level, `${at} heading size`) === 3 && style === "heading" ? 3 : undefined,
      });
    }
    case "list": {
      if (!Array.isArray(raw.items) || raw.items.length > 40) return fail(`${at} must be a short list`);
      return compact<ListBlock>({
        type,
        id,
        ordered: bool(raw.ordered, `${at} numbering`) || undefined,
        items: raw.items.map((item, i) => rich(item, `${at} item ${i + 1}`, false)),
      });
    }
    case "figure":
      return compact<FigureBlock>({
        type,
        id,
        src: media(raw.src, `${at} media`),
        alt: str(raw.alt, `${at} description`, 400, false),
        caption: optStr(raw.caption, `${at} caption`, 300),
        note: optStr(raw.note, `${at} second caption line`, 300),
        smallSrc: optMedia(raw.smallSrc, `${at} small-screen media`),
        poster: optMedia(raw.poster, `${at} poster`),
        size: oneOf(raw.size, FIGURE_SIZES, `${at} size`),
        ratio: oneOf(raw.ratio, FIGURE_RATIOS, `${at} ratio`),
        fit: oneOf(raw.fit, FIGURE_FITS, `${at} fit`),
        wide: bool(raw.wide, `${at} width`) || undefined,
        panel: bool(raw.panel, `${at} panel`),
        tone: oneOf(raw.tone, TONES, `${at} tone`),
        ground: oneOf(raw.ground, GROUNDS, `${at} background`),
        width: dimension(raw.width),
        height: dimension(raw.height),
        onWhite: bool(raw.onWhite, `${at} background`) || undefined,
      });
    case "columns":
      return {
        type,
        id,
        cols: raw.cols === 2 || raw.cols === 3 || raw.cols === 4 ? raw.cols : fail(`${at} must be two, three or four across`),
        children: cleanBlocks(raw.children ?? [], type, depth + 1, seen, at),
      };
    case "group":
      return compact<GroupBlock>({
        type,
        id,
        gap: oneOf(raw.gap, ["wide"] as const, `${at} spacing`),
        children: cleanBlocks(raw.children ?? [], type, depth + 1, seen, at),
      });
    case "mediaTabs": {
      if (!Array.isArray(raw.items) || raw.items.length < 1 || raw.items.length > 8) {
        return fail(`${at} needs between one and eight tabs`);
      }
      return compact<MediaTabsBlock>({
        type,
        id,
        name: str(raw.name, `${at} name`, 80),
        layout: oneOf(raw.layout, TABS_LAYOUTS, `${at} layout`),
        size: oneOf(raw.size, FIGURE_SIZES, `${at} size`),
        ground: oneOf(raw.ground, GROUNDS, `${at} background`),
        items: raw.items.map((item, i) => {
          if (!isObject(item)) return fail(`${at} tab ${i + 1} is not a tab`);
          return compact({
            label: str(item.label, `${at} tab ${i + 1} label`, 80),
            body: optStr(item.body, `${at} tab ${i + 1} description`, 300),
            src: media(item.src, `${at} tab ${i + 1} media`),
            alt: str(item.alt, `${at} tab ${i + 1} description`, 400, false),
            poster: optMedia(item.poster, `${at} tab ${i + 1} poster`),
          });
        }),
      });
    }
    case "statement":
      return compact<StatementBlock>({
        type,
        id,
        label: optStr(raw.label, `${at} label`, 80),
        accent: bool(raw.accent, `${at} accent`) || undefined,
        quote: bool(raw.quote, `${at} quote`) || undefined,
        note: bool(raw.note, `${at} note`) || undefined,
        ground: oneOf(raw.ground, GROUNDS, `${at} background`),
        html: rich(raw.html, `${at} text`, false),
      });
    case "prosCons":
      return { type, id, pros: strList(raw.pros, `${at} pro`), cons: strList(raw.cons, `${at} con`) };
    case "metrics": {
      if (!Array.isArray(raw.metrics) || raw.metrics.length > 6) return fail(`${at} holds up to six numbers`);
      return compact<MetricsBlock>({
        type,
        id,
        label: optStr(raw.label, `${at} label`, 60),
        metrics: raw.metrics.map((metric, i) => {
          if (!isObject(metric)) return fail(`${at} number ${i + 1} is not a metric`);
          return compact({
            value: str(metric.value, `${at} number ${i + 1}`, 20),
            suffix: optStr(metric.suffix, `${at} number ${i + 1} suffix`, 4),
            label: str(metric.label, `${at} number ${i + 1} label`, 80),
          });
        }),
      });
    }
    case "visual":
      return compact<VisualBlock>({
        type,
        id,
        name: oneOf(raw.name, VISUALS, `${at} visual`) ?? fail(`${at} needs a visual`),
        ground: oneOf(raw.ground, GROUNDS, `${at} background`),
      });
    case "link":
      return { type, id, href: href(raw.href, `${at} address`), label: str(raw.label, `${at} label`, 120) };
    case "nextCase":
      return compact<NextCaseBlock>({
        type,
        id,
        title: str(raw.title, `${at} title`, 200),
        href: href(raw.href, `${at} address`),
        blurb: optStr(raw.blurb, `${at} blurb`, 300),
        image: optMedia(raw.image, `${at} image`),
      });
    case "custom":
      return compact<CustomBlock>({
        type,
        id,
        name: oneOf(raw.name, CUSTOM_PARTS, `${at} part`) ?? fail(`${at} needs a part`),
        ground: oneOf(raw.ground, GROUNDS, `${at} background`),
      });
  }
}

/** The tile's settings, or nothing when none of them is set. */
function cleanTile(raw: unknown): CaseDoc["tile"] {
  if (raw === undefined || raw === null) return undefined;
  if (!isObject(raw)) return fail("Tile settings are not valid");
  const ground = oneOf(raw.ground, GROUNDS, "Tile background");
  return ground ? { ground } : undefined;
}

/**
 * Check a case study and return a clean copy: every string trimmed and
 * bounded, rich text sanitised, options held to the fixed lists, blocks only
 * where they may sit. Run on every write.
 */
export function validateCaseDoc(input: unknown, slug?: CaseSlug): Validation {
  try {
    if (!isObject(input)) fail("Not a case study");
    const raw = input as Record<string, unknown>;
    if (!isCaseSlug(raw.slug)) return fail("Unknown case study");
    if (slug && raw.slug !== slug) return fail("This is a different case study");
    const blocks = cleanBlocks(raw.blocks, null, 0, new Set(), "Case study");
    walkBlocks(blocks, (block) => {
      if (slug && block.type === "custom" && CUSTOM_PART_OF[block.name] !== slug) {
        fail("That special part belongs to another case study");
      }
    });
    // One header, at the top; at most one next-up card, at the bottom.
    if (blocks.filter((block) => block.type === "header").length !== 1) fail("A case study has one header");
    if (blocks[0]?.type !== "header") fail("The header comes first");
    if (blocks.filter((block) => block.type === "nextCase").length > 1) fail("A case study has one next-up card");
    const next = blocks.findIndex((block) => block.type === "nextCase");
    if (next >= 0 && next !== blocks.length - 1) fail("The next-up card comes last");
    return {
      ok: true,
      doc: compact<CaseDoc>({
        slug: raw.slug,
        title: str(raw.title, "Page title", 120),
        description: str(raw.description, "Page description", 400, false),
        tile: cleanTile(raw.tile),
        blocks,
      }),
    };
  } catch (error) {
    if (error instanceof Invalid) return { ok: false, error: error.message };
    throw error;
  }
}
