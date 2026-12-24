// @ts-check
/**
 * Complaints and support requests ("tickets") opened by clients on /<lang>/support, answered by the team in /admin/tickets.
 * The client follows the ticket with a private link, sent by e-mail with every answer.
 *
 * Public:  POST /api/tickets            { type, name, email, phone, reference, subject, message, lang } → { ref, token }
 *          GET  /api/tickets/<token>    the ticket and its messages
 *          POST /api/tickets/<token>    { body }: the client writes again (reopens a resolved ticket)
 * Admin:   GET    /api/admin/tickets?status=&q=      GET /api/admin/tickets/<id>
 *          PATCH  /api/admin/tickets/<id>            { status?, assigned_to? }
 *          POST   /api/admin/tickets/<id>/reply      { body }
 *          DELETE /api/admin/tickets/<id>
 */
import crypto from 'node:crypto';
import { waitUntil } from '@vercel/functions';
import { logActivity } from './activity.js';
import { agentOf, inboxAgents } from './chat.js';
import { one, query, rateLimit, rows, settingsAll } from './db.js';
import { LANGS, charLength, clientIp, fail, isEmail, jsonBody, originOf, queryOf, sendJson, str } from './http.js';
import { deliverAll, layout, promoMailReady } from './promo-mail.js';
import { pushToAdmins } from './push.js';

export const TICKET_TYPES = ['complaint', 'technical', 'billing', 'other'];
const STATUSES = ['new', 'in_progress', 'resolved'];
const TOKEN_RE = /^[A-Za-z0-9_-]{32}$/;
const MAX_MESSAGES = 200;

/** Number given to the client: T-0012. @param {number | string} id */
const refOf = (id) => `T-${String(id).padStart(4, '0')}`;

const MAIL = /** @type {Record<string, Record<string, string>>} */ ({
  en: { opened: 'Your request {ref} is registered', openedText: 'We received your request. Our team is looking into it and will answer you by e-mail. You can follow it and add details with the button below.', reply: 'New answer to your request {ref}', resolved: 'Your request {ref} is resolved', resolvedText: 'Our team marked your request as resolved. If something is still wrong, answer from the page below and we will open it again.', button: 'Follow my request' },
  fr: { opened: 'Votre demande {ref} est enregistrée', openedText: 'Nous avons bien reçu votre demande. Notre équipe s’en occupe et vous répondra par e-mail. Vous pouvez la suivre et ajouter des précisions avec le bouton ci-dessous.', reply: 'Nouvelle réponse à votre demande {ref}', resolved: 'Votre demande {ref} est résolue', resolvedText: 'Notre équipe a marqué votre demande comme résolue. S’il reste un problème, répondez depuis la page ci-dessous et nous la rouvrirons.', button: 'Suivre ma demande' },
  ar: { opened: 'تم تسجيل طلبك {ref}', openedText: 'توصلنا بطلبك. يهتم به فريقنا وسيرد عليك عبر البريد الإلكتروني. يمكنك متابعته وإضافة تفاصيل عبر الزر أدناه.', reply: 'رد جديد على طلبك {ref}', resolved: 'تم حل طلبك {ref}', resolvedText: 'اعتبر فريقنا أن طلبك قد تم حله. إذا بقي أي مشكل، أجب من الصفحة أدناه وسنعيد فتحه.', button: 'متابعة طلبي' },
});

/** @param {import('node:http').IncomingMessage} req @param {any} t @param {'opened' | 'reply' | 'resolved'} kind @param {string} [body] */
async function mailClient(req, t, kind, body = '') {
  const m = MAIL[t.lang] || MAIL.fr;
  const [sent] = await deliverAll([
    layout({
      lang: t.lang, name: t.name, to: t.email, subject: m[kind].replace('{ref}', refOf(t.id)), body: body || m[`${kind}Text`],
      buttons: [{ label: m.button, href: `${originOf(req)}/${t.lang}/support#t=${t.token}`, color: '#ed2123' }],
    }),
  ]);
  return sent;
}

/** Phones and mailbox of the team: a client wrote. @param {import('node:http').IncomingMessage} req @param {any} t @param {string} text */
function tellTeam(req, t, text) {
  const url = `/admin/tickets?id=${t.id}`;
  pushToAdmins('tickets', 'ticket', { name: t.name, text: `${refOf(t.id)} · ${t.subject}\n${text}`, url, tag: `ticket-${t.id}` });
  const mail = async () => {
    const s = await settingsAll();
    const to = str(s.notify_email || s.contact_email);
    if (!isEmail(to)) return;
    await deliverAll([layout({ lang: 'fr', to, subject: `Réclamation ${refOf(t.id)} : ${t.subject}`, body: `${t.name} (${t.email})\n\n${text}`, buttons: [{ label: 'Répondre', href: originOf(req) + url, color: '#ed2123' }] })]);
  };
  waitUntil(mail().catch((e) => console.error('PSIPROD ticket mail failed:', e?.message)));
}

/** @param {number} ticketId @param {'client' | 'agent'} sender @param {string} body @param {string} [agent] */
const addMessage = (ticketId, sender, body, agent = '') =>
  one('INSERT INTO ticket_messages (ticket_id, sender, agent_name, body) VALUES ($1,$2,$3,$4) RETURNING id, sender, agent_name, body, created_at', [ticketId, sender, agent, body]);
const messagesOf = (/** @type {number} */ id) => rows('SELECT id, sender, agent_name, body, created_at FROM ticket_messages WHERE ticket_id = $1 ORDER BY id', [id]);

/** What the client may see. @param {any} t */
const publicTicket = (t) => ({ ref: refOf(t.id), type: t.type, status: t.status, subject: t.subject, name: t.name, created_at: t.created_at, agent: t.assigned_name || '' });
/** @param {any} t */
const adminTicket = ({ token: _token, ...t }) => ({ ...t, id: Number(t.id), ref: refOf(t.id), assigned_to: t.assigned_to ? Number(t.assigned_to) : null });

/** @param {import('node:http').IncomingMessage & { body?: unknown }} req @param {import('node:http').ServerResponse} res @param {string[]} seg @param {string} method */
export async function ticketsPublicRoute(req, res, seg, method) {
  const ip = clientIp(req);
  if (!seg[1]) {
    if (method !== 'POST') fail(405, 'method_not_allowed');
    const input = await jsonBody(req);
    if (input.website) return sendJson(res, 200, { ref: refOf(0), token: '' }); // honeypot
    const line = (/** @type {string} */ k, /** @type {number} */ n) => [...str(input[k]).replace(/\s+/g, ' ').trim()].slice(0, n).join('');
    const t = { name: line('name', 120), email: line('email', 191), phone: line('phone', 60), reference: line('reference', 120), subject: line('subject', 190), message: str(input.message).trim() };
    /** @type {Record<string, string>} */
    const errors = {};
    if (charLength(t.name) < 2) errors.name = 'invalid';
    if (!isEmail(t.email)) errors.email = 'invalid';
    if (charLength(t.subject) < 3) errors.subject = 'invalid';
    if (charLength(t.message) < 10 || charLength(t.message) > 5000) errors.message = 'invalid';
    if (Object.keys(errors).length) fail(422, 'validation', { fields: errors });
    if (!(await rateLimit('ticket', ip, 5, 3600))) fail(429, 'too_many_requests');
    const row = await one(
      'INSERT INTO tickets (token, type, name, email, phone, reference, subject, lang) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *',
      [crypto.randomBytes(24).toString('base64url'), TICKET_TYPES.includes(str(input.type)) ? str(input.type) : 'other', t.name, t.email, t.phone, t.reference, t.subject, LANGS.includes(/** @type {any} */ (input.lang)) ? str(input.lang) : 'fr'],
    );
    await addMessage(row.id, 'client', t.message);
    tellTeam(req, row, t.message);
    waitUntil(mailClient(req, row, 'opened'));
    return sendJson(res, 201, { ref: refOf(row.id), token: row.token, emailed: promoMailReady() });
  }

  const ticket = TOKEN_RE.test(seg[1]) && !seg[2] ? await one('SELECT * FROM tickets WHERE token = $1', [seg[1]]) : null;
  if (!ticket) fail(404, 'not_found');
  if (method === 'GET') return sendJson(res, 200, { ticket: publicTicket(ticket), messages: await messagesOf(ticket.id) }, { 'Cache-Control': 'no-store' });
  if (method !== 'POST') fail(405, 'method_not_allowed');
  const body = str((await jsonBody(req)).body).trim();
  if (!body || charLength(body) > 5000) fail(422, 'validation', { field: 'body' });
  if (!(await rateLimit('ticket_reply', ip, 20, 3600))) fail(429, 'too_many_requests');
  if ((await messagesOf(ticket.id)).length >= MAX_MESSAGES) fail(429, 'too_many_requests');
  await addMessage(ticket.id, 'client', body);
  const updated = await one(
    `UPDATE tickets SET needs_reply = true, last_message_at = LOCALTIMESTAMP(0), status = CASE WHEN status = 'resolved' THEN 'in_progress' ELSE status END WHERE id = $1 RETURNING *`,
    [ticket.id],
  );
  tellTeam(req, updated, body);
  return sendJson(res, 200, { ticket: publicTicket(updated), messages: await messagesOf(ticket.id) });
}

/**
 * @param {import('node:http').IncomingMessage & { body?: unknown }} req @param {import('node:http').ServerResponse} res
 * @param {{ id: number, name: string, role?: string }} me @param {string[]} seg @param {string} method
 */
export async function ticketsAdminRoute(req, res, me, seg, method) {
  if (!seg[2]) {
    if (method !== 'GET') fail(405, 'method_not_allowed');
    const q = queryOf(req);
    const status = STATUSES.includes(str(q.status)) ? str(q.status) : '';
    const search = str(q.q).trim();
    const id = /^(?:t-?)?0*(\d{1,9})$/i.exec(search)?.[1] || '0';
    const list = await rows(
      `SELECT * FROM tickets WHERE ($1 = '' OR status = $1) AND ($2 = '' OR id = $3::int OR name ILIKE $4 OR email ILIKE $4 OR phone ILIKE $4 OR subject ILIKE $4 OR reference ILIKE $4)
       ORDER BY (status = 'resolved'), needs_reply DESC, last_message_at DESC LIMIT 300`,
      [status, search, id, `%${search.replace(/[\\%_]/g, '\\$&')}%`],
    );
    const counts = await one(
      `SELECT COUNT(*) FILTER (WHERE status = 'new')::int AS new, COUNT(*) FILTER (WHERE status = 'in_progress')::int AS in_progress, COUNT(*) FILTER (WHERE status = 'resolved')::int AS resolved,
              COUNT(*) FILTER (WHERE needs_reply)::int AS needs_reply FROM tickets`,
    );
    return sendJson(res, 200, { items: list.map(adminTicket), counts });
  }

  const ticket = /^\d{1,9}$/.test(seg[2]) ? await one('SELECT * FROM tickets WHERE id = $1', [Number(seg[2])]) : null;
  if (!ticket) fail(404, 'not_found');
  const detail = async () => sendJson(res, 200, { item: adminTicket(await one('SELECT * FROM tickets WHERE id = $1', [ticket.id])), messages: await messagesOf(ticket.id), agents: await inboxAgents('tickets') });

  if (!seg[3] && method === 'GET') return detail();

  if (seg[3] === 'reply' && method === 'POST') {
    const body = str((await jsonBody(req)).body).trim().slice(0, 5000);
    if (!body) fail(422, 'validation', { field: 'body' });
    const agent = (await agentOf(me.id, str(me.name).trim())).name;
    await addMessage(ticket.id, 'agent', body, agent);
    // The first person to answer has the ticket.
    await query(
      `UPDATE tickets SET needs_reply = false, last_message_at = LOCALTIMESTAMP(0), status = CASE WHEN status = 'new' THEN 'in_progress' ELSE status END,
         assigned_name = CASE WHEN assigned_to IS NULL THEN $3 ELSE assigned_name END, assigned_to = COALESCE(assigned_to, $2) WHERE id = $1`,
      [ticket.id, me.id, agent],
    );
    const sent = await mailClient(req, ticket, 'reply', body);
    const out = { item: adminTicket(await one('SELECT * FROM tickets WHERE id = $1', [ticket.id])), messages: await messagesOf(ticket.id), agents: await inboxAgents('tickets'), emailed: !!sent };
    return sendJson(res, 200, out);
  }

  if (!seg[3] && method === 'PATCH') {
    const input = await jsonBody(req);
    if (input.assigned_to !== undefined) {
      const to = Number(input.assigned_to) || null;
      const agent = to ? (await inboxAgents('tickets')).find((a) => a.id === to) : null;
      if (to && !agent) fail(422, 'validation', { field: 'assigned_to' });
      await query('UPDATE tickets SET assigned_to = $2, assigned_name = $3 WHERE id = $1', [ticket.id, to, agent?.name || '']);
      if (to && to !== Number(me.id) && to !== Number(ticket.assigned_to)) pushToAdmins('tickets', 'ticket', { name: ticket.name, text: `${refOf(ticket.id)} · ${ticket.subject}`, url: `/admin/tickets?id=${ticket.id}`, tag: `ticket-${ticket.id}`, only: to });
    }
    if (input.status !== undefined) {
      const status = str(input.status);
      if (!STATUSES.includes(status)) fail(422, 'validation', { field: 'status' });
      await query(`UPDATE tickets SET status = $2::text, needs_reply = CASE WHEN $2::text = 'resolved' THEN false ELSE needs_reply END WHERE id = $1`, [ticket.id, status]);
      if (status === 'resolved' && ticket.status !== 'resolved') {
        await logActivity(me, 'status', 'ticket', ticket.id, `${refOf(ticket.id)} — ${ticket.subject}`);
        waitUntil(mailClient(req, ticket, 'resolved'));
      }
    }
    return detail();
  }

  if (!seg[3] && method === 'DELETE') {
    await query('DELETE FROM tickets WHERE id = $1', [ticket.id]);
    await logActivity(me, 'deleted', 'ticket', ticket.id, `${refOf(ticket.id)} — ${ticket.subject}`);
    return sendJson(res, 200, { ok: true });
  }
  fail(405, 'method_not_allowed');
}
