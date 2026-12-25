// @ts-check
/**
 * CRM: contacts, deals in a pipeline, follow-ups and history, next to the quotes and invoices of the commercial module.
 * Reachable by the "admin", "finance" and "commercial" roles (section "crm", roles.js).
 *
 *   GET    /api/admin/crm/meta                 stages, colleagues, currencies
 *   PUT    /api/admin/crm/stages               { stages: [{ id?, name, probability, tone }] } in the order of the board (administrators, finance)
 *   GET    /api/admin/crm/deals                open deals and those closed in the last 90 days (?all=1: every deal)
 *   POST   /api/admin/crm/deals                add; GET / PATCH / DELETE /deals/:id
 *   GET    /api/admin/crm/contacts             with their deals and next follow-up
 *   POST   /api/admin/crm/contacts             add; GET / PATCH / DELETE /contacts/:id
 *   POST   /api/admin/crm/contacts/:id/client  makes (or finds) the client file, needed for a quote
 *   POST   /api/admin/crm/contacts/:id/email   { subject, body, deal_id? } sends a message to this person
 *   GET    /api/admin/crm/companies            companies of the contacts, with their deals
 *   GET    /api/admin/crm/tasks                follow-ups (?done=1: the last ones done)
 *   POST   /api/admin/crm/activities           note, call, message, meeting or follow-up; PATCH / DELETE /activities/:id
 *   GET    /api/admin/crm/report?from=&to=     forecast, win rate, reasons, by month, origin and colleague
 *
 * Contacts, deals and quotes that already exist arrive by themselves: crm-sync.js.
 */
import { logActivity } from './activity.js';
import { CURRENCIES, bizSettings, clientOfContact } from './business.js';
import { moveDeal, syncCrm } from './crm-sync.js';
import { one, query, rows } from './db.js';
import { escapeHtml, fail, isEmail, jsonBody, queryOf, sendJson, str } from './http.js';
import { USER_PHOTO } from './people.js';
import { TODAY, clip, emailKey, langOf, phoneKey, round2, tx } from './promo.js';
import { deliverAll, promoMailReady, promoSender } from './promo-mail.js';
import { ROLE_SECTIONS, can } from './roles.js';

/** @typedef {import('node:http').IncomingMessage & { body?: unknown }} Req */
/** @typedef {{ id: number, name: string, role: string }} Me */

const TONES = ['neutral', 'blue', 'violet', 'amber', 'green', 'red'];
const STATUSES = ['lead', 'qualified', 'client', 'inactive'];
/** Origins that can be typed. The others are set by crm-sync.js. */
const SOURCES = ['', 'website', 'booking', 'chat', 'popup', 'newsletter', 'referral', 'client', 'quote', 'phone', 'whatsapp', 'instagram', 'facebook', 'linkedin', 'event', 'cold', 'other'];
/** What the team writes in the history. "stage" is written by the system. */
const ACTIVITIES = ['note', 'call', 'email', 'whatsapp', 'meeting', 'task'];
const CLOSED_ON_BOARD_DAYS = 90;

const idOf = (/** @type {unknown} */ v) => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 && n < 2 ** 31 ? n : null;
};
const isoDay = (/** @type {unknown} */ v) => {
  const s = str(v).slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().startsWith(s) ? s : null;
};

const NEXT_TASK = (/** @type {string} */ where) =>
  `(SELECT row_to_json(n) FROM (SELECT a.id, a.title, a.due_on, a.due_time FROM crm_activities a WHERE a.type = 'task' AND a.done_at IS NULL AND ${where} ORDER BY a.due_on NULLS LAST, a.due_time, a.id LIMIT 1) n) AS next_task`;

const DEALS = `SELECT d.*, round(d.amount * d.fx_rate, 2) AS amount_mad, s.kind, s.probability, COALESCE(NULLIF(k.name, ''), k.email, '') AS contact_name, COALESCE(NULLIF(k.company, ''), b.name, '') AS company,
                      u.name AS owner_name, ${USER_PHOTO} AS owner_photo, q.number AS quote_number, q.status AS quote_status_now, ${NEXT_TASK('a.deal_id = d.id')}
                 FROM crm_deals d JOIN crm_stages s ON s.id = d.stage_id LEFT JOIN crm_contacts k ON k.id = d.contact_id LEFT JOIN biz_clients b ON b.id = d.client_id
                 LEFT JOIN users u ON u.id = d.owner_id LEFT JOIN biz_documents q ON q.id = d.quote_id`;

const CONTACTS = `SELECT k.*, u.name AS owner_name, ${USER_PHOTO} AS owner_photo, b.name AS client_name, x.open_deals, x.open_amount, x.won_deals, x.won_amount, ${NEXT_TASK('a.contact_id = k.id')}
                    FROM crm_contacts k LEFT JOIN users u ON u.id = k.owner_id LEFT JOIN biz_clients b ON b.id = k.client_id
                    LEFT JOIN LATERAL (SELECT COUNT(*) FILTER (WHERE s.kind = 'open') AS open_deals, COALESCE(SUM(d.amount * d.fx_rate) FILTER (WHERE s.kind = 'open'), 0) AS open_amount,
                                              COUNT(*) FILTER (WHERE s.kind = 'won') AS won_deals, COALESCE(SUM(d.amount * d.fx_rate) FILTER (WHERE s.kind = 'won'), 0) AS won_amount
                                         FROM crm_deals d JOIN crm_stages s ON s.id = d.stage_id WHERE d.contact_id = k.id) x ON true`;

const ACTIVITY = `SELECT a.*, u.name AS assignee_name, COALESCE(NULLIF(k.name, ''), k.email, '') AS contact_name, k.company, k.phone, k.email, d.title AS deal_title
                    FROM crm_activities a LEFT JOIN users u ON u.id = a.assignee_id LEFT JOIN crm_contacts k ON k.id = a.contact_id LEFT JOIN crm_deals d ON d.id = a.deal_id`;

const stages = () => rows('SELECT * FROM crm_stages ORDER BY sort, id');
/** Colleagues who can own a deal: the accounts that can open the CRM. */
const people = () =>
  rows(`SELECT u.id, u.name, ${USER_PHOTO} AS photo FROM users u WHERE COALESCE(NULLIF(u.role, ''), 'admin') = ANY($1) ORDER BY u.name, u.id`, [
    Object.entries(ROLE_SECTIONS).filter(([, s]) => s.includes('*') || s.includes('crm')).map(([r]) => r),
  ]);

/** @param {unknown} v @returns {Promise<number | null>} */
async function ownerOf(v) {
  const id = idOf(v);
  if (!id) return null;
  if (!(await people()).some((p) => p.id === id)) fail(422, 'validation', { field: 'owner_id' });
  return id;
}

/** Sets the given columns of a row. @param {string} table @param {number} id @param {Record<string, unknown>} v */
const patch = (table, id, v) => {
  const keys = Object.keys(v);
  return query(`UPDATE ${table} SET ${[...keys.map((k, i) => `${k} = $${i + 2}`), 'updated_at = LOCALTIMESTAMP(0)'].join(', ')} WHERE id = $1`, [id, ...Object.values(v)]);
};
/** @param {string} table @param {Record<string, unknown>} v @returns {Promise<number>} */
const insert = async (table, v) => {
  const keys = Object.keys(v);
  return (await one(`INSERT INTO ${table} (${keys.join(', ')}) VALUES (${keys.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING id`, Object.values(v))).id;
};

/** @param {Req} req @param {import('node:http').ServerResponse} res @param {Me} me @param {string[]} seg @param {string} method */
export async function crmRoute(req, res, me, seg, method) {
  const ok = (/** @type {unknown} */ data, status = 200) => sendJson(res, status, data);
  const [, , what = '', sub = '', action = ''] = seg;
  const id = /^\d+$/.test(sub) ? idOf(sub) : null;
  if (sub && !id) fail(404, 'not_found');
  const input = method === 'POST' || method === 'PUT' || method === 'PATCH' ? await jsonBody(req) : {};
  const q = queryOf(req);

  switch (what) {
    case 'meta': {
      if (method !== 'GET') break;
      const { fx } = await bizSettings();
      return ok({ stages: await stages(), people: await people(), currencies: CURRENCIES, fx: { ...fx, MAD: 1 }, can_edit_stages: can(me.role, 'bizsettings'), mail: { ready: promoMailReady(), from: (await promoSender()).email } });
    }
    case 'stages':
      if (method === 'PUT') return ok({ stages: await saveStages(me, input) });
      break;
    case 'deals':
      return deals(ok, me, id, method, input, q);
    case 'contacts':
      return contacts(ok, me, id, action, method, input);
    case 'companies': {
      if (method !== 'GET') break;
      await syncCrm();
      return ok({ items: await companies() });
    }
    case 'tasks': {
      if (method !== 'GET') break;
      const done = str(q.done) === '1';
      return ok({
        items: await rows(`${ACTIVITY} WHERE a.type = 'task' AND a.done_at IS ${done ? 'NOT NULL ORDER BY a.done_at DESC' : 'NULL ORDER BY a.due_on NULLS LAST, a.due_time, a.id'} LIMIT ${done ? 100 : 1000}`),
        today: (await one(`SELECT ${TODAY} AS d`)).d,
      });
    }
    case 'activities':
      return activities(ok, me, id, method, input);
    case 'report':
      if (method !== 'GET') break;
      await syncCrm();
      return ok(await report(isoDay(q.from), isoDay(q.to)));
    default:
      fail(404, 'not_found');
  }
  fail(405, 'method_not_allowed');
}

/* ------------------------------------------------------------ stages */

/** @param {Me} me @param {Record<string, any>} input */
async function saveStages(me, input) {
  if (!can(me.role, 'bizsettings')) fail(403, 'forbidden');
  const list = (Array.isArray(input.stages) ? input.stages : []).slice(0, 20);
  await tx(async (c) => {
    const known = (await c.query('SELECT * FROM crm_stages ORDER BY sort, id FOR UPDATE')).rows;
    /** @type {any[]} */
    const kept = [];
    for (const s of list) {
      const old = known.find((k) => k.id === Number(s?.id));
      const name = clip(s?.name, 80);
      if (!name) fail(422, 'field_required', { field: 'name' });
      if (old && kept.some((k) => k.id === old.id)) fail(422, 'validation');
      kept.push({ id: old?.id, kind: old?.kind ?? 'open', name, tone: TONES.includes(s.tone) ? s.tone : 'blue', probability: Math.round(Math.min(100, Math.max(0, Number(s.probability) || 0))) });
    }
    // "Won" and "lost" are renamed, never removed; at least one open stage stays.
    for (const kind of ['won', 'lost']) if (kept.filter((s) => s.kind === kind).length !== 1) fail(422, 'crm_stage_needed');
    const open = kept.filter((s) => s.kind === 'open');
    if (!open.length) fail(422, 'crm_stage_needed');
    const gone = known.filter((k) => !kept.some((s) => s.id === k.id)).map((k) => k.id);
    if (gone.length && (await c.query('SELECT 1 FROM crm_deals WHERE stage_id = ANY($1) LIMIT 1', [gone])).rowCount) fail(409, 'crm_stage_used');
    await c.query('DELETE FROM crm_stages WHERE id = ANY($1)', [gone]);
    const ordered = [...open, ...kept.filter((s) => s.kind === 'won'), ...kept.filter((s) => s.kind === 'lost')];
    for (const [i, s] of ordered.entries()) {
      const probability = s.kind === 'won' ? 100 : s.kind === 'lost' ? 0 : s.probability;
      if (s.id) await c.query('UPDATE crm_stages SET name = $2, probability = $3, tone = $4, sort = $5 WHERE id = $1', [s.id, s.name, probability, s.tone, i + 1]);
      else await c.query('INSERT INTO crm_stages (name, probability, tone, sort) VALUES ($1,$2,$3,$4)', [s.name, probability, s.tone, i + 1]);
    }
  });
  return stages();
}

/* ------------------------------------------------------------ deals */

/** Columns of a deal from a form. @param {Record<string, any>} input @param {any} [old] */
async function dealFields(input, old) {
  /** @type {Record<string, unknown>} */
  const v = {};
  if ('title' in input) {
    v.title = clip(input.title, 190);
    if (!v.title) fail(422, 'field_required', { field: 'title' });
  }
  if ('contact_id' in input) {
    v.contact_id = idOf(input.contact_id);
    const k = v.contact_id ? await one('SELECT client_id FROM crm_contacts WHERE id = $1', [v.contact_id]) : null;
    if (v.contact_id && !k) fail(422, 'validation', { field: 'contact_id' });
    if (!old?.quote_id && v.contact_id !== old?.contact_id) v.client_id = k?.client_id ?? null;
  }
  // The quote decides: its amount is changed in Devis.
  if (!old?.quote_id) {
    if ('currency' in input) {
      v.currency = CURRENCIES.includes(input.currency) ? input.currency : 'MAD';
      if (v.currency !== old?.currency) v.fx_rate = v.currency === 'MAD' ? 1 : Number((await bizSettings()).fx[/** @type {string} */ (v.currency)]) || 1;
    }
    if ('amount' in input) {
      const n = Number(input.amount);
      if (!Number.isFinite(n) || n < 0 || n > 1e11) fail(422, 'validation', { field: 'amount' });
      v.amount = round2(n);
    }
  }
  if ('expected_on' in input) v.expected_on = isoDay(input.expected_on);
  if ('owner_id' in input) v.owner_id = await ownerOf(input.owner_id);
  if ('source' in input) v.source = SOURCES.includes(input.source) ? input.source : 'other';
  if ('service' in input) v.service = clip(input.service, 190);
  if ('description' in input) v.description = clip(input.description, 8000);
  return v;
}

/** @param {(data: unknown, status?: number) => void} ok @param {Me} me @param {number | null} id @param {string} method @param {Record<string, any>} input @param {Record<string, any>} q */
async function deals(ok, me, id, method, input, q) {
  if (!id && method === 'GET') {
    await syncCrm();
    return ok({ items: await rows(`${DEALS} WHERE $1 OR d.closed_at IS NULL OR d.closed_at > LOCALTIMESTAMP - INTERVAL '${CLOSED_ON_BOARD_DAYS} days' ORDER BY COALESCE(d.closed_at, d.stage_at) DESC, d.id DESC LIMIT 5000`, [str(q.all) === '1']) });
  }
  if (!id && method === 'POST') {
    const v = await dealFields({ title: '', source: '', ...input });
    if (!('owner_id' in input)) v.owner_id = me.id;
    const all = await stages();
    const stage = all.find((s) => s.id === Number(input.stage_id)) ?? all.find((s) => s.kind === 'open');
    const deal = await insert('crm_deals', { ...v, stage_id: stage.id, created_by: me.id });
    if (stage.kind !== 'open') await query('UPDATE crm_deals SET closed_at = LOCALTIMESTAMP(0), lost_reason = $2 WHERE id = $1', [deal, stage.kind === 'lost' ? clip(input.lost_reason, 190) : '']);
    await logActivity(me, 'created', 'deal', deal, str(v.title));
    return ok({ item: await one(`${DEALS} WHERE d.id = $1`, [deal]) }, 201);
  }
  if (!id) return fail(405, 'method_not_allowed');
  if (method === 'GET') await syncCrm();
  const old = await one('SELECT * FROM crm_deals WHERE id = $1', [id]);
  if (!old) fail(404, 'not_found');

  if (method === 'GET') {
    const [item, contact, history] = await Promise.all([
      one(`${DEALS} WHERE d.id = $1`, [id]),
      old.contact_id ? one(`${CONTACTS} WHERE k.id = $1`, [old.contact_id]) : null,
      timeline(me, { deal: old }),
    ]);
    return ok({ item, contact, history });
  }
  if (method === 'PATCH') {
    const v = await dealFields(input, old);
    if (Object.keys(v).length) await patch('crm_deals', id, v);
    if (idOf(input.stage_id) && Number(input.stage_id) !== old.stage_id) {
      const stage = (await stages()).find((s) => s.id === Number(input.stage_id));
      if (!stage) fail(422, 'validation', { field: 'stage_id' });
      await tx((c) => moveDeal(c, { ...old, ...v }, stage, me, { lost: str(input.lost_reason) }));
      // A person with a deal won is worth more than a lead.
      if (stage.kind === 'won' && old.contact_id) await query(`UPDATE crm_contacts SET status = 'client' WHERE id = $1`, [old.contact_id]);
      await touch(old.contact_id);
      await logActivity(me, 'status', 'deal', id, `${str(v.title ?? old.title)} → ${stage.name}`);
    } else if ('lost_reason' in input) await query(`UPDATE crm_deals d SET lost_reason = $2 FROM crm_stages s WHERE d.id = $1 AND s.id = d.stage_id AND s.kind = 'lost'`, [id, clip(input.lost_reason, 190)]);
    return ok({ item: await one(`${DEALS} WHERE d.id = $1`, [id]) });
  }
  if (method === 'DELETE') {
    await query('DELETE FROM crm_deals WHERE id = $1', [id]);
    // Its quote stays in Devis and does not come back as a new deal.
    if (old.quote_id) await query(`INSERT INTO crm_imports (source, ref_id, contact_id) VALUES ('quote', $1, $2) ON CONFLICT DO NOTHING`, [old.quote_id, old.contact_id]);
    await logActivity(me, 'deleted', 'deal', id, old.title);
    return ok({ ok: true });
  }
  fail(405, 'method_not_allowed');
}

/* ------------------------------------------------------------ contacts */

/** The contact was active now. @param {number | null} id */
const touch = (id) => (id ? query('UPDATE crm_contacts SET last_at = LOCALTIMESTAMP(0) WHERE id = $1', [id]) : null);

/** @param {Record<string, any>} input @param {any} [old] */
async function contactFields(input, old) {
  /** @type {Record<string, unknown>} */
  const v = {};
  for (const [k, max] of /** @type {const} */ ([['name', 190], ['company', 190], ['job_title', 120], ['city', 120], ['phone', 60]])) if (k in input) v[k] = clip(input[k], max);
  if ('email' in input) {
    v.email = str(input.email).trim().toLowerCase();
    if (v.email && !isEmail(str(v.email))) fail(422, 'invalid_email');
    v.email_key = v.email ? emailKey(str(v.email)) : '';
  }
  if ('phone' in v) v.phone_key = phoneKey(str(v.phone));
  if ('lang' in input) v.lang = langOf(input.lang);
  if ('source' in input) v.source = SOURCES.includes(input.source) ? input.source : 'other';
  if ('status' in input) v.status = STATUSES.includes(input.status) ? input.status : 'lead';
  if ('notes' in input) v.notes = clip(input.notes, 8000);
  if ('owner_id' in input) v.owner_id = await ownerOf(input.owner_id);
  const now = { ...old, ...v };
  if (!now.name && !now.email && !now.phone) fail(422, 'field_required', { field: 'name' });
  if (v.email_key) {
    const twin = await one('SELECT id, name, email FROM crm_contacts WHERE email_key = $1 AND id <> $2 LIMIT 1', [v.email_key, old?.id ?? 0]);
    if (twin) fail(409, 'crm_contact_exists', { id: twin.id });
  }
  return v;
}

/** @param {(data: unknown, status?: number) => void} ok @param {Me} me @param {number | null} id @param {string} action @param {string} method @param {Record<string, any>} input */
async function contacts(ok, me, id, action, method, input) {
  if (!id && method === 'GET') {
    await syncCrm();
    return ok({ items: await rows(`${CONTACTS} ORDER BY k.last_at DESC, k.id DESC LIMIT 5000`) });
  }
  if (!id && method === 'POST') {
    const v = await contactFields(input);
    if (!('owner_id' in input)) v.owner_id = me.id;
    const contact = await insert('crm_contacts', { ...v, created_by: me.id });
    await logActivity(me, 'created', 'contact', contact, str(v.name || v.email || v.phone));
    return ok({ item: await one(`${CONTACTS} WHERE k.id = $1`, [contact]) }, 201);
  }
  if (!id) return fail(405, 'method_not_allowed');
  if (method === 'GET') await syncCrm();
  const old = await one('SELECT * FROM crm_contacts WHERE id = $1', [id]);
  if (!old) fail(404, 'not_found');
  const label = old.name || old.email || old.phone;

  if (action === 'client' && method === 'POST') {
    if (!can(me.role, 'biz')) fail(403, 'forbidden');
    let client = old.client_id;
    if (!client) {
      client = await clientOfContact({ name: label, company: old.company, email: old.email, phone: old.phone }, me);
      await tx(async (c) => {
        await c.query('UPDATE crm_contacts SET client_id = $2, updated_at = LOCALTIMESTAMP(0) WHERE id = $1', [id, client]);
        await c.query('UPDATE crm_deals SET client_id = $2 WHERE contact_id = $1 AND client_id IS NULL', [id, client]);
        await c.query(`INSERT INTO crm_imports (source, ref_id, contact_id) VALUES ('client', $1, $2) ON CONFLICT DO NOTHING`, [client, id]);
      });
    }
    return ok({ client_id: client });
  }
  if (action === 'email' && method === 'POST') return ok(await email(me, old, input));
  if (action) fail(404, 'not_found');

  if (method === 'GET') {
    const [item, list, history] = await Promise.all([one(`${CONTACTS} WHERE k.id = $1`, [id]), rows(`${DEALS} WHERE d.contact_id = $1 ORDER BY d.closed_at DESC NULLS FIRST, d.id DESC`, [id]), timeline(me, { contact: old })]);
    return ok({ item, deals: list, history });
  }
  if (method === 'PATCH') {
    const v = await contactFields(input, old);
    if (Object.keys(v).length) await patch('crm_contacts', id, v);
    await logActivity(me, 'updated', 'contact', id, label);
    return ok({ item: await one(`${CONTACTS} WHERE k.id = $1`, [id]) });
  }
  if (method === 'DELETE') {
    await query('DELETE FROM crm_contacts WHERE id = $1', [id]);
    await logActivity(me, 'deleted', 'contact', id, label);
    return ok({ ok: true });
  }
  fail(405, 'method_not_allowed');
}

/** One message to one person, from the public address of the agency. @param {Me} me @param {any} contact @param {Record<string, any>} input */
async function email(me, contact, input) {
  if (!promoMailReady()) fail(409, 'mail_not_configured');
  if (!isEmail(contact.email)) fail(422, 'invalid_email');
  const subject = clip(input.subject, 200).replace(/[\r\n]+/g, ' ');
  const body = clip(input.body, 10_000);
  if (!subject) fail(422, 'field_required', { field: 'subject' });
  if (!body) fail(422, 'field_required', { field: 'body' });
  const deal = idOf(input.deal_id) ? await one('SELECT id FROM crm_deals WHERE id = $1 AND contact_id = $2', [idOf(input.deal_id), contact.id]) : null;
  const html = `<!doctype html><html><body><div dir="auto" style="font-family:'IBM Plex Sans',Segoe UI,Helvetica,Arial,sans-serif;font-size:15px;line-height:1.6;color:#17181b;white-space:pre-line">${escapeHtml(body)}</div></body></html>`;
  const [sent] = await deliverAll([{ to: contact.email, subject, text: body, html }]);
  if (!sent) fail(502, 'send_failed');
  await insert('crm_activities', { type: 'email', contact_id: contact.id, deal_id: deal?.id ?? null, title: subject, body, user_id: me.id, user_name: clip(me.name, 120) });
  await touch(contact.id);
  await logActivity(me, 'sent', 'contact', contact.id, `${contact.name || contact.email} : ${subject}`);
  return { ok: true };
}

/** Client files by their id, the others by name: the same company is written once. */
const companies = () =>
  rows(`SELECT MAX(b.id) AS client_id, COALESCE(MAX(b.name), (array_agg(k.company ORDER BY k.id))[1]) AS name, COUNT(DISTINCT k.id) AS contacts,
               (array_agg(COALESCE(NULLIF(k.name, ''), k.email, k.phone) ORDER BY k.last_at DESC))[1:3] AS people, COALESCE(MAX(NULLIF(b.city, '')), MAX(k.city)) AS city, MAX(k.last_at) AS last_at,
               COALESCE(SUM(x.open_deals), 0)::int AS open_deals, COALESCE(SUM(x.open_amount), 0) AS open_amount, COALESCE(SUM(x.won_deals), 0)::int AS won_deals, COALESCE(SUM(x.won_amount), 0) AS won_amount
          FROM crm_contacts k LEFT JOIN biz_clients b ON b.id = k.client_id AND b.type = 'company'
          LEFT JOIN LATERAL (SELECT COUNT(*) FILTER (WHERE s.kind = 'open') AS open_deals, SUM(d.amount * d.fx_rate) FILTER (WHERE s.kind = 'open') AS open_amount,
                                    COUNT(*) FILTER (WHERE s.kind = 'won') AS won_deals, SUM(d.amount * d.fx_rate) FILTER (WHERE s.kind = 'won') AS won_amount
                               FROM crm_deals d JOIN crm_stages s ON s.id = d.stage_id WHERE d.contact_id = k.id) x ON true
         WHERE b.id IS NOT NULL OR k.company <> ''
         GROUP BY LOWER(TRIM(COALESCE(b.name, k.company))) ORDER BY last_at DESC LIMIT 5000`);

/* ------------------------------------------------------------ history */

/** @typedef {{ key: string, kind: string, at: string, title: string, text: string, to?: string, status?: string, by?: string, activity?: any }} Entry */

/**
 * Everything that happened with a person, or around one deal, newest first. What a role cannot open elsewhere in the admin is left out.
 * @param {Me} me @param {{ contact?: any, deal?: any }} of @returns {Promise<Entry[]>}
 */
async function timeline(me, { contact, deal }) {
  const own = contact
    ? await rows(`${ACTIVITY} WHERE a.contact_id = $1 OR d.contact_id = $1 ORDER BY a.created_at DESC, a.id DESC LIMIT 300`, [contact.id])
    : await rows(`${ACTIVITY} WHERE a.deal_id = $1 ORDER BY a.created_at DESC, a.id DESC LIMIT 300`, [deal.id]);
  /** @type {Entry[]} */
  const out = own.map((a) => ({ key: `a${a.id}`, kind: a.type, at: a.created_at, title: a.title, text: a.body || '', by: a.user_name, activity: a }));

  /** @param {string} kind @param {any[]} list @param {(r: any) => Partial<Entry>} fn */
  const add = (kind, list, fn) => out.push(...list.map((r) => ({ key: `${kind}${r.id}`, kind, at: r.created_at, title: '', text: '', ...fn(r) })));
  if (contact) {
    const from = (/** @type {string} */ source) => `JOIN crm_imports i ON i.source = '${source}' AND i.ref_id = t.id AND i.contact_id = $1`;
    if (can(me.role, 'inbox')) {
      add('message', await rows(`SELECT t.id, t.service, t.message, t.created_at FROM messages t ${from('message')}`, [contact.id]), (m) => ({ title: m.service, text: m.message, to: `/admin/messages?id=${m.id}` }));
      add('chat', await rows(`SELECT t.id, t.created_at, (SELECT body FROM chat_messages WHERE conversation_id = t.id AND sender = 'visitor' ORDER BY id LIMIT 1) AS body FROM chat_conversations t ${from('chat')}`, [contact.id]), (c) => ({ text: c.body || '', to: `/admin/chat?c=${c.id}` }));
    }
    if (can(me.role, 'orders')) add('order', await rows(`SELECT t.id, t.service_title, t.status, t.message, t.created_at FROM service_orders t ${from('order')}`, [contact.id]), (o) => ({ title: o.service_title, text: o.message || '', status: o.status, to: `/admin/orders?id=${o.id}` }));
    add('lead', await rows(`SELECT t.id, t.source, t.created_at FROM leads t ${from('lead')}`, [contact.id]), (l) => ({ title: l.source }));
  }
  const client = contact ? contact.client_id : null;
  const docs = !can(me.role, 'biz') ? [] : await rows(`SELECT id, type, number, subject, total, currency, status, created_at FROM biz_documents WHERE ($1::int IS NOT NULL AND client_id = $1 AND type IN ('quote', 'invoice')) OR id = $2 OR (type = 'invoice' AND source_id = $2) ORDER BY id DESC LIMIT 100`, [client, deal?.quote_id ?? null]);
  add('doc', docs, (d) => ({ kind: d.type, title: `${d.number}${d.subject ? ` · ${d.subject}` : ''}`, text: '', status: d.status, amount: d.total, currency: d.currency, to: `/admin/sales/${d.type === 'quote' ? 'quotes' : 'invoices'}/${d.id}` }));
  if (client && can(me.role, 'biz')) add('event', await rows(`SELECT id, title, start_at AS created_at FROM cal_events WHERE client_id = $1 AND kind = 'event' AND NOT is_private AND status <> 'cancelled' ORDER BY start_at DESC LIMIT 50`, [client]), (e) => ({ title: e.title, to: `/admin/meetings?client=${client}` }));
  return out.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
}

/** @param {(data: unknown, status?: number) => void} ok @param {Me} me @param {number | null} id @param {string} method @param {Record<string, any>} input */
async function activities(ok, me, id, method, input) {
  const task = async () => {
    /** @type {Record<string, unknown>} */
    const v = {};
    if ('title' in input) v.title = clip(input.title, 255);
    if ('body' in input) v.body = clip(input.body, 8000);
    if ('due_on' in input) v.due_on = isoDay(input.due_on);
    if ('due_time' in input) v.due_time = /^([01]\d|2[0-3]):[0-5]\d$/.test(input.due_time) ? input.due_time : '';
    if ('assignee_id' in input) v.assignee_id = await ownerOf(input.assignee_id);
    return v;
  };
  if (!id && method === 'POST') {
    const type = str(input.type);
    if (!ACTIVITIES.includes(type)) fail(422, 'validation', { field: 'type' });
    const deal = idOf(input.deal_id) ? await one('SELECT id, contact_id FROM crm_deals WHERE id = $1', [idOf(input.deal_id)]) : null;
    const contact = deal ? deal.contact_id : idOf(input.contact_id);
    if (!deal && !(contact && (await one('SELECT id FROM crm_contacts WHERE id = $1', [contact])))) fail(422, 'validation', { field: 'contact_id' });
    const v = await task();
    if (type === 'task') {
      if (!v.title) fail(422, 'field_required', { field: 'title' });
      if (!v.due_on) fail(422, 'field_required', { field: 'due_on' });
      if (!('assignee_id' in input)) v.assignee_id = me.id;
    } else {
      if (!v.title && !v.body) fail(422, 'field_required', { field: 'body' });
      delete v.due_on;
      delete v.due_time;
      delete v.assignee_id;
    }
    const a = await insert('crm_activities', { ...v, type, contact_id: contact, deal_id: deal?.id ?? null, user_id: me.id, user_name: clip(me.name, 120) });
    if (type !== 'task') await touch(contact);
    return ok({ item: await one(`${ACTIVITY} WHERE a.id = $1`, [a]) }, 201);
  }
  if (!id) return fail(405, 'method_not_allowed');
  const old = await one('SELECT * FROM crm_activities WHERE id = $1', [id]);
  if (!old) fail(404, 'not_found');
  // The moves of a deal are its record: they are not changed by hand.
  if (old.type === 'stage') fail(403, 'forbidden');
  if (method === 'PATCH') {
    const v = await task();
    if (old.type === 'task') {
      if ('title' in v && !v.title) fail(422, 'field_required', { field: 'title' });
      if ('due_on' in v && !v.due_on) fail(422, 'field_required', { field: 'due_on' });
    }
    const keys = Object.keys(v);
    if (keys.length) await query(`UPDATE crm_activities SET ${keys.map((k, i) => `${k} = $${i + 2}`).join(', ')} WHERE id = $1`, [id, ...Object.values(v)]);
    if ('done' in input && old.type === 'task') {
      await query(`UPDATE crm_activities SET done_at = CASE WHEN $2 THEN COALESCE(done_at, LOCALTIMESTAMP(0)) END WHERE id = $1`, [id, input.done === true]);
      if (input.done === true) await touch(old.contact_id);
    }
    return ok({ item: await one(`${ACTIVITY} WHERE a.id = $1`, [id]) });
  }
  if (method === 'DELETE') {
    await query('DELETE FROM crm_activities WHERE id = $1', [id]);
    return ok({ ok: true });
  }
  fail(405, 'method_not_allowed');
}

/* ------------------------------------------------------------ report */

/** Amounts in MAD. The period applies to what was created or closed; the forecast is about the deals open now. @param {string | null} from @param {string | null} to */
async function report(from, to) {
  const list = await rows(`SELECT d.id, d.created_at, d.closed_at, d.expected_on, d.source, d.lost_reason, d.stage_id, d.amount * d.fx_rate AS amount, s.kind, s.probability, d.owner_id, u.name AS owner
                             FROM crm_deals d JOIN crm_stages s ON s.id = d.stage_id LEFT JOIN users u ON u.id = d.owner_id`);
  const inPeriod = (/** @type {string | null} */ t) => !!t && (!from || t.slice(0, 10) >= from) && (!to || t.slice(0, 10) <= to);
  const sum = (/** @type {any[]} */ l, value = (/** @type {any} */ d) => d.amount) => round2(l.reduce((a, d) => a + value(d), 0));
  const open = list.filter((d) => d.kind === 'open');
  const won = list.filter((d) => d.kind === 'won' && inPeriod(d.closed_at));
  const lost = list.filter((d) => d.kind === 'lost' && inPeriod(d.closed_at));
  // Quotes older than the CRM only have one date.
  const days = won.filter((d) => d.source !== 'quote' || d.created_at !== d.closed_at).map((d) => Math.max(0, (Date.parse(d.closed_at) - Date.parse(d.created_at)) / 86_400_000));
  /** @param {any[]} l @param {(d: any) => string} key */
  const group = (l, key) => {
    /** @type {Map<string, any[]>} */
    const m = new Map();
    for (const d of l) m.set(key(d), [...(m.get(key(d)) ?? []), d]);
    return [...m].map(([name, x]) => ({ name, count: x.length, amount: sum(x) })).sort((a, b) => b.amount - a.amount || b.count - a.count);
  };
  const last = to || (await one(`SELECT ${TODAY} AS d`)).d;
  const months = Array.from({ length: 12 }, (_, i) => new Date(Date.UTC(Number(last.slice(0, 4)), Number(last.slice(5, 7)) - 12 + i, 1)).toISOString().slice(0, 7));
  return {
    open: { count: open.length, amount: sum(open), weighted: sum(open, (d) => (d.amount * d.probability) / 100) },
    won: { count: won.length, amount: sum(won) },
    lost: { count: lost.length, amount: sum(lost) },
    created: list.filter((d) => inPeriod(d.created_at)).length,
    win_rate: won.length + lost.length ? Math.round((won.length / (won.length + lost.length)) * 100) : null,
    days_to_win: days.length ? Math.round(days.reduce((a, b) => a + b, 0) / days.length) : null,
    stages: (await stages()).filter((s) => s.kind === 'open').map((s) => {
      const l = open.filter((d) => d.stage_id === s.id);
      return { id: s.id, name: s.name, count: l.length, amount: sum(l) };
    }),
    months: months.map((m) => {
      const of = (/** @type {string} */ kind) => sum(list.filter((d) => d.kind === kind && d.closed_at?.startsWith(m)));
      return { month: m, won: of('won'), lost: of('lost') };
    }),
    sources: group(won, (d) => d.source),
    owners: group(won, (d) => d.owner || ''),
    reasons: group(lost, (d) => d.lost_reason),
  };
}
