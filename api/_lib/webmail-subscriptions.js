// @ts-check
/**
 * Newsletters and platforms that write to a mailbox.
 *
 *   GET  /api/mail/subscriptions   { items }    one line per sender, the most recent first
 *   POST /api/mail/subscriptions   { address, action: "unsubscribe" | "block" | "unblock" }
 *
 * Unsubscribing uses what the sender announced in its last message: the one-click request (RFC 8058), else an e-mail,
 * else its web page, which only the person can fill in: the answer is then { open: "https://…" }.
 */
import https from 'node:https';
import { one, query, rateLimit, rows } from './db.js';
import { fail, isEmail, jsonBody, sendJson, str } from './http.js';
import { calendarUrl, safeLookup } from './calendar-ics.js';
import { clip, deliver } from './webmail-messages.js';

const LISTED = `account_id = $1 AND direction = 'inbound' AND (unsub_url <> '' OR unsub_mail <> '' OR category <> '')`;

/** @param {number} accountId */
const listOf = (accountId) =>
  rows(
    `SELECT s.address, s.name, s.messages, s.last_at, s.category, s.url,
            CASE WHEN s.post THEN 'click' WHEN s.mail THEN 'mail' WHEN s.url <> '' THEN 'link' ELSE '' END AS how,
            u.created_at AS unsubscribed_at, COALESCE(r.is_spam, false) AS blocked
       FROM (
         SELECT DISTINCT ON (lower(from_address)) lower(from_address) AS address, from_name AS name, category, created_at AS last_at,
                unsub_url AS url, unsub_post AS post, unsub_mail <> '' AS mail, (COUNT(*) OVER (PARTITION BY lower(from_address)))::int AS messages
           FROM mail_messages WHERE ${LISTED} AND (folder <> 'spam' OR EXISTS (SELECT 1 FROM mail_spam_rules b WHERE b.account_id = $1 AND b.address = lower(from_address) AND b.personal))
          ORDER BY lower(from_address), created_at DESC, id DESC
       ) s
       LEFT JOIN mail_unsubscribed u ON u.account_id = $1 AND u.address = s.address
       LEFT JOIN mail_spam_rules r ON r.account_id = $1 AND r.address = s.address
      ORDER BY s.last_at DESC LIMIT 500`,
    [accountId],
  );

/** The one-click request. Public https addresses only, checked when connecting; a redirect is not followed. @param {string} link @returns {Promise<boolean>} */
function oneClick(link) {
  const url = calendarUrl(link, 2000);
  if (!url) return Promise.resolve(false);
  const body = 'List-Unsubscribe=One-Click';
  return new Promise((resolve) => {
    const req = https.request(url, { method: 'POST', lookup: safeLookup, timeout: 10_000, headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Content-Length': Buffer.byteLength(body), 'User-Agent': 'PSIPROD-Mail/1.0' } }, (res) => {
      res.destroy();
      resolve((res.statusCode || 0) >= 200 && (res.statusCode || 0) < 300);
    });
    const timer = setTimeout(() => req.destroy(), 12_000);
    req.on('timeout', () => req.destroy());
    req.on('close', () => (clearTimeout(timer), resolve(false)));
    req.on('error', () => resolve(false));
    req.end(body);
  });
}

/** @param {{ id: number, email: string, display_name: string }} account @param {string} mailto */
async function byMail(account, mailto) {
  const [address, search = ''] = mailto.replace(/^mailto:/i, '').split('?');
  /** @type {string} */
  let to;
  try {
    to = decodeURIComponent(address).trim().toLowerCase();
  } catch {
    return false;
  }
  if (!isEmail(to)) return false;
  const q = new URLSearchParams(search);
  await deliver(account, { to: [to], subject: clip(str(q.get('subject')).replace(/[\r\n]+/g, ' ').trim(), 300) || 'unsubscribe', text: clip(str(q.get('body')).trim(), 2000) || 'unsubscribe', html: '', inReplyTo: '' });
  return true;
}

/**
 * @param {import('node:http').IncomingMessage & { body?: unknown }} req @param {import('node:http').ServerResponse} res
 * @param {{ id: number, email: string, display_name: string }} account @param {string} method
 */
export async function subscriptionsRoute(req, res, account, method) {
  if (method === 'GET') return sendJson(res, 200, { items: await listOf(account.id) });
  if (method !== 'POST') fail(405, 'method_not_allowed');
  const input = await jsonBody(req);
  const address = str(input.address).trim().toLowerCase();
  const m = await one(`SELECT unsub_url, unsub_mail, unsub_post FROM mail_messages WHERE ${LISTED} AND lower(from_address) = $2 ORDER BY created_at DESC, id DESC LIMIT 1`, [account.id, address]);
  if (!m) fail(404, 'not_found');

  if (input.action === 'block') {
    // For this mailbox only: a colleague may want the same newsletter.
    await query('INSERT INTO mail_spam_rules (account_id, address, is_spam, personal) VALUES ($1, $2, true, true) ON CONFLICT (account_id, address) DO UPDATE SET is_spam = true, personal = true', [account.id, address]);
  } else if (input.action === 'unblock') {
    await query('DELETE FROM mail_spam_rules WHERE account_id = $1 AND address = $2 AND is_spam', [account.id, address]);
  } else if (input.action === 'unsubscribe') {
    if (!(await rateLimit('mail_unsubscribe', String(account.id), 60, 3600))) fail(429, 'too_many_requests');
    const done = (m.unsub_post && (await oneClick(m.unsub_url))) || (m.unsub_mail && (await byMail(account, m.unsub_mail)));
    if (!done) return m.unsub_url ? sendJson(res, 200, { open: m.unsub_url, items: await listOf(account.id) }) : fail(502, 'unsubscribe_failed');
    await query(`INSERT INTO mail_unsubscribed (account_id, address) VALUES ($1, $2) ON CONFLICT (account_id, address) DO UPDATE SET created_at = (now() AT TIME ZONE 'UTC')`, [account.id, address]);
  } else fail(422, 'validation', { fields: { action: 'invalid' } });
  return sendJson(res, 200, { ok: true, items: await listOf(account.id) });
}
