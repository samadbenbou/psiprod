// @ts-check
/**
 * Contracts (Contrats de prestation) — /api/admin/biz/contracts[/<id>[/<action>]], "biz" section (admin, finance).
 *
 *   status: draft | sent | signed | cancelled
 *
 * A contract is written in one language (fr | ar | en). Its clauses are a snapshot of the clause library
 * (Paramètres & modèles → Contrats, texts in frontend/src/admin/biz/contract-clauses.ts) taken when it is
 * edited, so later library changes never alter a contract already sent or signed. Placeholders such as
 * {client} or {total} stay in the stored text and are filled when the contract is rendered.
 * Pricing uses the same lines and totals as quotes and invoices (computeTotals).
 * A shared contract is readable at /doc/<token> (publicContract, called by publicDocRoute).
 */
import crypto from 'node:crypto';
import { fail, sendJson, str, originOf } from './http.js';
import { query, rows, one, scalar, getPool, ready } from './db.js';
import { logActivity } from './activity.js';
import { bizSettings, cleanLines, computeTotals, formatNumber } from './business.js';
import { forgetVerifications, verificationAction, verificationFor } from './verify.js';

export const CONTRACT_STATUSES = ['draft', 'sent', 'signed', 'cancelled'];
const LANGS = ['fr', 'ar', 'en'];
const CURRENCIES = ['MAD', 'EUR', 'USD', 'GBP', 'DZD'];
/** @type {Record<string, string>} */
const STATUS_FR = { draft: 'Brouillon', sent: 'Envoyé', signed: 'Signé', cancelled: 'Annulé' };

const round2 = (/** @type {number} */ n) => Math.round((n + Number.EPSILON) * 100) / 100;
/** @param {unknown} v @param {number} [def] */
const num = (v, def = 0) => {
  const n = typeof v === 'number' ? v : Number.parseFloat(String(v ?? '').replace(',', '.').replace(/\s/g, ''));
  return Number.isFinite(n) ? n : def;
};
/** @param {unknown} v */
const intOrNull = (v) => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
};
/** @param {unknown} v */
const isoDate = (v) => {
  const s = str(v).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const d = new Date(`${s}T00:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s ? null : s;
};
const today = () => new Date().toISOString().slice(0, 10);
/** @param {unknown} v */
const parseJson = (v, def = /** @type {any} */ (null)) => {
  if (v == null || v === '') return def;
  if (typeof v !== 'string') return v;
  try {
    return JSON.parse(v);
  } catch {
    return def;
  }
};
/** @param {unknown} v @param {readonly string[]} list @param {string} def */
const oneOf = (v, list, def) => (list.includes(str(v)) ? str(v) : def);
const isPlain = (/** @type {unknown} */ v) => !!v && typeof v === 'object' && !Array.isArray(v);

const SELECT = `
  SELECT k.*, c.name AS client_name, c.email AS client_email, c.phone AS client_phone, q.number AS quote_number, i.number AS invoice_number
  FROM biz_contracts k
  LEFT JOIN biz_clients c ON c.id = k.client_id
  LEFT JOIN biz_documents q ON q.id = k.quote_id
  LEFT JOIN biz_documents i ON i.id = k.invoice_id`;

/** @param {any} k */
function decorate(k) {
  for (const f of ['milestones', 'lines', 'payment_schedule']) k[f] = parseJson(k[f], []) || [];
  k.clauses = parseJson(k.clauses, null);
  k.options = parseJson(k.options, {}) || {};
  for (const f of ['discount_value', 'subtotal', 'discount_total', 'total_ht', 'total_tax', 'total', 'extra_rate', 'fx_rate']) k[f] = Number(k[f]) || 0;
  if (!k.fx_rate) k.fx_rate = 1;
  return k;
}

/** @param {number} id */
async function getContract(id) {
  const k = await one(`${SELECT} WHERE k.id = $1`, [id]);
  if (!k) fail(404, 'not_found');
  return decorate(k);
}

const label = (/** @type {any} */ k) => `${k.number}${k.client_name ? ` — ${k.client_name}` : ''}`;

/** @param {import('pg').PoolClient | null} c @param {string} date @param {any} biz */
async function nextNumber(c, date, biz) {
  const run = (/** @type {string} */ sql, /** @type {unknown[]} */ p) => (c ? c.query(sql, p) : query(sql, p));
  const cfg = biz.numbering.contract;
  const year = Number(date.slice(0, 4)) || new Date().getFullYear();
  const yearly = cfg.reset === 'yearly' && cfg.year !== 'none';
  const r = yearly ? await run('SELECT MAX(seq) AS m FROM biz_contracts WHERE seq_year = $1', [year]) : await run('SELECT MAX(seq) AS m FROM biz_contracts', []);
  let seq = Math.max(Number(r.rows[0]?.m || 0) + 1, cfg.start);
  for (let i = 0; i < 1000; i++, seq++) {
    const number = formatNumber(cfg, year, seq);
    if (!(await run('SELECT 1 FROM biz_contracts WHERE number = $1', [number])).rowCount) return { number, seq, seq_year: year };
  }
  fail(409, 'duplicate_number');
}

/** Rows of a small JSON list (milestones, payment schedule, clauses). @param {unknown} v @param {number} max */
const list = (v, max) => (Array.isArray(v) ? v.filter(isPlain).slice(0, max) : []);

/**
 * Validate a contract payload. With `existing`, missing fields keep their current value.
 * @param {Record<string, any>} input @param {any} biz @param {any} [existing]
 */
async function fields(input, biz, existing) {
  const has = (/** @type {string} */ k) => Object.prototype.hasOwnProperty.call(input, k);
  const pick = (/** @type {string} */ k) => (has(k) ? input[k] : existing ? existing[k] : undefined);
  /** @type {Record<string, any>} */
  const f = {};
  f.client_id = intOrNull(pick('client_id'));
  if (!f.client_id) fail(422, 'client_required');
  const client = await one('SELECT id, currency FROM biz_clients WHERE id = $1', [f.client_id]);
  if (!client) fail(422, 'client_required');
  f.quote_id = intOrNull(pick('quote_id'));
  if (f.quote_id && !(await scalar(`SELECT 1 FROM biz_documents WHERE id = $1 AND type = 'quote'`, [f.quote_id]))) f.quote_id = null;
  f.invoice_id = intOrNull(pick('invoice_id'));
  if (f.invoice_id && !(await scalar(`SELECT 1 FROM biz_documents WHERE id = $1 AND type = 'invoice'`, [f.invoice_id]))) f.invoice_id = null;
  f.lang = oneOf(pick('lang'), LANGS, 'fr');
  f.title = str(pick('title')).slice(0, 255);
  f.subject = str(pick('subject')).slice(0, 255);
  f.status = oneOf(pick('status'), CONTRACT_STATUSES, existing?.status || 'draft');
  f.date = isoDate(pick('date')) || existing?.date || today();
  f.start_date = isoDate(pick('start_date'));
  f.end_date = isoDate(pick('end_date'));
  f.scope = str(pick('scope')).slice(0, 20000);
  f.milestones = JSON.stringify(
    list(pick('milestones'), 60).map((m) => ({ phase: str(m.phase).slice(0, 255), deliverable: str(m.deliverable).slice(0, 1000), due: isoDate(m.due) || '' })).filter((m) => m.phase || m.deliverable || m.due),
  );
  f.currency = oneOf(pick('currency'), CURRENCIES, client?.currency && CURRENCIES.includes(client.currency) ? client.currency : biz.currency);
  f.fx_rate = f.currency === 'MAD' ? 1 : num(pick('fx_rate'), 0) > 0 ? num(pick('fx_rate')) : biz.fx[f.currency] || 1;
  f.tax_mode = oneOf(pick('tax_mode'), ['ht', 'ttc'], biz.price_mode);
  const lines = cleanLines(has('lines') ? input.lines : existing?.lines || [], biz.tax_rate);
  f.lines = JSON.stringify(lines);
  f.discount_type = oneOf(pick('discount_type'), ['percent', 'amount'], 'percent');
  f.discount_value = Math.max(0, num(pick('discount_value')));
  const t = computeTotals(lines, f.tax_mode, f.discount_type, f.discount_value);
  Object.assign(f, { subtotal: t.subtotal, discount_total: t.discount_total, total_ht: t.total_ht, total_tax: t.total_tax, total: t.total });
  f.payment_schedule = JSON.stringify(
    list(pick('payment_schedule'), 24).map((p) => ({
      label: str(p.label).slice(0, 255),
      percent: Math.min(100, Math.max(0, round2(num(p.percent)))),
      amount: Math.max(0, round2(num(p.amount))),
      due: str(p.due).slice(0, 255),
    })),
  );
  f.revisions = Math.min(20, Math.max(0, Math.round(num(pick('revisions'), biz.contract.revisions))));
  f.extra_rate = Math.max(0, round2(num(pick('extra_rate'), biz.contract.extra_rate)));
  f.extra_unit = oneOf(pick('extra_unit'), ['hour', 'day', 'flat'], biz.contract.extra_unit);
  const clauses = pick('clauses');
  f.clauses =
    clauses == null
      ? null
      : JSON.stringify(
          list(clauses, 80)
            .filter((c) => /^[a-z0-9_]{1,40}$/.test(str(c.key)))
            .map((c) => ({ key: str(c.key), enabled: c.enabled !== false, title: str(c.title).slice(0, 200), body: str(c.body).slice(0, 8000), custom: c.custom === true })),
        );
  const o = isPlain(pick('options')) ? pick('options') : {};
  /** @param {string} k @param {number} def */
  const days = (k, def) => Math.min(365, Math.max(0, Math.round(num(o[k], def))));
  f.options = JSON.stringify({
    pricing: o.pricing === 'total' ? 'total' : 'lines',
    approval_days: days('approval_days', biz.contract.approval_days),
    acceptance_days: days('acceptance_days', biz.contract.acceptance_days),
    notice_days: days('notice_days', biz.contract.notice_days),
    payment_days: days('payment_days', biz.payment_terms),
    show_initials: o.show_initials === undefined ? biz.contract.show_initials : o.show_initials === true,
    show_words: o.show_words !== false,
  });
  f.client_signatory = str(pick('client_signatory')).slice(0, 190);
  f.client_signatory_title = str(pick('client_signatory_title')).slice(0, 120);
  f.notes = str(pick('notes')).slice(0, 8000);
  if (f.status === 'signed') {
    f.signed_at = isoDate(pick('signed_at')) || existing?.signed_at || today();
    f.signer_name = str(pick('signer_name') ?? f.client_signatory).slice(0, 190) || f.client_signatory;
    f.signer_title = str(pick('signer_title') ?? f.client_signatory_title).slice(0, 120) || f.client_signatory_title;
  } else if (has('status')) {
    f.signed_at = null;
  }
  const number = str(pick('number')).trim().slice(0, 60);
  if (number) f.number = number;
  return f;
}

/** @param {Record<string, any>} f @param {any} me @param {any} biz */
async function insert(f, me, biz) {
  await ready();
  const c = await getPool().connect();
  try {
    await c.query('BEGIN');
    if (f.number) {
      if ((await c.query('SELECT 1 FROM biz_contracts WHERE number = $1', [f.number])).rowCount) fail(409, 'duplicate_number');
      f.seq = Number((f.number.match(/(\d+)\D*$/) || [])[1] || 0);
      f.seq_year = Number(f.date.slice(0, 4));
    } else Object.assign(f, await nextNumber(c, f.date, biz));
    f.created_by = me?.id ?? null;
    const cols = Object.keys(f);
    const r = await c.query(`INSERT INTO biz_contracts (${cols.join(', ')}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING id`, cols.map((k) => f[k]));
    await c.query('COMMIT');
    return Number(r.rows[0].id);
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {});
    if (/** @type {any} */ (e)?.code === '23505') fail(409, 'duplicate_number');
    throw e;
  } finally {
    c.release();
  }
}

/**
 * @param {import('node:http').IncomingMessage} req
 * @param {import('node:http').ServerResponse} res
 * @param {{ id: number, name: string }} me
 * @param {number | null} id
 * @param {string} action
 * @param {string} method
 * @param {Record<string, string | string[]>} q
 * @param {Record<string, any>} input
 */
export async function contractsRoute(req, res, me, id, action, method, q, input) {
  const ok = (/** @type {unknown} */ data, status = 200) => sendJson(res, status, data);
  const biz = await bizSettings();

  if (!id && action === 'next-number' && method === 'GET') return ok(await nextNumber(null, isoDate(q.date) || today(), biz));

  if (!id && !action && method === 'GET') {
    const where = [];
    const params = [];
    if (intOrNull(q.client_id)) where.push(`k.client_id = $${params.push(intOrNull(q.client_id))}`);
    if (intOrNull(q.quote_id)) where.push(`k.quote_id = $${params.push(intOrNull(q.quote_id))}`);
    const status = str(q.status);
    if (CONTRACT_STATUSES.includes(status)) where.push(`k.status = $${params.push(status)}`);
    const s = str(q.q).trim();
    if (s) where.push(`(k.number ILIKE $${params.push(`%${s}%`)} OR c.name ILIKE $${params.length} OR k.subject ILIKE $${params.length} OR k.title ILIKE $${params.length})`);
    const items = await rows(
      `SELECT k.id, k.number, k.client_id, k.quote_id, k.invoice_id, k.lang, k.title, k.subject, k.status, k.date, k.start_date, k.end_date, k.currency,
         k.total_ht, k.total, k.signed_at, k.signer_name, k.share_token, k.created_at, k.updated_at, c.name AS client_name, q.number AS quote_number
       FROM biz_contracts k LEFT JOIN biz_clients c ON c.id = k.client_id LEFT JOIN biz_documents q ON q.id = k.quote_id
       ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY k.date DESC, k.id DESC LIMIT 5000`,
      params,
    );
    return ok({ items: items.map((k) => ({ ...k, total: Number(k.total) || 0, total_ht: Number(k.total_ht) || 0 })) });
  }

  if (!id && !action && method === 'POST') {
    const f = await fields(input, biz);
    const newId = await insert(f, me, biz);
    const k = await getContract(newId);
    await logActivity(me, 'created', 'contract', newId, label(k));
    return ok({ item: k }, 201);
  }

  if (!id) fail(404, 'not_found');
  const k = await getContract(id);

  if (!action && method === 'GET') {
    const party = await one('SELECT * FROM biz_clients WHERE id = $1', [k.client_id]);
    return ok({ item: { ...k, verify: await verificationFor('contract', k, { recent: true, userId: me?.id ?? null }) }, party });
  }

  if (action === 'verify') return ok({ verify: await verificationAction('contract', k, method, me, { entity: 'contract', label: label(k) }) });

  if (!action && (method === 'PUT' || method === 'PATCH')) {
    const f = await fields(input, biz, k);
    if (f.number && f.number !== k.number) {
      if (await scalar('SELECT 1 FROM biz_contracts WHERE number = $1 AND id <> $2', [f.number, id])) fail(409, 'duplicate_number');
      f.seq = Number((f.number.match(/(\d+)\D*$/) || [])[1] || k.seq);
    } else delete f.number;
    const cols = Object.keys(f);
    await query(`UPDATE biz_contracts SET ${cols.map((c, i) => `${c} = $${i + 1}`).join(', ')}, updated_at = LOCALTIMESTAMP(0) WHERE id = $${cols.length + 1}`, [...cols.map((c) => f[c]), id]);
    const full = await getContract(id);
    const changed = input.status !== undefined && input.status !== k.status;
    await logActivity(me, changed ? 'status' : 'updated', 'contract', id, `${label(full)}${changed ? ` → ${STATUS_FR[full.status]}` : ''}`);
    return ok({ item: full });
  }

  if (!action && method === 'DELETE') {
    await forgetVerifications({ query }, 'contract', id);
    await query('DELETE FROM biz_contracts WHERE id = $1', [id]);
    await logActivity(me, 'deleted', 'contract', id, label(k));
    return ok({ ok: true });
  }

  if (action === 'status' && method === 'POST') {
    const status = oneOf(input.status, CONTRACT_STATUSES, '');
    if (!status) fail(422, 'invalid_status');
    if (status === 'signed') {
      await query(
        `UPDATE biz_contracts SET status = 'signed', signed_at = $1, signer_name = $2, signer_title = $3, updated_at = LOCALTIMESTAMP(0) WHERE id = $4`,
        [isoDate(input.signed_at) || today(), str(input.signer_name || k.client_signatory).slice(0, 190), str(input.signer_title ?? k.client_signatory_title).slice(0, 120), id],
      );
    } else {
      await query(`UPDATE biz_contracts SET status = $1, signed_at = NULL, ${status === 'sent' ? 'sent_at = COALESCE(sent_at, LOCALTIMESTAMP(0)), ' : ''}updated_at = LOCALTIMESTAMP(0) WHERE id = $2`, [status, id]);
    }
    const full = await getContract(id);
    await logActivity(me, 'status', 'contract', id, `${label(full)} → ${STATUS_FR[status]}`);
    return ok({ item: full });
  }

  if (action === 'duplicate' && method === 'POST') {
    const f = await fields({ ...k, number: '', date: today(), status: 'draft', signed_at: null }, biz);
    const newId = await insert(f, me, biz);
    const full = await getContract(newId);
    await logActivity(me, 'created', 'contract', newId, `${label(full)} (copie de ${k.number})`);
    return ok({ item: full }, 201);
  }

  if (action === 'share') {
    if (method === 'POST') {
      const token = k.share_token || crypto.randomBytes(18).toString('base64url');
      if (!k.share_token) await query(`UPDATE biz_contracts SET share_token = $1, status = CASE WHEN status = 'draft' THEN 'sent' ELSE status END, sent_at = COALESCE(sent_at, LOCALTIMESTAMP(0)) WHERE id = $2`, [token, id]);
      await logActivity(me, 'shared', 'contract', id, label(k));
      return ok({ token, url: `${originOf(req)}/doc/${token}`, item: await getContract(id) });
    }
    if (method === 'DELETE') {
      await query('UPDATE biz_contracts SET share_token = NULL WHERE id = $1', [id]);
      return ok({ ok: true });
    }
  }

  fail(404, 'not_found');
}

/**
 * Read-only payload for /doc/<token> when the token belongs to a contract (null otherwise).
 * @param {string} token
 */
export async function publicContract(token) {
  const row = await one(`${SELECT} WHERE k.share_token = $1`, [token]);
  if (!row) return null;
  const k = decorate(row);
  const party = await one('SELECT name, type, contact_name, email, phone, address, city, country, ice, rc, rc_court, if_number, vat_number, site_number FROM biz_clients WHERE id = $1', [k.client_id]);
  const biz = await bizSettings();
  const { company, legal, bank, branding, print, footer } = biz;
  const contract = {
    id: k.id, number: k.number, lang: k.lang, title: k.title, subject: k.subject, status: k.status, date: k.date, start_date: k.start_date, end_date: k.end_date,
    scope: k.scope, milestones: k.milestones, lines: k.lines, currency: k.currency, tax_mode: k.tax_mode, discount_type: k.discount_type, discount_value: k.discount_value,
    subtotal: k.subtotal, discount_total: k.discount_total, total_ht: k.total_ht, total_tax: k.total_tax, total: k.total, payment_schedule: k.payment_schedule,
    revisions: k.revisions, extra_rate: k.extra_rate, extra_unit: k.extra_unit, clauses: k.clauses, options: k.options, client_signatory: k.client_signatory,
    client_signatory_title: k.client_signatory_title, signed_at: k.signed_at, signer_name: k.signer_name, signer_title: k.signer_title, quote_number: k.quote_number,
    verify: await verificationFor('contract', k, { public: true }),
  };
  // The clause library (overrides) is only needed when the contract has no clause snapshot.
  const c = biz.contract;
  return {
    kind: 'contract',
    contract,
    party,
    biz: {
      company, legal, bank, branding, print, footer,
      contract: { representative: c.representative, representative_title: c.representative_title, place: c.place, show_initials: c.show_initials, clauses: k.clauses ? [] : c.clauses.filter((/** @type {any} */ x) => x.lang === k.lang) },
    },
  };
}
