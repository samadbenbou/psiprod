// @ts-check
/**
 * iCalendar (.ics) reading and writing, and safe download of external calendars.
 * Used by feeds (Google, Apple and Outlook subscribe to them), invitations, file import and subscriptions.
 */
import dns from 'node:dns';
import https from 'node:https';
import net from 'node:net';
import ICAL from 'ical.js';
import { DAY, DEFAULT_TZ, isTimeZone, isoWall, offsetAt, utcToWall, wallMs, wallToUtc } from './calendar-time.js';

/**
 * @typedef {import('./calendar-time.js').Series & {
 *   uid: string, title: string, description: string, location: string, url?: string, busy: boolean, cancelled?: boolean,
 *   recurrence_id?: string | null, updated_at?: string, sequence?: number,
 *   organizer?: { name: string, email: string } | null, attendees?: Array<{ name: string, email: string, status: string }>,
 * }} IcsEvent
 */

/* ============================================================ writing */

const esc = (/** @type {unknown} */ s) => String(s ?? '').replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1');
const param = (/** @type {string} */ s) => `"${s.replace(/["\r\n]/g, '')}"`;
const compact = (/** @type {string} */ wall) => wall.replace(/[-:]/g, '');
const utcStamp = (/** @type {number} */ ms) => `${compact(isoWall(ms))}Z`;

/** Lines longer than 75 bytes are folded (RFC 5545), never inside a character. @param {string} line */
function fold(line) {
  let out = '';
  let size = 0;
  for (const ch of line) {
    const n = Buffer.byteLength(ch);
    if (size + n > 74) {
      out += '\r\n ';
      size = 1;
    }
    out += ch;
    size += n;
  }
  return out;
}

const stampOffset = (/** @type {number} */ ms) => {
  const m = Math.round(Math.abs(ms) / 60000);
  return `${ms < 0 ? '-' : '+'}${String(Math.floor(m / 60)).padStart(2, '0')}${String(m % 60).padStart(2, '0')}`;
};

/** VTIMEZONE listing the real clock changes of a zone around the given years. @param {string} tz @param {number} from @param {number} to */
function vtimezone(tz, from, to) {
  const lines = ['BEGIN:VTIMEZONE', `TZID:${tz}`];
  const block = (/** @type {number} */ at, /** @type {number} */ before, /** @type {number} */ after) => {
    const kind = after > before ? 'DAYLIGHT' : 'STANDARD';
    lines.push(`BEGIN:${kind}`, `DTSTART:${compact(isoWall(at + before))}`, `TZOFFSETFROM:${stampOffset(before)}`, `TZOFFSETTO:${stampOffset(after)}`, `END:${kind}`);
  };
  let offset = offsetAt(from, tz);
  block(from, offset, offset);
  for (let d = from; d < to; d += DAY) {
    const next = offsetAt(d + DAY, tz);
    if (next === offset) continue;
    let lo = d, hi = d + DAY;
    while (hi - lo > 1000) {
      const mid = Math.floor((lo + hi) / 2000) * 1000;
      if (mid <= lo) break;
      if (offsetAt(mid, tz) === offset) lo = mid;
      else hi = mid;
    }
    block(hi, offset, next);
    offset = next;
  }
  lines.push('END:VTIMEZONE');
  return lines;
}

const PARTSTAT = /** @type {Record<string, string>} */ ({ accepted: 'ACCEPTED', declined: 'DECLINED', tentative: 'TENTATIVE', pending: 'NEEDS-ACTION' });

/**
 * @param {IcsEvent[]} events
 * @param {{ name?: string, method?: 'PUBLISH' | 'CANCEL' }} [opts]
 */
export function buildIcs(events, opts = {}) {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//PSIPROD//Calendar//EN', 'CALSCALE:GREGORIAN', `METHOD:${opts.method || 'PUBLISH'}`];
  if (opts.name) lines.push(`NAME:${esc(opts.name)}`, `X-WR-CALNAME:${esc(opts.name)}`, 'REFRESH-INTERVAL;VALUE=DURATION:PT1H', 'X-PUBLISHED-TTL:PT1H');

  /** Zones needed by recurring events (single events are written in UTC). @type {Map<string, number>} */
  const zones = new Map();
  for (const e of events) if (!e.all_day && (e.rrule || e.recurrence_id)) zones.set(e.tz, Math.min(zones.get(e.tz) ?? Infinity, wallMs(e.start)));
  const horizon = Date.now() + 3 * 366 * DAY;
  for (const [tz, start] of zones) lines.push(...vtimezone(tz, Math.max(start - 370 * DAY, Date.now() - 6 * 366 * DAY), horizon));

  for (const e of events) {
    const zoned = !e.all_day && (e.rrule || e.recurrence_id);
    const at = (/** @type {string} */ name, /** @type {string} */ wall) =>
      e.all_day ? `${name};VALUE=DATE:${compact(wall.slice(0, 10))}` : zoned ? `${name};TZID=${e.tz}:${compact(wall)}` : `${name}:${utcStamp(wallToUtc(wall, e.tz))}`;
    lines.push('BEGIN:VEVENT', `UID:${esc(e.uid)}`, `DTSTAMP:${utcStamp(e.updated_at ? wallMs(e.updated_at) : Date.now())}`, `SEQUENCE:${e.sequence || 0}`);
    if (e.recurrence_id) lines.push(at('RECURRENCE-ID', e.recurrence_id));
    lines.push(at('DTSTART', e.start), at('DTEND', e.end), `SUMMARY:${esc(e.title)}`);
    if (e.rrule) {
      // UNTIL is kept as local time internally; the standard wants UTC (or a date for all-day events).
      lines.push(`RRULE:${e.rrule.replace(/UNTIL=(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})Z?)?/, (_, y, m, d, h = '23', mi = '59', s = '59') => (e.all_day ? `UNTIL=${y}${m}${d}` : `UNTIL=${utcStamp(wallToUtc(`${y}-${m}-${d}T${h}:${mi}:${s}`, e.tz))}`))}`);
      for (const x of e.exdates) lines.push(at('EXDATE', x));
    }
    if (e.description) lines.push(`DESCRIPTION:${esc(e.description)}`);
    if (e.location) lines.push(`LOCATION:${esc(e.location)}`);
    if (e.url) lines.push(`URL:${e.url.replace(/[\r\n]/g, '')}`);
    if (e.organizer) lines.push(`ORGANIZER;CN=${param(e.organizer.name || e.organizer.email)}:mailto:${e.organizer.email}`);
    for (const a of e.attendees || []) lines.push(`ATTENDEE;CN=${param(a.name || a.email)};PARTSTAT=${PARTSTAT[a.status] || 'NEEDS-ACTION'}:mailto:${a.email}`);
    lines.push(`STATUS:${e.cancelled || opts.method === 'CANCEL' ? 'CANCELLED' : 'CONFIRMED'}`, `TRANSP:${e.busy ? 'OPAQUE' : 'TRANSPARENT'}`, 'END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}

/* ============================================================ reading */

/** Zone names Outlook writes instead of the IANA ones. */
const WINDOWS_ZONES = /** @type {Record<string, string>} */ ({
  'Morocco Standard Time': 'Africa/Casablanca', 'Greenwich Standard Time': 'Atlantic/Reykjavik', 'GMT Standard Time': 'Europe/London', 'Romance Standard Time': 'Europe/Paris',
  'W. Europe Standard Time': 'Europe/Berlin', 'Central Europe Standard Time': 'Europe/Budapest', 'Central European Standard Time': 'Europe/Warsaw', 'GTB Standard Time': 'Europe/Bucharest',
  'E. Europe Standard Time': 'Europe/Chisinau', 'FLE Standard Time': 'Europe/Kiev', 'Turkey Standard Time': 'Europe/Istanbul', 'Egypt Standard Time': 'Africa/Cairo', 'Arab Standard Time': 'Asia/Riyadh',
  'Arabian Standard Time': 'Asia/Dubai', 'Russian Standard Time': 'Europe/Moscow', 'India Standard Time': 'Asia/Kolkata', 'China Standard Time': 'Asia/Shanghai', 'Tokyo Standard Time': 'Asia/Tokyo',
  'Eastern Standard Time': 'America/New_York', 'Central Standard Time': 'America/Chicago', 'Mountain Standard Time': 'America/Denver', 'Pacific Standard Time': 'America/Los_Angeles',
  'W. Central Africa Standard Time': 'Africa/Lagos', 'South Africa Standard Time': 'Africa/Johannesburg', 'E. South America Standard Time': 'America/Sao_Paulo', UTC: 'UTC',
});

/**
 * @param {string} text
 * @param {{ tz?: string, max?: number }} [opts]
 * @returns {{ name: string, events: IcsEvent[] }}
 */
export function parseIcs(text, opts = {}) {
  /** @type {any} */
  let root;
  try {
    const parsed = ICAL.parse(text.replace(/^\uFEFF/, ''));
    root = new ICAL.Component(Array.isArray(parsed[0]) ? parsed[0] : parsed);
  } catch {
    throw new Error('invalid_ics');
  }
  if (root.name !== 'vcalendar') throw new Error('invalid_ics');
  const calendarZone = String(root.getFirstPropertyValue('x-wr-timezone') || '');
  const fallback = isTimeZone(calendarZone) ? calendarZone : opts.tz && isTimeZone(opts.tz) ? opts.tz : DEFAULT_TZ;
  const zoneOf = (/** @type {any} */ prop) => {
    const id = String(prop?.getParameter?.('tzid') || '').replace(/^\/[^/]+\/[^/]+\//, '');
    if (isTimeZone(id)) return id;
    if (WINDOWS_ZONES[id]) return WINDOWS_ZONES[id];
    return fallback;
  };
  const p2 = (/** @type {number} */ n) => String(n).padStart(2, '0');
  const wallOf = (/** @type {any} */ t) => `${String(t.year).padStart(4, '0')}-${p2(t.month)}-${p2(t.day)}T${p2(t.isDate ? 0 : t.hour)}:${p2(t.isDate ? 0 : t.minute)}:${p2(t.isDate ? 0 : t.second)}`;
  const isUtc = (/** @type {any} */ t) => t.zone?.tzid === 'UTC' || t.timezone === 'Z';

  /** @type {IcsEvent[]} */
  const events = [];
  for (const c of root.getAllSubcomponents('vevent')) {
    if (events.length >= (opts.max ?? 5000)) break;
    try {
      const startProp = c.getFirstProperty('dtstart');
      const start = startProp?.getFirstValue();
      if (!start) continue;
      const allDay = !!start.isDate;
      const tz = allDay ? fallback : isUtc(start) ? 'UTC' : zoneOf(startProp);
      /** Any date value of this event, on the wall clock of its start zone. */
      const local = (/** @type {any} */ prop, /** @type {any} */ value) => {
        const wall = wallOf(value);
        if (allDay || value.isDate) return wall;
        const from = isUtc(value) ? 'UTC' : zoneOf(prop);
        return from === tz ? wall : utcToWall(wallToUtc(wall, from), tz);
      };
      const startWall = wallOf(start);
      const endProp = c.getFirstProperty('dtend');
      const duration = c.getFirstPropertyValue('duration');
      let endWall = endProp ? local(endProp, endProp.getFirstValue()) : duration ? isoWall(wallMs(startWall) + duration.toSeconds() * 1000) : allDay ? isoWall(wallMs(startWall) + DAY) : startWall;
      if (wallMs(endWall) < wallMs(startWall)) endWall = startWall;
      const rule = c.getFirstPropertyValue('rrule');
      let rrule = rule ? String(rule.toString()) : null;
      if (rrule && rule.until) rrule = rrule.replace(/UNTIL=[^;]+/, `UNTIL=${(rule.until.isDate ? `${wallOf(rule.until).slice(0, 10)}T23:59:59` : local(null, rule.until)).replace(/[-:]/g, '')}`);
      const exdates = c.getAllProperties('exdate').flatMap((/** @type {any} */ x) => x.getValues().map((/** @type {any} */ v) => (v.isDate && !allDay ? `${wallOf(v).slice(0, 10)}${startWall.slice(10)}` : local(x, v))));
      const recProp = c.getFirstProperty('recurrence-id');
      const text1 = (/** @type {string} */ n, /** @type {number} */ max) => String(c.getFirstPropertyValue(n) ?? '').slice(0, max);
      const uid = text1('uid', 250);
      events.push({
        uid: uid || `${startWall}-${text1('summary', 60)}`,
        title: text1('summary', 255),
        description: text1('description', 8000),
        location: text1('location', 500),
        start: startWall,
        end: endWall,
        tz,
        all_day: allDay,
        rrule,
        exdates,
        recurrence_id: recProp ? local(recProp, recProp.getFirstValue()) : null,
        busy: text1('transp', 20).toUpperCase() !== 'TRANSPARENT',
        cancelled: text1('status', 20).toUpperCase() === 'CANCELLED',
      });
    } catch {
      /* one unreadable event must not hide the others */
    }
  }
  // Changed occurrences replace the original one in their series.
  const masters = new Map(events.filter((e) => e.rrule).map((e) => [e.uid, e]));
  for (const e of events) if (e.recurrence_id) masters.get(e.uid)?.exdates.push(e.recurrence_id);
  return { name: String(root.getFirstPropertyValue('x-wr-calname') || '').slice(0, 120), events };
}

/* ============================================================ download */

const blocked = new net.BlockList();
for (const [a, n] of /** @type {const} */ ([['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 4], ['240.0.0.0', 4]])) blocked.addSubnet(a, n, 'ipv4');
for (const [a, n] of /** @type {const} */ ([['::', 127], ['64:ff9b::', 96], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8]])) blocked.addSubnet(a, n, 'ipv6');

/** Private, loopback and link-local addresses are never fetched. @param {string} ip */
export function isPublicIp(ip) {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  const v = mapped ? mapped[1] : ip;
  const kind = net.isIP(v);
  if (!kind) return false;
  if (kind === 6 && /^::ffff:/i.test(v)) return false;
  return !blocked.check(v, kind === 4 ? 'ipv4' : 'ipv6');
}

/** The address is checked at connection time, so a name cannot switch to a private address after the check. */
export const safeLookup = (/** @type {string} */ host, /** @type {any} */ options, /** @type {any} */ cb) => {
  dns.lookup(host, { ...options, all: true }, (err, list) => {
    if (err) return cb(err);
    const ok = /** @type {dns.LookupAddress[]} */ (/** @type {unknown} */ (list)).filter((a) => isPublicIp(a.address));
    if (!ok.length) return cb(new Error('blocked_address'));
    return options.all ? cb(null, ok) : cb(null, ok[0].address, ok[0].family);
  });
};

/** webcal:// and https:// links only. @param {string} link @param {number} [max] @returns {string | null} */
export function calendarUrl(link, max = 1000) {
  try {
    const u = new URL(link.trim().replace(/^webcals?:\/\//i, 'https://'));
    if (u.protocol !== 'https:' || u.username || u.password || (u.port && u.port !== '443')) return null;
    if (net.isIP(u.hostname.replace(/^\[|\]$/g, ''))) return null;
    return u.toString().slice(0, max);
  } catch {
    return null;
  }
}

/** @param {string} link @param {number} [redirects] @returns {Promise<string>} */
export function downloadIcs(link, redirects = 3) {
  const url = calendarUrl(link);
  if (!url) return Promise.reject(new Error('invalid_url'));
  return new Promise((resolve, reject) => {
    const req = https.get(url, { lookup: safeLookup, timeout: 10_000, headers: { Accept: 'text/calendar, text/plain;q=0.8', 'User-Agent': 'PSIPROD-Calendar/1.0' } }, (res) => {
      const code = res.statusCode || 0;
      if (code >= 300 && code < 400 && res.headers.location) {
        res.resume();
        if (redirects <= 0) return reject(new Error('too_many_redirects'));
        return resolve(downloadIcs(new URL(res.headers.location, url).toString(), redirects - 1));
      }
      if (code !== 200) {
        res.resume();
        return reject(new Error(`http_${code}`));
      }
      /** @type {Buffer[]} */
      const chunks = [];
      let size = 0;
      res.on('data', (c) => {
        size += c.length;
        if (size > 4_000_000) req.destroy(new Error('too_large'));
        else chunks.push(c);
      });
      res.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
      res.on('error', reject);
    });
    const timer = setTimeout(() => req.destroy(new Error('timeout')), 15_000);
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('close', () => clearTimeout(timer));
    req.on('error', reject);
  });
}
