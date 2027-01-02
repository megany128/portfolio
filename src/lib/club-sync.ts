/*
  Sticker Club — the visitor's card, sent to the server so that it can be
  approved and shown to other visitors. Client only.

  The card is still kept in this browser (src/lib/club.ts). This sends a copy
  a few seconds after it last changed, and only when it differs from the copy
  last sent. The drawing itself only goes when it is the drawing that changed. Nothing here changes what the visitor sees.
*/
import type { ClubState } from "./club";
import type { PublicCard } from "./club-server";
import { cardMark } from "./club-mark";

export type { PublicCard };

const ENDPOINT = "/api/club-card";
/** The fingerprint of the card last accepted by the server. */
const SENT_KEY = "club:sent";
/** The fingerprint of the drawing the server holds for this card. */
const DRAWN_KEY = "club:sent-drawing";
/** How long after the last change the card is sent. */
const QUIET_MS = 3000;
/** After "too many saves", how long to leave it. */
const BACKOFF_MS = 5 * 60_000;
/** After a send that did not get through, how long until the next try: doubles up to the longest. */
const RETRY_MS = 15_000;
const RETRY_MAX_MS = 5 * 60_000;
/** A request that outlives the page may carry at most this much. */
const KEEPALIVE_MAX = 60_000;

const COLOURS = ["pink", "teal", "green", "orange", "ink"];

let timer = 0;
let waiting: Card | null = null;
let sending = false;
let holdUntil = 0;
/** Sends in a row that did not get through. */
let misses = 0;

/** A card ready to send: everything but the drawing, the drawing, and fingerprints of both. */
interface Card {
  /** Tells "same as the card last sent". */
  sign: string;
  rest: Record<string, unknown>;
  drawing: string | null;
  /** The drawing's fingerprint, "" when there is none. */
  drawn: string;
}

/** The card as the server takes it, or null while there is no card to send. */
function cardOf(state: ClubState): Card | null {
  if (!state.found.length || !state.name || !state.issued) return null;
  const accent = document.documentElement.dataset.accent ?? "";
  const rest = {
    name: state.name,
    color: COLOURS.includes(accent) ? accent : "ink",
    issued: state.issued,
    found: state.found,
    placements: state.placements,
  };
  const drawn = state.drawing ? cardMark(state.drawing) : "";
  return { sign: `${cardMark(JSON.stringify(rest))}/${drawn}`, rest, drawing: state.drawing, drawn };
}

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    /* Private mode: the card is sent again on the next visit, which is harmless. */
  }
}

async function send(leaving = false): Promise<void> {
  if (sending || waiting === null) return;
  if (Date.now() < holdUntil) {
    // Asked to slow down: it goes when the wait is over.
    schedule();
    return;
  }
  const card = waiting;
  if (card.sign === read(SENT_KEY)) {
    waiting = null;
    return;
  }
  // The drawing is most of a card's weight. When the server already has this
  // one, its fingerprint goes in its place: a moved sticker or a new name
  // does not send the picture again.
  const kept = !!card.drawing && card.drawn === read(DRAWN_KEY);
  const body = JSON.stringify(kept ? { ...card.rest, drawingMark: card.drawn } : { ...card.rest, drawing: card.drawing });
  let again = false;
  /* Settled: accepted, or refused for what it is. Anything else is tried again. */
  let settled = false;
  sending = true;
  try {
    const res = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body,
      credentials: "same-origin",
      keepalive: leaving && body.length < KEEPALIVE_MAX,
    });
    if (res.ok) {
      write(SENT_KEY, card.sign);
      write(DRAWN_KEY, card.drawing ? card.drawn : null);
      settled = true;
    } else if (res.status === 409 && kept) {
      // The server does not have that drawing after all: send it in full.
      write(DRAWN_KEY, null);
      again = true;
    } else if (res.status === 429) {
      holdUntil = Date.now() + BACKOFF_MS;
    } else if (res.status >= 400 && res.status < 500) {
      // Refused for what it is: not sent again as it stands.
      write(SENT_KEY, card.sign);
      settled = true;
    }
  } catch {
    /* Offline, or the page went away mid-request: it stays waiting and is tried again. */
  } finally {
    sending = false;
    if (settled) misses = 0;
    if (waiting !== card) {
      // Changed while this one was on its way: the newer card goes after the usual quiet.
      if (waiting !== null) schedule();
    } else if (settled) {
      waiting = null;
    } else if (again) {
      void send(leaving);
    } else {
      // Not through (no connection, the server in trouble, or asked to slow down): the card
      // stays waiting, and each try is further from the last.
      schedule(Math.min(RETRY_MS * 2 ** misses++, RETRY_MAX_MS));
    }
  }
}

/** Sends what is waiting after `wait`, or once the server will take a card again if that is later. */
function schedule(wait = QUIET_MS) {
  window.clearTimeout(timer);
  timer = window.setTimeout(() => void send(), Math.max(wait, holdUntil - Date.now()));
}

/**
 * Note the card as it is now. It is sent once it has been left alone for a
 * few seconds, and at once if the page is being left. Safe to call on every
 * change, and with a card that has nothing new.
 */
export function syncCard(state: ClubState): void {
  if (typeof window === "undefined") return;
  const card = cardOf(state);
  if (card === null || card.sign === read(SENT_KEY)) {
    waiting = null;
    window.clearTimeout(timer);
    return;
  }
  waiting = card;
  schedule();
}

if (typeof window !== "undefined") {
  const flush = () => {
    if (waiting === null) return;
    window.clearTimeout(timer);
    void send(true);
  };
  window.addEventListener("pagehide", flush);
  /* Back on a connection: what could not be sent goes now, not at the end of a long wait. */
  window.addEventListener("online", () => {
    if (waiting === null || sending) return;
    misses = 0;
    schedule(0);
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flush();
  });
}

/** Approved cards from other visitors, mixed by how many stickers they have (see listPublicCards). */
export async function fetchApprovedCards(limit = 12): Promise<PublicCard[]> {
  try {
    const res = await fetch(`/api/club-cards?limit=${Math.round(limit)}`);
    if (!res.ok) return [];
    const data = (await res.json()) as { cards?: PublicCard[] };
    return Array.isArray(data.cards) ? data.cards : [];
  } catch {
    return [];
  }
}
