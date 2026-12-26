// @ts-check
/**
 * PSIPROD webmail (mailboxes @psiprod.com) — Vercel + Neon Postgres + Resend only.
 *
 *   POST /api/mail/inbound            inbound webhook (header x-webhook-secret = MAIL_WEBHOOK_SECRET)
 *   POST /api/mail/inbound/resend/<token>   messages received by Resend, webmail-receiving.js
 *   POST /api/mail/login              standalone webmail session (cookie webmail_session, WEBMAIL_JWT_SECRET)
 *   POST /api/mail/login/2fa          second step of the sign-in { token, code }
 *   POST /api/mail/login/passkey/options|verify        Face ID, fingerprint (WebAuthn, see security.js)
 *   /api/mail/passkeys                the passkeys of the mailbox
 *   GET  /api/mail/me                 signed-in account
 *   /api/mail/messages|folders|drafts|send|scheduled   webmail-messages.js
 *   /api/mail/settings|2fa|signatures|uploads          preferences, security, signatures and their images
 *   /api/mail/contacts|subscriptions|push|ai   webmail-contacts.js, webmail-subscriptions.js, webmail-push.js, webmail-ai.js
 *   /api/admin/mail-accounts          account management from /admin (existing admin session); /receiving and /check: webmail-receiving.js
 *
 * The session is shared by the apps on *.psiprod.com (mail, calendar): use requireAccount() in their routes.
 */
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { waitUntil } from '@vercel/functions';
import { NOW, getSessionSecret, one, query, rateLimit, rateLimitClear, rows, scalar } from './db.js';
import { clientIp, cookies, fail, header, isEmail, isHttps, jsonBody, originOf, queryOf, sendJson, str } from './http.js';
import { apiUpload } from './media.js';
import { mySignatureRoute, teamSignaturesRoute } from './mail-signature.js';
import { mailAiRoute } from './webmail-ai.js';
import { categoryOf, unsubscribeOf } from './webmail-category.js';
import { contactsRoute } from './webmail-contacts.js';
import { subscriptionsRoute } from './webmail-subscriptions.js';
import { MAX_BODY, addressList, clip, draftsRoute, foldersRoute, htmlToText, messagesRoute, scheduledRoute, sendRoute, silenced } from './webmail-messages.js';
import { newMailboxAddress, newMailboxRole } from './mailbox.js';
import { colleagues } from './people.js';
import { pushToAdmins } from './push.js';
import { pushLatestRoute, pushNewMail, tellSnoozed } from './webmail-push.js';
import { attachmentRoute, catchUp, checkRoute, markReceived, receivedMessage, receivingRoute } from './webmail-receiving.js';
import { isSpamFor } from './webmail-spam.js';
import { alsoAdmin, mailPasskeyAdd, mailPasskeyOptions, mailPasskeySignIn, mailPasskeys, passkeySignInOptions } from './security.js';
import { renewSession } from './auth.js';
import { alsoUserPassword, onePassword } from './one-login.js';
import { twoFactorDisable, twoFactorEnable, twoFactorSetup, twoFactorStatus, twoFactorVerify } from './webmail-2fa.js';

const COOKIE = 'webmail_session';
const DOMAIN = 'psiprod.com';
const IDLE = 12 * 3600; // seconds without activity before the session ends
const MAX_AGE = 7 * 24 * 3600; // absolute session limit, seconds
const REFRESH_AFTER = 300; // re-issue the cookie at most every 5 minutes
const MIN_PASSWORD = 8;
const MAX_PASSWORD = 200;
const MFA_TTL = 600; // time to type the code after the password, seconds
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

/** "Name <a@b>", { name, address } or [{ name }] -> "Name". @param {unknown} v @returns {string} */
function displayName(v) {
  const first = Array.isArray(v) ? v[0] : v;
  const name = first && typeof first === 'object' ? str(/** @type {any} */ (first).name) : (str(first).match(/^\s*"?([^"<]*?)"?\s*</) || [])[1] || '';
  return clip(name.trim(), 190);
}

/** "Name <user@psiprod.com>" or { address } -> "user@psiprod.com" (lowercase). */
function addressOf(/** @type {unknown} */ v) {
  return addressList(v)[0] || '';
}

/* ============================================================ inbound webhook */

/** A header as text, also when the service gives a list or a parsed value. @param {Record<string, unknown>} headers @param {string} name */
function headerText(headers, name) {
  const v = Object.entries(headers).find(([k]) => k.toLowerCase() === name)?.[1];
  return typeof v === 'string' ? v : v ? JSON.stringify(v) : '';
}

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
  const fromName = displayName(pick('from', 'sender')) || clip(str(p.from_name || p.fromName).trim(), 190);
  const subject = str(pick('subject')).trim();
  const html = str(pick('html', 'body_html', 'bodyHtml'));
  let text = str(pick('text', 'body_text', 'bodyText', 'plain'));
  if (!text && !html && typeof p.body === 'string') text = p.body;
  const messageId = str(pick('message_id', 'messageId')) || h('message-id');
  const inReplyTo = str(pick('in_reply_to', 'inReplyTo')) || h('in-reply-to');
  const authResults = h('authentication-results');
  const listUnsubscribe = headerText(hdr, 'list-unsubscribe');
  const listUnsubscribePost = headerText(hdr, 'list-unsubscribe-post');
  const precedence = h('precedence');
  const attachments = Array.isArray(p.attachments) ? /** @type {unknown[]} */ (p.attachments) : [];
  return { from, fromName, to, cc, subject, html, text, messageId: clip(messageId.trim(), 500), inReplyTo: clip(inReplyTo.trim(), 500), authResults, listUnsubscribe, listUnsubscribePost, precedence, attachments };
}

/**
 * POST /api/mail/inbound — called by a forwarding service. Resend calls /api/mail/inbound/resend/<token> instead.
 * Verified with `x-webhook-secret: MAIL_WEBHOOK_SECRET` (or `Authorization: Bearer <secret>`).
 * A @psiprod.com address without a mailbox is read at contact@psiprod.com. Without that mailbox the answer is 503: the sender tries again.
 * @param {import('node:http').IncomingMessage & { body?: unknown }} req
 * @param {import('node:http').ServerResponse} res
 * @param {string[]} seg
 * @param {string} method
 */
export async function inboundMailRoute(req, res, seg, method) {
  if (method !== 'POST') fail(405, 'method_not_allowed');
  if (seg[2] === 'resend') {
    const got = await receivedMessage(seg[3] || '', await jsonBody(req));
    return sendJson(res, 200, got ? await storeReceived(got) : { ok: true, ignored: true });
  }
  const expected = (process.env.MAIL_WEBHOOK_SECRET || '').trim();
  if (!expected) fail(503, 'webhook_not_configured');
  const auth = header(req, 'authorization');
  const bearer = auth.toLowerCase().startsWith('bearer ') ? auth.slice(7).trim() : '';
  const given = header(req, 'x-webhook-secret') || header(req, 'x-mail-webhook-secret') || bearer;
  if (!given || !safeEqual(given, expected)) fail(401, 'unauthorized');

  return sendJson(res, 200, await storeInbound(inboundFields(await jsonBody(req))));
}

/** @param {NonNullable<Awaited<ReturnType<typeof receivedMessage>>>} got */
async function storeReceived(got) {
  const stored = await storeInbound(inboundFields(got.message), addressList(got.recipients), got.id);
  await markReceived(got.id);
  return stored;
}

/**
 * Stores a message in the mailbox of each recipient. The addresses @psiprod.com that have no active mailbox are read at
 * contact@psiprod.com, never in the mailbox of a person.
 * @param {ReturnType<typeof inboundFields>} f @param {string[]} [recipients] when known apart from "To" @param {string} [receivedId] id of the message at Resend
 */
async function storeInbound(f, recipients = [], receivedId) {
  const asked = recipients.length ? recipients : [...f.to, ...f.cc];
  /** @type {{ id: number, email: string }[]} */
  const accounts = await rows('SELECT id, email FROM mail_accounts WHERE email = ANY($1) AND is_active = true ORDER BY id', [asked]);
  const unknown = asked.some((a) => a.endsWith(`@${DOMAIN}`) && !accounts.some((m) => m.email === a));
  if ((unknown || !accounts.length) && !accounts.some((m) => m.email === WEBSITE_MAILBOX)) {
    const shared = await sharedMailbox();
    if (shared) accounts.push(shared);
    else if (!accounts.length) fail(503, 'no_shared_mailbox');
  }
  const stored = [];
  for (const account of accounts) stored.push(await storeInMailbox(account, f, receivedId));
  return stored[0];
}

/** @param {{ id: number }} account @param {ReturnType<typeof inboundFields>} f @param {string} [receivedId] */
async function storeInMailbox(account, f, receivedId) {
  if (f.messageId) {
    // Some services drop the angle brackets of the Message-ID.
    const bare = f.messageId.replace(/^<|>$/g, '');
    const dup = await one('SELECT id FROM mail_messages WHERE account_id = $1 AND message_id IN ($2, $3) LIMIT 1', [account.id, bare, `<${bare}>`]);
    if (dup) return { ok: true, id: dup.id, duplicate: true };
  }

  const html = clip(f.html, MAX_BODY);
  let text = clip(f.text, MAX_BODY);
  if (!text && html) text = clip(htmlToText(html), MAX_BODY);

  const isSpam = await isSpamFor(account.id, { from: f.from, subject: f.subject, text, html, authResults: f.authResults });

  const unsub = unsubscribeOf({ ...f, text, html });
  // The tab this mailbox chose for the sender wins, and people it writes to are always in Primary.
  const known = await one(
    `SELECT (SELECT category FROM mail_category_rules WHERE account_id = $1 AND address = $2) AS own,
            EXISTS (SELECT 1 FROM mail_messages WHERE account_id = $1 AND direction = 'outbound' AND position($2 IN lower(to_addresses)) > 0) AS written`,
    [account.id, f.from.toLowerCase()],
  );
  const category = known.own ?? (known.written ? '' : categoryOf({ ...f, listed: !!(unsub.url || unsub.mail) }));

  const row = await one(
    `INSERT INTO mail_messages (account_id, direction, from_address, to_addresses, cc_addresses, subject, body_text, body_html, message_id, in_reply_to, folder, is_spam, from_name, resend_id, category, unsub_url, unsub_mail, unsub_post)
     VALUES ($1, 'inbound', $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17) RETURNING id`,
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
      isSpam,
      f.fromName,
      receivedId || null,
      category,
      unsub.url,
      unsub.mail,
      unsub.post,
    ],
  );

  for (const raw of f.attachments.slice(0, 20)) {
    const a = raw && typeof raw === 'object' ? /** @type {Record<string, any>} */ (raw) : {};
    const filename = clip(str(a.filename || a.name || 'attachment').trim() || 'attachment', 255);
    const mime = clip(str(a.content_type || a.contentType || a.mime_type || a.mimeType || 'application/octet-stream'), 190);
    const size = Math.max(0, Math.min(2 ** 31 - 1, Number(a.size || a.size_bytes || 0) || 0));
    await query('INSERT INTO mail_attachments (message_id, filename, mime_type, size_bytes, provider_id) VALUES ($1, $2, $3, $4, $5)', [row.id, filename, mime, size, receivedId ? clip(str(a.id), 80) : '']);
  }

  const note = { title: f.fromName || f.from, body: f.subject, url: '/mail', tag: `mail-${row.id}`, channel: /** @type {const} */ ('mail') };
  if (!isSpam && !(await silenced(account.id, row.id))) waitUntil(tellOfMail(account.id, f, note, category).catch((e) => console.error('PSIPROD mail push failed:', e?.message)));
  return { ok: true, id: row.id };
}

/**
 * A new mail on the devices of its mailbox. contact@ belongs to the whole team: the admin users are told too, whatever mailbox is open on their phone,
 * and once per device. The answer of a client to a website message goes to those who read these messages, other mails (except promotions) to administrators.
 * @param {number} accountId @param {ReturnType<typeof inboundFields>} f @param {import('./push.js').Note} note @param {string} category
 */
async function tellOfMail(accountId, f, note, category) {
  const shared = await one('SELECT 1 AS ok FROM mail_accounts WHERE id = $1 AND email = $2', [accountId, WEBSITE_MAILBOX]);
  if (!shared || category) return pushNewMail(accountId, note);
  const asked = await one(
    `SELECT m.id FROM messages m WHERE lower(m.email) = lower($2) AND EXISTS (SELECT 1 FROM mail_messages s
        WHERE s.account_id = $1 AND s.direction = 'outbound' AND s.folder NOT IN ('drafts', 'scheduled') AND s.in_reply_to LIKE '<website-' || m.id || '-%') ORDER BY m.id DESC LIMIT 1`,
    [accountId, f.from],
  );
  const section = asked ? 'inbox' : 'users';
  pushToAdmins(section, asked ? 'answer' : 'mail', { name: note.title, text: note.body, url: asked ? `/admin/messages?id=${asked.id}` : note.url, tag: note.tag });
  return pushNewMail(accountId, note, section);
}

/** Mailbox of the website and of every address that has no mailbox of its own. */
export const WEBSITE_MAILBOX = `contact@${DOMAIN}`;
/** @returns {Promise<{ id: number, email: string } | null>} */
const sharedMailbox = () => one('SELECT id, email FROM mail_accounts WHERE email = $1 AND is_active = true', [WEBSITE_MAILBOX]);

/**
 * Puts a message of the website's contact form in the inbox of contact@psiprod.com (without that mailbox it is
 * only in the admin), as if the client had written it: "Reply" answers the client from the business address.
 * @param {{ from: string, fromName: string, subject: string, text: string, messageId: string }} m
 *   messageId is also the one of the e-mail sent by the website, so a copy forwarded here is not stored twice.
 */
export async function receiveWebsiteMessage(m) {
  const account = await sharedMailbox();
  if (!account) return;
  const from = m.from.toLowerCase();
  const isSpam = await isSpamFor(account.id, { from, subject: m.subject, text: m.text, html: '' });
  const row = await one(
    `INSERT INTO mail_messages (account_id, direction, from_address, to_addresses, subject, body_text, message_id, folder, is_spam, from_name)
     VALUES ($1, 'inbound', $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
    [account.id, from, WEBSITE_MAILBOX, m.subject, m.text, m.messageId, isSpam ? 'spam' : 'inbox', isSpam, m.fromName],
  );
  // The admin users are told by pushToAdmins('inbox'): their devices do not ring twice.
  if (!isSpam) waitUntil(pushNewMail(account.id, { title: m.fromName, body: m.subject, url: '/mail', tag: `mail-${row.id}`, channel: 'mail' }, 'inbox').catch((e) => console.error('PSIPROD mail push failed:', e?.message)));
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
  const build = (/** @type {string} */ v, /** @type {number | undefined} */ age, /** @type {string} */ domain) =>
    [`${COOKIE}=${v}`, 'Path=/', 'HttpOnly', 'SameSite=Lax', domain && `Domain=${domain}`, isHttps(req) && 'Secure', age !== undefined && `Max-Age=${age}`].filter(Boolean).join('; ');
  const host = new URL(originOf(req)).hostname;
  const shared = host === DOMAIN || host.endsWith(`.${DOMAIN}`);
  // Shared by mail. and calendar.psiprod.com; the older cookie of a single host is removed so it never shadows it.
  const next = shared ? [build('', 0, ''), build(value, maxAge, DOMAIN)] : [build(value, maxAge, '')];
  const prev = res.getHeader('Set-Cookie');
  res.setHeader('Set-Cookie', [...(Array.isArray(prev) ? prev : prev ? [String(prev)] : []), ...next]);
}

/**
 * @param {import('node:http').IncomingMessage} req
 * @param {import('node:http').ServerResponse} res
 * @param {{ id: number, password_hash: string }} account
 * @param {number} [issuedAt] @param {number} [since] when the person last proved who they are, if the session of the admin opened this one
 */
async function startSession(req, res, account, issuedAt, since) {
  const data = { mid: account.id, pv: passwordVersion(account.password_hash), iat: issuedAt ?? now(), seen: now(), ...(since ? { since } : {}) };
  const payload = b64(JSON.stringify(data));
  setCookie(req, res, `${payload}.${await sign(payload)}`, MAX_AGE);
}

/** Content of a value signed by sign(), or null. @param {string} raw */
async function readSigned(raw) {
  if (!raw || !raw.includes('.')) return null;
  const [payload, mac] = raw.split('.', 2);
  const expected = Buffer.from(await sign(payload));
  const given = Buffer.from(mac);
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return null;
  try {
    return /** @type {{ mid?: number, mfa?: number, exp?: number, pv?: string, iat?: number, seen?: number, since?: number }} */ (JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')));
  } catch {
    return null;
  }
}

/** @param {Record<string, any>} a */
const publicAccount = (a) => ({ id: a.id, email: a.email, display_name: a.display_name, role: a.role });

/** @param {import('node:http').IncomingMessage} req @param {import('node:http').ServerResponse} res */
export function endMailSession(req, res) {
  setCookie(req, res, '', 0);
}

/**
 * The signed-in account, or null. Refreshes the idle timer. A password reset or a disabled
 * account ends the session immediately.
 * @param {import('node:http').IncomingMessage} req
 * @param {import('node:http').ServerResponse} res
 * @returns {Promise<{ id: number, email: string, display_name: string, role: string } | null>}
 */
export async function currentAccount(req, res) {
  const data = await readSigned(cookies(req)[COOKIE]);
  if (!data || !data.mid) return null;
  const t = now();
  if (!data.seen || !data.iat || t - data.seen > IDLE || t - data.iat > MAX_AGE) {
    endMailSession(req, res);
    return null;
  }
  const account = await one('SELECT id, email, display_name, role, password_hash, is_active FROM mail_accounts WHERE id = $1', [data.mid]);
  if (!account || !account.is_active || passwordVersion(account.password_hash) !== data.pv) {
    endMailSession(req, res);
    return null;
  }
  if (t - data.seen > REFRESH_AFTER) await startSession(req, res, account, data.iat, data.since);
  return publicAccount(account);
}

/** The signed-in mailbox, and when its owner last proved who they are (one-login.js). @param {import('node:http').IncomingMessage} req @param {import('node:http').ServerResponse} res */
export async function mailSession(req, res) {
  const account = await currentAccount(req, res);
  const data = account && (await readSigned(cookies(req)[COOKIE]));
  return account && data ? { account, since: Number(data.since ?? data.iat) } : null;
}

/**
 * Opens a mailbox, or asks for its code when it uses two-step verification.
 * @param {import('node:http').IncomingMessage} req @param {import('node:http').ServerResponse} res
 * @param {Record<string, any>} account @param {number} [since]
 */
export async function openMailbox(req, res, account, since) {
  if (account.totp_enabled) {
    const payload = b64(JSON.stringify({ mfa: account.id, pv: passwordVersion(account.password_hash), exp: now() + MFA_TTL }));
    return sendJson(res, 200, { two_factor: true, token: `${payload}.${await sign(payload)}` });
  }
  await startSession(req, res, /** @type {any} */ (account), undefined, since);
  return sendJson(res, 200, { user: publicAccount(account) });
}

/**
 * The password typed for the admin is also the one of the mailbox with that address: opened too, unless it asks for a code.
 * @param {import('node:http').IncomingMessage} req @param {import('node:http').ServerResponse} res @param {string} email @param {string} password
 */
export async function alsoMailbox(req, res, email, password) {
  const account = await one('SELECT id, password_hash FROM mail_accounts WHERE lower(email) = lower($1) AND is_active AND NOT totp_enabled', [email]);
  if (account && (await bcrypt.compare(password, account.password_hash))) await startSession(req, res, /** @type {any} */ (account));
}

/** @param {import('node:http').IncomingMessage} req @param {import('node:http').ServerResponse} res */
export async function requireAccount(req, res) {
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

  if (action === 'inbound') return inboundMailRoute(req, res, seg, method);

  if (method !== 'GET' && header(req, 'x-requested-with') !== 'psiprod') fail(403, 'csrf_check_failed');

  if (action === 'login' && seg[2] === '2fa' && method === 'POST') {
    const input = await jsonBody(req);
    const data = await readSigned(str(input.token));
    if (!data?.mfa || !data.exp || data.exp < now()) fail(401, 'two_factor_expired');
    const account = await one('SELECT id, email, display_name, role, password_hash, is_active FROM mail_accounts WHERE id = $1', [data.mfa]);
    if (!account?.is_active || passwordVersion(account.password_hash) !== data.pv) fail(401, 'two_factor_expired');
    if (!(await rateLimit('webmail_2fa', String(account.id), 5, 900))) fail(429, 'too_many_attempts');
    if (!(await twoFactorVerify(account.id, str(input.code).slice(0, 40)))) fail(401, 'invalid_code');
    await rateLimitClear('webmail_2fa', String(account.id));
    await startSession(req, res, account);
    return sendJson(res, 200, { user: publicAccount(account) });
  }

  if (action === 'login' && seg[2] === 'passkey' && method === 'POST') {
    if (!(await rateLimit('webmail_passkey', clientIp(req), 40, 900))) fail(429, 'too_many_attempts');
    if (seg[3] === 'options') return sendJson(res, 200, await passkeySignInOptions(req, 'mail_webauthn_auth'));
    if (seg[3] !== 'verify') fail(404, 'not_found');
    const id = await mailPasskeySignIn(req, await jsonBody(req));
    const account = await one('SELECT id, email, display_name, role, password_hash, is_active FROM mail_accounts WHERE id = $1', [id]);
    if (!account?.is_active) fail(401, 'passkey_unknown');
    // The phone has checked the face, finger or screen lock: no second code, as in the admin.
    await startSession(req, res, account);
    return sendJson(res, 200, { user: publicAccount(account) });
  }

  if (action === 'login' && !seg[2] && method === 'POST') {
    const ip = clientIp(req);
    if (!(await rateLimit('webmail_login', ip, 10, 900))) fail(429, 'too_many_attempts');
    const input = await jsonBody(req);
    let email = str(input.email).trim().toLowerCase();
    if (email && !email.includes('@')) email += `@${DOMAIN}`;
    const password = str(input.password);
    const account = isEmail(email) ? await one('SELECT id, email, display_name, role, password_hash, is_active, totp_enabled FROM mail_accounts WHERE email = $1', [email]) : null;
    const ok = !!account && account.is_active && password.length > 0 && password.length <= MAX_PASSWORD && (await bcrypt.compare(password, account.password_hash));
    if (!ok) {
      if (!account) await bcrypt.compare(password.slice(0, MAX_PASSWORD), DUMMY_HASH);
      fail(401, 'invalid_credentials');
    }
    await rateLimitClear('webmail_login', ip);
    if (!account.totp_enabled) await alsoAdmin(req, res, account.email, password, input.remember === true);
    return openMailbox(req, res, account);
  }

  if (action === 'me' && method === 'GET') {
    const account = await currentAccount(req, res);
    return account ? sendJson(res, 200, { user: account }) : fail(401, 'unauthorized');
  }

  const account = await requireAccount(req, res);

  if (action === 'messages') {
    if (method === 'GET') waitUntil(catchUp(storeReceived).catch((e) => console.error('PSIPROD mail catch-up failed:', e?.message)));
    waitUntil(tellSnoozed().catch((e) => console.error('PSIPROD snoozed mail failed:', e?.message)));
    return messagesRoute(req, res, account, seg, method);
  }
  if (action === 'attachments' && method === 'GET') return attachmentRoute(res, account, seg[2] || '');
  if (action === 'folders') return foldersRoute(req, res, account, seg, method);
  if (action === 'drafts') return draftsRoute(req, res, account, seg, method);
  if (action === 'scheduled') return scheduledRoute(req, res, account, seg, method);
  if (action === 'subscriptions') return subscriptionsRoute(req, res, account, method);
  if (action === 'contacts') return contactsRoute(req, res, account, seg, method);
  if (action === 'push') return pushLatestRoute(res, account, seg, method);
  if (action === 'ai') return mailAiRoute(req, res, account, method);
  if (action === '2fa' && method === 'POST') return twoFactorRoute(req, res, account, seg[2] || '');
  if (action === 'passkeys') {
    if (seg[2] === 'options' && method === 'POST') return sendJson(res, 200, await mailPasskeyOptions(req, account));
    if (!seg[2] && method === 'POST') await mailPasskeyAdd(req, account, await jsonBody(req));
    else if (/^\d{1,9}$/.test(seg[2] || '') && method === 'DELETE') await query('DELETE FROM mail_passkeys WHERE id = $1 AND account_id = $2', [Number(seg[2]), account.id]);
    else if (seg[2] || method !== 'GET') fail(405, 'method_not_allowed');
    return sendJson(res, 200, { items: await mailPasskeys(account.id) });
  }
  if (action === 'uploads' && method === 'POST') {
    if (!(await rateLimit('mail_upload', String(account.id), 30, 3600))) fail(429, 'too_many_requests');
    const file = await apiUpload(req);
    return sendJson(res, 201, { url: new URL(file.path, originOf(req)).href, name: file.name, mime: file.mime });
  }
  if (action === 'send' && method === 'POST') return sendRoute(req, res, account);
  if (action === 'settings') return settingsRoute(req, res, account, seg, method);
  if (action === 'signatures') return signaturesRoute(req, res, account, seg, method);
  fail(404, 'not_found');
}

const SETTINGS_COLS = 'layout, language, theme, conversation_view, always_bcc, ai_tone, ai_instructions';

/** @param {number} accountId */
async function settingsOf(accountId) {
  await query('INSERT INTO mail_settings (account_id) VALUES ($1) ON CONFLICT (account_id) DO NOTHING', [accountId]);
  return one(`SELECT ${SETTINGS_COLS} FROM mail_settings WHERE account_id = $1`, [accountId]);
}

/** The current password, asked again before a security change. @param {number} accountId @param {string} password */
async function confirmPassword(accountId, password) {
  if (!(await rateLimit('webmail_confirm', String(accountId), 10, 900))) fail(429, 'too_many_attempts');
  const row = await one('SELECT password_hash FROM mail_accounts WHERE id = $1', [accountId]);
  if (!password || password.length > MAX_PASSWORD || !(await bcrypt.compare(password, row.password_hash))) fail(422, 'invalid_password');
  await rateLimitClear('webmail_confirm', String(accountId));
}

/**
 * GET   /api/mail/settings             { settings, two_factor, photos }: photos of the colleagues by address
 * PATCH /api/mail/settings             { layout, language, theme, conversation_view, always_bcc, ai_tone, ai_instructions, display_name }
 * POST  /api/mail/settings/password    { current_password, new_password }: the other devices are signed out
 * @param {import('node:http').IncomingMessage & { body?: unknown }} req
 * @param {import('node:http').ServerResponse} res
 * @param {{ id: number, email: string }} account
 * @param {string[]} seg
 * @param {string} method
 */
async function settingsRoute(req, res, account, seg, method) {
  if (method === 'GET') {
    const photos = Object.fromEntries([...(await colleagues()).values()].filter((p) => p.photo).map((p) => [p.email, p.photo]));
    return sendJson(res, 200, { settings: await settingsOf(account.id), two_factor: await twoFactorStatus(account.id), photos });
  }

  if (method === 'PATCH') {
    const input = await jsonBody(req);
    await settingsOf(account.id);
    /** @type {Record<string, unknown>} */
    const next = {};
    const choice = (/** @type {string} */ key, /** @type {string[]} */ allowed) => {
      if (input[key] === undefined) return;
      if (!allowed.includes(str(input[key]))) fail(422, 'validation', { fields: { [key]: 'invalid' } });
      next[key] = str(input[key]);
    };
    choice('layout', ['row', 'column']);
    choice('language', ['en', 'fr', 'ar']);
    choice('theme', ['system', 'dark', 'light']);
    choice('ai_tone', ['professional', 'friendly', 'formal', 'concise']);
    if (input.conversation_view !== undefined) next.conversation_view = !!input.conversation_view;
    if (input.ai_instructions !== undefined) next.ai_instructions = clip(str(input.ai_instructions).trim(), 1000);
    if (input.always_bcc !== undefined) {
      const bcc = str(input.always_bcc).trim().toLowerCase();
      if (bcc && !isEmail(bcc)) fail(422, 'validation', { fields: { always_bcc: 'invalid' } });
      next.always_bcc = bcc;
    }
    const keys = Object.keys(next);
    if (keys.length) await query(`UPDATE mail_settings SET ${keys.map((k, i) => `${k} = $${i + 2}`).join(', ')}, updated_at = LOCALTIMESTAMP(0) WHERE account_id = $1`, [account.id, ...Object.values(next)]);
    if (input.display_name !== undefined) await query('UPDATE mail_accounts SET display_name = $1 WHERE id = $2', [clip(str(input.display_name).trim(), 120), account.id]);
    const user = await one('SELECT id, email, display_name, role FROM mail_accounts WHERE id = $1', [account.id]);
    return sendJson(res, 200, { settings: await settingsOf(account.id), user });
  }

  if (method === 'POST' && seg[2] === 'password') {
    const input = await jsonBody(req);
    const next = str(input.new_password);
    if (next.length < MIN_PASSWORD || next.length > MAX_PASSWORD) fail(422, 'validation', { fields: { new_password: 'invalid' } });
    await confirmPassword(account.id, str(input.current_password));
    const hash = await bcrypt.hash(next, 12);
    const updated = await one(`UPDATE mail_accounts SET password_hash = $1, relogin_after = ${NOW} WHERE id = $2 RETURNING id, password_hash`, [hash, account.id]);
    if (onePassword(account.email)) await alsoUserPassword(account.email, hash);
    await startSession(req, res, updated); // this browser stays signed in, every other session ends
    return sendJson(res, 200, { ok: true });
  }

  fail(405, 'method_not_allowed');
}

/**
 * POST /api/mail/2fa/setup    { password } → { secret, uri }
 * POST /api/mail/2fa/enable   { code } → { recovery_codes }
 * POST /api/mail/2fa/disable  { password }
 * @param {import('node:http').IncomingMessage & { body?: unknown }} req @param {import('node:http').ServerResponse} res
 * @param {{ id: number, email: string }} account @param {string} step
 */
async function twoFactorRoute(req, res, account, step) {
  const input = await jsonBody(req);
  if (step === 'setup') {
    await confirmPassword(account.id, str(input.password));
    return sendJson(res, 200, await twoFactorSetup(account));
  }
  if (step === 'enable') {
    if (!(await rateLimit('webmail_2fa_setup', String(account.id), 10, 900))) fail(429, 'too_many_attempts');
    return sendJson(res, 200, { recovery_codes: await twoFactorEnable(account.id, str(input.code)), two_factor: await twoFactorStatus(account.id) });
  }
  if (step === 'disable') {
    await confirmPassword(account.id, str(input.password));
    await twoFactorDisable(account.id);
    return sendJson(res, 200, { ok: true, two_factor: await twoFactorStatus(account.id) });
  }
  fail(404, 'not_found');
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
  if (seg[2] === 'team') return mySignatureRoute(req, res, /** @type {any} */ (account), method);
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
    if (input.is_default !== undefined) {
      if (input.is_default) await query(`UPDATE mail_signatures SET is_default = false WHERE account_id = $1`, [account.id]);
      sets.push(`is_default = ${!!input.is_default}`);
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

/* ============================================================ admin: mail accounts */

const ACCOUNT_COLS = `m.id, m.email, m.display_name, m.role, m.is_active, m.totp_enabled, m.created_at,
  EXISTS (SELECT 1 FROM users u WHERE lower(u.email) = lower(m.email)) AS admin_user,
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
 * @param {Record<string, any>} me
 * @param {string[]} seg
 * @param {string} method
 */
export async function mailAccountsRoute(req, res, me, seg, method) {
  if (seg[2] === 'receiving') return receivingRoute(res, method);
  if (seg[2] === 'check') return checkRoute(res, method, storeReceived);
  if (seg[2] === 'signatures') return teamSignaturesRoute(req, res, seg, method);
  const id = seg[2] && /^\d+$/.test(seg[2]) ? Number(seg[2]) : null;

  if (method === 'GET' && id === null) {
    const [items, owners] = await Promise.all([rows(`SELECT ${ACCOUNT_COLS} FROM mail_accounts m ORDER BY m.email ASC`), colleagues()]);
    return sendJson(res, 200, { items: items.map((m) => ({ ...m, photo: owners.get(m.id)?.photo ?? '' })) });
  }

  if (method === 'POST' && id === null) {
    const input = await jsonBody(req);
    const password = str(input.password);
    if (password.length < MIN_PASSWORD || password.length > MAX_PASSWORD) fail(422, 'validation', { fields: { password: 'invalid' } });
    const email = await newMailboxAddress(input.username);
    const displayName = clip(str(input.display_name).trim(), 120) || email.split('@')[0];
    const role = await newMailboxRole(input.role);
    const item = await one(
      `INSERT INTO mail_accounts (email, display_name, password_hash, role) VALUES ($1, $2, $3, $4) RETURNING id, email, display_name, role, is_active, created_at`,
      [email, displayName, await bcrypt.hash(password, 12), role],
    );
    return sendJson(res, 201, { item: { ...item, unread: 0, total: 0 } });
  }

  if ((method === 'PATCH' || method === 'PUT') && id !== null) {
    const input = await jsonBody(req);
    const current = await one('SELECT id, email, role, is_active FROM mail_accounts WHERE id = $1', [id]);
    if (!current) fail(404, 'not_found');
    const nextRole = input.role !== undefined ? (input.role === 'admin' ? 'admin' : 'user') : current.role;
    const nextActive = input.is_active !== undefined ? !!input.is_active : current.is_active;
    if (current.role === 'admin' && current.is_active && (nextRole !== 'admin' || !nextActive) && (await otherActiveAdmins(id)) === 0) {
      fail(409, 'last_admin');
    }
    if (current.email === WEBSITE_MAILBOX && !nextActive) fail(409, 'shared_mailbox');
    if (input.password !== undefined) {
      const password = str(input.password);
      if (password.length < MIN_PASSWORD || password.length > MAX_PASSWORD) fail(422, 'validation', { fields: { password: 'invalid' } });
      const hash = await bcrypt.hash(password, 12);
      await query(`UPDATE mail_accounts SET password_hash = $1, relogin_after = ${NOW} WHERE id = $2`, [hash, id]);
      if (input.both && (await alsoUserPassword(current.email, hash)) === Number(me.id)) await renewSession(req, res, Number(me.id));
      await query('DELETE FROM mail_passkeys WHERE account_id = $1', [id]); // whoever had access before must know the new password
    }
    if (input.reset_two_factor) {
      await twoFactorDisable(id);
      await query('DELETE FROM mail_passkeys WHERE account_id = $1', [id]);
    }
    if (input.is_active !== undefined) await query('UPDATE mail_accounts SET is_active = $1 WHERE id = $2', [nextActive, id]);
    if (input.display_name !== undefined) await query('UPDATE mail_accounts SET display_name = $1 WHERE id = $2', [clip(str(input.display_name).trim(), 120), id]);
    if (input.role !== undefined) await query('UPDATE mail_accounts SET role = $1 WHERE id = $2', [nextRole, id]);
    const item = await one(`SELECT ${ACCOUNT_COLS} FROM mail_accounts m WHERE m.id = $1`, [id]);
    return sendJson(res, 200, { item });
  }

  if (method === 'DELETE' && id !== null) {
    const current = await one('SELECT id, email, role, is_active FROM mail_accounts WHERE id = $1', [id]);
    if (!current) fail(404, 'not_found');
    if (current.role === 'admin' && current.is_active && (await otherActiveAdmins(id)) === 0) fail(409, 'last_admin');
    if (current.email === WEBSITE_MAILBOX) fail(409, 'shared_mailbox');
    await query('DELETE FROM mail_accounts WHERE id = $1', [id]);
    return sendJson(res, 200, { ok: true });
  }

  fail(405, 'method_not_allowed');
}
