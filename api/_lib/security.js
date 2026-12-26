// @ts-check
/**
 * Admin sign-in security and user management:
 *  - password sign-in with optional two-step verification (authenticator-app codes, RFC 6238 TOTP,
 *    plus single-use recovery codes),
 *  - passkeys (Face ID / Touch ID / Windows Hello / phone) via WebAuthn,
 *  - "Forgot password?" e-mail links, sign-in history, "Stay signed in", sign out everywhere,
 *  - avatars, and administrators setting other users' passwords.
 * No extra dependencies: TOTP, CBOR and WebAuthn signature checks use node:crypto.
 *
 * Public:  GET  /api/auth/options            what the sign-in screen can offer
 *          POST /api/auth/login              e-mail + password (=> session, or { two_factor, token })
 *          POST /api/auth/2fa                { token, code } (6-digit code or recovery code)
 *          POST /api/auth/passkey/options    WebAuthn challenge
 *          POST /api/auth/passkey/verify     WebAuthn assertion => session
 *          POST /api/auth/forgot             e-mail a reset link (always answers ok)
 *          GET  /api/auth/reset?token=       is the link still valid?
 *          POST /api/auth/reset              { token, password }
 * Admin:   /api/admin/account/...            the signed-in user's profile and security
 *          /api/admin/users/...              user management (administrators)
 */
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { waitUntil } from '@vercel/functions';
import { endSession, renewSession, startSession } from './auth.js';
import { NOW, getSessionSecret, one, query, rateLimit, rateLimitClear, rows, scalar } from './db.js';
import { clientIp, escapeHtml, fail, header, isEmail, jsonBody, originOf, queryOf, sendJson, str } from './http.js';
import { mailConfigured, sendMail } from './mail.js';
import { parseUa } from './analytics.js';
import { FEATURES, isRole } from './roles.js';
import { logActivity } from './activity.js';
import { cardContent, cleanCardFields, saveCardFields, syncCard, teamCardRoute } from './team-card.js';
import { newMailboxAddress, newMailboxRole } from './mailbox.js';
import { USER_PHOTO, photoOf, savePhoto } from './people.js';
import { alsoMailbox, mailSession } from './webmail.js';
import { alsoMailboxPassword, onePassword } from './one-login.js';

const DOMAIN = 'psiprod.com';
/**
 * Android names the installed app, not the website, as the origin of its passkeys: the SHA-256 of the certificate
 * that signs it. The same certificate is in frontend/public/.well-known/assetlinks.json.
 */
const ANDROID_ORIGIN = 'android:apk-key-hash:iuZTrmENQ1fzCeGPg9oGOtAOz4IKXY_YJNeCEfttbz0';
const MIN_PASSWORD = 8;
const MAX_PASSWORD = 200;
const RESET_TTL = 3600; // password-reset link, seconds
const CHALLENGE_TTL = 300; // WebAuthn challenge, seconds
const MFA_TTL = 600; // time to type the 6-digit code after the password, seconds
const MFA_MAX_ATTEMPTS = 5;
const SETUP_TTL = 900; // time to scan the QR code and confirm, seconds

const sleep = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
const sha256 = (/** @type {string | Buffer} */ data) => crypto.createHash('sha256').update(data).digest();
const sha256hex = (/** @type {string} */ s) => crypto.createHash('sha256').update(s).digest('hex');
const randomToken = (bytes = 32) => crypto.randomBytes(bytes).toString('base64url');
const b64d = (/** @type {unknown} */ v, max = 20000) => {
  const s = str(v);
  if (!s || s.length > max || !/^[A-Za-z0-9_-]+={0,2}$/.test(s)) fail(400, 'passkey_invalid');
  return Buffer.from(s, 'base64url');
};

/** @param {Record<string, any>} u */
const publicUser = (u) => ({ id: Number(u.id), name: u.name, email: u.email, role: u.role, avatar: u.avatar || '', last_login_at: u.last_login_at ?? null });

function checkPassword(/** @type {string} */ pw) {
  if (pw.length < MIN_PASSWORD) fail(422, 'password_too_short');
  if (pw.length > MAX_PASSWORD) fail(422, 'password_too_long');
}

/** Avatar: a media-library path or an https URL. */
function cleanAvatar(/** @type {unknown} */ v) {
  const s = str(v).trim();
  // 255: the length of the same photo on the Team page.
  if (s.length > 255 || (s && !/^(\/(?!\/)|https:\/\/)/.test(s))) fail(422, 'validation', { field: 'avatar' });
  return s;
}

/* ------------------------------------------------------------ single-use tokens (hashed in auth_tokens) */

/** @param {string} kind @param {number | null} userId @param {Record<string, unknown> | null} data @param {number} ttl */
async function createToken(kind, userId, data, ttl) {
  await query('DELETE FROM auth_tokens WHERE expires_at < LOCALTIMESTAMP(0)');
  const raw = randomToken();
  await query(
    'INSERT INTO auth_tokens (kind, token_hash, user_id, data, expires_at) VALUES ($1, $2, $3, $4, LOCALTIMESTAMP(0) + make_interval(secs => $5))',
    [kind, sha256hex(raw), userId, data ? JSON.stringify(data) : null, ttl],
  );
  return raw;
}

/** @param {Record<string, any> | null} row */
function tokenRow(row) {
  if (!row) return null;
  let data = {};
  try {
    data = row.data ? JSON.parse(row.data) : {};
  } catch {
    /* ignore */
  }
  return { id: Number(row.id), user_id: row.user_id === null ? null : Number(row.user_id), attempts: Number(row.attempts), data };
}

/** A valid token, left in place. @param {string} kind @param {string} raw */
async function findToken(kind, raw) {
  if (!raw || raw.length > 200) return null;
  return tokenRow(await one('SELECT * FROM auth_tokens WHERE kind = $1 AND token_hash = $2 AND expires_at > LOCALTIMESTAMP(0)', [kind, sha256hex(raw)]));
}

/** Atomically consume a valid token (a second request with the same token gets null). @param {string} kind @param {string} raw */
async function takeToken(kind, raw) {
  if (!raw || raw.length > 200) return null;
  const row = await one('DELETE FROM auth_tokens WHERE kind = $1 AND token_hash = $2 RETURNING *, (expires_at > LOCALTIMESTAMP(0)) AS valid', [kind, sha256hex(raw)]);
  return row && row.valid ? tokenRow(row) : null;
}

/* ------------------------------------------------------------ sign-in history */

/** "iPhone · Safari", "Windows · Chrome"… */
function deviceLabel(/** @type {import('node:http').IncomingMessage} */ req) {
  const ua = header(req, 'user-agent');
  const { device, browser, os } = parseUa(ua);
  const name = os === 'iOS' ? (device === 'tablet' ? 'iPad' : 'iPhone') : os === 'macOS' ? 'Mac' : os;
  return `${name === 'Other' ? (device === 'mobile' ? 'Mobile' : 'Ordinateur') : name} · ${browser === 'Other' ? 'Navigateur' : browser}`;
}

/** @param {import('node:http').IncomingMessage} req @param {number | null} userId @param {string} email @param {string} method @param {boolean} success */
async function recordLogin(req, userId, email, method, success) {
  try {
    await query('INSERT INTO login_events (user_id, email, method, success, ip, device) VALUES ($1, $2, $3, $4, $5, $6)', [
      userId,
      email.slice(0, 190),
      method,
      success,
      clientIp(req),
      deviceLabel(req).slice(0, 120),
    ]);
    if (Math.random() < 0.05) await query(`DELETE FROM login_events WHERE created_at < LOCALTIMESTAMP - INTERVAL '180 days'`);
  } catch (e) {
    console.error('PSIPROD login history failed:', /** @type {Error} */ (e)?.message);
  }
}

/**
 * Start the session once every factor is verified.
 * @param {import('node:http').IncomingMessage} req @param {import('node:http').ServerResponse} res
 * @param {Record<string, any>} user @param {string} method @param {boolean} remember @param {number} [since]
 */
async function completeLogin(req, res, user, method, remember, since) {
  await query('UPDATE users SET last_login_at = LOCALTIMESTAMP(0) WHERE id = $1', [user.id]);
  await recordLogin(req, Number(user.id), user.email, method, true);
  await startSession(req, res, /** @type {any} */ (user), { remember, since });
  return sendJson(res, 200, { user: publicUser({ ...user, avatar: await photoOf(user.id) }), features: FEATURES });
}

/**
 * Opens the admin with the session of the mailbox of the same person (one-login.js), or asks for the code of the admin.
 * @param {import('node:http').IncomingMessage} req @param {import('node:http').ServerResponse} res
 * @param {Record<string, any>} user @param {number} since
 */
export async function openAdmin(req, res, user, since) {
  if (user.totp_enabled) return sendJson(res, 200, { two_factor: true, token: await createToken('mfa', Number(user.id), { remember: false }, MFA_TTL) });
  return completeLogin(req, res, user, 'mailbox', false, since);
}

/**
 * The password typed for a mailbox is also the one of the user with that address: opened too, unless it asks for a code.
 * @param {import('node:http').IncomingMessage} req @param {import('node:http').ServerResponse} res
 * @param {string} email @param {string} password @param {boolean} remember
 */
export async function alsoAdmin(req, res, email, password, remember) {
  const user = await one('SELECT * FROM users WHERE lower(email) = lower($1) AND NOT totp_enabled', [email]);
  if (!user || !(await bcrypt.compare(password, user.password_hash))) return;
  await query('UPDATE users SET last_login_at = LOCALTIMESTAMP(0) WHERE id = $1', [user.id]);
  await recordLogin(req, Number(user.id), user.email, 'password', true);
  await startSession(req, res, /** @type {any} */ (user), { remember });
}

/* ------------------------------------------------------------ TOTP (authenticator apps) */

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32Encode(/** @type {Buffer} */ buf) {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const b of buf) {
    value = ((value << 8) | b) & 0xffff;
    bits += 8;
    while (bits >= 5) {
      out += B32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

function base32Decode(/** @type {string} */ s) {
  let bits = 0;
  let value = 0;
  /** @type {number[]} */
  const out = [];
  for (const c of s.toUpperCase().replace(/[^A-Z2-7]/g, '')) {
    value = ((value << 5) | B32.indexOf(c)) & 0xffff;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

function hotp(/** @type {Buffer} */ key, /** @type {number} */ counter) {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const h = crypto.createHmac('sha1', key).update(msg).digest();
  const o = h[h.length - 1] & 0xf;
  const code = ((h[o] & 0x7f) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(code % 1_000_000).padStart(6, '0');
}

/** Time step matching the code (current ±30 s, never a step already used), or -1. */
export function totpMatch(/** @type {string} */ secret, /** @type {string} */ code, lastStep = 0, at = Date.now()) {
  const c = code.replace(/[\s-]/g, '');
  if (!/^\d{6}$/.test(c)) return -1;
  const key = base32Decode(secret);
  const step = Math.floor(at / 30_000);
  for (const s of [step, step - 1, step + 1]) {
    if (s <= lastStep) continue;
    if (crypto.timingSafeEqual(Buffer.from(hotp(key, s)), Buffer.from(c))) return s;
  }
  return -1;
}

/** For tests: the current code of a secret. */
export const totpNow = (/** @type {string} */ secret, at = Date.now()) => hotp(base32Decode(secret), Math.floor(at / 30_000));

/** Authenticator secrets are stored encrypted (AES-256-GCM, key derived from the session secret). */
async function secretKey() {
  return sha256(`psiprod-2fa|${await getSessionSecret()}`);
}
export async function seal(/** @type {string} */ plain) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', await secretKey(), iv);
  const ct = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return `v1:${Buffer.concat([iv, c.getAuthTag(), ct]).toString('base64url')}`;
}
export async function unseal(/** @type {unknown} */ sealed) {
  const s = str(sealed);
  if (!s.startsWith('v1:')) return '';
  try {
    const b = Buffer.from(s.slice(3), 'base64url');
    const d = crypto.createDecipheriv('aes-256-gcm', await secretKey(), b.subarray(0, 12));
    d.setAuthTag(b.subarray(12, 28));
    return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8');
  } catch {
    return '';
  }
}

export const normCode = (/** @type {string} */ c) => c.toLowerCase().replace(/[^a-z0-9]/g, '');
export const hashRecovery = (/** @type {string} */ c) => sha256hex(`psiprod-recovery|${normCode(c)}`);

export function newRecoveryCodes() {
  return Array.from({ length: 10 }, () => {
    const s = base32Encode(crypto.randomBytes(5)).toLowerCase();
    return `${s.slice(0, 4)}-${s.slice(4, 8)}`;
  });
}

export function recoveryList(/** @type {unknown} */ v) {
  try {
    const a = JSON.parse(str(v) || '[]');
    return Array.isArray(a) ? a.map(String) : [];
  } catch {
    return [];
  }
}

/** Use one recovery code (atomic: the same code cannot be used twice). @param {Record<string, any>} user @param {string} code */
async function useRecoveryCode(user, code) {
  if (normCode(code).length !== 8) return false;
  const list = recoveryList(user.recovery_codes);
  const i = list.indexOf(hashRecovery(code));
  if (i < 0) return false;
  list.splice(i, 1);
  const r = await query('UPDATE users SET recovery_codes = $1 WHERE id = $2 AND recovery_codes = $3', [JSON.stringify(list), user.id, user.recovery_codes]);
  return r.rowCount === 1;
}

/** Check a 6-digit code against the user's authenticator and burn its time step. @param {Record<string, any>} user @param {string} code */
async function useTotpCode(user, code) {
  const secret = await unseal(user.totp_secret);
  if (!secret) return false;
  const step = totpMatch(secret, code, Number(user.totp_last_step) || 0);
  if (step < 0) return false;
  const r = await query('UPDATE users SET totp_last_step = $1 WHERE id = $2 AND totp_last_step < $1', [step, user.id]);
  return r.rowCount === 1;
}

/* ------------------------------------------------------------ WebAuthn (passkeys: Face ID, Touch ID, Windows Hello) */

/**
 * Relying party for this request. The browser's Origin must be this site (any port on localhost in
 * development). The RP id is psiprod.com on all its subdomains, so one passkey works on the website, on
 * mail.psiprod.com and in the mobile app.
 * @param {import('node:http').IncomingMessage} req
 */
function relyingParty(req) {
  const server = new URL(originOf(req));
  const claimed = header(req, 'origin');
  let origin = server.origin;
  if (claimed) {
    /** @type {URL} */
    let u;
    try {
      u = new URL(claimed);
    } catch {
      return fail(400, 'bad_origin');
    }
    const local = (/** @type {string} */ h) => h === 'localhost';
    if (!(u.hostname === server.hostname || (local(u.hostname) && (local(server.hostname) || server.hostname === '127.0.0.1')))) fail(400, 'bad_origin');
    origin = u.origin;
  }
  const host = new URL(origin).hostname;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) fail(400, 'passkeys_need_domain');
  return { id: host.endsWith(`.${DOMAIN}`) ? DOMAIN : host.replace(/^www\./, ''), origin, name: 'PSIPROD' };
}

/**
 * Minimal CBOR decoder (RFC 8949) for WebAuthn attestation objects and COSE keys.
 * @param {Buffer} buf @param {number} [start]
 */
function cborDecode(buf, start = 0) {
  let pos = start;
  let depth = 0;
  const need = (/** @type {number} */ n) => {
    if (pos + n > buf.length) throw new Error('cbor: truncated');
  };
  /** @returns {any} */
  const read = () => {
    if (++depth > 16) throw new Error('cbor: too deep');
    need(1);
    const ib = buf[pos++];
    const major = ib >> 5;
    const ai = ib & 31;
    let len = 0;
    if (ai < 24) len = ai;
    else if (ai === 24) (need(1), (len = buf[pos]), (pos += 1));
    else if (ai === 25) (need(2), (len = buf.readUInt16BE(pos)), (pos += 2));
    else if (ai === 26) (need(4), (len = buf.readUInt32BE(pos)), (pos += 4));
    else if (ai === 27) (need(8), (len = Number(buf.readBigUInt64BE(pos))), (pos += 8));
    else throw new Error('cbor: indefinite length');
    /** @type {any} */
    let value;
    switch (major) {
      case 0:
        value = len;
        break;
      case 1:
        value = -1 - len;
        break;
      case 2:
        need(len);
        value = buf.subarray(pos, pos + len);
        pos += len;
        break;
      case 3:
        need(len);
        value = buf.subarray(pos, pos + len).toString('utf8');
        pos += len;
        break;
      case 4:
        if (len > 1000) throw new Error('cbor: too long');
        value = [];
        for (let i = 0; i < len; i++) value.push(read());
        break;
      case 5:
        if (len > 1000) throw new Error('cbor: too long');
        value = new Map();
        for (let i = 0; i < len; i++) {
          const k = read();
          value.set(k, read());
        }
        break;
      case 6:
        value = read();
        break;
      default:
        if (ai === 20) value = false;
        else if (ai === 21) value = true;
        else if (ai === 22) value = null;
        else throw new Error('cbor: unsupported value');
    }
    depth--;
    return value;
  };
  return { value: read(), end: pos };
}

/** @param {Buffer} ad */
function parseAuthData(ad) {
  if (ad.length < 37) throw new Error('authData too short');
  const flags = ad[32];
  /** @type {{ rpIdHash: Buffer, up: boolean, uv: boolean, at: boolean, signCount: number, credentialId?: Buffer, cose?: Map<number, any> }} */
  const out = { rpIdHash: ad.subarray(0, 32), up: !!(flags & 0x01), uv: !!(flags & 0x04), at: !!(flags & 0x40), signCount: ad.readUInt32BE(33) };
  if (out.at) {
    let p = 37 + 16; // aaguid
    if (ad.length < p + 2) throw new Error('authData truncated');
    const idLen = ad.readUInt16BE(p);
    p += 2;
    if (idLen < 1 || idLen > 1023 || ad.length < p + idLen) throw new Error('bad credential id');
    out.credentialId = ad.subarray(p, p + idLen);
    out.cose = cborDecode(ad, p + idLen).value;
  }
  return out;
}

/** COSE public key => { alg, spki (base64url DER) }. Accepts ES256, EdDSA and RS256. @param {Map<number, any> | undefined} cose */
function coseToKey(cose) {
  if (!(cose instanceof Map)) throw new Error('no public key');
  const kty = cose.get(1);
  const alg = Number(cose.get(3));
  const b = (/** @type {unknown} */ v) => {
    if (!Buffer.isBuffer(v)) throw new Error('bad key');
    return v.toString('base64url');
  };
  /** @type {crypto.JsonWebKey} */
  let jwk;
  if (kty === 2 && alg === -7 && cose.get(-1) === 1) jwk = { kty: 'EC', crv: 'P-256', x: b(cose.get(-2)), y: b(cose.get(-3)) };
  else if (kty === 1 && alg === -8 && cose.get(-1) === 6) jwk = { kty: 'OKP', crv: 'Ed25519', x: b(cose.get(-2)) };
  else if (kty === 3 && alg === -257) jwk = { kty: 'RSA', n: b(cose.get(-1)), e: b(cose.get(-2)) };
  else throw new Error('unsupported key type');
  const key = crypto.createPublicKey({ key: jwk, format: 'jwk' });
  return { alg, spki: key.export({ type: 'spki', format: 'der' }).toString('base64url') };
}

/** @param {number} alg @param {string} spki @param {Buffer} data @param {Buffer} sig */
function verifySignature(alg, spki, data, sig) {
  const key = crypto.createPublicKey({ key: Buffer.from(spki, 'base64url'), format: 'der', type: 'spki' });
  if (alg === -7) return crypto.verify('sha256', data, { key, dsaEncoding: 'der' }, sig);
  if (alg === -257) return crypto.verify('sha256', data, key, sig);
  if (alg === -8) return crypto.verify(null, data, key, sig);
  return false;
}

/** @param {Buffer} raw @param {string} type @param {{ challenge: string, origin: string }} expected */
function checkClientData(raw, type, expected) {
  /** @type {Record<string, unknown>} */
  let cd;
  try {
    cd = JSON.parse(raw.toString('utf8'));
  } catch {
    return fail(400, 'passkey_invalid');
  }
  if (cd.type !== type || cd.challenge !== expected.challenge || (cd.origin !== expected.origin && cd.origin !== ANDROID_ORIGIN) || cd.crossOrigin === true) fail(400, 'passkey_invalid');
}

/** "iPhone", "Mac", "Windows"… as a default passkey name. */
const passkeyName = (/** @type {import('node:http').IncomingMessage} */ req) => deviceLabel(req).split(' · ')[0];

/** The challenge sent to the browser, if it is still valid and used on the same site. @param {import('node:http').IncomingMessage} req @param {string} kind @param {string} raw */
async function takeChallenge(req, kind, raw) {
  const t = await takeToken(kind, raw);
  if (!t) return fail(400, 'challenge_expired');
  if (relyingParty(req).origin !== t.data.origin) fail(400, 'passkey_invalid');
  return t;
}

/** Options of navigator.credentials.get(). @param {import('node:http').IncomingMessage} req @param {string} kind token kind */
export async function passkeySignInOptions(req, kind) {
  const rp = relyingParty(req);
  const challenge = randomToken(32);
  const token = await createToken(kind, null, { challenge, origin: rp.origin, rpId: rp.id }, CHALLENGE_TTL);
  return { token, options: { challenge, rpId: rp.id, timeout: 120000, userVerification: 'required', allowCredentials: [] } };
}

/**
 * Checks the answer of navigator.credentials.get(). Returns the new signature counter, or -1 when it is refused.
 * @param {{ data: Record<string, any> }} t @param {Record<string, any>} cred @param {Record<string, any>} pk stored passkey @param {string} owner its user handle
 */
function assertionCount(t, cred, pk, owner) {
  const clientData = b64d(cred.clientDataJSON);
  checkClientData(clientData, 'webauthn.get', { challenge: t.data.challenge, origin: t.data.origin });
  const authData = b64d(cred.authenticatorData);
  const signature = b64d(cred.signature, 4000);
  try {
    const ad = parseAuthData(authData);
    if (!ad.rpIdHash.equals(sha256(t.data.rpId)) || !ad.up || !ad.uv || (cred.userHandle && str(cred.userHandle) !== owner)) return -1;
    if (!verifySignature(Number(pk.alg), pk.public_key, Buffer.concat([authData, sha256(clientData)]), signature)) return -1;
    const stored = Number(pk.sign_count) || 0;
    if ((ad.signCount !== 0 || stored !== 0) && ad.signCount <= stored) return -1; // cloned authenticator
    return ad.signCount;
  } catch {
    return -1;
  }
}

/**
 * Options of navigator.credentials.create().
 * @param {import('node:http').IncomingMessage} req @param {string} kind token kind
 * @param {{ id: number, handle: string, email: string, name: string }} owner @param {Record<string, any>[]} existing passkeys of the owner
 */
async function creationOptions(req, kind, owner, existing) {
  const rp = relyingParty(req);
  const challenge = randomToken(32);
  const token = await createToken(kind, owner.id, { challenge, origin: rp.origin, rpId: rp.id }, CHALLENGE_TTL);
  return {
    token,
    options: {
      challenge,
      rp: { id: rp.id, name: rp.name },
      user: { id: owner.handle, name: owner.email, displayName: owner.name },
      pubKeyCredParams: [
        { type: 'public-key', alg: -7 },
        { type: 'public-key', alg: -8 },
        { type: 'public-key', alg: -257 },
      ],
      timeout: 120000,
      attestation: 'none',
      authenticatorSelection: { residentKey: 'required', requireResidentKey: true, userVerification: 'required' },
      excludeCredentials: existing.map((c) => ({ type: 'public-key', id: c.credential_id, ...(c.transports ? { transports: String(c.transports).split(',') } : {}) })),
      hints: ['client-device'],
    },
  };
}

/** Checks the answer of navigator.credentials.create(). @param {import('node:http').IncomingMessage} req @param {string} kind @param {number} ownerId @param {Record<string, any>} input */
async function readCreation(req, kind, ownerId, input) {
  const t = await takeChallenge(req, kind, str(input.token));
  if (t.user_id !== ownerId) fail(400, 'challenge_expired');
  const cred = input.credential && typeof input.credential === 'object' ? input.credential : {};
  checkClientData(b64d(cred.clientDataJSON), 'webauthn.create', { challenge: t.data.challenge, origin: t.data.origin });
  /** @type {{ credentialId: Buffer, alg: number, spki: string }} */
  let parsed;
  try {
    const att = cborDecode(b64d(cred.attestationObject)).value;
    if (!(att instanceof Map) || !Buffer.isBuffer(att.get('authData'))) throw new Error('bad attestation');
    const ad = parseAuthData(att.get('authData'));
    if (!ad.rpIdHash.equals(sha256(t.data.rpId)) || !ad.up || !ad.uv || !ad.at || !ad.credentialId) throw new Error('bad flags');
    parsed = { credentialId: ad.credentialId, ...coseToKey(ad.cose) };
  } catch (e) {
    console.error('PSIPROD passkey registration rejected:', /** @type {Error} */ (e)?.message);
    return fail(400, 'passkey_invalid');
  }
  const credentialId = parsed.credentialId.toString('base64url');
  if (cred.id && str(cred.id) !== credentialId) fail(400, 'passkey_invalid');
  const transports = (Array.isArray(cred.transports) ? cred.transports : [])
    .map(String)
    .filter((x) => /^[a-z-]{2,20}$/.test(x))
    .slice(0, 6)
    .join(',');
  const name = [...str(input.name).trim()].slice(0, 120).join('') || passkeyName(req);
  return { credentialId, alg: parsed.alg, spki: parsed.spki, transports, name };
}

/** The random id that stands for a person in their passkeys. @param {'users' | 'mail_accounts'} table @param {number} id */
async function handleOf(table, id) {
  await query(`UPDATE ${table} SET webauthn_handle = $1 WHERE id = $2 AND webauthn_handle = ''`, [randomToken(16), id]);
  return str(await scalar(`SELECT webauthn_handle FROM ${table} WHERE id = $1`, [id]));
}

/** @param {import('node:http').IncomingMessage} req @param {Record<string, any>} me */
async function passkeyRegistrationOptions(req, me) {
  const id = Number(me.id);
  const existing = await rows('SELECT credential_id, transports FROM user_passkeys WHERE user_id = $1', [id]);
  return creationOptions(req, 'webauthn_reg', { id, handle: await handleOf('users', id), email: me.email, name: me.name }, existing);
}

/** @param {import('node:http').IncomingMessage} req @param {Record<string, any>} me @param {Record<string, any>} input */
async function passkeyRegister(req, me, input) {
  const k = await readCreation(req, 'webauthn_reg', Number(me.id), input);
  const row = await one(
    `INSERT INTO user_passkeys (user_id, credential_id, public_key, alg, sign_count, transports, name) VALUES ($1, $2, $3, $4, 0, $5, $6)
     ON CONFLICT (credential_id) DO NOTHING RETURNING id, name, created_at, last_used_at`,
    [me.id, k.credentialId, k.spki, k.alg, k.transports, k.name],
  );
  if (!row) fail(409, 'passkey_exists');
  await logActivity(me, 'passkey_added', 'user', Number(me.id), k.name);
  return { id: Number(row.id), name: row.name, created_at: row.created_at, last_used_at: row.last_used_at };
}

/* ---- the same for mailboxes (webmail.js) */

/** @param {number} accountId */
export const mailPasskeys = (accountId) => rows('SELECT id, name, created_at, last_used_at FROM mail_passkeys WHERE account_id = $1 ORDER BY id DESC', [accountId]);

/** @param {import('node:http').IncomingMessage} req @param {{ id: number, email: string, display_name: string }} account */
export async function mailPasskeyOptions(req, account) {
  const existing = await rows('SELECT credential_id, transports FROM mail_passkeys WHERE account_id = $1', [account.id]);
  return creationOptions(req, 'mail_webauthn_reg', { id: account.id, handle: await handleOf('mail_accounts', account.id), email: account.email, name: account.display_name || account.email }, existing);
}

/** @param {import('node:http').IncomingMessage} req @param {{ id: number }} account @param {Record<string, any>} input */
export async function mailPasskeyAdd(req, account, input) {
  const k = await readCreation(req, 'mail_webauthn_reg', account.id, input);
  const r = await query(
    `INSERT INTO mail_passkeys (account_id, credential_id, public_key, alg, transports, name) VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT (credential_id) DO NOTHING`,
    [account.id, k.credentialId, k.spki, k.alg, k.transports, k.name],
  );
  if (r.rowCount !== 1) fail(409, 'passkey_exists');
}

/** The mailbox a passkey signs in to. @param {import('node:http').IncomingMessage} req @param {Record<string, any>} input @returns {Promise<number>} */
export async function mailPasskeySignIn(req, input) {
  const t = await takeChallenge(req, 'mail_webauthn_auth', str(input.token));
  const cred = input.credential && typeof input.credential === 'object' ? input.credential : {};
  const pk = await one('SELECT p.*, a.webauthn_handle FROM mail_passkeys p JOIN mail_accounts a ON a.id = p.account_id WHERE p.credential_id = $1', [str(cred.id).slice(0, 1400)]);
  if (!pk) return fail(401, 'passkey_unknown');
  const signCount = assertionCount(t, cred, pk, str(pk.webauthn_handle));
  if (signCount < 0) {
    await sleep(300);
    fail(401, 'passkey_invalid');
  }
  await query('UPDATE mail_passkeys SET sign_count = $1, last_used_at = LOCALTIMESTAMP(0) WHERE id = $2', [signCount, pk.id]);
  return Number(pk.account_id);
}

/* ------------------------------------------------------------ e-mails */

/** @param {string} title @param {string[]} paragraphs @param {{ label: string, url: string } | null} button */
function mailHtml(title, paragraphs, button) {
  const p = paragraphs.map((t) => `<p style="margin:0 0 14px;line-height:1.55">${escapeHtml(t)}</p>`).join('');
  const b = button
    ? `<p style="margin:22px 0"><a href="${escapeHtml(button.url)}" style="display:inline-block;background:#ed2123;color:#fff;text-decoration:none;font-weight:600;padding:12px 22px;border-radius:10px">${escapeHtml(button.label)}</a></p><p style="margin:0 0 14px;font-size:12px;color:#777;word-break:break-all">${escapeHtml(button.url)}</p>`
    : '';
  return `<!doctype html><html><body style="margin:0;background:#f4f4f5;font-family:Arial,Helvetica,sans-serif;color:#111"><div style="max-width:520px;margin:0 auto;padding:32px 20px"><div style="background:#fff;border-radius:16px;padding:28px"><p style="margin:0 0 18px;font-weight:800;letter-spacing:.06em">PSIPROD</p><h1 style="margin:0 0 16px;font-size:20px">${escapeHtml(title)}</h1>${p}${b}</div><p style="font-size:12px;color:#888;text-align:center;margin-top:16px">PSIPROD Admin</p></div></body></html>`;
}

/** @param {{ name: string, email: string }} user @param {string} link */
async function sendResetMail(user, link) {
  const title = 'Réinitialiser votre mot de passe';
  const lines = [
    `Bonjour ${user.name},`,
    'Une demande de réinitialisation du mot de passe a été faite pour votre compte PSIPROD Admin. Ce lien est valable 1 heure et ne peut servir qu’une fois.',
    'Si vous n’êtes pas à l’origine de cette demande, ignorez cet e-mail : votre mot de passe actuel reste valable.',
  ];
  await sendMail({
    to: user.email,
    subject: 'Réinitialisation de votre mot de passe — PSIPROD Admin',
    text: `${lines[0]}\n\n${lines[1]}\n\n${link}\n\n${lines[2]}\n\n— PSIPROD`,
    html: mailHtml(title, lines, { label: 'Choisir un nouveau mot de passe', url: link }),
  });
}

/** @param {import('node:http').IncomingMessage} req @param {{ name: string, email: string }} user @param {string} how */
function notifyPasswordChanged(req, user, how) {
  if (!mailConfigured()) return;
  const lines = [
    `Bonjour ${user.name},`,
    `Le mot de passe de votre compte PSIPROD Admin a été modifié (${how}).`,
    'Si vous n’êtes pas à l’origine de ce changement, contactez immédiatement un administrateur.',
  ];
  waitUntil(
    sendMail({
      to: user.email,
      subject: 'Votre mot de passe a été modifié — PSIPROD Admin',
      text: `${lines.join('\n\n')}\n\n${originOf(req)}/admin\n\n— PSIPROD`,
      html: mailHtml('Mot de passe modifié', lines, { label: 'Ouvrir PSIPROD Admin', url: `${originOf(req)}/admin` }),
    }).catch((e) => console.error('PSIPROD mail failed:', e?.message)),
  );
}

/** Create a reset link and e-mail it. @param {import('node:http').IncomingMessage} req @param {{ id: number, name: string, email: string }} user */
async function issueResetLink(req, user) {
  await query(`DELETE FROM auth_tokens WHERE kind = 'reset' AND user_id = $1`, [user.id]);
  const token = await createToken('reset', Number(user.id), null, RESET_TTL);
  const link = `${originOf(req)}/admin/reset-password?token=${token}`;
  waitUntil(sendResetMail(user, link).catch((e) => console.error('PSIPROD mail failed:', e?.message)));
}

/* ------------------------------------------------------------ public auth routes */

/**
 * @param {import('node:http').IncomingMessage} req
 * @param {import('node:http').ServerResponse} res
 * @param {string[]} seg  ['auth', action, ...]
 * @param {string} method
 */
export async function authRoute(req, res, seg, method) {
  const action = seg[1] || '';
  const ip = clientIp(req);

  if (action === 'options' && method === 'GET') {
    return sendJson(res, 200, { forgot: true, mail: mailConfigured(), passkeys: true, remember: true, two_factor: true });
  }

  if (action === 'login' && method === 'POST') {
    const input = await jsonBody(req);
    const email = str(input.email).trim().toLowerCase();
    const password = str(input.password);
    const remember = input.remember === true;
    if (Number(await scalar('SELECT COUNT(*) FROM users')) === 0) fail(503, 'setup_required');
    if (!(await rateLimit('login', ip, 8, 900))) fail(429, 'too_many_attempts');
    const user = await one('SELECT * FROM users WHERE email = $1', [email]);
    if (!user || password.length > MAX_PASSWORD || !(await bcrypt.compare(password, user.password_hash))) {
      await recordLogin(req, user ? Number(user.id) : null, email, 'password', false);
      await sleep(300);
      fail(401, 'invalid_credentials');
    }
    await rateLimitClear('login', ip);
    if (user.totp_enabled) {
      const token = await createToken('mfa', Number(user.id), { remember }, MFA_TTL);
      return sendJson(res, 200, { two_factor: true, token });
    }
    await alsoMailbox(req, res, user.email, password);
    return completeLogin(req, res, user, 'password', remember);
  }

  if (action === '2fa' && method === 'POST') {
    const input = await jsonBody(req);
    if (!(await rateLimit('mfa', ip, 12, 900))) fail(429, 'too_many_attempts');
    const t = await findToken('mfa', str(input.token));
    if (!t) fail(401, 'mfa_expired');
    const user = await one('SELECT * FROM users WHERE id = $1', [t.user_id]);
    if (!user || !user.totp_enabled) {
      await query('DELETE FROM auth_tokens WHERE id = $1', [t.id]);
      fail(401, 'mfa_expired');
    }
    const code = str(input.code).trim().slice(0, 40);
    const isTotp = /^[\d\s-]{6,9}$/.test(code);
    const ok = isTotp ? await useTotpCode(user, code) : await useRecoveryCode(user, code);
    if (!ok) {
      const attempts = t.attempts + 1;
      if (attempts >= MFA_MAX_ATTEMPTS) await query('DELETE FROM auth_tokens WHERE id = $1', [t.id]);
      else await query('UPDATE auth_tokens SET attempts = $1 WHERE id = $2', [attempts, t.id]);
      await recordLogin(req, Number(user.id), user.email, isTotp ? '2fa' : 'recovery', false);
      await sleep(300);
      fail(401, attempts >= MFA_MAX_ATTEMPTS ? 'mfa_expired' : 'invalid_code');
    }
    if (!(await takeToken('mfa', str(input.token)))) fail(401, 'mfa_expired');
    return completeLogin(req, res, user, isTotp ? '2fa' : 'recovery', !!t.data.remember);
  }

  if (action === 'passkey' && seg[2] === 'options' && method === 'POST') {
    if (!(await rateLimit('passkey_opt', ip, 30, 900))) fail(429, 'too_many_attempts');
    return sendJson(res, 200, await passkeySignInOptions(req, 'webauthn_auth'));
  }

  if (action === 'passkey' && seg[2] === 'verify' && method === 'POST') {
    const input = await jsonBody(req);
    if (!(await rateLimit('passkey', ip, 20, 900))) fail(429, 'too_many_attempts');
    const t = await takeChallenge(req, 'webauthn_auth', str(input.token));
    const cred = input.credential && typeof input.credential === 'object' ? input.credential : {};
    const credentialId = str(cred.id).slice(0, 1400);
    const pk = credentialId ? await one('SELECT * FROM user_passkeys WHERE credential_id = $1', [credentialId]) : null;
    if (!pk) {
      await recordLogin(req, null, '', 'passkey', false);
      fail(401, 'passkey_unknown');
    }
    const user = await one('SELECT * FROM users WHERE id = $1', [pk.user_id]);
    if (!user) fail(401, 'passkey_unknown');
    const signCount = assertionCount(t, cred, pk, str(user.webauthn_handle));
    if (signCount < 0) {
      await recordLogin(req, Number(user.id), user.email, 'passkey', false);
      await sleep(300);
      fail(401, 'passkey_invalid');
    }
    await query('UPDATE user_passkeys SET sign_count = $1, last_used_at = LOCALTIMESTAMP(0) WHERE id = $2', [signCount, pk.id]);
    return completeLogin(req, res, user, 'passkey', input.remember === true);
  }

  if (action === 'forgot' && method === 'POST') {
    const input = await jsonBody(req);
    const email = str(input.email).trim().toLowerCase();
    if (!isEmail(email)) fail(422, 'validation', { fields: { email: 'invalid' } });
    if (!(await rateLimit('forgot', ip, 5, 3600))) fail(429, 'too_many_requests');
    const mail = mailConfigured();
    if (mail && (await rateLimit('forgot_mail', sha256hex(email).slice(0, 40), 3, 3600))) {
      const user = await one('SELECT id, name, email FROM users WHERE email = $1', [email]);
      if (user) await issueResetLink(req, user);
    }
    await sleep(200 + Math.floor(Math.random() * 200)); // same timing whether or not the account exists
    return sendJson(res, 200, { ok: true, mail });
  }

  if (action === 'reset' && method === 'GET') {
    const t = await findToken('reset', str(queryOf(req).token));
    const user = t ? await one('SELECT name, email FROM users WHERE id = $1', [t.user_id]) : null;
    if (!user) fail(410, 'link_expired');
    return sendJson(res, 200, { ok: true, name: user.name, email: user.email });
  }

  if (action === 'reset' && method === 'POST') {
    const input = await jsonBody(req);
    if (!(await rateLimit('reset', ip, 10, 3600))) fail(429, 'too_many_requests');
    const password = str(input.password);
    checkPassword(password);
    const t = await takeToken('reset', str(input.token));
    const user = t ? await one('SELECT id, name, email FROM users WHERE id = $1', [t.user_id]) : null;
    if (!user) fail(410, 'link_expired');
    const hash = await bcrypt.hash(password, 12);
    await query(`UPDATE users SET password_hash = $1, password_changed_at = LOCALTIMESTAMP(0), relogin_after = ${NOW} WHERE id = $2`, [hash, user.id]);
    if (onePassword(user.email)) await alsoMailboxPassword(user.email, hash);
    await query(`DELETE FROM auth_tokens WHERE user_id = $1 AND kind IN ('reset', 'mfa')`, [user.id]);
    await recordLogin(req, Number(user.id), user.email, 'reset', true);
    await logActivity(user, 'password_reset', 'user', Number(user.id), user.name);
    notifyPasswordChanged(req, user, 'lien « mot de passe oublié »');
    endSession(req, res);
    return sendJson(res, 200, { ok: true, email: user.email });
  }

  fail(404, 'not_found');
}

/* ------------------------------------------------------------ the signed-in user's account */

/** @param {number} userId */
async function securitySummary(userId) {
  const u = await one('SELECT totp_enabled, recovery_codes, password_changed_at, created_at FROM users WHERE id = $1', [userId]);
  const passkeys = await rows('SELECT id, name, created_at, last_used_at FROM user_passkeys WHERE user_id = $1 ORDER BY created_at DESC, id DESC', [userId]);
  const logins = await rows('SELECT id, method, success, ip, device, created_at FROM login_events WHERE user_id = $1 ORDER BY created_at DESC, id DESC LIMIT 12', [userId]);
  const last = await one('SELECT method, ip, device, created_at FROM login_events WHERE user_id = $1 AND success = true ORDER BY created_at DESC, id DESC OFFSET 1 LIMIT 1', [userId]);
  const failed = Number(await scalar(`SELECT COUNT(*) FROM login_events WHERE user_id = $1 AND success = false AND created_at > LOCALTIMESTAMP - INTERVAL '30 days'`, [userId]));
  return {
    totp_enabled: !!u?.totp_enabled,
    recovery_left: recoveryList(u?.recovery_codes).length,
    password_changed_at: u?.password_changed_at ?? null,
    passkeys: passkeys.map((p) => ({ ...p, id: Number(p.id) })),
    logins: logins.map((l) => ({ ...l, id: Number(l.id) })),
    previous_login: last,
    failed_30d: failed,
    mail: mailConfigured(),
  };
}

/** @param {Record<string, any>} me @param {unknown} password */
async function confirmPassword(me, password) {
  const user = await one('SELECT password_hash FROM users WHERE id = $1', [me.id]);
  if (!user || !(await bcrypt.compare(str(password), user.password_hash))) fail(403, 'invalid_current_password');
}

/**
 * /api/admin/account[/...]
 * @param {import('node:http').IncomingMessage} req
 * @param {import('node:http').ServerResponse} res
 * @param {Record<string, any>} me
 * @param {string[]} seg
 * @param {string} method
 */
export async function accountRoute(req, res, me, seg, method) {
  const sub = seg[2] || '';
  if (sub === 'card') return teamCardRoute(req, res, me, method);
  const input = method === 'GET' || method === 'DELETE' ? {} : await jsonBody(req);
  const ip = clientIp(req);

  if (!sub && method === 'GET') {
    const user = await one(`SELECT u.id, u.name, u.email, u.role, ${USER_PHOTO} AS avatar, u.last_login_at FROM users u WHERE u.id = $1`, [me.id]);
    return sendJson(res, 200, { user: publicUser(user), security: await securitySummary(Number(me.id)) });
  }

  if (!sub && method === 'PUT') {
    const user = await one('SELECT * FROM users WHERE id = $1', [me.id]);
    const name = [...str(input.name ?? user.name).trim()].slice(0, 120).join('');
    const email = str(input.email ?? user.email).trim().toLowerCase();
    const avatar = input.avatar === undefined ? null : cleanAvatar(input.avatar);
    const next = str(input.new_password);
    if (!name || !isEmail(email)) fail(422, 'validation');
    cleanCardFields(input);
    // Changing the sign-in e-mail or the password needs the current password.
    if (email !== user.email || next !== '') {
      if (!(await rateLimit('account_pw', ip, 10, 900))) fail(429, 'too_many_attempts');
      if (!(await bcrypt.compare(str(input.current_password), user.password_hash))) fail(403, 'invalid_current_password');
    }
    if (email !== user.email && Number(await scalar('SELECT COUNT(*) FROM users WHERE email = $1 AND id <> $2', [email, me.id])) > 0) fail(409, 'email_taken');
    // The address opens the mailbox of the same name (one-login.js): only its owner, or an administrator, can take it.
    if (email !== user.email && email.endsWith(`@${DOMAIN}`) && me.role !== 'admin') {
      const box = await mailSession(req, res);
      if (box?.account.email.toLowerCase() !== email) fail(409, 'email_taken');
    }
    if (next !== '') checkPassword(next);
    await query('UPDATE users SET name = $1, email = $2 WHERE id = $3', [name, email, me.id]);
    if (avatar !== null) await savePhoto(Number(me.id), avatar);
    await saveCardFields(Number(me.id), input);
    await syncCard(Number(me.id));
    if (next !== '') {
      const hash = await bcrypt.hash(next, 12);
      await query(`UPDATE users SET password_hash = $1, password_changed_at = LOCALTIMESTAMP(0), relogin_after = ${NOW} WHERE id = $2`, [hash, me.id]);
      if (onePassword(email)) await alsoMailboxPassword(email, hash);
      await renewSession(req, res, Number(me.id)); // other browsers are signed out
      notifyPasswordChanged(req, { name, email }, 'depuis Mon compte');
    }
    const fresh = await one(`SELECT u.id, u.name, u.email, u.role, ${USER_PHOTO} AS avatar, u.last_login_at FROM users u WHERE u.id = $1`, [me.id]);
    return sendJson(res, 200, { user: publicUser(fresh), card: await cardContent(Number(me.id), str(input.lang)) });
  }

  // ---- two-step verification (authenticator app)
  if (sub === '2fa') {
    const step = seg[3] || '';
    if (step === 'setup' && method === 'POST') {
      const secret = base32Encode(crypto.randomBytes(20));
      const token = await createToken('totp_setup', Number(me.id), { secret: await seal(secret) }, SETUP_TTL);
      const label = encodeURIComponent(`PSIPROD Admin:${me.email}`);
      const uri = `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent('PSIPROD Admin')}&algorithm=SHA1&digits=6&period=30`;
      return sendJson(res, 200, { token, secret, uri });
    }
    if (step === 'enable' && method === 'POST') {
      if (!(await rateLimit('account_pw', ip, 10, 900))) fail(429, 'too_many_attempts');
      await confirmPassword(me, input.password);
      const t = await findToken('totp_setup', str(input.token));
      if (!t || t.user_id !== Number(me.id)) fail(410, 'setup_expired');
      const secret = await unseal(t.data.secret);
      const matched = secret ? totpMatch(secret, str(input.code)) : -1;
      if (matched < 0) fail(422, 'invalid_code');
      await takeToken('totp_setup', str(input.token));
      const codes = newRecoveryCodes();
      await query('UPDATE users SET totp_secret = $1, totp_enabled = true, totp_last_step = $2, recovery_codes = $3 WHERE id = $4', [
        await seal(secret),
        matched,
        JSON.stringify(codes.map(hashRecovery)),
        me.id,
      ]);
      await logActivity(me, '2fa_enabled', 'user', Number(me.id), me.name);
      return sendJson(res, 200, { recovery_codes: codes, security: await securitySummary(Number(me.id)) });
    }
    if (step === 'disable' && method === 'POST') {
      if (!(await rateLimit('account_pw', ip, 10, 900))) fail(429, 'too_many_attempts');
      await confirmPassword(me, input.password);
      await query('UPDATE users SET totp_enabled = false, totp_secret = NULL, totp_last_step = 0, recovery_codes = NULL WHERE id = $1', [me.id]);
      await logActivity(me, '2fa_disabled', 'user', Number(me.id), me.name);
      return sendJson(res, 200, { security: await securitySummary(Number(me.id)) });
    }
    if (step === 'recovery' && method === 'POST') {
      if (!(await rateLimit('account_pw', ip, 10, 900))) fail(429, 'too_many_attempts');
      await confirmPassword(me, input.password);
      const u = await one('SELECT totp_enabled FROM users WHERE id = $1', [me.id]);
      if (!u?.totp_enabled) fail(400, '2fa_not_enabled');
      const codes = newRecoveryCodes();
      await query('UPDATE users SET recovery_codes = $1 WHERE id = $2', [JSON.stringify(codes.map(hashRecovery)), me.id]);
      return sendJson(res, 200, { recovery_codes: codes, security: await securitySummary(Number(me.id)) });
    }
  }

  // ---- passkeys (Face ID, Touch ID, Windows Hello)
  if (sub === 'passkeys') {
    const pid = seg[3] && /^\d+$/.test(seg[3]) ? Number(seg[3]) : null;
    if (seg[3] === 'options' && method === 'POST') return sendJson(res, 200, await passkeyRegistrationOptions(req, me));
    if (!seg[3] && method === 'POST') return sendJson(res, 201, { item: await passkeyRegister(req, me, input), security: await securitySummary(Number(me.id)) });
    if (pid && (method === 'PATCH' || method === 'PUT')) {
      const name = [...str(input.name).trim()].slice(0, 120).join('');
      if (!name) fail(422, 'validation');
      const r = await query('UPDATE user_passkeys SET name = $1 WHERE id = $2 AND user_id = $3', [name, pid, me.id]);
      if (!r.rowCount) fail(404, 'not_found');
      return sendJson(res, 200, { security: await securitySummary(Number(me.id)) });
    }
    if (pid && method === 'DELETE') {
      const r = await one('DELETE FROM user_passkeys WHERE id = $1 AND user_id = $2 RETURNING name', [pid, me.id]);
      if (!r) fail(404, 'not_found');
      await logActivity(me, 'passkey_removed', 'user', Number(me.id), str(r.name));
      return sendJson(res, 200, { security: await securitySummary(Number(me.id)) });
    }
  }

  // ---- sign out every other browser / device
  if (sub === 'sessions' && seg[3] === 'revoke' && method === 'POST') {
    await query(`UPDATE users SET session_epoch = session_epoch + 1, relogin_after = ${NOW} WHERE id = $1`, [me.id]);
    await renewSession(req, res, Number(me.id));
    await logActivity(me, 'sessions_revoked', 'user', Number(me.id), me.name);
    return sendJson(res, 200, { ok: true });
  }

  fail(405, 'method_not_allowed');
}

/* ------------------------------------------------------------ user management (administrators) */

const USER_COLS = `u.id, u.name, u.email, u.role, ${USER_PHOTO} AS avatar, u.last_login_at, u.created_at, u.totp_enabled, u.team_id,
  (SELECT COUNT(*) FROM user_passkeys p WHERE p.user_id = u.id)::int AS passkeys`;

/** Id of an existing profile of the Team page, or null. @param {unknown} v */
async function teamProfile(v) {
  const id = Number.parseInt(String(v ?? ''), 10) || 0;
  return id > 0 && (await one('SELECT id FROM team WHERE id = $1', [id])) ? id : null;
}

/** @param {number} id */
const userRow = async (id) => one(`SELECT ${USER_COLS} FROM users u WHERE u.id = $1`, [id]);

/**
 * /api/admin/users[/...]
 * @param {import('node:http').IncomingMessage} req
 * @param {import('node:http').ServerResponse} res
 * @param {Record<string, any>} me
 * @param {string[]} seg
 * @param {string} method
 */
export async function usersRoute(req, res, me, seg, method) {
  const id = seg[2] && /^\d+$/.test(seg[2]) ? Number(seg[2]) : null;
  const input = method === 'GET' || method === 'DELETE' ? {} : await jsonBody(req);

  if (!id && method === 'GET') {
    const items = await rows(`SELECT ${USER_COLS} FROM users u ORDER BY u.id`);
    const team = await rows('SELECT id, name, role_en, role_fr, role_ar FROM team ORDER BY sort, id');
    const mailboxes = (await rows('SELECT email FROM mail_accounts ORDER BY email')).map((m) => m.email);
    return sendJson(res, 200, { items: items.map((u) => ({ ...u, id: Number(u.id) })), team, mailboxes, mail: mailConfigured() });
  }

  if (!id && method === 'POST') {
    const name = [...str(input.name).trim()].slice(0, 120).join('');
    const email = str(input.email).trim().toLowerCase();
    const pw = str(input.password);
    const role = isRole(input.role) ? str(input.role) : 'admin';
    if (!name || !isEmail(email)) fail(422, 'validation');
    const avatar = cleanAvatar(input.avatar);
    checkPassword(pw);
    if (Number(await scalar('SELECT COUNT(*) FROM users WHERE email = $1', [email])) > 0) fail(409, 'email_taken');
    /** @type {Record<string, unknown>} */
    const card = {};
    for (const k of ['phone', 'job_title']) if (str(input[k]).trim()) card[k] = input[k]; // empty: those of the Team page
    cleanCardFields(card);
    // Their mailbox, with the same first password. One statement: never an account without the mailbox that was asked for.
    const mailbox = input.mailbox ? await newMailboxAddress(input.mailbox) : null;
    const row = await one(
      `WITH u AS (INSERT INTO users (name, email, password_hash, role, team_id) VALUES ($1, $2, $3, $4, $5) RETURNING id),
            m AS (INSERT INTO mail_accounts (email, display_name, password_hash, role) SELECT $6::varchar, $1, $3, $7::varchar WHERE $6::varchar IS NOT NULL RETURNING id)
       SELECT u.id, (SELECT id FROM m) AS mailbox_id FROM u`,
      [name, email, await bcrypt.hash(pw, 12), role, await teamProfile(input.team_id), mailbox, await newMailboxRole()],
    );
    await saveCardFields(Number(row.id), card);
    if (avatar) await savePhoto(Number(row.id), avatar);
    await logActivity(me, 'created', 'user', Number(row.id), `${name} (${role})`);
    return sendJson(res, 201, { ok: true, item: await userRow(Number(row.id)), mailbox: mailbox && { id: row.mailbox_id, email: mailbox } });
  }

  if (id && (method === 'PUT' || method === 'PATCH')) {
    const target = await one('SELECT * FROM users WHERE id = $1', [id]);
    if (!target) fail(404, 'not_found');
    if (input.role !== undefined) {
      if (!isRole(input.role)) fail(422, 'validation', { field: 'role' });
      if (target.role === 'admin' && input.role !== 'admin' && Number(await scalar(`SELECT COUNT(*) FROM users WHERE role = 'admin'`)) <= 1) fail(400, 'last_admin');
      if (id === Number(me.id) && input.role !== target.role) fail(400, 'cannot_change_own_role');
    }
    const name = input.name === undefined ? target.name : [...str(input.name).trim()].slice(0, 120).join('');
    const email = input.email === undefined ? target.email : str(input.email).trim().toLowerCase();
    if (!name || !isEmail(email)) fail(422, 'validation');
    if (email !== target.email && Number(await scalar('SELECT COUNT(*) FROM users WHERE email = $1 AND id <> $2', [email, id])) > 0) fail(409, 'email_taken');
    const avatar = input.avatar === undefined ? null : cleanAvatar(input.avatar);
    const role = input.role === undefined ? target.role : str(input.role);
    const teamId = input.team_id === undefined ? target.team_id : await teamProfile(input.team_id);
    const pw = str(input.password);
    if (pw) checkPassword(pw);
    await query('UPDATE users SET name = $1, email = $2, role = $3, team_id = $4 WHERE id = $5', [name, email, role, teamId, id]);
    if (avatar !== null) await savePhoto(id, avatar);
    if (role !== target.role) await logActivity(me, 'role', 'user', id, `${name} → ${role}`);
    if (pw) {
      // The user's other sessions end (the cookie fingerprint includes the password hash).
      const hash = await bcrypt.hash(pw, 12);
      await query(`UPDATE users SET password_hash = $1, password_changed_at = LOCALTIMESTAMP(0), relogin_after = ${NOW} WHERE id = $2`, [hash, id]);
      if (input.both) await alsoMailboxPassword(email, hash);
      await query(`DELETE FROM auth_tokens WHERE user_id = $1 AND kind IN ('reset', 'mfa')`, [id]);
      await logActivity(me, 'password_set', 'user', id, name);
      if (id === Number(me.id)) await renewSession(req, res, id);
      else notifyPasswordChanged(req, { name, email }, `par ${me.name}`);
    }
    return sendJson(res, 200, { item: await userRow(id) });
  }

  // Turn off two-step verification and remove passkeys (lost phone), and sign the user out everywhere.
  if (id && seg[3] === 'reset-security' && method === 'POST') {
    const target = await one('SELECT id, name FROM users WHERE id = $1', [id]);
    if (!target) fail(404, 'not_found');
    await query(`UPDATE users SET totp_enabled = false, totp_secret = NULL, totp_last_step = 0, recovery_codes = NULL, session_epoch = session_epoch + 1, relogin_after = ${NOW} WHERE id = $1`, [id]);
    await query('DELETE FROM user_passkeys WHERE user_id = $1', [id]);
    await query(`DELETE FROM auth_tokens WHERE user_id = $1 AND kind IN ('mfa', 'webauthn_reg', 'totp_setup')`, [id]);
    await logActivity(me, 'security_reset', 'user', id, target.name);
    if (id === Number(me.id)) await renewSession(req, res, id);
    return sendJson(res, 200, { item: await userRow(id) });
  }

  // E-mail the user a link to choose a new password.
  if (id && seg[3] === 'send-reset' && method === 'POST') {
    if (!mailConfigured()) fail(400, 'mail_not_configured');
    const target = await one('SELECT id, name, email FROM users WHERE id = $1', [id]);
    if (!target) fail(404, 'not_found');
    await issueResetLink(req, target);
    await logActivity(me, 'reset_link', 'user', id, target.name);
    return sendJson(res, 200, { ok: true });
  }

  if (id && method === 'DELETE') {
    if (id === Number(me.id)) fail(400, 'cannot_delete_self');
    const target = await one('SELECT id, name, role FROM users WHERE id = $1', [id]);
    if (!target) fail(404, 'not_found');
    if (target.role === 'admin' && Number(await scalar(`SELECT COUNT(*) FROM users WHERE role = 'admin'`)) <= 1) fail(400, 'last_admin');
    await query('DELETE FROM users WHERE id = $1', [id]);
    await query('DELETE FROM user_passkeys WHERE user_id = $1', [id]);
    await query('DELETE FROM auth_tokens WHERE user_id = $1', [id]);
    await query('DELETE FROM qr_codes WHERE ref = $1', [`user:${id}`]); // their contact card
    await logActivity(me, 'deleted', 'user', id, target.name);
    return sendJson(res, 200, { ok: true });
  }

  fail(405, 'method_not_allowed');
}
