// @ts-check
/**
 * One sign-in for the admin and for Mail / Calendar. The two keep their own account, password and session; the session
 * of one opens the other when both belong to the same person:
 *  - the admin user and the mailbox have the same address, or
 *  - both were once signed in on the same device under the same name (team_chat_links).
 * contact@psiprod.com is opened by several people: it never opens the admin, nor the other way round.
 *
 * POST /api/auth/continue   opens the admin with the session of the mailbox
 * POST /api/mail/continue   opens the mailbox with the session of the admin
 *   => the same answer as a sign-in, or { two_factor, token } when that account asks for its own code.
 * POST /api/auth/logout | /api/mail/logout   ends both sessions when they belong to the same person: { ok, both }
 *
 * An account does not open with a sign-in that is older than its last password change or "sign out everywhere"
 * (relogin_after), nor with one older than 30 days.
 */
import { adminSession, endSession } from './auth.js';
import { one, query } from './db.js';
import { fail, header, sendJson } from './http.js';
import { colleagues } from './people.js';
import { WEBSITE_MAILBOX, endMailSession, mailSession, openMailbox } from './webmail.js';
import { openAdmin } from './security.js';

const MAX_AGE = 30 * 24 * 3600; // seconds since the person last typed a password, a code or used Face ID

const low = (/** @type {unknown} */ s) => String(s ?? '').trim().toLowerCase();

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

/** @param {number} since @param {number} after */
const fresh = (since, after) => since >= after && Date.now() / 1000 - since <= MAX_AGE;

/**
 * Answers /continue and /logout; false for every other route.
 * @param {import('node:http').IncomingMessage} req @param {import('node:http').ServerResponse} res
 * @param {string[]} seg @param {string} method
 */
export async function oneLoginRoute(req, res, seg, method) {
  const action = seg[1];
  if (method !== 'POST' || seg[2] || (action !== 'continue' && action !== 'logout')) return false;
  if (header(req, 'x-requested-with') !== 'psiprod') fail(403, 'csrf_check_failed');
  const [admin, mail] = [await adminSession(req, res), await mailSession(req, res)];

  if (action === 'logout') {
    const both = !!admin && !!mail && ((await mailboxOf(admin.user)) === mail.account.id || (await userOf(mail.account)) === admin.user.id || (await samePerson(admin.user, mail.account)));
    if (both || seg[0] === 'auth') endSession(req, res);
    if (both || seg[0] === 'mail') endMailSession(req, res);
    sendJson(res, 200, { ok: true, both });
    return true;
  }

  if (seg[0] === 'auth') {
    if (admin) fail(409, 'already_signed_in');
    const id = mail && (await userOf(mail.account));
    const user = id ? await one('SELECT * FROM users WHERE id = $1', [id]) : null;
    if (!mail || !user || !fresh(mail.since, Number(user.relogin_after))) return fail(401, 'unauthorized');
    await openAdmin(req, res, user, mail.since);
    return true;
  }
  if (mail) fail(409, 'already_signed_in');
  const id = admin && (await mailboxOf(admin.user));
  const account = id ? await one('SELECT id, email, display_name, role, password_hash, is_active, totp_enabled, relogin_after FROM mail_accounts WHERE id = $1', [id]) : null;
  if (!admin || !account || !fresh(admin.since, Number(account.relogin_after))) return fail(401, 'unauthorized');
  await openMailbox(req, res, account, admin.since);
  return true;
}
