// @ts-check
/**
 * The profile picture, changed by its owner from the admin or from Mail. One picture per person: a change on one side is
 * also made on the other (people.js), so Mail, Calendar, Tasks, Chat, the admin and the Team page show the same one.
 *
 * POST   /api/auth/photo | /api/mail/photo   raw picture (JPEG, PNG or WEBP), already cut to a square by the page => { photo }
 * DELETE /api/auth/photo | /api/mail/photo   => { photo: '' }
 */
import { adminSession } from './auth.js';
import { one, query, rateLimit } from './db.js';
import { fail, header, sendJson } from './http.js';
import { apiUpload } from './media.js';
import { pairedHere } from './one-login.js';
import { savePhoto } from './people.js';
import { WEBSITE_MAILBOX, mailSession } from './webmail.js';

/** The admin user who owns a mailbox. @param {{ id: number, email: string }} account */
const ownerOf = (account) =>
  one(
    `SELECT u.id FROM users u WHERE lower(u.email) = lower($1) OR u.id = (SELECT user_id FROM team_chat_links WHERE account_id = $2)
      ORDER BY (lower(u.email) = lower($1)) DESC LIMIT 1`,
    [account.email, account.id],
  );

/**
 * @param {import('node:http').IncomingMessage} req @param {import('node:http').ServerResponse} res
 * @param {string} from 'auth' (the admin) or 'mail' @param {string} method
 */
export async function myPhotoRoute(req, res, from, method) {
  if (method !== 'POST' && method !== 'DELETE') fail(405, 'method_not_allowed');
  if (header(req, 'x-requested-with') !== 'psiprod') fail(403, 'csrf_check_failed');
  const [admin, mail] = [await adminSession(req, res), await mailSession(req, res)];
  const me = from === 'auth' ? admin?.user : mail?.account;
  if (!me) return fail(401, 'unauthorized');
  if (!(await rateLimit('my_photo', `${from}${me.id}`, 30, 3600))) fail(429, 'too_many_attempts');

  // contact@ is opened by several people: each one sees there the picture of their own admin account (UserAvatar), and
  // the mailbox only has its own picture for somebody without one.
  const shared = mail?.account.email.toLowerCase() === WEBSITE_MAILBOX;
  const together = !!admin && !!mail && (shared || (await pairedHere(req, admin.user.id, mail.account.id)));
  const owner = from === 'mail' ? await ownerOf(/** @type {any} */ (mail).account) : null;
  const user = from === 'auth' || (shared && admin) ? admin?.user : (owner ?? (together ? admin?.user : null));

  if (method === 'POST' && !/^image\/(jpeg|png|webp)\b/.test(header(req, 'content-type'))) fail(415, 'file_type_not_allowed');
  const photo = method === 'POST' ? (await apiUpload(req)).path : '';
  if (mail && (shared ? !admin : from === 'mail' || together)) await query('UPDATE mail_accounts SET photo = $1 WHERE id = $2', [photo, mail.account.id]);
  if (user) await savePhoto(Number(user.id), photo);
  return sendJson(res, 200, { photo });
}
