// @ts-check
/**
 * Admin sessions: a signed, HttpOnly, SameSite=Strict cookie (no server-side session store,
 * so it works across serverless instances). Idle sessions expire after 8 hours ("Stay signed in":
 * 30 days) and every session ends when the user's password changes or they sign out everywhere
 * (users.session_epoch).
 */
import crypto from 'node:crypto';
import { getSessionSecret, one } from './db.js';
import { HttpError, cookies, header, isHttps } from './http.js';
import { USER_PHOTO } from './people.js';

const COOKIE = 'psi_admin';
const IDLE = 8 * 3600; // seconds
const MAX_AGE = 7 * 24 * 3600; // absolute limit, seconds
const REMEMBER = 30 * 24 * 3600; // "Stay signed in": idle and absolute limit, seconds
const REFRESH_AFTER = 300; // re-issue the cookie at most every 5 minutes

const b64 = (/** @type {Buffer | string} */ b) => Buffer.from(b).toString('base64url');
const now = () => Math.floor(Date.now() / 1000);

/**
 * Short fingerprint of the password hash and session epoch: changing the password, or "sign out
 * everywhere" (epoch + 1), invalidates old cookies. Epoch 0 keeps the original fingerprint.
 */
const passwordVersion = (/** @type {string} */ hash, /** @type {number} */ epoch = 0) =>
  crypto.createHash('sha256').update(epoch ? `${hash}:${epoch}` : hash).digest('base64url').slice(0, 16);

async function sign(/** @type {string} */ payload) {
  return crypto.createHmac('sha256', await getSessionSecret()).update(payload).digest('base64url');
}

/**
 * @param {import('node:http').IncomingMessage} req
 * @param {import('node:http').ServerResponse} res
 * @param {string} value
 * @param {number} [maxAge]
 */
function setCookie(req, res, value, maxAge) {
  const parts = [`${COOKIE}=${value}`, 'Path=/', 'HttpOnly', 'SameSite=Strict'];
  if (isHttps(req)) parts.push('Secure');
  if (maxAge !== undefined) parts.push(`Max-Age=${maxAge}`);
  const prev = res.getHeader('Set-Cookie');
  res.setHeader('Set-Cookie', [...(Array.isArray(prev) ? prev : prev ? [String(prev)] : []), parts.join('; ')]);
}

/**
 * Start a session for a user (after login or a password change).
 * @param {import('node:http').IncomingMessage} req
 * @param {import('node:http').ServerResponse} res
 * @param {{ id: number, password_hash: string, session_epoch?: number | null }} user
 * @param {{ issuedAt?: number, remember?: boolean, since?: number }} [opts] since: when the person last proved who they are, if the session of their mailbox opened this one
 */
export async function startSession(req, res, user, opts = {}) {
  const remember = opts.remember ?? false;
  const data = { uid: user.id, pv: passwordVersion(user.password_hash, Number(user.session_epoch) || 0), iat: opts.issuedAt ?? now(), seen: now(), ...(remember ? { rem: 1 } : {}), ...(opts.since ? { since: opts.since } : {}) };
  const payload = b64(JSON.stringify(data));
  setCookie(req, res, `${payload}.${await sign(payload)}`, remember ? REMEMBER : undefined);
}

/**
 * The verified cookie payload, or null (no database lookup).
 * @param {import('node:http').IncomingMessage} req
 * @returns {Promise<{ uid: number, pv: string, iat: number, seen: number, rem?: number, since?: number } | null>}
 */
async function readSession(req) {
  const raw = cookies(req)[COOKIE];
  if (!raw || !raw.includes('.')) return null;
  const [payload, mac] = raw.split('.', 2);
  const expected = await sign(payload);
  if (mac.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(expected))) return null;
  try {
    return JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
}

/**
 * Re-issue the current user's cookie after their password or session epoch changed, keeping
 * "Stay signed in" (other browsers are signed out because their fingerprint no longer matches).
 * @param {import('node:http').IncomingMessage} req
 * @param {import('node:http').ServerResponse} res
 * @param {number} userId
 */
export async function renewSession(req, res, userId) {
  const data = await readSession(req);
  const user = await one('SELECT id, password_hash, session_epoch FROM users WHERE id = $1', [userId]);
  if (user) await startSession(req, res, user, { remember: !!data?.rem });
}

/** @param {import('node:http').IncomingMessage} req @param {import('node:http').ServerResponse} res */
export function endSession(req, res) {
  setCookie(req, res, '', 0);
}

/**
 * The signed-in user, or null. Refreshes the idle timer.
 * @param {import('node:http').IncomingMessage} req
 * @param {import('node:http').ServerResponse} res
 */
export async function currentUser(req, res) {
  const data = await readSession(req);
  if (!data) return null;
  const t = now();
  const idle = data.rem ? REMEMBER : IDLE;
  const max = data.rem ? REMEMBER : MAX_AGE;
  if (!data.uid || t - data.seen > idle || t - data.iat > max) {
    endSession(req, res);
    return null;
  }
  const user = await one(`SELECT u.id, u.name, u.email, u.role, ${USER_PHOTO} AS avatar, u.last_login_at, u.password_hash, u.session_epoch FROM users u WHERE u.id = $1`, [data.uid]);
  if (!user || passwordVersion(user.password_hash, Number(user.session_epoch) || 0) !== data.pv) {
    endSession(req, res);
    return null;
  }
  if (t - data.seen > REFRESH_AFTER) await startSession(req, res, user, { issuedAt: data.iat, remember: !!data.rem, since: data.since });
  const { password_hash: _hash, session_epoch: _epoch, ...safe } = user;
  return safe;
}

/**
 * The signed-in user, and when they last proved who they are (one-login.js).
 * @param {import('node:http').IncomingMessage} req @param {import('node:http').ServerResponse} res
 */
export async function adminSession(req, res) {
  const user = await currentUser(req, res);
  const data = user && (await readSession(req));
  return data ? { user: /** @type {any} */ (user), since: data.since ?? data.iat } : null;
}

/**
 * Admin endpoints: signed in + CSRF header on every write.
 * @param {import('node:http').IncomingMessage} req
 * @param {import('node:http').ServerResponse} res
 */
export async function requireAuth(req, res) {
  const user = await currentUser(req, res);
  if (!user) throw new HttpError(401, 'unauthorized');
  if (req.method !== 'GET' && header(req, 'x-requested-with') !== 'psiprod') {
    // A custom header cannot be sent cross-site without a CORS preflight: basic CSRF guard.
    throw new HttpError(403, 'csrf_check_failed');
  }
  return user;
}
