/*
  The case-study editor. The page shows the draft drawn by the server with
  the real components; this script makes it editable in place:

  - text is edited where it stands (plain text, or text with bold, italic
    and links), and read back into the case study as it is typed;
  - a block is selected with a click (or from the outline, or with Alt and
    the arrow keys) and gets a toolbar: move, options, add, duplicate,
    delete, select the block it is in;
  - anything that changes structure or options is applied to the case study,
    which the server draws again; blocks that did not change keep their
    elements, so nothing flickers;
  - the draft is saved on its own a moment after each change, and again if
    that fails; Publish is a separate, confirmed step.

  The case study (`doc`) is the source of truth; the page is a drawing of it.
*/
import { api, Unauthorized, whenSignedIn } from "./auth";
import {
  BLOCK_LABELS,
  HEADER_ANCHOR,
  canContain,
  escapeHtml,
  isCaseSlug,
  isContainer,
  isSafeHref,
  newBlockId,
  renderRich,
  richToText,
  sanitizeRich,
  slugify,
  validateCaseDoc,
  walkBlocks,
  type Block,
  type BlockType,
  type CaseDoc,
  type CaseSlug,
  type ContainerBlock,
} from "../../lib/case-blocks";
import { GROUNDS, GROUND_LABELS, isGround, type Ground } from "../../lib/grounds";
import {
  ADDABLE,
  HINTS,
  NEEDS_MEDIA,
  OPTIONS,
  PAGE_OPTIONS,
  customLabel,
  customPartsFor,
  inlineFields,
  makeBlock,
  type Option,
} from "./case-schema";

interface MediaItem {
  src: string;
  width?: number;
  height?: number;
  onWhite?: boolean;
}
interface Revision {
  id: number;
  createdAt: number;
  note: string;
}
interface Place {
  block: Block;
  parent: ContainerBlock | null;
  siblings: Block[];
  index: number;
}
type Bag = Record<string, unknown>;

const $ = <T extends HTMLElement = HTMLElement>(selector: string, root: ParentNode = document) =>
  root.querySelector<T>(selector);

function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<Record<string, string | boolean>> = {},
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === false || value === undefined) continue;
    if (key === "class") el.className = String(value);
    else if (key === "text") el.textContent = String(value);
    else el.setAttribute(key, value === true ? "" : String(value));
  }
  el.append(...children);
  return el;
}

const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const when = (ms: number) =>
  new Date(ms).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

/* ── State ────────────────────────────────────────────────────────────── */

let slug: CaseSlug;
let doc: CaseDoc;
/** What Publish would replace: the published version, or the page as first built. */
let published: CaseDoc;
let publishedAt: number | null = null;
/** Whether visitors see published case studies yet (see case-server). */
let publishedIsPublic = false;
let media: MediaItem[] = [];
let uploads = false;
let revisions: Revision[] = [];

let canvas: HTMLElement;
let overlay: HTMLElement;
let tools: HTMLElement;
let panel: HTMLElement;
let statusEl: HTMLElement;
let liveEl: HTMLElement;

/** Each block's element on the canvas, and the HTML the server drew it as. */
const els = new Map<string, HTMLElement>();
const drawn = new WeakMap<HTMLElement, string>();
let activeId: string | null = null;
let hoverEl: HTMLElement | null = null;

const undoStack: string[] = [];
const redoStack: string[] = [];
let dirty = false;
let saveTimer = 0;
let retryTimer = 0;
let saveChain: Promise<boolean> = Promise.resolve(true);
let saving = false;
let renderSeq = 0;
let renderTimer = 0;
const loadedScripts = new Set<string>();

/* ── The case study ───────────────────────────────────────────────────── */

function locate(id: string, within: CaseDoc = doc): Place | null {
  let found: Place | null = null;
  walkBlocks(within.blocks, (block, parent, index, siblings) => {
    if (block.id === id) found = { block, parent, siblings, index };
  });
  return found;
}

function reId(block: Block): Block {
  const copy = structuredClone(block);
  walkBlocks([copy], (b) => {
    b.id = newBlockId();
  });
  return copy;
}

function getPath(target: Bag, key: string): unknown {
  return key.split(".").reduce<unknown>((value, part) => (value as Bag | undefined)?.[part], target);
}

/** Set a dotted key; an empty value removes it. */
function setPath(target: Bag, key: string, value: unknown): void {
  const parts = key.split(".");
  const last = parts.pop()!;
  let at = target;
  for (const part of parts) {
    if (typeof at[part] !== "object" || at[part] === null) {
      if (value === undefined || value === "") return;
      at[part] = {};
    }
    at = at[part] as Bag;
  }
  if (value === undefined || value === "") delete at[last];
  else at[last] = value;
}

/** Drop the parts of a header that have been emptied. */
function prune(block: Bag): void {
  const hero = block.hero as Bag | undefined;
  if (hero && !hero.src) delete block.hero;
  const link = block.link as Bag | undefined;
  if (link && !link.href && !link.label) delete block.link;
}

/** A validation message without the path that leads to the block. */
function friendly(error: string): string {
  const text = error.replace(/^(?:.*› block \d+)?\s*(?:\(([^)]+)\))?:?\s*/, (_whole, type?: string) => (type ? `${type} ` : ""));
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** The block a validation message is about, from the path it starts with. */
function blockNamedIn(error: string): string | null {
  const path = error.match(/› block \d+/g);
  if (!path) return null;
  let list: Block[] = doc.blocks;
  let found: Block | undefined;
  for (const step of path) {
    found = list[Number(step.slice(8)) - 1];
    if (!found) return null;
    list = isContainer(found) ? found.children : [];
  }
  return found?.id ?? null;
}

/* ── Status, saving, undo ─────────────────────────────────────────────── */

/** Where saving stands: "Saved", "Saving…" or "Not saved: why". Always in the bar. */
function setStatus(text: string, error = false) {
  statusEl.textContent = text;
  statusEl.toggleAttribute("data-error", error);
  const retry = $<HTMLButtonElement>("[data-ed-save]");
  if (retry) retry.hidden = !error;
}

/** The case study with every value in its settled form, to compare two of them. */
function settled(value: CaseDoc): string {
  const result = validateCaseDoc(value, slug);
  return JSON.stringify(result.ok ? result.doc : value);
}

/** Where publishing stands, beside the save status, and whether there is anything to publish. */
function syncLive() {
  const same = settled(doc) === JSON.stringify(published);
  liveEl.textContent = same
    ? publishedAt
      ? `Published ${when(publishedAt)}`
      : "No changes to publish"
    : publishedAt
      ? "Changes not published yet"
      : "Not published yet";
  liveEl.toggleAttribute("data-pending", !same);
  const button = $<HTMLButtonElement>("[data-ed-publish]");
  if (button) button.disabled = same;
  const header = doc.blocks.find((block) => block.type === "header");
  $("[data-ed-title]")!.textContent = header?.type === "header" && header.title ? header.title : doc.title;
}

function touch() {
  dirty = true;
  setStatus("Saving…");
  clearTimeout(saveTimer);
  clearTimeout(retryTimer);
  saveTimer = window.setTimeout(() => void save(), 1200);
  syncLive();
}

/** Keep what the case study is now, so Undo can come back to it. */
function record(snapshot = JSON.stringify(doc)) {
  undoStack.push(snapshot);
  if (undoStack.length > 80) undoStack.shift();
  redoStack.length = 0;
  syncBar();
}

async function timeTravel(from: string[], to: string[]) {
  const state = from.pop();
  if (!state) return;
  to.push(JSON.stringify(doc));
  doc = JSON.parse(state) as CaseDoc;
  focusSnapshot = null;
  closePanel();
  touch();
  syncBar();
  await render();
}
const undo = () => timeTravel(undoStack, redoStack);
const redo = () => timeTravel(redoStack, undoStack);

/** Save the draft now. Saves run one after another; resolves false if it failed. */
function save(): Promise<boolean> {
  clearTimeout(saveTimer);
  clearTimeout(retryTimer);
  saveChain = saveChain.then(async () => {
    if (!dirty) return true;
    dirty = false;
    saving = true;
    setStatus("Saving…");
    // A failure that is not about the content is tried again by itself.
    const again = (why: string, retry: boolean) => {
      dirty = true;
      setStatus(`Not saved: ${why}`, true);
      if (retry) retryTimer = window.setTimeout(() => void save(), 5000);
      return false;
    };
    try {
      const res = await api(`/api/admin/case-studies/${slug}`, { method: "PUT", body: JSON.stringify(doc) });
      if (res.status === 400) {
        const why = await res.text();
        const id = blockNamedIn(why);
        if (id && id !== activeId) toast("One block is keeping the draft from being saved.", { label: "Show it", run: () => selectBlock(id) });
        return again(friendly(why), false);
      }
      if (res.status === 413) return again("the page has grown too large. Take something out.", false);
      if (!res.ok) return again("the server did not take it. Trying again…", true);
      if (!dirty) setStatus("Saved");
      return true;
    } catch (error) {
      if (error instanceof Unauthorized) return again("sign in again and it will be saved.", false);
      return again("no connection. Trying again…", true);
    } finally {
      saving = false;
    }
  });
  return saveChain;
}

/** A last save as the page goes away, for a change made in the moment before. */
function saveOnLeave() {
  if (!dirty) return;
  let token = "";
  try {
    token = localStorage.getItem("admin_token") ?? "";
  } catch {
    /* nothing stored */
  }
  const body = JSON.stringify(doc);
  if (!token || body.length > 60_000) return; // a request that outlives the page may carry 64 KB
  void fetch(`/api/admin/case-studies/${slug}`, {
    method: "PUT",
    keepalive: true,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body,
  }).catch(() => {});
}

function syncBar() {
  const undoBtn = $<HTMLButtonElement>("[data-ed-undo]");
  if (undoBtn) undoBtn.disabled = undoStack.length === 0;
  const redoBtn = $<HTMLButtonElement>("[data-ed-redo]");
  if (redoBtn) redoBtn.disabled = redoStack.length === 0;
}

/* ── Drawing ──────────────────────────────────────────────────────────── */

const MARK = /^block:([\w-]+):(\w+)$/;

/** Every block marker under a node, with the element that follows it. */
function marked(root: ParentNode): { id: string; type: string; el: HTMLElement }[] {
  const out: { id: string; type: string; el: HTMLElement }[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_COMMENT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const match = MARK.exec(node.nodeValue ?? "");
    let el = node.nextSibling;
    while (el && el.nodeType !== Node.ELEMENT_NODE) el = el.nextSibling;
    if (match && el instanceof HTMLElement) out.push({ id: match[1]!, type: match[2]!, el });
  }
  return out;
}

/** Run the scripts the server sent with the blocks, once each. */
async function runScripts(root: DocumentFragment): Promise<void> {
  const pending: Promise<void>[] = [];
  root.querySelectorAll("script").forEach((old) => {
    old.remove();
    const key = old.src || old.textContent || "";
    if (!key || loadedScripts.has(key)) return;
    loadedScripts.add(key);
    const script = document.createElement("script");
    if (old.type) script.type = old.type;
    if (old.src) {
      script.src = old.src;
      pending.push(
        new Promise((resolve) => {
          script.addEventListener("load", () => resolve());
          script.addEventListener("error", () => resolve());
        })
      );
    } else {
      script.textContent = old.textContent;
    }
    document.head.append(script);
  });
  await Promise.all(pending);
}

function scheduleRender(delay = 0) {
  clearTimeout(renderTimer);
  renderTimer = window.setTimeout(() => void render(), delay);
}

/** Ask the server to draw the case study and put the result on the canvas. */
/* Keys typed in the page while a drawing is on its way, to be typed once it
   has landed and the caret is where it belongs ("\n" is Enter, "\b" is
   Backspace). Without this, what is typed straight after Enter would go into
   the paragraph being left. Null when no drawing is awaited. */
let held: string | null = null;

function releaseHeld() {
  let keys = held ?? "";
  held = null;
  while (keys) {
    const field = fieldOf(document.activeElement);
    if (!field) return;
    const key = keys[0]!;
    if (key === "\n" || key === "\b") {
      keys = keys.slice(1);
      const event = new KeyboardEvent("keydown", { key: key === "\n" ? "Enter" : "Backspace", cancelable: true });
      onFieldKeydown(event, field);
      if (held !== null) {
        held = keys + held; // that started another drawing: the rest waits for it
        return;
      }
      if (key === "\b" && !event.defaultPrevented) document.execCommand("delete");
    } else {
      const run = /^[^\n\b]+/.exec(keys)![0];
      keys = keys.slice(run.length);
      document.execCommand("insertText", false, run);
    }
  }
}

/** Draw the case study from `doc`. The latest call wins; keys typed meanwhile are held. */
async function render(): Promise<void> {
  clearTimeout(renderTimer);
  const seq = ++renderSeq;
  held ??= "";
  try {
    await draw(seq);
  } finally {
    // After whoever awaited this has placed the caret.
    if (seq === renderSeq) window.setTimeout(releaseHeld, 0);
  }
}

async function draw(seq: number): Promise<void> {
  let html: string;
  try {
    const res = await api(`/admin/case-studies/${slug}/fragment`, { method: "POST", body: JSON.stringify(doc) });
    if (seq !== renderSeq) return;
    if (!res.ok) return; // what is wrong with it is said when the save is refused
    html = await res.text();
  } catch {
    return;
  }
  if (seq !== renderSeq) return;

  const template = document.createElement("template");
  template.innerHTML = html;
  await runScripts(template.content);
  if (seq !== renderSeq) return;

  // A block the server drew exactly as before keeps the element it has.
  const focus = focusedField();
  const fresh = marked(template.content);
  const htmlOf = new Map(fresh.map((entry) => [entry.el, entry.el.outerHTML]));
  for (const { id, el } of fresh) {
    if (!template.content.contains(el)) continue; // inside a block already swapped
    const old = els.get(id);
    const source = htmlOf.get(el)!;
    if (old && drawn.get(old) === source) el.replaceWith(old);
    else drawn.set(el, source);
  }

  canvas.replaceChildren(template.content);
  decorate();
  document.dispatchEvent(new Event("astro:page-load"));
  // A video that was taken out and put back has stopped.
  canvas.querySelectorAll<HTMLVideoElement>("video[autoplay], video[data-media][data-active]").forEach((video) => {
    if (video.paused) video.play().catch(() => {});
  });
  const selected = activeId;
  if (focus) focusField(focus.id, focus.key, focus.index, focus.offset);
  setActive(selected && els.has(selected) ? selected : null);
}

/** Find each block's element again and make its text editable. */
function decorate() {
  els.clear();
  for (const { id, type, el } of marked(canvas)) {
    els.set(id, el);
    el.dataset.blockId = id;
    el.dataset.blockType = type;
  }
  walkBlocks(doc.blocks, (block) => {
    const el = els.get(block.id);
    if (!el) return;
    const empty =
      (isContainer(block) && block.children.length === 0) ||
      (block.type === "list" && block.items.length === 0) ||
      (block.type === "prosCons" && block.pros.length + block.cons.length === 0);
    el.toggleAttribute("data-ed-empty", empty);
    if (empty) el.dataset.edEmptyLabel = `Empty ${BLOCK_LABELS[block.type].toLowerCase()}`;
    for (const field of inlineFields(block)) {
      const nodes =
        field.selector === ":scope" ? [el] : Array.from(el.querySelectorAll<HTMLElement>(field.selector));
      nodes.forEach((node, i) => {
        // A place kept for text that is not there yet (see BlockRenderer).
        if (node.textContent === "\u200b") node.replaceChildren();
        node.setAttribute("contenteditable", field.rich ? "true" : "plaintext-only");
        node.dataset.edField = field.key;
        node.dataset.edPlaceholder = field.placeholder;
        node.toggleAttribute("data-ed-rich", Boolean(field.rich));
        if (field.each) node.dataset.edIndex = String(i);
        node.spellcheck = true;
      });
    }
  });
  canvas.toggleAttribute("data-ed-blank", doc.blocks.length === 0);
}

/* ── Text edited in place ─────────────────────────────────────────────── */

interface FieldRef {
  el: HTMLElement;
  id: string;
  key: string;
  index?: number;
  rich: boolean;
}

function fieldOf(node: EventTarget | Node | null): FieldRef | null {
  const start = node instanceof Element ? node : node instanceof Node ? node.parentElement : null;
  const el = start?.closest<HTMLElement>("[data-ed-field]");
  const blockEl = el?.closest<HTMLElement>("[data-block-id]");
  if (!el || !blockEl || !canvas.contains(el)) return null;
  return {
    el,
    id: blockEl.dataset.blockId!,
    key: el.dataset.edField!,
    index: el.dataset.edIndex === undefined ? undefined : Number(el.dataset.edIndex),
    rich: el.hasAttribute("data-ed-rich"),
  };
}

function caretOffset(el: HTMLElement): number {
  const selection = getSelection();
  if (!selection?.rangeCount || !el.contains(selection.focusNode)) return 0;
  const range = document.createRange();
  range.selectNodeContents(el);
  range.setEnd(selection.focusNode!, selection.focusOffset);
  return range.toString().length;
}

function focusedField(): { id: string; key: string; index?: number; offset: number } | null {
  const field = fieldOf(document.activeElement);
  return field ? { id: field.id, key: field.key, index: field.index, offset: caretOffset(field.el) } : null;
}

/** Put the caret in a block's text, `offset` characters in (Infinity: at the end). */
function focusField(id: string, key?: string, index?: number, offset = 0) {
  const root = els.get(id);
  if (!root) return;
  const candidates = [root, ...Array.from(root.querySelectorAll<HTMLElement>("[data-ed-field]"))].filter(
    (el) =>
      el.dataset.edField !== undefined &&
      el.closest("[data-block-id]") === root &&
      (key === undefined || el.dataset.edField === key) &&
      (index === undefined || el.dataset.edIndex === String(index))
  );
  const el = candidates[0];
  if (!el) return;
  el.focus({ preventScroll: true });
  const range = document.createRange();
  range.selectNodeContents(el);
  let left = offset;
  let placed = false;
  if (Number.isFinite(offset)) {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const length = node.nodeValue?.length ?? 0;
      if (left <= length) {
        range.setStart(node, left);
        placed = true;
        break;
      }
      left -= length;
    }
  }
  range.collapse(placed);
  const selection = getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}

/** A snapshot is taken when a text is focused and kept for Undo at its first change. */
let focusSnapshot: string | null = null;
/** The text last typed in and when, so that each stretch of typing is one step of Undo. */
let lastTypedIn: { el: HTMLElement; at: number } | null = null;

function readField(field: FieldRef) {
  const place = locate(field.id);
  if (!place) return;
  const text = field.el.textContent ?? "";
  if (!text.trim() && field.el.childNodes.length) field.el.replaceChildren(); // let the placeholder show
  // What is on screen is no longer what the server drew, here or in what holds it:
  // the next drawing must not take these elements for unchanged (as after Undo).
  for (
    let el = field.el.closest<HTMLElement>("[data-block-id]");
    el;
    el = el.parentElement?.closest<HTMLElement>("[data-block-id]") ?? null
  ) {
    drawn.delete(el);
  }
  const value = field.rich ? sanitizeRich(field.el.innerHTML) : text.replace(/\s+/g, " ").trim();
  const block = place.block as unknown as Bag;
  const now = performance.now();
  if (focusSnapshot) {
    record(focusSnapshot);
    focusSnapshot = null;
  } else if (lastTypedIn?.el !== field.el || now - lastTypedIn.at > 1000) {
    record(); // typing picked up again after a pause, or without the text having been focused first
  }
  lastTypedIn = { el: field.el, at: now };
  // The options form, if it is open on this block, hears of it too.
  const targets = formWork?.id === field.id ? [block, formWork.work] : [block];
  for (const target of targets) {
    if (field.index !== undefined) {
      const list = target[field.key] as string[];
      list[field.index] = value;
    } else if (value === "" && !field.rich && field.key !== "title") {
      delete target[field.key];
    } else {
      target[field.key] = value;
    }
  }
  if (formWork?.id === field.id && field.index === undefined) {
    const input = Array.from(panel.querySelectorAll<HTMLInputElement>("[data-path]")).find(
      (el) => el.dataset.path === field.key
    );
    if (input && "value" in input) input.value = value;
  }
  touch();
}

/** Cut a rich text in two at the caret. */
function splitAtCaret(el: HTMLElement): [string, string] | null {
  const selection = getSelection();
  if (!selection?.rangeCount) return null;
  const range = selection.getRangeAt(0);
  if (!el.contains(range.startContainer)) return null;
  range.deleteContents();
  const tail = document.createRange();
  tail.selectNodeContents(el);
  tail.setStart(range.startContainer, range.startOffset);
  const holder = document.createElement("div");
  holder.append(tail.extractContents());
  return [sanitizeRich(el.innerHTML), sanitizeRich(holder.innerHTML)];
}

function onFieldKeydown(event: KeyboardEvent, field: FieldRef) {
  const place = locate(field.id);
  if (!place) return;
  const { block } = place;

  if (event.key === "Enter") {
    event.preventDefault();
    if (event.shiftKey || event.isComposing) return;
    if (block.type === "text" && field.key === "html") {
      const parts = splitAtCaret(field.el);
      if (!parts) return;
      const next: Block = { type: "text", id: newBlockId(), html: parts[1] };
      void change(() => {
        block.html = parts[0];
        place.siblings.splice(place.index + 1, 0, next);
      }).then(() => {
        setActive(next.id);
        focusField(next.id, "html");
      });
    } else if (block.type === "list" && field.index !== undefined) {
      const parts = splitAtCaret(field.el);
      if (!parts) return;
      const at = field.index;
      void change(() => {
        block.items.splice(at, 1, parts[0], parts[1]);
      }).then(() => focusField(block.id, "items", at + 1));
    }
    return;
  }

  if (event.key === "Backspace" && !(field.el.textContent ?? "").trim()) {
    if (block.type === "text") {
      event.preventDefault();
      const before = place.siblings[place.index - 1];
      removeBlock(block.id, false);
      if (before) {
        void renderDone().then(() => {
          setActive(before.id);
          focusField(before.id, undefined, undefined, Infinity);
        });
      }
    } else if (block.type === "list" && field.index !== undefined && block.items.length > 1) {
      event.preventDefault();
      const at = field.index;
      void change(() => {
        block.items.splice(at, 1);
      }).then(() => focusField(block.id, "items", Math.max(0, at - 1), Infinity));
    }
    return;
  }

  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k" && field.rich) {
    event.preventDefault();
    openLinkInput();
  }
}

let lastRender: Promise<void> = Promise.resolve();
const renderDone = () => lastRender;

/* ── Selecting a block ────────────────────────────────────────────────── */

const blockAt = (node: EventTarget | null): HTMLElement | null =>
  node instanceof Element ? node.closest<HTMLElement>("[data-block-id]") : null;

/** The header stays first and the next-up card last: the top-level places between them. */
function topRange(): { first: number; last: number } {
  const first = doc.blocks[0]?.type === "header" ? 1 : 0;
  const next = doc.blocks.findIndex((block) => block.type === "nextCase");
  return { first, last: next < 0 ? doc.blocks.length : next };
}

/** What may be done with a block where it stands. */
function abilities(place: Place) {
  const fixed = place.block.type === "header" || place.block.type === "nextCase";
  const top = place.parent === null ? topRange() : null;
  return {
    move: !fixed,
    up: !fixed && place.index > (top ? top.first : 0),
    down: !fixed && place.index < (top ? top.last : place.siblings.length) - 1,
    duplicate: !fixed,
    remove: place.block.type !== "header",
  };
}

function setActive(id: string | null) {
  if (activeId && activeId !== id) els.get(activeId)?.removeAttribute("data-ed-active");
  activeId = id;
  const el = id ? els.get(id) : null;
  const place = id ? locate(id) : null;
  if (!el || !place) {
    activeId = null;
    tools.hidden = true;
    syncOutline();
    return;
  }
  el.setAttribute("data-ed-active", "");
  tools.hidden = false;
  const can = abilities(place);
  const tool = (act: string) => $<HTMLButtonElement>(`[data-act="${act}"]`, tools)!;
  $("[data-type]", tools)!.textContent = blockName(place.block);
  $("[data-move]", tools)!.hidden = !can.move;
  // Not `disabled`: a button that has the keyboard's focus keeps it at the end of the list.
  tool("up").setAttribute("aria-disabled", String(!can.up));
  tool("down").setAttribute("aria-disabled", String(!can.down));
  tool("duplicate").hidden = !can.duplicate;
  tool("delete").hidden = !can.remove;
  const parent = tool("parent");
  parent.hidden = place.parent === null;
  if (place.parent) parent.textContent = `Select its ${BLOCK_LABELS[place.parent.type].toLowerCase()}`;
  placeTools();
  syncOutline();
}

/** What a block is called: its kind, or for a special part its own name. */
function blockName(block: Block): string {
  return block.type === "custom" ? customLabel(block.name) : BLOCK_LABELS[block.type];
}

/** Select a block from the keyboard or the outline: bring it into view and hand the keyboard its toolbar. */
function selectBlock(id: string) {
  setActive(id);
  els.get(id)?.scrollIntoView({ block: "center", behavior: reducedMotion() ? "auto" : "smooth" });
  // The toolbar takes the keyboard, not one of its buttons: Tab goes to the first of them.
  tools.focus({ preventScroll: true });
}

/** Every block in the order it is read, containers before what they hold. */
function blockOrder(): Block[] {
  const order: Block[] = [];
  walkBlocks(doc.blocks, (block) => order.push(block));
  return order;
}

function selectBy(step: -1 | 1) {
  const order = blockOrder();
  const at = activeId ? order.findIndex((block) => block.id === activeId) : -1;
  const next = order[at < 0 ? (step > 0 ? 0 : order.length - 1) : at + step];
  if (next) selectBlock(next.id);
}

/**
 * The toolbar stands in the margin to the right of the column, level with
 * the selected block and never off screen while the block is on it. Where
 * there is no margin (a narrow window) it lies above the block instead.
 */
function placeTools() {
  const el = activeId ? els.get(activeId) : null;
  if (!el || tools.hidden) return;
  const rect = el.getBoundingClientRect();
  const column = canvas.getBoundingClientRect();
  const gap = 16;
  const bar = $("[data-ed-bar]")?.getBoundingClientRect().bottom ?? 0;
  tools.toggleAttribute("data-side", true);
  const side = column.right + gap + tools.offsetWidth <= document.documentElement.clientWidth - gap;
  tools.toggleAttribute("data-side", side);
  if (side) {
    const top = Math.max(rect.top, bar + gap);
    const lowest = Math.max(rect.top, rect.bottom - tools.offsetHeight);
    tools.style.top = `${Math.min(top, lowest) + scrollY}px`;
    tools.style.left = `${column.right + gap + scrollX}px`;
  } else {
    // Above the block, or held under the top bar while a tall block scrolls by.
    const maxLeft = document.documentElement.clientWidth - tools.offsetWidth - gap / 2;
    const above = rect.top - tools.offsetHeight - gap / 2;
    const held = Math.min(Math.max(above, Math.max(bar, 0) + gap / 2), rect.bottom - tools.offsetHeight);
    tools.style.top = `${Math.max(Math.max(above, held) + scrollY, 0)}px`;
    tools.style.left = `${Math.max(gap / 2, Math.min(rect.left + scrollX, maxLeft))}px`;
  }
}

/* ── Changing structure ───────────────────────────────────────────────── */

/** Apply a change to the case study, then draw it. */
function change(apply: () => void): Promise<void> {
  record();
  focusSnapshot = null;
  apply();
  touch();
  lastRender = render();
  return lastRender;
}

function moveBy(id: string, step: -1 | 1) {
  const place = locate(id);
  if (!place) return;
  const can = abilities(place);
  if (step < 0 ? !can.up : !can.down) return;
  const to = place.index + step;
  void change(() => {
    place.siblings.splice(place.index, 1);
    place.siblings.splice(to, 0, place.block);
  });
}

function insertBlock(block: Block, target: { parent: ContainerBlock | null; index: number }) {
  const siblings = target.parent ? target.parent.children : doc.blocks;
  let index = target.index;
  if (!target.parent) {
    const { first, last } = topRange();
    index = block.type === "nextCase" ? doc.blocks.length : Math.min(Math.max(index, first), last);
  }
  void change(() => {
    siblings.splice(index, 0, block);
  }).then(() => {
    setActive(block.id);
    els.get(block.id)?.scrollIntoView({ block: "nearest", behavior: reducedMotion() ? "auto" : "smooth" });
    // Somewhere to type straight away, or else its options.
    if (inlineFields(block).length && els.get(block.id)?.matches("[data-ed-field], :has([data-ed-field])")) focusField(block.id);
    else {
      fillFirst = true;
      openOptions(block.id);
    }
  });
}

function duplicateBlock(id: string) {
  const place = locate(id);
  if (!place || !abilities(place).duplicate) return;
  const copy = reId(place.block);
  // A copy is not in the contents list until it is put there: two parts cannot share a place in it.
  walkBlocks([copy], (block) => {
    if (block.type === "section") delete block.anchor;
  });
  insertBlock(copy, { parent: place.parent, index: place.index + 1 });
}

function removeBlock(id: string, announce = true) {
  const place = locate(id);
  if (!place || !abilities(place).remove) return;
  const label = blockName(place.block);
  if (activeId === id) setActive(null);
  closePanel();
  void change(() => {
    place.siblings.splice(place.index, 1);
  });
  if (announce) toast(`${label} deleted.`, { label: "Undo", run: () => void undo() });
}

/* ── Toast ────────────────────────────────────────────────────────────── */

let toastTimer = 0;
function toast(text: string, action?: { label: string; run: () => void }) {
  const el = $("[data-ed-toast]")!;
  el.replaceChildren(h("span", { text }));
  if (action) {
    const button = h("button", { class: "ed-toast__action", type: "button", text: action.label });
    button.addEventListener("click", () => {
      el.hidden = true;
      action.run();
    });
    el.append(button);
  }
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => (el.hidden = true), action ? 8000 : 4000);
}

/* ── The side panel: options, add, page details, history ──────────────── */

let panelKind: string | null = null;
/** The loose copy an open options form is editing, and whose block it is. */
let formWork: { id: string | null; work: Bag } | null = null;

/** The button that opened the panel, to hand the keyboard back to when it closes. */
let panelOpener: HTMLElement | null = null;
/** Set before opening the options of a block just added. */
let fillFirst = false;

function closePanel() {
  const inside = panel.contains(document.activeElement);
  panel.hidden = true;
  panel.replaceChildren();
  panelKind = null;
  formWork = null;
  syncPressed();
  if (inside && panelOpener?.isConnected) panelOpener.focus({ preventScroll: true });
  panelOpener = null;
}

/** The bar's buttons that open a panel show which one is open. */
function syncPressed() {
  const pairs: [string, string][] = [
    ["[data-ed-outline]", "outline"],
    ["[data-ed-page]", "page"],
    ["[data-ed-history]", "history"],
    ["[data-ed-add]", "add"],
  ];
  for (const [selector, kind] of pairs) $(selector)?.setAttribute("aria-pressed", String(panelKind === kind));
}

function openPanel(kind: string, title: string, body: Node[]) {
  const from = document.activeElement as HTMLElement | null;
  if (from?.closest("[data-ed-bar], .ed-tools")) panelOpener = from;
  panelKind = kind;
  formWork = null;
  const close = h("button", { class: "admin-btn", type: "button", text: "Close" });
  close.addEventListener("click", closePanel);
  panel.replaceChildren(
    h("div", { class: "ed-panel__head" }, h("h2", { class: "t-lead c-ink", text: title }), close),
    ...body
  );
  panel.hidden = false;
  panel.scrollTop = 0;
  panel.setAttribute("aria-label", title);
  syncPressed();
  // The keyboard goes with it: in the page's order the panel is a long way from
  // its button. Opened for a block just added, it starts in the first box to fill in.
  const first = fillFirst ? panel.querySelector<HTMLElement>("input, textarea") : null;
  fillFirst = false;
  (first ?? panel).focus({ preventScroll: true });
  // As a sheet along the bottom it must not cover the block it is about.
  const el = activeId ? els.get(activeId) : null;
  if (el && panel.getBoundingClientRect().left === 0) {
    const over = Math.min(el.getBoundingClientRect().bottom, el.getBoundingClientRect().top + 160) - panel.getBoundingClientRect().top;
    if (over > -16) scrollBy({ top: over + 16, behavior: reducedMotion() ? "auto" : "smooth" });
  }
}

/**
 * A form for a list of options over `work`, a loose copy of the thing being
 * edited. `changed(structural)` is called after each edit; a structural edit
 * is one that can show or hide other options, so the form is built again.
 */
function buildForm(
  options: Option[],
  work: Bag,
  parent: BlockType | null,
  changed: (structural: boolean, path?: string) => void,
  prefix = ""
): HTMLElement {
  const form = h("div", { class: "ed-form" });
  for (const option of options) {
    if (option.when && !option.when(work, parent)) continue;
    const path = `${prefix}${option.key}`;
    const value = getPath(work, option.key);

    if (option.kind === "text") {
      const input = option.multiline
        ? h("textarea", { class: "admin-input", rows: "3" })
        : h("input", { class: "admin-input", type: "text" });
      input.value = typeof value === "string" ? value : "";
      if (option.placeholder) input.placeholder = option.placeholder;
      input.dataset.path = path;
      input.addEventListener("input", () => {
        setPath(work, option.key, input.value);
        changed(false, path);
      });
      form.append(h("label", { class: "admin-field" }, h("span", { class: "t-body c-mute", text: option.label }), input));
    } else if (option.kind === "lines") {
      const input = h("textarea", { class: "admin-input", rows: "3" });
      input.value = Array.isArray(value) ? value.join("\n") : "";
      input.dataset.path = path;
      input.addEventListener("input", () => {
        work[option.key] = input.value
          .split("\n")
          .map((line) => line.trim())
          .filter(Boolean);
        changed(false, path);
      });
      form.append(h("label", { class: "admin-field" }, h("span", { class: "t-body c-mute", text: option.label }), input));
    } else if (option.kind === "toggle") {
      const input = h("input", { type: "checkbox" });
      input.checked = value === true;
      input.dataset.path = path;
      input.addEventListener("change", () => {
        setPath(work, option.key, input.checked ? true : undefined);
        changed(true);
      });
      form.append(h("label", { class: "ed-check" }, input, h("span", { text: option.label })));
    } else if (option.kind === "contents") {
      // In the contents list or not; the name it goes by there is made from its label.
      const input = h("input", { type: "checkbox" });
      input.checked = typeof value === "string" && value !== "";
      input.dataset.path = path;
      input.addEventListener("change", () => {
        const own = String(work.id ?? "");
        if (input.checked) {
          // Back to the name it had, so links to that part of the page keep working.
          work.anchor = freeAnchor(formerAnchor(own) ?? String(work.label || work.heading || "part"), own);
        } else {
          if (typeof work.anchor === "string") lastAnchor.set(own, work.anchor);
          delete work.anchor;
        }
        changed(true);
      });
      form.append(h("label", { class: "ed-check" }, input, h("span", { text: option.label })));
    } else if (option.kind === "choice") {
      const set = (next: unknown) => {
        if (next === undefined) setPath(work, option.key, undefined);
        else work[option.key] = next;
        changed(true);
      };
      let control: HTMLElement;
      if (option.options.length > 5) {
        const select = h("select", { class: "admin-input" });
        option.options.forEach((item, i) => {
          const entry = h("option", { value: String(i), text: item.label });
          entry.selected = item.value === value;
          select.append(entry);
        });
        select.dataset.path = path;
        select.addEventListener("change", () => set(option.options[Number(select.value)]?.value));
        control = select;
      } else {
        control = h("div", { class: "ed-seg", role: "group", "aria-label": option.label });
        option.options.forEach((item, i) => {
          const button = h("button", {
            class: "admin-btn",
            type: "button",
            text: item.label,
            "aria-pressed": String(item.value === value),
          });
          button.dataset.path = `${path}#${i}`;
          button.addEventListener("click", () => set(item.value));
          control.append(button);
        });
      }
      form.append(h("div", { class: "admin-field" }, h("span", { class: "t-body c-mute", text: option.label }), control));
    } else if (option.kind === "ground") {
      // The default, then a swatch of each painting; the name of the one chosen is said under them.
      const chosen = isGround(value) ? value : undefined;
      const pick = (next: Ground | undefined) => {
        setPath(work, option.key, next);
        changed(true);
      };
      const auto = h("button", { class: "admin-btn", type: "button", text: option.auto, "aria-pressed": String(!chosen) });
      auto.dataset.path = `${path}#auto`;
      auto.addEventListener("click", () => pick(undefined));
      const swatches = h("div", { class: "ed-grounds__row" });
      for (const ground of GROUNDS) {
        const button = h(
          "button",
          {
            class: "ed-ground",
            type: "button",
            title: GROUND_LABELS[ground],
            "aria-label": GROUND_LABELS[ground],
            "aria-pressed": String(ground === chosen),
          },
          h("span", { "data-ground": ground })
        );
        button.dataset.path = `${path}#${ground}`;
        button.addEventListener("click", () => pick(ground));
        swatches.append(button);
      }
      const control = h("div", { class: "ed-grounds", role: "group", "aria-label": option.label }, auto, swatches);
      form.append(
        h(
          "div",
          { class: "admin-field" },
          h("span", { class: "t-body c-mute", text: option.label }),
          control,
          ...(chosen ? [h("span", { class: "c-mute", "aria-hidden": "true", text: GROUND_LABELS[chosen] })] : [])
        )
      );
    } else if (option.kind === "media") {
      const src = typeof value === "string" ? value : "";
      const row = h("div", { class: "ed-mediafield" });
      if (src) row.append(thumbnail(src));
      row.append(h("span", { class: "ed-mediafield__name c-mute", text: src ? src.split("/").pop()! : "None" }));
      const choose = h("button", { class: "admin-btn", type: "button", text: src ? "Change" : "Choose" });
      choose.dataset.path = path;
      choose.addEventListener("click", () =>
        pickMedia(src, (item) => {
          setPath(work, option.key, item.src);
          // What the browser measured for an upload travels with a figure.
          if (option.key === "src" && work.type === "figure") {
            const uploaded = item.src.startsWith("/media/");
            setPath(work, "width", uploaded ? item.width : undefined);
            setPath(work, "height", uploaded ? item.height : undefined);
            setPath(work, "onWhite", uploaded && item.onWhite ? true : undefined);
          }
          changed(true);
        })
      );
      row.append(choose);
      if (src && option.optional) {
        const remove = h("button", { class: "admin-btn", type: "button", text: "Remove" });
        remove.addEventListener("click", () => {
          setPath(work, option.key, undefined);
          changed(true);
        });
        row.append(remove);
      }
      form.append(h("div", { class: "admin-field" }, h("span", { class: "t-body c-mute", text: option.label }), row));
    } else {
      const rows = (Array.isArray(value) ? value : []) as Bag[];
      const list = h("div", { class: "ed-rows" });
      rows.forEach((row, i) => {
        const actions = h("div", { class: "ed-rows__actions" });
        const act = (label: string, enabled: boolean, run: () => void) => {
          const button = h("button", { class: "admin-btn", type: "button", text: label });
          button.disabled = !enabled;
          button.dataset.path = `${path}.${i}!${label}`;
          button.addEventListener("click", () => {
            run();
            changed(true);
          });
          actions.append(button);
        };
        act("Up", i > 0, () => rows.splice(i - 1, 0, ...rows.splice(i, 1)));
        act("Down", i < rows.length - 1, () => rows.splice(i + 1, 0, ...rows.splice(i, 1)));
        act("Remove", true, () => rows.splice(i, 1));
        list.append(
          h(
            "fieldset",
            { class: "ed-rows__row" },
            h("legend", { class: "sr-only", text: `${option.label} ${i + 1}` }),
            buildForm(option.fields, row, parent, changed, `${path}.${i}.`),
            actions
          )
        );
      });
      const add = h("button", { class: "admin-btn", type: "button", text: option.addLabel });
      add.dataset.path = `${path}!add`;
      add.addEventListener("click", () => {
        work[option.key] = [...rows, option.make()];
        changed(true);
      });
      form.append(h("div", { class: "admin-field" }, h("span", { class: "t-body c-mute", text: option.label }), list, add));
    }
  }
  return form;
}

/** Open a form over a copy of `source`; `commit` gets each valid state of it. */
function openForm(
  id: string | null,
  kind: string,
  title: string,
  options: Option[],
  source: Bag,
  parent: BlockType | null,
  candidate: (work: Bag) => unknown
) {
  const work = structuredClone(source);
  const error = h("p", { class: "ed-form__error", role: "alert" });
  // One step of Undo for each control used; typing on in the same box is one step.
  let lastTyped: string | null = null;
  let form: HTMLElement;

  const changed = (structural: boolean, path?: string) => {
    const copy = structuredClone(work);
    prune(copy);
    const result = validateCaseDoc(candidate(copy), slug);
    if (structural) rebuild();
    if (!result.ok) {
      error.textContent = friendly(result.error);
      return;
    }
    error.textContent = "";
    if (structural || !path || path !== lastTyped) record();
    lastTyped = structural ? null : (path ?? null);
    focusSnapshot = null;
    doc = result.doc;
    touch();
    scheduleRender(structural ? 0 : 250);
  };
  const rebuild = () => {
    const focused = (document.activeElement as HTMLElement | null)?.dataset.path;
    const next = buildForm(options, work, parent, changed);
    form.replaceWith(next);
    form = next;
    if (focused) {
      Array.from(form.querySelectorAll<HTMLElement>("[data-path]"))
        .find((el) => el.dataset.path === focused)
        ?.focus();
    }
  };

  form = buildForm(options, work, parent, changed);
  openPanel(kind, title, [form, error]);
  formWork = { id, work };
}

function openOptions(id: string) {
  const place = locate(id);
  if (!place) return;
  openForm(
    id,
    `options:${id}`,
    blockName(place.block),
    OPTIONS[place.block.type],
    place.block as unknown as Bag,
    place.parent?.type ?? null,
    (work) => {
      const next = structuredClone(doc);
      const at = locate(id, next);
      if (at) {
        // The form holds the block's own options; what the block contains is whatever it contains now.
        const block = work as unknown as Block;
        if (isContainer(block) && isContainer(at.block)) block.children = at.block.children;
        at.siblings[at.index] = block;
      }
      return next;
    }
  );
}

function openPageDetails() {
  const source = { title: doc.title, description: doc.description, tile: doc.tile ?? {} };
  openForm(null, "page", "Page details", PAGE_OPTIONS, source, null, (work) => ({
    ...structuredClone(doc),
    title: work.title ?? "",
    description: work.description ?? "",
    tile: work.tile,
  }));
}

/** A name for a part in the contents list that no other part has. */
/** The name a section last went by in the contents list: here, or in the published page. */
const lastAnchor = new Map<string, string>();
function formerAnchor(id: string): string | null {
  const kept = lastAnchor.get(id);
  if (kept) return kept;
  let found: string | null = null;
  walkBlocks(published.blocks, (block) => {
    if (block.id === id && block.type === "section" && block.anchor) found = block.anchor;
  });
  return found;
}

function freeAnchor(text: string, ownId: string): string {
  const taken = new Set<string>([HEADER_ANCHOR]);
  walkBlocks(doc.blocks, (block) => {
    if (block.type === "section" && block.anchor && block.id !== ownId) taken.add(block.anchor);
  });
  const base = slugify(text) || "part";
  let name = base;
  for (let n = 2; taken.has(name); n++) name = `${base}-${n}`;
  return name;
}

/** A few words of a block, to tell it from its neighbours. */
function excerpt(block: Block): string {
  const cut = (text: string) => (text.length > 48 ? `${text.slice(0, 47).trimEnd()}…` : text);
  switch (block.type) {
    case "header":
      return cut(block.title);
    case "section":
      return cut(block.label || block.heading || "");
    case "text":
    case "statement":
      return cut(richToText(block.html));
    case "list":
      return cut(richToText(block.items[0] ?? ""));
    case "figure":
      return cut(block.caption || block.src.split("/").pop() || "");
    case "mediaTabs":
      return cut(block.items.map((item) => item.label).join(", "));
    case "prosCons":
      return cut(block.pros[0] ?? block.cons[0] ?? "");
    case "metrics":
      return cut(block.metrics.map((metric) => `${metric.value}${metric.suffix ?? ""}`).join(", "));
    case "visual":
      return block.name.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();
    case "link":
      return cut(block.label);
    case "nextCase":
      return cut(block.title);
    case "columns":
      return block.cols === 2 ? "two across" : "three across";
    default:
      return "";
  }
}

function openAdd(id: string | null) {
  const selected = id ? locate(id) : null;
  let inside = Boolean(selected && isContainer(selected.block) && selected.block.children.length === 0);
  const where = () => {
    const place = id ? locate(id) : null;
    const container = place && inside && isContainer(place.block) ? place.block : null;
    return {
      place,
      parent: container ?? place?.parent ?? null,
      target: container
        ? { parent: container, index: container.children.length }
        : { parent: place?.parent ?? null, index: place ? place.index + 1 : doc.blocks.length },
    };
  };

  const draw = () => {
    const { place, parent } = where();
    const body: Node[] = [];
    const name = place ? blockName(place.block).toLowerCase() : "";

    if (place && isContainer(place.block)) {
      const seg = h("div", { class: "ed-seg", role: "group", "aria-label": "Where" });
      for (const [label, value] of [
        [`After the ${name}`, false],
        [`Inside the ${name}`, true],
      ] as const) {
        const button = h("button", { class: "admin-btn", type: "button", text: label, "aria-pressed": String(inside === value) });
        button.addEventListener("click", () => {
          inside = value;
          draw();
          $<HTMLElement>('.ed-seg [aria-pressed="true"]', panel)?.focus();
        });
        seg.append(button);
      }
      body.push(seg);
    } else {
      body.push(h("p", { class: "c-mute", text: place ? "It goes after the block you have selected." : "It goes at the end of the page." }));
    }

    const list = h("div", { class: "ed-menu" });
    for (const type of ADDABLE) {
      if (!canContain(parent?.type ?? null, type)) continue;
      if (type === "custom" && customPartsFor(slug).length === 0) continue;
      if (type === "nextCase" && doc.blocks.some((block) => block.type === type)) continue;
      const label = type === "custom" ? customLabel(customPartsFor(slug)[0]!) : BLOCK_LABELS[type];
      const button = h(
        "button",
        { class: "ed-menu__item", type: "button" },
        h("span", { class: "c-ink", text: label }),
        h("span", { class: "c-mute", text: HINTS[type] })
      );
      button.addEventListener("click", () => {
        if (NEEDS_MEDIA.includes(type)) {
          pickMedia("", (item) => {
            const block = makeBlock(type, slug, item.src);
            if (block.type === "figure" && item.src.startsWith("/media/")) {
              block.width = item.width;
              block.height = item.height;
              if (item.onWhite) block.onWhite = true;
            }
            const { target } = where();
            closePanel();
            insertBlock(block, target);
          });
        } else {
          const { target } = where();
          closePanel();
          insertBlock(makeBlock(type, slug), target);
        }
      });
      list.append(button);
    }
    body.push(list);
    openPanel("add", "Add a block", body);
  };
  draw();
}

/* The outline: every block by name, to find one on a long page and to
   select what cannot be clicked into (or any block, from the keyboard). */
function openOutline() {
  const list = h("div", { class: "ed-outline" });
  const add = (blocks: Block[], depth: number) => {
    for (const block of blocks) {
      const words = excerpt(block);
      const button = h(
        "button",
        { class: "ed-outline__item", type: "button", style: `--depth: ${depth}` },
        h("span", { class: "c-ink", text: blockName(block) }),
        ...(words ? [h("span", { class: "c-mute", text: words })] : [])
      );
      button.dataset.outline = block.id;
      button.addEventListener("click", () => selectBlock(block.id));
      list.append(button);
      if (isContainer(block)) add(block.children, depth + 1);
    }
  };
  add(doc.blocks, 0);
  openPanel("outline", "Outline", [list]);
  syncOutline();
}

/** The outline, if it is open, shows the selected block. */
function syncOutline() {
  if (panelKind !== "outline") return;
  panel.querySelectorAll<HTMLElement>("[data-outline]").forEach((item) => {
    if (item.dataset.outline === activeId) item.setAttribute("aria-current", "true");
    else item.removeAttribute("aria-current");
  });
}

/** Open a version of the case study as its page, in a new tab. */
function view(query: string) {
  window.open(`/admin/case-studies/${slug}/preview${query}`, "_blank", "noopener");
}

/* What publishing would change, block by block, against the published version. */
function changesToPublish(): string[] {
  const ids = (value: CaseDoc) => {
    const set = new Set<string>();
    walkBlocks(value.blocks, (block) => set.add(block.id));
    return set;
  };
  const index = (value: CaseDoc, shared: (id: string) => boolean) => {
    const map = new Map<string, { block: Block; own: string }>();
    walkBlocks(value.blocks, (block) => {
      // A container is compared by what it is and the order of what it holds, leaving out
      // what was added or removed (said on its own line).
      const own = isContainer(block)
        ? JSON.stringify({ ...block, children: block.children.map((child) => child.id).filter(shared) })
        : JSON.stringify(block);
      map.set(block.id, { block, own });
    });
    return map;
  };
  const result = validateCaseDoc(doc, slug);
  const current = result.ok ? result.doc : doc;
  const inNow = ids(current);
  const inBefore = ids(published);
  const shared = (id: string) => inNow.has(id) && inBefore.has(id);
  const now = index(current, shared);
  const before = index(published, shared);
  const lines: string[] = [];
  const say = (verb: string, block: Block) => {
    const words = excerpt(block);
    lines.push(`${verb}: ${blockName(block).toLowerCase()}${words ? ` “${words}”` : ""}`);
  };
  for (const [id, entry] of now) {
    const old = before.get(id);
    if (!old) say("Added", entry.block);
    else if (old.own !== entry.own) say("Changed", entry.block);
  }
  for (const [id, entry] of before) if (!now.has(id)) say("Removed", entry.block);
  const order = (value: CaseDoc) => value.blocks.map((block) => block.id).filter(shared).join();
  if (order(current) !== order(published)) lines.push("Changed: the order of the page’s parts");
  if (doc.title !== published.title || doc.description !== published.description) lines.push("Changed: page title or description");
  if (current.tile?.ground !== published.tile?.ground) lines.push("Changed: tile background");
  if (!lines.length) lines.push("Changed: small details");
  return lines;
}

function openPublish() {
  const lines = changesToPublish();
  const shown = lines.slice(0, 12);
  const list = h("ul", { class: "ed-changes" }, ...shown.map((line) => h("li", { text: line })));
  if (lines.length > shown.length) list.append(h("li", { class: "c-mute", text: `and ${lines.length - shown.length} more` }));
  const note = h("p", {
    class: "c-mute",
    text: publishedIsPublic
      ? `Visitors see this at /work/${slug} as soon as it is published.`
      : `This becomes the published version. The page visitors see at /work/${slug} is still the hand-built one, and it does not change.`,
  });
  const error = h("p", { class: "ed-form__error", role: "alert" });
  const go = h("button", { class: "button", type: "button", text: "Publish" });
  const cancel = h("button", { class: "admin-btn", type: "button", text: "Cancel" });
  cancel.addEventListener("click", closePanel);
  go.addEventListener("click", async () => {
    go.disabled = true;
    error.textContent = "";
    try {
      dirty = true;
      if (!(await save())) {
        error.textContent = "The draft has to be saved before it can be published.";
        return;
      }
      const res = await api(`/api/admin/case-studies/${slug}`, { method: "POST", body: JSON.stringify({ action: "publish" }) });
      if (!res.ok) {
        error.textContent = "It could not be published. Try again.";
        return;
      }
      const data = (await res.json()) as { publishedAt: number; published: CaseDoc; revisions: Revision[] };
      revisions = data.revisions;
      /* What the server published, not what is on screen now: anything typed while this was
         on its way is still a change waiting to be published. */
      published = data.published;
      publishedAt = data.publishedAt;
      closePanel();
      syncLive();
      toast("Published.");
    } catch {
      error.textContent = "It could not be published. Sign in again and try once more.";
    } finally {
      go.disabled = false;
    }
  });
  openPanel("publish", "Publish this draft?", [
    h("p", { class: "c-ink", text: lines.length === 1 ? "One change since the published version:" : `${lines.length} changes since the published version:` }),
    list,
    note,
    h("div", { class: "ed-actions" }, go, cancel),
    error,
  ]);
}

function openHistory() {
  const list = h("ul", { class: "ed-history" });
  const entry = (title: string, note: string, id: number | "seed") => {
    const look = h("button", { class: "admin-btn", type: "button", text: "View" });
    look.addEventListener("click", () => view(id === "seed" ? "?source=seed" : `?revision=${id}`));
    const restore = h("button", { class: "admin-btn", type: "button", text: "Restore" });
    let armed = false;
    restore.addEventListener("click", async () => {
      if (!armed) {
        armed = true;
        restore.textContent = "Replace the draft?";
        window.setTimeout(() => {
          armed = false;
          restore.textContent = "Restore";
        }, 4000);
        return;
      }
      restore.disabled = true;
      if (!(await save())) {
        restore.disabled = false;
        return;
      }
      try {
        const res = await api(`/api/admin/case-studies/${slug}`, {
          method: "POST",
          body: JSON.stringify({ action: "restore", id }),
        });
        if (!res.ok) {
          restore.disabled = false;
          toast(res.status === 404 ? "That version is no longer kept." : "That version could not be restored.");
          return;
        }
        const data = (await res.json()) as { doc: CaseDoc; revisions: Revision[] };
        record();
        doc = data.doc;
        revisions = data.revisions;
        dirty = false;
        clearTimeout(saveTimer);
        setStatus("Saved");
        syncLive();
        closePanel();
        setActive(null);
        await render();
        toast("The draft is now that version.", { label: "Undo", run: () => void undo() });
      } catch {
        /* signed out: the sign-in form is showing */
      }
    });
    list.append(
      h(
        "li",
        { class: "ed-history__row" },
        h("span", { class: "ed-history__text" }, h("span", { class: "c-ink", text: title }), h("span", { class: "c-mute", text: note })),
        h("span", { class: "ed-actions" }, look, restore)
      )
    );
  };
  revisions.forEach((revision) => entry(when(revision.createdAt), revision.note, revision.id));
  entry("Original", "The page as it was first built", "seed");
  openPanel("history", "History", [
    h("p", { class: "c-mute", text: "A version is kept each time you publish, and each time a restore replaces the draft." }),
    list,
  ]);
}

/* ── Media ────────────────────────────────────────────────────────────── */

function thumbnail(src: string): HTMLElement {
  if (src.endsWith(".mp4")) {
    const video = h("video", { class: "ed-thumb", muted: true, playsinline: true, preload: "metadata" });
    video.src = src;
    return video;
  }
  const img = h("img", { class: "ed-thumb", alt: "", loading: "lazy", decoding: "async" });
  img.src = src;
  return img;
}

/** Size of an image or video, and whether an image is drawn on white. */
async function measure(file: File): Promise<{ width?: number; height?: number; onWhite: boolean }> {
  if (file.type.startsWith("video/")) {
    const url = URL.createObjectURL(file);
    try {
      const video = document.createElement("video");
      video.preload = "metadata";
      video.muted = true;
      video.src = url;
      await new Promise<void>((resolve, reject) => {
        video.addEventListener("loadedmetadata", () => resolve(), { once: true });
        video.addEventListener("error", () => reject(new Error("unreadable")), { once: true });
      });
      return { width: video.videoWidth || undefined, height: video.videoHeight || undefined, onWhite: false };
    } catch {
      return { onWhite: false };
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  try {
    const bitmap = await createImageBitmap(file);
    const { width, height } = bitmap;
    const onWhite = isOnWhite(bitmap);
    bitmap.close();
    return { width, height, onWhite };
  } catch {
    return { onWhite: false };
  }
}

/**
 * Media "on white" has no edge on a white page: at least 90% of a frame 3%
 * deep round its border is near-white or transparent.
 */
export function isOnWhite(source: CanvasImageSource & { width: number; height: number }): boolean {
  const scale = Math.min(1, 400 / Math.max(source.width, source.height));
  const w = Math.max(1, Math.round(source.width * scale));
  const tall = Math.max(1, Math.round(source.height * scale));
  const surface = document.createElement("canvas");
  surface.width = w;
  surface.height = tall;
  const ctx = surface.getContext("2d", { willReadFrequently: true });
  if (!ctx) return false;
  ctx.drawImage(source, 0, 0, w, tall);
  const { data } = ctx.getImageData(0, 0, w, tall);
  const bx = Math.max(1, Math.round(w * 0.03));
  const by = Math.max(1, Math.round(tall * 0.03));
  let total = 0;
  let white = 0;
  for (let y = 0; y < tall; y++) {
    for (let x = 0; x < w; x++) {
      if (x >= bx && x < w - bx && y >= by && y < tall - by) continue;
      const i = (y * w + x) * 4;
      total++;
      if (data[i + 3]! < 16 || (data[i]! >= 244 && data[i + 1]! >= 244 && data[i + 2]! >= 244)) white++;
    }
  }
  return total > 0 && white / total >= 0.9;
}

function pickMedia(current: string, chosen: (item: MediaItem) => void) {
  const modal = $("[data-ed-modal]")!;
  const opener = document.activeElement as HTMLElement | null;
  const close = () => {
    modal.hidden = true;
    modal.replaceChildren();
    document.removeEventListener("keydown", onKey, true);
    opener?.focus?.();
  };
  const onKey = (event: KeyboardEvent) => {
    if (event.key === "Tab") {
      // The dialog keeps the keyboard until it is closed.
      const stops = Array.from(modal.querySelectorAll<HTMLElement>("button:not(:disabled)"));
      const first = stops[0];
      const last = stops[stops.length - 1];
      if (!first || !last) return;
      const on = document.activeElement;
      if (event.shiftKey && (on === first || on?.matches(".ed-modal__panel"))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && on === last) {
        event.preventDefault();
        first.focus();
      }
      return;
    }
    if (event.key !== "Escape") return;
    event.stopPropagation();
    close();
  };

  const grid = h("ul", { class: "ed-media" });
  const draw = () => {
    grid.replaceChildren(
      ...media.map((item) => {
        const isCurrent = item.src === current;
        const button = h(
          "button",
          { class: "ed-media__item", type: "button", "aria-current": isCurrent ? "true" : false },
          thumbnail(item.src),
          h("span", { class: `ed-media__name ${isCurrent ? "c-ink" : "c-mute"}`, text: item.src.split("/").pop()! }),
          ...(isCurrent ? [h("span", { class: "ed-media__now t-body c-ink", text: "In use here" })] : [])
        );
        button.addEventListener("click", () => {
          close();
          chosen(item);
        });
        return h("li", {}, button);
      })
    );
  };
  draw();

  const note = h("span", { class: "c-mute", role: "status" });
  const file = h("input", { type: "file", accept: "image/png,image/jpeg,image/webp,image/gif,image/avif,video/mp4", hidden: true });
  const upload = h("button", { class: "admin-btn", type: "button", text: "Upload a file" });
  upload.disabled = !uploads;
  if (!uploads) note.textContent = "Uploading is not set up on this site yet. Choose from the files below.";
  upload.addEventListener("click", () => file.click());
  file.addEventListener("change", async () => {
    const picked = file.files?.[0];
    file.value = "";
    if (!picked) return;
    upload.disabled = true;
    note.textContent = "Uploading…";
    try {
      const measured = await measure(picked);
      const form = new FormData();
      form.set("slug", slug);
      form.set("file", picked);
      if (measured.width) form.set("width", String(measured.width));
      if (measured.height) form.set("height", String(measured.height));
      form.set("onWhite", measured.onWhite ? "1" : "0");
      const res = await api("/api/admin/case-media", { method: "POST", body: form });
      if (!res.ok) {
        note.textContent = (await res.text()) || "That file could not be uploaded.";
        return;
      }
      const item = (await res.json()) as MediaItem;
      media = [item, ...media];
      note.textContent = "Uploaded.";
      draw();
    } catch {
      note.textContent = "That file could not be uploaded.";
    } finally {
      upload.disabled = !uploads;
    }
  });

  const done = h("button", { class: "admin-btn", type: "button", text: "Close" });
  done.addEventListener("click", close);
  const dialog = h(
    "div",
    { class: "ed-modal__panel", role: "dialog", "aria-modal": "true", "aria-label": "Choose media", tabindex: "-1" },
    h("div", { class: "ed-panel__head" }, h("h2", { class: "t-lead c-ink", text: "Choose media" }), done),
    h("div", { class: "ed-upload" }, upload, file, note),
    grid
  );
  modal.replaceChildren(dialog);
  modal.hidden = false;
  modal.onclick = (event) => {
    if (event.target === modal) close();
  };
  document.addEventListener("keydown", onKey, true);
  dialog.focus({ preventScroll: true });
  $<HTMLElement>('.ed-media__item[aria-current="true"]', grid)?.scrollIntoView({ block: "center" });
}

/* ── Bold, italic, link ───────────────────────────────────────────────── */

let formatBar: HTMLElement;
let savedRange: Range | null = null;

function selectionField(): FieldRef | null {
  const selection = getSelection();
  if (!selection?.rangeCount || selection.isCollapsed) return null;
  const field = fieldOf(selection.anchorNode);
  return field?.rich && field.el.contains(selection.focusNode) ? field : null;
}

function syncFormatBar() {
  if (formatBar.contains(document.activeElement)) return;
  const field = selectionField();
  if (!field) {
    formatBar.hidden = true;
    return;
  }
  const rect = getSelection()!.getRangeAt(0).getBoundingClientRect();
  formatBar.hidden = false;
  formatBar.removeAttribute("data-linking");
  formatBar.style.top = `${rect.top + scrollY - formatBar.offsetHeight - 8}px`;
  formatBar.style.left = `${Math.max(8, rect.left + scrollX)}px`;
}

function openLinkInput() {
  const selection = getSelection();
  const field = selectionField();
  if (!selection || !field) return;
  savedRange = selection.getRangeAt(0).cloneRange();
  const anchor = (selection.anchorNode?.parentElement ?? null)?.closest("a");
  const input = $<HTMLInputElement>("[data-link-input]", formatBar)!;
  input.value = anchor?.getAttribute("href") ?? "";
  formatBar.setAttribute("data-linking", "");
  input.focus();
}

function applyLink(url: string) {
  const selection = getSelection();
  if (!savedRange || !selection) return;
  selection.removeAllRanges();
  selection.addRange(savedRange);
  const field = fieldOf(savedRange.startContainer);
  savedRange = null;
  formatBar.hidden = true;
  if (!field) return;
  field.el.focus({ preventScroll: true });
  if (!url) document.execCommand("unlink");
  else if (isSafeHref(url)) document.execCommand("createLink", false, url);
  else {
    toast("That is not an address a link can go to.");
    return;
  }
  selection.collapseToEnd(); // typing on should not replace the linked words
  readField(field);
}

/* Pasted text keeps bold, italic and links and nothing else: no fonts, sizes,
   colours, headings, lists or pictures. Word processors say "bold" with a
   style as often as with a tag (and wrap everything in a <b> that is not
   bold), so the style decides where there is one. */
const DROPPED = /^(SCRIPT|STYLE|META|LINK|TITLE|HEAD|TEMPLATE|IFRAME|OBJECT|SVG|IMG|PICTURE|VIDEO|AUDIO|BUTTON|INPUT|SELECT|TEXTAREA)$/;
const BREAKS = /^(P|DIV|LI|UL|OL|H[1-6]|BR|TR|TD|TH|TABLE|BLOCKQUOTE|PRE|SECTION|ARTICLE|HEADER|FOOTER|DT|DD)$/;

function pastedRich(html: string): string {
  const parsed = new DOMParser().parseFromString(html, "text/html");
  const inline = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) return escapeHtml(node.nodeValue ?? "");
    if (!(node instanceof HTMLElement) || DROPPED.test(node.tagName)) return "";
    let inner = Array.from(node.childNodes).map(inline).join("");
    const tag = node.tagName;
    const weight = node.style.fontWeight;
    const slant = node.style.fontStyle;
    const bold = weight ? weight === "bold" || weight === "bolder" || Number(weight) >= 600 : tag === "B" || tag === "STRONG";
    const italic = slant ? slant === "italic" || slant === "oblique" : tag === "I" || tag === "EM";
    if (italic) inner = `<em>${inner}</em>`;
    if (bold) inner = `<strong>${inner}</strong>`;
    const href = tag === "A" ? (node.getAttribute("href") ?? "") : "";
    if (/^(https?:|mailto:)/i.test(href) && isSafeHref(href)) {
      inner = `<a href="${escapeHtml(href).replace(/"/g, "&quot;")}">${inner}</a>`;
    }
    return BREAKS.test(tag) ? ` ${inner} ` : inner;
  };
  return sanitizeRich(inline(parsed.body));
}

function onPaste(event: ClipboardEvent, field: FieldRef) {
  event.preventDefault();
  const data = event.clipboardData;
  const html = data?.getData("text/html") ?? "";
  const plain = (data?.getData("text/plain") ?? "").replace(/\s+/g, " ");
  if (field.rich && html) {
    const clean = pastedRich(html);
    if (clean) document.execCommand("insertHTML", false, clean);
    return;
  }
  if (plain) document.execCommand("insertText", false, plain);
}

function buildFormatBar(): HTMLElement {
  const bar = h("div", { class: "ed-format", role: "toolbar", "aria-label": "Text", hidden: true });
  const command = (label: string, name: string, run: () => void) => {
    const button = h("button", { class: "ed-format__btn", type: "button", text: label, "aria-label": name, title: name });
    button.addEventListener("pointerdown", (event) => event.preventDefault()); // keep the selection
    button.addEventListener("click", run);
    return button;
  };
  const exec = (name: string) => () => {
    const field = selectionField();
    if (!field) return;
    document.execCommand(name);
    readField(field);
  };
  const input = h("input", { class: "ed-format__input", type: "url", placeholder: "https://", "aria-label": "Link address" });
  input.dataset.linkInput = "";
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      applyLink(input.value.trim());
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      formatBar.hidden = true;
      savedRange = null;
    }
  });
  const apply = h("button", { class: "ed-format__btn", type: "button", text: "Apply" });
  apply.addEventListener("click", () => applyLink(input.value.trim()));
  bar.append(
    h("div", { class: "ed-format__marks" }, command("B", "Bold", exec("bold")), command("I", "Italic", exec("italic")), command("Link", "Link", openLinkInput)),
    h("div", { class: "ed-format__link" }, input, apply)
  );
  return bar;
}

/* ── Dragging a block to a new place ──────────────────────────────────── */

interface Slot {
  parent: ContainerBlock | null;
  index: number;
  /** A line across (vertical: false) or down (vertical: true), in page coordinates. */
  vertical: boolean;
  at: number;
  from: number;
  to: number;
}

const pageRect = (el: Element) => {
  const r = el.getBoundingClientRect();
  return { top: r.top + scrollY, bottom: r.bottom + scrollY, left: r.left + scrollX, right: r.right + scrollX };
};

/** Every place the dragged block could be dropped. */
function slotsFor(dragged: Block): Slot[] {
  const slots: Slot[] = [];
  const inside = new Set<string>();
  walkBlocks([dragged], (block) => inside.add(block.id));

  const add = (parent: ContainerBlock | null, children: Block[], box: Element) => {
    if (parent && inside.has(parent.id)) return;
    if (!canContain(parent?.type ?? null, dragged.type)) return;
    const frame = pageRect(box);
    const rects = children.map((child) => els.get(child.id)).map((el) => (el ? pageRect(el) : null));
    const across = parent?.type === "columns";
    if (!rects.length || rects.some((r) => !r)) {
      if (!rects.length) {
        slots.push({ parent, index: 0, vertical: false, at: frame.bottom - 4, from: frame.left, to: frame.right });
      }
      return;
    }
    const known = rects as NonNullable<(typeof rects)[number]>[];
    // At the top level nothing goes above the header or below the next-up card.
    const range = parent ? { first: 0, last: known.length } : topRange();
    for (let i = range.first; i <= range.last; i++) {
      const before = known[i - 1];
      const after = known[i];
      if (across) {
        const sameRow = before && after && Math.abs(before.top - after.top) < 8;
        const row = after ?? before!;
        const at = sameRow ? (before.right + after.left) / 2 : after ? after.left - 12 : before!.right + 12;
        slots.push({ parent, index: i, vertical: true, at, from: row.top, to: row.bottom });
      } else {
        const at = before && after ? (before.bottom + after.top) / 2 : after ? after.top - 6 : before!.bottom + 6;
        slots.push({ parent, index: i, vertical: false, at, from: frame.left, to: frame.right });
      }
    }
  };

  add(null, doc.blocks, canvas);
  walkBlocks(doc.blocks, (block) => {
    const el = els.get(block.id);
    if (isContainer(block) && el) add(block, block.children, el);
  });
  return slots;
}

/** The place nearest the pointer, or none when the pointer is well away from any. */
/** How far, in pixels, the pointer may be from a place and still mean it. */
const DROP_REACH = 120;

function nearestSlot(slots: Slot[], x: number, y: number): Slot | null {
  let best: Slot | null = null;
  let bestDistance = DROP_REACH;
  for (const slot of slots) {
    const along = slot.vertical ? y : x;
    const off = along < slot.from ? slot.from - along : along > slot.to ? along - slot.to : 0;
    const distance = Math.abs((slot.vertical ? x : y) - slot.at) + off * 2;
    if (distance < bestDistance) {
      best = slot;
      bestDistance = distance;
    }
  }
  return best;
}

function startDrag(event: PointerEvent) {
  const place = activeId ? locate(activeId) : null;
  const el = activeId ? els.get(activeId) : null;
  const handle = event.currentTarget as HTMLElement;
  if (!place || !el || event.button !== 0 || !abilities(place).move) return;
  event.preventDefault();
  try {
    handle.setPointerCapture(event.pointerId);
  } catch {
    /* a synthetic pointer cannot be captured */
  }

  const slots = slotsFor(place.block);
  const line = $("[data-ed-drop]")!;
  const label = $("[data-ed-drop-label]")!;
  let target: Slot | null = null;
  let pointerY = event.clientY;
  let pointerX = event.clientX;
  let frame = 0;
  el.setAttribute("data-ed-dragging", "");
  document.documentElement.setAttribute("data-ed-drag", "");
  closePanel();

  const update = () => {
    target = nearestSlot(slots, pointerX + scrollX, pointerY + scrollY);
    if (!target) {
      line.hidden = true; // let go here and nothing moves
      return;
    }
    line.hidden = false;
    line.toggleAttribute("data-vertical", target.vertical);
    line.style.left = `${target.vertical ? target.at - 1 : target.from}px`;
    line.style.top = `${target.vertical ? target.from : target.at - 1}px`;
    line.style.width = target.vertical ? "" : `${target.to - target.from}px`;
    line.style.height = target.vertical ? `${target.to - target.from}px` : "";
    const home = target.parent;
    const title = home?.type === "section" ? home.label || home.heading : "";
    label.textContent = !home ? "Move here" : title ? `Move into “${title}”` : `Move into the ${BLOCK_LABELS[home.type].toLowerCase()}`;
  };
  // Near the top or bottom edge the page scrolls under the pointer: faster the
  // nearer the edge, and by the clock, so the same on any screen.
  let before = performance.now();
  const tick = (now: number) => {
    const edge = 72;
    const top = ($("[data-ed-bar]")?.getBoundingClientRect().bottom ?? 0) + edge;
    const depth = pointerY < top ? pointerY - top : pointerY > innerHeight - edge ? pointerY - (innerHeight - edge) : 0;
    const step = Math.max(-edge, Math.min(edge, depth)) * 15 * Math.min((now - before) / 1000, 0.05);
    before = now;
    if (step) {
      scrollBy(0, step);
      update();
    }
    frame = requestAnimationFrame(tick);
  };
  frame = requestAnimationFrame(tick);

  const move = (e: PointerEvent) => {
    pointerX = e.clientX;
    pointerY = e.clientY;
    update();
  };
  const finish = (drop: boolean) => {
    cancelAnimationFrame(frame);
    handle.removeEventListener("pointermove", move);
    handle.removeEventListener("pointerup", up);
    handle.removeEventListener("pointercancel", cancel);
    document.removeEventListener("keydown", key, true);
    line.hidden = true;
    el.removeAttribute("data-ed-dragging");
    document.documentElement.removeAttribute("data-ed-drag");
    if (!drop || !target) return;
    const destination = target.parent ? target.parent.children : doc.blocks;
    let index = target.index;
    if (destination === place.siblings) {
      if (index === place.index || index === place.index + 1) return; // where it already is
      if (index > place.index) index--;
    }
    void change(() => {
      place.siblings.splice(place.index, 1);
      destination.splice(index, 0, place.block);
    });
  };
  const up = () => finish(true);
  const cancel = () => finish(false);
  const key = (e: KeyboardEvent) => {
    if (e.key !== "Escape") return;
    e.stopPropagation();
    finish(false);
  };
  handle.addEventListener("pointermove", move);
  handle.addEventListener("pointerup", up);
  handle.addEventListener("pointercancel", cancel);
  document.addEventListener("keydown", key, true);
  update();
}

/* ── Wiring ───────────────────────────────────────────────────────────── */

function buildTools(): HTMLElement {
  const bar = h("div", { class: "ed-tools", role: "toolbar", "aria-label": "Selected block", tabindex: "-1", hidden: true });
  const button = (act: string, text: string, name?: string) => {
    const el = h("button", { class: "ed-tools__btn", type: "button", text });
    el.dataset.act = act;
    if (name) {
      el.setAttribute("aria-label", name);
      el.title = name;
    }
    return el;
  };
  const type = h("span", { class: "ed-tools__type t-body" });
  type.dataset.type = "";
  const drag = button("drag", "⠿", "Drag to move");
  drag.addEventListener("pointerdown", startDrag);
  const move = h("span", { class: "ed-tools__move" }, drag, button("up", "↑", "Move up"), button("down", "↓", "Move down"));
  move.dataset.move = "";
  bar.append(
    type,
    move,
    button("options", "Options"),
    button("add", "Add a block"),
    button("duplicate", "Duplicate"),
    button("delete", "Delete"),
    button("parent", "Select what holds it")
  );
  bar.addEventListener("click", (event) => {
    const target = (event.target as HTMLElement).closest<HTMLElement>("[data-act]");
    const act = target?.dataset.act;
    const id = activeId;
    if (!act || !id || target?.getAttribute("aria-disabled") === "true") return;
    if (act === "up") moveBy(id, -1);
    else if (act === "down") moveBy(id, 1);
    else if (act === "options") panelKind === `options:${id}` ? closePanel() : openOptions(id);
    else if (act === "add") openAdd(id);
    else if (act === "duplicate") duplicateBlock(id);
    else if (act === "delete") removeBlock(id);
    else if (act === "parent") {
      const parent = locate(id)?.parent;
      if (parent) setActive(parent.id);
    }
  });
  return bar;
}

function wireCanvas() {
  canvas.addEventListener("pointerdown", (event) => {
    const el = blockAt(event.target);
    if (el) setActive(el.dataset.blockId!);
  });
  canvas.addEventListener("focusin", (event) => {
    const field = fieldOf(event.target);
    if (!field) return;
    focusSnapshot = JSON.stringify(doc);
    if (activeId !== field.id) setActive(field.id);
  });
  canvas.addEventListener("focusout", (event) => {
    const field = fieldOf(event.target);
    focusSnapshot = null;
    if (!field?.rich || formatBar.contains(event.relatedTarget as Node | null)) return;
    // Show the text as the page will: <b> becomes <strong>, links get their style.
    const stored = (locate(field.id)?.block as unknown as Bag | undefined)?.[field.key];
    const rich = field.index !== undefined ? (stored as string[] | undefined)?.[field.index] : stored;
    if (typeof rich !== "string") return;
    const html = renderRich(rich);
    if (field.el.innerHTML !== html) field.el.innerHTML = html;
  });
  canvas.addEventListener("input", (event) => {
    const field = fieldOf(event.target);
    if (field) readField(field);
  });
  // While a drawing is on its way, typing waits for it (see `held`).
  canvas.addEventListener("beforeinput", (event) => {
    if (held === null || !fieldOf(event.target)) return;
    event.preventDefault();
    if (event.inputType === "insertText" && event.data) held += event.data;
  });
  canvas.addEventListener("keydown", (event) => {
    const field = fieldOf(event.target);
    if (!field) return;
    if (held !== null && (event.key === "Enter" || event.key === "Backspace") && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      held += event.key === "Enter" ? "\n" : "\b";
      return;
    }
    onFieldKeydown(event, field);
  });
  canvas.addEventListener("paste", (event) => {
    const field = fieldOf(event.target);
    if (field) onPaste(event, field);
  });
  // Nothing is dropped into the text: not a picture from the desktop, not words dragged from elsewhere.
  canvas.addEventListener("dragover", (event) => event.preventDefault());
  canvas.addEventListener("drop", (event) => event.preventDefault());
  // Links and the next-up card do not navigate while editing.
  canvas.addEventListener("click", (event) => {
    if ((event.target as HTMLElement).closest("a")) event.preventDefault();
  });
  canvas.addEventListener("dragstart", (event) => event.preventDefault());
  canvas.addEventListener("pointermove", (event) => {
    const el = blockAt(event.target);
    if (el === hoverEl) return;
    hoverEl?.removeAttribute("data-ed-hover");
    hoverEl = el;
    hoverEl?.setAttribute("data-ed-hover", "");
  });
  canvas.addEventListener("pointerleave", () => {
    hoverEl?.removeAttribute("data-ed-hover");
    hoverEl = null;
  });
  new ResizeObserver(placeTools).observe(canvas);
  addEventListener("resize", placeTools);
  let scrolling = 0;
  addEventListener(
    "scroll",
    () => {
      if (scrolling) return;
      scrolling = requestAnimationFrame(() => {
        scrolling = 0;
        placeTools();
      });
    },
    { passive: true }
  );
}

function wireBar() {
  const toggle = (kind: string, open: () => void) => () => (panelKind === kind ? closePanel() : open());
  $("[data-ed-undo]")?.addEventListener("click", () => void undo());
  $("[data-ed-redo]")?.addEventListener("click", () => void redo());
  $("[data-ed-outline]")?.addEventListener("click", toggle("outline", openOutline));
  $("[data-ed-page]")?.addEventListener("click", toggle("page", openPageDetails));
  $("[data-ed-history]")?.addEventListener("click", toggle("history", openHistory));
  $("[data-ed-add]")?.addEventListener("click", toggle("add", () => openAdd(activeId)));
  $("[data-ed-save]")?.addEventListener("click", () => {
    dirty = true;
    void save();
  });
  $("[data-ed-preview]")?.addEventListener("click", () => {
    // Opened at once so it is not blocked as a pop-up, then pointed at the saved draft.
    const tab = window.open("about:blank", "_blank");
    void save().then((ok) => {
      if (!ok) {
        tab?.close();
        toast("The preview shows the saved draft, and this one is not saved yet.");
      } else if (tab) tab.location.href = `/admin/case-studies/${slug}/preview`;
      // The browser kept the new tab from opening: one more click, which it allows.
      else toast("The preview is ready.", { label: "Open it", run: () => view("") });
    });
  });
  $("[data-ed-publish]")?.addEventListener("click", toggle("publish", openPublish));

  // Where the bar ends, for what is placed under it (the admin's own bar above it scrolls away).
  const bar = $("[data-ed-bar]");
  if (bar) {
    let last = -1;
    const measure = () => {
      const bottom = Math.round(bar.getBoundingClientRect().bottom);
      if (bottom === last) return;
      last = bottom;
      document.documentElement.style.setProperty("--ed-bar-bottom", `${bottom}px`);
    };
    new ResizeObserver(measure).observe(bar);
    addEventListener("scroll", measure, { passive: true });
    addEventListener("resize", measure);
    measure();
  }
}

function wireKeys() {
  document.addEventListener("keydown", (event) => {
    const mod = event.metaKey || event.ctrlKey;
    const key = event.key.toLowerCase();
    const target = event.target as HTMLElement;
    const typing = target.closest?.("input, textarea, select, [contenteditable]");
    if (mod && key === "s") {
      event.preventDefault();
      dirty = true;
      void save();
    } else if (mod && key === "u" && target.closest?.("[contenteditable]")) {
      event.preventDefault(); // no underline: bold, italic and links are all there is
    } else if (mod && (key === "y" || (key === "z" && event.shiftKey)) && !typing) {
      event.preventDefault();
      void redo();
    } else if (mod && key === "z" && !typing) {
      event.preventDefault();
      void undo();
    } else if (event.altKey && !mod && !typing && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
      // Alt and an arrow selects the block before or after; with Shift it moves the selected one.
      event.preventDefault();
      const step = event.key === "ArrowUp" ? -1 : 1;
      if (event.shiftKey) {
        if (activeId) moveBy(activeId, step);
      } else selectBy(step);
    } else if (event.key === "Escape") {
      if (!$("[data-ed-modal]")!.hidden) return;
      if (typing && target.closest("[contenteditable]")) target.blur();
      else if (!panel.hidden) closePanel();
      else setActive(null);
    }
  });
  document.addEventListener("selectionchange", syncFormatBar);
  // A click on the page outside the case study lets go of the selection.
  document.addEventListener("pointerdown", (event) => {
    const target = event.target as HTMLElement;
    if (target.closest(".case, [data-ed-overlay], [data-ed-bar], [data-ed-panel], [data-ed-modal], [data-ed-toast]")) return;
    setActive(null);
  });
  addEventListener("beforeunload", (event) => {
    if (dirty || saving) event.preventDefault();
  });
  addEventListener("pagehide", saveOnLeave);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && dirty) void save();
  });
  // Back online, or signed in again after the token was refused: what was not saved is saved.
  addEventListener("online", () => {
    if (dirty) void save();
  });
  const app = $("[data-admin-app]");
  if (app) {
    new MutationObserver(() => {
      if (!app.hidden && dirty) void save();
    }).observe(app, { attributes: true, attributeFilter: ["hidden"] });
  }
}

async function start() {
  const root = $("[data-ed]")!;
  const given = root.dataset.slug;
  if (!isCaseSlug(given)) return;
  slug = given;
  canvas = $(".case", root)!;
  overlay = $("[data-ed-overlay]")!;
  panel = $("[data-ed-panel]")!;
  statusEl = $("[data-ed-status]")!;
  liveEl = $("[data-ed-live]")!;
  tools = buildTools();
  formatBar = buildFormatBar();
  overlay.append(tools, formatBar);

  const res = await api(`/api/admin/case-studies/${slug}`);
  if (!res.ok) {
    setStatus("The case study could not be loaded.", true);
    return;
  }
  const data = (await res.json()) as {
    doc: CaseDoc;
    published: CaseDoc;
    publishedIsPublic: boolean;
    updatedAt: number | null;
    publishedAt: number | null;
    changed: boolean;
    revisions: Revision[];
    media: MediaItem[];
    uploads: boolean;
  };
  doc = data.doc;
  published = data.published;
  publishedAt = data.publishedAt;
  publishedIsPublic = data.publishedIsPublic;
  media = data.media;
  uploads = data.uploads;
  revisions = data.revisions;
  setStatus("Saved");
  syncLive();

  wireCanvas();
  wireBar();
  wireKeys();
  syncBar();
  await render();
}

whenSignedIn(start);
