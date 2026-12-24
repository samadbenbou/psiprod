// @ts-check
/**
 * Accounting (Comptabilité) — /api/admin/accounting/*, "accounting" section (admin, finance, accountant; see roles.js).
 *
 *   GET    overview?year=                      totals, deadlines, what is left to sort
 *   GET    entries?from=&to=&journal=&account=&party=     POST entries    PUT | DELETE entries/<id>
 *   GET    balance?from=&to=                   trial balance
 *   GET    ledger?account=&from=&to=&party=    one account, line by line
 *   GET    statements?to=                      income statement (CPC), balance sheet, fixed assets
 *   GET    vat | vat/<period>                  POST vat/<period>/declare | pay    DELETE vat/<period>
 *   GET    closings                            POST close | reopen { until }
 *   GET    settings                            PUT settings
 *   PUT    override { key, account, vat }      account or VAT of one expense or document
 *   liasse, payroll, payments, bank, vat/<period>/file: accounting-filing.js
 *
 * The books are worked out from the commercial module by accounting-engine.js; only what cannot be worked out is
 * stored: entries typed by hand, closed months, VAT returns, choices of the accountant.
 */
import { fail, sendJson, jsonBody, queryOf, str } from './http.js';
import { query, rows, one } from './db.js';
import { logActivity } from './activity.js';
import { bizSettings, computeTotals, listDocs, tx } from './business.js';
import { filingRoute, vatFile } from './accounting-filing.js';
import { ACC_DEFAULTS, CHART, JOURNALS, PENDING_ACCOUNT, SALARY_CATEGORY } from './accounting-plan.js';
import {
  AUTO, accountNames, assetsOf, balance, depreciated, derive, expenseAccount, expenseVat, monthEnd, nameOf, nextDay, r2, settle, statements, taxEstimate,
  vatDeadline, vatEntry, vatLines, vatPeriodOf, vatRange, vatReturn,
} from './accounting-engine.js';

/** @typedef {import('./accounting-engine.js').Entry} Entry */
/** @typedef {import('./accounting-plan.js').AccSettings} AccSettings */

const LOCK = 4827113;
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Casablanca' });
const ACCOUNT = /^[1-7]\d{2,9}$/;
/** @param {unknown} v */
const isoDate = (v) => {
  const s = str(v).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return '';
  const d = new Date(`${s}T00:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s ? '' : s;
};
/** @param {unknown} v */
const parse = (v, def = /** @type {any} */ (null)) => {
  if (v == null || v === '') return def;
  if (typeof v !== 'string') return v;
  try {
    return JSON.parse(v);
  } catch {
    return def;
  }
};
const isPlain = (/** @type {unknown} */ v) => !!v && typeof v === 'object' && !Array.isArray(v);
const num = (/** @type {unknown} */ v) => {
  const n = typeof v === 'number' ? v : Number.parseFloat(String(v ?? '').replace(',', '.').replace(/\s/g, ''));
  return Number.isFinite(n) ? n : 0;
};

// ------------------------------------------------------------------ settings

/** @param {any} input @returns {AccSettings} */
function shape(input) {
  const i = isPlain(input) ? input : {};
  const d = ACC_DEFAULTS;
  const account = (/** @type {unknown} */ v, /** @type {string} */ def) => (ACCOUNT.test(str(v)) ? str(v) : def);
  const group = (/** @type {any} */ v, /** @type {Record<string, string>} */ def) => Object.fromEntries(Object.entries(def).map(([k, a]) => [k, account(v?.[k], a)]));
  /** @type {Record<string, string>} */
  const categories = {};
  for (const [k, v] of Object.entries(isPlain(i.categories) ? { ...d.categories, ...i.categories } : d.categories).slice(0, 100)) if (ACCOUNT.test(str(v))) categories[k.slice(0, 80)] = str(v);
  /** @type {Record<string, number>} */
  const depreciation = {};
  for (const [k, v] of Object.entries(isPlain(i.depreciation) ? i.depreciation : d.depreciation).slice(0, 60)) if (/^2[1-4]\d{2,8}$/.test(k)) depreciation[k] = Math.min(100, Math.max(0, r2(num(v))));
  const known = new Set(CHART.map(([c]) => c));
  /** @type {{ code: string, name: string }[]} */
  const accounts = [];
  for (const a of Array.isArray(i.accounts) ? i.accounts.slice(0, 300) : []) {
    const code = str(a?.code).trim();
    const name = str(a?.name).trim().slice(0, 120);
    if (ACCOUNT.test(code) && name && !known.has(code)) {
      known.add(code);
      accounts.push({ code, name });
    }
  }
  return {
    start: isoDate(i.start) || d.start,
    closed_until: isoDate(i.closed_until),
    vat_regime: i.vat_regime === 'debit' ? 'debit' : 'encaissement',
    vat_period: i.vat_period === 'quarter' ? 'quarter' : 'month',
    vat_start: isoDate(i.vat_start) || d.vat_start,
    vat_opening_credit: Math.max(0, r2(num(i.vat_opening_credit))),
    payroll: i.payroll === true,
    bank_account: account(i.bank_account, d.bank_account),
    cash_account: account(i.cash_account, d.cash_account),
    sales: /** @type {any} */ (group(i.sales, d.sales)),
    purchases: /** @type {any} */ (group(i.purchases, d.purchases)),
    categories,
    depreciation,
    accounts,
  };
}

/** @param {{ query: (sql: string, params?: any[]) => Promise<any> }} c */
async function loadSettings(c) {
  return shape(parse((await c.query('SELECT data FROM acc_state WHERE id = 1')).rows[0]?.data, {}));
}
/** @param {{ query: (sql: string, params?: any[]) => Promise<any> }} c @param {AccSettings} cfg */
const saveSettings = (c, cfg) => c.query('INSERT INTO acc_state (id, data) VALUES (1, $1) ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data', [JSON.stringify(cfg)]);

// ------------------------------------------------------------------ books

/** Everything the engine needs. */
async function source() {
  const [docs, payments, expenses, expensePayments, slips, items, parties, overrides] = await Promise.all([
    listDocs({ where: ["d.type IN ('invoice','credit','purchase')"], lines: true, limit: 20000 }),
    rows('SELECT id, document_id, date, amount, method, reference FROM biz_payments'),
    rows('SELECT e.*, s.name AS supplier_name, s.ice AS supplier_ice, s.if_number AS supplier_if FROM biz_expenses e LEFT JOIN biz_suppliers s ON s.id = e.supplier_id'),
    rows('SELECT * FROM biz_expense_payments'),
    rows(`SELECT id, number, staff_id, staff_name, period, data FROM biz_hr_documents WHERE type = 'payslip' AND period <> '' ORDER BY id`),
    rows('SELECT id, kind FROM biz_items'),
    rows(`SELECT 'c' AS k, id, country, ice, if_number FROM biz_clients UNION ALL SELECT 's', id, country, ice, if_number FROM biz_suppliers`),
    rows('SELECT * FROM acc_overrides'),
  ]);
  const party = new Map(parties.map((p) => [`${p.k}${p.id}`, p]));
  for (const d of docs) {
    const c = party.get(`c${d.client_id}`);
    const s = party.get(`s${d.supplier_id}`);
    Object.assign(d, { client_country: c?.country, client_ice: c?.ice, client_if: c?.if_number, supplier_ice: s?.ice, supplier_if: s?.if_number });
  }
  // A payslip issued twice for the same month: the last one counts, as in the HR documents.
  const payslips = new Map(slips.map((s) => [`${s.staff_id || s.staff_name}:${s.period}`, { ...s, result: parse(s.data, {})?.result }]));
  return {
    docs, payments, expenses, expensePayments,
    payslips: [...payslips.values()],
    items: new Map(items.map((i) => [Number(i.id), i.kind])),
    overrides: new Map(overrides.map((o) => [o.key, { account: o.account, vat: o.vat }])),
    totals: (/** @type {any} */ d) => computeTotals(d.lines, d.tax_mode, d.discount_type, Number(d.discount_value)).taxes,
  };
}

/** @param {any} r @returns {Entry} */
const entryOf = (r) => ({ id: Number(r.id), key: r.src || `man:${r.id}`, journal: r.journal, date: r.date, number: r.number || undefined, ref: r.ref, label: r.label, link: r.link || undefined, lines: parse(r.lines, []), status: r.status });

/** Expense or document behind an auto entry, whose account the accountant may change. */
const overridable = (/** @type {string} */ key) => /^(exp|doc):\d+$/.test(key);

/** @param {{ query: (sql: string, params?: any[]) => Promise<any> }} [c] */
async function books(c = { query }) {
  const cfg = await loadSettings(c);
  const [src, stored] = await Promise.all([source(), c.query('SELECT * FROM acc_entries ORDER BY date, id').then((r) => r.rows.map(entryOf))]);
  const typed = stored.filter((/** @type {Entry} */ e) => !AUTO.test(e.key));
  const now = today();
  const derived = derive(src, cfg, now, typed);
  return { cfg, src, now, derived, typed, entries: settle(derived, stored, cfg.closed_until) };
}

/** @param {AccSettings} cfg */
const chartOf = (cfg) => [...accountNames(cfg)].map(([code, name]) => ({ code, name, custom: cfg.accounts.some((a) => a.code === code) })).sort((a, b) => a.code.localeCompare(b.code));

/** @param {any} input @param {AccSettings} cfg @returns {{ journal: string, date: string, ref: string, label: string, lines: string }} */
function entryFields(input, cfg) {
  const journal = JOURNALS.includes(input.journal) ? input.journal : 'OD';
  const date = isoDate(input.date);
  if (!date) fail(422, 'field_required', { field: 'date' });
  if (date < cfg.start) fail(422, 'acc_before_start');
  if (cfg.closed_until && date <= cfg.closed_until) fail(409, 'acc_closed');
  const names = accountNames(cfg);
  const lines = [];
  for (const l of Array.isArray(input.lines) ? input.lines.slice(0, 200) : []) {
    const account = str(l?.account).trim();
    const v = r2(num(l?.debit) - num(l?.credit));
    if (!account && !v) continue;
    if (!ACCOUNT.test(account) || !nameOf(names, account)) fail(422, 'acc_unknown_account', { account });
    if (v) lines.push({ account, debit: v > 0 ? v : 0, credit: v < 0 ? r2(-v) : 0 });
  }
  if (lines.length < 2) fail(422, 'acc_two_lines');
  if (r2(lines.reduce((a, l) => a + l.debit - l.credit, 0))) fail(422, 'acc_unbalanced');
  const label = str(input.label).trim().slice(0, 255);
  if (!label) fail(422, 'field_required', { field: 'label' });
  return { journal, date, ref: str(input.ref).trim().slice(0, 120), label, lines: JSON.stringify(lines) };
}

/** @param {{ query: (sql: string, params?: any[]) => Promise<any> }} c @param {Record<string, any>} f */
async function insertEntry(c, f) {
  const cols = Object.keys(f);
  return (await c.query(`INSERT INTO acc_entries (${cols.join(', ')}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING *`, cols.map((k) => f[k]))).rows[0];
}

/** One change of the books at a time: two people closing the same month would write it twice. @template T @param {(c: import('pg').PoolClient) => Promise<T>} fn */
const locked = (fn) =>
  tx(async (c) => {
    await c.query('SELECT pg_advisory_xact_lock($1)', [LOCK]);
    return fn(c);
  });

// ------------------------------------------------------------------ VAT returns

const declaredReturns = async () => (await rows('SELECT * FROM acc_vat_returns ORDER BY period')).map((r) => ({ ...r, ...parse(r.data, {}), period: r.period, due: Number(r.due), credit: Number(r.credit) }));

/** Periods from the first return to today, declared or not. @param {AccSettings} cfg @param {any[]} declared @param {string} now */
function vatPeriods(cfg, declared, now) {
  const last = declared[declared.length - 1];
  const list = declared.map((d) => d.period);
  let from = last ? nextDay(/** @type {any} */ (vatRange(last.period)).to) : cfg.vat_start;
  while (from <= now && list.length < 400) {
    const p = vatPeriodOf(from, cfg.vat_period);
    list.push(p);
    from = nextDay(/** @type {any} */ (vatRange(p)).to);
  }
  return list;
}

// ------------------------------------------------------------------ overview

/** Reminders of the tax and social calendar (financial year = calendar year). @param {AccSettings} cfg @param {string} now @param {any[]} vat */
function deadlines(cfg, now, vat) {
  const year = Number(now.slice(0, 4));
  /** @type {{ kind: string, date: string, period?: string, n?: number, amount?: number }[]} */
  const out = [];
  for (const v of vat) if (!v.declared && v.to < now) out.push({ kind: 'vat', date: v.deadline, period: v.period, amount: v.due });
  const current = vat.find((v) => !v.declared && v.to >= now);
  if (current) out.push({ kind: 'vat', date: current.deadline, period: current.period });
  for (const y of [year, year + 1]) {
    out.push({ kind: 'is_return', date: `${y}-03-31`, period: String(y - 1) });
    [`${y}-03-31`, `${y}-06-30`, `${y}-09-30`, `${y}-12-31`].forEach((date, i) => out.push({ kind: 'is_advance', date, n: i + 1 }));
  }
  if (cfg.payroll) {
    const month = now.slice(0, 7);
    const next = nextDay(monthEnd(now)).slice(0, 7);
    for (const m of [month, next]) {
      out.push({ kind: 'cnss', date: `${m}-10` });
      out.push({ kind: 'ir', date: monthEnd(`${m}-01`) });
    }
  }
  return out.filter((d) => d.date >= now || d.kind === 'vat').sort((a, b) => a.date.localeCompare(b.date)).slice(0, 6);
}

/** Expenses the accountant should look at. @param {Awaited<ReturnType<typeof books>>} b */
function toSort(b) {
  const out = [];
  for (const e of b.src.expenses) {
    if (e.date < b.cfg.start) continue;
    const vat = expenseVat(e, b.src, b.cfg);
    const account = expenseAccount(e, b.src, b.cfg);
    const issues = [];
    if (account === PENDING_ACCOUNT) issues.push('no_account');
    if (!e.attachment) issues.push('no_receipt');
    if (vat.deductible && !e.supplier_ice) issues.push('no_ice');
    if (vat.cash && vat.vat > 0 && b.src.overrides.get(`exp:${e.id}`)?.vat == null) issues.push('cash_limit');
    if (issues.length) out.push({ key: `exp:${e.id}`, id: Number(e.id), date: e.date, label: e.description || e.category || '', category: e.category, supplier_name: e.supplier_name || '', amount: vat.total, vat: vat.vat, account, issues });
  }
  return out.sort((x, y) => y.date.localeCompare(x.date));
}

/** @param {Awaited<ReturnType<typeof books>>} b */
async function vatOverview(b) {
  const declared = await declaredReturns();
  const lines = vatLines(b.src, b.cfg);
  return vatPeriods(b.cfg, declared, b.now)
    .map((p) => {
      const d = declared.find((x) => x.period === p);
      const r = d || vatReturn(lines, declared, p, b.cfg);
      const range = /** @type {{ from: string, to: string }} */ (vatRange(p));
      return {
        period: p, ...range, deadline: vatDeadline(p), declared: !!d, declared_at: d?.created_at || null, paid: !!d?.payment_id, collected: r.collected,
        deductible: r2(r.deductible_fixed + r.deductible_costs), credit_before: r.credit_before, due: r.due, credit: r.credit, count: (r.lines || []).length,
      };
    });
}

// ------------------------------------------------------------------ routes

/**
 * @param {import('node:http').IncomingMessage} req
 * @param {import('node:http').ServerResponse} res
 * @param {{ id: number, name: string, role: string }} me
 * @param {string[]} seg @param {string} method
 */
export async function accountingRoute(req, res, me, seg, method) {
  const resource = seg[2] || '';
  const arg = seg[3] || '';
  const action = seg[4] || '';
  const id = /^\d+$/.test(arg) ? Number(arg) : null;
  const q = queryOf(req);
  const input = method === 'GET' || method === 'DELETE' ? {} : await jsonBody(req);
  const ok = (/** @type {unknown} */ data, status = 200) => sendJson(res, status, data);
  const log = (/** @type {string} */ what, /** @type {string} */ label, /** @type {number | null} */ ref = null) => logActivity(me, what, 'accounting', ref, label);

  switch (resource) {
    case 'overview': {
      if (method !== 'GET') break;
      const b = await books();
      const year = /^\d{4}$/.test(str(q.year)) ? str(q.year) : b.now.slice(0, 4);
      const to = year === b.now.slice(0, 4) ? b.now : `${year}-12-31`;
      const s = statements(b.entries, to);
      const vat = await vatOverview(b);
      const bal = balance(b.entries, `${year}-01-01`, to);
      const sum = (/** @type {RegExp} */ re, sign = 1) => r2(bal.filter((r) => re.test(r.account)).reduce((a, r) => a + sign * r.closing, 0));
      const months = Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`);
      /** @param {RegExp} re @param {number} sign */
      const series = (re, sign) => {
        const v = months.map(() => 0);
        for (const e of b.entries) if (e.date.startsWith(year) && e.date <= to) for (const l of e.lines) if (re.test(l.account)) v[Number(e.date.slice(5, 7)) - 1] += sign * (l.debit - l.credit);
        return v.map(r2);
      };
      const sort = toSort(b);
      return ok({
        year, to, closed_until: b.cfg.closed_until, start: b.cfg.start,
        revenue: s.revenue, charges: r2(s.revenue - s.operating), result: s.result, before_tax: s.before_tax, tax: taxEstimate(s.before_tax, s.revenue),
        bank: sum(/^51[1-5]|^55/), cash: sum(/^516/), receivable: sum(/^342[1-4]/), payable: sum(/^441/, -1),
        series: { income: series(/^7/, -1), charges: series(/^6/, 1) },
        vat: vat.filter((v) => !v.declared).slice(0, 1)[0] || null,
        deadlines: deadlines(b.cfg, b.now, vat),
        sort: sort.filter((x) => x.date.startsWith(year)).slice(0, 200),
        sort_total: sort.length,
        names: Object.fromEntries(accountNames(b.cfg)),
      });
    }

    case 'entries': {
      if (method === 'GET' && !arg) {
        const b = await books();
        const from = isoDate(q.from);
        const to = isoDate(q.to);
        const account = str(q.account);
        const list = b.entries.filter((e) => (!from || e.date >= from) && (!to || e.date <= to) && (!str(q.journal) || e.journal === str(q.journal)) && (!account || e.lines.some((l) => l.account.startsWith(account))));
        const names = accountNames(b.cfg);
        const used = new Set(list.flatMap((e) => e.lines.map((l) => l.account)));
        return ok({
          items: list.slice(-8000).reverse().map((e) => ({ ...e, editable: overridable(e.key) && !e.correction, by_hand: e.key.startsWith('man:') })),
          total: list.length, closed_until: b.cfg.closed_until, start: b.cfg.start, names: Object.fromEntries([...used].map((c) => [c, nameOf(names, c)])), accounts: chartOf(b.cfg),
        });
      }
      if (method === 'POST' && !arg) {
        const row = await locked(async (c) => insertEntry(c, { ...entryFields(input, await loadSettings(c)), created_by: me.id }));
        await log('created', row.label, row.id);
        return ok({ item: entryOf(row) }, 201);
      }
      if (id && (method === 'PUT' || method === 'DELETE')) {
        const label = await locked(async (c) => {
          const cur = (await c.query('SELECT * FROM acc_entries WHERE id = $1 FOR UPDATE', [id])).rows[0];
          if (!cur) fail(404, 'not_found');
          if (cur.status === 'posted') fail(409, 'acc_closed');
          if (cur.src) fail(409, /^(is|state|affect):/.test(cur.src) ? 'acc_tax_entry' : 'acc_vat_entry');
          if (method === 'DELETE') await c.query('DELETE FROM acc_entries WHERE id = $1', [id]);
          else {
            const f = entryFields(input, await loadSettings(c));
            await c.query('UPDATE acc_entries SET journal = $1, date = $2, ref = $3, label = $4, lines = $5, updated_at = LOCALTIMESTAMP(0) WHERE id = $6', [f.journal, f.date, f.ref, f.label, f.lines, id]);
          }
          return cur.label;
        });
        await log(method === 'DELETE' ? 'deleted' : 'updated', label, id);
        return ok({ ok: true });
      }
      break;
    }

    case 'balance':
    case 'ledger': {
      if (method !== 'GET') break;
      const b = await books();
      const from = isoDate(q.from) || `${b.now.slice(0, 4)}-01-01`;
      const to = isoDate(q.to) || b.now;
      if (to < from) fail(422, 'acc_dates');
      const names = accountNames(b.cfg);
      if (resource === 'balance') return ok({ from, to, items: balance(b.entries, from, to).map((r) => ({ ...r, name: nameOf(names, r.account) })) });
      const account = str(q.account);
      if (!ACCOUNT.test(account)) fail(422, 'acc_unknown_account');
      const party = str(q.party);
      const reset = /^[67]/.test(account) ? `${from.slice(0, 4)}-01-01` : '';
      let opening = 0;
      const items = [];
      /** @type {Map<string, { party: string, name: string, balance: number }>} */
      const parties = new Map();
      for (const e of b.entries) {
        if (e.date > to) continue;
        for (const l of e.lines) {
          if (l.account !== account || (reset && e.date < reset)) continue;
          if (l.party) {
            const p = parties.get(l.party) || { party: l.party, name: l.party_name || '', balance: 0 };
            p.balance = r2(p.balance + l.debit - l.credit);
            parties.set(l.party, p);
          }
          if (party && l.party !== party) continue;
          if (e.date < from) opening = r2(opening + l.debit - l.credit);
          else items.push({ key: `${e.key}:${items.length}`, date: e.date, journal: e.journal, number: e.number, ref: e.ref, label: e.label, link: e.link, party_name: l.party_name || '', debit: l.debit, credit: l.credit });
        }
      }
      return ok({ account, name: nameOf(names, account), from, to, opening, items, parties: [...parties.values()].sort((x, y) => Math.abs(y.balance) - Math.abs(x.balance)) });
    }

    case 'statements': {
      if (method !== 'GET') break;
      const b = await books();
      const to = isoDate(q.to) || b.now;
      const year = Number(to.slice(0, 4));
      const s = statements(b.entries, to);
      const names = accountNames(b.cfg);
      names.set('1191', 'Résultat net de l’exercice (créditeur)');
      names.set('1199', 'Résultat net de l’exercice (débiteur)');
      const before = `${year - 1}-12-31`;
      const p = before >= b.cfg.start ? statements(b.entries, before) : null;
      const used = new Set([...Object.values(s.income), ...Object.values(s.charges), ...Object.values(s.assets), ...Object.values(s.liabilities)].flat().map((x) => x.account));
      const assets = assetsOf([...b.derived, ...b.typed], b.cfg).filter((a) => a.date <= to).map((a) => {
        const done = to === `${year}-12-31` ? depreciated(a, year) : depreciated(a, year - 1);
        return { ...a, year: r2(depreciated(a, year) - depreciated(a, year - 1)), depreciated: done, left: r2(a.value - done) };
      });
      return ok({
        ...s, start: b.cfg.start, estimate: taxEstimate(s.before_tax, s.revenue), registered: assets, names: Object.fromEntries([...used].map((c) => [c, nameOf(names, c)])),
        previous: p && { to: p.to, revenue: p.revenue, operating: p.operating, financial: p.financial, other: p.other, before_tax: p.before_tax, tax: p.tax, result: p.result, charges: r2(p.revenue - p.operating) },
      });
    }

    case 'vat': {
      if (method === 'GET' && !arg) {
        const b = await books();
        return ok({ items: (await vatOverview(b)).reverse(), regime: b.cfg.vat_regime, vat_period: b.cfg.vat_period, now: b.now });
      }
      if (!vatRange(arg)) fail(404, 'not_found');
      if (method === 'GET') {
        const b = await books();
        const declared = await declaredReturns();
        const d = declared.find((x) => x.period === arg);
        const pending = vatPeriods(b.cfg, declared, b.now).filter((p) => !declared.some((x) => x.period === p));
        if (!d && !pending.includes(arg)) fail(404, 'not_found');
        const item = d
          ? { period: d.period, .../** @type {any} */ (vatRange(d.period)), deadline: vatDeadline(d.period), lines: d.lines, rates: d.rates, collected: d.collected, deductible_fixed: d.deductible_fixed, deductible_costs: d.deductible_costs, credit_before: d.credit_before, due: d.due, credit: d.credit }
          : vatReturn(vatLines(b.src, b.cfg), declared, arg, b.cfg);
        const biz = await bizSettings();
        if (action === 'file') return ok(vatFile(item, biz.legal.if_number));
        return ok({
          item, declared: !!d, declared_at: d?.created_at || null, paid: !!d?.payment_id, can_declare: !d && pending[0] === arg && item.to < b.now, first_pending: pending[0] || null, over: item.to < b.now,
          can_cancel: !!d && !d.payment_id && declared[declared.length - 1].period === arg, company: { name: biz.company.name, ice: biz.legal.ice, if_number: biz.legal.if_number },
        });
      }
      if (method === 'POST' && action === 'declare') {
        const r = await locked(async (c) => {
          const b = await books(c);
          const declared = await declaredReturns();
          const first = vatPeriods(b.cfg, declared, b.now).find((p) => !declared.some((x) => x.period === p));
          if (first !== arg) fail(409, 'acc_vat_order');
          const v = vatReturn(vatLines(b.src, b.cfg), declared, arg, b.cfg);
          if (v.to >= b.now) fail(409, 'acc_vat_early');
          // The amounts the person had on screen: an invoice paid in the meantime must not be declared unseen.
          if (r2(num(input.due)) !== v.due || r2(num(input.credit)) !== v.credit) fail(409, 'acc_vat_changed');
          const lines = vatEntry(v);
          const date = b.cfg.closed_until >= v.to ? nextDay(b.cfg.closed_until) : v.to;
          const entry = lines.length ? await insertEntry(c, { journal: 'OD', date, ref: `TVA ${arg}`, label: `Déclaration de TVA ${arg}`, src: `vat:${arg}`, link: `/admin/accounting/vat/${arg}`, lines: JSON.stringify(lines), created_by: me.id }) : null;
          await c.query('INSERT INTO acc_vat_returns (period, data, due, credit, entry_id, created_by) VALUES ($1,$2,$3,$4,$5,$6)', [arg, JSON.stringify(v), v.due, v.credit, entry?.id ?? null, me.id]);
          return v;
        });
        await log('sent', `Déclaration de TVA ${arg}`);
        return ok({ ok: true, due: r.due, credit: r.credit });
      }
      if (method === 'POST' && action === 'pay') {
        await locked(async (c) => {
          const cfg = await loadSettings(c);
          const d = (await c.query('SELECT * FROM acc_vat_returns WHERE period = $1 FOR UPDATE', [arg])).rows[0];
          if (!d) fail(404, 'not_found');
          if (d.payment_id || !(Number(d.due) > 0)) fail(409, 'acc_vat_paid');
          const date = isoDate(input.date) || today();
          if (cfg.closed_until && date <= cfg.closed_until) fail(409, 'acc_closed');
          const entry = await insertEntry(c, {
            journal: 'BQ', date, ref: `TVA ${arg}`, label: `Paiement de la TVA ${arg}`, src: `vatpay:${arg}`, link: `/admin/accounting/vat/${arg}`,
            lines: JSON.stringify([{ account: '4456', debit: Number(d.due), credit: 0 }, { account: cfg.bank_account, debit: 0, credit: Number(d.due) }]), created_by: me.id,
          });
          await c.query('UPDATE acc_vat_returns SET payment_id = $1 WHERE id = $2', [entry.id, d.id]);
        });
        await log('paid', `TVA ${arg}`);
        return ok({ ok: true });
      }
      if (method === 'DELETE' && !action) {
        await locked(async (c) => {
          const last = (await c.query('SELECT * FROM acc_vat_returns ORDER BY period DESC LIMIT 1')).rows[0];
          if (!last || last.period !== arg) fail(409, 'acc_vat_last');
          const linked = [last.entry_id, last.payment_id].filter(Boolean);
          if ((await c.query(`SELECT 1 FROM acc_entries WHERE id = ANY($1) AND status = 'posted'`, [linked])).rowCount) fail(409, 'acc_closed');
          await c.query('DELETE FROM acc_entries WHERE id = ANY($1)', [linked]);
          await c.query('DELETE FROM acc_vat_returns WHERE id = $1', [last.id]);
        });
        await log('deleted', `Déclaration de TVA ${arg}`);
        return ok({ ok: true });
      }
      break;
    }

    case 'closings': {
      if (method !== 'GET') break;
      const b = await books();
      const months = [];
      for (let m = b.cfg.start; m <= b.now && months.length < 400; m = nextDay(monthEnd(m))) {
        const end = monthEnd(m);
        const list = b.entries.filter((e) => e.date >= m && e.date <= end);
        months.push({ month: end.slice(0, 7), end, count: list.length, pending: list.filter((e) => e.pending && !e.number).length, closed: end <= b.cfg.closed_until, over: end < b.now });
      }
      return ok({ items: months.reverse(), closed_until: b.cfg.closed_until, can_reopen: me.role === 'admin' });
    }

    case 'close': {
      if (method !== 'POST') break;
      const until = isoDate(input.until);
      if (!until || monthEnd(until) !== until) fail(422, 'acc_dates');
      const n = await locked(async (c) => {
        const b = await books(c);
        if (until >= b.now) fail(409, 'acc_month_open');
        if (until <= b.cfg.closed_until || until < b.cfg.start) fail(409, 'acc_closed');
        const list = b.entries.filter((e) => e.date <= until && e.status !== 'posted');
        /** @type {Map<string, number>} */
        const next = new Map();
        for (const e of list) {
          const prefix = `${e.journal}-${e.date.slice(0, 4)}-`;
          if (!next.has(prefix)) next.set(prefix, Number((await c.query(`SELECT COALESCE(MAX(CAST(SUBSTRING(number FROM '[0-9]+$') AS INT)), 0) AS n FROM acc_entries WHERE number LIKE $1`, [`${prefix}%`])).rows[0].n));
          const seq = /** @type {number} */ (next.get(prefix)) + 1;
          next.set(prefix, seq);
          const number = `${prefix}${String(seq).padStart(4, '0')}`;
          if (e.id) await c.query(`UPDATE acc_entries SET status = 'posted', number = $1, updated_at = LOCALTIMESTAMP(0) WHERE id = $2`, [number, e.id]);
          else await insertEntry(c, { journal: e.journal, date: e.date, number, ref: e.ref.slice(0, 120), label: e.label.slice(0, 255), src: e.key.slice(0, 80), link: (e.link || '').slice(0, 255), lines: JSON.stringify(e.lines), status: 'posted', created_by: me.id });
        }
        await saveSettings(c, { ...b.cfg, closed_until: until });
        return list.length;
      });
      await log('validated', `Clôture jusqu’au ${until.split('-').reverse().join('/')}`);
      return ok({ ok: true, entries: n });
    }

    // Only an administrator: the closed entries of these months are taken back and lose their numbers.
    case 'reopen': {
      if (method !== 'POST') break;
      if (me.role !== 'admin') fail(403, 'forbidden');
      const from = isoDate(input.from);
      if (!from || !from.endsWith('-01')) fail(422, 'acc_dates');
      await locked(async (c) => {
        const cfg = await loadSettings(c);
        if (!cfg.closed_until || from > cfg.closed_until) fail(409, 'acc_month_open');
        await c.query(`DELETE FROM acc_entries WHERE status = 'posted' AND date >= $1 AND src ~ '^(doc|pay|exp|expay|slip|dep):'`, [from]);
        await c.query(`UPDATE acc_entries SET status = 'draft', number = NULL WHERE status = 'posted' AND date >= $1`, [from]);
        const until = new Date(Date.parse(`${from}T00:00:00Z`) - 86400000).toISOString().slice(0, 10);
        await saveSettings(c, { ...cfg, closed_until: until < cfg.start ? '' : until });
      });
      await log('updated', `Réouverture à partir du ${from.split('-').reverse().join('/')}`);
      return ok({ ok: true });
    }

    case 'settings': {
      if (method === 'GET') {
        const cfg = await loadSettings({ query });
        const biz = await bizSettings();
        const used = (await rows(`SELECT DISTINCT category FROM biz_expenses WHERE category <> ''`)).map((r) => r.category);
        const returns = Number((await one('SELECT COUNT(*) AS n FROM acc_vat_returns'))?.n || 0);
        return ok({ settings: cfg, accounts: chartOf(cfg), categories: [...new Set([...biz.expense_categories, ...used])], salary_category: SALARY_CATEGORY, pending_account: PENDING_ACCOUNT, locked: { start: !!cfg.closed_until, vat: returns > 0 } });
      }
      if (method === 'PUT') {
        const cfg = await locked(async (c) => {
          const cur = await loadSettings(c);
          const next = shape({ ...input.settings, closed_until: cur.closed_until });
          // These dates frame what is already closed or declared.
          if (cur.closed_until) next.start = cur.start;
          if ((await c.query('SELECT 1 FROM acc_vat_returns LIMIT 1')).rowCount) for (const k of /** @type {const} */ (['vat_start', 'vat_opening_credit', 'vat_regime'])) /** @type {any} */ (next)[k] = cur[k];
          if (next.vat_start < next.start) next.vat_start = next.start;
          next.start = `${next.start.slice(0, 7)}-01`;
          next.vat_start = /** @type {any} */ (vatRange(vatPeriodOf(next.vat_start, next.vat_period))).from;
          const names = accountNames(next);
          for (const a of [next.bank_account, next.cash_account, ...Object.values(next.sales), ...Object.values(next.purchases), ...Object.values(next.categories)]) if (!nameOf(names, a)) fail(422, 'acc_unknown_account', { account: a });
          await saveSettings(c, next);
          return next;
        });
        await log('updated', 'Réglages comptables');
        return ok({ ok: true, settings: cfg, accounts: chartOf(cfg) });
      }
      break;
    }

    case 'override': {
      if (method !== 'PUT') break;
      const key = str(input.key);
      if (!overridable(key)) fail(422, 'not_found');
      const cfg = await loadSettings({ query });
      const cur = await one('SELECT * FROM acc_overrides WHERE "key" = $1', [key]);
      const account = 'account' in input ? str(input.account).trim() : cur?.account || '';
      const vat = 'vat' in input ? (typeof input.vat === 'boolean' ? input.vat : null) : cur?.vat ?? null;
      if (account && (!ACCOUNT.test(account) || !nameOf(accountNames(cfg), account))) fail(422, 'acc_unknown_account', { account });
      if (!account && vat === null) await query('DELETE FROM acc_overrides WHERE "key" = $1', [key]);
      else await query('INSERT INTO acc_overrides ("key", account, vat) VALUES ($1,$2,$3) ON CONFLICT ("key") DO UPDATE SET account = EXCLUDED.account, vat = EXCLUDED.vat, updated_at = LOCALTIMESTAMP(0)', [key, account, vat]);
      await log('updated', `Compte ${account || 'par défaut'} — ${key.replace('exp:', 'dépense ').replace('doc:', 'document ')}`);
      return ok({ ok: true });
    }
    case 'liasse':
    case 'payroll':
    case 'payments':
    case 'bank':
      return filingRoute({ res, me, resource, arg, action, method, q, input, books, locked, insertEntry, loadSettings, log, today });
  }
  fail(404, 'not_found');
}
