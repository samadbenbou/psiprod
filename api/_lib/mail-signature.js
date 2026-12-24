// @ts-check
/**
 * E-mail signature of a team member: a small banner in the colours of PSIPROD, 300 px wide so it fits a phone.
 *
 * It is cut into JPEG pieces in a table, each with its own link and a text for programs that block pictures. The pieces
 * of a person are drawn in the browser (frontend/src/lib/signature-art.ts); the icons and the website are the same for all.
 *
 *   GET  /api/admin/mail-accounts/signatures         mailboxes, the person each one belongs to, and the people
 *   POST /api/admin/mail-accounts/signatures         { account_id, user_id, pieces, preview? } puts the signature in a mailbox
 *                                                    (user_id: a user, 0 the company, -id a person of the Team page without an account)
 *   POST /api/admin/mail-accounts/signatures/piece   one piece, JPEG => { url }
 *   GET  /api/mail/signatures/team   what the signature of my mailbox is made from; due: it must be drawn (again)
 *   POST /api/mail/signatures/team   { key, pieces } saves it. The webmail does this by itself when it opens.
 */
import crypto from 'node:crypto';
import { one, query, rows, settingsAll } from './db.js';
import { fail, jsonBody, originOf, sendJson, str } from './http.js';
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

/** Mailboxes of the company, not of a person: signed "PSIPROD" with the phone number of the website. */
const COMPANY = /^(contact|info|hello|sales|commercial|devis|support)@/;
const plain = (/** @type {unknown} */ s) => str(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();

/** Change it when the design changes: every signature is then drawn again. */
const DESIGN = 1;

/** @typedef {{ id: number, name: string, email: string, title: string, phone: string, photo: string }} Person */

/**
 * The company (id 0), the users, and the people of the Team page who have no account (negative ids).
 * @param {Record<string, any>} settings
 * @returns {Promise<Person[]>}
 */
async function peopleOf(settings) {
  const users = await rows('SELECT id, name, email FROM users ORDER BY id');
  const team = await rows('SELECT id, name, role_fr, role_en, photo FROM team t WHERE active AND NOT EXISTS (SELECT 1 FROM users u WHERE u.team_id = t.id OR LOWER(u.name) = LOWER(t.name)) ORDER BY sort, id');
  return [
    { id: 0, name: 'PSIPROD', email: '', title: 'Media Agency', phone: str(settings.phones?.[0]), photo: '' },
    ...(await Promise.all(
      users.map(async (u) => {
        const card = await cardContent(u.id);
        return { id: u.id, name: str(u.name).trim(), email: str(u.email), title: str(card?.title), phone: str(card?.mobile), photo: str(card?.photo) };
      }),
    )),
    ...team.map((t) => ({ id: -t.id, name: str(t.name).trim(), email: '', title: str(t.role_fr || t.role_en), phone: '', photo: str(t.photo) })),
  ];
}

/**
 * The person a mailbox belongs to: the same e-mail, the first name or first.last before the @, then the same name.
 * The company (0) when nobody fits.
 * @param {{ email: string, display_name: string }} box @param {{ id: number, name: string, email: string }[]} people
 */
export function ownerOf(box, people) {
  if (COMPANY.test(box.email)) return 0;
  const name = plain(box.display_name);
  const local = box.email.split('@')[0];
  const found =
    people.find((u) => u.id && plain(u.email) === box.email) ??
    people.find((u) => u.id && (plain(u.name).split(/\s+/)[0] === local || plain(u.name).split(/\s+/).join('.') === local)) ??
    people.find((u) => u.id && name && plain(u.name) === name);
  return found?.id ?? 0;
}

const companyAddress = (/** @type {Record<string, any>} */ settings) => str(settings.address?.fr || settings.address?.en).trim();

/** @param {{ email: string }} box @param {Person} person @param {Record<string, any>} settings */
function keyOf(box, person, settings) {
  const from = [DESIGN, box.email, person, companyAddress(settings), settings.socials ?? null];
  return crypto.createHash('sha256').update(JSON.stringify(from)).digest('hex');
}

/** @param {any} input @returns {Record<string, string>} */
function cleanPieces(input) {
  /** @type {Record<string, string>} */
  const pieces = {};
  for (const k of PIECES) {
    pieces[k] = str(input?.[k]);
    if (!isWeb(pieces[k])) fail(422, 'validation', { fields: { pieces: 'required' } });
  }
  return pieces;
}

/** @param {{ email: string }} box @param {Person} person @param {Record<string, string>} pieces @param {Record<string, any>} settings */
const htmlOf = (box, person, pieces, settings) =>
  signatureHtml({ name: person.name, title: person.title, phone: person.phone, email: box.email, address: companyAddress(settings), pieces, socials: settings.socials });

/**
 * Saves the PSIPROD signature of a mailbox. The first time it becomes the default one; the signatures its owner wrote are kept.
 * One statement: the mailbox never ends up with two default signatures.
 * @param {number} accountId @param {number} personId @param {string} html
 */
const save = (accountId, personId, html) =>
  query(
    `WITH old AS (SELECT id FROM mail_signatures WHERE account_id = $1 AND user_id IS NOT NULL ORDER BY id LIMIT 1),
          others AS (UPDATE mail_signatures SET is_default = false WHERE account_id = $1 AND is_default AND NOT EXISTS (SELECT 1 FROM old)),
          kept AS (UPDATE mail_signatures SET user_id = $2, html_content = $3, updated_at = LOCALTIMESTAMP(0) WHERE id IN (SELECT id FROM old) RETURNING id)
     INSERT INTO mail_signatures (account_id, name, html_content, is_default, user_id) SELECT $1, 'PSIPROD', $3, true, $2 WHERE NOT EXISTS (SELECT 1 FROM old)`,
    [accountId, personId, html],
  );

const BOX = `SELECT m.id, m.email, m.display_name, m.signature_key,
    (SELECT s.user_id FROM mail_signatures s WHERE s.account_id = m.id AND s.user_id IS NOT NULL ORDER BY s.id LIMIT 1) AS installed
  FROM mail_accounts m WHERE m.is_active`;

/** @param {any} box @param {Person[]} people */
const personOf = (box, people) => people.find((p) => p.id === box.installed) ?? /** @type {Person} */ (people.find((p) => p.id === ownerOf(box, people)));

/**
 * The signature of the signed-in mailbox. One that its owner deleted comes back only when the profile changes.
 * @param {import('node:http').IncomingMessage} req
 * @param {import('node:http').ServerResponse} res
 * @param {{ id: number }} account
 * @param {string} method
 */
export async function mySignatureRoute(req, res, account, method) {
  const box = /** @type {any} */ (await one(`${BOX} AND m.id = $1`, [account.id]));
  const settings = /** @type {Record<string, any>} */ (await settingsAll());
  const person = personOf(box, await peopleOf(settings));
  const key = keyOf(box, person, settings);
  if (method === 'GET') {
    const { name, title, phone, photo } = person;
    return sendJson(res, 200, { due: box.signature_key !== key, key, person: { name, title, phone, photo, email: box.email, address: companyAddress(settings) } });
  }
  if (method !== 'POST') fail(405, 'method_not_allowed');
  const input = await jsonBody(req);
  const pieces = cleanPieces(input.pieces);
  // The profile changed while the pictures were drawn: the next visit draws them again.
  if (input.key !== key) fail(409, 'changed');
  // Two devices at once: only the first one saves.
  const claimed = await one('UPDATE mail_accounts SET signature_key = $2 WHERE id = $1 AND signature_key IS DISTINCT FROM $2 RETURNING id', [box.id, key]);
  if (claimed) await save(box.id, person.id, htmlOf(box, person, pieces, settings));
  return sendJson(res, 200, { ok: true });
}

/**
 * @param {import('node:http').IncomingMessage} req
 * @param {import('node:http').ServerResponse} res
 * @param {string[]} seg
 * @param {string} method
 */
export async function teamSignaturesRoute(req, res, seg, method) {
  if (method === 'POST' && seg[3] === 'piece') {
    const file = await apiUpload(req);
    return sendJson(res, 201, { url: new URL(file.path, originOf(req)).href });
  }
  const settings = /** @type {Record<string, any>} */ (await settingsAll());
  const people = await peopleOf(settings);
  if (method === 'GET') {
    const boxes = await rows(`${BOX} ORDER BY m.email`);
    return sendJson(res, 200, {
      address: companyAddress(settings),
      people: people.map(({ email: _email, ...p }) => p),
      mailboxes: boxes.map((b) => ({ id: b.id, email: b.email, installed: b.installed !== null, owner: personOf(b, people).id })),
    });
  }
  if (method !== 'POST') fail(405, 'method_not_allowed');

  const input = await jsonBody(req);
  const box = /** @type {any} */ (await one(`${BOX} AND m.id = $1`, [Number(input.account_id) || 0]));
  const person = people.find((p) => p.id === Number(input.user_id));
  if (!box || !person) return fail(404, 'not_found');
  const html = htmlOf(box, person, cleanPieces(input.pieces), settings);
  if (!input.preview) {
    await save(box.id, person.id, html);
    await query('UPDATE mail_accounts SET signature_key = $2 WHERE id = $1', [box.id, keyOf(box, person, settings)]);
  }
  return sendJson(res, 200, { html });
}
