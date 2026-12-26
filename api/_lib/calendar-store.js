// @ts-check
/**
 * Calendar data: who can see what, reading events in a period, saving them, finding conflicts, sending
 * invitations and reminders. Shared by the calendar app, the public booking pages and /admin/calendar.
 */
import crypto from 'node:crypto';
import { waitUntil } from '@vercel/functions';
import { getPool, one, query, ready, rows } from './db.js';
import { colleagues, staffIds } from './people.js';
import { fail, isEmail, str } from './http.js';
import { DAY, DEFAULT_TZ, MINUTE, cleanRule, dbTime, expand, holidays, isTimeZone, isoWall, parseWall, ruleUntil, seriesEnd, utcToWall, wallMs, wallToUtc } from './calendar-time.js';
import { buildIcs, downloadIcs, parseIcs } from './calendar-ics.js';
import { meetReady, syncGoogle, syncGoogleEvents, useMeet } from './google.js';
import { meetUrl, newCode } from './meet-link.js';
import { calendarMailReady, deliver, mailLang, renderMail, whenText } from './calendar-mail.js';

/** @typedef {{ id: number, email: string, display_name: string, role: string, boss?: boolean, staff?: number[] }} Account */
/** @typedef {'owner' | 'write' | 'read' | 'freebusy'} Access */

export const newToken = () => crypto.randomBytes(24).toString('base64url');
export const COLOR = /^#[0-9a-f]{6}$/i;
const clip = (/** @type {unknown} */ s, /** @type {number} */ n) => [...str(s).trim()].slice(0, n).join('');
/** @template T @param {string} s @param {T} fallback @returns {T} */
const json = (s, fallback) => {
  try {
    return JSON.parse(s) ?? fallback;
  } catch {
    return fallback;
  }
};
const fromDb = (/** @type {string} */ t) => Date.parse(`${t.replace(' ', 'T')}Z`);

/**
 * Runs fn while holding a named lock, inside one transaction. Waiting requests do not keep a connection.
 * @template T @param {string} name @param {() => Promise<T>} fn @returns {Promise<T>}
 */
export async function withLock(name, fn) {
  await ready();
  for (let i = 0; i < 60; i++) {
    const c = await getPool().connect();
    let locked = false;
    try {
      await c.query('BEGIN');
      locked = (await c.query('SELECT pg_try_advisory_xact_lock(hashtext($1)) AS ok', [`cal:${name}`])).rows[0].ok;
      if (locked) return await fn();
    } finally {
      await c.query('COMMIT').catch(() => {});
      c.release();
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  return fail(503, 'busy_try_again');
}

/* ============================================================ calendars */

/** Every mailbox has one default calendar. @param {number} accountId @returns {Promise<any>} */
export async function defaultCalendar(accountId) {
  const sql = 'SELECT * FROM cal_calendars WHERE account_id = $1 AND is_default';
  const found = await one(sql, [accountId]);
  if (found) return found;
  await query(`INSERT INTO cal_calendars (account_id, name, color, is_default) VALUES ($1, 'Calendar', '#257de0', true) ON CONFLICT DO NOTHING`, [accountId]);
  return one(sql, [accountId]);
}

export async function teamCalendar() {
  const sql = `SELECT * FROM cal_calendars WHERE kind = 'team'`;
  const found = await one(sql);
  if (found) return found;
  await query(`INSERT INTO cal_calendars (account_id, name, color, kind) VALUES (NULL, 'Client meetings', '#ed2123', 'team') ON CONFLICT DO NOTHING`);
  return one(sql);
}

/** Calendars an account can open, with what it may do in each. @param {Account} me */
export async function calendarsOf(me) {
  await defaultCalendar(me.id);
  await teamCalendar();
  const list = await rows(
    `SELECT k.id, k.account_id, k.name, k.color, k.kind, k.is_default, k.holiday_country, k.ics_url, k.ics_synced_at, k.ics_error, k.blocks_time, k.feed_token, k.sort,
            s.permission, a.email AS owner_email, a.display_name AS owner_name, COALESCE(p.visible, true) AS visible, COALESCE(NULLIF(p.color, ''), k.color) AS shown_color
       FROM cal_calendars k
       LEFT JOIN cal_shares s ON s.calendar_id = k.id AND s.account_id = $1
       LEFT JOIN cal_prefs p ON p.calendar_id = k.id AND p.account_id = $1
       LEFT JOIN mail_accounts a ON a.id = k.account_id
      WHERE k.account_id = $1 OR k.kind = 'team' OR s.account_id IS NOT NULL
      ORDER BY (k.account_id = $1) DESC NULLS LAST, k.is_default DESC, k.sort, k.id`,
    [me.id],
  );
  return list.map((k) => {
    /** @type {Access} */
    const access = k.account_id === me.id ? 'owner' : k.kind === 'team' ? 'write' : k.permission;
    const own = access === 'owner';
    return {
      id: k.id, name: k.name, color: k.shown_color, kind: k.kind, access, is_default: own && k.is_default, visible: k.visible, blocks_time: k.blocks_time,
      editable: (own || access === 'write') && (k.kind === 'personal' || k.kind === 'team'),
      holiday_country: k.holiday_country, owner: own || k.kind === 'team' ? null : { email: k.owner_email, name: k.owner_name },
      ...(own && (k.kind === 'ics' || k.kind === 'google') ? { ics_url: k.ics_url, ics_synced_at: k.ics_synced_at, ics_error: k.ics_error } : {}),
      ...(own || k.kind === 'team' ? { feed_token: k.feed_token } : {}),
    };
  });
}

/* ============================================================ reading */

/** @param {any} r cal_events row @returns {import('./calendar-time.js').Series} */
export const seriesOf = (r) => ({ start: r.start_wall, end: r.end_wall, tz: r.timezone, all_day: r.all_day, rrule: r.rrule, exdates: json(r.exdates, /** @type {string[]} */ ([])) });

/**
 * Rows that may have an occurrence in the period, with guests, rooms and client.
 * @param {string} where SQL condition using $3 and above @param {unknown[]} params @param {number} from @param {number} to
 */
async function eventRows(where, params, from, to) {
  return withDetails(
    await rows(
      `SELECT e.* FROM cal_events e WHERE (${where}) AND e.status <> 'cancelled' AND e.start_at < $2::timestamp
          AND (CASE WHEN e.rrule IS NULL THEN e.end_at >= $1::timestamp ELSE e.series_end IS NULL OR e.series_end >= $1::timestamp END)
        ORDER BY e.start_at LIMIT 5000`,
      [dbTime(from - DAY), dbTime(to + DAY), ...params],
    ),
  );
}

/** @param {any[]} list */
export async function withDetails(list) {
  if (!list.length) return list;
  const ids = list.map((e) => e.id);
  const clients = [...new Set(list.map((e) => e.client_id).filter(Boolean))];
  const owners = [...new Set(list.map((e) => e.account_id).filter(Boolean))];
  const tasks = list.filter((e) => e.kind === 'task').map((e) => e.id);
  const [guests, rooms, names, people, team, steps] = await Promise.all([
    rows('SELECT id, event_id, email, name, status, comment, token, invited_at FROM cal_attendees WHERE event_id = ANY($1) ORDER BY id', [ids]),
    rows('SELECT er.event_id, r.id, r.name, r.kind FROM cal_event_resources er JOIN cal_resources r ON r.id = er.resource_id WHERE er.event_id = ANY($1) ORDER BY r.sort, r.id', [ids]),
    clients.length ? rows('SELECT id, name FROM biz_clients WHERE id = ANY($1)', [clients]) : [],
    owners.length ? rows('SELECT id, email, display_name FROM mail_accounts WHERE id = ANY($1)', [owners]) : [],
    owners.length || tasks.length ? colleagues() : null,
    tasks.length ? rows(`SELECT c.id, c.event_id, c.text, c.assignee_id, c.done, c.done_by FROM cal_checklist c WHERE c.event_id = ANY($1) ORDER BY c.sort, c.id`, [tasks]) : [],
  ]);
  const by = (/** @type {any[]} */ l) => l.reduce((m, x) => m.set(x.event_id, [...(m.get(x.event_id) || []), x]), new Map());
  const g = by(guests);
  const r = by(rooms);
  const c = by(steps);
  for (const e of list) {
    e.attendees = g.get(e.id) || [];
    e.resources = r.get(e.id) || [];
    e.checklist = (c.get(e.id) || []).map((/** @type {any} */ x) => ({ ...x, assignee: team?.get(x.assignee_id)?.name ?? null }));
    e.client_name = names.find((c) => c.id === e.client_id)?.name || null;
    const o = people.find((p) => p.id === e.account_id);
    e.organizer = o ? { id: o.id, email: o.email, name: e.host_name || team?.get(o.id)?.name || o.email, sender: e.host_name || o.display_name || o.email, shared: !!e.host_name } : null;
  }
  return list;
}

/** Whether a team task (row `e`) is for the mailbox of parameter $n: chosen for it, for everyone, or created by it. */
export const FOR_ME = (/** @type {number} */ n) => `(cardinality(e.people) = 0 OR $${n} = ANY(e.people) OR e.account_id = $${n})`;

/**
 * Before accessTo() on tasks: an administrator also sees, without changing them, the tasks the others add for themselves (not those marked private).
 * The calendar does not ask for it, so these tasks are only on the Tasks page. @param {Account} me
 */
export async function followStaff(me) {
  if (me.boss) me.staff ??= await staffIds();
}

/**
 * What an account may do with an event. Only administrators (`boss`) change team tasks; the others see those that are for them and tick them.
 * @param {any} r @param {Account} me @param {Access | undefined} access that of its calendar @returns {Access | undefined} undefined: not for this account
 */
export function accessTo(r, me, access) {
  if (r.kind !== 'task') return access;
  if (!r.team) return (!access || access === 'freebusy') && !r.is_private && me.staff?.includes(r.account_id) ? 'read' : access;
  if (me.boss) return access === 'owner' ? 'owner' : 'write';
  return !r.people.length || r.people.includes(me.id) || r.account_id === me.id ? 'read' : undefined;
}

/** Everyone ticks the steps of a team task; other tasks belong to the people who can change them. @param {any} r @param {Access} access */
export const canCheck = (r, access) => r.kind === 'task' && (r.team || access === 'owner' || access === 'write');

/** One occurrence as the apps receive it. @param {any} r @param {{ original: string, start: number, end: number }} o @param {Access} access @param {string} [myEmail] */
export function toItem(r, o, access, myEmail) {
  const endWall = isoWall(wallMs(o.original) + wallMs(r.end_wall) - wallMs(r.start_wall));
  const hidden = access === 'freebusy' || (r.is_private && access !== 'owner' && r.organizer?.email !== myEmail);
  const base = {
    key: `${r.id}:${o.original}`, id: r.id, calendar_id: r.calendar_id, all_day: r.all_day, timezone: r.timezone, busy: r.busy,
    start: r.all_day ? o.original.slice(0, 10) : `${isoWall(o.start)}Z`, end: r.all_day ? endWall.slice(0, 10) : `${isoWall(o.end)}Z`,
    start_wall: o.original, end_wall: endWall, recurring: !!(r.rrule || r.recurring_id), original_start: r.recurring_id ? r.original_start : o.original,
  };
  if (hidden) return { ...base, title: null, private: true, can_edit: false, kind: 'event', done: false, reminders: [], attendees: [], resources: [] };
  return {
    ...base, private: false, title: r.title, description: r.description || '', location: r.location, video_url: r.video_url, rrule: r.rrule, series_id: r.recurring_id, kind: r.kind, done: r.done, is_private: r.is_private,
    color: r.color, reminders: json(r.reminders, []), client_id: r.client_id, client_name: r.client_name, source: r.source, source_message_id: r.source_message_id, organizer: r.organizer,
    attendees: r.attendees.map((/** @type {any} */ a) => ({ email: a.email, name: a.name, status: a.status, comment: a.comment })),
    resources: r.resources.map((/** @type {any} */ x) => ({ id: x.id, name: x.name, kind: x.kind })),
    checklist: r.checklist.map((/** @type {any} */ x) => ({ id: x.id, text: x.text, done: x.done, done_by: x.done_by, assignee_id: x.assignee_id, assignee: x.assignee })),
    team: r.team, people: r.people, can_check: canCheck(r, access), my_status: myEmail ? r.attendees.find((/** @type {any} */ a) => a.email === myEmail)?.status ?? null : null, can_edit: access === 'owner' || access === 'write',
  };
}

/** Parsed external calendars, kept while the function instance lives. @type {Map<string, ReturnType<typeof parseIcs>['events']>} */
const parsed = new Map();

/** Events of a subscribed calendar (from the copy kept in the database). @param {{ id: number, ics_synced_at: string | null, ics_data: string | null }} k */
function externalEvents(k) {
  if (!k.ics_data) return [];
  const key = `${k.id}:${k.ics_synced_at}`;
  let list = parsed.get(key);
  if (!list) {
    try {
      // A Google calendar is kept as a ready list, see google.js.
      list = k.ics_data.startsWith('[') ? JSON.parse(k.ics_data) : parseIcs(k.ics_data).events;
    } catch {
      list = [];
    }
    if (parsed.size > 50) parsed.clear();
    parsed.set(key, list);
  }
  return list;
}

/** Downloads a subscribed calendar again. Keeps the last good copy when it fails. @param {{ id: number, ics_url: string }} k */
export async function syncExternal(k) {
  try {
    const text = await downloadIcs(k.ics_url);
    const { name } = parseIcs(text);
    await query(`UPDATE cal_calendars SET ics_data = $2, ics_synced_at = (now() AT TIME ZONE 'utc'), ics_error = '' WHERE id = $1`, [k.id, text.replace(/\0/g, '')]);
    return { ok: true, name };
  } catch (e) {
    const code = clip(/** @type {Error} */ (e)?.message || 'failed', 60);
    await query(`UPDATE cal_calendars SET ics_error = $2, ics_synced_at = COALESCE(ics_synced_at, (now() AT TIME ZONE 'utc')) WHERE id = $1`, [k.id, code]);
    return { ok: false, error: code };
  }
}

/** Refreshes subscriptions older than 30 minutes. @param {number} accountId */
export async function syncStale(accountId) {
  const list = await rows(`SELECT id, ics_url FROM cal_calendars WHERE account_id = $1 AND kind = 'ics' AND (ics_synced_at IS NULL OR ics_synced_at < (now() AT TIME ZONE 'utc') - INTERVAL '30 minutes') LIMIT 10`, [accountId]);
  await Promise.all([syncGoogle(), ...list.map(syncExternal)]);
}

/**
 * Everything the calendar app draws for a period.
 * @param {Account} me @param {number} from @param {number} to @param {string} lang
 */
export async function listEvents(me, from, to, lang) {
  const calendars = await calendarsOf(me);
  const access = new Map(calendars.map((k) => [k.id, /** @type {Access} */ (k.access)]));
  const home = calendars.find((k) => k.is_default)?.id;
  const list = await eventRows(`e.calendar_id = ANY($3) OR e.team OR EXISTS (SELECT 1 FROM cal_attendees t WHERE t.event_id = e.id AND t.email = $4)`, [[...access.keys()], me.email], from, to);
  /** @type {any[]} */
  const out = [];
  for (const r of list) {
    const invited = r.attendees.some((/** @type {any} */ a) => a.email === me.email);
    let a = access.get(r.calendar_id);
    const calendar = a ? r.calendar_id : home;
    if (invited && (!a || a === 'freebusy')) a = 'read';
    a = accessTo(r, me, a);
    if (!a) continue;
    for (const o of expand(seriesOf(r), from, to)) out.push({ ...toItem(r, o, a, me.email), calendar_id: calendar });
  }
  for (const k of calendars) {
    if (k.kind === 'holiday') {
      for (const h of holidays(k.holiday_country, from, to)) {
        const next = isoWall(Date.parse(`${h.date}T00:00:00Z`) + DAY).slice(0, 10);
        out.push(readOnly(k.id, `h${k.id}:${h.date}:${h.names.en}`, { title: h.names[/** @type {'en'} */ (lang)] || h.names.en, all_day: true, start: h.date, end: next, start_wall: `${h.date}T00:00:00`, end_wall: `${next}T00:00:00`, timezone: 'UTC', busy: false, estimated: h.estimated, kind: 'holiday' }));
      }
    }
  }
  const external = calendars.filter((k) => k.kind === 'ics' || k.kind === 'google').map((k) => k.id);
  if (external.length) {
    for (const k of await rows('SELECT id, ics_synced_at, ics_data FROM cal_calendars WHERE id = ANY($1)', [external])) {
      const busyOnly = access.get(k.id) === 'freebusy';
      for (const [i, e] of externalEvents(k).entries()) {
        if (e.cancelled) continue;
        const length = wallMs(e.end) - wallMs(e.start);
        for (const o of expand(e, from, to, 500)) {
          const endWall = isoWall(wallMs(o.original) + length);
          out.push(readOnly(k.id, `x${k.id}:${i}:${o.original}`, {
            title: busyOnly ? null : e.title, private: busyOnly, description: busyOnly ? '' : e.description, location: busyOnly ? '' : e.location, video_url: busyOnly ? '' : e.video_url || '', link: busyOnly ? '' : e.link || '', all_day: e.all_day, timezone: e.tz, busy: e.busy, recurring: !!e.rrule, kind: 'event',
            start: e.all_day ? o.original.slice(0, 10) : `${isoWall(o.start)}Z`, end: e.all_day ? endWall.slice(0, 10) : `${isoWall(o.end)}Z`, start_wall: o.original, end_wall: endWall,
          }));
        }
      }
    }
  }
  return out;
}

/**
 * Tasks of the Tasks page, whatever their date: those still to do, and those finished in the last 30 days.
 * A repeating task is shown once, at its next date.
 * @param {Account} me
 */
export async function listTasks(me) {
  const [calendars] = await Promise.all([calendarsOf(me), followStaff(me)]);
  const access = new Map(calendars.map((k) => [k.id, /** @type {Access} */ (k.access)]));
  const home = calendars.find((k) => k.is_default)?.id;
  const list = await withDetails(
    await rows(
      `SELECT e.* FROM cal_events e WHERE e.kind = 'task' AND e.status <> 'cancelled' AND (e.calendar_id = ANY($1) OR e.team OR (e.account_id = ANY($3) AND NOT e.is_private))
          AND (CASE WHEN e.rrule IS NOT NULL THEN e.series_end IS NULL OR e.series_end >= $2::timestamp
                    WHEN e.recurring_id IS NOT NULL THEN e.end_at >= $2::timestamp
                    WHEN e.done THEN e.updated_at >= LOCALTIMESTAMP(0) - INTERVAL '30 days' ELSE true END)
        ORDER BY e.done, e.end_at LIMIT 500`,
      [[...access.keys()], dbTime(Date.now() - DAY), me.staff ?? []],
    ),
  );
  /** @type {any[]} */
  const out = [];
  for (const r of list) {
    let a = access.get(r.calendar_id);
    const calendar = a ? r.calendar_id : home;
    a = accessTo(r, me, a);
    if (!a) continue;
    const o = r.rrule ? expand(seriesOf(r), Date.now(), Date.now() + 366 * DAY, 1)[0] : { original: r.start_wall, start: wallMs(r.start_at), end: wallMs(r.end_at) };
    const item = o && toItem(r, o, a, me.email);
    if (item && !item.private) out.push({ ...item, calendar_id: calendar });
  }
  return out;
}

const readOnly = (/** @type {number} */ calendar_id, /** @type {string} */ key, /** @type {Record<string, unknown>} */ v) => ({
  key, id: null, calendar_id, can_edit: false, private: false, done: false, recurring: false, description: '', location: '', video_url: '', reminders: [], attendees: [], resources: [], my_status: null, ...v,
});

/* ============================================================ busy time and conflicts */

/** @typedef {{ start: number, end: number, title: string, id: number | null }} Busy */

/**
 * When a person is not available.
 * @param {number} accountId @param {string} email @param {number} from @param {number} to @param {number[]} [except] event ids to ignore (with their occurrences)
 * @returns {Promise<Busy[]>}
 */
export async function busyTimes(accountId, email, from, to, except = []) {
  const tz = (await one('SELECT timezone FROM cal_settings WHERE account_id = $1', [accountId]))?.timezone || DEFAULT_TZ;
  const list = await eventRows(
    `e.busy AND e.kind <> 'task' AND NOT (e.id = ANY($3)) AND NOT (COALESCE(e.recurring_id, 0) = ANY($3)) AND (
       EXISTS (SELECT 1 FROM cal_calendars k WHERE k.id = e.calendar_id AND k.account_id = $4 AND k.blocks_time)
       OR (e.account_id = $4 AND EXISTS (SELECT 1 FROM cal_calendars k WHERE k.id = e.calendar_id AND k.kind = 'team'))
       OR EXISTS (SELECT 1 FROM cal_attendees t WHERE t.event_id = e.id AND t.email = $5 AND t.status IN ('accepted', 'tentative')))`,
    [except, accountId, email],
    from,
    to,
  );
  /** @type {Busy[]} */
  const out = [];
  /** An all-day event takes the whole local day. @param {import('./calendar-time.js').Series} s @param {string} title @param {number | null} id */
  const push = (s, title, id) => {
    for (const o of expand(s, from - (s.all_day ? DAY : 0), to + (s.all_day ? DAY : 0), 500)) {
      const start = s.all_day ? wallToUtc(isoWall(o.start), tz) : o.start;
      const end = s.all_day ? wallToUtc(isoWall(o.end), tz) : o.end;
      if (start < to && end > from) out.push({ start, end, title, id });
    }
  };
  for (const r of list) {
    if (r.attendees.some((/** @type {any} */ a) => a.email === email && a.status === 'declined')) continue;
    push(seriesOf(r), r.is_private ? '' : r.title, r.id);
  }
  for (const k of await rows(`SELECT id, ics_synced_at, ics_data FROM cal_calendars WHERE account_id = $1 AND kind IN ('ics', 'google') AND blocks_time`, [accountId])) {
    for (const e of externalEvents(k)) if (e.busy && !e.cancelled) push(e, '', null);
  }
  return out.sort((a, b) => a.start - b.start);
}

/** @param {number[]} ids @param {number} from @param {number} to @param {number[]} [except] */
export async function resourceBusy(ids, from, to, except = []) {
  if (!ids.length) return [];
  const list = await eventRows(`NOT (e.id = ANY($3)) AND NOT (COALESCE(e.recurring_id, 0) = ANY($3)) AND EXISTS (SELECT 1 FROM cal_event_resources x WHERE x.event_id = e.id AND x.resource_id = ANY($4))`, [except, ids], from, to);
  /** @type {Array<Busy & { resource_id: number, resource: string }>} */
  const out = [];
  for (const r of list) {
    for (const o of expand(seriesOf(r), from, to, 500)) {
      // An all-day reservation covers the local day of the event.
      const start = r.all_day ? wallToUtc(isoWall(o.start), r.timezone) : o.start;
      const end = r.all_day ? wallToUtc(isoWall(o.end), r.timezone) : o.end;
      for (const x of r.resources) if (ids.includes(x.id)) out.push({ start, end, title: r.is_private ? '' : r.title, id: r.id, resource_id: x.id, resource: x.name });
    }
  }
  return out;
}

const overlaps = (/** @type {{ start: number, end: number }} */ a, /** @type {{ start: number, end: number }} */ b) => a.start < b.end && b.start < a.end;

/**
 * Conflicts of an event with people and rooms, over the next 180 days for a series.
 * @param {import('./calendar-time.js').Series} s @param {string[]} emails internal or external addresses @param {number[]} resources @param {number[]} except @param {string} myEmail
 */
export async function findConflicts(s, emails, resources, except, myEmail) {
  const first = s.all_day ? wallToUtc(s.start, s.tz) : wallToUtc(s.start, s.tz);
  const occ = s.rrule ? expand(s, Math.max(first, Date.now()) - DAY, Math.max(first, Date.now()) + 180 * DAY, 60) : expand(s, first - 2 * DAY, first + 400 * DAY, 1);
  if (!occ.length) return [];
  const spans = s.all_day ? occ.map((o) => ({ start: wallToUtc(isoWall(o.start), s.tz), end: wallToUtc(isoWall(o.end), s.tz) })) : occ;
  const from = spans[0].start;
  const to = Math.max(...spans.map((o) => o.end));
  /** @type {Array<{ type: 'person' | 'resource', who: string, title: string, start: string, end: string }>} */
  const out = [];
  const add = (/** @type {'person' | 'resource'} */ type, /** @type {string} */ who, /** @type {Busy} */ b, /** @type {string} */ title) => {
    if (out.length < 20 && spans.some((o) => overlaps(o, b))) out.push({ type, who, title, start: `${isoWall(b.start)}Z`, end: `${isoWall(b.end)}Z` });
  };
  const people = emails.length ? await rows('SELECT id, email, display_name FROM mail_accounts WHERE email = ANY($1) AND is_active', [emails]) : [];
  for (const p of people) for (const b of await busyTimes(p.id, p.email, from, to, except)) add('person', p.display_name || p.email, b, p.email === myEmail ? b.title : '');
  for (const b of await resourceBusy(resources, from, to, except)) add('resource', b.resource, b, b.title);
  return out;
}

/* ============================================================ saving */

const KINDS = ['event', 'focus', 'task', 'meeting'];

/** @param {unknown} v */
export function cleanReminders(v) {
  if (!Array.isArray(v)) return [];
  const seen = new Set();
  return v
    .map((r) => ({ minutes: Math.round(Number(r?.minutes)), method: r?.method === 'email' ? 'email' : 'popup' }))
    .filter((r) => r.minutes >= 0 && r.minutes <= 40320 && !seen.has(`${r.minutes}${r.method}`) && seen.add(`${r.minutes}${r.method}`))
    .slice(0, 5);
}

/** Video link: "auto" makes a room of PSIPROD Meet (meet.js), anything else must be an https link. For a Google Meet ("meet"), see createEvent and changeEvent. @param {unknown} v */
export function videoUrl(v) {
  const s = str(v).trim();
  if (!s) return '';
  if (s === 'auto') return meetUrl(newCode());
  try {
    const u = new URL(s);
    if (u.protocol === 'https:') return u.toString().slice(0, 500);
  } catch {
    /* handled below */
  }
  return fail(422, 'validation', { fields: { video_url: 'invalid' } });
}

/** @param {unknown} v guest addresses ("a@b.com" or { email, name }) */
export function cleanGuests(v) {
  /** @type {Map<string, string>} */
  const out = new Map();
  for (const x of Array.isArray(v) ? v : []) {
    const raw = typeof x === 'object' && x ? str(x.email) : str(x);
    const m = /^(.*)<([^<>]+)>\s*$/.exec(raw);
    const email = (m ? m[2] : raw).trim().toLowerCase();
    if (!email) continue;
    if (!isEmail(email)) fail(422, 'validation', { fields: { attendees: 'invalid' }, value: email.slice(0, 120) });
    out.set(email, clip(typeof x === 'object' && x ? x.name : m ? m[1].replace(/"/g, '') : '', 190));
  }
  if (out.size > 100) fail(422, 'validation', { fields: { attendees: 'too_many' } });
  return [...out].map(([email, name]) => ({ email, name }));
}

/**
 * Form input -> event columns, starting from an existing event when there is one.
 * Times are local clock times in `timezone`. For all-day events the end date is the last day included, unless it is
 * given with a midnight time ("…T00:00:00"), which then marks the first moment after the event.
 * @param {Record<string, any>} input @param {any} [base]
 */
export function eventColumns(input, base) {
  /** @type {Record<string, string>} */
  const bad = {};
  const has = (/** @type {string} */ k) => input[k] !== undefined;
  const title = has('title') ? clip(input.title, 255) : base?.title || '';
  if (!title) bad.title = 'required';
  const timezone = has('timezone') ? str(input.timezone) : base?.timezone || DEFAULT_TZ;
  if (!isTimeZone(timezone)) bad.timezone = 'invalid';
  const all_day = has('all_day') ? !!input.all_day : !!base?.all_day;
  let start = has('start_time') ? parseWall(input.start_time) : base?.start_wall ?? null;
  let end = has('end_time') ? parseWall(input.end_time) : base?.end_wall ?? null;
  if (has('start_time') && !has('end_time') && base && start) end = isoWall(wallMs(start) + wallMs(base.end_wall) - wallMs(base.start_wall));
  if (!start) bad.start_time = 'invalid';
  if (!end) bad.end_time = 'invalid';
  if (start && end) {
    if (all_day) {
      const exclusive = !has('end_time') || (/[T ]00:00/.test(str(input.end_time)) && end.slice(0, 10) > start.slice(0, 10));
      start = `${start.slice(0, 10)}T00:00:00`;
      end = `${end.slice(0, 10)}T00:00:00`;
      if (!exclusive || end === start) end = isoWall(wallMs(end) + DAY);
    }
    if (wallMs(end) < wallMs(start) || (all_day && end === start)) bad.end_time = 'before_start';
    if (wallMs(end) - wallMs(start) > 366 * DAY) bad.end_time = 'too_long';
  }
  let rrule = has('rrule') ? (input.rrule ? cleanRule(input.rrule) : null) : base?.rrule ?? null;
  if (has('rrule') && input.rrule && !rrule) bad.rrule = 'invalid';
  const kind = has('kind') && KINDS.includes(str(input.kind)) ? str(input.kind) : base?.kind || 'event';
  const is_private = has('is_private') ? !!input.is_private : !!base?.is_private;
  const team = kind === 'task' && !is_private && (has('team') ? !!input.team : !!base?.team);
  const color = has('color') ? (COLOR.test(str(input.color)) ? str(input.color) : '') : base?.color || '';
  if (Object.keys(bad).length) fail(422, 'validation', { fields: bad });
  const s = /** @type {string} */ (start);
  const e = /** @type {string} */ (end);
  const at = (/** @type {string} */ w) => dbTime(all_day ? wallMs(w) : wallToUtc(w, timezone));
  const exdates = base ? base.exdates : '[]';
  const last = seriesEnd({ start: s, end: e, tz: timezone, all_day, rrule, exdates: [] });
  return {
    title, timezone, all_day, start_wall: s, end_wall: e, start_at: at(s), end_at: at(e), rrule, exdates, series_end: last === null ? null : dbTime(last), kind, color,
    description: has('description') ? clip(input.description, 8000) || null : base?.description ?? null,
    location: has('location') ? clip(input.location, 500) : base?.location || '',
    video_url: has('video_url') ? videoUrl(input.video_url) : base?.video_url || '',
    done: has('done') ? !!input.done : !!base?.done,
    busy: has('busy') ? !!input.busy : base ? base.busy : kind !== 'task' && !all_day,
    is_private,
    team,
    people: !team ? [] : has('people') ? ids(input.people).sort((a, b) => a - b) : base?.people ?? [],
    reminders: has('reminders') ? JSON.stringify(cleanReminders(input.reminders)) : base?.reminders ?? '[]',
    client_id: has('client_id') ? Number(input.client_id) || null : base?.client_id ?? null,
  };
}

/** @param {Record<string, unknown>} v @returns {Promise<any>} */
export async function insertEvent(v) {
  const row = { uid: `${crypto.randomUUID()}@psiprod.com`, ...v };
  const keys = Object.keys(row);
  return one(`INSERT INTO cal_events (${keys.join(', ')}) VALUES (${keys.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING *`, Object.values(row));
}

/** @param {number} id @param {Record<string, unknown>} v @returns {Promise<any>} */
export async function updateEvent(id, v) {
  const keys = Object.keys(v);
  return one(`UPDATE cal_events SET ${keys.map((k, i) => `${k} = $${i + 2}`).join(', ')}, sequence = sequence + 1, updated_at = LOCALTIMESTAMP(0) WHERE id = $1 RETURNING *`, [id, ...Object.values(v)]);
}

/** Replaces the guest list; answers already given are kept. @param {number} id @param {Array<{ email: string, name: string, status?: string }>} guests @returns {Promise<any[]>} removed guests */
export async function setGuests(id, guests) {
  const removed = await rows('DELETE FROM cal_attendees WHERE event_id = $1 AND NOT (email = ANY($2)) RETURNING *', [id, guests.map((g) => g.email)]);
  for (const g of guests) {
    await query(`INSERT INTO cal_attendees (event_id, email, name, status, token) VALUES ($1, $2, $3, $4, $5) ON CONFLICT (event_id, email) DO UPDATE SET name = COALESCE(NULLIF(EXCLUDED.name, ''), cal_attendees.name)`, [id, g.email, g.name, g.status || 'pending', newToken()]);
  }
  return removed;
}

/** @param {number} id @param {number[]} resources */
export async function setResources(id, resources) {
  await query('DELETE FROM cal_event_resources WHERE event_id = $1 AND NOT (resource_id = ANY($2))', [id, resources]);
  if (resources.length) await query('INSERT INTO cal_event_resources (event_id, resource_id) SELECT $1, id FROM cal_resources WHERE id = ANY($2) AND active ON CONFLICT DO NOTHING', [id, resources]);
}

const ids = (/** @type {unknown} */ v) => (Array.isArray(v) ? [...new Set(v.map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, 20) : []);

/** Steps of a task, from the form. @param {unknown} v @returns {Array<{ id: number, text: string, assignee_id: number | null }>} */
function cleanChecklist(v) {
  return (Array.isArray(v) ? v : [])
    .map((x) => ({ id: Number(x?.id) || 0, text: clip(x?.text, 300), assignee_id: Number(x?.assignee_id) || null }))
    .filter((x) => x.text)
    .slice(0, 50);
}

/** A repeating task has no checklist: its ticks would count for every occurrence. @param {any} columns @param {any[]} steps */
function checkSteps(columns, steps) {
  if (steps.length && columns.rrule) fail(422, 'checklist_repeat');
}

/**
 * Replaces the steps of a task; the ticks of the steps that stay are kept.
 * @param {any} event cal_events row @param {ReturnType<typeof cleanChecklist>} steps @returns {Promise<boolean>} whether a step or its person changed
 */
async function setChecklist(event, steps) {
  const wanted = event.kind === 'task' ? steps : [];
  const now = await rows('SELECT id, text, assignee_id FROM cal_checklist WHERE event_id = $1', [event.id]);
  const team = new Set(event.team && wanted.length ? (await rows('SELECT id FROM mail_accounts WHERE is_active AND (cardinality($1::int[]) = 0 OR id = ANY($1))', [event.people])).map((a) => a.id) : []);
  const gone = now.filter((x) => !wanted.some((s) => s.id === x.id)).map((x) => x.id);
  let changed = gone.length > 0;
  if (gone.length) await query('DELETE FROM cal_checklist WHERE id = ANY($1)', [gone]);
  for (const [i, s] of wanted.entries()) {
    const person = s.assignee_id && team.has(s.assignee_id) ? s.assignee_id : null;
    const old = now.find((x) => x.id === s.id);
    if (!old || old.text !== s.text || old.assignee_id !== person) changed = true;
    if (old) await query('UPDATE cal_checklist SET text = $2, assignee_id = $3, sort = $4 WHERE id = $1', [old.id, s.text, person, i]);
    else await query('INSERT INTO cal_checklist (event_id, text, assignee_id, sort) VALUES ($1, $2, $3, $4)', [event.id, s.text, person, i]);
  }
  if (changed) await settleTask(event.id);
  return changed;
}

/** A task with steps is done when all of them are. @param {number} id @returns {Promise<boolean>} true when it has just been finished */
async function settleTask(id) {
  const r = await one(
    `UPDATE cal_events e SET done = s.done, updated_at = LOCALTIMESTAMP(0) FROM (SELECT event_id, bool_and(done) AS done FROM cal_checklist WHERE event_id = $1 GROUP BY event_id) s
      WHERE e.id = s.event_id AND e.done <> s.done RETURNING e.done`,
    [id],
  );
  return !!r?.done;
}

/**
 * Ticks a step of a task, or the whole task when no step is given.
 * @param {any} row task with details @param {number | null} step @param {boolean} done @param {string} by @returns {Promise<{ finished: boolean, event: any }>}
 */
export async function checkTask(row, step, done, by) {
  let finished = false;
  if (step) {
    const n = await query('UPDATE cal_checklist SET done = $3, done_by = $4 WHERE id = $2 AND event_id = $1', [row.id, step, done, done ? clip(by, 190) : '']);
    if (!n.rowCount) fail(404, 'not_found');
    finished = await settleTask(row.id);
  } else {
    if (!done && row.checklist.length) fail(422, 'untick_a_step');
    if (done) await query('UPDATE cal_checklist SET done = true, done_by = $2 WHERE event_id = $1 AND NOT done', [row.id, clip(by, 190)]);
    const n = await query('UPDATE cal_events SET done = $2, updated_at = LOCALTIMESTAMP(0) WHERE id = $1 AND done <> $2', [row.id, done]);
    finished = done && !!n.rowCount;
  }
  return { finished, event: (await withDetails(await rows('SELECT * FROM cal_events WHERE id = $1', [row.id])))[0] };
}

/** A room can never be reserved twice. @param {any} columns @param {number[]} resources @param {number[]} except */
async function checkRooms(columns, resources, except) {
  if (!resources.length) return;
  const found = await findConflicts(seriesOf(columns), [], resources, except, '');
  if (found.length) fail(409, 'resource_conflict', { conflicts: found });
}

/** The Google events that carry a Meet link follow, after the answer is sent. */
export const googleLater = () => waitUntil(syncGoogleEvents(withLock).catch((e) => console.error('PSIPROD Google events failed:', e?.message)));

/** @param {number[]} resources @param {() => Promise<any>} fn */
const guarded = (resources, fn) => (resources.length ? withLock('resources', fn) : fn());

/**
 * @param {{ accountId: number | null, hostName?: string, calendarId: number, input: Record<string, any>, source?: string }} o hostName: the organiser, when the account is the shared mailbox
 * @returns {Promise<any>} the event with details
 */
export async function createEvent({ accountId, hostName = '', calendarId, input, source }) {
  // "meet": the person asked for Google Meet.
  const meetOnly = input.video_url === 'meet';
  if (meetOnly) {
    if (!(await meetReady())) fail(409, 'google_not_connected');
    input = { ...input, video_url: 'auto' };
  }
  const columns = eventColumns(input);
  const guests = cleanGuests(input.attendees);
  const resources = ids(input.resources);
  const steps = cleanChecklist(input.checklist);
  checkSteps(columns, steps);
  const row = await guarded(resources, async () => {
    await checkRooms(columns, resources, []);
    const e = await insertEvent({ ...columns, calendar_id: calendarId, account_id: accountId, host_name: clip(hostName, 190), source: source || 'manual', source_message_id: Number(input.source_message_id) || null });
    await setGuests(e.id, guests);
    await setResources(e.id, resources);
    if (steps.length) await setChecklist(e, steps);
    return e;
  });
  if (meetOnly) await useMeet(row);
  if (meetOnly && !row.video_url.startsWith('https://meet.google.com/')) {
    await query('DELETE FROM cal_events WHERE id = $1', [row.id]);
    fail(502, 'google_failed');
  }
  return (await withDetails([row]))[0];
}

/**
 * Changes an event. For repeating events, scope says which occurrences: "this", "following" or "all".
 * @param {any} row cal_events row with details @param {Record<string, any>} input @param {number} [calendarId] move to another calendar
 * @returns {Promise<{ event: any, removed: any[], changed: boolean }>} changed: its title, time, place or link, what a colleague needs to know
 */
export async function changeEvent(row, input, calendarId) {
  const google = input.video_url === 'meet';
  if (google) {
    if (!(await meetReady())) fail(409, 'google_not_connected');
    input = { ...input, video_url: 'auto' };
  }
  const guests = input.attendees !== undefined ? cleanGuests(input.attendees) : row.attendees.map((/** @type {any} */ a) => ({ email: a.email, name: a.name }));
  const resources = input.resources !== undefined ? ids(input.resources) : row.resources.map((/** @type {any} */ r) => r.id);
  const scope = str(input.scope) || 'all';
  const original = input.original_start ? parseWall(input.original_start) : null;
  const move = calendarId ? { calendar_id: calendarId } : {};

  const done = await guarded(resources, async () => {
    /** @type {any} */
    let saved;
    /** @type {any[]} */
    let removed = [];
    let changed = false;
    if (row.rrule && original && scope === 'this') {
      // One occurrence becomes its own row; the series skips it.
      const length = wallMs(row.end_wall) - wallMs(row.start_wall);
      const at = { ...row, rrule: null, exdates: '[]', start_wall: original, end_wall: isoWall(wallMs(original) + length) };
      const columns = eventColumns({ ...input, rrule: undefined }, at);
      changed = differs(at, columns);
      await checkRooms(columns, resources, [row.id]);
      const skip = json(row.exdates, /** @type {string[]} */ ([]));
      if (!skip.includes(original)) await query('UPDATE cal_events SET exdates = $2 WHERE id = $1', [row.id, JSON.stringify([...skip, original])]);
      saved = await insertEvent({ ...columns, uid: row.uid, ...move, calendar_id: calendarId || row.calendar_id, account_id: row.account_id, host_name: row.host_name, recurring_id: row.id, original_start: original, source: row.source, sequence: row.sequence + 1 });
      await setGuests(saved.id, guests.map((/** @type {any} */ g) => ({ ...g, status: row.attendees.find((/** @type {any} */ a) => a.email === g.email)?.status })));
    } else if (row.rrule && original && scope === 'following' && original > row.start_wall) {
      // The series stops just before this occurrence and a new one starts.
      const length = wallMs(row.end_wall) - wallMs(row.start_wall);
      let rule = row.rrule;
      const count = /COUNT=(\d+)/.exec(rule);
      if (count) {
        const before = expand({ ...seriesOf(row), exdates: [] }, wallMs(row.start_wall) - 2 * DAY, wallMs(original) + 2 * DAY, 10_000).filter((o) => o.original < original).length;
        rule = rule.replace(/COUNT=\d+/, `COUNT=${Math.max(1, Number(count[1]) - before)}`);
      }
      const at = { ...row, rrule: rule, exdates: JSON.stringify(json(row.exdates, /** @type {string[]} */ ([])).filter((x) => x >= original)), start_wall: original, end_wall: isoWall(wallMs(original) + length) };
      const columns = eventColumns(input, at);
      changed = differs(at, columns);
      if (columns.start_wall !== original) columns.exdates = '[]';
      await checkRooms(columns, resources, [row.id]);
      await cutSeries(row, original);
      saved = await insertEvent({ ...columns, ...move, calendar_id: calendarId || row.calendar_id, account_id: row.account_id, host_name: row.host_name, source: row.source });
      await setGuests(saved.id, guests.map((/** @type {any} */ g) => ({ ...g, status: row.attendees.find((/** @type {any} */ a) => a.email === g.email)?.status })));
    } else {
      const target = row.recurring_id && scope === 'all' ? (await withDetails(await rows('SELECT * FROM cal_events WHERE id = $1', [row.recurring_id])))[0] || row : row;
      const next = { ...input };
      if (target.rrule && original && input.start_time !== undefined) {
        // "All events" edited from one occurrence: apply the same shift to the first one.
        const s = parseWall(input.start_time);
        const e = input.end_time !== undefined ? parseWall(input.end_time) : null;
        if (s) {
          const shifted = wallMs(target.start_wall) + wallMs(s) - wallMs(original);
          next.start_time = isoWall(shifted);
          if (e) next.end_time = input.all_day ?? target.all_day ? isoWall(shifted + wallMs(e) - wallMs(s)).slice(0, 10) : isoWall(shifted + wallMs(e) - wallMs(s));
        }
      }
      const columns = eventColumns(next, target);
      changed = differs(target, columns);
      const steps = input.checklist !== undefined ? cleanChecklist(input.checklist) : target.checklist;
      checkSteps(columns, columns.kind === 'task' ? steps : []);
      await checkRooms(columns, resources, [target.id]);
      if (target.rrule && (columns.start_wall !== target.start_wall || columns.rrule !== target.rrule)) {
        // The occurrences move: single changes no longer match one, skipped days keep their date.
        await query('DELETE FROM cal_events WHERE recurring_id = $1', [target.id]);
        columns.exdates = JSON.stringify(columns.start_wall.slice(0, 10) === target.start_wall.slice(0, 10) ? json(target.exdates, /** @type {string[]} */ ([])).map((x) => x.slice(0, 10) + columns.start_wall.slice(10)) : []);
      }
      saved = await updateEvent(target.id, { ...columns, ...move });
      if (calendarId) await query('UPDATE cal_events SET calendar_id = $2 WHERE recurring_id = $1', [target.id, calendarId]);
      if ((await setChecklist(saved, steps)) && saved.kind === 'task') changed = true;
      removed = await setGuests(target.id, guests);
      await query('DELETE FROM cal_reminders_sent WHERE event_id = $1 AND occurrence > (now() AT TIME ZONE \'utc\')', [target.id]);
    }
    await setResources(saved.id, resources);
    return { event: (await withDetails(await rows('SELECT * FROM cal_events WHERE id = $1', [saved.id])))[0], removed, changed };
  });
  // When Google does not answer, the event keeps its PSIPROD Meet.
  if (google) await useMeet(done.event);
  googleLater();
  return done;
}

/** @param {any} before @param {any} after */
const differs = (before, after) => ['title', 'start_wall', 'end_wall', 'all_day', 'timezone', 'rrule', 'location', 'video_url'].some((k) => (before[k] ?? '') !== (after[k] ?? '')) || String(before.people ?? '') !== String(after.people ?? '');

/** Ends a series before an occurrence. @param {any} row @param {string} original */
async function cutSeries(row, original) {
  const rrule = ruleUntil(row.rrule, isoWall(wallMs(original) - 1000));
  const end = seriesEnd({ ...seriesOf(row), rrule });
  await query('UPDATE cal_events SET rrule = $2, series_end = $3, sequence = sequence + 1 WHERE id = $1', [row.id, rrule, end === null ? null : dbTime(end)]);
  await query('DELETE FROM cal_events WHERE recurring_id = $1 AND original_start >= $2', [row.id, original]);
}

/**
 * Deletes an event (or some of its occurrences). A booked meeting is kept as cancelled, so its guest still sees it.
 * @param {any} row @param {string} scope @param {string | null} original @returns {Promise<'all' | 'part'>}
 */
export async function removeEvent(row, scope, original) {
  const what = await removeRows(row, scope, original);
  googleLater();
  return what;
}

/** @param {any} row @param {string} scope @param {string | null} original @returns {Promise<'all' | 'part'>} */
async function removeRows(row, scope, original) {
  if (row.rrule && original && scope === 'this') {
    const skip = json(row.exdates, /** @type {string[]} */ ([]));
    await updateEvent(row.id, { exdates: JSON.stringify([...new Set([...skip, original])]) });
    return 'part';
  }
  if (row.rrule && original && scope === 'following' && original > row.start_wall) {
    await cutSeries(row, original);
    return 'part';
  }
  if (await one('SELECT id FROM cal_bookings WHERE event_id = $1', [row.id])) {
    await query(`UPDATE cal_events SET status = 'cancelled', sequence = sequence + 1, updated_at = LOCALTIMESTAMP(0) WHERE id = $1`, [row.id]);
    await query(`UPDATE cal_bookings SET status = 'cancelled', updated_at = LOCALTIMESTAMP(0) WHERE event_id = $1`, [row.id]);
    return 'all';
  }
  await query('DELETE FROM cal_events WHERE id = $1', [row.recurring_id && scope === 'all' ? row.recurring_id : row.id]);
  return 'all';
}

/* ============================================================ e-mails */

/** @param {any} r row with details @param {{ guests?: boolean }} [o] @returns {import('./calendar-ics.js').IcsEvent} */
export function icsOf(r, o = {}) {
  return {
    ...seriesOf(r), uid: r.uid, title: r.title, description: [r.description, r.video_url].filter(Boolean).join('\n\n'), location: r.location || r.video_url, url: r.video_url || undefined, busy: r.busy,
    recurrence_id: r.recurring_id ? r.original_start : null, sequence: r.sequence, updated_at: str(r.updated_at).replace(' ', 'T') || undefined, cancelled: r.status === 'cancelled',
    organizer: r.organizer ? { name: r.organizer.sender, email: r.organizer.email } : null, attendees: o.guests ? r.attendees : [],
  };
}

/** Sender and language of an account's calendar e-mails. @param {number | null} accountId @param {string} [hostName] host_name of the event */
export async function senderOf(accountId, hostName) {
  const a = accountId ? await one('SELECT a.email, a.display_name, s.language FROM mail_accounts a LEFT JOIN mail_settings s ON s.account_id = a.id WHERE a.id = $1', [accountId]) : null;
  return { email: a?.email || 'contact@psiprod.com', name: hostName || a?.display_name || 'PSIPROD', lang: mailLang(a?.language || 'fr') };
}

/**
 * Invitations, changes or cancellations to the guests of an event.
 * @param {any} event row with details @param {'invite' | 'update' | 'cancel'} kind @param {string} origin @param {any[]} [only] these guests instead of all of them
 * @returns {Promise<{ sent: number, failed: number }>}
 */
export async function notifyGuests(event, kind, origin, only) {
  const sender = await senderOf(event.account_id, event.host_name);
  const bookings = await rows('SELECT email, token, lang, timezone FROM cal_bookings WHERE event_id = $1', [event.id]);
  const result = { sent: 0, failed: 0 };
  const guests = (only || event.attendees).filter((/** @type {any} */ g) => g.email !== sender.email);
  await Promise.all(
    guests.map(async (/** @type {any} */ g) => {
      const booking = bookings.find((b) => b.email === g.email);
      const lang = booking ? mailLang(booking.lang) : sender.lang;
      const tz = booking && !event.all_day ? booking.timezone : event.timezone;
      const start = fromDb(event.start_at);
      const end = fromDb(event.end_at);
      const walls = event.all_day ? [event.start_wall, event.end_wall] : [utcToWall(start, tz), utcToWall(end, tz)];
      const real = kind === 'update' && !g.invited_at ? 'invite' : kind;
      const m = renderMail({
        kind: real, lang, title: event.title, host: sender.name, when: whenText({ start, end, all_day: event.all_day }, walls[0], walls[1], tz, lang), repeats: !!event.rrule,
        location: event.location, video: event.video_url, description: event.description || '', ...(booking ? { manage: `${origin}/booking/${booking.token}` } : { rsvp: `${origin}/rsvp/${g.token}` }),
      });
      const ics = buildIcs([icsOf(event)], { method: real === 'cancel' ? 'CANCEL' : 'PUBLISH' });
      const ok = await deliver({ from: sender, to: g.email, ...m, ics, cancel: real === 'cancel' });
      if (ok && real !== 'cancel') await query('UPDATE cal_attendees SET invited_at = LOCALTIMESTAMP(0) WHERE id = $1', [g.id]);
      result[ok ? 'sent' : 'failed']++;
    }),
  );
  return result;
}

let lastRun = 0;

/**
 * Sends the e-mail reminders that are due. Called by /api/calendar/cron and, at most once a minute, by normal traffic.
 * @param {{ force?: boolean }} [o]
 */
export async function runReminders(o = {}) {
  const now = Date.now();
  if ((!o.force && now - lastRun < MINUTE) || !calendarMailReady()) return { sent: 0 };
  lastRun = now;
  const horizon = now + 40320 * MINUTE;
  const list = await eventRows(`e.reminders LIKE '%"email"%' AND e.account_id IS NOT NULL AND NOT e.done AND $3::int = 1`, [1], now, horizon);
  let sent = 0;
  for (const r of list) {
    const due = json(r.reminders, /** @type {Array<{ minutes: number, method: string }>} */ ([])).filter((x) => x.method === 'email');
    const sender = await senderOf(r.account_id, r.host_name);
    const booking = r.source === 'booking' ? await one('SELECT email, lang, timezone, token FROM cal_bookings WHERE event_id = $1', [r.id]) : null;
    for (const occ of expand(seriesOf(r), now, now + Math.max(...due.map((d) => d.minutes)) * MINUTE + DAY, 60)) {
      const start = r.all_day ? wallToUtc(isoWall(occ.start), r.timezone) : occ.start;
      for (const d of due) {
        if (start - d.minutes * MINUTE > now || start <= now) continue;
        const people = [{ email: sender.email, lang: sender.lang, tz: r.timezone, token: '' }, ...(booking ? [{ email: booking.email, lang: mailLang(booking.lang), tz: booking.timezone, token: booking.token }] : [])];
        for (const p of people) {
          const claim = await query('INSERT INTO cal_reminders_sent (event_id, occurrence, minutes, recipient) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING', [r.id, dbTime(occ.start), d.minutes, p.email]);
          if (!claim.rowCount) continue;
          const endWall = isoWall(wallMs(occ.original) + wallMs(r.end_wall) - wallMs(r.start_wall));
          const walls = r.all_day ? [occ.original, endWall] : [utcToWall(occ.start, p.tz), utcToWall(occ.end, p.tz)];
          const m = renderMail({
            kind: 'reminder', lang: p.lang, title: r.title, host: sender.name, when: whenText({ ...occ, all_day: r.all_day }, walls[0], walls[1], p.tz, p.lang), location: r.location, video: r.video_url,
            ...(p.token ? { manage: `${(process.env.CALENDAR_URL || 'https://www.psiprod.com').replace(/\/+$/, '')}/booking/${p.token}` } : {}),
          });
          if (await deliver({ from: sender, to: p.email, ...m })) sent++;
          else await query('DELETE FROM cal_reminders_sent WHERE event_id = $1 AND occurrence = $2 AND minutes = $3 AND recipient = $4', [r.id, dbTime(occ.start), d.minutes, p.email]);
        }
      }
    }
  }
  return { sent };
}
