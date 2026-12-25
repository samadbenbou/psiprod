// @ts-check
/** The address of a new mailbox @psiprod.com: chosen in Comptes mail, or with a new user (security.js). */
import { one } from './db.js';
import { fail, str } from './http.js';

const DOMAIN = 'psiprod.com';

/** "Hamza" or "hamza@psiprod.com" => "hamza@psiprod.com", refused when it is not valid or already taken. @param {unknown} v @returns {Promise<string>} */
export async function newMailboxAddress(v) {
  const username = str(v).trim().toLowerCase().replace(/@psiprod\.com$/, '');
  if (!/^[a-z0-9](?:[a-z0-9._-]{0,62}[a-z0-9])?$/.test(username)) fail(422, 'validation', { field: 'mailbox', fields: { username: 'invalid' } });
  const email = `${username}@${DOMAIN}`;
  if (await one('SELECT id FROM mail_accounts WHERE email = $1', [email])) fail(409, 'email_exists');
  return email;
}

/** The first mailbox is always an admin. @param {unknown} [asked] @returns {Promise<'admin' | 'user'>} */
export async function newMailboxRole(asked) {
  return asked === 'admin' || !(await one(`SELECT id FROM mail_accounts WHERE role = 'admin' AND is_active = true LIMIT 1`)) ? 'admin' : 'user';
}
