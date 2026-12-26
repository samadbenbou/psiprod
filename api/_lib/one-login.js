// @ts-check
/**
 * One sign-in for the admin and for Mail / Calendar. The two keep their own account, password and session; the session
 * of one opens the other when both belong to the same person:
 *  - the admin user and the mailbox have the same address, or
 *  - both were once signed in on the same device under the same name (team_chat_links).
 *  - or this device was told that they do, after both passwords were typed on it (the cookie psi_pair).
 * contact@psiprod.com is opened by several people: it opens the admin only on a device that was told so.
 *
 * POST /api/auth/continue   opens the admin with the session of the mailbox
 * POST /api/mail/continue   opens the mailbox with the session of the admin
 *   => the same answer as a sign-in, or { two_factor, token } when that account asks for its own code.
 * POST /api/auth/logout | /api/mail/logout   ends both sessions when they belong to the same person: { ok, both }
 *   { all: true } ends both in any case (the app).
 * POST /api/auth/pair   both are open, and one password was just typed: this device opens them together from now on.
 *
 * A password that is right for both accounts of an address opens both at once, contact@ included (alsoAdmin, alsoMailbox).
 *
 * An account does not open with a sign-in that is older than its last password change or "sign out everywhere"
 * (relogin_after), nor with one older than 30 days.
 */
import crypto from 'node:crypto';
import { adminSession, endSession } from './auth.js';
import { NOW, getSessionSecret, one, query } from './db.js';
import { cookies, fail, header, isHttps, jsonBody, sendJson } from './http.js';
import { colleagues } from './people.js';
import { WEBSITE_MAILBOX, endMailSession, mailSession, openMailbox } from './webmail.js';
import { openAdmin } from './security.js';

const MAX_AGE = 30 * 24 * 3600; // seconds since the person last typed a password, a code or used Face ID

const low = (/** @type {unknown} */ s) => String(s ?? '').trim().toLowerCase();

const PAIR = 'psi_pair';
const PAIR_AGE = 400 * 24 * 3600; // seconds, the longest a browser keeps a cookie
const JUST_NOW = 15 * 60; // seconds
const seconds = () => Math.floor(Date.now() / 1000);

/** @typedef {{ user: number, account: number, at: number }} Pair */
const signPair = async (/** @type {string} */ payload) => crypto.createHmac('sha256', await getSessionSecret()).update(`pair:${payload}`).digest();

/** The two accounts this device opens together. @param {import('node:http').IncomingMessage} req @returns {Promise<Pair | null>} */
async function readPair(req) {
  const [payload, mac] = (cookies(req)[PAIR] ?? '').split('.', 2);
  if (!payload || !mac) return null;
  const [given, expected] = [Buffer.from(mac, 'base64url'), await signPair(payload)];
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return null;
  try {
    return JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
}

/** @param {import('node:http').IncomingMessage} req @param {import('node:http').ServerResponse} res @param {Pair} pair */
async function writePair(req, res, pair) {
  const payload = Buffer.from(JSON.stringify(pair)).toString('base64url');
  const cookie = [`${PAIR}=${payload}.${(await signPair(payload)).toString('base64url')}`, 'Path=/api', 'HttpOnly', 'SameSite=Strict', `Max-Age=${PAIR_AGE}`, ...(isHttps(req) ? ['Secure'] : [])].join('; ');
  const prev = res.getHeader('Set-Cookie');
  res.setHeader('Set-Cookie', [...(Array.isArray(prev) ? prev : prev ? [String(prev)] : []), cookie]);
}

/** A new password, or "sign out everywhere", on either side: the device has to be told again. @param {Pair | null} pair */
async function validPair(pair) {
  if (!pair) return null;
  const row = await one('SELECT u.relogin_after AS u, a.relogin_after AS a FROM users u, mail_accounts a WHERE u.id = $1 AND a.id = $2 AND a.is_active', [pair.user, pair.account]);
  return row && pair.at >= Number(row.u) && pair.at >= Number(row.a) ? pair : null;
}

/** This device opens these two accounts together. @param {import('node:http').IncomingMessage} req @param {unknown} user @param {unknown} account */
export async function pairedHere(req, user, account) {
  const pair = await validPair(await readPair(req));
  return !!pair && pair.user === Number(user) && pair.account === Number(account);
}

/** @param {{ id: number, email: string }} user @returns {Promise<number | null>} */
async function mailboxOf(user) {
  const box = await one(
    `SELECT a.id FROM mail_accounts a LEFT JOIN team_chat_links l ON l.account_id = a.id AND l.user_id = $2
      WHERE a.is_active AND a.email <> $3 AND (lower(a.email) = lower($1) OR (l.user_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM users o WHERE lower(o.email) = lower(a.email))))
      ORDER BY (lower(a.email) = lower($1)) DESC, a.id LIMIT 1`,
    [user.email, user.id, WEBSITE_MAILBOX],
  );
  return box ? Number(box.id) : null;
}

/**
 * The person's own mailbox, never the shared one: as above, else the only one that carries their name.
 * It is only good to write a name on something: a name alone never opens a mailbox.
 * @param {{ id: number, email: string, name: string }} user @returns {Promise<number | null>}
 */
export async function ownMailbox(user) {
  const id = await mailboxOf(user);
  if (id || low(user.email) === WEBSITE_MAILBOX) return id;
  const named = [...(await colleagues()).values()].filter((p) => p.active && low(p.email) !== WEBSITE_MAILBOX && low(p.name) === low(user.name));
  return named.length === 1 ? Number(named[0].id) : null;
}

/** @param {{ id: number, email: string }} account @returns {Promise<number | null>} */
async function userOf(account) {
  if (low(account.email) === WEBSITE_MAILBOX) return null;
  const user = await one(
    `SELECT u.id FROM users u LEFT JOIN team_chat_links l ON l.user_id = u.id AND l.account_id = $2
      WHERE lower(u.email) = lower($1) OR l.account_id IS NOT NULL ORDER BY (lower(u.email) = lower($1)) DESC, u.id LIMIT 1`,
    [account.email, account.id],
  );
  return user ? Number(user.id) : null;
}

/**
 * Both sessions are open in this browser: remembered when the mailbox carries the name of the user.
 * @param {{ id: number, email: string, name: string }} user @param {{ id: number, email: string }} account
 */
export async function samePerson(user, account) {
  if (low(account.email) === WEBSITE_MAILBOX) return false;
  if (low(account.email) === low(user.email)) return true;
  if (low((await colleagues()).get(account.id)?.name) !== low(user.name)) return false;
  await query('INSERT INTO team_chat_links (account_id, user_id) VALUES ($1, $2) ON CONFLICT (account_id) DO NOTHING', [account.id, user.id]);
  return !!(await one('SELECT 1 AS ok FROM team_chat_links WHERE account_id = $1 AND user_id = $2', [account.id, user.id]));
}

/**
 * Passwords are kept apart, but the same address has one: a new password is also that of the other account.
 * @param {string} email @param {string} hash
 */
export async function alsoMailboxPassword(email, hash) {
  const box = await one(`UPDATE mail_accounts SET password_hash = $1, relogin_after = ${NOW} WHERE lower(email) = lower($2) RETURNING id`, [hash, email]);
  if (box) await query('DELETE FROM mail_passkeys WHERE account_id = $1', [box.id]); // as when the password of a mailbox is set in Comptes mail
  return !!box;
}

/** @param {string} email @param {string} hash */
export async function alsoUserPassword(email, hash) {
  const user = await one(`UPDATE users SET password_hash = $1, password_changed_at = LOCALTIMESTAMP(0), relogin_after = ${NOW} WHERE lower(email) = lower($2) RETURNING id`, [hash, email]);
  if (user) await query(`DELETE FROM auth_tokens WHERE user_id = $1 AND kind IN ('reset', 'mfa')`, [user.id]);
  return user ? Number(user.id) : null;
}

/** contact@ is used by several people: there the two passwords only change together when an administrator asks for it. @param {string} email */
export const onePassword = (email) => low(email) !== WEBSITE_MAILBOX;

/** @param {number} since @param {number} after */
const fresh = (since, after) => since >= after && Date.now() / 1000 - since <= MAX_AGE;

/**
 * Answers /continue, /pair and /logout; false for every other route.
 * @param {import('node:http').IncomingMessage} req @param {import('node:http').ServerResponse} res
 * @param {string[]} seg @param {string} method
 */
export async function oneLoginRoute(req, res, seg, method) {
  const action = seg[1];
  if (method !== 'POST' || seg[2] || !['continue', 'logout', 'pair'].includes(action)) return false;
  if (header(req, 'x-requested-with') !== 'psiprod') fail(403, 'csrf_check_failed');
  const [admin, mail] = [await adminSession(req, res), await mailSession(req, res)];

  if (action === 'pair') {
    if (seg[0] !== 'auth') return false;
    if (!admin || !mail) return fail(401, 'unauthorized');
    if (Math.max(admin.since, mail.since) < seconds() - JUST_NOW) fail(403, 'password_needed');
    await writePair(req, res, { user: Number(admin.user.id), account: Number(mail.account.id), at: seconds() });
    sendJson(res, 200, { ok: true });
    return true;
  }
  const pair = await validPair(await readPair(req));

  if (action === 'logout') {
    const all = (await jsonBody(req))?.all === true;
    const paired = !!pair && pair.user === Number(admin?.user.id) && pair.account === Number(mail?.account.id);
    const both = all || (!!admin && !!mail && (paired || low(admin.user.email) === low(mail.account.email) || (await mailboxOf(admin.user)) === mail.account.id || (await userOf(mail.account)) === admin.user.id || (await samePerson(admin.user, mail.account))));
    if (both || seg[0] === 'auth') endSession(req, res);
    if (both || seg[0] === 'mail') endMailSession(req, res);
    sendJson(res, 200, { ok: true, both });
    return true;
  }

  if (seg[0] === 'auth') {
    if (admin) fail(409, 'already_signed_in');
    const id = mail && (pair?.account === Number(mail.account.id) ? pair.user : await userOf(mail.account));
    const user = id ? await one('SELECT * FROM users WHERE id = $1', [id]) : null;
    if (!mail || !user || !fresh(mail.since, Number(user.relogin_after))) return fail(401, 'unauthorized');
    await openAdmin(req, res, user, mail.since);
    return true;
  }
  if (mail) fail(409, 'already_signed_in');
  const id = admin && (pair?.user === Number(admin.user.id) ? pair.account : await mailboxOf(admin.user));
  const account = id ? await one('SELECT id, email, display_name, role, password_hash, is_active, totp_enabled, relogin_after FROM mail_accounts WHERE id = $1', [id]) : null;
  if (!admin || !account || !fresh(admin.since, Number(account.relogin_after))) return fail(401, 'unauthorized');
  await openMailbox(req, res, account, admin.since);
  return true;
}
