/*
  Sticker Club — the tally. Each browser tells the server, once, that it came,
  which stickers it has found, that it earned the party switch, and that it
  turned the party on, so the site can say how many visitors got how far.
  Only those names are sent: nothing about the visitor, and no cookie is set.
  Client only.

  What has been told is remembered in this browser ("club:told"), so a visitor
  who was here before the counting began is counted on their next visit, and
  nobody is counted twice.
*/
import { TALLY_EVENTS, type TallyEvent } from "./stickers";

const ENDPOINT = "/api/club-tally";
const TOLD_KEY = "club:told";
/** How long after the last new thing it is sent: a visit's first few arrive together. */
const QUIET_MS = 2000;
/** After a send that did not get through, how long until the next try: doubles up to the longest. */
const RETRY_MS = 30_000;
const RETRY_MAX_MS = 10 * 60_000;

const due = new Set<TallyEvent>();
/** Told from this page, for a browser that keeps nothing. */
const toldHere = new Set<TallyEvent>();
let timer = 0;
let sending = false;
let misses = 0;

function told(): Set<TallyEvent> {
  const all = new Set(toldHere);
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(TOLD_KEY) || "[]");
    if (Array.isArray(stored)) {
      for (const name of TALLY_EVENTS) if (stored.includes(name)) all.add(name);
    }
  } catch {
    /* No storage, or not a list: what this page has told is all there is. */
  }
  return all;
}

function remember(names: TallyEvent[]) {
  names.forEach((name) => toldHere.add(name));
  try {
    localStorage.setItem(TOLD_KEY, JSON.stringify([...told()]));
  } catch {
    /* Private mode: remembered for this page only. */
  }
}

function schedule(wait: number) {
  window.clearTimeout(timer);
  timer = window.setTimeout(() => void send(), wait);
}

async function send(leaving = false): Promise<void> {
  if (sending) return;
  // Another tab may have told some of these since they were noted.
  const done = told();
  for (const name of due) if (done.has(name)) due.delete(name);
  if (!due.size) return;
  const batch = [...due];
  let settled = false;
  sending = true;
  try {
    const res = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ events: batch }),
      credentials: "omit",
      keepalive: leaving,
    });
    // Counted, or refused for what it is: either way it is not sent again.
    settled = res.ok || (res.status >= 400 && res.status < 500 && res.status !== 429);
  } catch {
    /* Offline, or the page went away mid-request: it is tried again. */
  } finally {
    sending = false;
  }
  if (settled) {
    misses = 0;
    remember(batch);
    batch.forEach((name) => due.delete(name));
    if (due.size) schedule(QUIET_MS);
  } else {
    schedule(Math.min(RETRY_MS * 2 ** misses++, RETRY_MAX_MS));
  }
}

/**
 * Note things that are true of this browser now. Each is sent once, a moment
 * later; ones already told are left out. Safe to call as often as the state changes.
 */
export function tally(names: readonly TallyEvent[]): void {
  if (typeof window === "undefined") return;
  const done = told();
  let fresh = false;
  for (const name of names) {
    if (done.has(name) || due.has(name)) continue;
    due.add(name);
    fresh = true;
  }
  if (fresh) schedule(QUIET_MS);
}

if (typeof window !== "undefined") {
  /* Leaving with something still to tell (a sticker found a second ago): it goes now. */
  const flush = () => {
    if (!due.size || sending) return;
    window.clearTimeout(timer);
    void send(true);
  };
  window.addEventListener("pagehide", flush);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flush();
  });
}
