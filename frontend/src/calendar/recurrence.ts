import type { Lang } from "../suite/lang";
import { LOCALES } from "../suite/lang";
import { DAY, dateText, fmt, parseWall, startOfDay } from "./time";

export type Freq = "DAILY" | "WEEKLY" | "MONTHLY" | "YEARLY";
export type Rule = { freq: Freq; interval: number; days: string[]; monthly: "date" | "weekday"; end: "never" | "until" | "count"; until: string; count: number };
export const WEEKDAYS = ["MO", "TU", "WE", "TH", "FR", "SA", "SU"];
/** Monday 1 January 2024: only used to print weekday names. */
const MONDAY = Date.UTC(2024, 0, 1);
export const weekdayName = (code: string, lang: Lang, weekday: "short" | "long" = "short") => fmt(MONDAY + WEEKDAYS.indexOf(code) * DAY, LOCALES[lang], { weekday });
export const weekdayOf = (wall: number) => WEEKDAYS[(new Date(wall).getUTCDay() + 6) % 7];

/** Which weekday of the month a date is: 1st to 4th, or -1 for a fifth one ("last"). */
export function nthOf(wall: number) {
  const n = Math.ceil(new Date(wall).getUTCDate() / 7);
  return n > 4 ? -1 : n;
}

export const defaultRule = (start: number, freq: Freq = "WEEKLY"): Rule => ({ freq, interval: 1, days: [weekdayOf(start)], monthly: "date", end: "never", until: dateText(start + 90 * DAY), count: 10 });

/** RRULE → form, or null when the rule has parts the form cannot show (imported events). */
export function readRule(rrule: string, start: number): Rule | null {
  const p = Object.fromEntries(rrule.split(";").map((x) => x.split("="))) as Record<string, string>;
  const known = ["FREQ", "INTERVAL", "BYDAY", "UNTIL", "COUNT", "WKST", "BYMONTHDAY", "BYMONTH"];
  if (Object.keys(p).some((k) => !known.includes(k)) || !["DAILY", "WEEKLY", "MONTHLY", "YEARLY"].includes(p.FREQ)) return null;
  const r = defaultRule(start, p.FREQ as Freq);
  r.interval = Number(p.INTERVAL) || 1;
  const d = new Date(start);
  if (p.BYMONTHDAY && p.BYMONTHDAY !== String(d.getUTCDate())) return null;
  if (p.BYMONTH && p.BYMONTH !== String(d.getUTCMonth() + 1)) return null;
  if (p.BYDAY) {
    const days = p.BYDAY.split(",");
    if (p.FREQ === "WEEKLY" && days.every((x) => WEEKDAYS.includes(x))) r.days = days;
    else if (p.FREQ === "MONTHLY" && days[0] === `${nthOf(start)}${weekdayOf(start)}` && days.length === 1) r.monthly = "weekday";
    else return null;
  }
  if (p.UNTIL) {
    r.end = "until";
    r.until = `${p.UNTIL.slice(0, 4)}-${p.UNTIL.slice(4, 6)}-${p.UNTIL.slice(6, 8)}`;
  } else if (p.COUNT) {
    r.end = "count";
    r.count = Number(p.COUNT);
  }
  return r;
}

export function writeRule(r: Rule, start: number) {
  const p = [`FREQ=${r.freq}`];
  if (r.interval > 1) p.push(`INTERVAL=${r.interval}`);
  if (r.freq === "WEEKLY") p.push(`BYDAY=${WEEKDAYS.filter((d) => r.days.includes(d) || (!r.days.length && d === weekdayOf(start))).join(",")}`);
  if (r.freq === "MONTHLY" && r.monthly === "weekday") p.push(`BYDAY=${nthOf(start)}${weekdayOf(start)}`);
  if (r.end === "until" && r.until) p.push(`UNTIL=${r.until.replace(/-/g, "")}T235959`);
  if (r.end === "count") p.push(`COUNT=${Math.max(1, r.count)}`);
  return p.join(";");
}

/** The weekdays of a weekly rule follow the event when it moves to another day. */
export function shiftRule(r: Rule, from: number, to: number): Rule {
  const by = Math.round((startOfDay(to) - startOfDay(from)) / DAY);
  if (r.freq !== "WEEKLY" || by % 7 === 0) return r;
  return { ...r, days: r.days.map((d) => WEEKDAYS[(((WEEKDAYS.indexOf(d) + by) % 7) + 7) % 7]) };
}

/** "Every 2 weeks on Mon, Wed, until 3 March 2027". */
export function ruleText(rrule: string, start: number, lang: Lang, t: (s: string, v?: Record<string, string | number>) => string) {
  const r = readRule(rrule, start);
  if (!r) return t("Custom repetition");
  const one = { DAILY: "Every day", WEEKLY: "Every week", MONTHLY: "Every month", YEARLY: "Every year" }[r.freq];
  const many = { DAILY: "Every {n} days", WEEKLY: "Every {n} weeks", MONTHLY: "Every {n} months", YEARLY: "Every {n} years" }[r.freq];
  const out = [r.interval === 1 ? t(one) : t(many, { n: r.interval })];
  if (r.freq === "WEEKLY") out.push(WEEKDAYS.filter((d) => r.days.includes(d)).map((d) => weekdayName(d, lang)).join(", "));
  if (r.freq === "MONTHLY" && r.monthly === "weekday") out.push(nthText(start, lang, t));
  if (r.end === "until") out.push(t("until {date}", { date: fmt(parseWall(r.until), LOCALES[lang], { dateStyle: "medium" }) }));
  if (r.end === "count") out.push(t("{n} times", { n: r.count }));
  return out.join(" · ");
}

export function nthText(start: number, lang: Lang, t: (s: string, v?: Record<string, string | number>) => string) {
  const day = weekdayName(weekdayOf(start), lang, "long");
  return t({ 1: "First {day}", 2: "Second {day}", 3: "Third {day}", 4: "Fourth {day}", [-1]: "Last {day}" }[nthOf(start)]!, { day });
}
