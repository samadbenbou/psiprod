// @ts-check
/**
 * New mail and team notices on the devices of a mailbox (push.js).
 * Browsers that subscribed before push_devices existed are still in mail_push_subscriptions. Their push is empty: the
 * service worker (frontend/public/mail-sw.js) asks this API for the sender and subject with the user's own session.
 */
import { one, query, rows } from './db.js';
import { pushToMailbox, sendWebPush } from './push.js';
import { latestNotice } from './team-notices.js';
import { fail, sendJson } from './http.js';
import { snoozeDue } from './webmail-messages.js';

/** Notify every device of an account, for a new mail or a team notice. @param {number} accountId @param {import('./push.js').Note} note @param {string} [section] see pushToMailbox */
export async function pushNewMail(accountId, note, section) {
  const old = await rows('SELECT id, endpoint FROM mail_push_subscriptions WHERE account_id = $1 ORDER BY id DESC LIMIT 20', [accountId]);
  await Promise.all([
    pushToMailbox(accountId, note, section),
    ...old.map(async (/** @type {{ id: number, endpoint: string }} */ s) => {
      try {
        if (!(await sendWebPush(s.endpoint))) await query('DELETE FROM mail_push_subscriptions WHERE id = $1', [s.id]);
      } catch (e) {
        console.error('PSIPROD mail push failed:', /** @type {Error} */ (e)?.message);
      }
    }),
  ]);
}

let lastRun = 0;

/** Announces the messages that come back after being put aside. Called at most once a minute, by the open mailboxes and the calendar's cron. */
export async function tellSnoozed() {
  if (Date.now() - lastRun < 60_000) return;
  lastRun = Date.now();
  for (const m of await snoozeDue()) await pushNewMail(m.account_id, { title: m.from_name || m.from_address, body: m.subject || '', url: '/mail', tag: `mail-${m.id}`, channel: 'mail' });
}

/**
 * GET /api/mail/push/latest    newest unread message, or `notice` when a colleague's event is newer; read by the service worker
 * @param {import('node:http').ServerResponse} res
 * @param {import('./calendar-store.js').Account} account @param {string[]} seg @param {string} method
 */
export async function pushLatestRoute(res, account, seg, method) {
  if (method !== 'GET' || seg[2] !== 'latest') fail(404, 'not_found');
  const item = await one(
    `SELECT id, from_address, from_name, subject, created_at FROM mail_messages
      WHERE account_id = $1 AND direction = 'inbound' AND folder = 'inbox' AND is_deleted = false AND is_archived = false AND is_read = false AND (snoozed_until IS NULL OR snoozed_until <= (now() AT TIME ZONE 'UTC'))
      ORDER BY id DESC LIMIT 1`,
    [account.id],
  );
  return sendJson(res, 200, { item, notice: await latestNotice(account, item?.created_at) });
}
