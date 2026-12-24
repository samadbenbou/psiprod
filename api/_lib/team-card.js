// @ts-check
/**
 * Contact cards (vCard) of the team, shown to a client as a QR code from "Mon compte".
 *
 *   GET    /api/admin/account/card        my card, and the cards of the colleagues (administrators see every account)
 *   PUT    /api/admin/account/card/:id    save a card: my own, or any for an administrator
 *   DELETE /api/admin/account/card/:id    delete it (its link stops working)
 *
 * A card is a dynamic vCard code of the QR module (qr_codes, ref "user:<id>"), so its link /q/<code> shows the page
 * with the photo and the "add to contacts" button. Nothing is public before somebody saves the card: the values
 * found in the team page, the staff file and the company settings are only suggested in the form.
 */
import { logActivity } from './activity.js';
import { bizSettings } from './business.js';
import { one, query, rows } from './db.js';
import { fail, jsonBody, sendJson, str } from './http.js';
import { cleanContent, insertCode } from './qr.js';

const FOLDER = "Cartes de l'équipe";
/** Fields of the form; the company name is added by the server. */
const FIELDS = ['first_name', 'last_name', 'title', 'mobile', 'phone', 'email', 'website', 'address', 'zip', 'city', 'country'];
const pick = (/** @type {Record<string, any>} */ c) => Object.fromEntries(FIELDS.map((k) => [k, str(c?.[k])]));

/** @param {{ id: number, role: string }} me */
async function people(me) {
  const list = await rows(
    `SELECT u.id, u.name AS user_name, u.email AS user_email, t.name AS team_name, t.role_fr, t.role_en, t.role_ar,
            COALESCE(NULLIF(t.photo, ''), u.avatar, '') AS photo, s.phone AS staff_phone, s.email AS staff_email, q.code, q.content
       FROM users u
       LEFT JOIN team t ON t.id = u.team_id
       LEFT JOIN LATERAL (SELECT phone, email FROM biz_staff WHERE user_id = u.id AND status <> 'left' ORDER BY id LIMIT 1) s ON true
       LEFT JOIN LATERAL (SELECT code, content FROM qr_codes WHERE ref = 'user:' || u.id AND active ORDER BY id LIMIT 1) q ON true
      ORDER BY (u.id = $1) DESC, t.sort NULLS LAST, u.id`,
    [me.id],
  );
  const { company } = await bizSettings();
  const website = str(company.website).trim();
  return list
    .filter((r) => r.code || me.role === 'admin' || Number(r.id) === Number(me.id))
    .map((r) => {
      const editable = me.role === 'admin' || Number(r.id) === Number(me.id);
      const name = str(r.team_name).trim() || str(r.user_name).trim();
      const [first, ...rest] = name.split(/\s+/);
      return {
        id: Number(r.id),
        name: r.code ? [r.content.first_name, r.content.last_name].filter(Boolean).join(' ') : name,
        photo: r.photo,
        role: { fr: r.role_fr || '', en: r.role_en || '', ar: r.role_ar || '' },
        editable,
        code: r.code || null,
        card: r.code ? { ...pick(r.content), org: str(r.content.org) } : null,
        // Only for the form, and only for who may fill it in: a colleague's staff file stays private.
        suggested:
          editable && !r.code
            ? {
                ...pick({}),
                first_name: first || '',
                last_name: rest.join(' '),
                mobile: str(r.staff_phone),
                email: str(r.staff_email) || str(r.user_email),
                website: website && !/^https?:/i.test(website) ? `https://${website}` : website,
                address: str(company.address),
                zip: str(company.zip),
                city: str(company.city),
                country: str(company.country),
              }
            : null,
      };
    });
}

/**
 * @param {import('node:http').IncomingMessage} req
 * @param {import('node:http').ServerResponse} res
 * @param {Record<string, any>} me
 * @param {string[]} seg ['admin', 'account', 'card', id?]
 * @param {string} method
 */
export async function teamCardRoute(req, res, me, seg, method) {
  const who = { id: Number(me.id), role: me.role || 'admin' };
  if (!seg[3] && method === 'GET') return sendJson(res, 200, { me: who.id, people: await people(who) });

  const id = /^\d{1,9}$/.test(seg[3] || '') ? Number(seg[3]) : 0;
  if (!id) fail(404, 'not_found');
  if (id !== who.id && who.role !== 'admin') fail(403, 'forbidden');
  const user = await one('SELECT id, name FROM users WHERE id = $1', [id]);
  if (!user) fail(404, 'not_found');
  const ref = `user:${id}`;
  const existing = await one('SELECT id, content FROM qr_codes WHERE ref = $1 ORDER BY id LIMIT 1', [ref]);

  if (method === 'PUT') {
    const input = pick(await jsonBody(req));
    if (!input.first_name.trim() && !input.last_name.trim()) fail(422, 'validation', { field: 'first_name', reason: 'required' });
    if (!input.mobile.trim() && !input.phone.trim() && !input.email.trim()) fail(422, 'validation', { field: 'mobile', reason: 'required' });
    // Kept from the saved card: what the QR module can add to it (WhatsApp, colour, note…).
    const content = cleanContent('vcard', { org: 'PSIPROD', ...existing?.content, ...input });
    const name = [content.first_name, content.last_name].filter(Boolean).join(' ');
    let qrId = Number(existing?.id || 0);
    if (existing) {
      await query('UPDATE qr_codes SET name = $1, content = $2, active = true, updated_at = LOCALTIMESTAMP(0) WHERE id = $3', [name, JSON.stringify(content), qrId]);
    } else {
      const r = await insertCode({ name, type: 'vcard', dynamic: true, content, style: {}, folder: FOLDER, client: '', active: true, expires_at: null }, { id: who.id }, ref);
      if (!r) fail(500, 'server_error');
      qrId = Number(r.id);
    }
    await logActivity(me, existing ? 'updated' : 'created', 'qr', qrId, name);
    return sendJson(res, 200, { me: who.id, people: await people(who) });
  }

  if (method === 'DELETE') {
    if (existing) {
      await query('DELETE FROM qr_codes WHERE ref = $1', [ref]);
      await logActivity(me, 'deleted', 'qr', Number(existing.id), user.name);
    }
    return sendJson(res, 200, { me: who.id, people: await people(who) });
  }

  fail(405, 'method_not_allowed');
}
