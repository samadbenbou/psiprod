// @ts-check
/**
 * Receiving @psiprod.com e-mail with Resend.
 *   MX record of psiprod.com -> Resend -> POST /api/mail/inbound/resend/<token> -> the message is read from Resend's API
 *   and stored by webmail.js. The webhook only carries an id: a forged call can never add a message that Resend did not receive.
 *
 *   GET  /api/admin/mail-accounts/receiving   what is ready and what is missing
 *   POST /api/admin/mail-accounts/receiving   turns receiving on at Resend and creates the webhook (can be repeated).
 *                                             The MX record is the only step left to the owner of the DNS.
 */
import crypto from 'node:crypto';
import { resolveMx } from 'node:dns/promises';
import { one, query, rateLimit, rows } from './db.js';
import { fail, sendJson, str } from './http.js';

const DOMAIN = 'psiprod.com';
const HOOK = `https://mail.${DOMAIN}/api/mail/inbound/resend/`;
const MAX_HTML = 2_000_000;

/** @param {string} method @param {string} path @param {unknown} [body] @returns {Promise<{ status: number, data: any }>} */
async function resend(method, path, body) {
  const key = (process.env.RESEND_API_KEY || '').trim();
  if (!key) fail(503, 'mail_not_configured');
  const r = await fetch(`https://api.resend.com/${path}`, {
    method,
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(15_000),
  }).catch(() => null);
  if (!r) return { status: 599, data: {} };
  return { status: r.status, data: await r.json().catch(() => ({})) };
}

/** Same as resend(), for the setup: a refusal is explained to the administrator. @param {string} method @param {string} path @param {unknown} [body] */
async function setup(method, path, body) {
  const { status, data } = await resend(method, path, body);
  if (status < 300) return data;
  console.error('PSIPROD Resend setup refused:', method, path.split('/')[0], status, str(data?.message).slice(0, 200));
  if (status === 401 || status === 403) fail(503, 'needs_full_access');
  return fail(502, 'resend_failed', { message: str(data?.message).slice(0, 200) });
}

/** Secret part of the webhook address, made once. */
async function hookToken() {
  await query(`INSERT INTO meta ("key", value) VALUES ('mail_inbound_token', $1) ON CONFLICT ("key") DO NOTHING`, [crypto.randomBytes(24).toString('base64url')]);
  return str((await one(`SELECT value FROM meta WHERE "key" = 'mail_inbound_token'`))?.value);
}

/* ============================================================ incoming messages */

/**
 * The message a webhook call announces, or null when there is nothing to store.
 * @param {string} token @param {Record<string, any>} event
 */
export async function receivedMessage(token, event) {
  const digest = (/** @type {string} */ s) => crypto.createHash('sha256').update(s).digest();
  if (!crypto.timingSafeEqual(digest(token), digest(await hookToken()))) fail(401, 'unauthorized');
  const id = str(event.data?.email_id);
  return event.type === 'email.received' ? readReceived(id) : null;
}

/** A received message, read at Resend, or null when it does not exist there. @param {string} id */
async function readReceived(id) {
  if (!/^[\w-]{10,80}$/.test(id)) return null;
  let r = await resend('GET', `emails/receiving/${id}`);
  // Images are inside the HTML; without them when the message would be too long to keep.
  if (r.status === 200 && str(r.data.html).length > MAX_HTML) r = await resend('GET', `emails/receiving/${id}?html_format=cid`);
  if (r.status === 404) return null;
  if (r.status !== 200) {
    console.error('PSIPROD received message not read:', r.status);
    return fail(502, 'resend_failed'); // Resend calls again later
  }
  const auth = r.data.authentication;
  return {
    id,
    message: {
      ...r.data,
      headers: { ...r.data.headers, ...(auth ? { 'authentication-results': ['spf', 'dkim', 'dmarc'].map((k) => `${k}=${auth[k]}`).join('; ') } : {}) },
      attachments: (r.data.attachments || []).filter((/** @type {any} */ a) => !(a.content_disposition === 'inline' && a.content_id && str(a.content_type).startsWith('image/'))),
    },
    /** Addresses the message was delivered to: also right for Bcc and forwarded messages. @type {string[]} */
    recipients: r.data.received_for || [],
  };
}

/* ============================================================ nothing is lost: what Resend received, compared with the mailboxes */

/** @typedef {NonNullable<Awaited<ReturnType<typeof receivedMessage>>>} Received */
/** @typedef {{ id: string, from: string, to: string[], subject: string, created_at: string, message_id: string }} Listed */

/** Remembers that a message was stored: one deleted later by its owner is not brought back. @param {string} id */
export const markReceived = (id) => query('INSERT INTO mail_received (resend_id) VALUES ($1) ON CONFLICT (resend_id) DO NOTHING', [id]);

/** The last messages received by Resend that are in no mailbox. @returns {Promise<Listed[]>} */
async function missingMessages() {
  /** @type {Listed[]} */
  const list = (await setup('GET', 'emails/receiving?limit=100')).data || [];
  // The webhook of a message that has just arrived may still be running.
  const settled = list.filter((m) => Date.now() - Date.parse(m.created_at) > 120_000);
  const known = new Set(
    (
      await rows(
        `SELECT resend_id AS k FROM mail_received WHERE resend_id = ANY($1)
         UNION SELECT resend_id FROM mail_messages WHERE resend_id = ANY($1)
         UNION SELECT btrim(message_id, '<>') FROM mail_messages WHERE direction = 'inbound' AND message_id = ANY($2)`,
        [settled.map((m) => m.id), settled.flatMap((m) => [bare(m.message_id), `<${bare(m.message_id)}>`])],
      )
    ).map((r) => r.k),
  );
  return settled.filter((m) => !known.has(m.id) && !(m.message_id && known.has(bare(m.message_id))));
}
const bare = (/** @type {unknown} */ id) => str(id).trim().replace(/^<|>$/g, '');

/** @param {Listed[]} list @param {(got: Received) => Promise<unknown>} store @returns {Promise<number>} number of messages put in a mailbox */
async function recover(list, store) {
  let n = 0;
  for (const m of [...list].reverse().slice(0, 20)) {
    const got = await readReceived(m.id);
    if (!got) continue;
    await store(got);
    n++;
  }
  return n;
}

/**
 * Brings back the messages whose webhook call failed. Runs when someone reads their mail, at most every 5 minutes for all the mailboxes.
 * Only for messages received since this check exists: older ones may have been deleted by their owner (see checkRoute).
 * @param {(got: Received) => Promise<unknown>} store
 */
export async function catchUp(store) {
  if (!(process.env.RESEND_API_KEY || '').trim() || !(await rateLimit('mail_catchup', 'all', 1, 300))) return;
  const since = Date.parse(str((await one(`SELECT value FROM meta WHERE "key" = 'mail_received_since'`))?.value));
  if (!since) return;
  const n = await recover((await missingMessages()).filter((m) => Date.parse(m.created_at) >= since), store);
  if (n) console.warn('PSIPROD received messages brought back:', n);
}

const FAILED = ['bounced', 'failed', 'suppressed', 'complained'];

/**
 * GET  /api/admin/mail-accounts/check   received messages that are in no mailbox, sent ones that were refused, and the limits of the Resend plan
 * POST /api/admin/mail-accounts/check   puts the missing ones in their mailboxes => { recovered }
 * @param {import('node:http').ServerResponse} res @param {string} method @param {(got: Received) => Promise<unknown>} store
 */
export async function checkRoute(res, method, store) {
  if (method === 'POST') return sendJson(res, 200, { recovered: await recover(await missingMessages(), store) });
  if (method !== 'GET') fail(405, 'method_not_allowed');
  const [missing, sent, usage] = await Promise.all([missingMessages(), setup('GET', 'emails?limit=100'), resend('GET', 'usage')]);
  const quota = (/** @type {any} */ q) => (q && q.limit ? { used: Number(q.used) || 0, limit: Number(q.limit) } : null);
  return sendJson(res, 200, {
    missing: missing.map((m) => ({ id: m.id, from: str(m.from), to: m.to, subject: str(m.subject), created_at: m.created_at })),
    refused: (sent.data || [])
      .filter((/** @type {any} */ m) => FAILED.includes(m.last_event))
      .map((/** @type {any} */ m) => ({ id: m.id, from: str(m.from), to: m.to, status: m.last_event, created_at: m.created_at })),
    daily: quota(usage.data?.emails?.daily),
    monthly: quota(usage.data?.emails?.monthly),
  });
}

/** Files a browser shows by itself; the others are downloaded. */
const SHOWN = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf'];

/**
 * GET /api/mail/attachments/<id>: opens the file, kept by Resend, or here until the message is sent.
 * @param {import('node:http').ServerResponse} res @param {{ id: number }} account @param {string} id
 */
export async function attachmentRoute(res, account, id) {
  const a = /^\d{1,9}$/.test(id)
    ? await one('SELECT a.id, a.message_id, a.filename, a.mime_type, a.provider_id, a.data, m.resend_id, m.direction FROM mail_attachments a JOIN mail_messages m ON m.id = a.message_id WHERE a.id = $1 AND m.account_id = $2', [Number(id), account.id])
    : null;
  if (a?.data) {
    res.statusCode = 200;
    res.setHeader('Content-Type', SHOWN.includes(a.mime_type) ? a.mime_type : 'application/octet-stream');
    res.setHeader('Content-Length', String(a.data.length));
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    res.setHeader('Content-Disposition', `${SHOWN.includes(a.mime_type) ? 'inline' : 'attachment'}; filename="${a.filename.replace(/[^\x20-\x7e]/g, '_').replace(/["\\%]/g, '')}"; filename*=UTF-8''${encodeURIComponent(a.filename)}`);
    // In pieces: Vercel refuses an answer of more than 4.5 MB in one go.
    for (let i = 0; i < a.data.length; i += 1_000_000) if (!res.write(a.data.subarray(i, i + 1_000_000))) await new Promise((go) => res.once('drain', go).once('close', go));
    return void res.end();
  }
  if (!a?.resend_id || (a.direction === 'inbound' && !a.provider_id)) fail(404, 'not_found');
  /** @type {any} */
  let data = {};
  if (a.direction === 'inbound') data = (await resend('GET', `emails/receiving/${encodeURIComponent(a.resend_id)}/attachments/${encodeURIComponent(a.provider_id)}`)).data;
  else {
    // Sent files have no id of Resend here: found by name, and by their order when two have the same one.
    const same = await rows('SELECT id FROM mail_attachments WHERE message_id = $1 AND filename = $2 ORDER BY id', [a.message_id, a.filename]);
    const list = (await resend('GET', `emails/${encodeURIComponent(a.resend_id)}/attachments`)).data;
    const named = (Array.isArray(list.data) ? list.data : []).filter((/** @type {any} */ x) => x.filename === a.filename);
    data = named[same.findIndex((x) => x.id === a.id)] || named[0] || {};
  }
  if (!/^https:\/\//.test(str(data.download_url))) fail(404, 'not_found');
  res.statusCode = 302;
  res.setHeader('Location', data.download_url);
  res.setHeader('Cache-Control', 'no-store');
  res.end();
}

/* ============================================================ setup */

async function status() {
  const mailbox = !!(await one('SELECT id FROM mail_accounts WHERE email = $1 AND is_active', [`contact@${DOMAIN}`]));
  const found = (await setup('GET', 'domains?limit=100')).data?.find((/** @type {any} */ d) => d.name === DOMAIN);
  if (!found) fail(409, 'resend_domain_missing');
  const domain = await setup('GET', `domains/${found.id}`);
  const record = domain.records?.find((/** @type {any} */ r) => r.record === 'Receiving') || null;
  const endpoint = HOOK + (await hookToken());
  const hook = (await setup('GET', 'webhooks?limit=100')).data?.find((/** @type {any} */ w) => w.endpoint === endpoint) || null;
  const mx = (await resolveMx(DOMAIN).catch(() => [])).sort((a, b) => a.priority - b.priority);
  const host = (/** @type {unknown} */ s) => str(s).toLowerCase().replace(/\.$/, '');
  const first = mx.filter((m) => m.priority === mx[0].priority);
  const pointed = !!record && first.length > 0 && first.every((m) => host(m.exchange) === host(record.value));
  return { mailbox, domain, record, hook, endpoint, mx, pointed, enabled: domain.capabilities?.receiving === 'enabled' };
}

/** @param {Awaited<ReturnType<typeof status>>} s */
const answer = (s) => ({
  mailbox: s.mailbox,
  connected: s.enabled && s.hook?.status === 'enabled',
  record: s.enabled && s.record ? { value: s.record.value, priority: s.record.priority, verified: s.record.status === 'verified' } : null,
  mx: s.mx.map((m) => ({ value: m.exchange, priority: m.priority })),
  pointed: s.pointed,
});

/** @param {import('node:http').ServerResponse} res @param {string} method */
export async function receivingRoute(res, method) {
  if (method === 'GET') return sendJson(res, 200, answer(await status()));
  if (method !== 'POST') fail(405, 'method_not_allowed');
  let s = await status();
  if (!s.enabled) await setup('PATCH', `domains/${s.domain.id}`, { capabilities: { receiving: 'enabled' } });
  if (!s.hook) await setup('POST', 'webhooks', { endpoint: s.endpoint, events: ['email.received'] });
  else if (s.hook.status !== 'enabled') await setup('PATCH', `webhooks/${s.hook.id}`, { status: 'enabled' });
  // Checking the domain puts it on "pending" for a moment, so only when the new record can be seen.
  if (s.pointed && s.record?.status !== 'verified') await setup('POST', `domains/${s.domain.id}/verify`);
  s = await status();
  return sendJson(res, 200, answer(s));
}
