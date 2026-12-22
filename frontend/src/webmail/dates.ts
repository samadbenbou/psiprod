/**
 * Finds dates and times in the text of a message (English, French, Arabic) for "Add to calendar".
 * Runs in the browser. Numeric dates are read day first, as in Morocco and France.
 */
export type FoundDate = {
  index: number;
  length: number;
  text: string;
  /** Local "YYYY-MM-DD". */
  date: string;
  /** "HH:MM", or null when the message gives only the day. */
  time: string | null;
  endTime: string | null;
};

const MONTHS = [
  "january|jan|janvier|janv|يناير",
  "february|feb|février|fevrier|févr|fevr|فبراير",
  "march|mar|mars|مارس",
  "april|apr|avril|avr|أبريل|ابريل",
  "may|mai|مايو|ماي",
  "june|jun|juin|يونيو",
  "july|jul|juillet|juil|يوليوز|يوليو",
  "august|aug|août|aout|غشت|أغسطس",
  "september|sept|sep|septembre|شتنبر|سبتمبر",
  "october|oct|octobre|أكتوبر|اكتوبر",
  "november|nov|novembre|نونبر|نوفمبر",
  "december|dec|décembre|decembre|déc|دجنبر|ديسمبر",
];
const WEEKDAYS = [
  "sunday|dimanche|الأحد",
  "monday|lundi|الاثنين|الإثنين",
  "tuesday|mardi|الثلاثاء",
  "wednesday|mercredi|الأربعاء",
  "thursday|jeudi|الخميس",
  "friday|vendredi|الجمعة",
  "saturday|samedi|السبت",
];
const longestFirst = (l: string[]) => l.join("|").split("|").sort((a, b) => b.length - a.length).join("|");
const MONTH = `(?:${longestFirst(MONTHS)})\\.?`;
const WEEKDAY = `(?:${longestFirst(WEEKDAYS)})`;
const indexIn = (list: string[], word: string) => list.findIndex((l) => l.split("|").includes(word.toLowerCase().replace(/\.$/, "")));

const B = "(?<![\\p{L}\\p{N}/.-])"; // word start
const E = "(?![\\p{L}\\p{N}])"; // word end
const DAY = "(0?[1-9]|[12]\\d|3[01])(?:st|nd|rd|th|er)?";
const YEAR = "(20\\d{2})";
const LEAD = `(?:${WEEKDAY},?\\s+(?:the\\s+|le\\s+)?)?`;

const TIME = "(?:([01]?\\d|2[0-3])(?:\\s?[:hH]\\s?([0-5]\\d)|\\s?[hH]|(?=\\s?[ap]\\.?m))(?:\\s?([ap])\\.?m\\.?)?|(noon|midi))";
const AFTER = new RegExp(`^[\\s,]*(?:(?:at|from|à|a|de|dès|vers|around|@|على الساعة|الساعة|-|–|\\()\\s*)?${TIME}(?:\\s*(?:-|–|to|until|till|à|jusqu'à|إلى)\\s*${TIME})?${E}`, "iu");
const BEFORE = new RegExp(`${B}${TIME}(?:\\s*(?:-|–|to|à)\\s*${TIME})?[\\s,]*(?:on|le|this|ce|of|يوم)?\\s*$`, "iu");

type Day = { y: number; m: number; d: number };
type Rule = { re: RegExp; read: (m: RegExpExecArray, base: Date) => Day | null; needsTime?: boolean };

const ofDate = (d: Date): Day => ({ y: d.getFullYear(), m: d.getMonth(), d: d.getDate() });
const plus = (base: Date, days: number) => ofDate(new Date(base.getFullYear(), base.getMonth(), base.getDate() + days));
/** Without a year: this year, or next year once the day is well past. */
function guessYear(m: number, d: number, base: Date): Day {
  const y = base.getFullYear();
  return { y: new Date(y, m, d).getTime() < base.getTime() - 60 * 86400_000 ? y + 1 : y, m, d };
}
const named = (day: string, month: string, year: string | undefined, base: Date) => {
  const m = indexIn(MONTHS, month);
  return year ? { y: Number(year), m, d: Number(day) } : guessYear(m, Number(day), base);
};
const weekday = (word: string, base: Date) => plus(base, (indexIn(WEEKDAYS, word) - base.getDay() + 7) % 7 || 7);

const rule = (src: string, read: Rule["read"], needsTime = false): Rule => ({ re: new RegExp(B + src + E, "giu"), read, needsTime });
const RULES: Rule[] = [
  rule("(20\\d{2})-(0[1-9]|1[0-2])-(0[1-9]|[12]\\d|3[01])", (m) => ({ y: +m[1], m: +m[2] - 1, d: +m[3] })),
  rule(`${LEAD}${DAY}\\s+(?:of\\s+)?(${MONTH})(?:,?\\s+${YEAR})?`, (m, b) => named(m[1], m[2], m[3], b)),
  rule(`${LEAD}(${MONTH})\\s+${DAY}(?:,?\\s+${YEAR})?`, (m, b) => named(m[2], m[1], m[3], b)),
  rule(`${LEAD}(\\d{1,2})[/.](\\d{1,2})[/.](20\\d{2}|\\d{2})`, (m) => {
    const [a, b, y] = [+m[1], +m[2], m[3].length === 2 ? 2000 + +m[3] : +m[3]];
    return b > 12 ? { y, m: a - 1, d: b } : { y, m: b - 1, d: a };
  }),
  rule("(?:the\\s+)?(?:day after tomorrow|après-demain|apres-demain|بعد غد)", (_, b) => plus(b, 2)),
  rule("(?:tomorrow|demain|غدًا|غداً|غدا)", (_, b) => plus(b, 1)),
  rule("(?:today|tonight|aujourd'hui|aujourd’hui|ce soir|اليوم)", (_, b) => plus(b, 0), true),
  rule(`(?:next|this|on|ce)\\s+(${WEEKDAY})`, (m, b) => weekday(m[1], b)),
  rule(`(${WEEKDAY})\\s+(?:prochain|القادم|المقبل)`, (m, b) => weekday(m[1], b)),
  rule(`(${WEEKDAY})`, (m, b) => weekday(m[1], b), true),
];

const p2 = (n: number) => String(n).padStart(2, "0");
function clock(h?: string, min?: string, half?: string, noon?: string): string | null {
  if (noon) return "12:00";
  if (h === undefined) return null;
  let hour = Number(h);
  if (half) {
    if (hour > 12) return null;
    hour = (hour % 12) + (half.toLowerCase() === "p" ? 12 : 0);
  }
  return `${p2(hour)}:${min || "00"}`;
}

export function detectDates(text: string, base: Date, max = 8): FoundDate[] {
  const source = text.slice(0, 40_000);
  const found: FoundDate[] = [];
  const today = new Date(base.getFullYear(), base.getMonth(), base.getDate()).getTime();
  for (const r of RULES) {
    r.re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = r.re.exec(source))) {
      let index = m.index;
      let end = index + m[0].length;
      if (found.some((f) => index < f.index + f.length && end > f.index)) continue;
      const day = r.read(m, base);
      if (!day) continue;
      const at = new Date(day.y, day.m, day.d);
      if (at.getMonth() !== day.m || at.getDate() !== day.d) continue; // 31 February
      if (at.getTime() < today || day.y > base.getFullYear() + 5) continue; // already past: nothing to plan

      let t = AFTER.exec(source.slice(end, end + 60));
      if (t) end += t[0].length;
      else {
        const from = Math.max(0, index - 40);
        t = BEFORE.exec(source.slice(from, index));
        if (t) index = from + t.index;
      }
      const time = t ? clock(t[1], t[2], t[3] ?? (t[5] !== undefined && Number(t[1]) <= 12 && !t[2] ? t[7] : undefined), t[4]) : null;
      if (r.needsTime && !time) continue;
      if (time && at.getTime() === today && time < `${p2(base.getHours())}:${p2(base.getMinutes())}`) continue; // earlier today, e.g. "On 22 Dec, 21:53, Sara wrote"
      const until = t ? clock(t[5], t[6], t[7], t[8]) : null;
      found.push({
        index,
        length: end - index,
        text: source.slice(index, end).trim(),
        date: `${at.getFullYear()}-${p2(at.getMonth() + 1)}-${p2(at.getDate())}`,
        time,
        endTime: time && until && until > time ? until : null,
      });
    }
  }
  found.sort((a, b) => a.index - b.index);
  return found.filter((f, i) => found.findIndex((g) => g.date === f.date && g.time === f.time) === i).slice(0, max);
}
