// @ts-check
/**
 * Notifications on phones and browsers.
 *   web   Web Push (RFC 8030, VAPID RFC 8292): browsers, and the app added to the home screen (iPhone, Android).
 *         The text is encrypted for the device (RFC 8291): the push service of the browser cannot read it.
 *   fcm   Firebase Cloud Messaging: the installed Android app. See mobile/README.md.
 *   apn   Apple Push Notification service: the installed iPhone app (TestFlight, App Store).
 *
 * A device receives what concerns the people signed in on it: a mailbox (new mail, team calendar) and, in the mobile
 * app, an admin user (quote requests, bookings, website messages, live chat, applications, by role). It keeps receiving after an idle session
 * ends, and stops when the person signs out, changes their password or is deactivated.
 */
import crypto from 'node:crypto';
import http2 from 'node:http2';
import { waitUntil } from '@vercel/functions';
import { getVercelOidcToken } from '@vercel/oidc';
import { one, query, rateLimit, rows } from './db.js';
import { clientIp, fail, header, jsonBody, sendJson, str } from './http.js';
import { can } from './roles.js';

/**
 * `tag`: a newer note with the same tag replaces the older one. `channel`: the Android category, created by
 * frontend/src/lib/push.ts, so that each person chooses the sound of each one in the phone's settings.
 * @typedef {{ title: string, body: string, url: string, tag: string, channel: 'chat' | 'mail' | 'calendar' | 'site', call?: { id: number, answer: string, decline: string } }} Note `call`: somebody is calling; the note is worth nothing a minute later
 */
/** @typedef {{ id: number, kind: 'web' | 'fcm' | 'apn', address: string, p256dh: string, auth: string, lang: 'fr' | 'en' | 'ar', in_app: boolean, rings: boolean }} Device `rings`: the app has the ringtone of calls */

const DEVICES_EACH = 20;
const TIMEOUT = 8000;
/** A call reaches a phone within this time, or not at all. */
const CALL_SECONDS = 50;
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
 * @param {string} endpoint @param {Buffer} [body] encrypted note; without it the service worker reads the news itself @param {number} [ttl] seconds
 * @returns {Promise<boolean | 'refused'>} false when the subscription no longer exists
 */
export async function sendWebPush(endpoint, body, ttl = 86400) {
  if (!validEndpoint(endpoint)) return true;
  const { publicKey, privateKey } = await vapidKeys();
  const unsigned = `${b64({ typ: 'JWT', alg: 'ES256' })}.${b64({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: 'https://www.psiprod.com' })}`;
  const jwt = `${unsigned}.${crypto.sign('sha256', Buffer.from(unsigned), { key: privateKey, dsaEncoding: 'ieee-p1363' }).toString('base64url')}`;
  const r = await fetch(endpoint, {
    method: 'POST',
    redirect: 'error',
    headers: { Authorization: `vapid t=${jwt}, k=${publicKey}`, TTL: String(ttl), Urgency: 'high', ...(body ? { 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream' } : { 'Content-Length': '0' }) },
    ...(body ? { body: new Uint8Array(body) } : {}),
    signal: AbortSignal.timeout(TIMEOUT),
  });
  if (!r.ok && r.status !== 404 && r.status !== 410) console.error('PSIPROD web push refused:', r.status);
  return r.ok || (r.status !== 404 && r.status !== 410 && 'refused');
}

/* ============================================================ Firebase */

/**
 * The Firebase project of the Android app (mobile/android/app/google-services.json). In production the site signs in
 * without a key: Google trusts the identity Vercel gives to it (Workload Identity Federation, pool and provider
 * "vercel", see mobile/README.md). None of these names is secret.
 */
const PROJECT = 'psiprod-app-2';
const ACCOUNT = `firebase-adminsdk-fbsvc@${PROJECT}.iam.gserviceaccount.com`;
const PROVIDER = '//iam.googleapis.com/projects/249356743132/locations/global/workloadIdentityPools/vercel/providers/vercel';
const SCOPE = 'https://www.googleapis.com/auth/firebase.messaging';

/** Optional key, for a server outside Vercel: the JSON file of Firebase, as it is or in base64. @returns {{ project_id: string, client_email: string, private_key: string } | null} */
function firebaseKey() {
  const raw = (process.env.FIREBASE_SERVICE_ACCOUNT || '').trim();
  if (!raw) return null;
  try {
    const key = JSON.parse(raw.startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8'));
    return key.project_id && key.client_email && key.private_key ? key : null;
  } catch {
    return null;
  }
}

/** @param {string} step @param {string} url @param {RequestInit} init @returns {Promise<any>} */
async function google(step, url, init) {
  const r = await fetch(url, { method: 'POST', ...init, signal: AbortSignal.timeout(TIMEOUT) });
  /** @type {any} */
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`Firebase ${step} refused: ${r.status} ${str(data.error?.status || data.error)}`);
  return data;
}

/** @returns {Promise<{ project: string, token: string, until: number }>} */
async function signIn() {
  const key = firebaseKey();
  if (key) {
    const iat = Math.floor(Date.now() / 1000);
    const aud = 'https://oauth2.googleapis.com/token';
    const unsigned = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({ iss: key.client_email, scope: SCOPE, aud, iat, exp: iat + 3600 })}`;
    const assertion = `${unsigned}.${crypto.sign('sha256', Buffer.from(unsigned), key.private_key).toString('base64url')}`;
    const data = await google('sign-in', aud, { body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }) });
    return { project: key.project_id, token: data.access_token, until: Date.now() + 3600_000 };
  }
  if (process.env.VERCEL_ENV !== 'production') throw new Error('Firebase not configured');
  const identity = await getVercelOidcToken({ audience: `https:${PROVIDER}` });
  const federated = await google('federation', 'https://sts.googleapis.com/v1/token', {
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:token-exchange',
      audience: PROVIDER,
      scope: 'https://www.googleapis.com/auth/cloud-platform',
      requested_token_type: 'urn:ietf:params:oauth:token-type:access_token',
      subject_token_type: 'urn:ietf:params:oauth:token-type:jwt',
      subject_token: identity,
    }),
  });
  const data = await google('account', `https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/${ACCOUNT}:generateAccessToken`, {
    headers: { Authorization: `Bearer ${federated.access_token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ scope: [SCOPE], lifetime: '3600s' }),
  });
  return { project: PROJECT, token: data.accessToken, until: Date.now() + 3600_000 };
}

/** @type {{ session: ReturnType<typeof signIn>, until: number } | null} */
let access = null;

/** The sign-in is shared by all the devices of this server for 55 minutes; a refusal is tried again after 30 seconds. */
function firebase() {
  if (!access || access.until < Date.now()) {
    const mine = { session: signIn(), until: Date.now() + 55 * 60_000 };
    mine.session.catch(() => {
      mine.until = Date.now() + 30_000;
    });
    access = mine;
  }
  return access.session;
}

/** Whether the installed Android app can receive now. The reason only names the step and the HTTP status. */
async function firebaseStatus() {
  try {
    await firebase();
    return { firebase: true };
  } catch (e) {
    const reason = str(/** @type {Error} */ (e)?.message);
    console.error('PSIPROD push:', reason);
    return { firebase: false, firebase_error: reason.startsWith('Firebase ') ? reason.slice(0, 120) : 'Vercel identity not available' };
  }
}

/** @param {string} token @param {Note} note @param {boolean} rings @returns {Promise<boolean | 'refused'>} false when the app was removed from the phone */
async function sendFirebase(token, note, rings) {
  const { project, token: bearer } = await firebase();
  const r = await fetch(`https://fcm.googleapis.com/v1/projects/${encodeURIComponent(project)}/messages:send`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${bearer}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message: {
        token,
        notification: { title: note.title, body: note.body },
        data: { url: note.url },
        android: { priority: 'HIGH', ttl: note.call ? `${CALL_SECONDS}s` : '86400s', notification: { channel_id: note.call && rings ? 'calls' : note.channel, tag: note.tag, notification_priority: 'PRIORITY_HIGH', default_sound: true, default_vibrate_timings: true } },
      },
    }),
    signal: AbortSignal.timeout(TIMEOUT),
  });
  if (r.ok) return true;
  const error = await r.text();
  if (r.status === 404 && error.includes('UNREGISTERED')) return false;
  console.error('PSIPROD Firebase push refused:', r.status, error.slice(0, 300));
  return 'refused';
}

/* ============================================================ Apple */

const APP_ID = 'com.psiprod.app';

/** Key of the Apple Developer account (APNS_KEY: the content of the .p8 file). @returns {{ key: string, id: string, team: string } | null} */
function appleKey() {
  const env = (/** @type {string} */ name) => (process.env[name] || '').trim();
  // Some forms turn the line breaks of the file into "\\n".
  const [key, id, team] = [env('APNS_KEY').replace(/\\n/g, '\n'), env('APNS_KEY_ID'), env('APPLE_TEAM_ID')];
  return key && id && team ? { key, id, team } : null;
}

/** @type {{ token: string, until: number } | null} Apple refuses a token renewed too often, or older than an hour. */
let appleToken = null;

/** @param {string} token @param {Note} note @returns {Promise<boolean | 'refused'>} false when the app was removed from the phone */
async function sendApple(token, note) {
  const k = appleKey();
  if (!k) throw new Error('Apple push not configured');
  if (!appleToken || appleToken.until < Date.now()) {
    const unsigned = `${b64({ alg: 'ES256', kid: k.id })}.${b64({ iss: k.team, iat: Math.floor(Date.now() / 1000) })}`;
    appleToken = { token: `${unsigned}.${crypto.sign('sha256', Buffer.from(unsigned), { key: k.key, dsaEncoding: 'ieee-p1363' }).toString('base64url')}`, until: Date.now() + 45 * 60_000 };
  }
  const body = JSON.stringify({ aps: { alert: { title: note.title, body: note.body }, sound: 'default', 'thread-id': note.channel }, url: note.url });
  const headers = {
    ':method': 'POST',
    ':path': `/3/device/${token}`,
    authorization: `bearer ${appleToken.token}`,
    'apns-topic': APP_ID,
    'apns-push-type': 'alert',
    'apns-priority': '10',
    'apns-expiration': String(Math.floor(Date.now() / 1000) + (note.call ? CALL_SECONDS : 86400)),
    'apns-collapse-id': note.tag.slice(0, 64),
  };
  /** @type {{ status: number, text: string }} */
  const r = await new Promise((resolve, reject) => {
    const session = http2.connect(process.env.APNS_URL || 'https://api.push.apple.com');
    const stop = (/** @type {Error} */ e) => {
      session.destroy();
      reject(e);
    };
    session.on('error', stop);
    const req = session.request(headers);
    let status = 0;
    let text = '';
    req.setEncoding('utf8');
    req.setTimeout(TIMEOUT, () => stop(new Error('Apple push timeout')));
    req.on('response', (h) => (status = Number(h[':status'])));
    req.on('data', (d) => (text += d));
    req.on('error', stop);
    req.on('end', () => {
      session.close();
      resolve({ status, text });
    });
    req.end(body);
  });
  if (r.status === 200) return true;
  if (r.status === 410 || r.text.includes('BadDeviceToken')) return false;
  console.error('PSIPROD Apple push refused:', r.status, r.text.slice(0, 200));
  return 'refused';
}

/* ============================================================ sending */

const TEST = { fr: 'Les notifications arrivent bien sur cet appareil.', en: 'Notifications reach this device.', ar: 'الإشعارات تصل إلى هذا الجهاز.' };

/** @param {Device[]} devices @param {(lang: Device['lang']) => Note} noteFor @returns {Promise<number>} how many the push services accepted */
async function deliver(devices, noteFor) {
  let sent = 0;
  let gone = 0;
  await Promise.all(
    devices.map(async (d) => {
      const raw = noteFor(d.lang);
      const note = { ...raw, title: clip(raw.title, 120), body: raw.body.split('\n').map((l) => clip(l, 180)).filter(Boolean).slice(0, 4).join('\n') };
      try {
        const exists = d.kind === 'fcm' ? await sendFirebase(d.address, note, d.rings) : d.kind === 'apn' ? await sendApple(d.address, note) : await sendWebPush(d.address, encryptPush(JSON.stringify({ ...note, app: d.in_app }), d), note.call && CALL_SECONDS);
        if (exists === 'refused') return;
        if (exists) sent++;
        else {
          gone++;
          // A browser can keep a dead address for ever. The row stays, for nobody and without its keys, so that the browser is told to ask for a new one.
          if (d.kind === 'web') await query(`UPDATE push_devices SET account_id = NULL, account_key = '', user_id = NULL, user_key = '', p256dh = '', auth = '' WHERE id = $1`, [d.id]);
          else await query('DELETE FROM push_devices WHERE id = $1', [d.id]);
        }
      } catch (e) {
        console.error('PSIPROD push failed:', /** @type {Error} */ (e)?.message);
      }
    }),
  );
  // Tells "no device" from "accepted but not shown by the phone". Nothing about who or what.
  console.log(`PSIPROD push: ${devices.length} device(s), ${sent} accepted, ${gone} gone`);
  return sent;
}

/**
 * Devices of a mailbox.
 * @param {number} accountId @param {Note} note
 * @param {string} [section] section of the admin that already announces it: the devices told by pushToAdmins are left out
 */
export async function pushToMailbox(accountId, note, section) {
  /** @type {(Device & { role: string | null })[]} */
  const devices = await rows(
    `SELECT d.*, u.role FROM push_devices d JOIN mail_accounts a ON a.id = d.account_id LEFT JOIN users u ON u.id = d.user_id AND d.user_key = ${USER_KEY('u')}
      WHERE a.id = $1 AND a.is_active AND d.account_key = md5(a.password_hash) ORDER BY d.id DESC LIMIT ${DEVICES_EACH}`,
    [accountId],
  );
  await deliver(devices.filter((d) => !(section && d.role && can(d.role, section))), () => note);
}

/**
 * Devices of colleagues, for the chat of the team. `not`: keys of the author ("u5", "m3"), whose own devices stay quiet.
 * @param {{ users: number[], accounts: number[], not: string[] }} to @param {(lang: Device['lang']) => Note} noteFor
 */
export async function pushToTeam({ users, accounts, not }, noteFor) {
  const devices = await rows(
    `SELECT d.*, u.id AS u, a.id AS a FROM push_devices d LEFT JOIN users u ON u.id = d.user_id AND d.user_key = ${USER_KEY('u')}
       LEFT JOIN mail_accounts a ON a.id = d.account_id AND a.is_active AND d.account_key = md5(a.password_hash)
      WHERE u.id = ANY($1::int[]) OR a.id = ANY($2::int[]) ORDER BY d.id DESC LIMIT 200`,
    [users, accounts],
  );
  // On a device with two people signed in, the admin user is the one who holds it.
  await deliver(devices.filter((d) => !not.includes(d.u ? `u${d.u}` : `m${d.a}`)), noteFor);
}

const LABEL = {
  answer: { fr: 'Un client a répondu par e-mail', en: 'A client answered by e-mail', ar: 'عميل رد عبر البريد الإلكتروني' },
  mail: { fr: 'E-mail reçu à contact@psiprod.com', en: 'E-mail received at contact@psiprod.com', ar: 'بريد جديد في contact@psiprod.com' },
  message: { fr: 'Nouveau message du site', en: 'New website message', ar: 'رسالة جديدة من الموقع' },
  quote: { fr: 'Nouvelle demande de devis', en: 'New quote request', ar: 'طلب عرض سعر جديد' },
  order: { fr: 'Nouvelle réservation', en: 'New booking', ar: 'حجز جديد' },
  visitor: { fr: 'Live chat : nouveau message', en: 'Live chat: new message', ar: 'الدردشة المباشرة: رسالة جديدة' },
  chat: { fr: 'Live chat : réponse attendue', en: 'Live chat: reply needed', ar: 'الدردشة المباشرة: بانتظار الرد' },
  transfer: { fr: 'Live chat : on vous a transféré un chat', en: 'Live chat: a chat was transferred to you', ar: 'الدردشة المباشرة: تم تحويل محادثة إليك' },
  ticket: { fr: 'Réclamation', en: 'Support request', ar: 'شكاية' },
  application: { fr: 'Nouvelle candidature', en: 'New application', ar: 'طلب توظيف جديد' },
  social_done: { fr: 'Publication en ligne', en: 'Post published', ar: 'تم نشر المنشور' },
  social_failed: { fr: 'Publication à vérifier', en: 'Post needs attention', ar: 'منشور يحتاج إلى مراجعة' },
  client_form: { fr: 'Fiche client reçue', en: 'Client details received', ar: 'توصلنا بمعلومات العميل' },
};

/**
 * Tells the admin users whose role opens the section, after the response is sent.
 * @param {string} section @param {keyof typeof LABEL} kind @param {{ name: string, text: string, url: string, tag: string, only?: number }} what `only`: this user and nobody else
 */
export function pushToAdmins(section, kind, { name, text, url, tag, only }) {
  const run = async () => {
    const devices = await rows(`SELECT d.*, u.role FROM push_devices d JOIN users u ON u.id = d.user_id WHERE d.user_key = ${USER_KEY('u')} ORDER BY d.id DESC LIMIT 200`);
    await deliver(devices.filter((d) => can(d.role, section) && (!only || Number(d.user_id) === Number(only))), (lang) => ({ title: LABEL[kind][lang], body: [name, text].filter(Boolean).join('\n'), url, tag, channel: kind === 'chat' || kind === 'visitor' || kind === 'transfer' ? 'chat' : kind === 'mail' || kind === 'answer' ? 'mail' : 'site' }));
  };
  waitUntil(run().catch((e) => console.error('PSIPROD push failed:', e?.message)));
}

/* ============================================================ devices */

/** Changes with the password and with "sign out everywhere", so that a lost phone stops receiving. */
const USER_KEY = (/** @type {string} */ t) => `md5(${t}.password_hash || ':' || COALESCE(${t}.session_epoch, 0))`;

/**
 * GET  /api/push           { public_key, firebase, apple }
 * POST /api/push           { endpoint, p256dh, auth } or { token, platform }, + { lang, app }: this device receives notifications for the sessions open on it; { gone: true } when the push service no longer knows this address: ask the browser for a new one
 * POST /api/push/leave     { address, from: 'mail' | 'admin' }: before signing out of one of them
 * POST /api/push/remove    { address }
 * POST /api/push/test      { address }: sends one notification to this device; { sent: false } when it could not leave
 * @param {import('node:http').IncomingMessage & { body?: unknown }} req @param {import('node:http').ServerResponse} res
 * @param {string[]} seg @param {string} method
 * @param {() => Promise<{ account: { id: number } | null, user: { id: number } | null }>} sessions
 */
export async function pushRoute(req, res, seg, method, sessions) {
  if (method === 'GET' && !seg[1]) return sendJson(res, 200, { public_key: (await vapidKeys()).publicKey, ...(await firebaseStatus()), apple: !!appleKey() });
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
  if (seg[1] && seg[1] !== 'test') fail(404, 'not_found');

  const { account, user } = await sessions();
  if (seg[1] === 'test') {
    const device = await one('SELECT * FROM push_devices WHERE address = $1 AND (account_id = $2 OR user_id = $3)', [str(input.address), account?.id ?? 0, user?.id ?? 0]);
    if (!device) fail(404, 'not_found');
    if (!(await rateLimit('push_test', clientIp(req), 10, 600))) fail(429, 'too_many_requests');
    const sent = await deliver([device], (lang) => ({ title: 'PSIPROD', body: TEST[lang], url: '/app', tag: 'test', channel: 'site' }));
    return sendJson(res, 200, { sent: sent === 1 });
  }
  const admin = input.app === true ? user : null;
  if (!account && !admin) fail(401, 'unauthorized');
  const kind = !input.token ? 'web' : input.platform === 'ios' ? 'apn' : 'fcm';
  const address = str(input.token || input.endpoint).trim();
  const [p256dh, auth] = kind === 'web' ? [str(input.p256dh), str(input.auth)] : ['', ''];
  const valid = kind === 'apn' ? /^[0-9a-f]{64,200}$/i.test(address) : kind === 'fcm' ? /^[\w:-]{20,4096}$/.test(address) : validEndpoint(address) && Buffer.from(p256dh, 'base64url').length === 65 && Buffer.from(auth, 'base64url').length === 16;
  if (!valid) fail(422, 'push_not_supported');
  if (kind === 'web' && (await one(`SELECT 1 AS ok FROM push_devices WHERE address = $1 AND kind = 'web' AND p256dh = ''`, [address]))) return sendJson(res, 200, { ok: false, gone: true });
  const lang = ['fr', 'en', 'ar'].includes(str(input.lang)) ? str(input.lang) : 'fr';
  await query(
    `INSERT INTO push_devices (kind, address, p256dh, auth, lang, in_app, account_id, account_key, user_id, user_key, rings)
     VALUES ($1, $2, $3, $4, $5, $6, $7, COALESCE((SELECT md5(password_hash) FROM mail_accounts WHERE id = $7), ''), $8, COALESCE((SELECT ${USER_KEY('users')} FROM users WHERE id = $8), ''), $9)
     ON CONFLICT (address) DO UPDATE SET p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth, lang = EXCLUDED.lang, in_app = EXCLUDED.in_app, rings = EXCLUDED.rings,
       account_id = COALESCE(EXCLUDED.account_id, push_devices.account_id), account_key = CASE WHEN EXCLUDED.account_id IS NULL THEN push_devices.account_key ELSE EXCLUDED.account_key END,
       user_id = COALESCE(EXCLUDED.user_id, push_devices.user_id), user_key = CASE WHEN EXCLUDED.user_id IS NULL THEN push_devices.user_key ELSE EXCLUDED.user_key END`,
    [kind, address, p256dh, auth, lang, input.app === true, account?.id ?? null, admin?.id ?? null, input.rings === true],
  );
  // The same browser subscribed before devices existed: one notification is enough.
  await query('DELETE FROM mail_push_subscriptions WHERE endpoint = $1', [address]);
  return sendJson(res, 201, { ok: true });
}
