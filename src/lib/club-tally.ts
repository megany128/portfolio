/*
  Sticker Club — the tally. Each browser tells the server, once, that it came,
  which stickers it has found, that it earned the party switch, and that it
  turned the party on, so the site can say how many visitors got how far.
  Only those names are sent: nothing about the visitor, and no cookie is set.
  Client only.

  What has been told is remembered in this browser ("club:told"), so a visitor
  who was here before the counting began is counted on their next visit.

  Nothing is counted twice. A thing is marked as told before it is sent, with
  no other tab of this browser marking at the same moment, and the mark is
  taken back if the send is seen to fail. So two tabs never send the same
  thing, and a send made as the page goes away, whose answer nobody is left to
  read, is not made again on the next visit. The price: such a parting send
  that never arrives is not counted at all.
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

function keep(all: Set<TallyEvent>) {
  try {
    localStorage.setItem(TOLD_KEY, JSON.stringify([...all]));
  } catch {
    /* Private mode: remembered for this page only. */
  }
}

function remember(names: TallyEvent[]) {
  names.forEach((name) => toldHere.add(name));
  keep(told());
}

function forget(names: TallyEvent[]) {
  names.forEach((name) => toldHere.delete(name));
  const all = told();
  names.forEach((name) => all.delete(name));
  keep(all);
}

/** Runs `job` while no other tab of this browser runs its own, where the browser can promise that. */
function alone<T>(job: () => T): Promise<T> {
  return "locks" in navigator
    ? (navigator.locks.request("club-tally", async () => job()) as Promise<T>)
    : Promise.resolve(job());
}

/** Takes what is due and not yet told, and marks it told: from here no other page sends it. */
function claim(): TallyEvent[] {
  const done = told();
  const batch = [...due].filter((name) => !done.has(name));
  due.clear();
  if (batch.length) remember(batch);
  return batch;
}

function schedule(wait: number) {
  window.clearTimeout(timer);
  timer = window.setTimeout(() => void send(), wait);
}

async function send(leaving = false): Promise<void> {
  if (sending || !due.size) return;
  sending = true;
  // A page going away cannot wait its turn: it claims at once, which is one
  // read and one write with nothing in between.
  const batch = leaving ? claim() : await alone(claim);
  /* Settled: counted, or refused for what it is. Either way it is not sent again. */
  let settled = !batch.length;
  if (batch.length) {
    try {
      const res = await fetch(ENDPOINT, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ events: batch }),
        credentials: "omit",
        keepalive: leaving,
      });
      settled = res.ok || (res.status >= 400 && res.status < 500 && res.status !== 429);
    } catch {
      /* Offline: it is tried again. */
    }
  }
  sending = false;
  if (settled) {
    misses = 0;
    // Noted while this one was on its way.
    if (due.size) schedule(QUIET_MS);
  } else {
    // Seen to fail: the mark comes off, and it waits its turn again.
    forget(batch);
    batch.forEach((name) => due.add(name));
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
