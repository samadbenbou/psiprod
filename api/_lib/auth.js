// @ts-check
/**
 * Admin sessions: a signed, HttpOnly, SameSite=Strict cookie (no server-side session store,
 * so it works across serverless instances). Idle sessions expire after 8 hours and every
 * session ends when the user's password changes.
 */
import crypto from 'node:crypto';
import { getSessionSecret, one } from './db.js';
import { HttpError, cookies, header, isHttps } from './http.js';

const COOKIE = 'psi_admin';
const IDLE = 8 * 3600; // seconds
const MAX_AGE = 7 * 24 * 3600; // absolute limit, seconds
const REFRESH_AFTER = 300; // re-issue the cookie at most every 5 minutes

const b64 = (/** @type {Buffer | string} */ b) => Buffer.from(b).toString('base64url');
const now = () => Math.floor(Date.now() / 1000);

/** Short fingerprint of the password hash: changing the password invalidates old cookies. */
const passwordVersion = (/** @type {string} */ hash) => crypto.createHash('sha256').update(hash).digest('base64url').slice(0, 16);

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
 * @param {{ id: number, password_hash: string }} user
 * @param {number} [issuedAt]
 */
export async function startSession(req, res, user, issuedAt = now()) {
  const payload = b64(JSON.stringify({ uid: user.id, pv: passwordVersion(user.password_hash), iat: issuedAt, seen: now() }));
  setCookie(req, res, `${payload}.${await sign(payload)}`);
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
  const raw = cookies(req)[COOKIE];
  if (!raw || !raw.includes('.')) return null;
  const [payload, mac] = raw.split('.', 2);
  const expected = await sign(payload);
  if (mac.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(expected))) return null;
  /** @type {{ uid: number, pv: string, iat: number, seen: number }} */
  let data;
  try {
    data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  const t = now();
  if (!data.uid || t - data.seen > IDLE || t - data.iat > MAX_AGE) {
    endSession(req, res);
    return null;
  }
  const user = await one('SELECT id, name, email, role, last_login_at, password_hash FROM users WHERE id = $1', [data.uid]);
  if (!user || passwordVersion(user.password_hash) !== data.pv) {
    endSession(req, res);
    return null;
  }
  if (t - data.seen > REFRESH_AFTER) await startSession(req, res, user, data.iat);
  const { password_hash: _hash, ...safe } = user;
  return safe;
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
