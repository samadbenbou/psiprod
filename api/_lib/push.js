// @ts-check
/**
 * Notifications on phones and browsers.
 *   web   Web Push (RFC 8030, VAPID RFC 8292): browsers, and the app added to the home screen (iPhone, Android).
 *         The text is encrypted for the device (RFC 8291): the push service of the browser cannot read it.
 *   fcm   Firebase Cloud Messaging: the installed Android app. Needs FIREBASE_SERVICE_ACCOUNT, see mobile/README.md.
 *
 * A device receives what concerns the people signed in on it: a mailbox (new mail, team calendar) and, in the mobile
 * app, an admin user (website messages, live chat, applications, by role). It keeps receiving after an idle session
 * ends, and stops when the person signs out, changes their password or is deactivated.
 */
import crypto from 'node:crypto';
import { waitUntil } from '@vercel/functions';
import { one, query, rows } from './db.js';
import { fail, header, jsonBody, sendJson, str } from './http.js';
import { can } from './roles.js';

/**
 * `tag`: a newer note with the same tag replaces the older one. `channel`: the Android category, created by
 * frontend/src/lib/push.ts, so that each person chooses the sound of each one in the phone's settings.
 * @typedef {{ title: string, body: string, url: string, tag: string, channel: 'chat' | 'mail' | 'calendar' | 'site' }} Note
 */
/** @typedef {{ id: number, kind: 'web' | 'fcm', address: string, p256dh: string, auth: string, lang: 'fr' | 'en' | 'ar', in_app: boolean }} Device */

const DEVICES_EACH = 20;
const TIMEOUT = 8000;
const b64 = (/** @type {unknown} */ o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const clip = (/** @type {string} */ s, /** @type {number} */ n) => {
  const t = [...str(s).replace(/\s+/g, ' ').trim()];
  return t.length > n ? `${t.slice(0, n - 1).join('')}…` : t.join('');
};

/* ============================================================ Web Push */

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

/** Encrypts a text for one device (RFC 8291, aes128gcm). @param {string} text @param {{ p256dh: string, auth: string }} to */
export function encryptPush(text, to) {
  const device = Buffer.from(to.p256dh, 'base64url');
  const ecdh = crypto.createECDH('prime256v1');
  const own = ecdh.generateKeys();
  const hkdf = (/** @type {Buffer} */ key, /** @type {Buffer} */ salt, /** @type {Buffer} */ info, /** @type {number} */ size) => Buffer.from(crypto.hkdfSync('sha256', key, salt, info, size));
  const key = hkdf(ecdh.computeSecret(device), Buffer.from(to.auth, 'base64url'), Buffer.concat([Buffer.from('WebPush: info\0'), device, own]), 32);
  const salt = crypto.randomBytes(16);
  const cipher = crypto.createCipheriv('aes-128-gcm', hkdf(key, salt, Buffer.from('Content-Encoding: aes128gcm\0'), 16), hkdf(key, salt, Buffer.from('Content-Encoding: nonce\0'), 12));
  const size = Buffer.alloc(4);
  size.writeUInt32BE(4096);
  return Buffer.concat([salt, size, Buffer.from([own.length]), own, cipher.update(text), cipher.update(Buffer.from([2])), cipher.final(), cipher.getAuthTag()]);
}

/**
 * @param {string} endpoint @param {Buffer} [body] encrypted note; without it the service worker reads the news itself
 * @returns {Promise<boolean>} false when the subscription no longer exists
 */
export async function sendWebPush(endpoint, body) {
  if (!validEndpoint(endpoint)) return true;
  const { publicKey, privateKey } = await vapidKeys();
  const unsigned = `${b64({ typ: 'JWT', alg: 'ES256' })}.${b64({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: 'https://www.psiprod.com' })}`;
  const jwt = `${unsigned}.${crypto.sign('sha256', Buffer.from(unsigned), { key: privateKey, dsaEncoding: 'ieee-p1363' }).toString('base64url')}`;
  const r = await fetch(endpoint, {
    method: 'POST',
    redirect: 'error',
    headers: { Authorization: `vapid t=${jwt}, k=${publicKey}`, TTL: '86400', Urgency: 'high', ...(body ? { 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream' } : { 'Content-Length': '0' }) },
    ...(body ? { body: new Uint8Array(body) } : {}),
    signal: AbortSignal.timeout(TIMEOUT),
  });
  if (!r.ok && r.status !== 404 && r.status !== 410) console.error('PSIPROD web push refused:', r.status);
  return r.status !== 404 && r.status !== 410;
}

/* ============================================================ Firebase */

/** The service account key: the JSON file of Firebase, as it is or in base64. @returns {{ project_id: string, client_email: string, private_key: string } | null} */
function firebase() {
  const raw = (process.env.FIREBASE_SERVICE_ACCOUNT || '').trim();
  if (!raw) return null;
  try {
    const key = JSON.parse(raw.startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8'));
    return key.project_id && key.client_email && key.private_key ? key : null;
  } catch {
    return null;
  }
}

/** @type {{ value: string, until: number } | null} */
let access = null;

/** @param {{ client_email: string, private_key: string }} account */
async function firebaseToken(account) {
  if (access && access.until > Date.now()) return access.value;
  const iat = Math.floor(Date.now() / 1000);
  const aud = 'https://oauth2.googleapis.com/token';
  const unsigned = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({ iss: account.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging', aud, iat, exp: iat + 3600 })}`;
  const assertion = `${unsigned}.${crypto.sign('sha256', Buffer.from(unsigned), account.private_key).toString('base64url')}`;
  const r = await fetch(aud, { method: 'POST', body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }), signal: AbortSignal.timeout(TIMEOUT) });
  /** @type {any} */
  const data = await r.json().catch(() => ({}));
  if (!r.ok || !data.access_token) throw new Error(`Firebase sign-in refused: ${r.status} ${str(data.error)}`);
  access = { value: data.access_token, until: Date.now() + (Number(data.expires_in) || 3600) * 1000 - 300_000 };
  return access.value;
}

/** @param {string} token @param {Note} note @returns {Promise<boolean>} false when the app was removed from the phone */
async function sendFirebase(token, note) {
  const account = firebase();
  if (!account) return true;
  const r = await fetch(`https://fcm.googleapis.com/v1/projects/${encodeURIComponent(account.project_id)}/messages:send`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${await firebaseToken(account)}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message: {
        token,
        notification: { title: note.title, body: note.body },
        data: { url: note.url },
        android: { priority: 'HIGH', ttl: '86400s', notification: { channel_id: note.channel, tag: note.tag, notification_priority: 'PRIORITY_HIGH', default_sound: true, default_vibrate_timings: true } },
      },
    }),
    signal: AbortSignal.timeout(TIMEOUT),
  });
  if (r.ok) return true;
  const error = await r.text();
  if (r.status === 404 && error.includes('UNREGISTERED')) return false;
  console.error('PSIPROD Firebase push refused:', r.status, error.slice(0, 300));
  return true;
}

/* ============================================================ sending */

/** @param {Device[]} devices @param {(lang: Device['lang']) => Note} noteFor */
async function deliver(devices, noteFor) {
  await Promise.all(
    devices.map(async (d) => {
      const raw = noteFor(d.lang);
      const note = { ...raw, title: clip(raw.title, 120), body: raw.body.split('\n').map((l) => clip(l, 180)).filter(Boolean).slice(0, 4).join('\n') };
      try {
        const exists = d.kind === 'fcm' ? await sendFirebase(d.address, note) : await sendWebPush(d.address, encryptPush(JSON.stringify({ ...note, app: d.in_app }), d));
        if (!exists) await query('DELETE FROM push_devices WHERE id = $1', [d.id]);
      } catch (e) {
        console.error('PSIPROD push failed:', /** @type {Error} */ (e)?.message);
      }
    }),
  );
}

/** Devices of a mailbox. @param {number} accountId @param {Note} note */
export async function pushToMailbox(accountId, note) {
  await deliver(
    await rows(
      `SELECT d.* FROM push_devices d JOIN mail_accounts a ON a.id = d.account_id
        WHERE a.id = $1 AND a.is_active AND d.account_key = md5(a.password_hash) ORDER BY d.id DESC LIMIT ${DEVICES_EACH}`,
      [accountId],
    ),
    () => note,
  );
}

const LABEL = {
  message: { fr: 'Nouveau message du site', en: 'New website message', ar: 'رسالة جديدة من الموقع' },
  visitor: { fr: 'Live chat : nouveau message', en: 'Live chat: new message', ar: 'الدردشة المباشرة: رسالة جديدة' },
  chat: { fr: 'Live chat : réponse attendue', en: 'Live chat: reply needed', ar: 'الدردشة المباشرة: بانتظار الرد' },
  application: { fr: 'Nouvelle candidature', en: 'New application', ar: 'طلب توظيف جديد' },
};

/**
 * Tells the admin users whose role opens the section, after the response is sent.
 * @param {string} section @param {keyof typeof LABEL} kind @param {{ name: string, text: string, url: string, tag: string }} what
 */
export function pushToAdmins(section, kind, { name, text, url, tag }) {
  const run = async () => {
    const devices = await rows(`SELECT d.*, u.role FROM push_devices d JOIN users u ON u.id = d.user_id WHERE d.user_key = ${USER_KEY('u')} ORDER BY d.id DESC LIMIT 200`);
    await deliver(devices.filter((d) => can(d.role, section)), (lang) => ({ title: LABEL[kind][lang], body: [name, text].filter(Boolean).join('\n'), url, tag, channel: kind === 'chat' || kind === 'visitor' ? 'chat' : 'site' }));
  };
  waitUntil(run().catch((e) => console.error('PSIPROD push failed:', e?.message)));
}

/* ============================================================ devices */

/** Changes with the password and with "sign out everywhere", so that a lost phone stops receiving. */
const USER_KEY = (/** @type {string} */ t) => `md5(${t}.password_hash || ':' || COALESCE(${t}.session_epoch, 0))`;

/**
 * GET  /api/push           { public_key, firebase }
 * POST /api/push           { endpoint, p256dh, auth } or { token }, + { lang, app }: this device receives notifications for the sessions open on it
 * POST /api/push/leave     { address, from: 'mail' | 'admin' }: before signing out of one of them
 * POST /api/push/remove    { address }
 * @param {import('node:http').IncomingMessage & { body?: unknown }} req @param {import('node:http').ServerResponse} res
 * @param {string[]} seg @param {string} method
 * @param {() => Promise<{ account: { id: number } | null, user: { id: number } | null }>} sessions
 */
export async function pushRoute(req, res, seg, method, sessions) {
  if (method === 'GET' && !seg[1]) return sendJson(res, 200, { public_key: (await vapidKeys()).publicKey, firebase: !!firebase() });
  if (method !== 'POST') fail(405, 'method_not_allowed');
  if (header(req, 'x-requested-with') !== 'psiprod') fail(403, 'csrf_check_failed');
  const input = await jsonBody(req);

  // The address is long and random: only the device itself knows it, even when its session has ended.
  if (seg[1] === 'remove') {
    await query('DELETE FROM push_devices WHERE address = $1', [str(input.address)]);
    await query('DELETE FROM mail_push_subscriptions WHERE endpoint = $1', [str(input.address)]);
    return sendJson(res, 200, { ok: true });
  }
  if (seg[1] === 'leave') {
    await query(`UPDATE push_devices SET ${input.from === 'admin' ? 'user_id' : 'account_id'} = NULL WHERE address = $1`, [str(input.address)]);
    return sendJson(res, 200, { ok: true });
  }
  if (seg[1]) fail(404, 'not_found');

  const { account, user } = await sessions();
  const admin = input.app === true ? user : null;
  if (!account && !admin) fail(401, 'unauthorized');
  const kind = input.token ? 'fcm' : 'web';
  const address = str(input.token || input.endpoint).trim();
  const [p256dh, auth] = kind === 'web' ? [str(input.p256dh), str(input.auth)] : ['', ''];
  const valid = kind === 'fcm' ? /^[\w:-]{20,4096}$/.test(address) : validEndpoint(address) && Buffer.from(p256dh, 'base64url').length === 65 && Buffer.from(auth, 'base64url').length === 16;
  if (!valid) fail(422, 'push_not_supported');
  const lang = ['fr', 'en', 'ar'].includes(str(input.lang)) ? str(input.lang) : 'fr';
  await query(
    `INSERT INTO push_devices (kind, address, p256dh, auth, lang, in_app, account_id, account_key, user_id, user_key)
     VALUES ($1, $2, $3, $4, $5, $6, $7, COALESCE((SELECT md5(password_hash) FROM mail_accounts WHERE id = $7), ''), $8, COALESCE((SELECT ${USER_KEY('users')} FROM users WHERE id = $8), ''))
     ON CONFLICT (address) DO UPDATE SET p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth, lang = EXCLUDED.lang, in_app = EXCLUDED.in_app,
       account_id = COALESCE(EXCLUDED.account_id, push_devices.account_id), account_key = CASE WHEN EXCLUDED.account_id IS NULL THEN push_devices.account_key ELSE EXCLUDED.account_key END,
       user_id = COALESCE(EXCLUDED.user_id, push_devices.user_id), user_key = CASE WHEN EXCLUDED.user_id IS NULL THEN push_devices.user_key ELSE EXCLUDED.user_key END`,
    [kind, address, p256dh, auth, lang, input.app === true, account?.id ?? null, admin?.id ?? null],
  );
  // The same browser subscribed before devices existed: one notification is enough.
  await query('DELETE FROM mail_push_subscriptions WHERE endpoint = $1', [address]);
  return sendJson(res, 201, { ok: true });
}
