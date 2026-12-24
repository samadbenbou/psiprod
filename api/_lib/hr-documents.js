// @ts-check
/**
 * HR documents (Documents RH) — /api/admin/biz/hr-documents[/<id>], "staff" section (admin, finance, hr; see roles.js).
 *
 * Attestations, certificats de travail, bulletins de paie, ordres de mission… are generated and rendered in the
 * admin (frontend/src/admin/hr). This module stores each issued document with its own number (series "hr" of the
 * commercial numbering settings), a copy of the employee's details at issue time and the type-specific data,
 * so a document can be reprinted exactly as it was issued.
 *
 * Payroll scale & signatory: settings key "biz_hr" (private, removed from the public site payload).
 * The Moroccan rates below are the 2025 scale (IR, CNSS, AMO, frais professionnels); they are editable in the
 * admin and only indicative — the admin shows "Barème indicatif — à vérifier avec votre comptable".
 */
import { fail, sendJson, str } from './http.js';
import { query, rows, one, getPool, ready, settingsAll, settingSet } from './db.js';
import { logActivity } from './activity.js';
import { bizSettings, formatNumber } from './business.js';
import { forgetVerifications, verificationAction, verificationFor } from './verify.js';

export const HR_TYPES = ['work_attestation', 'work_certificate', 'salary_attestation', 'payslip', 'internship_attestation', 'leave_attestation', 'mission_order', 'warning', 'hiring_letter'];
/** @type {Record<string, string>} */
const TYPE_FR = {
  work_attestation: 'Attestation de travail',
  work_certificate: 'Certificat de travail',
  salary_attestation: 'Attestation de salaire',
  payslip: 'Bulletin de paie',
  internship_attestation: 'Attestation de stage',
  leave_attestation: 'Attestation de congé',
  mission_order: 'Ordre de mission',
  warning: 'Avertissement',
  hiring_letter: 'Promesse d’embauche',
};

/** Defaults for settings key "biz_hr". Stored values are merged over these. */
export const HR_DEFAULTS = {
  signatory: { name: '', title: { fr: 'Le Gérant', ar: 'المسير', en: 'Managing Director' } },
  place: { fr: 'Casablanca', ar: 'الدار البيضاء', en: 'Casablanca' },
  /** Print "Barème indicatif" under the payslip (off by default: the note is shown in the admin). */
  show_payslip_note: false,
  payroll: {
    hours_month: 191, // legal monthly hours (44 h × 52 / 12)
    working_days: 26,
    cnss_employee: 4.48, // prestations sociales, capped
    cnss_employer: 8.98,
    cnss_ceiling: 6000,
    amo_employee: 2.26, // not capped
    amo_employer: 4.11, // 2.26 % + 1.85 % participation
    family_allowance: 6.4, // allocations familiales (employer)
    training_tax: 1.6, // taxe de formation professionnelle (employer)
    fp_threshold: 78000, // annual gross taxable income up to which the higher rate applies
    fp_rate_low: 35,
    fp_rate_high: 25,
    fp_cap: 35000, // annual cap of frais professionnels
    family_deduction: 50, // per dependant and per month (600 MAD a year since the 2026 finance act)
    family_max: 6,
    overtime_day: 25,
    overtime_night: 50,
    overtime_rest: 100,
    /** Monthly IR scale 2025: tax = SNI × rate − deduction for the bracket SNI falls in (up_to null = no limit). */
    ir_scale: [
      { up_to: 3333.33, rate: 0, deduction: 0 },
      { up_to: 5000, rate: 10, deduction: 333.33 },
      { up_to: 6666.67, rate: 20, deduction: 833.33 },
      { up_to: 8333.33, rate: 30, deduction: 1500 },
      { up_to: 15000, rate: 34, deduction: 1833.33 },
      { up_to: null, rate: 37, deduction: 2283.33 },
    ],
    /** Prime d'ancienneté (Code du travail): rate once the employee has at least `years` years of service. */
    seniority: [
      { years: 2, rate: 5 },
      { years: 5, rate: 10 },
      { years: 12, rate: 15 },
      { years: 20, rate: 20 },
      { years: 25, rate: 25 },
    ],
  },
};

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
const isPlain = (/** @type {unknown} */ v) => !!v && typeof v === 'object' && !Array.isArray(v);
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

/** @param {any} input */
function sanitizeHr(input) {
  const i = isPlain(input) ? input : {};
  const d = HR_DEFAULTS;
  const lang3 = (/** @type {any} */ v, /** @type {Record<string, string>} */ def, /** @type {number} */ max) =>
    Object.fromEntries(['fr', 'ar', 'en'].map((l) => [l, isPlain(v) && typeof v[l] === 'string' ? v[l].slice(0, max) : def[l]]));
  const p = isPlain(i.payroll) ? i.payroll : {};
  /** @type {Record<string, any>} */
  const payroll = {};
  /** @type {Record<string, [number, number]>} */
  const bounds = {
    hours_month: [1, 400], working_days: [1, 31], cnss_employee: [0, 100], cnss_employer: [0, 100], cnss_ceiling: [0, 1e7], amo_employee: [0, 100], amo_employer: [0, 100],
    family_allowance: [0, 100], training_tax: [0, 100], fp_threshold: [0, 1e8], fp_rate_low: [0, 100], fp_rate_high: [0, 100], fp_cap: [0, 1e8],
    family_deduction: [0, 1e5], family_max: [0, 20], overtime_day: [0, 400], overtime_night: [0, 400], overtime_rest: [0, 400],
  };
  for (const [k, [lo, hi]] of Object.entries(bounds)) payroll[k] = Math.min(hi, Math.max(lo, round2(num(p[k], /** @type {any} */ (d.payroll)[k]))));
  const scale = (Array.isArray(p.ir_scale) ? p.ir_scale : d.payroll.ir_scale)
    .filter(isPlain)
    .slice(0, 12)
    .map((/** @type {any} */ b) => ({
      up_to: b.up_to === null || b.up_to === '' || b.up_to === undefined ? null : Math.max(0, round2(num(b.up_to))),
      rate: Math.min(100, Math.max(0, round2(num(b.rate)))),
      deduction: Math.max(0, round2(num(b.deduction))),
    }))
    .sort((/** @type {any} */ a, /** @type {any} */ b) => (a.up_to ?? Infinity) - (b.up_to ?? Infinity));
  if (!scale.length) scale.push(...d.payroll.ir_scale.map((b) => ({ ...b })));
  scale[scale.length - 1].up_to = null;
  payroll.ir_scale = scale;
  payroll.seniority = (Array.isArray(p.seniority) ? p.seniority : d.payroll.seniority)
    .filter(isPlain)
    .slice(0, 12)
    .map((/** @type {any} */ s) => ({ years: Math.min(60, Math.max(0, round2(num(s.years)))), rate: Math.min(100, Math.max(0, round2(num(s.rate)))) }))
    .sort((/** @type {any} */ a, /** @type {any} */ b) => a.years - b.years);
  return {
    signatory: { name: str(i.signatory?.name ?? d.signatory.name).slice(0, 190), title: lang3(i.signatory?.title, d.signatory.title, 120) },
    place: lang3(i.place, d.place, 120),
    show_payslip_note: i.show_payslip_note === true,
    payroll,
  };
}

export async function hrSettings() {
  return sanitizeHr((await settingsAll()).biz_hr);
}

/** @param {import('pg').PoolClient | null} c @param {string} date @param {any} biz */
async function nextNumber(c, date, biz) {
  const run = (/** @type {string} */ sql, /** @type {unknown[]} */ p) => (c ? c.query(sql, p) : query(sql, p));
  const cfg = biz.numbering.hr;
  const year = Number(date.slice(0, 4)) || new Date().getFullYear();
  const yearly = cfg.reset === 'yearly' && cfg.year !== 'none';
  const r = yearly ? await run('SELECT MAX(seq) AS m FROM biz_hr_documents WHERE seq_year = $1', [year]) : await run('SELECT MAX(seq) AS m FROM biz_hr_documents', []);
  let seq = Math.max(Number(r.rows[0]?.m || 0) + 1, cfg.start);
  for (let i = 0; i < 1000; i++, seq++) {
    const number = formatNumber(cfg, year, seq);
    if (!(await run('SELECT 1 FROM biz_hr_documents WHERE number = $1', [number])).rowCount) return { number, seq, seq_year: year };
  }
  fail(409, 'duplicate_number');
}

/** @param {any} r */
const decorate = (r) => ({ ...r, data: parseJson(r.data, {}) || {} });
const label = (/** @type {any} */ r) => `${TYPE_FR[r.type] || r.type} ${r.number}${r.staff_name ? ` — ${r.staff_name}` : ''}`;

/**
 * @param {Record<string, any>} input @param {any} [existing]
 */
async function fields(input, existing) {
  const has = (/** @type {string} */ k) => Object.prototype.hasOwnProperty.call(input, k);
  const pick = (/** @type {string} */ k) => (has(k) ? input[k] : existing ? existing[k] : undefined);
  /** @type {Record<string, any>} */
  const f = {};
  f.type = HR_TYPES.includes(str(pick('type'))) ? str(pick('type')) : '';
  if (!f.type) fail(422, 'invalid_type');
  f.staff_id = intOrNull(pick('staff_id'));
  if (f.staff_id && !(await one('SELECT id FROM biz_staff WHERE id = $1', [f.staff_id]))) f.staff_id = null;
  f.lang = ['fr', 'ar', 'en'].includes(str(pick('lang'))) ? str(pick('lang')) : 'fr';
  f.date = isoDate(pick('date')) || existing?.date || today();
  const period = str(pick('period')).slice(0, 7);
  f.period = /^\d{4}-(0[1-9]|1[0-2])$/.test(period) ? period : '';
  if (f.type === 'payslip' && !f.period) f.period = f.date.slice(0, 7);
  const data = has('data') ? input.data : existing?.data;
  if (!isPlain(data)) fail(422, 'field_required', { field: 'data' });
  const json = JSON.stringify(data);
  if (json.length > 200000) fail(413, 'file_too_large');
  f.data = json;
  f.staff_name = str(data.employee?.name).trim().slice(0, 190);
  if (!f.staff_name) fail(422, 'field_required', { field: 'employee' });
  f.title = str(pick('title')).slice(0, 255) || TYPE_FR[f.type];
  const number = str(pick('number')).trim().slice(0, 60);
  if (number) f.number = number;
  return f;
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
export async function hrDocumentsRoute(req, res, me, id, action, method, q, input) {
  void req;
  const ok = (/** @type {unknown} */ data, status = 200) => sendJson(res, status, data);

  // Everything a generator page needs: letterhead (the HR role cannot read the commercial settings), scale, staff.
  if (!id && action === 'context' && method === 'GET') {
    const biz = await bizSettings();
    const { company, legal, bank, branding, print, footer } = biz;
    const staff = await rows(`SELECT * FROM biz_staff ORDER BY CASE status WHEN 'active' THEN 0 WHEN 'on_leave' THEN 1 ELSE 2 END, name ASC`);
    return ok({
      biz: { company, legal, bank, branding, print, footer, numbering: { hr: biz.numbering.hr }, contract: { representative: biz.contract.representative, representative_title: biz.contract.representative_title } },
      settings: await hrSettings(),
      defaults: HR_DEFAULTS,
      staff,
      types: HR_TYPES,
    });
  }

  if (!id && action === 'settings') {
    if (method === 'GET') return ok({ settings: await hrSettings(), defaults: HR_DEFAULTS });
    if (method === 'PUT') {
      const s = sanitizeHr(input.settings ?? input);
      await settingSet('biz_hr', s);
      await logActivity(me, 'updated', 'hr_settings', null, 'Barème de paie & signataire RH');
      return ok({ ok: true, settings: s });
    }
  }

  if (!id && action === 'next-number' && method === 'GET') return ok(await nextNumber(null, isoDate(q.date) || today(), await bizSettings()));

  // Year-to-date totals of the payslips issued before `period` (same employee, same year).
  if (!id && action === 'ytd' && method === 'GET') {
    const staffId = intOrNull(q.staff_id);
    const period = str(q.period).slice(0, 7);
    if (!staffId || !/^\d{4}-\d{2}$/.test(period)) return ok({ months: 0, totals: {} });
    const list = await rows(
      `SELECT id, period, data FROM biz_hr_documents WHERE type = 'payslip' AND staff_id = $1 AND period >= $2 AND period < $3 AND id <> $4 ORDER BY period ASC, id ASC`,
      [staffId, `${period.slice(0, 4)}-01`, period, intOrNull(q.exclude) || 0],
    );
    // One payslip per month: the latest issued wins when a month was issued twice.
    /** @type {Map<string, any>} */
    const byMonth = new Map();
    for (const r of list) byMonth.set(r.period, parseJson(r.data, {})?.result || {});
    /** @type {Record<string, number>} */
    const totals = {};
    for (const r of byMonth.values()) for (const k of ['gross', 'sbi', 'cnss', 'amo', 'ir', 'net', 'worked_days']) totals[k] = round2((totals[k] || 0) + num(r[k]));
    return ok({ months: byMonth.size, totals });
  }

  if (!id && !action && method === 'GET') {
    const where = [];
    const params = [];
    if (intOrNull(q.staff_id)) where.push(`h.staff_id = $${params.push(intOrNull(q.staff_id))}`);
    if (HR_TYPES.includes(str(q.type))) where.push(`h.type = $${params.push(str(q.type))}`);
    if (/^\d{4}$/.test(str(q.year))) where.push(`EXTRACT(YEAR FROM h.date) = $${params.push(Number(q.year))}`);
    if (/^\d{4}-\d{2}$/.test(str(q.period))) where.push(`h.period = $${params.push(str(q.period))}`);
    const s = str(q.q).trim();
    if (s) where.push(`(h.number ILIKE $${params.push(`%${s}%`)} OR h.staff_name ILIKE $${params.length} OR h.title ILIKE $${params.length})`);
    const full = str(q.full) === '1';
    const list = await rows(
      `SELECT h.id, h.type, h.staff_id, h.staff_name, h.number, h.lang, h.date, h.period, h.title, h.created_by, h.created_at, h.updated_at, u.name AS created_by_name
         ${full ? ', h.data' : ''}
       FROM biz_hr_documents h LEFT JOIN users u ON u.id = h.created_by
       ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY h.date DESC, h.id DESC LIMIT 2000`,
      params,
    );
    return ok({ items: full ? list.map(decorate) : list });
  }

  if (!id && !action && method === 'POST') {
    const f = await fields(input);
    const biz = await bizSettings();
    await ready();
    const c = await getPool().connect();
    let newId = 0;
    try {
      await c.query('BEGIN');
      if (f.number) {
        if ((await c.query('SELECT 1 FROM biz_hr_documents WHERE number = $1', [f.number])).rowCount) fail(409, 'duplicate_number');
        f.seq = Number((f.number.match(/(\d+)\D*$/) || [])[1] || 0);
        f.seq_year = Number(f.date.slice(0, 4));
      } else Object.assign(f, await nextNumber(c, f.date, biz));
      f.created_by = me?.id ?? null;
      const cols = Object.keys(f);
      const r = await c.query(`INSERT INTO biz_hr_documents (${cols.join(', ')}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING id`, cols.map((k) => f[k]));
      newId = Number(r.rows[0].id);
      await c.query('COMMIT');
    } catch (e) {
      await c.query('ROLLBACK').catch(() => {});
      if (/** @type {any} */ (e)?.code === '23505') fail(409, 'duplicate_number');
      throw e;
    } finally {
      c.release();
    }
    const row = decorate(await one('SELECT * FROM biz_hr_documents WHERE id = $1', [newId]));
    await logActivity(me, 'created', 'hr_document', newId, label(row));
    return ok({ item: { ...row, verify: await verificationFor('hr_document', row, { recent: true, userId: me?.id ?? null }) } }, 201);
  }

  if (!id) fail(404, 'not_found');
  const row = await one('SELECT h.*, u.name AS created_by_name FROM biz_hr_documents h LEFT JOIN users u ON u.id = h.created_by WHERE h.id = $1', [id]);
  if (!row) fail(404, 'not_found');
  const doc = decorate(row);

  if (!action && method === 'GET') return ok({ item: { ...doc, verify: await verificationFor('hr_document', doc, { recent: true, userId: me?.id ?? null }) } });

  if (action === 'verify') return ok({ verify: await verificationAction('hr_document', doc, method, me, { entity: 'hr_document', label: label(doc) }) });

  if (!action && (method === 'PUT' || method === 'PATCH')) {
    const f = await fields(input, doc);
    if (f.number && f.number !== doc.number) {
      if (await one('SELECT 1 FROM biz_hr_documents WHERE number = $1 AND id <> $2', [f.number, id])) fail(409, 'duplicate_number');
      f.seq = Number((f.number.match(/(\d+)\D*$/) || [])[1] || doc.seq);
    } else delete f.number;
    const cols = Object.keys(f);
    await query(`UPDATE biz_hr_documents SET ${cols.map((k, i) => `${k} = $${i + 1}`).join(', ')}, updated_at = LOCALTIMESTAMP(0) WHERE id = $${cols.length + 1}`, [...cols.map((k) => f[k]), id]);
    const full = decorate(await one('SELECT h.*, u.name AS created_by_name FROM biz_hr_documents h LEFT JOIN users u ON u.id = h.created_by WHERE h.id = $1', [id]));
    await logActivity(me, 'updated', 'hr_document', id, label(full));
    return ok({ item: { ...full, verify: await verificationFor('hr_document', full, { recent: true, userId: me?.id ?? null }) } });
  }

  if (!action && method === 'DELETE') {
    await forgetVerifications({ query }, 'hr_document', id);
    await query('DELETE FROM biz_hr_documents WHERE id = $1', [id]);
    await logActivity(me, 'deleted', 'hr_document', id, label(doc));
    return ok({ ok: true });
  }

  fail(404, 'not_found');
}
