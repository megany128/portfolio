/*
  Server side of the pet's lines: what Megan has changed, kept in D1
  (`pet_lines`, one row per changed group), read for every page of the site
  and written by the admin page. The lines as they ship are in pet-lines.ts.
*/
import type { APIContext } from "astro";
import {
  PET_GROUPS,
  PET_LINES,
  PET_SECTIONS,
  checkPetGroup,
  samePetLines,
  type PetGroupCheck,
  type PetGroupId,
  type PetGroupInfo,
  isPetGroup,
} from "./pet-lines";
import { forget, kept } from "./kept";
import { db } from "./visitor-server";

export type PetOverrides = Partial<Record<PetGroupId, string[]>>;

/* Every page reads the table, so its rows are kept (lib/kept); a save on the admin page forgets them. */
const PET_LINES_KEPT = "pet-lines";
type PetRow = { id: string; lines: string; updated_at: number };
/** What the rows last read came to, so they are checked once and not on every page. */
let memo: { rows: PetRow[]; value: PetOverrides; stamps: Partial<Record<PetGroupId, number>> } | null = null;

async function read(ctx: APIContext, fresh: boolean): Promise<Omit<NonNullable<typeof memo>, "rows">> {
  const value: PetOverrides = {};
  const stamps: Partial<Record<PetGroupId, number>> = {};
  try {
    const rows = await kept(
      ctx,
      PET_LINES_KEPT,
      async () =>
        (await db(ctx).prepare(`SELECT id, lines, updated_at FROM pet_lines`).all<PetRow>()).results.map(
          ({ id, lines, updated_at }) => ({ id, lines, updated_at })
        ),
      { fresh }
    );
    if (memo?.rows === rows) return memo;
    for (const row of rows) {
      if (!isPetGroup(row.id)) continue;
      let lines: unknown = null;
      try {
        lines = JSON.parse(row.lines);
      } catch {
        lines = null;
      }
      // A row that no longer passes (a group changed shape since) is ignored, not shown.
      const checked = checkPetGroup(row.id, lines);
      if (!checked.ok || samePetLines(checked.lines, PET_LINES[row.id])) continue;
      value[row.id] = checked.lines;
      stamps[row.id] = row.updated_at;
    }
    memo = { rows, value, stamps };
  } catch {
    /* No database or no table yet: he says what the code holds. */
  }
  return { value, stamps };
}

/**
 * The groups Megan has changed, for the page to hand to the pet. Never
 * throws; empty when nothing is changed or there is no database.
 */
export async function getPetOverrides(ctx: APIContext): Promise<PetOverrides> {
  return (await read(ctx, false)).value;
}

/** JSON safe to write inside a <script> element. */
export function inlineJson(value: unknown): string {
  return JSON.stringify(value).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
}

export interface AdminPetGroup extends PetGroupInfo {
  id: PetGroupId;
  /** The lines as they ship. */
  defaults: string[];
  /** The lines in use now. */
  lines: string[];
  changed: boolean;
  /** When the change was saved, Unix epoch milliseconds; null when unchanged. */
  updatedAt: number | null;
}

/** Every group, as the admin page lists it. */
export async function listPetGroups(ctx: APIContext): Promise<AdminPetGroup[]> {
  const { value, stamps } = await read(ctx, true);
  const order = new Map<string, number>(PET_SECTIONS.map((section, i) => [section.id, i]));
  return (Object.keys(PET_LINES) as PetGroupId[])
    .map((id) => ({
      id,
      ...PET_GROUPS[id],
      defaults: [...PET_LINES[id]],
      lines: [...(value[id] ?? PET_LINES[id])],
      changed: Boolean(value[id]),
      updatedAt: stamps[id] ?? null,
    }))
    .sort((a, b) => order.get(a.section)! - order.get(b.section)!);
}

/**
 * Save a group. Lines equal to the ones in the code clear the change instead
 * of storing a copy. Throws only if the write fails (no table, say).
 */
export async function savePetGroup(
  ctx: APIContext,
  id: PetGroupId,
  input: unknown
): Promise<PetGroupCheck & { changed?: boolean }> {
  const checked = checkPetGroup(id, input);
  if (!checked.ok) return checked;
  if (samePetLines(checked.lines, PET_LINES[id])) {
    await resetPetGroup(ctx, id);
    return { ...checked, changed: false };
  }
  const now = Date.now();
  await db(ctx)
    .prepare(
      `INSERT INTO pet_lines (id, lines, updated_at) VALUES (?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET lines = excluded.lines, updated_at = excluded.updated_at`
    )
    .bind(id, JSON.stringify(checked.lines), now)
    .run();
  await forget(ctx, PET_LINES_KEPT);
  return { ...checked, changed: true };
}

/** Put a group back to the lines in the code. */
export async function resetPetGroup(ctx: APIContext, id: PetGroupId): Promise<void> {
  await db(ctx).prepare(`DELETE FROM pet_lines WHERE id = ?`).bind(id).run();
  await forget(ctx, PET_LINES_KEPT);
}
