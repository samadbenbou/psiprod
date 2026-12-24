// @ts-check
/**
 * E-mail signature of a team member: a small banner in the colours of PSIPROD, 300 px wide so it fits a phone.
 *
 * It is cut into JPEG pieces in a table, each with its own link and a text for programs that block pictures. The pieces
 * of a person are drawn in the browser (frontend/src/admin/mail/signature-art.ts); the icons and the website are the same for all.
 *
 *   GET  /api/admin/mail-accounts/signatures         mailboxes, the person each one belongs to, and the people
 *   POST /api/admin/mail-accounts/signatures         { account_id, user_id, pieces, preview? } puts the signature in a mailbox
 *   POST /api/admin/mail-accounts/signatures/piece   one piece, JPEG => { url }
 */
import { one, query, rows, settingsAll } from './db.js';
import { fail, jsonBody, originOf, queryOf, sendJson, str } from './http.js';
import { apiUpload } from './media.js';
import { cardContent } from './team-card.js';

const SITE = 'https://psiprod.com';
const PICTURES = `${SITE}/media/brand/signature`;
export const SIGNATURE_SOCIALS = ['instagram', 'facebook', 'linkedin', 'tiktok', 'youtube'];
const LABELS = { instagram: 'Instagram', facebook: 'Facebook', linkedin: 'LinkedIn', tiktok: 'TikTok', youtube: 'YouTube' };

const esc = (/** @type {unknown} */ s) => str(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const isWeb = (/** @type {string} */ url) => /^https?:\/\//i.test(url);

const PIECES = /** @type {const} */ (['photo', 'name', 'phone', 'email', 'address']);

/**
 * @param {{ name: string, title?: string, phone?: string, email: string, address?: string, pieces: Record<string, string>, socials?: Record<string, string> }} p
 *   pieces: addresses of the five pictures of the person
 */
export function signatureHtml(p) {
  const address = str(p.address).trim();
  const phone = str(p.phone).trim();
  const tel = phone.replace(/\(0\)/g, '').replace(/[^\d+]/g, '');
  /** @param {string} src @param {number} w @param {number} h @param {string} alt @param {string} href @param {string} [corner] */
  const img = (src, w, h, alt, href, corner = '') => {
    const tag = `<img src="${esc(src)}" width="${w}" height="${h}" alt="${esc(alt)}" style="display:block;border:0;width:${w}px;height:${h}px;max-width:none;line-height:16px;${corner}">`;
    return href ? `<a href="${esc(href)}" style="color:#ffffff;text-decoration:none">${tag}</a>` : tag;
  };
  const table = 'role="presentation" cellpadding="0" cellspacing="0" border="0"';
  const cell = 'style="padding:0;font-size:12px;line-height:0"';
  const icons = SIGNATURE_SOCIALS.map((k) => {
    const url = str(p.socials?.[k]);
    return `<td ${cell}>${img(`${PICTURES}/${k}.jpg`, 19, 33, LABELS[/** @type {keyof typeof LABELS} */ (k)], isWeb(url) ? url : SITE)}</td>`;
  }).join('');
  const row = `<table ${table} width="220" style="border-collapse:collapse"><tr>`;
  return (
    `<table ${table} dir="ltr" width="300" bgcolor="#0a0a0b" style="border-collapse:separate;width:300px;background-color:#0a0a0b;color:#ffffff;border-radius:12px;font-family:Arial,Helvetica,sans-serif"><tr>` +
    `<td valign="top" ${cell}>${img(p.pieces.photo, 80, 105, 'PSIPROD', SITE, 'border-radius:12px 0 0 12px')}</td>` +
    `<td valign="top" ${cell}>${img(p.pieces.name, 220, 44, [p.name, p.title].filter(Boolean).join(', '), SITE, 'border-radius:0 12px 0 0')}` +
    `${row}<td ${cell}>${img(p.pieces.phone, 86, 14, phone, tel ? `tel:${tel}` : `mailto:${p.email}`)}</td>` +
    `<td ${cell}>${img(p.pieces.email, 134, 14, p.email, `mailto:${p.email}`)}</td></tr></table>` +
    `${img(p.pieces.address, 220, 14, address, address ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`PSIPROD, ${address}`)}` : SITE)}` +
    `${row}${icons}<td ${cell}>${img(`${PICTURES}/site.jpg`, 125, 33, 'psiprod.com', SITE, 'border-radius:0 0 12px 0')}</td></tr></table></td>` +
    `</tr></table>`
  );
}

/** Address of the company in the site settings. @param {Record<string, any>} settings @param {string} lang */
const companyAddress = (settings, lang) => str(settings.address?.[lang] || settings.address?.fr).trim();

/** Mailboxes of the company, not of a person: signed "PSIPROD" with the phone number of the website. */
const COMPANY = /^(contact|info|hello|sales|commercial|devis|support)@/;
const plain = (/** @type {unknown} */ s) => str(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();

/**
 * The person a mailbox most likely belongs to: a user id, 0 for the company, null when nobody fits.
 * @param {{ email: string, display_name: string }} box @param {{ id: number, name: string, email: string }[]} people
 */
export function ownerOf(box, people) {
  if (COMPANY.test(box.email)) return 0;
  const name = plain(box.display_name);
  const local = box.email.split('@')[0];
  const only = (/** @type {typeof people} */ found) => (found.length === 1 ? found[0].id : null);
  return (
    only(people.filter((u) => plain(u.email) === box.email)) ??
    (name ? only(people.filter((u) => plain(u.name) === name)) : null) ??
    only(people.filter((u) => plain(u.name).split(/\s+/)[0] === local || plain(u.name).split(/\s+/).join('.') === local))
  );
}

/**
 * @param {import('node:http').IncomingMessage} req
 * @param {import('node:http').ServerResponse} res
 * @param {string[]} seg
 * @param {string} method
 */
export async function teamSignaturesRoute(req, res, seg, method) {
  if (method === 'GET') {
    const boxes = await rows(
      `SELECT m.id, m.email, m.display_name, s.user_id AS installed FROM mail_accounts m
         LEFT JOIN LATERAL (SELECT user_id FROM mail_signatures WHERE account_id = m.id AND user_id IS NOT NULL ORDER BY id LIMIT 1) s ON true
        WHERE m.is_active ORDER BY m.email`,
    );
    const users = await rows('SELECT id, name, email FROM users ORDER BY name');
    const lang = str(queryOf(req).lang);
    const people = await Promise.all(
      users.map(async (u) => {
        const card = await cardContent(u.id, lang);
        return { id: u.id, name: u.name, title: card?.title ?? '', phone: card?.mobile ?? '', photo: card?.photo ?? '' };
      }),
    );
    const settings = /** @type {Record<string, any>} */ (await settingsAll());
    // Id 0: the company. The picture of a mailbox without a person is the PSIPROD mark.
    people.unshift({ id: 0, name: 'PSIPROD', title: 'Media Agency', phone: str(settings.phones?.[0]), photo: '' });
    return sendJson(res, 200, { people, address: companyAddress(settings, lang), mailboxes: boxes.map((b) => ({ ...b, owner: b.installed ?? ownerOf(/** @type {any} */ (b), /** @type {any} */ (users)) })) });
  }
  if (method !== 'POST') fail(405, 'method_not_allowed');
  if (seg[3] === 'piece') {
    const file = await apiUpload(req);
    return sendJson(res, 201, { url: new URL(file.path, originOf(req)).href });
  }

  const input = await jsonBody(req);
  const box = await one('SELECT id, email FROM mail_accounts WHERE id = $1 AND is_active', [Number(input.account_id) || 0]);
  if (!box) fail(404, 'not_found');
  const userId = Number(input.user_id) || 0;
  const card = userId ? await cardContent(userId, str(input.lang)) : null;
  if (userId && !card) fail(404, 'not_found');
  const settings = /** @type {Record<string, any>} */ (await settingsAll());
  /** @type {Record<string, string>} */
  const pieces = {};
  for (const k of PIECES) {
    pieces[k] = str(input.pieces?.[k]);
    if (!isWeb(pieces[k])) fail(422, 'validation', { fields: { pieces: 'required' } });
  }
  const html = signatureHtml({
    name: card ? `${card.first_name} ${card.last_name}`.trim() : 'PSIPROD',
    title: card ? card.title : 'Media Agency',
    phone: card ? card.mobile : str(settings.phones?.[0]),
    email: box.email,
    address: companyAddress(settings, str(input.lang)),
    pieces,
    socials: settings.socials,
  });
  if (input.preview) return sendJson(res, 200, { html });

  // One statement: the mailbox never ends up with two default signatures. The person's own signatures are kept.
  await query(
    `WITH old AS (SELECT id FROM mail_signatures WHERE account_id = $1 AND user_id IS NOT NULL ORDER BY id LIMIT 1),
          others AS (UPDATE mail_signatures SET is_default = false WHERE account_id = $1 AND is_default AND id NOT IN (SELECT id FROM old)),
          kept AS (UPDATE mail_signatures SET user_id = $2, html_content = $3, is_default = true, updated_at = LOCALTIMESTAMP(0) WHERE id IN (SELECT id FROM old) RETURNING id)
     INSERT INTO mail_signatures (account_id, name, html_content, is_default, user_id) SELECT $1, 'PSIPROD', $3, true, $2 WHERE NOT EXISTS (SELECT 1 FROM old)`,
    [box.id, userId, html],
  );
  return sendJson(res, 200, { html });
}
