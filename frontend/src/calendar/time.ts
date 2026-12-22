/**
 * Dates of the calendar screens. Positions are computed on the wall clock of the display time zone:
 * a "wall" number is the local date and time read as if it were UTC, so days are always 24 h apart
 * and only UTC getters are used. Mirrors api/_lib/calendar-time.js.
 */
export const DAY = 86_400_000;
export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;

const formats = new Map<string, Intl.DateTimeFormat>();
function formatOf(tz: string) {
  let f = formats.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });
    formats.set(tz, f);
  }
  return f;
}

/** Morocco moved to GMT for good on 2026-09-20; browsers with older time zone data still answer UTC+1. */
const MOROCCO_GMT = Date.UTC(2026, 8, 20, 1);

export function offsetAt(ms: number, tz: string) {
  if (ms >= MOROCCO_GMT && (tz === "Africa/Casablanca" || tz === "Africa/El_Aaiun")) return 0;
  const v: Record<string, number> = {};
  for (const p of formatOf(tz).formatToParts(ms)) if (p.type !== "literal") v[p.type] = Number(p.value);
  return Date.UTC(v.year, v.month - 1, v.day, v.hour, v.minute, v.second) - Math.floor(ms / 1000) * 1000;
}

export const toWall = (ms: number, tz: string) => ms + offsetAt(ms, tz);
export function fromWall(wall: number, tz: string) {
  const first = wall - offsetAt(wall, tz);
  const second = wall - offsetAt(first, tz);
  if (first === second || second + offsetAt(second, tz) === wall) return second;
  return Math.max(first, second);
}

/** "YYYY-MM-DDTHH:mm" */
export const wallText = (wall: number) => new Date(wall).toISOString().slice(0, 16);
export const dateText = (wall: number) => new Date(wall).toISOString().slice(0, 10);
/** NaN when the text is not a date. */
export const parseWall = (s: string) => (/^\d{4}-\d\d-\d\d/.test(s) ? Date.parse(`${s.length === 10 ? `${s}T00:00` : s.slice(0, 16)}:00Z`) : NaN);
export const startOfDay = (wall: number) => Math.floor(wall / DAY) * DAY;
export const startOfWeek = (wall: number, first: number) => {
  const d = startOfDay(wall);
  return d - ((new Date(d).getUTCDay() - first + 7) % 7) * DAY;
};
export const startOfMonth = (wall: number) => Date.UTC(new Date(wall).getUTCFullYear(), new Date(wall).getUTCMonth(), 1);
export function addMonths(wall: number, n: number) {
  const d = new Date(wall);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n + 1, 0)).getUTCDate();
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, Math.min(d.getUTCDate(), last));
}

/** Formats a wall number. */
export const fmt = (wall: number, locale: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale, { ...o, timeZone: "UTC" }).format(wall);
export const hm = (wall: number) => new Date(wall).toISOString().slice(11, 16);

export function zoneName(tz: string) {
  return (tz.split("/").pop() || tz).replace(/_/g, " ");
}

export function zoneList(current?: string): string[] {
  let all: string[] = [];
  try {
    all = Intl.supportedValuesOf("timeZone");
  } catch {
    all = ["Africa/Casablanca", "Europe/Paris", "Europe/London", "Asia/Dubai", "America/New_York", "UTC"];
  }
  return [...new Set([...(current ? [current] : []), "Africa/Casablanca", ...all])];
}

export function browserZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "Africa/Casablanca";
  } catch {
    return "Africa/Casablanca";
  }
}
