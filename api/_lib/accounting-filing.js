// @ts-check
/**
 * Declarations and year end — part of /api/admin/accounting/* (accounting.js hands these over).
 *
 *   GET liasse/<year>            tax package, tax result and corporate tax        PUT liasse/<year>   what only the accountant knows
 *   GET liasse/<year>/xlsx|pdf   POST liasse/<year>/tax   book the corporate tax  DELETE liasse/<year>/tax
 *   GET payroll/<month>          payslips, CNSS and income tax of a month         POST payroll/<month>/bds { file }   statement for Damancom
 *   GET liasse/<year>/accounts|minutes   accounts and minutes to file at the court     POST|DELETE liasse/<year>/approval   book the allocation of the result
 *   GET payroll/<year>           yearly salary statement (9421)                   GET payroll/<year>/xlsx
 *   POST payments                payment to the CNSS or the tax office            DELETE payments/<id>
 *   GET bank/<month>             bank reconciliation                              PUT bank/<month> { balance, keys }
 *
 * Files travel in JSON as base64, so that the mobile app can save them too.
 */
import { fail, sendJson, str } from './http.js';
import { query, rows } from './db.js';
import { bizSettings } from './business.js';
import { hrSettings } from './hr-documents.js';
import { SALARY_CATEGORY } from './accounting-plan.js';
import { assetsOf, monthEnd, nextDay, r2 } from './accounting-engine.js';
import { liasse, yearData } from './accounting-liasse.js';
import { bdsFile, minutes, pdf, readPreset, vatXml, xlsx, zip } from './accounting-files.js';

/** @typedef {import('./accounting-engine.js').Entry} Entry */
/**
 * @typedef {{ res: import('node:http').ServerResponse, me: { id: number, name: string, role: string }, resource: string, arg: string, action: string, method: string,
 *   q: Record<string, any>, input: Record<string, any>, books: (c?: any) => Promise<any>, locked: <T>(fn: (c: import('pg').PoolClient) => Promise<T>) => Promise<T>,
 *   insertEntry: (c: any, f: Record<string, any>) => Promise<any>, loadSettings: (c: any) => Promise<any>, log: (what: string, label: string, ref?: number | null) => Promise<unknown>, today: () => string }} Ctx
 */

const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const file = (/** @type {string} */ name, /** @type {string} */ mime, /** @type {Buffer} */ data) => ({ name, mime, data: data.toString('base64') });
const num = (/** @type {unknown} */ v) => {
  const n = Number(String(v ?? '').replace(',', '.').replace(/\s/g, ''));
  return Number.isFinite(n) ? r2(n) : 0;
};
const isDate = (/** @type {unknown} */ v) => /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(str(v)) && new Date(`${str(v)}T00:00:00Z`).toISOString().slice(0, 10) === str(v);
const parse = (/** @type {unknown} */ v) => {
  try {
    return typeof v === 'string' ? JSON.parse(v) : v || {};
  } catch {
    return {};
  }
};
const YEAR = /^20\d{2}$/;
const MONTH = /^20\d{2}-(0[1-9]|1[0-2])$/;

const stored = async (/** @type {string} */ kind, /** @type {string} */ period) => parse((await rows('SELECT data FROM acc_filings WHERE kind = $1 AND period = $2', [kind, period]))[0]?.data);
const store = (/** @type {any} */ c, /** @type {string} */ kind, /** @type {string} */ period, /** @type {unknown} */ data) =>
  c.query('INSERT INTO acc_filings (kind, period, data) VALUES ($1,$2,$3) ON CONFLICT (kind, period) DO UPDATE SET data = EXCLUDED.data, updated_at = LOCALTIMESTAMP(0)', [kind, period, JSON.stringify(data)]);

/** Deduction statement of a VAT return for SIMPL-TVA. @param {any} item @param {string} ifNumber */
export function vatFile(item, ifNumber) {
  const x = vatXml(item, ifNumber);
  const name = `releve-deductions-${item.period}`;
  return { count: x.count, issues: x.issues, blocked: x.blocked, file: x.blocked || !x.count ? null : file(`${name}.zip`, 'application/zip', zip([{ name: `${name}.xml`, data: x.xml }])) };
}

// ------------------------------------------------------------------ salaries

/** Amounts of a payslip, as computed when it was issued. @param {any} s */
function slipOf(s) {
  const d = parse(s.data);
  const r = d.result || {};
  const e = d.employee || {};
  const n = (/** @type {string} */ k) => num(r[k]);
  return {
    id: Number(s.id), number: s.number, staff_id: s.staff_id ? Number(s.staff_id) : null, name: s.staff_name, period: s.period, cin: str(e.cin), cnss_number: str(e.cnss_number), matricule: str(e.matricule), address: [e.address, e.city].filter(Boolean).join(', '), family_status: str(e.family_status),
    days: Math.min(26, Math.round(n('worked_days'))), gross: n('gross'), sbi: n('sbi'), exempt: n('nontaxable_items'), cnss_base: n('cnss_base'), cnss: n('cnss'), amo: n('amo'), cimr: n('cimr'), fp: n('fp'), sni: n('sni'), ir: n('ir'), dependants: n('family_count'), net: n('net_to_pay'),
    employer: num(r.employer?.total), employer_cnss: num(r.employer?.cnss), employer_family: num(r.employer?.family_allowance), employer_training: num(r.employer?.training_tax), employer_amo: num(r.employer?.amo),
  };
}
/** @param {any[]} payslips @param {string} prefix month or year */
const slipsOf = (payslips, prefix) => payslips.filter((s) => s.period.startsWith(prefix)).map(slipOf).sort((a, b) => a.name.localeCompare(b.name) || a.period.localeCompare(b.period));
const sum = (/** @type {any[]} */ list, /** @type {string} */ k) => r2(list.reduce((a, x) => a + (Number(x[k]) || 0), 0));

const paymentsOf = (/** @type {string[]} */ kinds, /** @type {string} */ period) =>
  rows('SELECT id, kind, period, date, amount, penalty, reference FROM acc_state_payments WHERE kind = ANY($1) AND period LIKE $2 ORDER BY date, id', [kinds, `${period}%`]).then((l) => l.map((p) => ({ ...p, id: Number(p.id), amount: Number(p.amount), penalty: Number(p.penalty) })));

/** Yearly statement of salaries (état 9421): one line per employee. @param {ReturnType<typeof slipOf>[]} slips */
function yearly(slips) {
  /** @type {Map<string, ReturnType<typeof slipOf>[]>} */
  const by = new Map();
  for (const s of slips) {
    const k = String(s.staff_id || s.name);
    by.set(k, [...(by.get(k) || []), s]);
  }
  return [...by.values()].map((list) => {
    const last = list[list.length - 1];
    const t = Object.fromEntries(['gross', 'exempt', 'sbi', 'fp', 'cnss', 'amo', 'cimr', 'sni', 'ir'].map((k) => [k, sum(list, k)]));
    return {
      ...t, name: last.name, cin: last.cin, cnss_number: last.cnss_number, matricule: last.matricule, address: last.address, family_status: last.family_status, dependants: last.dependants, months: list.length,
      // Days of the period, a full month counting 30.
      days: Math.round((sum(list, 'days') * 30) / 26), contributions: r2(t.cnss + t.amo + t.cimr), deductions: r2(t.cnss + t.amo + t.cimr + t.fp),
    };
  });
}
const FAMILY = /** @type {Record<string, string>} */ ({ single: 'C', married: 'M', divorced: 'D', widowed: 'V' });

/** @param {ReturnType<typeof yearly>} staff @param {any[]} payments @param {string} year @returns {import('./accounting-liasse.js').Table[]} */
const yearlyTables = (staff, payments, year) => [
  {
    id: '9421', no: '9421', title: `Traitements et salaires ${year}`,
    cols: ['CIN', 'N° CNSS', 'Matricule', 'Adresse', 'Situation', 'Personnes à charge', 'Période (jours)', 'Brut total', 'Éléments exonérés', 'Revenu brut imposable', 'Frais professionnels', 'Cotisations', 'Total des déductions', 'Revenu net imposable', 'IR prélevé'],
    rows: [
      ...staff.map((s) => /** @type {any} */ ({ label: s.name, v: [s.cin, s.cnss_number, s.matricule, s.address, FAMILY[s.family_status] || '', s.dependants, s.days, s.gross, s.exempt, s.sbi, s.fp, s.contributions, s.deductions, s.sni, s.ir] })),
      { label: 'TOTAL', k: 'total', v: [null, null, null, null, null, null, null, ...['gross', 'exempt', 'sbi', 'fp', 'contributions', 'deductions', 'sni', 'ir'].map((k) => sum(staff, k))] },
    ],
  },
  { id: 'versements', no: 'Versements', title: `Versements de l’IR ${year}`, cols: ['Date', 'Principal', 'Pénalités et majorations', 'Quittance'], rows: payments.map((p) => ({ label: p.period.split('-').reverse().join('/'), v: [p.date.split('-').reverse().join('/'), p.amount, p.penalty, p.reference] })) },
];

// ------------------------------------------------------------------ routes

/** How the profit is shared out. @param {{ available: number, legal: number }} a @param {{ reserve: number | null, dividends: number }} m */
function allocation(a, m) {
  const profit = Math.max(0, a.available);
  const reserve = Math.min(profit, m.reserve ?? a.legal);
  const dividends = Math.min(r2(profit - reserve), m.dividends);
  return { reserve, dividends, kept: r2(a.available - reserve - dividends) };
}

/** Payments to the state: account they settle. */
const SETTLES = /** @type {Record<string, { account: string, label: string }>} */ ({
  cnss: { account: '4441', label: 'CNSS' },
  ir: { account: '44525', label: 'IR sur salaires' },
  is_advance: { account: '3453', label: 'Acompte d’IS' },
  is: { account: '4453', label: 'Solde de l’IS' },
});

/** @param {Ctx} x */
export async function filingRoute({ res, resource, arg, action, method, input, books, locked, insertEntry, loadSettings, log, me, today }) {
  const ok = (/** @type {unknown} */ data, status = 200) => sendJson(res, status, data);

  if (resource === 'liasse' && YEAR.test(arg)) {
    const b = await books();
    const first = b.cfg.start.slice(0, 4);
    if (arg < first || arg > b.now.slice(0, 4)) fail(404, 'not_found');
    const range = { from: `${arg}-01-01`, to: `${arg}-12-31` };
    const over = range.to < b.now;
    if (!over) range.to = b.now;
    const build = (/** @type {any} */ data) => liasse(b.entries, range, b.cfg.start, data, assetsOf([...b.derived, ...b.typed], b.cfg));

    if (method === 'PUT' && !action) {
      const data = yearData(input.data);
      await store({ query }, 'liasse', arg, data);
      await log('updated', `Liasse fiscale ${arg}`);
      return ok({ data, ...build(data) });
    }
    const data = yearData(await stored('liasse', arg));
    if (method === 'GET') {
      const l = build(data);
      if (!action) {
        const cash = b.src.expenses.filter((/** @type {any} */ e) => e.date.startsWith(arg) && e.payment_method === 'cash' && Number(e.amount) * (Number(e.fx_rate) || 1) >= 5000);
        return ok({
          ...l, split: allocation(l.approval, data.meeting), allocated: b.entries.some((/** @type {Entry} */ e) => e.key === `affect:${arg}`), year: arg, ...range, over, first, now: b.now, data, closed: b.cfg.closed_until >= range.to, payments: await paymentsOf(['is', 'is_advance'], arg),
          hints: { cash: r2(cash.reduce((/** @type {number} */ a, /** @type {any} */ e) => a + Number(e.amount) * (Number(e.fx_rate) || 1), 0)), pending: b.entries.filter((/** @type {Entry} */ e) => e.pending && e.date >= range.from && e.date <= range.to && !e.correction).length },
        });
      }
      const biz = await bizSettings();
      if (action === 'minutes') {
        if (!over) fail(409, 'acc_year_open');
        return ok({ file: file(`proces-verbal-${arg}.docx`, DOCX, minutes({ year: arg, biz, data, approval: l.approval, split: allocation(l.approval, data.meeting) })) });
      }
      const info = { name: biz.company.name, ids: [biz.legal.if_number && `IF ${biz.legal.if_number}`, biz.legal.ice && `ICE ${biz.legal.ice}`, biz.legal.rc && `RC ${biz.legal.rc}`, biz.legal.tp && `TP ${biz.legal.tp}`].filter(Boolean).join('   '), period: `du ${range.from.split('-').reverse().join('/')} au ${range.to.split('-').reverse().join('/')}${over ? '' : ' (provisoire)'}` };
      if (action === 'xlsx') return ok({ file: file(`liasse-${arg}.xlsx`, XLSX, xlsx(l.tables, `${info.name}   ${info.ids}   Exercice ${info.period}`)) });
      if (action === 'accounts') return ok({ file: file(`etats-de-synthese-${arg}.pdf`, 'application/pdf', await pdf(l.tables.filter((t) => ['actif', 'passif', 'cpc', 'esg'].includes(t.id)), info, 'États de synthèse')) });
      if (action === 'pdf') return ok({ file: file(`liasse-${arg}.pdf`, 'application/pdf', await pdf(l.tables, info)) });
    }
    if (action === 'approval' && (method === 'POST' || method === 'DELETE')) {
      const key = `affect:${arg}`;
      await locked(async (c) => {
        const cur = (await c.query('SELECT id, status FROM acc_entries WHERE src = $1', [key])).rows[0];
        if (cur?.status === 'posted') fail(409, 'acc_closed');
        if (cur) await c.query('DELETE FROM acc_entries WHERE id = $1', [cur.id]);
        if (method === 'DELETE') return;
        const { date } = data.meeting;
        if (!over || !isDate(date) || date <= range.to || date > b.now) fail(422, 'acc_meeting_date');
        const cfg = await loadSettings(c);
        if (cfg.closed_until && date <= cfg.closed_until) fail(409, 'acc_closed');
        const fresh = await books(c);
        const split = allocation(liasse(fresh.entries, range, cfg.start, data, []).approval, data.meeting);
        const used = r2(split.reserve + split.dividends);
        if (!used) fail(409, 'acc_no_allocation');
        const lines = [{ account: '1161', debit: used, credit: 0 }, { account: '1140', debit: 0, credit: split.reserve }, { account: '4465', debit: 0, credit: split.dividends }].filter((l) => l.debit || l.credit);
        await insertEntry(c, { journal: 'OD', date, ref: `AG ${arg}`, label: `Affectation du résultat ${arg}`, src: key, link: `/admin/accounting/liasse?year=${arg}`, lines: JSON.stringify(lines), created_by: me.id });
      });
      await log(method === 'DELETE' ? 'deleted' : 'created', `Affectation du résultat ${arg}`);
      return ok({ ok: true });
    }
    if (action === 'tax' && (method === 'POST' || method === 'DELETE')) {
      const key = `is:${arg}`;
      const due = await locked(async (c) => {
        const cur = (await c.query('SELECT id, status FROM acc_entries WHERE src = $1', [key])).rows[0];
        if (cur?.status === 'posted') fail(409, 'acc_closed');
        if (cur) await c.query('DELETE FROM acc_entries WHERE id = $1', [cur.id]);
        if (method === 'DELETE') return 0;
        if (!over) fail(409, 'acc_year_open');
        const cfg = await loadSettings(c);
        if (cfg.closed_until >= range.to) fail(409, 'acc_closed');
        const fresh = await books(c);
        const t = liasse(fresh.entries, range, cfg.start, data, []).tax;
        // The amount the person had on screen.
        if (num(input.due) !== t.due) fail(409, 'acc_vat_changed');
        if (!t.due) fail(409, 'acc_no_tax');
        const advance = Math.min(t.due, Math.max(0, t.advances));
        const lines = [{ account: t.is >= t.minimum ? '6701' : '6705', debit: t.due, credit: 0 }, { account: '3453', debit: 0, credit: advance }, { account: '4453', debit: 0, credit: r2(t.due - advance) }].filter((l) => l.debit || l.credit);
        await insertEntry(c, { journal: 'OD', date: range.to, ref: `IS ${arg}`, label: `Impôt sur les sociétés ${arg}`, src: key, link: `/admin/accounting/liasse?year=${arg}`, lines: JSON.stringify(lines), created_by: me.id });
        return t.due;
      });
      await log(method === 'DELETE' ? 'deleted' : 'created', `Impôt sur les sociétés ${arg}`);
      return ok({ ok: true, due });
    }
  }

  if (resource === 'payroll' && MONTH.test(arg)) {
    const b = await books();
    const slips = slipsOf(b.src.payslips, arg);
    if (method === 'GET' && !action) {
      const end = monthEnd(`${arg}-01`);
      const staff = await rows(`SELECT id, name, base_salary, contract, start_date, end_date, cin, cnss_number FROM biz_staff WHERE status IN ('active','on_leave') AND COALESCE(base_salary, 0) > 0 ORDER BY name`);
      const missing = staff.filter((s) => (!s.start_date || s.start_date <= end) && (!s.end_date || s.end_date >= `${arg}-01`) && !slips.some((x) => x.staff_id === Number(s.id))).map((s) => ({ id: Number(s.id), name: s.name }));
      const after = nextDay(end);
      const biz = await bizSettings();
      return ok({
        month: arg, slips, missing, booked: b.cfg.payroll, category: SALARY_CATEGORY, company_cnss: biz.legal.cnss, scale: (await hrSettings()).payroll,
        totals: Object.fromEntries(['gross', 'sbi', 'cnss_base', 'cnss', 'amo', 'cimr', 'ir', 'net', 'employer', 'employer_cnss', 'employer_family', 'employer_training', 'employer_amo'].map((k) => [k, sum(slips, k)])),
        cnss: { due: r2(sum(slips, 'cnss') + sum(slips, 'amo') + sum(slips, 'employer')), deadline: `${after.slice(0, 7)}-10` },
        ir: { due: sum(slips, 'ir'), deadline: monthEnd(after) },
        payments: await paymentsOf(['cnss', 'ir'], arg),
      });
    }
    if (method === 'POST' && action === 'bds') {
      const preset = readPreset(str(input.file).slice(0, 3e6));
      if (!preset || !/^\d{7}$/.test(preset.company)) fail(422, 'acc_bds_file');
      if (preset.period !== arg) fail(422, 'acc_bds_month', { period: preset.period });
      const own = (await bizSettings()).legal.cnss.replace(/\D/g, '');
      if (own && own.padStart(7, '0') !== preset.company) fail(422, 'acc_bds_company');
      const bad = slips.filter((s) => s.cnss_number.replace(/\D/g, '').length !== 9).map((s) => s.name);
      if (bad.length) fail(422, 'acc_bds_numbers', { names: bad });
      const f = bdsFile(preset, slips.map((s) => ({ number: s.cnss_number, name: s.name, cin: s.cin, days: s.days, gross: s.sbi, capped: s.cnss_base })));
      await log('exported', `Déclaration CNSS ${arg}`);
      return ok({ file: file(f.name, 'text/plain', f.data), entrants: f.entrants, leavers: f.leavers, declared: slips.length });
    }
  }

  if (resource === 'payroll' && YEAR.test(arg) && method === 'GET') {
    const b = await books();
    const slips = slipsOf(b.src.payslips, arg);
    const staff = yearly(slips);
    const payments = await paymentsOf(['ir'], arg);
    if (action === 'xlsx') return ok({ file: file(`etat-9421-${arg}.xlsx`, XLSX, xlsx(yearlyTables(staff, payments, arg), (await bizSettings()).company.name)) });
    if (!action) {
      const months = Array.from({ length: 12 }, (_, i) => `${arg}-${String(i + 1).padStart(2, '0')}`).map((m) => ({ month: m, count: slips.filter((s) => s.period === m).length, ir: sum(slips.filter((s) => s.period === m), 'ir'), paid: sum(payments.filter((p) => p.period === m), 'amount') }));
      return ok({ year: arg, staff, months, payments, totals: Object.fromEntries(['gross', 'exempt', 'sbi', 'fp', 'contributions', 'sni', 'ir'].map((k) => [k, sum(staff, k)])), deadline: monthEnd(`${Number(arg) + 1}-02-01`) });
    }
  }

  if (resource === 'payments') {
    if (method === 'POST' && !arg) {
      const kind = str(input.kind);
      const period = str(input.period);
      const s = Object.hasOwn(SETTLES, kind) ? SETTLES[kind] : null;
      if (!s || !(kind === 'cnss' || kind === 'ir' ? MONTH : YEAR).test(period)) fail(422, 'not_found');
      const date = str(input.date);
      if (!isDate(date)) fail(422, 'field_required', { field: 'date' });
      const amount = num(input.amount);
      const penalty = Math.max(0, num(input.penalty));
      if (!(amount > 0)) fail(422, 'field_required', { field: 'amount' });
      if (date > today()) fail(422, 'acc_dates');
      await locked(async (c) => {
        const cfg = await loadSettings(c);
        // Salaries booked from the expenses: no debt to settle here, the payment is an expense like the others.
        if ((kind === 'cnss' || kind === 'ir') && !cfg.payroll) fail(409, 'acc_payroll_off');
        if (cfg.closed_until && date <= cfg.closed_until) fail(409, 'acc_closed');
        if (date < cfg.start) fail(422, 'acc_before_start');
        const row = (await c.query('INSERT INTO acc_state_payments (kind, period, date, amount, penalty, reference, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id', [kind, period, date, amount, penalty, str(input.reference).trim().slice(0, 80), me.id])).rows[0];
        const lines = [{ account: s.account, debit: amount, credit: 0 }, ...(penalty ? [{ account: '6583', debit: penalty, credit: 0 }] : []), { account: cfg.bank_account, debit: 0, credit: r2(amount + penalty) }];
        const e = await insertEntry(c, { journal: 'BQ', date, ref: str(input.reference).trim().slice(0, 80) || `${s.label} ${period}`, label: `${s.label} ${period}`, src: `state:${row.id}`, link: kind === 'is' || kind === 'is_advance' ? `/admin/accounting/liasse?year=${period}` : `/admin/accounting/payroll?month=${period}`, lines: JSON.stringify(lines), created_by: me.id });
        await c.query('UPDATE acc_state_payments SET entry_id = $1 WHERE id = $2', [e.id, row.id]);
      });
      await log('paid', `${s.label} ${period}`);
      return ok({ ok: true }, 201);
    }
    if (method === 'DELETE' && /^\d+$/.test(arg)) {
      const label = await locked(async (c) => {
        const p = (await c.query('SELECT p.*, e.status FROM acc_state_payments p LEFT JOIN acc_entries e ON e.id = p.entry_id WHERE p.id = $1', [Number(arg)])).rows[0];
        if (!p) fail(404, 'not_found');
        if (p.status === 'posted') fail(409, 'acc_closed');
        await c.query('DELETE FROM acc_entries WHERE id = $1', [p.entry_id]);
        await c.query('DELETE FROM acc_state_payments WHERE id = $1', [p.id]);
        return `${SETTLES[p.kind]?.label || p.kind} ${p.period}`;
      });
      await log('deleted', label);
      return ok({ ok: true });
    }
  }

  if (resource === 'bank' && MONTH.test(arg) && (method === 'GET' || method === 'PUT')) {
    const b = await books();
    if (arg < b.cfg.start.slice(0, 7) || arg > b.now.slice(0, 7)) fail(404, 'not_found');
    const end = monthEnd(`${arg}-01`);
    // One line per movement of the bank account. A correction shares the key of the entry it corrects.
    const seen = new Map();
    const all = b.entries.filter((/** @type {Entry} */ e) => e.date <= end).flatMap((/** @type {Entry} */ e) => {
      const v = r2(e.lines.filter((l) => l.account === b.cfg.bank_account).reduce((a, l) => a + l.debit - l.credit, 0));
      if (!v) return [];
      const n = seen.get(e.key) || 0;
      seen.set(e.key, n + 1);
      return [{ key: n ? `${e.key}#${n}` : e.key, date: e.date, label: e.label, ref: e.ref, link: e.link, amount: v, opening: e.journal === 'AN' }];
    });
    const saved = (await rows(`SELECT period, data FROM acc_filings WHERE kind = 'bank'`)).map((r) => ({ period: r.period, ...parse(r.data) }));
    const marked = (/** @type {(period: string) => boolean} */ f) => new Set(saved.filter((x) => f(x.period)).flatMap((x) => x.keys || []));
    const before = marked((p) => p < arg);
    // Found on a later statement: still missing from the bank at the end of this month.
    const later = marked((p) => p > arg);
    const open = all.filter((/** @type {any} */ l) => !l.opening && !before.has(l.key)).map((/** @type {any} */ l) => ({ ...l, later: later.has(l.key) }));
    if (method === 'PUT') {
      const allowed = new Set(open.filter((/** @type {any} */ l) => !l.later).map((/** @type {any} */ l) => l.key));
      const keys = (Array.isArray(input.keys) ? input.keys : []).map(String).filter((k) => allowed.has(k)).slice(0, 5000);
      await store({ query }, 'bank', arg, { balance: num(input.balance), keys });
      await log('updated', `Rapprochement bancaire ${arg}`);
      return ok({ ok: true });
    }
    const mine = saved.find((s) => s.period === arg);
    return ok({ month: arg, first: b.cfg.start.slice(0, 7), now: b.now, account: b.cfg.bank_account, book: r2(all.reduce((/** @type {number} */ a, /** @type {any} */ l) => a + l.amount, 0)), saved: !!mine, balance: mine ? mine.balance : null, keys: mine?.keys || [], items: open });
  }

  fail(404, 'not_found');
}
