// @ts-check
/**
 * Webmail messages: folders, list (filters, search, pages, conversations), actions on one or many messages,
 * drafts, sending and scheduled sending. Every query is scoped to the signed-in account.
 *
 *   GET    /api/mail/messages                 ?folder= &folder_id= &filter=all|unread|read|starred &sort=desc|asc &page=
 *                                             &q= &from= &to= &subject= &after= &before= &has_attachment=1 &threads=1
 *   GET    /api/mail/messages/<id>[?thread=1] full message, or every message of its conversation
 *   PATCH  /api/mail/messages/<id>            { is_read, is_starred }
 *   POST   /api/mail/messages/actions         { ids, action, folder_id? }
 *   /api/mail/folders[/<id>]                  custom folders
 *   POST   /api/mail/drafts                   create or update a draft
 *   POST   /api/mail/drafts/<id>/files        { name, mime, data, file? }: attaches a file, or adds the next part of `file`
 *   DELETE /api/mail/drafts/<id>/files/<file>
 *   POST   /api/mail/send                     send now, or later with scheduled_at (kept by Resend, up to 30 days)
 *   POST   /api/mail/scheduled/<id>/cancel    stop a scheduled message and put it back in the drafts
 *   POST   /api/mail/scheduled/<id>/reschedule { scheduled_at }
 */
import { findCode } from './mail-codes.js';
import { one, query, rateLimit, rows, scalar } from './db.js';
import { fail, isEmail, jsonBody, queryOf, sendJson, str } from './http.js';

export const MAX_BODY = 2_000_000; // characters kept from an email body
const MAX_RECIPIENTS = 5;
const PAGE_SIZE = 50;
const MAX_FOLDERS = 50;
const SCHEDULE_MAX = 30 * 24 * 3600_000; // Resend keeps scheduled messages for at most 30 days
const FOLDERS = ['inbox', 'sent', 'drafts', 'trash', 'starred', 'archive', 'spam', 'scheduled', 'snoozed', 'custom'];
const RESEND = 'https://api.resend.com/emails';

export const clip = (/** @type {string} */ s, /** @type {number} */ n) => (s.length <= n ? s : [...s].slice(0, n).join(''));
const like = (/** @type {string} */ s) => `%${s.replace(/[\\%_]/g, '\\$&')}%`;

/**
 * Any of "Name <a@b>", "a@b, c@d", ["Name <a@b>"], [{ address: "a@b" }] -> ["a@b", "c@d"] (lowercase).
 * @param {unknown} v
 * @returns {string[]}
 */
export function addressList(v) {
  /** @type {string[]} */
  const out = [];
  /** @param {unknown} item */
  const push = (item) => {
    if (item === undefined || item === null) return;
    if (Array.isArray(item)) {
      item.forEach(push);
      return;
    }
    if (typeof item === 'object') {
      const obj = /** @type {Record<string, unknown>} */ (item);
      const s = str(obj.address || obj.email || obj.value || '');
      if (s) push(s);
      return;
    }
    for (const part of String(item).split(/[,;]/)) {
      const m = part.match(/<([^<>\s]+@[^<>\s]+)>/);
      const a = (m ? m[1] : part).trim().toLowerCase();
      if (a && a.includes('@') && a.length <= 320) out.push(a);
    }
  };
  push(v);
  return [...new Set(out)];
}

/** Plain-text version of an HTML email (used for previews and text-only clients). */
export function htmlToText(/** @type {string} */ html) {
  const char = (/** @type {number} */ n) => (n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '');
  return html
    .replace(/<(script|style|head)[\s\S]*?<\/\1>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|tr|li|h[1-6]|table|blockquote)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => char(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => char(Number(d)))
    .replace(/&amp;/gi, '&')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/* ============================================================ list */

const UTC_NOW = `(now() AT TIME ZONE 'UTC')`;
/** Longest time a message can be put aside. */
const SNOOZE_MAX = 366 * 24 * 3600_000;

/** SQL condition for a folder tab (always combined with `account_id = $1`). */
function folderWhere(/** @type {string} */ folder) {
  switch (folder) {
    case 'trash':
      return `(folder = 'trash' OR is_deleted = true)`;
    case 'starred':
      return `is_starred = true AND is_deleted = false AND folder NOT IN ('trash', 'spam')`;
    case 'archive':
      return `folder = 'inbox' AND is_archived = true AND is_deleted = false`;
    case 'sent':
    case 'drafts':
    case 'spam':
    case 'scheduled':
      return `folder = '${folder}' AND is_deleted = false`;
    case 'snoozed':
      return `folder = 'inbox' AND is_deleted = false AND is_archived = false AND snoozed_until > ${UTC_NOW}`;
    default:
      return `folder = 'inbox' AND is_deleted = false AND is_archived = false AND (snoozed_until IS NULL OR snoozed_until <= ${UTC_NOW})`;
  }
}

/** Conversation of a message: the subject without "Re:" / "Fwd:" + the other person's address. */
const THREAD_KEY = `CASE WHEN btrim(COALESCE(subject, '')) = '' THEN 'id:' || id
  ELSE lower(btrim(regexp_replace(subject, '^(\\s*(re|fwd?|tr|rép|رد)\\s*:\\s*)+', '', 'i'))) || '|' ||
       lower(CASE direction WHEN 'inbound' THEN from_address ELSE btrim(split_part(to_addresses, ',', 1)) END) END`;

/** Name of the sender: the saved contact first, then the name written in the message. */
const FROM_NAME = `COALESCE(NULLIF((SELECT c.name FROM mail_contacts c WHERE c.account_id = mail_messages.account_id AND c.email = lower(mail_messages.from_address)), ''), from_name) AS from_name`;

const LIST_COLS = `id, direction, from_address, ${FROM_NAME}, to_addresses, cc_addresses, subject, is_read, is_starred, folder, folder_id, created_at, scheduled_send_at, snoozed_until, send_error,
  regexp_replace(LEFT(COALESCE(body_text, ''), 300), '\\s+', ' ', 'g') AS preview,
  EXISTS (SELECT 1 FROM mail_attachments a WHERE a.message_id = mail_messages.id) AS has_attachments`;

/** Badges of the sidebar. @param {number} accountId */
async function folderCounts(accountId) {
  const c = await one(
    `SELECT COUNT(*) FILTER (WHERE ${folderWhere('inbox')} AND is_read = false)::int AS inbox,
            COUNT(*) FILTER (WHERE ${folderWhere('inbox')} AND is_read = false AND category = 'promotions')::int AS promotions,
            COUNT(*) FILTER (WHERE ${folderWhere('inbox')} AND is_read = false AND category = 'social')::int AS social,
            COUNT(*) FILTER (WHERE ${folderWhere('spam')} AND is_read = false)::int AS spam,
            COUNT(*) FILTER (WHERE ${folderWhere('drafts')})::int AS drafts,
            COUNT(*) FILTER (WHERE ${folderWhere('scheduled')})::int AS scheduled,
            COUNT(*) FILTER (WHERE ${folderWhere('snoozed')})::int AS snoozed
       FROM mail_messages WHERE account_id = $1`,
    [accountId],
  );
  const folders = await rows(
    `SELECT f.id, f.name, (SELECT COUNT(*) FROM mail_messages m WHERE m.folder_id = f.id AND m.folder = 'custom' AND m.is_deleted = false AND m.is_read = false)::int AS unread
       FROM mail_folders f WHERE f.account_id = $1 ORDER BY lower(f.name)`,
    [accountId],
  );
  return { counts: c, folders };
}

/** Condition of the messages a list request asks for: folder, filter and search. @param {Record<string, any>} qs @param {number} accountId */
function listWhere(qs, accountId) {
  const text = (/** @type {string} */ k) => clip(str(qs[k]).trim(), 120);
  const folder = FOLDERS.includes(str(qs.folder)) ? str(qs.folder) : 'inbox';
  /** @type {unknown[]} */
  const params = [accountId];
  const p = (/** @type {unknown} */ v) => `$${params.push(v)}`;
  const where = ['account_id = $1'];
  if (folder === 'custom') where.push(`folder = 'custom' AND is_deleted = false AND folder_id = ${p(Number(qs.folder_id) || 0)}`);
  else where.push(folderWhere(folder));

  if (folder === 'inbox' && qs.category !== undefined) where.push(`category = ${p(qs.category === 'primary' ? '' : str(qs.category))}`);

  const filter = str(qs.filter);
  if (filter === 'unread') where.push('is_read = false');
  if (filter === 'read') where.push('is_read = true');
  if (filter === 'starred') where.push('is_starred = true');

  if (text('q')) {
    const v = p(like(text('q')));
    where.push(`(${['subject', 'from_address', 'from_name', 'to_addresses', 'cc_addresses', 'body_text'].map((c) => `COALESCE(${c}, '') ILIKE ${v}`).join(' OR ')})`);
  }
  if (text('from')) where.push(`(from_address || ' ' || from_name) ILIKE ${p(like(text('from')))}`);
  if (text('to')) {
    const v = p(like(text('to')));
    where.push(`(to_addresses ILIKE ${v} OR cc_addresses ILIKE ${v})`);
  }
  if (text('subject')) where.push(`COALESCE(subject, '') ILIKE ${p(like(text('subject')))}`);
  const isDay = (/** @type {string} */ d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d)) && new Date(d).toISOString().startsWith(d);
  if (isDay(text('after'))) where.push(`created_at >= ${p(text('after'))}::date`);
  if (isDay(text('before'))) where.push(`created_at < ${p(text('before'))}::date + 1`);
  if (qs.has_attachment === '1') where.push('EXISTS (SELECT 1 FROM mail_attachments a WHERE a.message_id = mail_messages.id)');

  return { folder, cond: where.join(' AND '), params };
}

/** @param {import('node:http').IncomingMessage} req @param {import('node:http').ServerResponse} res @param {{ id: number }} account */
async function listMessages(req, res, account) {
  await settleScheduled(account.id);
  const qs = queryOf(req);
  const { folder, cond, params } = listWhere(qs, account.id);
  const threads = qs.threads === '1' && folder !== 'drafts' && folder !== 'scheduled';
  const total = Number(await scalar(`SELECT COUNT(${threads ? `DISTINCT ${THREAD_KEY}` : '*'}) FROM mail_messages WHERE ${cond}`, params));
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(pages, Math.max(1, Math.floor(Number(qs.page)) || 1));
  const dir = qs.sort === 'asc' ? 'ASC' : 'DESC';
  // What was put aside comes back at the top.
  const order = folder === 'scheduled' ? `scheduled_send_at ${dir === 'DESC' ? 'ASC' : 'DESC'}, id` : folder === 'snoozed' ? 'snoozed_until, id' : `${folder === 'inbox' ? 'GREATEST(created_at, snoozed_until)' : 'created_at'} ${dir}, id ${dir}`;
  const tail = `ORDER BY ${order} LIMIT ${PAGE_SIZE} OFFSET ${(page - 1) * PAGE_SIZE}`;
  const messages = threads
    ? await rows(
        `SELECT * FROM (
           SELECT ${LIST_COLS},
                  ROW_NUMBER() OVER (PARTITION BY ${THREAD_KEY} ORDER BY created_at DESC, id DESC) AS rn,
                  (COUNT(*) OVER (PARTITION BY ${THREAD_KEY}))::int AS thread_count,
                  BOOL_OR(NOT is_read) OVER (PARTITION BY ${THREAD_KEY}) AS thread_unread,
                  ARRAY_AGG(id) OVER (PARTITION BY ${THREAD_KEY}) AS thread_ids
             FROM mail_messages WHERE ${cond}
         ) t WHERE rn = 1 ${tail}`,
        params,
      )
    : await rows(`SELECT ${LIST_COLS} FROM mail_messages WHERE ${cond} ${tail}`, params);
  // First file of each message, shown under its text.
  const files = await rows(`SELECT message_id, (ARRAY_AGG(filename ORDER BY id))[1] AS name, (ARRAY_AGG(mime_type ORDER BY id))[1] AS type, COUNT(*)::int AS count FROM mail_attachments WHERE message_id = ANY($1::int[]) GROUP BY message_id`, [messages.map((m) => m.id)]);
  // Sign-in codes, copied from the list. Not for spam: such a code can be a trap.
  const texts = folder === 'spam' ? [] : await rows(`SELECT id, COALESCE(subject, '') AS subject, LEFT(body_text, 4000) AS text FROM mail_messages WHERE id = ANY($1::int[]) AND direction = 'inbound' AND body_text <> ''`, [messages.map((m) => m.id)]);
  const codes = new Map(texts.map((x) => [x.id, findCode(x.subject, x.text)]));
  for (const m of messages) {
    m.file = files.find((/** @type {any} */ x) => x.message_id === m.id) || null;
    m.code = codes.get(m.id) || null;
  }
  return sendJson(res, 200, { folder, messages, total, page, pages, latest: qs.category === 'primary' ? await latestOfTabs(account.id) : [], ...(await folderCounts(account.id)) });
}

/** Newest message of Promotions and of Social, for their lines above the primary messages. @param {number} accountId */
const latestOfTabs = (accountId) =>
  rows(
    `SELECT DISTINCT ON (category) category, from_address, ${FROM_NAME}, subject FROM mail_messages
      WHERE account_id = $1 AND ${folderWhere('inbox')} AND category IN ('promotions', 'social') ORDER BY category, created_at DESC, id DESC`,
    [accountId],
  );

const FULL_COLS = `id, direction, from_address, ${FROM_NAME}, to_addresses, cc_addresses, bcc_addresses, subject, body_html, body_text, is_read, is_starred, is_deleted, is_spam,
  folder, folder_id, category, (unsub_url <> '' OR unsub_mail <> '') AS can_unsubscribe, message_id, in_reply_to, resend_id, created_at, scheduled_send_at, snoozed_until, muted, send_error`;

/**
 * @param {import('node:http').IncomingMessage & { body?: unknown }} req @param {import('node:http').ServerResponse} res
 * @param {{ id: number }} account @param {string[]} seg @param {string} method
 */
export async function messagesRoute(req, res, account, seg, method) {
  if (method === 'GET' && !seg[2]) return listMessages(req, res, account);
  // "Select all": every message of the list, on all its pages. The action then names them, so one that arrives meanwhile is left alone.
  if (method === 'GET' && seg[2] === 'ids') {
    const { cond, params } = listWhere(queryOf(req), account.id);
    return sendJson(res, 200, { ids: (await rows(`SELECT id FROM mail_messages WHERE ${cond} ORDER BY id DESC LIMIT 20000`, params)).map((r) => r.id) });
  }
  if (method === 'POST' && seg[2] === 'actions') {
    const input = await jsonBody(req);
    const ids = [...new Set((Array.isArray(input.ids) ? input.ids : []).map(Number))].filter((n) => Number.isSafeInteger(n) && n > 0).slice(0, 500);
    if (!ids.length) fail(422, 'validation', { fields: { ids: 'required' } });
    const changed = await applyAction(account.id, ids, str(input.action), Number(input.folder_id) || 0, input.until);
    return sendJson(res, 200, { ok: true, changed, ...(await folderCounts(account.id)) });
  }
  if (!/^\d{1,9}$/.test(seg[2] || '')) fail(404, 'not_found');
  const id = Number(seg[2]);

  if (method === 'GET') {
    const email = await one(`SELECT ${FULL_COLS}, ${THREAD_KEY} AS thread_key FROM mail_messages WHERE id = $1 AND account_id = $2`, [id, account.id]);
    if (!email) fail(404, 'not_found');
    // The conversation adds the sent and received messages of the same thread, except the trash, spam and unsent ones.
    const thread =
      queryOf(req).thread === '1' && !['drafts', 'scheduled'].includes(email.folder)
        ? await rows(
            `SELECT * FROM (SELECT ${FULL_COLS} FROM mail_messages
               WHERE account_id = $1 AND ${THREAD_KEY} = $2 AND (id = $3 OR (is_deleted = false AND folder IN ('inbox', 'sent', 'custom')))
               ORDER BY created_at DESC, id DESC LIMIT 50) t ORDER BY created_at, id`,
            [account.id, email.thread_key, id],
          )
        : [email];
    const files = await rows(`SELECT id, message_id, filename, mime_type, size_bytes, (provider_id <> '' OR data IS NOT NULL OR EXISTS (SELECT 1 FROM mail_messages m WHERE m.id = mail_attachments.message_id AND m.direction = 'outbound' AND m.resend_id IS NOT NULL)) AS available FROM mail_attachments WHERE message_id = ANY($1::int[]) ORDER BY id`, [thread.map((/** @type {any} */ m) => m.id)]);
    const full = (/** @type {any} */ m) => ({ ...m, thread_key: undefined, attachments: files.filter((/** @type {any} */ f) => f.message_id === m.id) });
    return sendJson(res, 200, { email: full(email), thread: thread.map(full) });
  }

  if (method === 'PATCH') {
    const input = await jsonBody(req);
    if (input.is_read !== undefined) await query('UPDATE mail_messages SET is_read = $3 WHERE id = $1 AND account_id = $2', [id, account.id, !!input.is_read]);
    if (input.is_starred !== undefined) await query('UPDATE mail_messages SET is_starred = $3 WHERE id = $1 AND account_id = $2', [id, account.id, !!input.is_starred]);
    const item = await one('SELECT id, is_read, is_starred, folder FROM mail_messages WHERE id = $1 AND account_id = $2', [id, account.id]);
    if (!item) fail(404, 'not_found');
    return sendJson(res, 200, { ok: true, item });
  }
  fail(405, 'method_not_allowed');
}

/** @param {number} accountId @param {number[]} ids @param {string} action @param {number} folderId @param {unknown} [until] */
async function applyAction(accountId, ids, action, folderId, until) {
  const mine = 'account_id = $1 AND id = ANY($2::int[])';
  const run = async (/** @type {string} */ sql, /** @type {unknown[]} */ extra = []) => (await query(sql, [accountId, ids, ...extra])).rowCount || 0;
  if (action === 'read' || action === 'unread') return run(`UPDATE mail_messages SET is_read = $3 WHERE ${mine}`, [action === 'read']);
  if (action === 'star' || action === 'unstar') return run(`UPDATE mail_messages SET is_starred = $3 WHERE ${mine}`, [action === 'star']);

  if (action === 'snooze') {
    const at = new Date(str(until)).getTime();
    if (!(at > Date.now()) || at > Date.now() + SNOOZE_MAX) fail(422, 'validation', { fields: { until: 'invalid' } });
    // Unread, so that it is seen when it comes back.
    return run(`UPDATE mail_messages SET snoozed_until = $3, snooze_told = false, is_read = false WHERE ${mine} AND direction = 'inbound' AND ${folderWhere('inbox')}`, [new Date(at).toISOString().slice(0, 19)]);
  }
  if (action === 'mute') return run(`UPDATE mail_messages SET muted = true, is_archived = (is_archived OR direction = 'inbound'), snoozed_until = NULL, snooze_told = true WHERE ${mine} AND folder IN ('inbox', 'sent', 'custom')`);
  if (action === 'unmute') return run(`UPDATE mail_messages SET muted = false WHERE ${mine}`);
  // Any other action puts the message somewhere: it is no longer waiting. Back in the inbox, its answers come there too.
  await run(`UPDATE mail_messages SET snoozed_until = NULL, snooze_told = true${action === 'inbox' ? ', muted = false' : ''} WHERE ${mine} AND (snoozed_until IS NOT NULL OR muted)`);

  if (action === 'trash') {
    // A scheduled message must be stopped at the mail service first, otherwise it would still be sent.
    for (const m of await rows(`SELECT id, resend_id FROM mail_messages WHERE ${mine} AND folder = 'scheduled'`, [accountId, ids])) await stopScheduled(accountId, m);
    return run(`UPDATE mail_messages SET folder = 'trash', is_deleted = true WHERE ${mine}`);
  }
  // Only what is already in the trash can be deleted for good.
  if (action === 'delete') return run(`DELETE FROM mail_messages WHERE ${mine} AND ${folderWhere('trash')}`);

  // Where a message belongs: received, sent, or never sent (draft).
  const home = `CASE WHEN direction = 'inbound' THEN 'inbox' WHEN resend_id IS NOT NULL THEN 'sent' ELSE 'drafts' END`;
  const settled = `${mine} AND folder NOT IN ('drafts', 'scheduled')`;
  if (action === 'restore') return run(`UPDATE mail_messages SET folder = ${home}, is_deleted = false, is_archived = false, is_spam = false, folder_id = NULL WHERE ${mine} AND ${folderWhere('trash')}`);
  if (action === 'inbox') return run(`UPDATE mail_messages SET folder = ${home}, is_deleted = false, is_archived = false, is_spam = false, folder_id = NULL WHERE ${settled}`);
  if (action === 'archive') return run(`UPDATE mail_messages SET folder = 'inbox', is_archived = true, is_deleted = false, is_spam = false, folder_id = NULL WHERE ${settled} AND direction = 'inbound'`);
  if (action === 'spam' || action === 'not_spam') {
    const spam = action === 'spam';
    // Remember the senders, so that their next messages go to the right place.
    await query(
      `INSERT INTO mail_spam_rules (account_id, address, is_spam)
       SELECT DISTINCT account_id, lower(from_address), $3::boolean FROM mail_messages WHERE ${mine} AND direction = 'inbound'
       ON CONFLICT (account_id, address) DO UPDATE SET is_spam = EXCLUDED.is_spam, personal = false`,
      [accountId, ids, spam],
    );
    return run(`UPDATE mail_messages SET folder = $3, is_spam = $4, is_archived = false, is_deleted = false, folder_id = NULL WHERE ${mine} AND direction = 'inbound'`, [spam ? 'spam' : 'inbox', spam]);
  }
  if (action === 'primary' || action === 'promotions' || action === 'social') {
    // Remember the senders, and move their other messages with these ones.
    const category = action === 'primary' ? '' : action;
    const senders = (await rows(`SELECT DISTINCT lower(from_address) AS a FROM mail_messages WHERE ${mine} AND direction = 'inbound'`, [accountId, ids])).map((r) => r.a);
    await query('INSERT INTO mail_category_rules (account_id, address, category) SELECT $1, unnest($2::text[]), $3 ON CONFLICT (account_id, address) DO UPDATE SET category = EXCLUDED.category', [accountId, senders, category]);
    return (await query(`UPDATE mail_messages SET category = $3 WHERE account_id = $1 AND direction = 'inbound' AND lower(from_address) = ANY($2::text[])`, [accountId, senders, category])).rowCount || 0;
  }
  if (action === 'move') {
    if (!(await one('SELECT id FROM mail_folders WHERE id = $1 AND account_id = $2', [folderId, accountId]))) fail(404, 'folder_not_found');
    return run(`UPDATE mail_messages SET folder = 'custom', folder_id = $3, is_archived = false, is_deleted = false, is_spam = false WHERE ${settled}`, [folderId]);
  }
  return fail(422, 'validation', { fields: { action: 'invalid' } });
}

/** An answer in a muted conversation skips the inbox. @param {number} accountId @param {number} id @returns {Promise<boolean>} */
export async function silenced(accountId, id) {
  const m = await one(`SELECT ${THREAD_KEY} AS k FROM mail_messages WHERE id = $1`, [id]);
  if (!(await one(`SELECT id FROM mail_messages WHERE account_id = $1 AND muted AND ${THREAD_KEY} = $2 LIMIT 1`, [accountId, m.k]))) return false;
  await query('UPDATE mail_messages SET is_archived = true, muted = true WHERE id = $1', [id]);
  return true;
}

/** Messages whose time has come: each is returned once. @returns {Promise<Array<{ id: number, account_id: number, from_address: string, from_name: string, subject: string | null }>>} */
export const snoozeDue = () =>
  rows(`UPDATE mail_messages SET snooze_told = true, is_read = false WHERE NOT snooze_told AND snoozed_until <= ${UTC_NOW} RETURNING id, account_id, from_address, from_name, subject`, []);

/* ============================================================ custom folders */

/**
 * @param {import('node:http').IncomingMessage & { body?: unknown }} req @param {import('node:http').ServerResponse} res
 * @param {{ id: number }} account @param {string[]} seg @param {string} method
 */
export async function foldersRoute(req, res, account, seg, method) {
  const id = /^\d{1,9}$/.test(seg[2] || '') ? Number(seg[2]) : null;
  if (method === 'GET' && id === null) return sendJson(res, 200, await folderCounts(account.id));
  if (method === 'DELETE' && id !== null) {
    if (!(await one('SELECT id FROM mail_folders WHERE id = $1 AND account_id = $2', [id, account.id]))) fail(404, 'not_found');
    // The messages are kept: they go back to the inbox or to the sent messages.
    await query(`UPDATE mail_messages SET folder = CASE WHEN direction = 'inbound' THEN 'inbox' ELSE 'sent' END, folder_id = NULL WHERE account_id = $1 AND folder_id = $2 AND folder = 'custom'`, [account.id, id]);
    await query('DELETE FROM mail_folders WHERE id = $1 AND account_id = $2', [id, account.id]);
    return sendJson(res, 200, await folderCounts(account.id));
  }
  if (!((method === 'POST' && id === null) || (method === 'PATCH' && id !== null))) fail(405, 'method_not_allowed');
  const name = clip(str((await jsonBody(req)).name).trim(), 60);
  if (!name) fail(422, 'validation', { fields: { name: 'required' } });
  const taken = await one('SELECT id FROM mail_folders WHERE account_id = $1 AND lower(name) = lower($2)', [account.id, name]);
  if (taken && taken.id !== id) fail(409, 'folder_exists');
  if (id === null) {
    if (Number(await scalar('SELECT COUNT(*) FROM mail_folders WHERE account_id = $1', [account.id])) >= MAX_FOLDERS) fail(422, 'too_many_folders');
    await query('INSERT INTO mail_folders (account_id, name) VALUES ($1, $2)', [account.id, name]);
  } else {
    await query('UPDATE mail_folders SET name = $3 WHERE id = $2 AND account_id = $1', [account.id, id, name]);
  }
  return sendJson(res, id === null ? 201 : 200, await folderCounts(account.id));
}

/* ============================================================ drafts */

/** @param {import('node:http').IncomingMessage & { body?: unknown }} req @param {import('node:http').ServerResponse} res @param {{ id: number, email: string }} account @param {string[]} seg @param {string} method */
export async function draftsRoute(req, res, account, seg, method) {
  if (seg[3] === 'files') return draftFilesRoute(req, res, account, seg, method);
  if (method !== 'POST') fail(405, 'method_not_allowed');
  const input = await jsonBody(req);
  const html = clip(str(input.html), MAX_BODY);
  const values = [
    account.id,
    clip(str(input.to).trim(), 4000),
    clip(str(input.cc).trim(), 4000),
    clip(str(input.bcc).trim(), 4000),
    clip(str(input.subject).trim(), 500),
    htmlToText(html),
    html,
    clip(str(input.in_reply_to).trim(), 500) || null,
  ];
  const id = Number(input.id) || 0;
  let row = id
    ? await one(
        `UPDATE mail_messages SET to_addresses = $2, cc_addresses = $3, bcc_addresses = $4, subject = $5, body_text = $6, body_html = $7, in_reply_to = $8, created_at = LOCALTIMESTAMP(0)
          WHERE account_id = $1 AND id = $9 AND folder = 'drafts' RETURNING id`,
        [...values, id],
      )
    : null;
  row ||= await one(
    `INSERT INTO mail_messages (account_id, to_addresses, cc_addresses, bcc_addresses, subject, body_text, body_html, in_reply_to, direction, from_address, is_read, folder)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'outbound', $9, true, 'drafts') RETURNING id`,
    [...values, account.email],
  );
  return sendJson(res, 200, { ok: true, id: row.id });
}

const MAX_FILES = 10;
/** Of all the files of a message: with their encoding, Resend takes 40 MB. */
const MAX_FILES_SIZE = 25_000_000;

/**
 * Files of a draft, sent in parts because Vercel takes at most 4.5 MB per request.
 * @param {import('node:http').IncomingMessage & { body?: unknown }} req @param {import('node:http').ServerResponse} res
 * @param {{ id: number }} account @param {string[]} seg @param {string} method
 */
async function draftFilesRoute(req, res, account, seg, method) {
  const num = (/** @type {unknown} */ v) => (/^\d{1,9}$/.test(str(v)) ? Number(v) : 0);
  const draft = await one(`SELECT id FROM mail_messages WHERE id = $1 AND account_id = $2 AND folder = 'drafts'`, [num(seg[2]), account.id]);
  if (!draft) fail(404, 'not_found');
  if (method === 'DELETE' && num(seg[4])) {
    await query('DELETE FROM mail_attachments WHERE id = $1 AND message_id = $2', [num(seg[4]), draft.id]);
    return sendJson(res, 200, { ok: true });
  }
  if (method !== 'POST' || seg[4]) fail(405, 'method_not_allowed');
  if (!(await rateLimit('mail_file', String(account.id), 400, 3600))) fail(429, 'too_many_requests');
  const input = await jsonBody(req);
  const b64 = str(input.data);
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(b64)) fail(422, 'file_unreadable');
  const data = Buffer.from(b64, 'base64');
  const kept = await one('SELECT COUNT(*)::int AS files, COALESCE(SUM(size_bytes), 0)::int AS size FROM mail_attachments WHERE message_id = $1', [draft.id]);
  if (kept.size + data.length > MAX_FILES_SIZE) fail(413, 'files_too_large');
  if (input.file === undefined && kept.files >= MAX_FILES) fail(422, 'too_many_files');
  const mime = str(input.mime).toLowerCase();
  const file =
    input.file === undefined
      ? await one('INSERT INTO mail_attachments (message_id, filename, mime_type, size_bytes, data) VALUES ($1, $2, $3, $4, $5) RETURNING id, filename, mime_type, size_bytes', [
          draft.id,
          clip(str(input.name).replace(/[\\/\u0000-\u001f]/g, ' ').trim(), 200) || 'file',
          /^[a-z0-9.+-]+\/[a-z0-9.+-]{1,100}$/.test(mime) ? mime : 'application/octet-stream',
          data.length,
          data,
        ])
      : await one('UPDATE mail_attachments SET data = data || $3, size_bytes = size_bytes + $4 WHERE id = $1 AND message_id = $2 AND data IS NOT NULL RETURNING id, filename, mime_type, size_bytes', [num(input.file), draft.id, data, data.length]);
  if (!file) fail(404, 'not_found');
  return sendJson(res, 201, { file: { ...file, available: true } });
}

/* ============================================================ sending */

/** Sender shown to recipients; without a name only the address is used. */
function fromHeader(/** @type {{ email: string, display_name: string }} */ account) {
  const name = (account.display_name || '').replace(/["<>\\\r\n]/g, '').trim().slice(0, 120);
  if (!name) return account.email;
  return /^[\p{L}\p{N} .'&-]+$/u.test(name) ? `${name} <${account.email}>` : `"${name}" <${account.email}>`;
}

/**
 * Call Resend. Throws send_failed with a readable message, or needs_full_access when the key may only send.
 * @param {string} method @param {string} path @param {unknown} [body] @param {number} [timeout]
 */
async function resend(method, path, body, timeout = 20_000) {
  const apiKey = (process.env.RESEND_API_KEY || '').trim();
  if (!apiKey) fail(503, 'mail_not_configured');
  /** @type {Response} */
  let r;
  try {
    r = await fetch(`${RESEND}${path}`, {
      method,
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(timeout),
    });
  } catch (e) {
    console.error('PSIPROD Resend request failed:', e);
    return fail(502, 'send_failed', { message: 'Could not reach the mail service. Try again in a moment.' });
  }
  const data = /** @type {any} */ (await r.json().catch(() => ({})));
  if (r.ok) return data;
  console.error('PSIPROD Resend error:', r.status, data);
  if (path && (r.status === 401 || r.status === 403)) fail(503, 'needs_full_access');
  return fail(502, 'send_failed', { message: clip(str(data?.message || data?.error || `HTTP ${r.status}`), 300) });
}

/** Delivery time chosen by the user, as a Date. */
function scheduleTime(/** @type {unknown} */ v) {
  const s = str(v);
  const at = new Date(s);
  if (!/(Z|[+-]\d\d:\d\d)$/.test(s) || Number.isNaN(at.getTime())) fail(422, 'validation', { fields: { scheduled_at: 'invalid' } });
  if (at.getTime() < Date.now() + 60_000) fail(422, 'schedule_too_soon');
  if (at.getTime() > Date.now() + SCHEDULE_MAX) fail(422, 'schedule_too_far');
  return at;
}
const utc = (/** @type {Date} */ d) => d.toISOString().slice(0, 19).replace('T', ' ');

/**
 * Body: { to, cc?, bcc?, subject, html?, text?, in_reply_to?, scheduled_at?, draft_id? }.
 * @param {import('node:http').IncomingMessage & { body?: unknown }} req @param {import('node:http').ServerResponse} res
 * @param {{ id: number, email: string, display_name: string }} account
 */
export async function sendRoute(req, res, account) {
  const input = await jsonBody(req);
  const to = addressList(input.to);
  const cc = addressList(input.cc);
  const bcc = addressList(input.bcc);
  /** @type {Record<string, string>} */
  const fields = {};
  const bad = (/** @type {string[]} */ l) => l.length > MAX_RECIPIENTS || l.some((r) => !isEmail(r));
  if (!to.length || bad(to)) fields.to = 'invalid';
  if (bad(cc)) fields.cc = 'invalid';
  if (bad(bcc)) fields.bcc = 'invalid';
  const subject = clip(str(input.subject).trim(), 500);
  if (!subject) fields.subject = 'invalid';
  const html = clip(str(input.html), MAX_BODY);
  const text = clip(str(input.text), MAX_BODY) || htmlToText(html);
  const draftId = Number(input.draft_id) || 0;
  const files = draftId ? await rows(`SELECT a.id, a.filename, a.mime_type, a.data FROM mail_attachments a JOIN mail_messages m ON m.id = a.message_id WHERE m.id = $1 AND m.account_id = $2 AND m.folder = 'drafts' AND a.data IS NOT NULL ORDER BY a.id`, [draftId, account.id]) : [];
  if (!text && !files.length && !/<img\b/i.test(html)) fields.text = 'invalid';
  if (Object.keys(fields).length) fail(422, 'validation', { fields });
  const at = input.scheduled_at ? scheduleTime(input.scheduled_at) : null;

  const always = str(await scalar('SELECT always_bcc FROM mail_settings WHERE account_id = $1', [account.id]));
  if (always && ![...to, ...cc, ...bcc].includes(always)) bcc.push(always);
  const inReplyTo = clip(str(input.in_reply_to).replace(/[\r\n]/g, '').trim(), 500);
  const sent = await deliver(account, { to, cc, bcc, subject, text, html, inReplyTo, at, files });
  if (draftId) await query(`DELETE FROM mail_messages WHERE id = $1 AND account_id = $2 AND folder = 'drafts'`, [draftId, account.id]);
  return sendJson(res, 201, { ok: true, id: sent.id, provider_id: sent.resendId, scheduled_at: at ? at.toISOString() : null });
}

/**
 * Sends a message whose fields are already checked, and keeps it in the Sent (or Scheduled) folder of the mailbox.
 * @param {{ id: number, email: string, display_name: string }} account
 * @param {{ to: string[], cc?: string[], bcc?: string[], subject: string, text: string, html: string, inReplyTo: string, at?: Date | null, files?: { id: number, filename: string, mime_type: string, data: Buffer }[] }} m
 *   files: those of the draft it was written in; they follow the message
 */
export async function deliver(account, { to, cc = [], bcc = [], subject, text, html, inReplyTo, at = null, files = [] }) {
  if (!(await rateLimit('mail_send', String(account.id), 60, 3600))) fail(429, 'too_many_requests');
  const data = await resend('POST', '', {
    from: fromHeader(account),
    to,
    ...(cc.length ? { cc } : {}),
    ...(bcc.length ? { bcc } : {}),
    subject,
    text,
    // Resend wants a body, even for a message that is only files.
    ...(html || !text ? { html: html || '<br>' } : {}),
    ...(at ? { scheduled_at: at.toISOString() } : {}),
    ...(inReplyTo ? { headers: { 'In-Reply-To': inReplyTo, References: inReplyTo } } : {}),
    ...(files.length ? { attachments: files.map((f) => ({ filename: f.filename, content: f.data.toString('base64'), content_type: f.mime_type })) } : {}),
  }, files.length ? 50_000 : undefined);
  const resendId = str(data?.id) || null;
  const row = await one(
    `INSERT INTO mail_messages (account_id, direction, from_address, to_addresses, cc_addresses, bcc_addresses, subject, body_text, body_html, resend_id, in_reply_to, is_read, folder, scheduled_send_at)
     VALUES ($1, 'outbound', $2, $3, $4, $5, $6, $7, $8, $9, $10, true, $11, $12) RETURNING id`,
    [account.id, account.email, to.join(', '), cc.join(', '), bcc.join(', '), subject, text, html || null, resendId, inReplyTo || null, at ? 'scheduled' : 'sent', at ? utc(at) : null],
  );
  // Resend keeps the files of a sent message; those of a scheduled one are needed again if it goes back to the drafts.
  if (files.length) await query('UPDATE mail_attachments SET message_id = $1, data = CASE WHEN $3::boolean THEN data END WHERE id = ANY($2::int[])', [row.id, files.map((f) => f.id), !!at]);
  return { id: /** @type {number} */ (row.id), resendId };
}

/** Cancel at the mail service, then turn the message back into a draft. @param {number} accountId @param {{ id: number, resend_id: string }} m */
async function stopScheduled(accountId, m) {
  await resend('POST', `/${encodeURIComponent(m.resend_id)}/cancel`);
  await query(`UPDATE mail_messages SET folder = 'drafts', scheduled_send_at = NULL, resend_id = NULL WHERE id = $1 AND account_id = $2`, [m.id, accountId]);
}

/**
 * Scheduled messages whose time has come move to "Sent"; the ones the mail service could not deliver go back to
 * the drafts with the reason.
 * @param {number} accountId
 */
async function settleScheduled(accountId) {
  const due = await rows(
    `SELECT id, resend_id FROM mail_messages WHERE account_id = $1 AND folder = 'scheduled' AND scheduled_send_at <= (now() AT TIME ZONE 'UTC') ORDER BY scheduled_send_at LIMIT 10`,
    [accountId],
  );
  for (const m of due) {
    let event = 'sent';
    try {
      event = str((await resend('GET', `/${encodeURIComponent(m.resend_id)}`))?.last_event) || 'sent';
    } catch (e) {
      // A key that may only send cannot read the status: trust the schedule. Otherwise try again on the next visit.
      if (/** @type {any} */ (e)?.code !== 'needs_full_access') continue;
    }
    if (event === 'scheduled' || event === 'queued') continue;
    if (event === 'failed' || event === 'canceled' || event === 'suppressed') {
      await query(`UPDATE mail_messages SET folder = 'drafts', scheduled_send_at = NULL, resend_id = NULL, send_error = $3 WHERE id = $1 AND account_id = $2 AND folder = 'scheduled'`, [m.id, accountId, event]);
    } else {
      await query(`UPDATE mail_messages SET folder = 'sent', created_at = scheduled_send_at WHERE id = $1 AND account_id = $2 AND folder = 'scheduled'`, [m.id, accountId]);
      await query('UPDATE mail_attachments SET data = NULL WHERE message_id = $1 AND data IS NOT NULL', [m.id]);
    }
  }
}

/**
 * @param {import('node:http').IncomingMessage & { body?: unknown }} req @param {import('node:http').ServerResponse} res
 * @param {{ id: number }} account @param {string[]} seg @param {string} method
 */
export async function scheduledRoute(req, res, account, seg, method) {
  if (method !== 'POST' || !/^\d{1,9}$/.test(seg[2] || '')) fail(404, 'not_found');
  await settleScheduled(account.id);
  const m = await one(`SELECT id, resend_id FROM mail_messages WHERE id = $1 AND account_id = $2 AND folder = 'scheduled'`, [Number(seg[2]), account.id]);
  if (!m) fail(409, 'already_sent');
  if (seg[3] === 'cancel') {
    await stopScheduled(account.id, m);
    return sendJson(res, 200, { ok: true, id: m.id });
  }
  if (seg[3] === 'reschedule') {
    const at = scheduleTime((await jsonBody(req)).scheduled_at);
    await resend('PATCH', `/${encodeURIComponent(m.resend_id)}`, { scheduled_at: at.toISOString() });
    await query('UPDATE mail_messages SET scheduled_send_at = $3 WHERE id = $1 AND account_id = $2', [m.id, account.id, utc(at)]);
    return sendJson(res, 200, { ok: true, scheduled_at: at.toISOString() });
  }
  fail(404, 'not_found');
}
