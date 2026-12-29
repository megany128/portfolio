/*
  Sticker Club — the visitor's card, sent to the server so that it can be
  approved and shown to other visitors. Client only.

  The card is still kept in this browser (src/lib/club.ts). This sends a copy
  a few seconds after it last changed, and only when it differs from the copy
  last sent. Nothing here changes what the visitor sees.
*/
import type { ClubState } from "./club";
import type { PublicCard } from "./club-server";

export type { PublicCard };

const ENDPOINT = "/api/club-card";
/** The fingerprint of the card last accepted by the server. */
const SENT_KEY = "club:sent";
/** How long after the last change the card is sent. */
const QUIET_MS = 3000;
/** After "too many saves", how long to leave it. */
const BACKOFF_MS = 5 * 60_000;
/** A request that outlives the page may carry at most this much. */
const KEEPALIVE_MAX = 60_000;

const COLOURS = ["pink", "teal", "green", "orange", "ink"];

let timer = 0;
let waiting: string | null = null;
let sending = false;
let holdUntil = 0;

/** The card as the server takes it, or null while there is no card to send. */
function payload(state: ClubState): string | null {
  if (!state.found.length || !state.name || !state.issued) return null;
  const accent = document.documentElement.dataset.accent ?? "";
  return JSON.stringify({
    name: state.name,
    color: COLOURS.includes(accent) ? accent : "ink",
    issued: state.issued,
    drawing: state.drawing,
    found: state.found,
    placements: state.placements,
  });
}

/** A short fingerprint of a payload: enough to tell "same as last time". */
function mark(text: string): string {
  let a = 0x811c9dc5;
  let b = 0x1b873593;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193);
    b = Math.imul(b ^ c, 0x85ebca6b) ^ (b >>> 13);
  }
  return `${text.length}.${(a >>> 0).toString(36)}.${(b >>> 0).toString(36)}`;
}

function lastSent(): string | null {
  try {
    return localStorage.getItem(SENT_KEY);
  } catch {
    return null;
  }
}

async function send(leaving = false): Promise<void> {
  if (sending || waiting === null || Date.now() < holdUntil) return;
  const body = waiting;
  const sign = mark(body);
  if (sign === lastSent()) {
    waiting = null;
    return;
  }
  sending = true;
  try {
    const res = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body,
      credentials: "same-origin",
      keepalive: leaving && body.length < KEEPALIVE_MAX,
    });
    if (res.ok || (res.status >= 400 && res.status < 500 && res.status !== 429)) {
      // Taken, or refused for what it is: either way, not sent again as it stands.
      try {
        localStorage.setItem(SENT_KEY, sign);
      } catch {
        /* Private mode: it is sent again on the next visit, which is harmless. */
      }
    } else if (res.status === 429) {
      holdUntil = Date.now() + BACKOFF_MS;
    }
  } catch {
    /* Offline, or the page went away mid-request: the next change or visit sends it. */
  } finally {
    sending = false;
    if (waiting === body) waiting = null;
    else if (waiting !== null) schedule();
  }
}

function schedule() {
  window.clearTimeout(timer);
  timer = window.setTimeout(() => void send(), QUIET_MS);
}

/**
 * Note the card as it is now. It is sent once it has been left alone for a
 * few seconds, and at once if the page is being left. Safe to call on every
 * change, and with a card that has nothing new.
 */
export function syncCard(state: ClubState): void {
  if (typeof window === "undefined") return;
  const body = payload(state);
  if (body === null || mark(body) === lastSent()) {
    waiting = null;
    window.clearTimeout(timer);
    return;
  }
  waiting = body;
  schedule();
}

if (typeof window !== "undefined") {
  const flush = () => {
    if (waiting === null) return;
    window.clearTimeout(timer);
    void send(true);
  };
  window.addEventListener("pagehide", flush);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flush();
  });
}

/** Approved cards from other visitors, drawn ones first, then newest first. */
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
