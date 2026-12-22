// @ts-check
/**
 * Contacts of a mailbox: saved people, plus the addresses the account has exchanged messages with.
 *   GET /api/mail/contacts   { items, suggestions }      POST /api/mail/contacts   PATCH|DELETE /api/mail/contacts/<id>
 */
import { one, query, rows } from './db.js';
import { fail, isEmail, jsonBody, sendJson, str } from './http.js';

const COLS = 'id, name, email, phone, company, notes';

/**
 * @param {import('node:http').IncomingMessage & { body?: unknown }} req @param {import('node:http').ServerResponse} res
 * @param {{ id: number, email: string }} account @param {string[]} seg @param {string} method
 */
export async function contactsRoute(req, res, account, seg, method) {
  const id = seg[2] && /^\d+$/.test(seg[2]) ? Number(seg[2]) : null;
  if (method === 'GET' && id === null) {
    const items = await rows(`SELECT ${COLS} FROM mail_contacts WHERE account_id = $1 ORDER BY lower(COALESCE(NULLIF(name, ''), email)) LIMIT 2000`, [account.id]);
    const suggestions = await rows(
      `SELECT email, COUNT(*)::int AS messages FROM (
         SELECT lower(from_address) AS email FROM mail_messages WHERE account_id = $1 AND direction = 'inbound' AND is_spam = false AND is_deleted = false
         UNION ALL
         SELECT lower(btrim(a)) FROM mail_messages, unnest(string_to_array(to_addresses, ',')) a WHERE account_id = $1 AND folder = 'sent' AND is_deleted = false
       ) x
       WHERE email LIKE '%_@_%' AND email <> $2 AND email !~ '^(no-?reply|mailer-daemon|postmaster)'
         AND NOT EXISTS (SELECT 1 FROM mail_contacts c WHERE c.account_id = $1 AND c.email = x.email)
       GROUP BY email ORDER BY messages DESC, email LIMIT 100`,
      [account.id, account.email],
    );
    return sendJson(res, 200, { items, suggestions });
  }
  if (method === 'DELETE' && id !== null) {
    if (!(await one('DELETE FROM mail_contacts WHERE id = $1 AND account_id = $2 RETURNING id', [id, account.id]))) fail(404, 'not_found');
    return sendJson(res, 200, { ok: true });
  }
  if (!((method === 'POST' && id === null) || (method === 'PATCH' && id !== null))) fail(405, 'method_not_allowed');

  const input = await jsonBody(req);
  const field = (/** @type {string} */ k, /** @type {number} */ n) => [...str(input[k]).trim()].slice(0, n).join('');
  const email = field('email', 190).toLowerCase();
  if (!isEmail(email)) fail(422, 'validation', { fields: { email: 'invalid' } });
  const values = [account.id, field('name', 190), email, field('phone', 60), field('company', 190), field('notes', 2000)];
  const taken = await one('SELECT id FROM mail_contacts WHERE account_id = $1 AND email = $2', [account.id, email]);
  if (taken && taken.id !== id) fail(409, 'contact_exists');
  const item =
    id === null
      ? await one(`INSERT INTO mail_contacts (account_id, name, email, phone, company, notes) VALUES ($1,$2,$3,$4,$5,$6) RETURNING ${COLS}`, values)
      : await one(`UPDATE mail_contacts SET name = $2, email = $3, phone = $4, company = $5, notes = $6 WHERE account_id = $1 AND id = $7 RETURNING ${COLS}`, [...values, id]);
  if (!item) fail(404, 'not_found');
  return sendJson(res, id === null ? 201 : 200, { item });
}
