import { DAY, parseWall, startOfDay, toWall } from "./time";
import type { CalItem, Calendar } from "./types";

/** An occurrence placed on the wall clock of the display time zone. */
export type Placed = CalItem & { from: number; to: number; tint: string; ghost: boolean };

export function place(items: CalItem[], calendars: Calendar[], tz: string): Placed[] {
  const byId = new Map(calendars.map((c) => [c.id, c]));
  const out: Placed[] = [];
  for (const it of items) {
    const c = byId.get(it.calendar_id);
    if (!c?.visible) continue;
    const from = it.all_day ? parseWall(it.start) : toWall(Date.parse(it.start), tz);
    const to = it.all_day ? parseWall(it.end) : toWall(Date.parse(it.end), tz);
    out.push({ ...it, from, to, tint: it.color || c.color, ghost: it.my_status === "declined" || it.my_status === "pending" || it.my_status === "tentative" });
  }
  return out.sort((a, b) => a.from - b.from || b.to - a.to || (a.title || "").localeCompare(b.title || ""));
}

/** Events shown in the "all day" row: whole days and anything of 24 h or more. */
export const isLong = (e: Placed) => e.all_day || e.to - e.from >= DAY;

export const touches = (e: Placed, day: number) => e.from < day + DAY && (e.to > day || (e.to === e.from && e.from >= day));

export type Box = { e: Placed; top: number; bottom: number; col: number; cols: number };

/** Side-by-side columns for the overlapping events of one day. Minutes from midnight. */
export function dayBoxes(items: Placed[], day: number): Box[] {
  const list = items
    .filter((e) => !isLong(e) && touches(e, day))
    .map((e) => {
      const top = Math.max(0, (e.from - day) / 60000);
      return { e, top, bottom: Math.max(top + 20, Math.min(1440, (e.to - day) / 60000)), col: 0, cols: 1 };
    })
    .sort((a, b) => a.top - b.top || b.bottom - a.bottom);
  let group: Box[] = [];
  let end = -1;
  const close = () => {
    const n = Math.max(0, ...group.map((b) => b.col)) + 1;
    for (const b of group) b.cols = n;
    group = [];
  };
  for (const b of list) {
    if (b.top >= end) close();
    const used = new Set(group.filter((x) => x.bottom > b.top).map((x) => x.col));
    while (used.has(b.col)) b.col++;
    group.push(b);
    end = Math.max(end, b.bottom);
  }
  close();
  return list;
}

export type Bar = { e: Placed; lane: number; first: number; span: number; before: boolean; after: boolean };

/** Horizontal bars over several days (all-day row, month weeks). */
export function dayBars(items: Placed[], from: number, days: number): Bar[] {
  const to = from + days * DAY;
  const lanes: number[] = [];
  const out: Bar[] = [];
  for (const e of items) {
    if (e.from >= to || (e.to <= from && !(e.to === e.from && e.from >= from))) continue;
    const first = Math.max(0, Math.floor((startOfDay(e.from) - from) / DAY));
    const last = Math.min(days - 1, Math.max(first, Math.ceil((e.to - from) / DAY) - 1));
    let lane = lanes.findIndex((x) => x < first);
    if (lane < 0) lane = lanes.length;
    lanes[lane] = last;
    out.push({ e, lane, first, span: last - first + 1, before: e.from < from, after: e.to > to });
  }
  return out;
}

/** Text colour that stays readable on a calendar colour. */
export function inkOn(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const l = 0.2126 * f((n >> 16) & 255) + 0.7152 * f((n >> 8) & 255) + 0.0722 * f(n & 255);
  return 1.05 / (l + 0.05) >= 3.6 ? "#ffffff" : "#17181b";
}
