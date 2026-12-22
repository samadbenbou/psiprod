// @ts-check
/**
 * Browser notifications for new mail when the webmail is closed (Web Push, RFC 8030 + VAPID RFC 8292).
 * The push carries no content: the service worker (frontend/public/mail-sw.js) asks this API for the sender and
 * subject with the user's own session, so nothing about the message passes through the browser vendor's servers.
 */
import crypto from 'node:crypto';
import { one, query, rows } from './db.js';
import { latestNotice } from './team-notices.js';
import { fail, jsonBody, sendJson, str } from './http.js';

// Only real push services: the endpoint comes from the browser and this server sends requests to it.
const PUSH_HOSTS = /(^|\.)(fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com|push\.apple\.com)$/;

function validEndpoint(/** @type {string} */ s) {
  if (!s || s.length > 1000) return false;
  try {
    const u = new URL(s);
    return u.protocol === 'https:' && !u.port && !u.username && PUSH_HOSTS.test(u.hostname);
  } catch {
    return false;
  }
}

/** Key pair of this installation, created once and kept in the meta table (never returned by the settings API). */
async function vapidKeys() {
  let row = await one(`SELECT value FROM meta WHERE "key" = 'mail_vapid_jwk'`);
  if (!row) {
    const { privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
    await query(`INSERT INTO meta ("key", value) VALUES ('mail_vapid_jwk', $1) ON CONFLICT ("key") DO NOTHING`, [JSON.stringify(privateKey.export({ format: 'jwk' }))]);
    row = await one(`SELECT value FROM meta WHERE "key" = 'mail_vapid_jwk'`);
  }
  const jwk = JSON.parse(row.value);
  const publicKey = Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x, 'base64url'), Buffer.from(jwk.y, 'base64url')]).toString('base64url');
  return { publicKey, privateKey: crypto.createPrivateKey({ key: jwk, format: 'jwk' }) };
}

/** Wake every subscribed browser of an account, for a new mail or a team notice. Expired subscriptions are removed. @param {number} accountId */
export async function pushNewMail(accountId) {
  const subs = await rows('SELECT id, endpoint FROM mail_push_subscriptions WHERE account_id = $1 ORDER BY id DESC LIMIT 20', [accountId]);
  if (!subs.length) return;
  const { publicKey, privateKey } = await vapidKeys();
  const b64 = (/** @type {unknown} */ o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  await Promise.all(
    subs.map(async (/** @type {any} */ s) => {
      if (!validEndpoint(s.endpoint)) return;
      const unsigned = `${b64({ typ: 'JWT', alg: 'ES256' })}.${b64({ aud: new URL(s.endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: 'https://www.psiprod.com' })}`;
      const jwt = `${unsigned}.${crypto.sign('sha256', Buffer.from(unsigned), { key: privateKey, dsaEncoding: 'ieee-p1363' }).toString('base64url')}`;
      try {
        const r = await fetch(s.endpoint, {
          method: 'POST',
          redirect: 'error',
          headers: { Authorization: `vapid t=${jwt}, k=${publicKey}`, TTL: '86400', Urgency: 'high', 'Content-Length': '0' },
          signal: AbortSignal.timeout(8000),
        });
        if (r.status === 404 || r.status === 410) await query('DELETE FROM mail_push_subscriptions WHERE id = $1', [s.id]);
        else if (!r.ok) console.error('PSIPROD mail push refused:', r.status);
      } catch (e) {
        console.error('PSIPROD mail push failed:', /** @type {Error} */ (e)?.message);
      }
    }),
  );
}

/**
 * GET  /api/mail/push           { public_key }
 * GET  /api/mail/push/latest    newest unread message, or `notice` when a colleague's event is newer; read by the service worker
 * POST /api/mail/push           { endpoint } subscribe this browser
 * POST /api/mail/push/remove    { endpoint }
 * @param {import('node:http').IncomingMessage & { body?: unknown }} req @param {import('node:http').ServerResponse} res
 * @param {import('./calendar-store.js').Account} account @param {string[]} seg @param {string} method
 */
export async function pushRoute(req, res, account, seg, method) {
  if (method === 'GET' && !seg[2]) return sendJson(res, 200, { public_key: (await vapidKeys()).publicKey });
  if (method === 'GET' && seg[2] === 'latest') {
    const item = await one(
      `SELECT id, from_address, from_name, subject, created_at FROM mail_messages
        WHERE account_id = $1 AND direction = 'inbound' AND folder = 'inbox' AND is_deleted = false AND is_archived = false AND is_read = false
        ORDER BY id DESC LIMIT 1`,
      [account.id],
    );
    return sendJson(res, 200, { item, notice: await latestNotice(account, item?.created_at) });
  }
  if (method !== 'POST') fail(405, 'method_not_allowed');
  const endpoint = str((await jsonBody(req)).endpoint).trim();
  if (seg[2] === 'remove') {
    await query('DELETE FROM mail_push_subscriptions WHERE endpoint = $1 AND account_id = $2', [endpoint, account.id]);
    return sendJson(res, 200, { ok: true });
  }
  if (!validEndpoint(endpoint)) fail(422, 'push_not_supported');
  await query(`INSERT INTO mail_push_subscriptions (account_id, endpoint) VALUES ($1, $2) ON CONFLICT (endpoint) DO UPDATE SET account_id = EXCLUDED.account_id`, [account.id, endpoint]);
  return sendJson(res, 201, { ok: true });
}
