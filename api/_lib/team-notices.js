// @ts-check
/**
 * Team notifications: when an event, a client meeting or a booking is added to the calendar, every PSIPROD mailbox
 * is told, except the person who added it. Shown by the bell of Mail and Calendar, and by the browser when it is subscribed.
 *
 * A notice only points to its event. Title and date are read when it is shown, so a change is followed, a deleted
 * event takes its notice away, and an event made private later is no longer shown. Focus time, tasks, private events,
 * imports and synced calendars are never announced.
 */
import { waitUntil } from '@vercel/functions';
import { one, query, rows } from './db.js';
import { DEFAULT_TZ, isoWall, utcToWall, wallMs } from './calendar-time.js';
import { calendarsOf } from './calendar-store.js';
import { mailLang, whenText } from './calendar-mail.js';
import { pushNewMail } from './webmail-push.js';

/** @typedef {import('./calendar-store.js').Account} Account */

const KEEP_DAYS = 30;
const SHOWN = `e.kind IN ('event', 'meeting') AND NOT e.is_private AND e.status <> 'cancelled'`;

const TEXT = {
  en: { event: 'New event', meeting: 'New client meeting', booking: 'New booking' },
  fr: { event: 'Nouvel événement', meeting: 'Nouveau rendez-vous client', booking: 'Nouvelle réservation' },
  ar: { event: 'حدث جديد', meeting: 'اجتماع جديد مع عميل', booking: 'حجز جديد' },
};

/**
 * Tells the team about a new event, after the response is sent.
 * @param {number} eventId @param {{ accountId?: number | null, name: string }} actor who added it; accountId is left out of the notification
 */
export function announce(eventId, actor) {
  waitUntil(notifyTeam(eventId, actor).catch((e) => console.error('PSIPROD team notification failed:', e?.message)));
}

/** @param {number} eventId @param {{ accountId?: number | null, name: string }} actor */
async function notifyTeam(eventId, { accountId = null, name }) {
  const added = await query(`INSERT INTO team_notices (event_id, actor_id, actor_name) SELECT e.id, $2, $3 FROM cal_events e WHERE e.id = $1 AND ${SHOWN} ON CONFLICT (event_id) DO NOTHING`, [eventId, accountId, [...name].slice(0, 190).join('')]);
  if (!added.rowCount) return;
  await query(`DELETE FROM team_notices WHERE created_at < LOCALTIMESTAMP - INTERVAL '${KEEP_DAYS} days'`);
  const team = await rows(
    `SELECT id, email, display_name, role FROM mail_accounts a WHERE is_active AND id IS DISTINCT FROM $1
        AND (EXISTS (SELECT 1 FROM push_devices d WHERE d.account_id = a.id) OR EXISTS (SELECT 1 FROM mail_push_subscriptions s WHERE s.account_id = a.id))`,
    [accountId],
  );
  await Promise.all(
    team.map(async (/** @type {Account} */ a) => {
      const n = await latestNotice(a, undefined);
      if (n) await pushNewMail(a.id, { title: n.label, body: [n.title, n.when, n.by].filter(Boolean).join('\n'), url: n.url, tag: `notice-${n.id}` });
    }),
  );
}

/**
 * Notices of an account, newest first.
 * @param {Account} me @param {number} [limit]
 */
export async function noticesOf(me, limit = 30) {
  const [list, seen, prefs, calendars] = await Promise.all([
    rows(
      `SELECT n.id, n.actor_name, n.created_at, GREATEST(0, EXTRACT(EPOCH FROM LOCALTIMESTAMP - n.created_at))::int AS age, e.id AS event_id, e.title, e.kind, e.source, e.calendar_id, e.all_day, e.start_wall, e.end_wall, e.start_at, e.end_at,
              EXISTS (SELECT 1 FROM cal_attendees t WHERE t.event_id = e.id AND t.email = $2) AS invited
         FROM team_notices n JOIN cal_events e ON e.id = n.event_id JOIN mail_accounts a ON a.id = $1
        WHERE n.actor_id IS DISTINCT FROM $1 AND n.created_at >= a.created_at AND ${SHOWN}
        ORDER BY n.id DESC LIMIT $3`,
      [me.id, me.email, limit],
    ),
    one('SELECT notice_id FROM team_notices_seen WHERE account_id = $1', [me.id]),
    one('SELECT (SELECT timezone FROM cal_settings WHERE account_id = $1) AS timezone, (SELECT language FROM mail_settings WHERE account_id = $1) AS language', [me.id]),
    calendarsOf(me),
  ]);
  const last = seen?.notice_id || 0;
  const tz = prefs?.timezone || DEFAULT_TZ;
  const lang = mailLang(prefs?.language || 'en');
  const readable = new Set(calendars.filter((k) => k.access !== 'freebusy').map((k) => k.id));
  const local = (/** @type {string} */ at) => utcToWall(Date.parse(`${at.replace(' ', 'T')}Z`), tz);
  const items = list.map((/** @type {any} */ n) => {
    const start = n.all_day ? n.start_wall : local(n.start_at);
    const end = n.all_day ? n.end_wall : local(n.end_at);
    return {
      id: n.id,
      label: TEXT[lang][n.source === 'booking' ? 'booking' : n.kind === 'meeting' ? 'meeting' : 'event'],
      title: n.title,
      by: n.actor_name,
      when: whenText({ start: 0, end: 0, all_day: n.all_day }, start, end, tz, lang),
      age: n.age, // seconds
      created_at: n.created_at,
      unseen: n.id > last,
      // Colleagues who cannot open an event of a personal calendar go to its day instead.
      url: readable.has(n.calendar_id) || n.invited ? `/calendar?event=${n.event_id}` : `/calendar?day=${isoWall(wallMs(start)).slice(0, 10)}`,
    };
  });
  return { items, unseen: items.filter((/** @type {{ unseen: boolean }} */ n) => n.unseen).length };
}

/** @param {number} accountId @param {number} noticeId newest notice the account has seen */
export const markSeen = (accountId, noticeId) =>
  query(
    `INSERT INTO team_notices_seen (account_id, notice_id) SELECT $1, COALESCE(MAX(id), 0) FROM team_notices WHERE id <= $2
     ON CONFLICT (account_id) DO UPDATE SET notice_id = GREATEST(team_notices_seen.notice_id, EXCLUDED.notice_id)`,
    [accountId, noticeId],
  );

/** The notice a browser should show now: the newest unseen one, unless a mail arrived after it. @param {Account} me @param {string | undefined} mailAt */
export async function latestNotice(me, mailAt) {
  const n = (await noticesOf(me, 1)).items[0];
  return n?.unseen && (!mailAt || n.created_at >= mailAt) ? n : null;
}
