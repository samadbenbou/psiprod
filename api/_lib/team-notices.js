// @ts-check
/**
 * Team notifications: when an event, a client meeting or a booking is added to the calendar, changed or cancelled,
 * every PSIPROD mailbox is told, except the person who did it. Shown by the bell of Mail and Calendar, and by the browser when it is subscribed.
 *
 * A notice only points to its event. Title and date are read when it is shown, so a change is followed, a deleted
 * event takes its notice away (its cancellation is only sent to the devices), and an event made private later is no longer shown. A task is announced when it is a team task,
 * with the steps given to the reader, and again when it is finished. Focus time, personal tasks, private events,
 * imports and synced calendars are never announced. A task given to chosen people is only announced to them and to its author.
 */
import { waitUntil } from '@vercel/functions';
import { one, query, rows } from './db.js';
import { DEFAULT_TZ, isoWall, utcToWall, wallMs } from './calendar-time.js';
import { FOR_ME, calendarsOf } from './calendar-store.js';
import { colleagues } from './people.js';
import { mailLang, whenText } from './calendar-mail.js';
import { pushToMailbox } from './push.js';
import { pushNewMail } from './webmail-push.js';

/** @typedef {import('./calendar-store.js').Account} Account */

const KEEP_DAYS = 30;
const SHOWN = `(e.kind IN ('event', 'meeting') OR e.team) AND NOT e.is_private AND e.status <> 'cancelled'`;

const TEXT = {
  en: {
    added: { event: 'New event', meeting: 'New client meeting', booking: 'New booking', task: 'New team task' },
    changed: { event: 'Event changed', meeting: 'Client meeting changed', booking: 'Booking changed', task: 'Team task changed' },
    cancelled: { event: 'Event cancelled', meeting: 'Client meeting cancelled', booking: 'Booking cancelled', task: 'Team task deleted' },
    done: { task: 'Team task done' },
    mine: { added: 'New task for you', changed: 'Your task has changed', cancelled: 'Your task was deleted', done: 'Task done' },
    yours: 'For you:',
  },
  fr: {
    added: { event: 'Nouvel événement', meeting: 'Nouveau rendez-vous client', booking: 'Nouvelle réservation', task: 'Nouvelle tâche d’équipe' },
    changed: { event: 'Événement modifié', meeting: 'Rendez-vous client modifié', booking: 'Réservation modifiée', task: 'Tâche d’équipe modifiée' },
    cancelled: { event: 'Événement annulé', meeting: 'Rendez-vous client annulé', booking: 'Réservation annulée', task: 'Tâche d’équipe supprimée' },
    done: { task: 'Tâche d’équipe terminée' },
    mine: { added: 'Nouvelle tâche pour vous', changed: 'Votre tâche a changé', cancelled: 'Votre tâche a été supprimée', done: 'Tâche terminée' },
    yours: 'Pour vous :',
  },
  ar: {
    added: { event: 'حدث جديد', meeting: 'اجتماع جديد مع عميل', booking: 'حجز جديد', task: 'مهمة جديدة للفريق' },
    changed: { event: 'تم تعديل حدث', meeting: 'تم تعديل اجتماع مع عميل', booking: 'تم تعديل حجز', task: 'تم تعديل مهمة للفريق' },
    cancelled: { event: 'تم إلغاء حدث', meeting: 'تم إلغاء اجتماع مع عميل', booking: 'تم إلغاء حجز', task: 'تم حذف مهمة للفريق' },
    done: { task: 'تم إنجاز مهمة الفريق' },
    mine: { added: 'مهمة جديدة لك', changed: 'تم تعديل مهمتك', cancelled: 'تم حذف مهمتك', done: 'تم إنجاز المهمة' },
    yours: 'مطلوب منك:',
  },
};

/** Label, date and first minute of an event, in the language and time zone of the reader. @param {any} e @param {'added' | 'changed' | 'cancelled' | 'done'} change @param {string} tz @param {keyof typeof TEXT} lang */
function describe(e, change, tz, lang) {
  const local = (/** @type {string} */ at) => utcToWall(Date.parse(`${at.replace(' ', 'T')}Z`), tz);
  const start = e.all_day ? e.start_wall : local(e.start_at);
  const end = e.all_day ? e.end_wall : local(e.end_at);
  return {
    // A task given to chosen people says so. A task finished, then turned into an event: it reads as a change.
    label: e.people?.length ? TEXT[lang].mine[change] : /** @type {Record<string, string>} */ (TEXT[lang][change])[e.source === 'booking' ? 'booking' : e.kind] || TEXT[lang].changed.event,
    when: whenText({ start: 0, end: 0, all_day: e.all_day }, start, end, tz, lang),
    day: `/calendar?day=${isoWall(wallMs(start)).slice(0, 10)}`,
  };
}

/**
 * Tells the team about a new or changed event, after the response is sent.
 * @param {number} eventId @param {{ accountId?: number | null, name: string }} actor who did it; accountId is left out of the notification
 * @param {'added' | 'changed' | 'done'} [change]
 */
export function announce(eventId, actor, change = 'added') {
  waitUntil(notifyTeam(eventId, actor, change).catch((e) => console.error('PSIPROD team notification failed:', e?.message)));
}

/**
 * Tells the devices of the team that an event is cancelled. The event may already be deleted.
 * @param {any} event cal_events row as it was @param {{ accountId?: number | null, name: string }} actor
 */
export function announceRemoval(event, { accountId = null, name }) {
  const shown = (['event', 'meeting'].includes(event.kind) || event.team) && !event.is_private && event.status !== 'cancelled' && event.source !== 'import';
  if (!shown || (!event.rrule && Date.parse(`${event.end_at.replace(' ', 'T')}Z`) < Date.now())) return;
  const run = async () => {
    const team = await rows(
      `SELECT a.id, c.timezone, m.language FROM mail_accounts a LEFT JOIN cal_settings c ON c.account_id = a.id LEFT JOIN mail_settings m ON m.account_id = a.id
        WHERE a.is_active AND a.id IS DISTINCT FROM $1 AND (cardinality($2::int[]) = 0 OR a.id = ANY($2) OR a.id = $3) AND EXISTS (SELECT 1 FROM push_devices d WHERE d.account_id = a.id)`,
      [accountId, event.people || [], event.account_id],
    );
    await Promise.all(
      team.map((a) => {
        const { label, when, day } = describe(event, 'cancelled', a.timezone || DEFAULT_TZ, mailLang(a.language || 'en'));
        return pushToMailbox(a.id, { title: label, body: [event.title, when, name].filter(Boolean).join('\n'), url: day, tag: `event-${event.id}`, channel: 'calendar' });
      }),
    );
  };
  waitUntil(run().catch((e) => console.error('PSIPROD team notification failed:', e?.message)));
}

/** @param {number} eventId @param {{ accountId?: number | null, name: string }} actor @param {'added' | 'changed' | 'done'} change */
async function notifyTeam(eventId, { accountId = null, name }, change) {
  // A change is a new notice (new id, so unseen again) in place of the one before. Past and imported events stay quiet.
  const added = await query(
    change === 'added'
      ? `INSERT INTO team_notices (event_id, actor_id, actor_name) SELECT e.id, $2, $3 FROM cal_events e WHERE e.id = $1 AND ${SHOWN} ON CONFLICT (event_id) DO NOTHING`
      : `INSERT INTO team_notices (event_id, actor_id, actor_name, kind) SELECT e.id, $2, $3, '${change === 'done' ? 'done' : 'changed'}' FROM cal_events e
          WHERE e.id = $1 AND ${SHOWN} AND e.source <> 'import' ${change === 'done' ? '' : `AND (e.rrule IS NOT NULL OR e.end_at > (now() AT TIME ZONE 'utc'))`}
         ON CONFLICT (event_id) DO UPDATE SET id = EXCLUDED.id, actor_id = EXCLUDED.actor_id, actor_name = EXCLUDED.actor_name, kind = EXCLUDED.kind, created_at = EXCLUDED.created_at`,
    [eventId, accountId, [...name].slice(0, 190).join('')],
  );
  if (!added.rowCount) return;
  await query(`DELETE FROM team_notices WHERE created_at < LOCALTIMESTAMP - INTERVAL '${KEEP_DAYS} days'`);
  const team = await rows(
    `SELECT id, email, display_name, role FROM mail_accounts a WHERE is_active AND id IS DISTINCT FROM $1
        AND EXISTS (SELECT 1 FROM cal_events e WHERE e.id = $2 AND (cardinality(e.people) = 0 OR a.id = ANY(e.people) OR a.id = e.account_id))
        AND (EXISTS (SELECT 1 FROM push_devices d WHERE d.account_id = a.id) OR EXISTS (SELECT 1 FROM mail_push_subscriptions s WHERE s.account_id = a.id))`,
    [accountId, eventId],
  );
  await Promise.all(
    team.map(async (/** @type {Account} */ a) => {
      const n = await latestNotice(a, undefined);
      if (n) await pushNewMail(a.id, { title: n.label, body: [n.title, n.note, n.when, n.by].filter(Boolean).join('\n'), url: n.url, tag: `event-${eventId}`, channel: 'calendar' });
    }),
  );
}

/**
 * Notices of an account, newest first.
 * @param {Account} me @param {number} [limit]
 */
export async function noticesOf(me, limit = 30) {
  const [list, seen, prefs, calendars, team] = await Promise.all([
    rows(
      `SELECT n.id, n.kind AS change, n.actor_id, n.actor_name, n.created_at, GREATEST(0, EXTRACT(EPOCH FROM LOCALTIMESTAMP - n.created_at))::int AS age, e.id AS event_id, e.title, e.kind, e.source, e.calendar_id, e.all_day, e.start_wall, e.end_wall, e.start_at, e.end_at, e.team, e.people,
              (SELECT string_agg(c.text, ', ' ORDER BY c.sort) FROM cal_checklist c WHERE c.event_id = e.id AND c.assignee_id = $1 AND NOT c.done) AS yours,
              EXISTS (SELECT 1 FROM cal_attendees t WHERE t.event_id = e.id AND t.email = $2) AS invited
         FROM team_notices n JOIN cal_events e ON e.id = n.event_id JOIN mail_accounts a ON a.id = $1
        WHERE n.actor_id IS DISTINCT FROM $1 AND n.created_at >= a.created_at AND ${SHOWN} AND ${FOR_ME(1)}
        ORDER BY n.id DESC LIMIT $3`,
      [me.id, me.email, limit],
    ),
    one('SELECT notice_id FROM team_notices_seen WHERE account_id = $1', [me.id]),
    one('SELECT (SELECT timezone FROM cal_settings WHERE account_id = $1) AS timezone, (SELECT language FROM mail_settings WHERE account_id = $1) AS language', [me.id]),
    calendarsOf(me),
    colleagues(),
  ]);
  const last = seen?.notice_id || 0;
  const tz = prefs?.timezone || DEFAULT_TZ;
  const lang = mailLang(prefs?.language || 'en');
  const readable = new Set(calendars.filter((k) => k.access !== 'freebusy').map((k) => k.id));
  const items = list.map((/** @type {any} */ n) => {
    const { label, when, day } = describe(n, n.change, tz, lang);
    return {
      id: n.id,
      change: n.change,
      kind: n.kind,
      label,
      title: n.title,
      note: n.yours ? `${TEXT[lang].yours} ${n.yours}` : '',
      by: team.get(n.actor_id)?.name || n.actor_name,
      when,
      age: n.age, // seconds
      created_at: n.created_at,
      unseen: n.id > last,
      // Colleagues who cannot open an event of a personal calendar go to its day instead.
      url: readable.has(n.calendar_id) || n.invited || n.team ? `/calendar?event=${n.event_id}` : day,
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
