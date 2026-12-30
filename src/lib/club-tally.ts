/*
  Sticker Club — the tally. Each browser tells the server, once, that it came,
  which stickers it has found, that it earned the party switch, and that it
  turned the party on, so the site can say how many visitors got how far.
  Only those names are sent: nothing about the visitor, and no cookie is set.
  Client only.

  What has been told is remembered in this browser ("club:told:2"), so a visitor
  who was here before the counting began is counted on their next visit.

  Nothing is counted twice. A thing is marked as told before it is sent, with
  no other tab of this browser marking at the same moment, and the mark is
  taken back if the send is seen to fail. So two tabs never send the same
  thing, and a send made as the page goes away, whose answer nobody is left to
  read, is not made again on the next visit. The price: such a parting send
  that never arrives is not counted at all.

  Megan's own browsers are left out. One that has signed in to the admin tells
  nothing from then on, and the admin's Counts page takes off what it had told
  before (leaveOut).
*/
import { TALLY_COUNT, TALLY_EVENTS, type TallyEvent } from "./stickers";

const ENDPOINT = "/api/club-tally";
/* The count was begun again when the games' starts were added to it (":2"): every browser
   tells what is true of it once more, under this name, and the server keeps the new counts
   apart from the old (club2_ in club-server). */
const TOLD_KEY = "club:told:2";
/** Set in a browser of Megan's own: "1" while what it told is still counted, "off" once that is taken off. */
const OWN_KEY = "club:own";
/** Where the admin pages keep their sign-in (src/scripts/admin/auth.ts). */
const ADMIN_KEY = "admin_token";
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

/** Whether this browser is one of Megan's own: marked so, or signed in to the admin. */
function own(): boolean {
  try {
    if (localStorage.getItem(OWN_KEY) !== null) return true;
    if (!localStorage.getItem(ADMIN_KEY)) return false;
    // It stays her own after she signs out.
    localStorage.setItem(OWN_KEY, "1");
    return true;
  } catch {
    return false;
  }
}

/**
 * Marks this browser as Megan's own, for good, and gives what it has told the
 * tally and not yet had taken off: the caller has the server take those off,
 * and calls countedStill() if that is seen to fail, so they are given again.
 */
export function leaveOut(): TallyEvent[] {
  try {
    if (localStorage.getItem(OWN_KEY) === "off") return [];
    localStorage.setItem(OWN_KEY, "off");
  } catch {
    return [];
  }
  return [...told()];
}

/** What leaveOut() gave was not taken off after all. */
export function countedStill(): void {
  try {
    localStorage.setItem(OWN_KEY, "1");
  } catch {
    /* Nothing was marked. */
  }
}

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
  // Signed in to the admin since these were noted: they are not told.
  if (own()) due.clear();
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
        body: JSON.stringify({ count: TALLY_COUNT, events: batch }),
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
  if (typeof window === "undefined" || own()) return;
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
