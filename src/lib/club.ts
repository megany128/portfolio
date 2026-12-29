/*
  Sticker Club — everything a visitor has found, kept in this browser.
  One source of truth for the pet, the header dot and the Sticker Club page.
  Client only: call from <script>, never from frontmatter.
*/
import { STICKER_IDS, type StickerId } from "./stickers";

/** Hats the pet can wear. `secret` hats do not count towards the hats sticker. */
export const HATS = [
  { id: "sprout", name: "Sprout", secret: false },
  { id: "party", name: "Party hat", secret: false },
  { id: "bucket", name: "Yellow hat", secret: false },
  { id: "wizard", name: "Wizard hat", secret: true },
] as const;
export type HatId = (typeof HATS)[number]["id"];
export const HAT_IDS = HATS.map((h) => h.id) as HatId[];
const REQUIRED_HATS = HATS.filter((h) => !h.secret).map((h) => h.id) as HatId[];

/** Where a sticker sits on the card, as fractions of the card's width and height. */
export interface Placement {
  x: number;
  y: number;
  /** Tilt in degrees. */
  r: number;
}

export interface ClubState {
  /** Stickers earned, in the order they were found. */
  found: StickerId[];
  /** Stickers the visitor has already seen on the Sticker Club page. */
  seen: StickerId[];
  /** Hats collected, and the one being worn. */
  hats: HatId[];
  hat: HatId | null;
  /** The pet has been dragged out of the footer at least once. */
  freed: boolean;
  /** Name on the visitor's card. Null until generated. */
  name: string | null;
  /** When the card was issued (the first sticker), as MM/DD/YY. */
  issued: string | null;
  /** Stickers the visitor has moved from their slot. */
  placements: Partial<Record<StickerId, Placement>>;
  /** The visitor's drawing on the card, as a PNG data URL. */
  drawing: string | null;
}

const KEY = "club:v1";
const EMPTY: ClubState = {
  found: [],
  seen: [],
  hats: [],
  hat: null,
  freed: false,
  name: null,
  issued: null,
  placements: {},
  drawing: null,
};

let cache: ClubState | null = null;

function read(): ClubState {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || "null");
    if (!raw || typeof raw !== "object") return { ...EMPTY };
    const ids = (list: unknown, allowed: readonly string[]) =>
      Array.isArray(list) ? [...new Set(list.filter((v) => allowed.includes(v)))] : [];
    return {
      ...EMPTY,
      ...raw,
      found: ids(raw.found, STICKER_IDS) as StickerId[],
      seen: ids(raw.seen, STICKER_IDS) as StickerId[],
      hats: ids(raw.hats, HAT_IDS) as HatId[],
      hat: HAT_IDS.includes(raw.hat) ? raw.hat : null,
      placements: raw.placements && typeof raw.placements === "object" ? raw.placements : {},
    };
  } catch {
    return { ...EMPTY };
  }
}

export function getClub(): ClubState {
  return (cache ??= read());
}

/** Stickers found but not yet seen on the Sticker Club page. */
export function unseen(state = getClub()): StickerId[] {
  return state.found.filter((id) => !state.seen.includes(id));
}

/** Reflects the unseen state on <html>, where the header reads it. */
export function syncClubFlag() {
  document.documentElement.toggleAttribute("data-club-unseen", unseen().length > 0);
}

export function updateClub(patch: Partial<ClubState>): ClubState {
  cache = { ...getClub(), ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(cache));
  } catch {
    /* Private mode: keep it in memory for this page. */
  }
  syncClubFlag();
  document.dispatchEvent(new CustomEvent("club:change", { detail: cache }));
  return cache;
}

/** Awards a sticker. Returns true only the first time. */
export function findSticker(id: StickerId): boolean {
  const state = getClub();
  if (state.found.includes(id)) return false;
  const now = new Date();
  const two = (n: number) => String(n).padStart(2, "0");
  const issued = state.issued ?? `${two(now.getMonth() + 1)}/${two(now.getDate())}/${two(now.getFullYear() % 100)}`;
  updateClub({ found: [...state.found, id], issued });
  document.dispatchEvent(new CustomEvent("club:found", { detail: { id } }));
  return true;
}

/** Called by the Sticker Club page once the visitor has looked at their card. */
export function markSeen() {
  const state = getClub();
  if (unseen(state).length) updateClub({ seen: [...state.found] });
}

/** Adds a hat and puts it on. Finding every regular hat awards the hats sticker. */
export function collectHat(id: HatId): boolean {
  const state = getClub();
  const isNew = !state.hats.includes(id);
  const hats = isNew ? [...state.hats, id] : state.hats;
  updateClub({ hats, hat: id });
  if (isNew && REQUIRED_HATS.every((h) => hats.includes(h))) findSticker("hats");
  return isNew;
}

export function wearHat(id: HatId | null) {
  const state = getClub();
  if (id === null || state.hats.includes(id)) updateClub({ hat: id });
}

export function hatsLeft(state = getClub()): number {
  return REQUIRED_HATS.filter((h) => !state.hats.includes(h)).length;
}

/** Another tab changed the club: pick it up. */
if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key !== KEY) return;
    cache = null;
    syncClubFlag();
    document.dispatchEvent(new CustomEvent("club:change", { detail: getClub() }));
  });
}
