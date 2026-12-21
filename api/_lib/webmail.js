// @ts-check
/**
 * PSIPROD webmail (mailboxes @psiprod.com) — Vercel + Neon Postgres + Resend only.
 *
 *   POST /api/mail/inbound            inbound webhook (header x-webhook-secret = MAIL_WEBHOOK_SECRET)
 *   POST /api/mail/login|logout       standalone webmail session (cookie webmail_session, WEBMAIL_JWT_SECRET)
 *   GET  /api/mail/me                 signed-in account
 *   /api/mail/messages[/<id>]         list / read / flag / move to trash / delete (always scoped to the account)
 *   POST /api/mail/send               send through Resend (RESEND_API_KEY) and keep a copy in folder 'sent'
 *   /api/admin/mail-accounts          account management from /admin (existing admin session)
 */
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { getSessionSecret, one, query, rateLimit, rateLimitClear, rows, scalar } from './db.js';
import { clientIp, cookies, fail, header, isEmail, isHttps, jsonBody, queryOf, sendJson, str } from './http.js';

const COOKIE = 'webmail_session';
const DOMAIN = 'psiprod.com';
const IDLE = 12 * 3600; // seconds without activity before the session ends
const MAX_AGE = 7 * 24 * 3600; // absolute session limit, seconds
const REFRESH_AFTER = 300; // re-issue the cookie at most every 5 minutes
const MIN_PASSWORD = 8;
const MAX_PASSWORD = 200;
const MAX_BODY = 2_000_000; // characters kept from an email body
const MAX_RECIPIENTS = 5;
const FOLDERS = ['inbox', 'sent', 'drafts', 'trash', 'starred', 'archive', 'spam', 'scheduled'];
// Compared against when an account does not exist, so a wrong address takes as long as a wrong password.
const DUMMY_HASH = '$2b$10$cwDxhvDnl8O6DAO0gW9uIux.LTHVCwFMRjHr8HuXm0TwPynAf2NeW';

const b64 = (/** @type {Buffer | string} */ b) => Buffer.from(b).toString('base64url');
const now = () => Math.floor(Date.now() / 1000);
const passwordVersion = (/** @type {string} */ hash) => crypto.createHash('sha256').update(hash).digest('base64url').slice(0, 16);

function safeEqual(/** @type {string} */ a, /** @type {string} */ b) {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

/**
 * Any of "Name <a@b>", "a@b, c@d", ["Name <a@b>"], [{ address: "a@b" }] -> ["a@b", "c@d"] (lowercase).
 * @param {unknown} v
 * @returns {string[]}
 */
function addressList(v) {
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

/** "Name <user@psiprod.com>" or { address } -> "user@psiprod.com" (lowercase). */
function addressOf(/** @type {unknown} */ v) {
  return addressList(v)[0] || '';
}

const clip = (/** @type {string} */ s, /** @type {number} */ n) => (s.length <= n ? s : [...s].slice(0, n).join(''));

/** Plain-text version of an HTML email (used for previews and text-only clients). */
function htmlToText(/** @type {string} */ html) {
  return html
    .replace(/<(script|style|head)[\s\S]*?<\/\1>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|tr|li|h[1-6]|table|blockquote)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#0?39;/gi, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Spam detection using heuristic analysis. */
function detectSpam(/** @type {string} */ combined, /** @type {string} */ from) {
  if (!combined) return false;

  const spamKeywords = [
    'viagra', 'cialis', 'pharmacy', 'casino', 'lottery', 'prize', 'winner', 'congratulations',
    'claim reward', 'click here', 'act now', 'urgent', 'verify account', 'confirm identity',
    'update payment', 'suspended', 'limited time', 'nigerian prince', 'inheritance', 'million dollars',
    'work from home', 'earn money', 'free money', 'guaranteed', 'no risk', 'risk free',
    'weight loss', 'cheap', 'free shipping', 'best price', 'unsubscribe', 're-activate'
  ];

  let spamScore = 0;

  // Check for spam keywords
  for (const keyword of spamKeywords) {
    if (combined.includes(keyword)) spamScore += 2;
  }

  // Check for all-caps text (long sequences)
  const capsRatio = (combined.match(/[A-Z]/g) || []).length / (combined.length || 1);
  if (capsRatio > 0.5 && combined.length > 50) spamScore += 3;

  // Check for excessive punctuation
  const puncCount = (combined.match(/[!?]{2,}/g) || []).length;
  if (puncCount > 0) spamScore += puncCount * 2;

  // Check for excessive links/URLs
  const urlCount = (combined.match(/https?:\/\/|www\./gi) || []).length;
  if (urlCount > 3) spamScore += urlCount;

  // Check for suspicious sender
  if (from && from.includes('noreply@') || from.includes('no-reply@')) spamScore += 1;
  if (from && !from.includes('@')) spamScore += 5;

  // Check for common spam domains
  const suspiciousDomains = ['bit.ly', 'tinyurl', 'example.com', 'test.com', 'mail.ru', 'yandex.ru'];
  for (const domain of suspiciousDomains) {
    if (from && from.includes(domain)) spamScore += 3;
  }

  return spamScore >= 5;
}

/* ============================================================ inbound webhook */

/**
 * Accepts the shapes used by forwarding/parsing services and by Resend (`email.received`):
 *   { from, to, cc, subject, html, text, message_id, in_reply_to, attachments }
 *   { type: "email.received", data: { from, to, subject, html, text, ... } }
 *   { email: { ... } } / { message: { ... } } / { payload: { ... } }
 * @param {unknown} input
 */
function inboundFields(input) {
  /** @type {Record<string, any>} */
  let p = input && typeof input === 'object' && !Array.isArray(input) ? /** @type {any} */ (input) : {};
  for (let depth = 0; depth < 3; depth++) {
    const inner = ['data', 'email', 'message', 'payload'].map((k) => p[k]).find(
      (v) => v && typeof v === 'object' && !Array.isArray(v) && ('from' in v || 'to' in v || 'subject' in v || 'html' in v || 'text' in v || 'body' in v || 'from_address' in v),
    );
    if (!inner) break;
    p = inner;
  }
  const hdr = p.headers && typeof p.headers === 'object' ? /** @type {Record<string, unknown>} */ (p.headers) : {};
  /** @param {string} name */
  const h = (name) => {
    for (const [k, v] of Object.entries(hdr)) if (k.toLowerCase() === name) return str(v);
    return '';
  };
  /** @param {string[]} keys */
  const pick = (...keys) => {
    for (const k of keys) if (p[k] !== undefined && p[k] !== null && p[k] !== '') return p[k];
    return undefined;
  };

  const to = addressList(pick('to', 'to_addresses', 'toAddresses', 'recipients', 'envelope_to', 'rcpt_to'));
  const cc = addressList(pick('cc', 'cc_addresses', 'ccAddresses'));
  const from = addressOf(pick('from', 'from_address', 'fromAddress', 'sender')) || 'unknown@unknown';
  const subject = str(pick('subject')).trim();
  const html = str(pick('html', 'body_html', 'bodyHtml'));
  let text = str(pick('text', 'body_text', 'bodyText', 'plain'));
  if (!text && !html && typeof p.body === 'string') text = p.body;
  const messageId = str(pick('message_id', 'messageId')) || h('message-id');
  const inReplyTo = str(pick('in_reply_to', 'inReplyTo')) || h('in-reply-to');
  const attachments = Array.isArray(p.attachments) ? /** @type {unknown[]} */ (p.attachments) : [];
  return { from, to, cc, subject, html, text, messageId: clip(messageId.trim(), 500), inReplyTo: clip(inReplyTo.trim(), 500), attachments };
}

/**
 * POST /api/mail/inbound — called by the MX / forwarding service (or Resend inbound webhook).
 * Verified with `x-webhook-secret: MAIL_WEBHOOK_SECRET` (or `Authorization: Bearer <secret>`).
 * Unknown recipients fall back to the default admin mailbox; when no mailbox exists the message
 * is acknowledged with { ignored: true } (HTTP 200) so the sender does not retry.
 * @param {import('node:http').IncomingMessage & { body?: unknown }} req
 * @param {import('node:http').ServerResponse} res
 * @param {string} method
 */
export async function inboundMailRoute(req, res, method) {
  if (method !== 'POST') fail(405, 'method_not_allowed');
  const expected = (process.env.MAIL_WEBHOOK_SECRET || '').trim();
  if (!expected) fail(503, 'webhook_not_configured');
  const auth = header(req, 'authorization');
  const bearer = auth.toLowerCase().startsWith('bearer ') ? auth.slice(7).trim() : '';
  const given = header(req, 'x-webhook-secret') || header(req, 'x-mail-webhook-secret') || bearer;
  if (!given || !safeEqual(given, expected)) fail(401, 'unauthorized');

  const f = inboundFields(await jsonBody(req));

  // Match the first recipient that has an active mailbox; otherwise deliver to the default admin.
  /** @type {{ id: number } | null} */
  let account = null;
  for (const addr of f.to) {
    account = await one('SELECT id FROM mail_accounts WHERE email = $1 AND is_active = true', [addr]);
    if (account) break;
  }
  if (!account) account = await one(`SELECT id FROM mail_accounts WHERE role = 'admin' AND is_active = true ORDER BY id ASC LIMIT 1`);
  if (!account) return sendJson(res, 200, { ok: true, ignored: true });

  if (f.messageId) {
    const dup = await one('SELECT id FROM mail_messages WHERE account_id = $1 AND message_id = $2 LIMIT 1', [account.id, f.messageId]);
    if (dup) return sendJson(res, 200, { ok: true, id: dup.id, duplicate: true });
  }

  const html = clip(f.html, MAX_BODY);
  let text = clip(f.text, MAX_BODY);
  if (!text && html) text = clip(htmlToText(html), MAX_BODY);

  // Basic spam detection heuristics
  const combined = `${f.subject || ''} ${text || ''} ${f.from || ''}`.toLowerCase();
  const isSpam = detectSpam(combined, f.from || '');

  const row = await one(
    `INSERT INTO mail_messages (account_id, direction, from_address, to_addresses, cc_addresses, subject, body_text, body_html, message_id, in_reply_to, folder, is_spam)
     VALUES ($1, 'inbound', $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`,
    [
      account.id,
      clip(f.from, 320),
      clip(f.to.join(', '), 4000),
      clip(f.cc.join(', '), 4000),
      clip(f.subject, 2000),
      text,
      html || null,
      f.messageId || null,
      f.inReplyTo || null,
      isSpam ? 'spam' : 'inbox',
      isSpam ? 1 : 0,
    ],
  );

  for (const raw of f.attachments.slice(0, 20)) {
    const a = raw && typeof raw === 'object' ? /** @type {Record<string, any>} */ (raw) : {};
    const filename = clip(str(a.filename || a.name || 'attachment').trim() || 'attachment', 255);
    const mime = clip(str(a.content_type || a.contentType || a.mime_type || a.mimeType || 'application/octet-stream'), 190);
    const size = Math.max(0, Math.min(2 ** 31 - 1, Number(a.size || a.size_bytes || 0) || 0));
    await query('INSERT INTO mail_attachments (message_id, filename, mime_type, size_bytes) VALUES ($1, $2, $3, $4)', [row.id, filename, mime, size]);
  }

  return sendJson(res, 200, { ok: true, id: row.id });
}

/* ============================================================ webmail session */

/** Key derived from WEBMAIL_JWT_SECRET (or the admin session secret): admin and webmail cookies never verify each other. */
async function sessionKey() {
  const secret = (process.env.WEBMAIL_JWT_SECRET || '').trim() || (await getSessionSecret());
  return crypto.createHmac('sha256', secret).update('psiprod-webmail-session').digest();
}

async function sign(/** @type {string} */ payload) {
  return crypto.createHmac('sha256', await sessionKey()).update(payload).digest('base64url');
}

/**
 * @param {import('node:http').IncomingMessage} req
 * @param {import('node:http').ServerResponse} res
 * @param {string} value
 * @param {number} [maxAge]
 */
function setCookie(req, res, value, maxAge) {
  const parts = [`${COOKIE}=${value}`, 'Path=/', 'HttpOnly', 'SameSite=Lax'];
  if (isHttps(req)) parts.push('Secure');
  if (maxAge !== undefined) parts.push(`Max-Age=${maxAge}`);
  const prev = res.getHeader('Set-Cookie');
  res.setHeader('Set-Cookie', [...(Array.isArray(prev) ? prev : prev ? [String(prev)] : []), parts.join('; ')]);
}

/**
 * @param {import('node:http').IncomingMessage} req
 * @param {import('node:http').ServerResponse} res
 * @param {{ id: number, password_hash: string }} account
 * @param {number} [issuedAt]
 */
async function startSession(req, res, account, issuedAt) {
  const data = { mid: account.id, pv: passwordVersion(account.password_hash), iat: issuedAt ?? now(), seen: now() };
  const payload = b64(JSON.stringify(data));
  setCookie(req, res, `${payload}.${await sign(payload)}`, MAX_AGE);
}

/** @param {import('node:http').IncomingMessage} req */
async function readSession(req) {
  const raw = cookies(req)[COOKIE];
  if (!raw || !raw.includes('.')) return null;
  const [payload, mac] = raw.split('.', 2);
  const expected = await sign(payload);
  if (mac.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(expected))) return null;
  try {
    return /** @type {{ mid?: number, pv?: string, iat?: number, seen?: number }} */ (JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')));
  } catch {
    return null;
  }
}

/** @param {import('node:http').IncomingMessage} req @param {import('node:http').ServerResponse} res */
function endSession(req, res) {
  setCookie(req, res, '', 0);
}

/**
 * The signed-in account, or null. Refreshes the idle timer. A password reset or a disabled
 * account ends the session immediately.
 * @param {import('node:http').IncomingMessage} req
 * @param {import('node:http').ServerResponse} res
 * @returns {Promise<{ id: number, email: string, display_name: string, role: string } | null>}
 */
async function currentAccount(req, res) {
  const data = await readSession(req);
  if (!data || !data.mid) return null;
  const t = now();
  if (!data.seen || !data.iat || t - data.seen > IDLE || t - data.iat > MAX_AGE) {
    endSession(req, res);
    return null;
  }
  const account = await one('SELECT id, email, display_name, role, password_hash, is_active FROM mail_accounts WHERE id = $1', [data.mid]);
  if (!account || !account.is_active || passwordVersion(account.password_hash) !== data.pv) {
    endSession(req, res);
    return null;
  }
  if (t - data.seen > REFRESH_AFTER) await startSession(req, res, account, data.iat);
  return { id: account.id, email: account.email, display_name: account.display_name, role: account.role };
}

/** @param {import('node:http').IncomingMessage} req @param {import('node:http').ServerResponse} res */
async function requireAccount(req, res) {
  const account = await currentAccount(req, res);
  if (!account) fail(401, 'unauthorized');
  return account;
}

/* ============================================================ webmail API */

/**
 * /api/mail/<action> — inbound (webhook), login, logout, me, messages, send.
 * @param {import('node:http').IncomingMessage & { body?: unknown }} req
 * @param {import('node:http').ServerResponse} res
 * @param {string[]} seg
 * @param {string} method
 */
export async function mailRoute(req, res, seg, method) {
  const action = seg[1] || '';

  if (action === 'inbound') return inboundMailRoute(req, res, method);

  if (method !== 'GET' && header(req, 'x-requested-with') !== 'psiprod') fail(403, 'csrf_check_failed');

  if (action === 'login' && method === 'POST') {
    const ip = clientIp(req);
    if (!(await rateLimit('webmail_login', ip, 10, 900))) fail(429, 'too_many_attempts');
    const input = await jsonBody(req);
    let email = str(input.email).trim().toLowerCase();
    if (email && !email.includes('@')) email += `@${DOMAIN}`;
    const password = str(input.password);
    const account = isEmail(email) ? await one('SELECT id, email, display_name, role, password_hash, is_active FROM mail_accounts WHERE email = $1', [email]) : null;
    const ok = !!account && account.is_active && password.length > 0 && password.length <= MAX_PASSWORD && (await bcrypt.compare(password, account.password_hash));
    if (!ok) {
      if (!account) await bcrypt.compare(password.slice(0, MAX_PASSWORD), DUMMY_HASH);
      fail(401, 'invalid_credentials');
    }
    await rateLimitClear('webmail_login', ip);
    await startSession(req, res, account);
    return sendJson(res, 200, { user: { id: account.id, email: account.email, display_name: account.display_name, role: account.role } });
  }

  if (action === 'logout' && method === 'POST') {
    endSession(req, res);
    return sendJson(res, 200, { ok: true });
  }

  if (action === 'me' && method === 'GET') {
    const account = await currentAccount(req, res);
    return account ? sendJson(res, 200, { user: account }) : fail(401, 'unauthorized');
  }

  const account = await requireAccount(req, res);

  if (action === 'messages') return messagesRoute(req, res, account, seg, method);
  if (action === 'send' && method === 'POST') return sendRoute(req, res, account);
  if (action === 'settings') return settingsRoute(req, res, account, seg, method);
  if (action === 'signatures') return signaturesRoute(req, res, account, seg, method);
  if (action === 'calendar') return calendarRoute(req, res, account, seg, method);
  fail(404, 'not_found');
}

/** SQL condition for a folder tab (always combined with `account_id = $1`). */
function folderWhere(/** @type {string} */ folder) {
  switch (folder) {
    case 'sent':
      return `folder = 'sent' AND is_deleted = false`;
    case 'trash':
      return `(folder = 'trash' OR is_deleted = true)`;
    case 'starred':
      return `is_starred = true AND is_deleted = false AND folder <> 'trash'`;
    case 'archive':
      return `is_archived = true AND is_deleted = false AND folder <> 'trash'`;
    case 'drafts':
      return `folder = 'drafts' AND is_deleted = false`;
    case 'spam':
      return `is_spam = true AND is_deleted = false`;
    case 'scheduled':
      return `scheduled_send_at IS NOT NULL AND is_deleted = false`;
    default:
      return `folder = 'inbox' AND is_deleted = false AND is_archived = false`;
  }
}

/**
 * GET    /api/mail/messages?folder=inbox|sent|starred|trash|archive&q=   list (preview only)
 * GET    /api/mail/messages/<id>                                         full message + attachments
 * PATCH  /api/mail/messages/<id>                                         { is_read, is_starred, is_archived, is_deleted, folder }
 * DELETE /api/mail/messages/<id>                                         permanent delete
 * @param {import('node:http').IncomingMessage & { body?: unknown }} req
 * @param {import('node:http').ServerResponse} res
 * @param {{ id: number }} account
 * @param {string[]} seg
 * @param {string} method
 */
async function messagesRoute(req, res, account, seg, method) {
  const id = seg[2] && /^\d+$/.test(seg[2]) ? Number(seg[2]) : null;

  if (method === 'GET' && id === null) {
    const qs = queryOf(req);
    const folder = FOLDERS.includes(str(qs.folder)) ? str(qs.folder) : 'inbox';
    const term = clip(str(qs.q).trim(), 120);
    /** @type {unknown[]} */
    const params = [account.id];
    let where = `account_id = $1 AND ${folderWhere(folder)}`;
    if (term) {
      params.push(`%${term.replace(/[\\%_]/g, '\\$&')}%`);
      where += ` AND (COALESCE(subject, '') ILIKE $2 ESCAPE '\\' OR from_address ILIKE $2 ESCAPE '\\' OR to_addresses ILIKE $2 ESCAPE '\\' OR cc_addresses ILIKE $2 ESCAPE '\\' OR COALESCE(body_text, '') ILIKE $2 ESCAPE '\\')`;
    }
    const messages = await rows(
      `SELECT id, direction, from_address, to_addresses, cc_addresses, subject, is_read, is_starred, is_archived, is_deleted, folder, created_at,
              LEFT(COALESCE(body_text, ''), 300) AS preview,
              (COALESCE(body_html, '') <> '') AS has_html
         FROM mail_messages
        WHERE ${where}
        ORDER BY created_at DESC, id DESC
        LIMIT 200`,
      params,
    );
    const unread = Number(
      await scalar(
        `SELECT COUNT(*) FROM mail_messages WHERE account_id = $1 AND direction = 'inbound' AND folder = 'inbox' AND is_deleted = false AND is_read = false`,
        [account.id],
      ),
    );
    return sendJson(res, 200, { folder, messages, unread });
  }

  if (method === 'GET' && id !== null) {
    const email = await one(
      `SELECT id, direction, from_address, to_addresses, cc_addresses, subject, body_html, body_text, is_read, is_starred, is_archived, is_deleted, folder, message_id, in_reply_to, resend_id, created_at
         FROM mail_messages WHERE id = $1 AND account_id = $2`,
      [id, account.id],
    );
    if (!email) fail(404, 'not_found');
    const attachments = await rows(`SELECT id, filename, mime_type, size_bytes, storage_url FROM mail_attachments WHERE message_id = $1 ORDER BY id ASC`, [id]);
    return sendJson(res, 200, { email: { ...email, attachments } });
  }

  if (method === 'PATCH' && id !== null) {
    const input = await jsonBody(req);
    /** @type {string[]} */
    const sets = [];
    /** @type {unknown[]} */
    const params = [id, account.id];
    /** @param {string} column @param {unknown} value */
    const add = (column, value) => {
      params.push(value);
      sets.push(`${column} = $${params.length}`);
    };
    if (input.is_read !== undefined) add('is_read', !!input.is_read);
    if (input.is_starred !== undefined) add('is_starred', !!input.is_starred);
    if (input.is_archived !== undefined) add('is_archived', !!input.is_archived);
    if (input.folder !== undefined) {
      const folder = str(input.folder);
      if (!['inbox', 'sent', 'drafts', 'trash', 'spam'].includes(folder)) fail(422, 'validation', { fields: { folder: 'invalid' } });
      add('folder', folder);
      add('is_deleted', folder === 'trash');
    } else if (input.is_deleted !== undefined) {
      add('is_deleted', !!input.is_deleted);
      if (input.is_deleted) sets.push(`folder = 'trash'`);
    }
    if (!sets.length) fail(422, 'validation', { fields: {} });
    const row = await one(
      `UPDATE mail_messages SET ${sets.join(', ')} WHERE id = $1 AND account_id = $2
       RETURNING id, is_read, is_starred, is_archived, is_deleted, folder`,
      params,
    );
    if (!row) fail(404, 'not_found');
    return sendJson(res, 200, { ok: true, item: row });
  }

  if (method === 'DELETE' && id !== null) {
    const row = await one(`DELETE FROM mail_messages WHERE id = $1 AND account_id = $2 RETURNING id`, [id, account.id]);
    if (!row) fail(404, 'not_found');
    return sendJson(res, 200, { ok: true });
  }

  fail(405, 'method_not_allowed');
}

/** "Display Name" <user@psiprod.com>, with characters that would break the header removed. */
function fromHeader(/** @type {{ email: string, display_name: string }} */ account) {
  const name = (account.display_name || account.email.split('@')[0]).replace(/["<>\\\r\n]/g, '').trim().slice(0, 120);
  return name ? `${name} <${account.email}>` : account.email;
}

/**
 * POST /api/mail/send — sends through Resend and stores the sent copy (folder 'sent').
 * Body: { to, cc?, subject, text, html?, in_reply_to? }.
 * @param {import('node:http').IncomingMessage & { body?: unknown }} req
 * @param {import('node:http').ServerResponse} res
 * @param {{ id: number, email: string, display_name: string }} account
 */
async function sendRoute(req, res, account) {
  const input = await jsonBody(req);
  const toList = addressList(input.to);
  const ccList = addressList(input.cc);
  /** @type {Record<string, string>} */
  const fields = {};
  if (!toList.length || toList.length > MAX_RECIPIENTS || toList.some((r) => !isEmail(r))) fields.to = 'invalid';
  if (ccList.length > MAX_RECIPIENTS || ccList.some((r) => !isEmail(r))) fields.cc = 'invalid';
  const subject = clip(str(input.subject).trim(), 500);
  if (!subject) fields.subject = 'invalid';
  const html = clip(str(input.html), MAX_BODY);
  let text = clip(str(input.text), MAX_BODY);
  if (!text && html) text = clip(htmlToText(html), MAX_BODY);
  if (!text) fields.text = 'invalid';
  if (Object.keys(fields).length) fail(422, 'validation', { fields });

  const apiKey = (process.env.RESEND_API_KEY || '').trim();
  if (!apiKey) fail(503, 'mail_not_configured');
  if (!(await rateLimit('mail_send', String(account.id), 60, 3600))) fail(429, 'too_many_requests');

  const inReplyTo = clip(str(input.in_reply_to).trim(), 500);

  /** @type {Response} */
  let r;
  /** @type {any} */
  let data = {};
  try {
    r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: fromHeader(account),
        to: toList,
        ...(ccList.length ? { cc: ccList } : {}),
        subject,
        text,
        ...(html ? { html } : {}),
        ...(inReplyTo ? { headers: { 'In-Reply-To': inReplyTo, References: inReplyTo } } : {}),
      }),
    });
    data = await r.json().catch(() => ({}));
  } catch (e) {
    console.error('PSIPROD Resend request failed:', e);
    fail(502, 'send_failed', { message: 'Could not reach the mail service. Try again in a moment.' });
  }
  if (!r.ok) {
    console.error('PSIPROD Resend error:', r.status, data);
    const message = str(data?.message || data?.error || `HTTP ${r.status}`);
    fail(502, 'send_failed', { message: clip(message, 300) });
  }

  const resendId = str(data?.id) || null;
  const row = await one(
    `INSERT INTO mail_messages (account_id, direction, from_address, to_addresses, cc_addresses, subject, body_text, body_html, resend_id, in_reply_to, is_read, folder)
     VALUES ($1, 'outbound', $2, $3, $4, $5, $6, $7, $8, $9, true, 'sent') RETURNING id`,
    [account.id, account.email, clip(toList.join(', '), 4000), clip(ccList.join(', '), 4000), subject, text, html || null, resendId, inReplyTo || null],
  );
  return sendJson(res, 201, { ok: true, id: row.id, provider_id: resendId });
}

/**
 * GET  /api/mail/settings              fetch user settings (lazy-create if not exists)
 * PATCH /api/mail/settings             { layout, language, signature_id }
 * POST /api/mail/settings/password     { current_password, new_password } — change password
 * @param {import('node:http').IncomingMessage & { body?: unknown }} req
 * @param {import('node:http').ServerResponse} res
 * @param {{ id: number, email: string }} account
 * @param {string[]} seg
 * @param {string} method
 */
async function settingsRoute(req, res, account, seg, method) {
  if (method === 'GET') {
    let settings = await one(
      `SELECT id, layout, language, signature_id FROM mail_settings WHERE account_id = $1`,
      [account.id],
    );
    if (!settings) {
      settings = await one(
        `INSERT INTO mail_settings (account_id, layout, language) VALUES ($1, 'column', 'en')
         ON CONFLICT (account_id) DO UPDATE SET layout = mail_settings.layout
         RETURNING id, layout, language, signature_id`,
        [account.id],
      );
    }
    return sendJson(res, 200, { settings });
  }

  if (method === 'PATCH') {
    const input = await jsonBody(req);
    /** @type {string[]} */
    const sets = [];
    /** @type {unknown[]} */
    const params = [account.id];
    if (input.layout !== undefined) {
      const layout = str(input.layout);
      if (!['row', 'column'].includes(layout)) fail(422, 'validation', { fields: { layout: 'invalid' } });
      params.push(layout);
      sets.push(`layout = $${params.length}`);
    }
    if (input.language !== undefined) {
      const lang = str(input.language).toLowerCase();
      if (!['en', 'fr', 'ar'].includes(lang)) fail(422, 'validation', { fields: { language: 'invalid' } });
      params.push(lang);
      sets.push(`language = $${params.length}`);
    }
    if (input.signature_id !== undefined) {
      const sig_id = input.signature_id === null ? null : Number(input.signature_id) || null;
      params.push(sig_id);
      sets.push(`signature_id = $${params.length}`);
    }
    if (!sets.length) fail(422, 'validation', { fields: {} });
    const updated = await one(
      `UPDATE mail_settings SET ${sets.join(', ')} WHERE account_id = $1 RETURNING id, layout, language, signature_id`,
      params,
    );
    if (!updated) {
      await query(`INSERT INTO mail_settings (account_id, layout, language) VALUES ($1, 'column', 'en') ON CONFLICT (account_id) DO NOTHING`, [account.id]);
      const created = await one(`SELECT id, layout, language, signature_id FROM mail_settings WHERE account_id = $1`, [account.id]);
      return sendJson(res, 200, { settings: created });
    }
    return sendJson(res, 200, { settings: updated });
  }

  if (method === 'POST' && seg[2] === 'password') {
    const input = await jsonBody(req);
    const currentPassword = str(input.current_password);
    const newPassword = str(input.new_password);
    /** @type {Record<string, string>} */
    const fields = {};
    if (currentPassword.length < MIN_PASSWORD || currentPassword.length > MAX_PASSWORD) fields.current_password = 'invalid';
    if (newPassword.length < MIN_PASSWORD || newPassword.length > MAX_PASSWORD) fields.new_password = 'invalid';
    if (Object.keys(fields).length) fail(422, 'validation', { fields });
    const account_row = await one('SELECT password_hash FROM mail_accounts WHERE id = $1', [account.id]);
    if (!account_row || !(await bcrypt.compare(currentPassword, account_row.password_hash))) {
      fail(401, 'invalid_password');
    }
    const newHash = await bcrypt.hash(newPassword, 12);
    await query('UPDATE mail_accounts SET password_hash = $1 WHERE id = $2', [newHash, account.id]);
    endSession(req, res);
    return sendJson(res, 200, { ok: true, message: 'Password changed. Please log in again.' });
  }

  fail(405, 'method_not_allowed');
}

/**
 * GET    /api/mail/signatures           list all signatures for account
 * POST   /api/mail/signatures           { name, html_content, is_default }
 * PATCH  /api/mail/signatures/<id>      { name, html_content, is_default }
 * DELETE /api/mail/signatures/<id>      delete signature
 * @param {import('node:http').IncomingMessage & { body?: unknown }} req
 * @param {import('node:http').ServerResponse} res
 * @param {{ id: number }} account
 * @param {string[]} seg
 * @param {string} method
 */
async function signaturesRoute(req, res, account, seg, method) {
  const id = seg[2] && /^\d+$/.test(seg[2]) ? Number(seg[2]) : null;

  if (method === 'GET' && id === null) {
    const sigs = await rows(
      `SELECT id, name, html_content, is_default, created_at FROM mail_signatures WHERE account_id = $1 ORDER BY is_default DESC, created_at DESC`,
      [account.id],
    );
    return sendJson(res, 200, { items: sigs });
  }

  if (method === 'POST' && id === null) {
    const input = await jsonBody(req);
    const name = clip(str(input.name).trim(), 120);
    const html_content = clip(str(input.html_content), 50_000);
    const is_default = !!input.is_default;
    /** @type {Record<string, string>} */
    const fields = {};
    if (!name) fields.name = 'required';
    if (!html_content) fields.html_content = 'required';
    if (Object.keys(fields).length) fail(422, 'validation', { fields });
    if (is_default) {
      await query(`UPDATE mail_signatures SET is_default = false WHERE account_id = $1`, [account.id]);
    }
    const row = await one(
      `INSERT INTO mail_signatures (account_id, name, html_content, is_default) VALUES ($1, $2, $3, $4) RETURNING id, name, html_content, is_default, created_at`,
      [account.id, name, html_content, is_default],
    );
    return sendJson(res, 201, { item: row });
  }

  if (method === 'PATCH' && id !== null) {
    const existing = await one(`SELECT id FROM mail_signatures WHERE id = $1 AND account_id = $2`, [id, account.id]);
    if (!existing) fail(404, 'not_found');
    const input = await jsonBody(req);
    /** @type {string[]} */
    const sets = [];
    /** @type {unknown[]} */
    const params = [id, account.id];
    if (input.name !== undefined) {
      const name = clip(str(input.name).trim(), 120);
      if (!name) fail(422, 'validation', { fields: { name: 'required' } });
      params.push(name);
      sets.push(`name = $${params.length}`);
    }
    if (input.html_content !== undefined) {
      const html = clip(str(input.html_content), 50_000);
      if (!html) fail(422, 'validation', { fields: { html_content: 'required' } });
      params.push(html);
      sets.push(`html_content = $${params.length}`);
    }
    if (input.is_default !== undefined && !!input.is_default) {
      await query(`UPDATE mail_signatures SET is_default = false WHERE account_id = $1`, [account.id]);
      sets.push(`is_default = true`);
    }
    if (!sets.length) fail(422, 'validation', { fields: {} });
    const row = await one(
      `UPDATE mail_signatures SET ${sets.join(', ')} WHERE id = $1 AND account_id = $2 RETURNING id, name, html_content, is_default, created_at`,
      params,
    );
    return sendJson(res, 200, { item: row });
  }

  if (method === 'DELETE' && id !== null) {
    const row = await one(`DELETE FROM mail_signatures WHERE id = $1 AND account_id = $2 RETURNING id`, [id, account.id]);
    if (!row) fail(404, 'not_found');
    await query(`UPDATE mail_settings SET signature_id = NULL WHERE account_id = $1 AND signature_id = $2`, [account.id, id]);
    return sendJson(res, 200, { ok: true });
  }

  fail(405, 'method_not_allowed');
}

/**
 * GET    /api/mail/calendar?start=<iso>&end=<iso>   list events in range (or all if no dates)
 * POST   /api/mail/calendar                          { title, description?, start_time, end_time, timezone?, all_day }
 * PATCH  /api/mail/calendar/<id>                     { title, description, start_time, end_time, timezone, all_day }
 * DELETE /api/mail/calendar/<id>                     delete event
 * @param {import('node:http').IncomingMessage & { body?: unknown }} req
 * @param {import('node:http').ServerResponse} res
 * @param {{ id: number }} account
 * @param {string[]} seg
 * @param {string} method
 */
async function calendarRoute(req, res, account, seg, method) {
  const id = seg[2] && /^\d+$/.test(seg[2]) ? Number(seg[2]) : null;

  if (method === 'GET' && id === null) {
    /** @type {unknown[]} */
    const params = [account.id];
    let where = `account_id = $1`;
    const qs = queryOf(req);
    const start = str(qs.start).trim();
    const end = str(qs.end).trim();
    if (start) {
      params.push(start);
      where += ` AND start_time >= $${params.length}`;
    }
    if (end) {
      params.push(end);
      where += ` AND end_time <= $${params.length}`;
    }
    const events = await rows(
      `SELECT id, title, description, start_time, end_time, timezone, all_day, created_at FROM mail_calendar_events WHERE ${where} ORDER BY start_time ASC`,
      params,
    );
    return sendJson(res, 200, { items: events });
  }

  if (method === 'POST' && id === null) {
    const input = await jsonBody(req);
    const title = clip(str(input.title).trim(), 255);
    const description = clip(str(input.description).trim(), 2000);
    const start_time = str(input.start_time).trim();
    const end_time = str(input.end_time).trim();
    const timezone = clip(str(input.timezone || 'Africa/Casablanca').trim(), 60);
    const all_day = !!input.all_day;
    /** @type {Record<string, string>} */
    const fields = {};
    if (!title) fields.title = 'required';
    if (!start_time) fields.start_time = 'required';
    if (!end_time) fields.end_time = 'required';
    if (Object.keys(fields).length) fail(422, 'validation', { fields });
    const row = await one(
      `INSERT INTO mail_calendar_events (account_id, title, description, start_time, end_time, timezone, all_day)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id, title, description, start_time, end_time, timezone, all_day, created_at`,
      [account.id, title, description || null, start_time, end_time, timezone, all_day],
    );
    return sendJson(res, 201, { item: row });
  }

  if (method === 'PATCH' && id !== null) {
    const existing = await one(`SELECT id FROM mail_calendar_events WHERE id = $1 AND account_id = $2`, [id, account.id]);
    if (!existing) fail(404, 'not_found');
    const input = await jsonBody(req);
    /** @type {string[]} */
    const sets = [];
    /** @type {unknown[]} */
    const params = [id, account.id];
    if (input.title !== undefined) {
      const title = clip(str(input.title).trim(), 255);
      if (!title) fail(422, 'validation', { fields: { title: 'required' } });
      params.push(title);
      sets.push(`title = $${params.length}`);
    }
    if (input.description !== undefined) {
      params.push(clip(str(input.description).trim(), 2000) || null);
      sets.push(`description = $${params.length}`);
    }
    if (input.start_time !== undefined) {
      const st = str(input.start_time).trim();
      if (!st) fail(422, 'validation', { fields: { start_time: 'required' } });
      params.push(st);
      sets.push(`start_time = $${params.length}`);
    }
    if (input.end_time !== undefined) {
      const et = str(input.end_time).trim();
      if (!et) fail(422, 'validation', { fields: { end_time: 'required' } });
      params.push(et);
      sets.push(`end_time = $${params.length}`);
    }
    if (input.timezone !== undefined) {
      params.push(clip(str(input.timezone).trim(), 60));
      sets.push(`timezone = $${params.length}`);
    }
    if (input.all_day !== undefined) {
      sets.push(`all_day = ${!!input.all_day}`);
    }
    if (!sets.length) fail(422, 'validation', { fields: {} });
    const row = await one(
      `UPDATE mail_calendar_events SET ${sets.join(', ')} WHERE id = $1 AND account_id = $2 RETURNING id, title, description, start_time, end_time, timezone, all_day, created_at`,
      params,
    );
    return sendJson(res, 200, { item: row });
  }

  if (method === 'DELETE' && id !== null) {
    const row = await one(`DELETE FROM mail_calendar_events WHERE id = $1 AND account_id = $2 RETURNING id`, [id, account.id]);
    if (!row) fail(404, 'not_found');
    return sendJson(res, 200, { ok: true });
  }

  fail(405, 'method_not_allowed');
}

/* ============================================================ admin: mail accounts */

const ACCOUNT_COLS = `m.id, m.email, m.display_name, m.role, m.is_active, m.created_at,
  (SELECT COUNT(*) FROM mail_messages e WHERE e.account_id = m.id AND e.direction = 'inbound' AND e.folder = 'inbox' AND e.is_deleted = false AND e.is_read = false)::int AS unread,
  (SELECT COUNT(*) FROM mail_messages e WHERE e.account_id = m.id AND e.is_deleted = false)::int AS total`;

/** Number of other active admin accounts (used to keep at least one admin mailbox). */
async function otherActiveAdmins(/** @type {number} */ exceptId) {
  return Number(await scalar(`SELECT COUNT(*) FROM mail_accounts WHERE role = 'admin' AND is_active = true AND id <> $1`, [exceptId]));
}

/**
 * /api/admin/mail-accounts — list, create, update (display name, role, password, active) and delete accounts.
 * @param {import('node:http').IncomingMessage & { body?: unknown }} req
 * @param {import('node:http').ServerResponse} res
 * @param {string[]} seg
 * @param {string} method
 */
export async function mailAccountsRoute(req, res, seg, method) {
  const id = seg[2] && /^\d+$/.test(seg[2]) ? Number(seg[2]) : null;

  if (method === 'GET' && id === null) {
    return sendJson(res, 200, { items: await rows(`SELECT ${ACCOUNT_COLS} FROM mail_accounts m ORDER BY m.email ASC`) });
  }

  if (method === 'POST' && id === null) {
    const input = await jsonBody(req);
    const username = str(input.username).trim().toLowerCase().replace(new RegExp(`@${DOMAIN.replace('.', '\\.')}$`), '');
    /** @type {Record<string, string>} */
    const fields = {};
    if (!/^[a-z0-9](?:[a-z0-9._-]{0,62}[a-z0-9])?$/.test(username)) fields.username = 'invalid';
    const password = str(input.password);
    if (password.length < MIN_PASSWORD || password.length > MAX_PASSWORD) fields.password = 'invalid';
    if (Object.keys(fields).length) fail(422, 'validation', { fields });
    const email = `${username}@${DOMAIN}`;
    if (await one('SELECT id FROM mail_accounts WHERE email = $1', [email])) fail(409, 'email_exists');
    const displayName = clip(str(input.display_name).trim(), 120) || username;
    // The first mailbox is always an admin so there is a default recipient for catch-all mail.
    const admin = await one(`SELECT id FROM mail_accounts WHERE role = 'admin' AND is_active = true LIMIT 1`);
    const role = input.role === 'admin' || !admin ? 'admin' : 'user';
    const item = await one(
      `INSERT INTO mail_accounts (email, display_name, password_hash, role) VALUES ($1, $2, $3, $4) RETURNING id, email, display_name, role, is_active, created_at`,
      [email, displayName, await bcrypt.hash(password, 12), role],
    );
    return sendJson(res, 201, { item: { ...item, unread: 0, total: 0 } });
  }

  if ((method === 'PATCH' || method === 'PUT') && id !== null) {
    const input = await jsonBody(req);
    const current = await one('SELECT id, role, is_active FROM mail_accounts WHERE id = $1', [id]);
    if (!current) fail(404, 'not_found');
    const nextRole = input.role !== undefined ? (input.role === 'admin' ? 'admin' : 'user') : current.role;
    const nextActive = input.is_active !== undefined ? !!input.is_active : current.is_active;
    if (current.role === 'admin' && current.is_active && (nextRole !== 'admin' || !nextActive) && (await otherActiveAdmins(id)) === 0) {
      fail(409, 'last_admin');
    }
    if (input.password !== undefined) {
      const password = str(input.password);
      if (password.length < MIN_PASSWORD || password.length > MAX_PASSWORD) fail(422, 'validation', { fields: { password: 'invalid' } });
      await query('UPDATE mail_accounts SET password_hash = $1 WHERE id = $2', [await bcrypt.hash(password, 12), id]);
    }
    if (input.is_active !== undefined) await query('UPDATE mail_accounts SET is_active = $1 WHERE id = $2', [nextActive, id]);
    if (input.display_name !== undefined) await query('UPDATE mail_accounts SET display_name = $1 WHERE id = $2', [clip(str(input.display_name).trim(), 120), id]);
    if (input.role !== undefined) await query('UPDATE mail_accounts SET role = $1 WHERE id = $2', [nextRole, id]);
    const item = await one(`SELECT ${ACCOUNT_COLS} FROM mail_accounts m WHERE m.id = $1`, [id]);
    return sendJson(res, 200, { item });
  }

  if (method === 'DELETE' && id !== null) {
    const current = await one('SELECT id, role, is_active FROM mail_accounts WHERE id = $1', [id]);
    if (!current) fail(404, 'not_found');
    if (current.role === 'admin' && current.is_active && (await otherActiveAdmins(id)) === 0) fail(409, 'last_admin');
    await query('DELETE FROM mail_accounts WHERE id = $1', [id]);
    return sendJson(res, 200, { ok: true });
  }

  fail(405, 'method_not_allowed');
}
