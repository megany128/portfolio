/*
  What the pet knows about where Megan is: her time zone and the sky there,
  handed to the page by the layout as a small JSON script, and only on pages
  whose rail shows the time and weather there (he remarks on what the visitor
  can see). He works the hour out himself each time, so it stays right on a
  page left open.
*/
import type { PetGroupId } from "./pet-lines";

/** The id of the JSON script the layout writes it into. */
export const PET_WHERE_SCRIPT = "pet-where";

/** A reading of the sky this old says nothing about it any more (the server's own limit). */
const SKY_STALE_MS = 3 * 60 * 60_000;

const SKY_GROUPS: Record<string, PetGroupId> = {
  rain: "weather-rain",
  storm: "weather-storm",
  sun: "weather-sun",
  moon: "weather-moon",
  cloud: "weather-cloud",
  fog: "weather-fog",
  snow: "weather-snow",
};

/** The hour (0–23) and whether it is a weekday, in a time zone; null if the zone is not known. */
function clock(timeZone: string, now: Date): { hour: number; weekday: boolean } | null {
  try {
    const parts = new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", hourCycle: "h23", weekday: "short" }).formatToParts(now);
    const hour = Number(parts.find((p) => p.type === "hour")?.value);
    const day = parts.find((p) => p.type === "weekday")?.value ?? "";
    if (!Number.isInteger(hour) || hour < 0 || hour > 23) return null;
    return { hour, weekday: day !== "Sat" && day !== "Sun" };
  } catch {
    return null;
  }
}

function timeGroup(hour: number, weekday: boolean): PetGroupId | null {
  if (hour < 6) return "time-night";
  if (hour < 9) return "time-early";
  if (hour < 18) return weekday ? "time-day" : null;
  if (hour < 22) return "time-evening";
  return "time-late";
}

/**
 * The groups of lines that are true of where Megan is right now: at most one
 * for the hour and one for the sky. Empty when the page says nothing of it,
 * or its line with the time there is not showing.
 */
export function whereGroups(now = new Date()): PetGroupId[] {
  if (typeof document === "undefined") return [];
  if (!document.querySelector("[data-rail-clock]")?.getClientRects().length) return [];
  let data: { tz?: unknown; sky?: unknown; at?: unknown } | null = null;
  try {
    data = JSON.parse(document.getElementById(PET_WHERE_SCRIPT)?.textContent || "null");
  } catch {
    data = null;
  }
  if (!data || typeof data !== "object") return [];
  const groups: PetGroupId[] = [];
  const time = typeof data.tz === "string" ? clock(data.tz, now) : null;
  const byHour = time && timeGroup(time.hour, time.weekday);
  if (byHour) groups.push(byHour);
  const fresh = typeof data.at === "number" && now.getTime() - data.at < SKY_STALE_MS;
  const bySky = typeof data.sky === "string" && fresh ? SKY_GROUPS[data.sky] : undefined;
  if (bySky) groups.push(bySky);
  return groups;
}
