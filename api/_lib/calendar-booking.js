// @ts-check
/**
 * Booking links. Public (no sign-in):
 *   GET  /api/calendar/public/book/<slug>                      page details
 *   GET  /api/calendar/public/book/<slug>/slots?from=&days=    open times (UTC)
 *   POST /api/calendar/public/book/<slug>                      reserve a time
 *   GET  /api/calendar/public/booking/<token>                  the visitor's own booking
 *   POST /api/calendar/public/booking/<token>                  { action: "cancel" | "move", start }
 *   GET|POST /api/calendar/public/rsvp/<token>                 answer an invitation
 */
import { waitUntil } from '@vercel/functions';
import { one, query, rateLimit, rows } from './db.js';
import { clientIp, fail, header, isEmail, jsonBody, originOf, queryOf, sendJson, slugify, str } from './http.js';
import { DAY, DEFAULT_TZ, HOLIDAY_COUNTRIES, MINUTE, dbTime, holidays, isTimeZone, isoWall, utcToWall, wallToUtc } from './calendar-time.js';
import { useMeet } from './google.js';
import { announce, announceRemoval } from './team-notices.js';
import { busyTimes, defaultCalendar, eventColumns, googleLater, icsOf, insertEvent, newToken, notifyGuests, senderOf, setGuests, teamCalendar, updateEvent, withDetails, withLock } from './calendar-store.js';
import { deliver, mailLang, renderMail, whenText } from './calendar-mail.js';
import { buildIcs } from './calendar-ics.js';

const clip = (/** @type {unknown} */ s, /** @type {number} */ n) => [...str(s).trim()].slice(0, n).join('');
const int = (/** @type {unknown} */ v, /** @type {number} */ min, /** @type {number} */ max, /** @type {number} */ d) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : d;
};
const HOUR = /^([01]\d|2[0-3]):[0-5]\d$|^24:00$/;
export const DEFAULT_AVAILABILITY = Object.fromEntries([1, 2, 3, 4, 5].map((d) => [d, [['09:00', '12:30'], ['14:00', '18:00']]]));

/** @param {unknown} v */
function cleanAvailability(v) {
  /** @type {Record<string, string[][]>} */
  const out = {};
  if (v && typeof v === 'object') {
    for (let d = 1; d <= 7; d++) {
      const list = /** @type {any} */ (v)[d];
      if (!Array.isArray(list)) continue;
      const ranges = list.filter((r) => Array.isArray(r) && HOUR.test(r[0]) && HOUR.test(r[1]) && r[0] < r[1]).map((r) => [r[0], r[1]]).sort((a, b) => (a[0] < b[0] ? -1 : 1)).slice(0, 6);
      if (ranges.length) out[d] = ranges;
    }
  }
  return out;
}

const pageOut = (/** @type {any} */ p) => ({ ...p, availability: JSON.parse(p.availability || '{}') });

/**
 * /api/calendar/booking-pages — the owner's booking links.
 * @param {import('node:http').IncomingMessage} req @param {import('node:http').ServerResponse} res @param {import('./calendar-store.js').Account} me @param {string[]} seg @param {string} method
 */
export async function bookingPagesRoute(req, res, me, seg, method) {
  const id = /^\d+$/.test(seg[2] || '') ? Number(seg[2]) : null;
  if (method === 'GET' && id === null) return sendJson(res, 200, { items: (await rows('SELECT * FROM cal_booking_pages WHERE account_id = $1 ORDER BY id', [me.id])).map(pageOut) });

  if ((method === 'POST' && id === null) || (method === 'PATCH' && id !== null)) {
    const base = id === null ? null : await one('SELECT * FROM cal_booking_pages WHERE id = $1 AND account_id = $2', [id, me.id]);
    if (id !== null && !base) fail(404, 'not_found');
    const input = { ...(base ? pageOut(base) : { availability: DEFAULT_AVAILABILITY }), ...(await jsonBody(req)) };
    const title = clip(input.title, 160);
    if (!title) fail(422, 'validation', { fields: { title: 'required' } });
    if (!isTimeZone(input.timezone || DEFAULT_TZ)) fail(422, 'validation', { fields: { timezone: 'invalid' } });
    const type = ['video', 'phone', 'place'].includes(str(input.location_type)) ? str(input.location_type) : 'video';
    const location = clip(input.location, 500);
    if (type === 'video' && location && !/^https:\/\/\S+$/.test(location)) fail(422, 'validation', { fields: { location: 'invalid' } });
    // The page may write to the owner's own calendars or to the team calendar.
    const calendar = await one(`SELECT id FROM cal_calendars WHERE id = $1 AND ((account_id = $2 AND kind = 'personal') OR kind = 'team')`, [Number(input.calendar_id) || 0, me.id]);
    const slug = slugify(str(input.slug) || title).slice(0, 80);
    if (await one('SELECT id FROM cal_booking_pages WHERE slug = $1 AND id <> $2', [slug, id ?? 0])) fail(409, 'slug_taken');
    const v = {
      calendar_id: calendar?.id ?? (await teamCalendar()).id, slug, title, description: clip(input.description, 2000) || null, duration: int(input.duration, 5, 480, 30), buffer_before: int(input.buffer_before, 0, 240, 0), buffer_after: int(input.buffer_after, 0, 240, 0),
      min_notice: int(input.min_notice, 0, 43200, 240), max_days: int(input.max_days, 1, 365, 60), daily_limit: int(input.daily_limit, 0, 50, 0), timezone: input.timezone || DEFAULT_TZ, availability: JSON.stringify(cleanAvailability(input.availability)),
      skip_holidays: HOLIDAY_COUNTRIES.includes(input.skip_holidays) ? input.skip_holidays : '', location_type: type, location, active: input.active === undefined ? true : !!input.active,
    };
    const keys = Object.keys(v);
    const row = base
      ? await one(`UPDATE cal_booking_pages SET ${keys.map((k, i) => `${k} = $${i + 2}`).join(', ')}, updated_at = LOCALTIMESTAMP(0) WHERE id = $1 RETURNING *`, [id, ...Object.values(v)])
      : await one(`INSERT INTO cal_booking_pages (account_id, ${keys.join(', ')}) VALUES ($1, ${keys.map((_, i) => `$${i + 2}`).join(', ')}) RETURNING *`, [me.id, ...Object.values(v)]);
    return sendJson(res, base ? 200 : 201, { item: pageOut(row) });
  }

  if (method === 'DELETE' && id !== null) {
    if (!(await one('DELETE FROM cal_booking_pages WHERE id = $1 AND account_id = $2 RETURNING id', [id, me.id]))) fail(404, 'not_found');
    return sendJson(res, 200, { ok: true });
  }
  fail(405, 'method_not_allowed');
}

/**
 * Open start times of a booking page.
 * @param {any} page @param {string} email owner's address @param {number} from @param {number} to @param {number} [exceptEvent] a booking being moved does not block itself
 * @returns {Promise<number[]>}
 */
export async function openSlots(page, email, from, to, exceptEvent) {
  const now = Date.now();
  const start = Math.max(from, now + page.min_notice * MINUTE);
  const end = Math.min(to, now + page.max_days * DAY);
  if (start >= end) return [];
  const before = page.buffer_before * MINUTE;
  const after = page.buffer_after * MINUTE;
  const length = page.duration * MINUTE;
  const except = exceptEvent ? [exceptEvent] : [];
  const busy = await busyTimes(page.account_id, email, start - DAY, end + DAY, except);
  const off = new Set(page.skip_holidays ? holidays(page.skip_holidays, start - DAY, end + DAY).map((h) => h.date) : []);
  /** @type {Map<string, number>} */
  const perDay = new Map();
  if (page.daily_limit) {
    for (const b of await rows(`SELECT e.start_at FROM cal_bookings b JOIN cal_events e ON e.id = b.event_id WHERE b.page_id = $1 AND b.status = 'confirmed' AND e.id <> $2 AND e.start_at > $3`, [page.id, exceptEvent || 0, dbTime(start - DAY)])) {
      const day = utcToWall(Date.parse(`${b.start_at.replace(' ', 'T')}Z`), page.timezone).slice(0, 10);
      perDay.set(day, (perDay.get(day) || 0) + 1);
    }
  }
  const availability = JSON.parse(page.availability || '{}');
  const step = Math.min(length, page.duration % 60 === 0 && page.duration > 60 ? 60 * MINUTE : 30 * MINUTE);
  /** @type {number[]} */
  const out = [];
  const firstDay = Date.parse(`${utcToWall(start, page.timezone).slice(0, 10)}T00:00:00Z`);
  for (let d = firstDay; d < end + DAY; d += DAY) {
    const date = isoWall(d).slice(0, 10);
    if (off.has(date) || (page.daily_limit && (perDay.get(date) || 0) >= page.daily_limit)) continue;
    const weekday = new Date(d).getUTCDay() || 7;
    for (const [a, b] of availability[weekday] || []) {
      const open = wallToUtc(`${date}T${a}:00`, page.timezone);
      const close = b === '24:00' ? wallToUtc(`${isoWall(d + DAY).slice(0, 10)}T00:00:00`, page.timezone) : wallToUtc(`${date}T${b}:00`, page.timezone);
      for (let t = open; t + length <= close; t += step) {
        if (t < start || t >= end) continue;
        if (!busy.some((x) => x.start < t + length + after && x.end > t - before)) out.push(t);
      }
    }
  }
  return [...new Set(out)].sort((x, y) => x - y);
}

/** Page and its owner; a disabled mailbox closes its pages. @param {string} slug */
async function publicPage(slug) {
  const page = await one(`SELECT p.*, a.email AS owner_email, a.display_name AS owner_name FROM cal_booking_pages p JOIN mail_accounts a ON a.id = p.account_id WHERE p.slug = $1 AND p.active AND a.is_active`, [clip(slug, 80)]);
  return page || fail(404, 'not_found');
}

const publicFields = (/** @type {any} */ p) => ({ slug: p.slug, title: p.title, description: p.description || '', duration: p.duration, timezone: p.timezone, max_days: p.max_days, location_type: p.location_type, location: p.location_type === 'place' ? p.location : '', host: p.owner_name || 'PSIPROD' });

/** Message to the mailbox owner about a booking. @param {any} event @param {any} booking @param {'host' | 'hostCancel' | 'hostMoved'} kind */
async function tellHost(event, booking, kind) {
  const sender = await senderOf(event.account_id, event.host_name);
  const at = (/** @type {string} */ v) => Date.parse(`${v.replace(' ', 'T')}Z`);
  const m = renderMail({
    kind, lang: sender.lang, title: event.title, host: sender.name, when: whenText({ start: at(event.start_at), end: at(event.end_at), all_day: false }, event.start_wall, event.end_wall, event.timezone, sender.lang), location: event.location, video: event.video_url,
    guest: { name: booking.name, email: booking.email, phone: booking.phone, company: booking.company, notes: booking.notes || '' },
  });
  return deliver({ from: { email: sender.email, name: 'PSIPROD Calendar' }, to: sender.email, ...m });
}

/** Sending continues after the answer, so the visitor does not wait for the mail service. @param {Promise<unknown>} p */
const later = (p) => waitUntil(p.catch((e) => console.error('PSIPROD booking mail failed:', e?.message)));

/** @param {any} page @param {string} email @param {number} start @param {number} [except] */
async function requireOpen(page, email, start, except) {
  if (!Number.isFinite(start)) fail(422, 'validation', { fields: { start: 'invalid' } });
  if (!(await openSlots(page, email, start, start + MINUTE, except)).includes(start)) fail(409, 'slot_taken');
}

/**
 * @param {import('node:http').IncomingMessage} req @param {import('node:http').ServerResponse} res @param {string[]} seg ['calendar', 'public', kind, key, ...] @param {string} method
 */
export async function publicCalendarRoute(req, res, seg, method) {
  const [, , kind, key = '', extra] = seg;
  const ip = clientIp(req);

  if (kind === 'book' && method === 'GET' && !extra) return sendJson(res, 200, { page: publicFields(await publicPage(key)) });

  if (kind === 'book' && method === 'GET' && extra === 'slots') {
    const page = await publicPage(key);
    const q = queryOf(req);
    const from = Date.parse(str(q.from)) || Date.now();
    const token = str(q.booking);
    const moving = token ? await one('SELECT event_id FROM cal_bookings WHERE token = $1 AND page_id = $2', [token, page.id]) : null;
    const slots = await openSlots(page, page.owner_email, from - DAY, from + int(q.days, 1, 45, 31) * DAY + DAY, moving?.event_id);
    return sendJson(res, 200, { slots: slots.map((t) => `${isoWall(t)}Z`) });
  }

  if (kind === 'book' && method === 'POST' && !extra) {
    const page = await publicPage(key);
    const input = await jsonBody(req);
    if (input.website) return sendJson(res, 201, { ok: true }); // honeypot
    /** @type {Record<string, string>} */
    const bad = {};
    const name = clip(input.name, 190).replace(/[\r\n<>]/g, ' ').trim();
    const email = str(input.email).trim().toLowerCase();
    if (name.length < 2) bad.name = 'invalid';
    if (!isEmail(email)) bad.email = 'invalid';
    const phone = clip(input.phone, 60);
    if (page.location_type === 'phone' && phone.replace(/\D/g, '').length < 6) bad.phone = 'invalid';
    if (Object.keys(bad).length) fail(422, 'validation', { fields: bad });
    if (!(await rateLimit('cal_book', ip, 8, 3600))) fail(429, 'too_many_requests');
    const lang = mailLang(input.lang);
    const timezone = isTimeZone(input.timezone) ? str(input.timezone) : page.timezone;
    const company = clip(input.company, 190);
    const notes = clip(input.notes, 2000);
    const start = Date.parse(str(input.start));

    const { event, booking } = await withLock(`book:${page.account_id}`, async () => {
      await requireOpen(page, page.owner_email, start);
      const client = await one('SELECT id FROM biz_clients WHERE lower(email) = $1 ORDER BY active DESC, id LIMIT 1', [email]);
      const calendar = page.calendar_id || (await defaultCalendar(page.account_id)).id;
      const columns = eventColumns({
        title: `${page.title} - ${company || name}`, timezone: page.timezone, start_time: utcToWall(start, page.timezone), end_time: utcToWall(start + page.duration * MINUTE, page.timezone), kind: 'meeting',
        description: notes, location: page.location_type === 'place' ? page.location : page.location_type === 'phone' ? phone : '', video_url: page.location_type === 'video' ? page.location || 'auto' : '',
        reminders: [{ minutes: 1440, method: 'email' }, { minutes: 15, method: 'popup' }], client_id: client?.id,
      });
      const row = await insertEvent({ ...columns, calendar_id: calendar, account_id: page.account_id, source: 'booking' });
      await setGuests(row.id, [{ email, name, status: 'accepted' }]);
      const b = await one('INSERT INTO cal_bookings (page_id, event_id, token, name, email, phone, company, notes, lang, timezone, ip) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *', [page.id, row.id, newToken(), name, email, phone, company, notes, lang, timezone, ip]);
      return { event: (await withDetails([row]))[0], booking: b };
    });
    if (page.location_type === 'video' && !page.location) await useMeet(event);
    announce(event.id, { name });
    later(Promise.all([confirmGuest(event, booking, 'booked', originOf(req)), tellHost(event, booking, 'host')]));
    return sendJson(res, 201, { booking: await bookingOut(booking, event, page) });
  }

  if (kind === 'booking') {
    const booking = await one('SELECT * FROM cal_bookings WHERE token = $1', [clip(key, 64)]);
    if (!booking) fail(404, 'not_found');
    let event = (await withDetails(await rows('SELECT * FROM cal_events WHERE id = $1', [booking.event_id])))[0];
    const page = booking.page_id ? await one('SELECT p.*, a.email AS owner_email, a.display_name AS owner_name FROM cal_booking_pages p JOIN mail_accounts a ON a.id = p.account_id WHERE p.id = $1', [booking.page_id]) : null;
    if (method === 'GET' && extra === 'event.ics') return sendIcs(res, buildIcs([icsOf(event)]), 'meeting.ics');
    if (method === 'GET') return sendJson(res, 200, { booking: await bookingOut(booking, event, page) });
    if (method !== 'POST') fail(405, 'method_not_allowed');
    if (header(req, 'x-requested-with') !== 'psiprod') fail(403, 'csrf_check_failed');
    if (!(await rateLimit('cal_manage', ip, 20, 3600))) fail(429, 'too_many_requests');
    const input = await jsonBody(req);
    if (booking.status !== 'confirmed') fail(409, 'already_cancelled');
    if (Date.parse(`${event.start_at.replace(' ', 'T')}Z`) < Date.now()) fail(409, 'already_started');
    if (input.action === 'cancel') {
      await query(`UPDATE cal_events SET status = 'cancelled', sequence = sequence + 1, updated_at = LOCALTIMESTAMP(0) WHERE id = $1`, [event.id]);
      booking.status = 'cancelled';
      announceRemoval(event, { name: booking.name });
      await query(`UPDATE cal_bookings SET status = 'cancelled', updated_at = LOCALTIMESTAMP(0) WHERE id = $1`, [booking.id]);
      googleLater();
      later(Promise.all([notifyGuests({ ...event, status: 'cancelled' }, 'cancel', originOf(req)), tellHost(event, booking, 'hostCancel')]));
      return sendJson(res, 200, { booking: await bookingOut(booking, event, page) });
    }
    if (input.action === 'move') {
      if (!page || !page.active) fail(409, 'page_closed');
      const start = Date.parse(str(input.start));
      event = await withLock(`book:${page.account_id}`, async () => {
        await requireOpen(page, page.owner_email, start, event.id);
        const columns = eventColumns({ start_time: utcToWall(start, event.timezone), end_time: utcToWall(start + page.duration * MINUTE, event.timezone) }, event);
        return (await withDetails([await updateEvent(event.id, columns)]))[0];
      });
      await query('DELETE FROM cal_reminders_sent WHERE event_id = $1', [event.id]);
      announce(event.id, { name: booking.name }, 'changed');
      googleLater();
      later(Promise.all([confirmGuest(event, booking, 'moved', originOf(req)), tellHost(event, booking, 'hostMoved')]));
      return sendJson(res, 200, { booking: await bookingOut(booking, event, page) });
    }
    fail(422, 'validation', { fields: { action: 'invalid' } });
  }

  if (kind === 'rsvp') {
    const guest = await one('SELECT * FROM cal_attendees WHERE token = $1', [clip(key, 64)]);
    if (!guest) fail(404, 'not_found');
    const event = (await withDetails(await rows('SELECT * FROM cal_events WHERE id = $1', [guest.event_id])))[0];
    if (method === 'GET' && extra === 'event.ics') return sendIcs(res, buildIcs([icsOf(event)]), 'event.ics');
    if (method === 'POST') {
      if (header(req, 'x-requested-with') !== 'psiprod') fail(403, 'csrf_check_failed');
      if (!(await rateLimit('cal_rsvp', ip, 60, 3600))) fail(429, 'too_many_requests');
      if (event.status === 'cancelled') fail(409, 'already_cancelled');
      const input = await jsonBody(req);
      if (!['accepted', 'declined', 'tentative'].includes(str(input.status))) fail(422, 'validation', { fields: { status: 'invalid' } });
      guest.status = str(input.status);
      guest.comment = clip(input.comment, 500);
      await query('UPDATE cal_attendees SET status = $2, comment = $3, responded_at = LOCALTIMESTAMP(0) WHERE id = $1', [guest.id, guest.status, guest.comment]);
    } else if (method !== 'GET') fail(405, 'method_not_allowed');
    const { lang } = await senderOf(event.account_id, event.host_name);
    return sendJson(res, 200, {
      event: { title: event.title, description: event.description || '', location: event.location, video_url: event.video_url, all_day: event.all_day, timezone: event.timezone, start: event.all_day ? event.start_wall.slice(0, 10) : `${event.start_at.replace(' ', 'T')}Z`, end: event.all_day ? event.end_wall.slice(0, 10) : `${event.end_at.replace(' ', 'T')}Z`, recurring: !!event.rrule, cancelled: event.status === 'cancelled', host: event.organizer?.name || 'PSIPROD' },
      guest: { email: guest.email, name: guest.name, status: guest.status, comment: guest.comment },
      lang,
    });
  }
  fail(404, 'not_found');
}

/** @param {any} event @param {any} booking @param {'booked' | 'moved'} kind @param {string} origin */
async function confirmGuest(event, booking, kind, origin) {
  const sender = await senderOf(event.account_id, event.host_name);
  const lang = mailLang(booking.lang);
  const start = Date.parse(`${event.start_at.replace(' ', 'T')}Z`);
  const end = Date.parse(`${event.end_at.replace(' ', 'T')}Z`);
  const m = renderMail({ kind, lang, title: event.title, host: sender.name, when: whenText({ start, end, all_day: false }, utcToWall(start, booking.timezone), utcToWall(end, booking.timezone), booking.timezone, lang), location: event.location, video: event.video_url, manage: `${origin}/booking/${booking.token}` });
  const ok = await deliver({ from: sender, to: booking.email, ...m, ics: buildIcs([icsOf(event)]) });
  if (ok) await query('UPDATE cal_attendees SET invited_at = LOCALTIMESTAMP(0) WHERE event_id = $1 AND email = $2', [event.id, booking.email]);
  return ok;
}

/** @param {any} b @param {any} e @param {any} page */
async function bookingOut(b, e, page) {
  return {
    token: b.token, status: b.status === 'confirmed' && e.status !== 'cancelled' ? 'confirmed' : 'cancelled', name: b.name, email: b.email, lang: b.lang, timezone: b.timezone, title: page?.title || e.title, host: e.organizer?.name || 'PSIPROD', slug: page?.active ? page.slug : null,
    start: `${e.start_at.replace(' ', 'T')}Z`, end: `${e.end_at.replace(' ', 'T')}Z`, location: e.location, video_url: e.video_url,
  };
}

/** @param {import('node:http').ServerResponse} res @param {string} ics @param {string} name */
export function sendIcs(res, ics, name, inline = false) {
  res.statusCode = 200;
  res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
  res.setHeader('Content-Disposition', `${inline ? 'inline' : 'attachment'}; filename="${name}"`);
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(ics);
}
