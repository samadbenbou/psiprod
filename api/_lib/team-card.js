// @ts-check
/**
 * Contact card (vCard) of the signed-in user, shown to a client as a QR code from "Mon compte".
 *
 *   GET  /api/admin/account/card   my card, made from my profile (nothing to fill in here)
 *   POST /api/admin/account/card   saves the card in the QR codes page (folder "Cartes de l'équipe") => { code, scans }
 *
 * Name, e-mail, photo, phone and job title come from the profile (users); the company, website and address from the
 * company settings. phone and job_title are NULL until the user saves them: the staff file and the Team page fill the
 * gap. The link /q/<code> is a vCard code of the QR module (qr_codes, ref "user:<id>"), read live from the profile.
 */
import { bizSettings } from './business.js';
import { one, query, scalar } from './db.js';
import { fail, queryOf, sendJson, str } from './http.js';
import { USER_PHOTO } from './people.js';
import { cleanContent, insertCode } from './qr.js';

/** Content of the card of a user (null when the account is gone). @param {number} id @param {string} [lang] */
export async function cardContent(id, lang = 'fr') {
  const u = await one(
    `SELECT u.name, u.email, u.phone, u.job_title, ${USER_PHOTO} AS photo, t.role_fr, t.role_en, t.role_ar,
            (SELECT s.phone FROM biz_staff s WHERE s.user_id = u.id AND s.status <> 'left' ORDER BY s.id LIMIT 1) AS staff_phone,
            -- typed in the form of the first version of the card
            (SELECT q.content FROM qr_codes q WHERE q.ref = 'user:' || u.id ORDER BY q.id LIMIT 1) AS saved
       FROM users u LEFT JOIN team t ON t.id = u.team_id WHERE u.id = $1`,
    [id],
  );
  if (!u) return null;
  const { company } = await bizSettings();
  const website = str(company.website).trim();
  const [first, ...rest] = str(u.name).trim().split(/\s+/);
  return {
    first_name: first || '',
    last_name: rest.join(' '),
    org: 'PSIPROD',
    title: u.job_title ?? (u[`role_${lang}`] || u.role_fr || u.role_en || u.role_ar || str(u.saved?.title)),
    mobile: u.phone ?? (str(u.staff_phone) || str(u.saved?.mobile)),
    email: str(u.email),
    website: website && !/^https?:/i.test(website) ? `https://${website}` : website,
    address: str(company.address),
    zip: str(company.zip),
    city: str(company.city),
    country: str(company.country),
    photo: str(u.photo),
  };
}

const FOLDER = "Cartes de l'équipe";

/** What the QR codes page keeps: a valid vCard, without the photo (read live). @param {number} id */
async function storedContent(id) {
  const { photo: _photo, ...content } = /** @type {Record<string, any>} */ (await cardContent(id));
  return cleanContent('vcard', content);
}

/** Bring the saved card of a user up to date with the profile. @param {number} id */
export async function syncCard(id) {
  const content = await storedContent(id);
  await query('UPDATE qr_codes SET name = (SELECT name FROM users WHERE id = $1), content = $2, folder = CASE WHEN folder = \'\' THEN $3 ELSE folder END, updated_at = LOCALTIMESTAMP(0) WHERE ref = $4', [id, JSON.stringify(content), FOLDER, `user:${id}`]);
}

/**
 * Save the phone and the job title of the profile; only what the form sends is changed.
 * @param {number} id @param {Record<string, any>} input
 */
export async function saveCardFields(id, input) {
  if (input.phone === undefined && input.job_title === undefined) return;
  const { mobile, title } = cleanCardFields(input);
  if (input.phone !== undefined) await query('UPDATE users SET phone = $1 WHERE id = $2', [mobile, id]);
  if (input.job_title !== undefined) await query('UPDATE users SET job_title = $1 WHERE id = $2', [title, id]);
}

/** Same rules as the vCards of the QR module; an invalid phone number throws. @param {Record<string, any>} input */
export const cleanCardFields = (input) => cleanContent('vcard', { org: 'PSIPROD', mobile: str(input.phone), title: str(input.job_title) });

/**
 * @param {import('node:http').IncomingMessage} req
 * @param {import('node:http').ServerResponse} res
 * @param {Record<string, any>} me
 * @param {string} method
 */
export async function teamCardRoute(req, res, me, method) {
  const id = Number(me.id);
  if (method === 'GET') {
    return sendJson(res, 200, { card: await cardContent(id, str(queryOf(req).lang)) });
  }
  if (method === 'POST') {
    const existing = await one('SELECT id, code, active FROM qr_codes WHERE ref = $1 ORDER BY id LIMIT 1', [`user:${id}`]);
    if (existing) {
      await syncCard(id);
      // Turned off on the QR codes page: it stays off.
      return sendJson(res, 200, { code: existing.active ? existing.code : null, scans: Number(await scalar('SELECT COUNT(*) FROM qr_scans WHERE qr_id = $1', [existing.id])) });
    }
    const f = { name: str(me.name), type: 'vcard', dynamic: true, content: await storedContent(id), style: {}, folder: FOLDER, client: '', active: true, expires_at: null };
    const r = await insertCode(f, { id }, `user:${id}`);
    if (!r) fail(500, 'server_error');
    return sendJson(res, 201, { code: r.code, scans: 0 });
  }
  fail(405, 'method_not_allowed');
}
