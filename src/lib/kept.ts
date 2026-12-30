/*
 * Values that change only when Megan saves something in the admin (the order
 * of the Work page, a case study as published), kept so that a page does not
 * wait on D1 for them. The database is a long way from most visitors: one
 * read is a quarter of a second from the far side of the world.
 *
 * A value is kept in two places: in the isolate, and at the colo's edge cache,
 * which outlives the isolate. For a minute it is given out as it is. After
 * that it is still given out, and read again behind the response, so only a
 * colo that has nothing kept waits on the database.
 *
 * A save in the admin forgets the value in the isolate and the colo that took
 * the save. Elsewhere the change shows once the kept copy is a minute old and
 * has been read again: one more view of the old value at most.
 */

import type { APIContext } from "astro";
import { dropCachedJson, readCachedJson, writeCachedJson } from "./visitor-server";

/** A kept value is given out as it is for this long. */
const FRESH_MS = 60_000;
/** Past that it is given out and read again behind the response, up to this age. */
const STALE_MS = 24 * 60 * 60_000;
/** One isolate starts a read behind the response at most this often for one value. */
const RETRY_MS = 10_000;

type Kept<T> = { value: T; at: number };

const memo = new Map<string, Kept<unknown>>();
/** When a read behind the response was last started, by name. */
const asked = new Map<string, number>();
/** Counts the times a value was forgotten, so a read begun before a save is not kept after it. */
const saves = new Map<string, number>();

const edgeName = (name: string) => `kept/${name}`;

function isKept(entry: unknown): entry is Kept<unknown> {
  return (
    !!entry &&
    typeof entry === "object" &&
    "value" in entry &&
    Number.isFinite((entry as Kept<unknown>).at)
  );
}

/** Let `work` finish after the response has gone out, where the runtime can. */
function later(ctx: APIContext, work: Promise<unknown>): void {
  const quiet = work.catch(() => {});
  const cf = (
    ctx.locals as { cfContext?: { waitUntil?: (p: Promise<unknown>) => void } } | undefined
  )?.cfContext;
  if (cf?.waitUntil) cf.waitUntil(quiet);
}

async function readNow<T>(ctx: APIContext, name: string, read: () => Promise<T>): Promise<T> {
  const save = saves.get(name) ?? 0;
  const value = await read();
  if ((saves.get(name) ?? 0) === save) {
    const entry: Kept<T> = { value, at: Date.now() };
    memo.set(name, entry);
    later(ctx, writeCachedJson(ctx, edgeName(name), entry, STALE_MS / 1000));
  }
  return value;
}

/**
 * The value kept under `name`, or what `read` gives when nothing usable is
 * kept. `read` should throw when it cannot read: a failure is never kept, and
 * is thrown on only when there is no kept value to give instead.
 * `fresh` reads now whatever is kept (the admin pages), and throws if it cannot.
 * `usable` is asked of a value past its minute: false means it is not worth
 * giving out while it is read again, so the page waits for the read instead.
 *
 * What is kept is shared between requests: keep plain data (a string, rows),
 * and build what a page changes from it each time.
 */
export async function kept<T>(
  ctx: APIContext,
  name: string,
  read: () => Promise<T>,
  opts: { fresh?: boolean; usable?: (value: T) => boolean } = {},
): Promise<T> {
  if (opts.fresh) return readNow(ctx, name, read);

  const now = Date.now();
  let entry = memo.get(name) as Kept<T> | undefined;
  if (!entry || now - entry.at >= FRESH_MS) {
    // Another isolate here may have read it since.
    const save = saves.get(name) ?? 0;
    const shared = await readCachedJson<Kept<T>>(ctx, edgeName(name));
    // While that was looked up, this isolate may have read or saved the value itself:
    // what it holds now is what counts, and after a save the edge copy is from before it.
    entry = memo.get(name) as Kept<T> | undefined;
    const saved = (saves.get(name) ?? 0) !== save;
    if (!saved && isKept(shared) && (!entry || shared.at > entry.at)) {
      entry = shared as Kept<T>;
      memo.set(name, entry);
    }
  }
  if (!entry || now - entry.at >= STALE_MS) return readNow(ctx, name, read);
  if (now - entry.at < FRESH_MS) return entry.value;

  if (opts.usable && !opts.usable(entry.value)) {
    try {
      return await readNow(ctx, name, read);
    } catch {
      return entry.value;
    }
  }
  if (now - (asked.get(name) ?? 0) > RETRY_MS) {
    asked.set(name, now);
    later(ctx, readNow(ctx, name, read));
  }
  return entry.value;
}

/** Keep a value that was just written to the database, in place of whatever was kept. */
export function keep<T>(ctx: APIContext, name: string, value: T): void {
  saves.set(name, (saves.get(name) ?? 0) + 1);
  const entry: Kept<T> = { value, at: Date.now() };
  memo.set(name, entry);
  later(ctx, writeCachedJson(ctx, edgeName(name), entry, STALE_MS / 1000));
}

/** Forget a kept value after what it holds has been saved anew. */
export async function forget(ctx: APIContext, name: string): Promise<void> {
  saves.set(name, (saves.get(name) ?? 0) + 1);
  memo.delete(name);
  asked.delete(name);
  await dropCachedJson(ctx, edgeName(name));
}
