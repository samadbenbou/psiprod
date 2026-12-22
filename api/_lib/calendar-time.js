// @ts-check
/**
 * Calendar time helpers: time zones, recurrence and public holidays.
 *
 * Two representations are used everywhere:
 *   wall  "YYYY-MM-DDTHH:MM:SS"  local clock time in the event's own time zone
 *   ms    epoch milliseconds (UTC)
 * Recurring events are expanded on the wall clock, then converted to UTC occurrence by occurrence, so a
 * 10:00 meeting stays at 10:00 when the clocks change.
 * All-day events are floating dates: their "UTC" value is midnight of the date itself, in every zone.
 */
import ICAL from 'ical.js';

export const DEFAULT_TZ = 'Africa/Casablanca';
export const DAY = 86_400_000;
export const MINUTE = 60_000;
/** Safety limit when walking a recurrence rule. */
const MAX_STEPS = 20_000;

/** @type {Map<string, Intl.DateTimeFormat>} */
const formats = new Map();

/** @param {string} tz */
function formatOf(tz) {
  let f = formats.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
    formats.set(tz, f);
  }
  return f;
}

/** @param {unknown} tz */
export function isTimeZone(tz) {
  if (typeof tz !== 'string' || !tz || tz.length > 60) return false;
  try {
    formatOf(tz);
    return true;
  } catch {
    return false;
  }
}

const p2 = (/** @type {number} */ n) => String(n).padStart(2, '0');

/** Epoch ms -> "YYYY-MM-DDTHH:MM:SS" read as UTC. @param {number} ms */
export const isoWall = (ms) => new Date(ms).toISOString().slice(0, 19);
/** "YYYY-MM-DD[T ]HH:MM[:SS]" read as if it were UTC -> ms (NaN when invalid). @param {string} wall */
export const wallMs = (wall) => Date.parse(`${wall.replace(' ', 'T')}Z`);

/** Morocco moved to GMT for good on 2026-09-20. Runtimes with older time zone data still answer UTC+1. */
const MOROCCO_GMT = Date.UTC(2026, 8, 20, 1);

/** Offset of a zone at an instant, in ms (positive east of Greenwich). @param {number} ms @param {string} tz */
export function offsetAt(ms, tz) {
  if (ms >= MOROCCO_GMT && (tz === 'Africa/Casablanca' || tz === 'Africa/El_Aaiun')) return 0;
  /** @type {Record<string, number>} */
  const v = {};
  for (const part of formatOf(tz).formatToParts(ms)) if (part.type !== 'literal') v[part.type] = Number(part.value);
  return Date.UTC(v.year, v.month - 1, v.day, v.hour, v.minute, v.second) - Math.floor(ms / 1000) * 1000;
}

/** Local clock time in a zone -> epoch ms. Times skipped by a clock change move forward. @param {string} wall @param {string} tz */
export function wallToUtc(wall, tz) {
  const guess = wallMs(wall);
  if (Number.isNaN(guess)) return NaN;
  const first = guess - offsetAt(guess, tz);
  const second = guess - offsetAt(first, tz);
  if (first === second) return first;
  // Around a change: keep the candidate that maps back to the requested clock time.
  if (second + offsetAt(second, tz) === guess) return second;
  return Math.max(first, second);
}

/** Epoch ms -> local clock time in a zone. @param {number} ms @param {string} tz */
export const utcToWall = (ms, tz) => isoWall(ms + offsetAt(ms, tz));

/**
 * Validates local input from a form or another module: "2026-12-24", "2026-12-24T15:00", "2026-12-24 15:00:00".
 * @param {unknown} v
 * @returns {string | null} wall time, or null when it is not a real date
 */
export function parseWall(v) {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(String(v ?? '').trim());
  if (!m) return null;
  const wall = `${m[1]}-${m[2]}-${m[3]}T${m[4] || '00'}:${m[5] || '00'}:${m[6] || '00'}`;
  const ms = wallMs(wall);
  return Number.isNaN(ms) || isoWall(ms) !== wall ? null : wall;
}

/** Database value of an instant ("YYYY-MM-DD HH:MM:SS", UTC). @param {number} ms */
export const dbTime = (ms) => isoWall(ms).replace('T', ' ');

/* ============================================================ recurrence */

const FREQS = ['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'];

/**
 * Checks an RRULE and returns it normalised (UNTIL as a wall time), or null when it is not supported.
 * @param {unknown} rule  "FREQ=WEEKLY;BYDAY=MO,WE;UNTIL=20270101T000000"
 */
export function cleanRule(rule) {
  const text = String(rule ?? '').trim().replace(/^RRULE:/i, '').toUpperCase();
  if (!text || text.length > 300) return null;
  /** @type {any} */
  let r;
  try {
    r = ICAL.Recur.fromString(text);
  } catch {
    return null;
  }
  if (!FREQS.includes(r.freq) || !(r.interval >= 1 && r.interval <= 999)) return null;
  if (r.count !== null && r.count !== undefined && !(r.count >= 1 && r.count <= 9999)) return null;
  return text;
}

/** Same rule with another end. @param {string} rule @param {string | null} untilWall */
export function ruleUntil(rule, untilWall) {
  const parts = rule.split(';').filter((p) => !/^(UNTIL|COUNT)=/.test(p));
  if (untilWall) parts.push(`UNTIL=${untilWall.replace(/[-:]/g, '')}`);
  return parts.join(';');
}

/**
 * One event as the expansion needs it (from the database or from an .ics file).
 * @typedef {{ start: string, end: string, tz: string, all_day: boolean, rrule: string | null, exdates: string[] }} Series
 */

/**
 * Start wall times of a series that overlap [from, to), oldest first.
 * @param {Series} s @param {number} from @param {number} to @param {number} [limit]
 * @returns {Array<{ original: string, start: number, end: number }>}
 */
export function expand(s, from, to, limit = 1500) {
  const length = wallMs(s.end) - wallMs(s.start);
  /** @param {string} wall */
  const occurrence = (wall) => {
    const endWall = isoWall(wallMs(wall) + length);
    return s.all_day
      ? { original: wall, start: wallMs(wall), end: wallMs(endWall) }
      : { original: wall, start: wallToUtc(wall, s.tz), end: wallToUtc(endWall, s.tz) };
  };
  const inside = (/** @type {{ start: number, end: number }} */ o) => o.start < to && (o.end > from || (o.end === o.start && o.start >= from));

  if (!s.rrule) {
    const o = occurrence(s.start);
    return inside(o) ? [o] : [];
  }
  const skip = new Set(s.exdates);
  /** @type {ReturnType<typeof expand>} */
  const out = [];
  try {
    const it = ICAL.Recur.fromString(s.rrule).iterator(ICAL.Time.fromDateTimeString(s.start));
    for (let i = 0; i < MAX_STEPS && out.length < limit; i++) {
      const t = it.next();
      if (!t) break;
      const wall = `${t.year}-${p2(t.month)}-${p2(t.day)}T${p2(t.hour)}:${p2(t.minute)}:${p2(t.second)}`;
      const approx = wallMs(wall);
      if (approx - DAY > to) break;
      if (approx + length + DAY < from || skip.has(wall)) continue;
      const o = occurrence(wall);
      if (inside(o)) out.push(o);
    }
  } catch {
    /* a rule ical.js cannot walk: no occurrences rather than a broken calendar */
  }
  return out;
}

/** Latest instant a series can reach (null = no end); used to skip finished series in SQL. @param {Series} s */
export function seriesEnd(s) {
  if (!s.rrule) return s.all_day ? wallMs(s.end) : wallToUtc(s.end, s.tz);
  const until = /UNTIL=(\d{4})(\d{2})(\d{2})/.exec(s.rrule);
  const length = wallMs(s.end) - wallMs(s.start);
  if (until) return Date.UTC(Number(until[1]), Number(until[2]) - 1, Number(until[3])) + length + 2 * DAY;
  if (!/COUNT=/.test(s.rrule)) return null;
  const all = expand({ ...s, exdates: [] }, wallMs(s.start) - 2 * DAY, wallMs(s.start) + 200 * 366 * DAY, 10_000);
  return all.length ? all[all.length - 1].end : null;
}

/* ============================================================ public holidays */

/** Easter Sunday (Gregorian). @param {number} y */
function easter(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100;
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return Date.UTC(y, Math.floor(n / 31) - 1, (n % 31) + 1);
}

const hijri = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', { timeZone: 'UTC', month: 'numeric', day: 'numeric' });

/** @typedef {{ en: string, fr: string, ar: string }} Names */
/** @typedef {{ date: string, names: Names, estimated: boolean, off: boolean }} Holiday */

/** Moroccan religious holidays by "month/day" of the Hijri calendar. The official date follows the moon sighting. */
const MA_HIJRI = /** @type {Record<string, Names>} */ ({
  '1/1': { en: 'Islamic New Year', fr: 'Nouvel an de l’Hégire', ar: 'فاتح محرم' },
  '3/12': { en: 'Prophet’s Birthday', fr: 'Aïd Al Mawlid', ar: 'عيد المولد النبوي' },
  '3/13': { en: 'Prophet’s Birthday (day 2)', fr: 'Aïd Al Mawlid (2e jour)', ar: 'عيد المولد النبوي (اليوم الثاني)' },
  '10/1': { en: 'Eid al-Fitr', fr: 'Aïd Al Fitr', ar: 'عيد الفطر' },
  '10/2': { en: 'Eid al-Fitr (day 2)', fr: 'Aïd Al Fitr (2e jour)', ar: 'عيد الفطر (اليوم الثاني)' },
  '12/10': { en: 'Eid al-Adha', fr: 'Aïd Al Adha', ar: 'عيد الأضحى' },
  '12/11': { en: 'Eid al-Adha (day 2)', fr: 'Aïd Al Adha (2e jour)', ar: 'عيد الأضحى (اليوم الثاني)' },
});

const MA_FIXED = /** @type {Array<[string, Names]>} */ ([
  ['01-01', { en: 'New Year’s Day', fr: 'Jour de l’an', ar: 'رأس السنة الميلادية' }],
  ['01-11', { en: 'Independence Manifesto Day', fr: 'Manifeste de l’indépendance', ar: 'ذكرى تقديم وثيقة الاستقلال' }],
  ['01-14', { en: 'Amazigh New Year', fr: 'Nouvel an amazigh', ar: 'رأس السنة الأمازيغية' }],
  ['05-01', { en: 'Labour Day', fr: 'Fête du travail', ar: 'عيد الشغل' }],
  ['07-30', { en: 'Throne Day', fr: 'Fête du Trône', ar: 'عيد العرش' }],
  ['08-14', { en: 'Oued Ed-Dahab Day', fr: 'Allégeance Oued Eddahab', ar: 'ذكرى استرجاع إقليم وادي الذهب' }],
  ['08-20', { en: 'Revolution of the King and the People', fr: 'Révolution du Roi et du Peuple', ar: 'ذكرى ثورة الملك والشعب' }],
  ['08-21', { en: 'Youth Day', fr: 'Fête de la Jeunesse', ar: 'عيد الشباب' }],
  ['10-31', { en: 'Unity Day', fr: 'Aïd Al Wahda', ar: 'عيد الوحدة' }],
  ['11-06', { en: 'Green March Day', fr: 'Marche Verte', ar: 'ذكرى المسيرة الخضراء' }],
  ['11-18', { en: 'Independence Day', fr: 'Fête de l’Indépendance', ar: 'عيد الاستقلال' }],
]);

const FR_FIXED = /** @type {Array<[string, Names]>} */ ([
  ['01-01', { en: 'New Year’s Day', fr: 'Jour de l’an', ar: 'رأس السنة الميلادية' }],
  ['05-01', { en: 'Labour Day', fr: 'Fête du travail', ar: 'عيد الشغل' }],
  ['05-08', { en: 'Victory in Europe Day', fr: 'Victoire 1945', ar: 'عيد النصر' }],
  ['07-14', { en: 'Bastille Day', fr: 'Fête nationale', ar: 'العيد الوطني الفرنسي' }],
  ['08-15', { en: 'Assumption Day', fr: 'Assomption', ar: 'عيد انتقال العذراء' }],
  ['11-01', { en: 'All Saints’ Day', fr: 'Toussaint', ar: 'عيد جميع القديسين' }],
  ['11-11', { en: 'Armistice Day', fr: 'Armistice 1918', ar: 'يوم الهدنة' }],
  ['12-25', { en: 'Christmas Day', fr: 'Noël', ar: 'عيد الميلاد' }],
]);
const FR_EASTER = /** @type {Array<[number, Names]>} */ ([
  [1, { en: 'Easter Monday', fr: 'Lundi de Pâques', ar: 'اثنين الفصح' }],
  [39, { en: 'Ascension Day', fr: 'Ascension', ar: 'عيد الصعود' }],
  [50, { en: 'Whit Monday', fr: 'Lundi de Pentecôte', ar: 'اثنين العنصرة' }],
]);

export const HOLIDAY_COUNTRIES = /** @type {const} */ (['MA', 'FR']);

/** @param {string} country @param {number} from @param {number} to @returns {Holiday[]} */
export function holidays(country, from, to) {
  /** @type {Holiday[]} */
  const out = [];
  const first = new Date(from).getUTCFullYear();
  const last = Math.min(new Date(to).getUTCFullYear(), first + 20);
  const add = (/** @type {number} */ ms, /** @type {Names} */ names, estimated = false) => {
    if (ms < to && ms + DAY > from) out.push({ date: isoWall(ms).slice(0, 10), names, estimated, off: true });
  };
  for (let y = first; y <= last; y++) {
    for (const [md, names] of country === 'MA' ? MA_FIXED : country === 'FR' ? FR_FIXED : []) add(Date.parse(`${y}-${md}T00:00:00Z`), names);
    if (country === 'FR') for (const [n, names] of FR_EASTER) add(easter(y) + n * DAY, names);
  }
  if (country === 'MA') {
    const begin = Math.floor(from / DAY) * DAY;
    for (let d = begin, i = 0; d < to && i < 366 * 5; d += DAY, i++) {
      const parts = hijri.formatToParts(d);
      const key = `${parts.find((p) => p.type === 'month')?.value}/${parts.find((p) => p.type === 'day')?.value}`;
      if (MA_HIJRI[key]) add(d, MA_HIJRI[key], true);
    }
  }
  return out.sort((a, b) => (a.date < b.date ? -1 : 1));
}
