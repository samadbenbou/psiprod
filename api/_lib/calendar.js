// @ts-check
/**
 * PSIPROD Calendar API (calendar.psiprod.com, or /calendar on any domain). Same sign-in as the webmail.
 *
 *   GET            /api/calendar/me                        account, settings, calendars, rooms, colleagues
 *   PATCH          /api/calendar/settings
 *   GET            /api/calendar/events?from=&to=          occurrences in a period (UTC)
 *   POST           /api/calendar/events                    also used by "Add to Calendar" in the webmail
 *   GET|PATCH|DELETE /api/calendar/events/<id>             scope: this | following | all
 *   POST           /api/calendar/events/<id>/rsvp          answer an invitation in the app
 *   POST           /api/calendar/events/<id>/check         { item?, done } tick a step of a task, or the whole task
 *   GET            /api/calendar/search?q=
 *   POST           /api/calendar/conflicts | suggest
 *   GET            /api/calendar/notices                   what colleagues added (bell of Mail and Calendar)
 *   POST           /api/calendar/notices/seen              { id } newest notice seen
 *   POST|PATCH|DELETE /api/calendar/calendars[/<id>]       layers, holiday calendars, subscriptions
 *   PUT            /api/calendar/calendars/<id>/shares | feed | prefs ; POST .../sync | import
 *   /api/calendar/booking-pages, /api/calendar/resources
 *   GET            /api/calendar/feed/<token>.ics          read-only feed for Google, Apple, Outlook
 *   GET            /api/calendar/cron                      reminders (Authorization: Bearer CRON_SECRET)
 *   /api/calendar/public/*                                 booking and RSVP pages (calendar-booking.js)
 *   /api/admin/calendar/*                                  client meetings in the admin panel
 */
import crypto from 'node:crypto';
import { waitUntil } from '@vercel/functions';
import { one, query, rateLimit, rows } from './db.js';
import { clientIp, fail, header, isEmail, jsonBody, originOf, queryOf, sendJson, str } from './http.js';
import { WEBSITE_MAILBOX, requireAccount } from './webmail.js';
import { ownMailbox } from './one-login.js';
import { currentUser } from './auth.js';
import { colleagues } from './people.js';
import { logActivity } from './activity.js';
import { DAY, DEFAULT_TZ, HOLIDAY_COUNTRIES, MINUTE, dbTime, expand, isTimeZone, isoWall, parseWall, utcToWall, wallMs, wallToUtc } from './calendar-time.js';
import { buildIcs, calendarUrl, parseIcs } from './calendar-ics.js';
import { chooseCalendars, consentUrl, disconnectGoogle, finishConsent, googleAccount, googleCalendars, googleConfigured, meetReady, syncGoogle } from './google.js';
import { announce, announceRemoval, markSeen, noticesOf } from './team-notices.js';
import { tellSnoozed } from './webmail-push.js';
import { calendarMailReady } from './calendar-mail.js';
import { bookingPagesRoute, publicCalendarRoute, sendIcs } from './calendar-booking.js';
import {
  COLOR, accessTo, busyTimes, calendarsOf, canCheck, changeEvent, checkTask, cleanGuests, cleanReminders, createEvent, defaultCalendar, eventColumns, findConflicts, followStaff, googleLater, icsOf, insertEvent, listEvents, listTasks, newToken, notifyGuests, removeEvent, resourceBusy, runReminders, seriesOf, syncExternal, syncStale,
  teamCalendar, toItem, videoUrl, withDetails,
} from './calendar-store.js';

/** @typedef {import('node:http').IncomingMessage & { body?: unknown }} Req */
/** @typedef {import('node:http').ServerResponse} Res */
/** @typedef {import('./calendar-store.js').Account} Account */

const clip = (/** @type {unknown} */ s, /** @type {number} */ n) => [...str(s).trim()].slice(0, n).join('');
const COLORS = ['#257de0', '#0f9d8a', '#d97706', '#c2418d', '#16a34a', '#64748b', '#ed2123'];

/** @param {Req} req @param {Res} res @param {string[]} seg @param {string} method */
export async function calendarRoute(req, res, seg, method) {
  const part = seg[1] || '';
  if (part === 'feed' && method === 'GET') return feedRoute(req, res, seg[2] || '');
  if (part === 'cron' && method === 'GET') {
    const secret = (process.env.CRON_SECRET || '').trim();
    const given = header(req, 'authorization').replace(/^Bearer\s+/i, '');
    const same = secret && given.length === secret.length && crypto.timingSafeEqual(Buffer.from(given), Buffer.from(secret));
    if (!same) fail(401, 'unauthorized');
    googleLater();
    await tellSnoozed();
    return sendJson(res, 200, await runReminders({ force: true }));
  }
  if (part === 'public') {
    if (method !== 'GET' && header(req, 'x-requested-with') !== 'psiprod') fail(403, 'csrf_check_failed');
    return publicCalendarRoute(req, res, seg, method);
  }
  if (method !== 'GET' && header(req, 'x-requested-with') !== 'psiprod') fail(403, 'csrf_check_failed');
  const me = /** @type {Account} */ (await requireAccount(req, res));
  // Team tasks belong to administrators: of the mailboxes, or signed in to /admin on the same device.
  const user = await currentUser(req, res);
  me.boss = me.role === 'admin' || user?.role === 'admin';
  waitUntil(tellSnoozed().catch((e) => console.error('PSIPROD snoozed mail failed:', e?.message)));
  waitUntil(runReminders().catch((e) => console.error('PSIPROD reminders failed:', e?.message)));

  switch (part) {
    case 'me':
      if (method === 'GET') return meRoute(res, me);
      break;
    case 'settings':
      if (method === 'PATCH') return settingsRoute(req, res, me);
      break;
    case 'events':
      return eventsRoute(req, res, me, seg, method, user);
    case 'tasks':
      if (method === 'GET') return sendJson(res, 200, { items: await listTasks(me) });
      break;
    case 'search':
      if (method === 'GET') return searchRoute(req, res, me);
      break;
    case 'notices':
      if (method === 'GET' && !seg[2]) return sendJson(res, 200, await noticesOf(me));
      if (method === 'POST' && seg[2] === 'seen') {
        await markSeen(me.id, Math.min(2 ** 31 - 1, Math.max(0, Math.floor(Number((await jsonBody(req)).id)) || 0)));
        return sendJson(res, 200, { ok: true });
      }
      break;
    case 'conflicts':
    case 'suggest':
      if (method === 'POST') return availabilityRoute(req, res, me, part);
      break;
    case 'calendars':
      return calendarsRoute(req, res, me, seg, method);
    case 'google':
      return googleRoute(req, res, me, seg, method);
    case 'booking-pages':
      return bookingPagesRoute(req, res, me, seg, method);
    case 'resources':
      return resourcesRoute(req, res, seg, method, me.role === 'admin');
    default:
      fail(404, 'not_found');
  }
  fail(405, 'method_not_allowed');
}

/** The name colleagues know. @param {{ id: number, email?: string }} me */
const nameOf = async (me) => (await colleagues()).get(me.id)?.name || me.email || '';

/** @param {number} id */
async function settingsOf(id) {
  const s = await one('SELECT timezone, week_start, default_view, default_duration, reminders, work_start, work_end, video_link FROM cal_settings WHERE account_id = $1', [id]);
  const lang = (await one('SELECT language FROM mail_settings WHERE account_id = $1', [id]))?.language || 'en';
  return { timezone: DEFAULT_TZ, week_start: 1, default_view: 'month', default_duration: 60, work_start: '09:00', work_end: '18:00', video_link: '', ...s, reminders: s ? JSON.parse(s.reminders) : [{ minutes: 10, method: 'popup' }], language: lang };
}

/** @param {Res} res @param {Account} me */
async function meRoute(res, me) {
  const [settings, calendars, resources, team, account] = await Promise.all([
    settingsOf(me.id),
    calendarsOf(me),
    rows('SELECT id, name, kind, capacity, location FROM cal_resources WHERE active ORDER BY sort, id'),
    colleagues(),
    googleAccount(),
  ]);
  const people = [...team.values()].filter((p) => p.active).map((p) => ({ id: p.id, email: p.email, display_name: p.name, photo: p.photo }));
  // Everyone may know that Meet links are on; the account itself is for administrators.
  const google = { configured: googleConfigured(), connected: googleConfigured() && !!account, ...(me.role === 'admin' ? { email: account?.email || '', error: account?.error || '' } : {}) };
  return sendJson(res, 200, { user: me, settings, calendars, resources, people, google, mail: calendarMailReady() });
}

/** The Google account of the team (administrators). @param {Req} req @param {Res} res @param {Account} me @param {string[]} seg @param {string} method */
async function googleRoute(req, res, me, seg, method) {
  const action = seg[2] || '';
  if (method === 'GET' && !action) return sendJson(res, 200, { configured: googleConfigured(), connected: await meetReady() });
  if (me.role !== 'admin') fail(403, 'forbidden');
  if (method === 'DELETE' && !action) {
    await disconnectGoogle();
    return sendJson(res, 200, { calendars: await calendarsOf(me) });
  }
  if (!googleConfigured()) fail(503, 'google_not_configured');
  if (method === 'POST' && action === 'connect') return sendJson(res, 200, { url: await consentUrl(me.id, originOf(req)) });
  if (method === 'GET' && action === 'callback') {
    const result = await finishConsent(me, originOf(req), queryOf(req));
    res.statusCode = 303;
    res.setHeader('Location', `/calendar?google=${result}`);
    res.setHeader('Cache-Control', 'no-store');
    return res.end();
  }
  if (!(await googleAccount())) fail(404, 'not_found');
  if (method === 'GET' && action === 'calendars') return sendJson(res, 200, { items: await googleCalendars() });
  if (method === 'PUT' && action === 'calendars') {
    const { ids } = await jsonBody(req);
    await chooseCalendars(me.id, (Array.isArray(ids) ? ids : []).map(str));
    return sendJson(res, 200, { calendars: await calendarsOf(me) });
  }
  fail(405, 'method_not_allowed');
}

/** @param {Req} req @param {Res} res @param {Account} me */
async function settingsRoute(req, res, me) {
  const input = await jsonBody(req);
  const now = await settingsOf(me.id);
  const time = (/** @type {unknown} */ v, /** @type {string} */ d) => (/^([01]\d|2[0-3]):[0-5]\d$/.test(str(v)) ? str(v) : d);
  if (input.timezone !== undefined && !isTimeZone(input.timezone)) fail(422, 'validation', { fields: { timezone: 'invalid' } });
  const v = [
    me.id,
    input.timezone ?? now.timezone,
    [0, 1, 6].includes(Number(input.week_start)) && input.week_start !== undefined ? Number(input.week_start) : now.week_start,
    ['day', 'week', 'month', 'agenda'].includes(str(input.default_view)) ? str(input.default_view) : now.default_view,
    input.default_duration ? Math.min(480, Math.max(5, Math.round(Number(input.default_duration)) || 60)) : now.default_duration,
    JSON.stringify(input.reminders !== undefined ? cleanReminders(input.reminders) : now.reminders),
    time(input.work_start, now.work_start),
    time(input.work_end, now.work_end),
    input.video_link !== undefined ? videoUrl(input.video_link === 'auto' ? '' : input.video_link) : now.video_link,
  ];
  await query(
    `INSERT INTO cal_settings (account_id, timezone, week_start, default_view, default_duration, reminders, work_start, work_end, video_link) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
     ON CONFLICT (account_id) DO UPDATE SET timezone = $2, week_start = $3, default_view = $4, default_duration = $5, reminders = $6, work_start = $7, work_end = $8, video_link = $9, updated_at = LOCALTIMESTAMP(0)`,
    v,
  );
  return sendJson(res, 200, { settings: await settingsOf(me.id) });
}

/* ============================================================ events */

/** @param {Record<string, any>} q */
function periodOf(q) {
  const from = Date.parse(str(q.from));
  const to = Date.parse(str(q.to));
  if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from || to - from > 400 * DAY) fail(422, 'validation', { fields: { from: 'invalid', to: 'invalid' } });
  return { from, to };
}

/** The event and what the account may do with it. @param {Account} me @param {number} id */
async function openEvent(me, id) {
  const row = (await withDetails(await rows(`SELECT * FROM cal_events WHERE id = $1 AND status <> 'cancelled'`, [id])))[0];
  if (!row) fail(404, 'not_found');
  const [calendars] = await Promise.all([calendarsOf(me), row.kind === 'task' && followStaff(me)]);
  const k = calendars.find((x) => x.id === row.calendar_id);
  const invited = row.attendees.some((/** @type {any} */ a) => a.email === me.email);
  const access = /** @type {import('./calendar-store.js').Access} */ (accessTo(row, me, k && k.access !== 'freebusy' ? k.access : invited ? 'read' : k?.access));
  if (!access) fail(404, 'not_found');
  return { row, access, calendars };
}

/** @param {any} row @param {Account} me @param {import('./calendar-store.js').Access} access */
const itemOf = (row, me, access) => toItem(row, { original: row.start_wall, start: Date.parse(`${row.start_at.replace(' ', 'T')}Z`), end: Date.parse(`${row.end_at.replace(' ', 'T')}Z`) }, access, me.email);

/** Calendar the account may write to. @param {Awaited<ReturnType<typeof calendarsOf>>} calendars @param {unknown} id */
function writable(calendars, id) {
  const k = calendars.find((x) => x.id === Number(id));
  if (!k || !k.editable) fail(403, 'calendar_read_only');
  return /** @type {NonNullable<typeof k>} */ (k);
}

/** Only administrators give tasks to the team; the task of anyone else is their own. @param {Record<string, any>} input @param {Account} me */
function ownTask(input, me) {
  if (me.boss) return;
  delete input.people;
  if (input.team !== undefined) input.team = false;
}

/**
 * The organiser of what this person creates: their own mailbox, else the shared one with their name.
 * @param {{ id: number, email: string, name: string }} user @returns {Promise<{ id: number, email: string, hostName: string } | null>}
 */
async function hostFor(user) {
  const own = await ownMailbox(user);
  const box = await one('SELECT id, email FROM mail_accounts WHERE is_active AND (id = $1 OR ($1::int IS NULL AND email = $2))', [own, WEBSITE_MAILBOX]);
  return box && { ...box, hostName: own ? '' : user.name };
}

/** @param {Req} req @param {Res} res @param {Account} me @param {string[]} seg @param {string} method @param {{ id: number, email: string, name: string } | null} user signed in to /admin on the same device */
async function eventsRoute(req, res, me, seg, method, user) {
  const id = /^\d+$/.test(seg[2] || '') ? Number(seg[2]) : null;

  if (method === 'GET' && id === null) {
    const { from, to } = periodOf(queryOf(req));
    waitUntil(syncStale(me.id).catch(() => {}));
    const { language } = await settingsOf(me.id);
    return sendJson(res, 200, { items: await listEvents(me, from, to, language) });
  }

  if (method === 'POST' && id === null) {
    const input = await jsonBody(req);
    const calendars = await calendarsOf(me);
    const calendar = input.calendar_id ? writable(calendars, input.calendar_id) : calendars.find((k) => k.is_default);
    ownTask(input, me);
    if (input.client_id !== undefined) delete input.client_id; // clients are linked from /admin
    if (input.source_message_id && !(await one('SELECT id FROM mail_messages WHERE id = $1 AND account_id = $2', [Number(input.source_message_id) || 0, me.id]))) delete input.source_message_id;
    // Several people use contact@: the organiser is the one who is signed in, not the owner of the address.
    const host = (me.email === WEBSITE_MAILBOX && user && input.kind !== 'task' && (await hostFor(user))) || { id: me.id, hostName: '' };
    const event = await createEvent({ accountId: host.id, hostName: host.hostName, calendarId: /** @type {any} */ (calendar).id, input, source: input.source === 'mail' ? 'mail' : 'manual' });
    announce(event.id, { accountId: me.id, name: host.hostName || (await nameOf(host)) });
    const mail = input.notify && event.attendees.length ? await invite(event, 'invite', req, me) : null;
    return sendJson(res, 201, { item: itemOf(event, me, 'owner'), mail });
  }

  if (id === null) fail(405, 'method_not_allowed');
  const { row, access, calendars } = await openEvent(me, /** @type {number} */ (id));

  if (method === 'GET') {
    // An invitation from a calendar this account does not have is shown in its own calendar, as in the list.
    const known = calendars.some((k) => k.id === row.calendar_id);
    return sendJson(res, 200, { item: { ...itemOf(row, me, access), ...(known ? {} : { calendar_id: calendars.find((k) => k.is_default)?.id }) } });
  }

  if (method === 'POST' && seg[3] === 'rsvp') {
    const status = str((await jsonBody(req)).status);
    if (!['accepted', 'declined', 'tentative'].includes(status)) fail(422, 'validation', { fields: { status: 'invalid' } });
    const done = await query('UPDATE cal_attendees SET status = $3, responded_at = LOCALTIMESTAMP(0) WHERE event_id = $1 AND email = $2', [id, me.email, status]);
    if (!done.rowCount) fail(404, 'not_found');
    return sendJson(res, 200, { ok: true });
  }

  if (method === 'POST' && seg[3] === 'check') {
    if (!canCheck(row, access) || (row.is_private && row.account_id !== me.id)) fail(403, 'forbidden');
    const input = await jsonBody(req);
    const name = await nameOf(me);
    const { finished, event } = await checkTask(row, Number(input.item) || null, !!input.done, name);
    if (finished) announce(event.id, { accountId: me.id, name }, 'done');
    return sendJson(res, 200, { item: itemOf(event, me, access) });
  }

  if (access !== 'owner' && access !== 'write') fail(403, 'forbidden');
  if (row.is_private && access !== 'owner' && row.account_id !== me.id) fail(403, 'forbidden');

  if (method === 'PATCH' && !seg[3]) {
    const input = await jsonBody(req);
    delete input.client_id;
    ownTask(input, me);
    // The list shows a colleague's task in the default calendar: saving it does not move it there.
    if (row.team && !calendars.some((k) => k.id === row.calendar_id) && calendars.find((k) => k.is_default)?.id === Number(input.calendar_id)) delete input.calendar_id;
    const target = input.calendar_id !== undefined && Number(input.calendar_id) !== row.calendar_id ? writable(calendars, input.calendar_id).id : undefined;
    const { event, removed, changed } = await changeEvent(row, input, target);
    if (changed) announce(event.id, { accountId: me.id, name: await nameOf(me) }, 'changed');
    /** @type {any} */
    let mail = null;
    if (input.notify) {
      mail = event.attendees.length ? await invite(event, 'update', req, me) : null;
      if (removed.length) await notifyGuests(event, 'cancel', originOf(req), removed.filter((/** @type {any} */ g) => g.invited_at));
    }
    return sendJson(res, 200, { item: itemOf(event, me, access), mail });
  }

  if (method === 'DELETE' && !seg[3]) {
    const q = queryOf(req);
    const scope = str(q.scope) || 'all';
    const original = parseWall(q.original_start);
    const what = await removeEvent(row, scope, original);
    announceRemoval(removedPart(row, original), { accountId: me.id, name: await nameOf(me) });
    /** @type {any} */
    let mail = null;
    if (str(q.notify) === '1') {
      const invited = row.attendees.filter((/** @type {any} */ a) => a.invited_at);
      const only = what === 'part' && scope === 'this' ? removedPart(row, original) : row;
      if (what === 'all' || only !== row) mail = await notifyGuests(only, 'cancel', originOf(req), invited);
      else mail = await notifyGuests((await withDetails(await rows('SELECT * FROM cal_events WHERE id = $1', [id])))[0], 'update', originOf(req), invited);
    }
    return sendJson(res, 200, { ok: true, mail });
  }
  fail(405, 'method_not_allowed');
}

/** What a deletion takes away: the event, or one occurrence of a series. @param {any} row @param {string | null} original */
function removedPart(row, original) {
  if (!row.rrule || !original) return row;
  const end = isoWall(wallMs(original) + wallMs(row.end_wall) - wallMs(row.start_wall));
  return { ...row, rrule: null, start_wall: original, end_wall: end, start_at: dbTime(wallToUtc(original, row.timezone)), end_at: dbTime(wallToUtc(end, row.timezone)), recurring_id: row.id, original_start: original };
}

/** @param {any} event @param {'invite' | 'update'} kind @param {Req} req @param {{ id: number }} me */
async function invite(event, kind, req, me) {
  if (!calendarMailReady()) return { sent: 0, failed: event.attendees.length, reason: 'not_configured' };
  if (!(await rateLimit('cal_invite', `a${me.id}`, 60, 3600))) return { sent: 0, failed: event.attendees.length, reason: 'too_many' };
  return notifyGuests(event, kind, originOf(req));
}

/** @param {Req} req @param {Res} res @param {Account} me */
async function searchRoute(req, res, me) {
  const q = clip(queryOf(req).q, 100);
  if (q.length < 2) return sendJson(res, 200, { items: [] });
  const calendars = (await calendarsOf(me)).filter((k) => k.access !== 'freebusy');
  const like = `%${q.replace(/[\\%_]/g, '\\$&')}%`;
  const list = await withDetails(
    await rows(
      `SELECT e.* FROM cal_events e WHERE e.status <> 'cancelled' AND (e.calendar_id = ANY($1) OR e.team OR EXISTS (SELECT 1 FROM cal_attendees t WHERE t.event_id = e.id AND t.email = $3))
          AND (e.title ILIKE $2 OR e.location ILIKE $2 OR COALESCE(e.description, '') ILIKE $2 OR EXISTS (SELECT 1 FROM cal_attendees t WHERE t.event_id = e.id AND (t.email ILIKE $2 OR t.name ILIKE $2)))
        ORDER BY abs(extract(epoch FROM e.start_at - (now() AT TIME ZONE 'utc'))) LIMIT 40`,
      [calendars.map((k) => k.id), like, me.email],
    ),
  );
  const items = list.flatMap((r) => {
    const access = accessTo(r, me, /** @type {import('./calendar-store.js').Access} */ (calendars.find((k) => k.id === r.calendar_id)?.access || 'read'));
    if (!access) return [];
    // A series is shown at its next occurrence.
    const next = r.rrule ? expand(seriesOf(r), Date.now(), Date.now() + 366 * DAY, 1)[0] : null;
    return next ? toItem(r, next, access, me.email) : itemOf(r, me, access);
  });
  return sendJson(res, 200, { items: items.filter((i) => !i.private) });
}

/** Conflicts of a planned event, or the next times when everyone is free. @param {Req} req @param {Res} res @param {Account} me @param {string} what */
async function availabilityRoute(req, res, me, what) {
  const input = await jsonBody(req);
  const emails = [...new Set([me.email, ...cleanGuests(input.attendees).map((g) => g.email)])];
  const resources = (Array.isArray(input.resources) ? input.resources : []).map(Number).filter(Number.isInteger).slice(0, 20);
  const except = Number(input.exclude_id) ? [Number(input.exclude_id)] : [];
  if (what === 'conflicts') {
    const columns = eventColumns({ ...input, title: 'x', video_url: '' });
    return sendJson(res, 200, { conflicts: await findConflicts(seriesOf(columns), emails, resources, except, me.email) });
  }
  const settings = await settingsOf(me.id);
  const tz = isTimeZone(input.timezone) ? input.timezone : settings.timezone;
  const length = Math.min(480, Math.max(5, Number(input.duration) || settings.default_duration)) * MINUTE;
  const from = Math.max(Date.now() + 15 * MINUTE, Date.parse(str(input.from)) || 0);
  const to = from + 14 * DAY;
  const people = await rows('SELECT id, email FROM mail_accounts WHERE email = ANY($1) AND is_active', [emails]);
  const busy = [...(await Promise.all(people.map((p) => busyTimes(p.id, p.email, from, to, except)))).flat(), ...(await resourceBusy(resources, from, to, except))];
  /** @type {string[]} */
  const slots = [];
  for (let d = Date.parse(`${utcToWall(from, tz).slice(0, 10)}T00:00:00Z`), found = 0; d < to && found < 6; d += DAY) {
    if ([0, 6].includes(new Date(d).getUTCDay())) continue;
    const date = isoWall(d).slice(0, 10);
    const close = wallToUtc(`${date}T${settings.work_end}:00`, tz);
    let today = 0;
    for (let t = wallToUtc(`${date}T${settings.work_start}:00`, tz); t + length <= close && today < 2 && found < 6; t += 30 * MINUTE) {
      if (t < from || busy.some((b) => b.start < t + length && b.end > t)) continue;
      slots.push(utcToWall(t, tz));
      today++;
      found++;
      t += Math.max(length, 120 * MINUTE) - 30 * MINUTE;
    }
  }
  return sendJson(res, 200, { slots, timezone: tz });
}

/* ============================================================ calendars (layers), sharing, sync */

/** @param {Req} req @param {Res} res @param {Account} me @param {string[]} seg @param {string} method */
async function calendarsRoute(req, res, me, seg, method) {
  const id = /^\d+$/.test(seg[2] || '') ? Number(seg[2]) : null;
  const action = seg[3] || '';
  const list = async (status = 200, extra = {}) => sendJson(res, status, { calendars: await calendarsOf(me), ...extra });

  if (id === null) {
    if (method === 'GET') return list();
    if (method !== 'POST') fail(405, 'method_not_allowed');
    const input = await jsonBody(req);
    const own = Number((await one('SELECT COUNT(*) AS n FROM cal_calendars WHERE account_id = $1', [me.id]))?.n || 0);
    if (own >= 40) fail(422, 'too_many_calendars');
    await defaultCalendar(me.id);
    const color = COLOR.test(str(input.color)) ? str(input.color) : COLORS[own % COLORS.length];
    const kind = str(input.kind) || 'personal';
    if (kind === 'holiday') {
      const country = str(input.country);
      if (!HOLIDAY_COUNTRIES.includes(/** @type {any} */ (country))) fail(422, 'validation', { fields: { country: 'invalid' } });
      await query(`INSERT INTO cal_calendars (account_id, name, color, kind, holiday_country, blocks_time) VALUES ($1, $2, $3, 'holiday', $4, false) ON CONFLICT DO NOTHING`, [me.id, country === 'MA' ? 'Holidays in Morocco' : 'Holidays in France', country === 'MA' ? '#16a34a' : '#257de0', country]);
      return list(201);
    }
    const name = clip(input.name, 120);
    if (kind === 'ics') {
      const url = calendarUrl(str(input.url));
      if (!url) fail(422, 'validation', { fields: { url: 'invalid' } });
      if (!(await rateLimit('cal_ics', `a${me.id}`, 20, 3600))) fail(429, 'too_many_requests');
      const k = await one(`INSERT INTO cal_calendars (account_id, name, color, kind, ics_url) VALUES ($1, $2, $3, 'ics', $4) RETURNING id, ics_url`, [me.id, name || new URL(/** @type {string} */ (url)).hostname, color, url]);
      const r = await syncExternal(k);
      if (!r.ok) {
        await query('DELETE FROM cal_calendars WHERE id = $1', [k.id]);
        fail(422, 'sync_failed', { reason: r.error });
      }
      if (!name && r.name) await query('UPDATE cal_calendars SET name = $2 WHERE id = $1', [k.id, r.name]);
      return list(201);
    }
    if (kind !== 'personal') fail(422, 'validation', { fields: { kind: 'invalid' } });
    if (!name) fail(422, 'validation', { fields: { name: 'required' } });
    await query(`INSERT INTO cal_calendars (account_id, name, color) VALUES ($1, $2, $3)`, [me.id, name, color]);
    return list(201);
  }

  const k = (await calendarsOf(me)).find((x) => x.id === id);
  if (!k) fail(404, 'not_found');
  const own = k.access === 'owner';

  if (action === 'prefs' && method === 'PUT') {
    const input = await jsonBody(req);
    const color = COLOR.test(str(input.color)) ? str(input.color) : null;
    await query(
      `INSERT INTO cal_prefs (account_id, calendar_id, visible, color) VALUES ($1, $2, $3, COALESCE($4, '')) ON CONFLICT (account_id, calendar_id) DO UPDATE SET visible = $3, color = COALESCE($4, cal_prefs.color)`,
      [me.id, id, input.visible === undefined ? k.visible : !!input.visible, color],
    );
    return list();
  }

  if (action === 'feed' && method === 'PUT') {
    if (!own && k.kind !== 'team') fail(403, 'forbidden');
    if (k.kind === 'team' && me.role !== 'admin') fail(403, 'forbidden');
    const on = !!(await jsonBody(req)).enabled;
    await query('UPDATE cal_calendars SET feed_token = $2 WHERE id = $1', [id, on ? newToken() : null]);
    return list();
  }

  if (action === 'shares') {
    if (!own || (k.kind !== 'personal' && k.kind !== 'google')) fail(403, 'forbidden');
    if (method === 'PUT') {
      const input = await jsonBody(req);
      const wanted = (Array.isArray(input.shares) ? input.shares : []).filter((s) => ['freebusy', 'read', 'write'].includes(s?.permission) && Number(s.account_id) && Number(s.account_id) !== me.id).slice(0, 100);
      await query('DELETE FROM cal_shares WHERE calendar_id = $1 AND NOT (account_id = ANY($2))', [id, wanted.map((s) => Number(s.account_id))]);
      for (const s of wanted) {
        await query('INSERT INTO cal_shares (calendar_id, account_id, permission) SELECT $1, id, $3 FROM mail_accounts WHERE id = $2 ON CONFLICT (calendar_id, account_id) DO UPDATE SET permission = $3', [id, Number(s.account_id), s.permission]);
      }
    } else if (method !== 'GET') fail(405, 'method_not_allowed');
    return sendJson(res, 200, { shares: await rows('SELECT s.account_id, s.permission, a.email, a.display_name FROM cal_shares s JOIN mail_accounts a ON a.id = s.account_id WHERE s.calendar_id = $1 ORDER BY a.email', [id]) });
  }

  if (action === 'sync' && method === 'POST') {
    if (!own || (k.kind !== 'ics' && k.kind !== 'google')) fail(403, 'forbidden');
    if (!(await rateLimit('cal_ics', `a${me.id}`, 20, 3600))) fail(429, 'too_many_requests');
    if (k.kind === 'google') {
      await syncGoogle(true);
      const now = await calendarsOf(me);
      return sendJson(res, 200, { calendars: now, ok: !now.find((x) => x.id === id)?.ics_error });
    }
    const r = await syncExternal(await one('SELECT id, ics_url FROM cal_calendars WHERE id = $1', [id]));
    return list(200, { ok: r.ok });
  }

  if (action === 'import' && method === 'POST') {
    if (!k.editable) fail(403, 'forbidden');
    return importRoute(req, res, me, id);
  }

  if (action) fail(404, 'not_found');
  if (!own) fail(403, 'forbidden');
  if (method === 'PATCH') {
    const input = await jsonBody(req);
    const name = input.name !== undefined ? clip(input.name, 120) : k.name;
    if (!name) fail(422, 'validation', { fields: { name: 'required' } });
    await query('UPDATE cal_calendars SET name = $2, color = COALESCE($3, color), blocks_time = $4, updated_at = LOCALTIMESTAMP(0) WHERE id = $1', [id, name, COLOR.test(str(input.color)) ? str(input.color) : null, input.blocks_time === undefined ? k.blocks_time : !!input.blocks_time]);
    if (COLOR.test(str(input.color))) await query(`UPDATE cal_prefs SET color = '' WHERE account_id = $1 AND calendar_id = $2`, [me.id, id]);
    return list();
  }
  if (method === 'DELETE') {
    if (k.is_default) fail(409, 'default_calendar');
    await query('DELETE FROM cal_calendars WHERE id = $1', [id]);
    return list();
  }
  fail(405, 'method_not_allowed');
}

/** Copies the events of an .ics file into a calendar. Events already imported are updated. @param {Req} req @param {Res} res @param {Account} me @param {number} calendarId */
async function importRoute(req, res, me, calendarId) {
  const input = await jsonBody(req);
  const text = str(input.ics);
  if (!text || text.length > 3_000_000) fail(422, 'validation', { fields: { ics: 'invalid' } });
  const { timezone } = await settingsOf(me.id);
  let events;
  try {
    events = parseIcs(text, { tz: timezone, max: 2000 }).events;
  } catch {
    return fail(422, 'invalid_ics');
  }
  let added = 0;
  let skipped = 0;
  /** @type {Map<string, number>} */
  const series = new Map();
  for (const e of events.sort((a, b) => Number(!!a.recurrence_id) - Number(!!b.recurrence_id))) {
    try {
      if (e.cancelled) throw new Error('cancelled');
      const parent = e.recurrence_id ? series.get(e.uid) : null;
      if (e.recurrence_id && !parent) throw new Error('no_series');
      const columns = eventColumns({ title: e.title || '(…)', description: e.description, location: e.location, start_time: e.start, end_time: e.end, timezone: e.tz, all_day: e.all_day, rrule: e.rrule || '', busy: e.busy });
      if (!parent) await query('DELETE FROM cal_events WHERE calendar_id = $1 AND uid = $2 AND recurring_id IS NULL', [calendarId, e.uid]);
      const row = await insertEvent({ ...columns, exdates: JSON.stringify(e.exdates), uid: e.uid, calendar_id: calendarId, account_id: me.id, source: 'import', ...(parent ? { recurring_id: parent, original_start: e.recurrence_id } : {}) });
      if (e.rrule) series.set(e.uid, row.id);
      added++;
    } catch {
      skipped++;
    }
  }
  return sendJson(res, 200, { added, skipped });
}

/** @param {Req} req @param {Res} res @param {string} file */
async function feedRoute(req, res, file) {
  const token = file.replace(/\.ics$/i, '');
  if (!/^[\w-]{20,64}$/.test(token)) fail(404, 'not_found');
  const k = await one('SELECT id, name FROM cal_calendars WHERE feed_token = $1', [token]);
  if (!k) {
    if (!(await rateLimit('cal_feed', clientIp(req), 60, 3600))) fail(429, 'too_many_requests');
    return fail(404, 'not_found');
  }
  const list = await withDetails(await rows(`SELECT * FROM cal_events WHERE calendar_id = $1 AND cardinality(people) = 0 AND status <> 'cancelled' AND (rrule IS NOT NULL OR end_at > (now() AT TIME ZONE 'utc') - INTERVAL '1 year') ORDER BY start_at LIMIT 5000`, [k.id]));
  const events = list.map((r) => {
    const e = icsOf(r);
    // A changed occurrence is published as RECURRENCE-ID, not as a skipped date.
    if (r.rrule) e.exdates = e.exdates.filter((x) => !list.some((o) => o.recurring_id === r.id && o.original_start === x));
    return r.is_private ? { ...e, title: 'Busy', description: '', location: '', url: undefined, organizer: null } : e;
  });
  return sendIcs(res, buildIcs(events, { name: `PSIPROD - ${k.name}` }), 'psiprod.ics', true);
}

/* ============================================================ rooms and equipment */

/** @param {Req} req @param {Res} res @param {string[]} seg [.., 'resources', id] @param {string} method @param {boolean} manager */
async function resourcesRoute(req, res, seg, method, manager) {
  const id = /^\d+$/.test(seg[seg.length - 1]) ? Number(seg[seg.length - 1]) : null;
  const list = async (status = 200) => sendJson(res, status, { items: await rows('SELECT id, name, kind, capacity, location, active FROM cal_resources WHERE active ORDER BY sort, id') });
  if (method === 'GET') return list();
  if (!manager) fail(403, 'forbidden');
  if (method === 'DELETE' && id !== null) {
    await query('UPDATE cal_resources SET active = false WHERE id = $1', [id]);
    return list();
  }
  if ((method === 'POST' && id === null) || (method === 'PATCH' && id !== null)) {
    const input = await jsonBody(req);
    const name = clip(input.name, 120);
    if (!name) fail(422, 'validation', { fields: { name: 'required' } });
    const v = [name, input.kind === 'equipment' ? 'equipment' : 'room', Math.min(10000, Math.max(0, Math.round(Number(input.capacity)) || 0)), clip(input.location, 255)];
    if (id === null) await query('INSERT INTO cal_resources (name, kind, capacity, location) VALUES ($1, $2, $3, $4)', v);
    else await query('UPDATE cal_resources SET name = $1, kind = $2, capacity = $3, location = $4 WHERE id = $5', [...v, id]);
    return list(id === null ? 201 : 200);
  }
  fail(405, 'method_not_allowed');
}

/* ============================================================ /admin/calendar: client meetings */

/** What the admin sees: the team calendar, meetings linked to a client and bookings. Personal events stay private. */
const MEETINGS = `(e.calendar_id = (SELECT id FROM cal_calendars WHERE kind = 'team') OR e.client_id IS NOT NULL OR e.source = 'booking')`;

/** The organiser chosen in the form; none, or 0, is the person who is signed in. @param {unknown} id @param {{ id: number, email: string, name: string }} user @returns {ReturnType<typeof hostFor>} */
async function chosenHost(id, user) {
  if (!Number(id)) return hostFor(user);
  const box = await one('SELECT id, email FROM mail_accounts WHERE id = $1 AND is_active', [Number(id)]);
  return box && { ...box, hostName: '' };
}

/** @param {Req} req @param {Res} res @param {{ id: number, email: string, name: string, role?: string }} user @param {string[]} seg ['admin', 'calendar', ...] @param {string} method */
export async function calendarAdminRoute(req, res, user, seg, method) {
  const part = seg[2] || '';
  const id = /^\d+$/.test(seg[3] || '') ? Number(seg[3]) : null;

  if (part === 'resources') return resourcesRoute(req, res, seg, method, true);

  if (part === 'setup' && method === 'GET') {
    const [team, mine, resources, pages] = await Promise.all([
      colleagues(),
      hostFor(user),
      rows('SELECT id, name, kind, capacity, location FROM cal_resources WHERE active ORDER BY sort, id'),
      rows('SELECT p.id, p.slug, p.title, p.duration, p.active, a.display_name AS host FROM cal_booking_pages p JOIN mail_accounts a ON a.id = p.account_id ORDER BY p.id'),
    ]);
    // The person who is signed in comes first: they are the organiser unless they choose a colleague. Id 0: the shared mailbox, with their name.
    const hosts = [...team.values()].filter((p) => p.active && (p.id !== mine?.id || mine.hostName)).map((p) => ({ id: p.id, email: p.email, name: p.name }));
    if (mine) hosts.unshift(mine.hostName ? { id: 0, email: mine.email, name: mine.hostName } : { id: mine.id, email: mine.email, name: team.get(mine.id)?.name || mine.email });
    return sendJson(res, 200, { hosts, resources, pages, mail: calendarMailReady() });
  }

  if (part !== 'meetings') fail(404, 'not_found');

  if (method === 'GET' && id === null) {
    const q = queryOf(req);
    const { from, to } = periodOf(q);
    const client = Number(q.client_id) || 0;
    const list = await withDetails(
      await rows(
        `SELECT e.* FROM cal_events e WHERE ${MEETINGS} AND NOT e.is_private AND ($3 = 0 OR e.client_id = $3) AND e.start_at < $2
            AND (CASE WHEN e.rrule IS NULL THEN e.end_at >= $1 ELSE e.series_end IS NULL OR e.series_end >= $1 END) ORDER BY e.start_at LIMIT 2000`,
        [dbTime(from), dbTime(to), client],
      ),
    );
    const bookings = list.length ? await rows('SELECT event_id, name, email, phone, company, notes, status, created_at FROM cal_bookings WHERE event_id = ANY($1)', [list.map((e) => e.id)]) : [];
    const items = list.flatMap((r) => expand(seriesOf(r), from, to, 200).map((o) => ({ ...toItem(r, o, 'write'), cancelled: r.status === 'cancelled', booking: bookings.find((b) => b.event_id === r.id) || null })));
    return sendJson(res, 200, { items: items.sort((a, b) => (a.start < b.start ? -1 : 1)) });
  }

  if (method === 'POST' && id === null) {
    const input = await jsonBody(req);
    const host = await chosenHost(input.host_id, user);
    if (!host) fail(422, 'validation', { fields: { host_id: 'required' } });
    if (input.client_id && !(await one('SELECT id FROM biz_clients WHERE id = $1', [Number(input.client_id) || 0]))) fail(422, 'validation', { fields: { client_id: 'invalid' } });
    if (!input.force) {
      const columns = eventColumns({ ...input, video_url: '' });
      const conflicts = await findConflicts(seriesOf(columns), [host.email], [], [], '');
      if (conflicts.length) fail(409, 'host_busy', { conflicts });
    }
    const event = await createEvent({ accountId: host.id, hostName: host.hostName, calendarId: (await teamCalendar()).id, input: { ...input, kind: 'meeting' }, source: 'admin' });
    announce(event.id, { name: user.name });
    const mail = input.notify && event.attendees.length ? await invite(event, 'invite', req, host) : null;
    await logActivity(user, 'created', 'meeting', event.id, `${event.title}${event.client_name ? ` — ${event.client_name}` : ''}`);
    return sendJson(res, 201, { item: itemOf(event, { id: 0, email: '', display_name: '', role: '' }, 'write'), mail });
  }

  if (id === null) fail(405, 'method_not_allowed');
  const row = (await withDetails(await rows(`SELECT e.* FROM cal_events e WHERE e.id = $1 AND ${MEETINGS} AND NOT e.is_private AND e.status <> 'cancelled'`, [id])))[0];
  if (!row) fail(404, 'not_found');
  const host = { id: row.account_id || 0, email: '', display_name: '', role: '' };

  if (method === 'PATCH') {
    const input = await jsonBody(req);
    if (input.host_id !== undefined) {
      const next = await chosenHost(input.host_id, user);
      if (!next) return fail(422, 'validation', { fields: { host_id: 'required' } });
      // The whole series has one organiser.
      const series = row.recurring_id || row.id;
      await query('UPDATE cal_events SET account_id = $2, host_name = $3 WHERE id = $1 OR recurring_id = $1', [series, next.id, clip(next.hostName, 190)]);
      Object.assign(row, { account_id: next.id, host_name: clip(next.hostName, 190) });
      host.id = next.id;
    }
    const { event, changed } = await changeEvent(row, input);
    if (changed) announce(event.id, { name: user.name }, 'changed');
    const mail = input.notify && event.attendees.length ? await invite(event, 'update', req, host) : null;
    await logActivity(user, 'updated', 'meeting', event.id, event.title);
    return sendJson(res, 200, { item: itemOf(event, host, 'write'), mail });
  }
  if (method === 'DELETE') {
    const q = queryOf(req);
    const original = parseWall(q.original_start);
    await removeEvent(row, str(q.scope) || 'all', original);
    announceRemoval(removedPart(row, original), { name: user.name });
    const mail = str(q.notify) === '1' && !(row.rrule && str(q.scope) === 'this') ? await notifyGuests(row, 'cancel', originOf(req), row.attendees.filter((/** @type {any} */ a) => a.invited_at)) : null;
    await logActivity(user, 'deleted', 'meeting', row.id, row.title);
    return sendJson(res, 200, { ok: true, mail });
  }
  fail(405, 'method_not_allowed');
}
