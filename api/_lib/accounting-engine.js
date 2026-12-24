// @ts-check
/**
 * Accounting engine: pure functions, no database.
 *
 * Nobody types the entries of an invoice, an expense or a payment: they are worked out from the commercial
 * module each time the books are read. Closing a month writes its entries down for good (accounting.js). When the
 * document behind a closed entry changes afterwards, the closed entry stays as it is and the difference is
 * booked on the first open day, as an accountant would do by hand (`settle`).
 *
 * Everything is in MAD, at the exchange rate stored on the document.
 */
import { CASH_VAT_LIMIT, CHART, PENDING_ACCOUNT, SALARY_CATEGORY } from './accounting-plan.js';

/** @typedef {import('./accounting-plan.js').AccSettings} AccSettings */
/** @typedef {{ account: string, debit: number, credit: number, party?: string, party_name?: string }} EntryLine */
/**
 * @typedef {{ key: string, journal: string, date: string, ref: string, label: string, lines: EntryLine[], link?: string,
 *   id?: number, number?: string, status?: 'auto' | 'draft' | 'posted', correction?: boolean, late?: boolean, pending?: boolean }} Entry
 */
/**
 * @typedef {{ key: string, date: string, side: 'collected' | 'deductible', rate: number, base: number, vat: number, fixed: boolean,
 *   ref: string, label: string, party_name: string, ice: string, if_number: string, invoice_date: string, method: string, late?: boolean }} VatLine
 */
/**
 * @typedef {{ docs: any[], payments: any[], expenses: any[], expensePayments: any[], payslips: any[], items: Map<number, string>,
 *   overrides: Map<string, { account: string, vat: boolean | null }>, totals: (d: any) => { rate: number, exempt: boolean, base: number, amount: number }[] }} Source
 */

export const r2 = (/** @type {number} */ n) => {
  const v = Math.round((Math.abs(n) + 1e-9) * 100) / 100;
  return v === 0 ? 0 : n < 0 ? -v : v;
};
const mad = (/** @type {any} */ d, /** @type {number} */ v) => r2(Number(v || 0) * (Number(d.fx_rate) || 1));

/** Last day of the month of an ISO date. */
export const monthEnd = (/** @type {string} */ date) => new Date(Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)), 0)).toISOString().slice(0, 10);
export const nextDay = (/** @type {string} */ date) => new Date(Date.parse(`${date}T00:00:00Z`) + 86400000).toISOString().slice(0, 10);

/** One line from a signed amount: positive = debit. @param {string} account @param {number} v @param {{ party?: string, party_name?: string }} [party] */
const line = (account, v, party) => ({ account, debit: v > 0 ? r2(v) : 0, credit: v < 0 ? r2(-v) : 0, ...(party || {}) });
/** @param {EntryLine[]} lines */
const clean = (lines) => lines.filter((l) => l.debit || l.credit);

const MOROCCO = /^(maroc|morocco|ma|المغرب|marruecos)?$/i;
const abroad = (/** @type {any} */ d) => !MOROCCO.test(String(d.client_country || '').trim());
export const isFixedAsset = (/** @type {string} */ account) => /^2[1-4]/.test(account);
/** 2332 => 28332, 2340 => 2834 */
export const depreciationAccount = (/** @type {string} */ account) => `28${account.slice(1)}`.replace(/0+$/, '');
const chargeAccount = (/** @type {string} */ account) => (account.startsWith('21') ? '6191' : account.startsWith('22') ? '6192' : '6193');

const LIVE = (/** @type {any} */ d) => !['draft', 'cancelled'].includes(d.status);
/** A purchase order is a debt once the goods or the service are received. */
const booked = (/** @type {any} */ d) => (d.type === 'purchase' ? d.status === 'received' : d.type === 'credit' ? d.status === 'validated' : LIVE(d));

/** Salaries, taxes, interest and settlements of debts carry no VAT, whatever rate the expense was typed with. */
const NO_VAT = /^(1|3[0-3]|43|44|45|5|616|617|618|63|67)/;

/** Can the VAT of this expense be deducted? The accountant's choice wins over the rules. @param {any} e @param {Source} src @param {AccSettings} cfg */
export function expenseVat(e, src, cfg) {
  const rate = Number(e.tax_rate) || 0;
  const total = mad(e, e.amount);
  const vat = r2(total - total / (1 + rate / 100));
  const forced = src.overrides.get(`exp:${e.id}`)?.vat ?? null;
  const cash = e.payment_method === 'cash' && total >= CASH_VAT_LIMIT;
  const deductible = vat > 0 && (forced === null ? !cash && !NO_VAT.test(expenseAccount(e, src, cfg)) : forced);
  return { rate, total, vat, deductible, cash };
}

/** @param {any} e @param {Source} src @param {AccSettings} cfg */
export function expenseAccount(e, src, cfg) {
  const forced = src.overrides.get(`exp:${e.id}`)?.account;
  if (forced) return forced;
  if (cfg.payroll && e.category === SALARY_CATEGORY) return '4432';
  return cfg.categories[e.category] || PENDING_ACCOUNT;
}

/** Payments of an expense: the recorded ones, plus what was paid before payments were recorded (on the expense's date). @param {any} e @param {Source} src */
function expensePayments(e, src) {
  const list = src.expensePayments.filter((p) => Number(p.expense_id) === Number(e.id)).map((p) => ({ key: `expay:${p.id}`, date: p.date, amount: Number(p.amount), method: p.method || e.payment_method }));
  const rest = r2(Number(e.paid_amount || 0) - list.reduce((a, p) => a + p.amount, 0));
  if (rest > 0) list.push({ key: `expay:e${e.id}`, date: e.date, amount: rest, method: e.payment_method });
  return list.sort((a, b) => a.date.localeCompare(b.date) || a.key.localeCompare(b.key));
}

/** Amount before tax per account, from the lines of a document (services and goods have their own accounts). @param {any} d @param {number} ht @param {Source} src @param {AccSettings} cfg */
function splitLines(d, ht, src, cfg) {
  const forced = src.overrides.get(`doc:${d.id}`)?.account;
  if (forced) return new Map([[forced, ht]]);
  const out = abroad(d);
  const map = d.type === 'purchase' ? cfg.purchases : out ? { service: cfg.sales.service_export, product: cfg.sales.product_export } : cfg.sales;
  /** @type {Map<string, number>} */
  const nets = new Map();
  for (const l of Array.isArray(d.lines) ? d.lines : []) {
    if (l.kind !== 'item') continue;
    const account = src.items.get(Number(l.item_id)) === 'product' ? map.product : map.service;
    const gross = (l.qty || 0) * (l.price || 0) * (1 - (l.discount || 0) / 100);
    // Prices typed with VAT: compare the lines without it, they may have different rates.
    nets.set(account, (nets.get(account) || 0) + (d.tax_mode === 'ttc' && !l.exempt ? gross / (1 + (l.tax_rate || 0) / 100) : gross));
  }
  const sum = [...nets.values()].reduce((a, b) => a + b, 0);
  if (!sum) return new Map([[map.service, ht]]);
  let left = ht;
  const accounts = [...nets.keys()];
  return new Map(accounts.map((a, i) => {
    const v = i === accounts.length - 1 ? r2(left) : r2((ht * (nets.get(a) || 0)) / sum);
    left -= v;
    return [a, v];
  }));
}

const PATHS = /** @type {Record<string, string>} */ ({ invoice: '/admin/sales/invoices', credit: '/admin/sales/credit-notes', purchase: '/admin/purchases/orders' });

/**
 * Entries of the commercial module, payroll and depreciation, before any closing.
 * @param {Source} src @param {AccSettings} cfg @param {string} today @param {Entry[]} [manual] entries typed by the accountant (their fixed assets depreciate too)
 * @returns {Entry[]}
 */
export function derive(src, cfg, today, manual = []) {
  /** @type {Entry[]} */
  const out = [];
  const treasury = (/** @type {string} */ method) => (method === 'cash' ? { journal: 'CS', account: cfg.cash_account } : { journal: 'BQ', account: cfg.bank_account });
  const byId = new Map(src.docs.map((d) => [Number(d.id), d]));
  const clientOf = (/** @type {any} */ d) => ({ party: `c:${d.client_id}`, party_name: d.client_name || '' });
  const supplierOf = (/** @type {any} */ d) => (d.supplier_id ? { party: `s:${d.supplier_id}`, party_name: d.supplier_name || '' } : undefined);

  for (const d of src.docs) {
    if (!PATHS[d.type] || !booked(d)) continue;
    const total = mad(d, d.total);
    const tax = mad(d, d.total_tax);
    const ht = r2(total - tax);
    if (!total) continue;
    const split = [...splitLines(d, ht, src, cfg)];
    const base = { key: `doc:${d.id}`, date: d.date, ref: d.number, link: `${PATHS[d.type]}/${d.id}` };
    if (d.type === 'purchase') {
      const fixed = split.some(([a]) => isFixedAsset(a));
      out.push({
        ...base,
        journal: 'ACH',
        label: `Achat ${d.supplier_name || ''}`.trim(),
        lines: clean([...split.map(([a, v]) => line(a, v)), line(fixed ? '34551' : '34552', tax), line('4411', -total, supplierOf(d))]),
      });
    } else {
      const sign = d.type === 'invoice' ? 1 : -1;
      out.push({
        ...base,
        journal: 'VTE',
        label: `${sign > 0 ? 'Facture' : 'Avoir'} ${d.client_name || ''}`.trim(),
        lines: clean([line('3421', sign * total, clientOf(d)), ...split.map(([a, v]) => line(a, -sign * v)), line('4455', -sign * tax)]),
      });
    }
  }

  for (const p of src.payments) {
    const d = byId.get(Number(p.document_id));
    const v = d ? mad(d, p.amount) : 0;
    if (!d || !v) continue;
    const t = treasury(p.method);
    const inbound = d.type !== 'purchase';
    // Money without an invoice behind it any more, or before the goods arrive, is an advance.
    const account = inbound ? (booked(d) ? '3421' : '4421') : booked(d) ? '4411' : '3411';
    const who = inbound ? clientOf(d) : supplierOf(d);
    out.push({
      key: `pay:${p.id}`,
      journal: t.journal,
      date: p.date,
      ref: p.reference || d.number,
      label: `${inbound ? 'Encaissement' : 'Règlement'} ${d.number} ${who?.party_name || ''}`.trim(),
      link: `${PATHS[d.type]}/${d.id}`,
      lines: inbound ? [line(t.account, v), line(account, -v, who)] : [line(account, v, who), line(t.account, -v)],
    });
  }

  for (const e of src.expenses) {
    const { total, vat, deductible } = expenseVat(e, src, cfg);
    if (!total) continue;
    const account = expenseAccount(e, src, cfg);
    const name = e.description || e.category || 'Dépense';
    const link = `/admin/purchases/expenses?id=${e.id}`;
    out.push({
      key: `exp:${e.id}`,
      journal: 'ACH',
      date: e.date,
      ref: e.reference || `DEP-${e.id}`,
      label: e.supplier_name ? `${name} (${e.supplier_name})` : name,
      link,
      pending: account === PENDING_ACCOUNT,
      lines: clean([line(account, deductible ? r2(total - vat) : total), line(isFixedAsset(account) ? '34551' : '34552', deductible ? vat : 0), line('4411', -total, supplierOf(e))]),
    });
    for (const p of expensePayments(e, src)) {
      const v = mad(e, p.amount);
      const t = treasury(p.method);
      if (v) out.push({ key: p.key, journal: t.journal, date: p.date, ref: e.reference || `DEP-${e.id}`, label: `Règlement ${name}`, link, lines: [line('4411', v, supplierOf(e)), line(t.account, -v)] });
    }
  }

  if (cfg.payroll) {
    for (const s of src.payslips) {
      const r = s.result || {};
      const n = (/** @type {string} */ k) => r2(Number(r[k]) || 0);
      const employer = r2(Number(r.employer?.total) || 0);
      const net = n('net_to_pay');
      const staff = n('cnss') + n('amo');
      // Written from its parts, so a payslip rounded differently still balances.
      const gross = r2(net + n('other_deductions') + staff + n('cimr') + n('ir'));
      if (!gross) continue;
      out.push({
        key: `slip:${s.staff_id || s.staff_name}:${s.period}`,
        journal: 'OD',
        date: monthEnd(`${s.period}-01`),
        ref: s.number,
        label: `Paie ${s.period} ${s.staff_name}`,
        link: `/admin/hr-documents/${s.id}`,
        lines: clean([line('6171', gross), line('6174', employer), line('4432', -net), line('3431', -n('other_deductions')), line('4441', -(staff + employer)), line('4443', -n('cimr')), line('44525', -n('ir'))]),
      });
    }
  }

  const kept = out.filter((e) => e.date >= cfg.start);
  return [...kept, ...depreciation(assetsOf([...kept, ...manual], cfg), today)];
}

/** Fixed assets bought in these books (opening balances have no purchase date, they are left to the accountant). @param {Entry[]} entries @param {AccSettings} cfg */
export function assetsOf(entries, cfg) {
  const list = [];
  for (const e of entries) {
    if (e.journal === 'AN') continue;
    for (const l of e.lines) {
      const rate = Number(cfg.depreciation[l.account]) || 0;
      if (l.debit > 0 && isFixedAsset(l.account) && rate > 0) list.push({ key: e.key, account: l.account, date: e.date, label: e.label, ref: e.ref, value: l.debit, rate });
    }
  }
  return list;
}

/** Depreciation of an asset at the end of a year: straight line, by month from the month of purchase. @param {{ date: string, value: number, rate: number }} a @param {number} year */
export function depreciated(a, year) {
  const months = (year - Number(a.date.slice(0, 4))) * 12 + 13 - Number(a.date.slice(5, 7));
  return r2(Math.min(a.value, Math.max(0, (a.value * a.rate * months) / 1200)));
}

/** @param {ReturnType<typeof assetsOf>} assets @param {string} today @returns {Entry[]} */
function depreciation(assets, today) {
  if (!assets.length) return [];
  const first = Math.min(...assets.map((a) => Number(a.date.slice(0, 4))));
  /** @type {Entry[]} */
  const out = [];
  for (let y = first; `${y}-12-31` <= today; y++) {
    /** @type {Map<string, number>} */
    const sums = new Map();
    for (const a of assets) sums.set(a.account, r2((sums.get(a.account) || 0) + depreciated(a, y) - depreciated(a, y - 1)));
    for (const [account, v] of sums) if (v) out.push({ key: `dep:${y}:${account}`, journal: 'OD', date: `${y}-12-31`, ref: `AMORT-${y}`, label: `Dotation aux amortissements ${y}`, lines: [line(chargeAccount(account), v), line(depreciationAccount(account), -v)] });
  }
  return out;
}

// ------------------------------------------------------------------ closed months

/** Net amount per account and party. @param {EntryLine[]} lines @param {Map<string, { l: EntryLine, v: number }>} [into] @param {number} [sign] */
function net(lines, into = new Map(), sign = 1) {
  for (const l of lines) {
    const k = `${l.account}|${l.party || ''}`;
    const cur = into.get(k) || { l, v: 0 };
    cur.v = r2(cur.v + sign * (l.debit - l.credit));
    into.set(k, cur);
  }
  return into;
}

/** Back to entry lines. @param {Map<string, { l: EntryLine, v: number }>} sum */
const toLines = (sum) => [...sum.values()].filter((x) => x.v).map((x) => line(x.l.account, x.v, x.l.party ? { party: x.l.party, party_name: x.l.party_name } : undefined));

/**
 * The books: closed entries as they were written, then the open ones. A change behind a closed entry becomes a correction.
 * @param {Entry[]} derived @param {Entry[]} stored rows of acc_entries (posted ones, and the accountant's drafts) @param {string} closedUntil
 * @returns {Entry[]}
 */
export function settle(derived, stored, closedUntil) {
  const open = closedUntil ? nextDay(closedUntil) : '';
  /** @type {Map<string, { entry: Entry, sum: Map<string, { l: EntryLine, v: number }> }>} */
  const frozen = new Map();
  for (const e of stored) {
    if (e.status !== 'posted' || !AUTO.test(e.key)) continue;
    const f = frozen.get(e.key) || { entry: e, sum: new Map() };
    net(e.lines, f.sum);
    frozen.set(e.key, f);
  }
  const out = [...stored];
  /** @param {Entry} e @param {Map<string, { l: EntryLine, v: number }>} sum */
  const correct = (e, sum) => {
    const lines = toLines(sum);
    if (lines.length) out.push({ ...e, id: undefined, number: undefined, status: 'auto', journal: 'OD', date: open, label: `Régularisation : ${e.label.replace(/^(Régularisation : )+/, '')}`, lines, correction: true });
  };
  for (const e of derived) {
    const f = frozen.get(e.key);
    if (f) {
      frozen.delete(e.key);
      correct(e, net(toLines(f.sum), net(e.lines), -1));
    } else if (e.date < open) out.push({ ...e, status: 'auto', date: open, label: `${e.label} (du ${e.date.split('-').reverse().join('/')})`, late: true });
    else out.push({ ...e, status: 'auto' });
  }
  // The document was deleted, cancelled or turned back into a draft after the month was closed.
  for (const f of frozen.values()) correct(f.entry, net(toLines(f.sum), new Map(), -1));
  return out.sort(byDate);
}

/** Keys of entries worked out from other modules (the others are written by hand or by a VAT return). */
export const AUTO = /^(doc|pay|exp|expay|slip|dep):/;
const ORDER = ['AN', 'VTE', 'ACH', 'BQ', 'CS', 'OD'];
const byDate = (/** @type {Entry} */ a, /** @type {Entry} */ b) =>
  a.date.localeCompare(b.date) || ORDER.indexOf(a.journal) - ORDER.indexOf(b.journal) || (a.number || '').localeCompare(b.number || '') || a.key.localeCompare(b.key, 'en', { numeric: true });

// ------------------------------------------------------------------ balances and statements

/** @param {AccSettings} cfg */
export const accountNames = (cfg) => new Map([...CHART, ...cfg.accounts.map((a) => /** @type {[string, string]} */ ([a.code, a.name]))]);

/** Lowest account that gives the name of a longer one (e.g. 61311 => 6131). @param {Map<string, string>} names @param {string} code */
export function nameOf(names, code) {
  for (let c = code; c.length >= 3; c = c.slice(0, -1)) if (names.has(c)) return /** @type {string} */ (names.get(c));
  return '';
}

const isResult = (/** @type {string} */ account) => /^[67]/.test(account);

/**
 * Trial balance. Charges and income start again from zero each 1 January; the results of earlier years are shown
 * in the retained earnings (1161 / 1169).
 * @param {Entry[]} entries @param {string} from @param {string} to
 */
export function balance(entries, from, to) {
  const yearStart = `${from.slice(0, 4)}-01-01`;
  /** @type {Map<string, { account: string, opening: number, debit: number, credit: number, closing: number }>} */
  const map = new Map();
  const row = (/** @type {string} */ account) => {
    const r = map.get(account) || { account, opening: 0, debit: 0, credit: 0, closing: 0 };
    map.set(account, r);
    return r;
  };
  let earlier = 0;
  for (const e of entries) {
    if (e.date > to) continue;
    for (const l of e.lines) {
      const v = l.debit - l.credit;
      if (e.date >= from) {
        const r = row(l.account);
        r.debit = r2(r.debit + l.debit);
        r.credit = r2(r.credit + l.credit);
      } else if (!isResult(l.account) || e.date >= yearStart) {
        const r = row(l.account);
        r.opening = r2(r.opening + v);
      } else earlier = r2(earlier + v);
    }
  }
  if (earlier) {
    const r = row(earlier > 0 ? '1169' : '1161');
    r.opening = r2(r.opening + earlier);
  }
  for (const r of map.values()) r.closing = r2(r.opening + r.debit - r.credit);
  return [...map.values()].filter((r) => r.opening || r.debit || r.credit).sort((a, b) => a.account.localeCompare(b.account));
}

/** Income statement (CPC) and balance sheet of a year, up to a date. @param {Entry[]} entries @param {string} to */
export function statements(entries, to) {
  const rows = balance(entries, `${to.slice(0, 4)}-01-01`, to);
  const sum = (/** @type {RegExp} */ re) => r2(rows.filter((r) => re.test(r.account)).reduce((a, r) => a + r.closing, 0));
  const detail = (/** @type {RegExp} */ re, /** @type {number} */ sign) => rows.filter((r) => re.test(r.account) && r.closing).map((r) => ({ account: r.account, amount: r2(sign * r.closing) }));
  const income = { operating: detail(/^71/, -1), financial: detail(/^73/, -1), other: detail(/^75/, -1) };
  const charges = { operating: detail(/^61/, 1), financial: detail(/^63/, 1), other: detail(/^65/, 1), tax: detail(/^67/, 1) };
  const operating = r2(-sum(/^71/) - sum(/^61/));
  const financial = r2(-sum(/^73/) - sum(/^63/));
  const other = r2(-sum(/^75/) - sum(/^65/));
  const tax = sum(/^67/);
  const before = r2(operating + financial + other);
  const result = r2(before - tax);
  const bank = rows.filter((r) => /^5/.test(r.account));
  const assets = {
    fixed: rows.filter((r) => /^2/.test(r.account) && !/^28/.test(r.account) && r.closing).map((r) => {
      const dep = rows.find((x) => x.account === depreciationAccount(r.account));
      return { account: r.account, gross: r.closing, depreciation: r2(-(dep?.closing || 0)), amount: r2(r.closing + (dep?.closing || 0)) };
    }),
    current: detail(/^3/, 1),
    cash: bank.filter((r) => r.closing > 0).map((r) => ({ account: r.account, amount: r.closing })),
  };
  // Depreciation whose asset account is not in the books (opening entries typed with another code).
  for (const r of rows) if (/^28/.test(r.account) && r.closing && !assets.fixed.some((f) => depreciationAccount(f.account) === r.account)) assets.fixed.push({ account: r.account, gross: 0, depreciation: r2(-r.closing), amount: r.closing });
  const liabilities = {
    equity: [...detail(/^1/, -1), ...(result ? [{ account: result > 0 ? '1191' : '1199', amount: result }] : [])],
    current: detail(/^4/, -1),
    cash: bank.filter((r) => r.closing < 0).map((r) => ({ account: r.account, amount: r2(-r.closing) })),
  };
  const add = (/** @type {{ amount: number }[][]} */ ...lists) => r2(lists.flat().reduce((a, x) => a + x.amount, 0));
  return {
    to, income, charges, operating, financial, other, before_tax: before, tax, result,
    revenue: r2(-sum(/^71/)),
    assets, liabilities,
    total_assets: add(assets.fixed, assets.current, assets.cash),
    total_liabilities: add(liabilities.equity, liabilities.current, liabilities.cash),
  };
}

/** Corporate tax estimate: 20 % (35 % from 100 M MAD of profit), never under 0.25 % of turnover, 3 000 MAD at least. @param {number} profit @param {number} revenue */
export function taxEstimate(profit, revenue) {
  const is = profit > 0 ? r2(profit * (profit >= 1e8 ? 0.35 : 0.2)) : 0;
  const minimum = revenue > 0 ? r2(Math.max(3000, revenue * 0.0025)) : 0;
  return { is, minimum, due: Math.max(is, minimum) };
}

// ------------------------------------------------------------------ VAT

/**
 * What VAT becomes due or deductible, and when. Sales: when the client pays (or on the invoice date with the "débit"
 * option). Purchases: always when they are paid.
 * @param {Source} src @param {AccSettings} cfg @returns {VatLine[]}
 */
export function vatLines(src, cfg) {
  /** @type {VatLine[]} */
  const out = [];
  /** Spread base and VAT over dated steps so that rounding never loses a centime. @param {any} d @param {{ key: string, date: string, method: string, upTo: number }[]} steps @param {Omit<VatLine, 'key' | 'date' | 'rate' | 'base' | 'vat' | 'method'>} info */
  const spread = (d, steps, info) => {
    const groups = src.totals(d).map((g) => ({ k: g.exempt ? 'x' : g.rate, rate: g.exempt ? 0 : g.rate, base: mad(d, g.base), vat: mad(d, g.amount), b: 0, v: 0 }));
    for (const s of steps) {
      for (const g of groups) {
        const b = r2(g.base * s.upTo);
        const v = r2(g.vat * s.upTo);
        if (b !== g.b || v !== g.v) out.push({ ...info, key: `${s.key}:${g.k}`, date: s.date, method: s.method, rate: g.rate, base: r2(b - g.b), vat: r2(v - g.v) });
        g.b = b;
        g.v = v;
      }
    }
  };
  const paysOf = (/** @type {any} */ d) => src.payments.filter((p) => Number(p.document_id) === Number(d.id)).map((p) => ({ key: `pay:${p.id}`, date: p.date, method: p.method, paid: Number(p.amount), credited: 0 }));

  for (const d of src.docs) {
    if (!booked(d) || !(d.total > 0)) continue;
    const sale = d.type === 'invoice' || d.type === 'credit';
    const info = {
      side: /** @type {'collected' | 'deductible'} */ (sale ? 'collected' : 'deductible'), fixed: false, ref: d.number, label: d.subject || (Array.isArray(d.lines) ? d.lines.find((/** @type {any} */ l) => l.kind === 'item')?.name : '') || '',
      party_name: (sale ? d.client_name : d.supplier_name) || '', ice: (sale ? d.client_ice : d.supplier_ice) || '', if_number: (sale ? d.client_if : d.supplier_if) || '', invoice_date: d.date,
    };
    if (sale && cfg.vat_regime === 'debit') spread(d, [{ key: `doc:${d.id}`, date: d.date, method: '', upTo: d.type === 'credit' ? -1 : 1 }], info);
    else if (d.type === 'credit') {
      if (!d.invoice_id) spread(d, [{ key: `doc:${d.id}`, date: d.date, method: '', upTo: -1 }], info);
    } else if (d.type === 'invoice' || d.type === 'purchase') {
      if (!sale) {
        info.fixed = isFixedAsset(src.overrides.get(`doc:${d.id}`)?.account || cfg.purchases.service);
      }
      // A credit note only gives VAT back once it cancels something the client had already paid.
      const credits = src.docs.filter((c) => c.type === 'credit' && booked(c) && Number(c.invoice_id) === Number(d.id)).map((c) => ({ key: `doc:${c.id}`, date: c.date, method: '', paid: 0, credited: Number(c.total) }));
      let paid = 0;
      let credited = 0;
      const steps = [...paysOf(d), ...credits].sort((a, b) => a.date.localeCompare(b.date) || a.key.localeCompare(b.key)).map((s) => {
        paid += s.paid;
        credited += s.credited;
        return { key: s.key, date: s.date, method: s.method, upTo: Math.max(0, Math.min(paid, d.total - credited)) / d.total };
      });
      spread(d, steps, info);
    }
  }

  for (const e of src.expenses) {
    const { rate, total, vat, deductible } = expenseVat(e, src, cfg);
    if (!deductible) continue;
    const info = {
      side: /** @type {const} */ ('deductible'), fixed: isFixedAsset(expenseAccount(e, src, cfg)), ref: e.reference || `DEP-${e.id}`, label: e.description || e.category || '',
      party_name: e.supplier_name || '', ice: e.supplier_ice || '', if_number: e.supplier_if || '', invoice_date: e.date,
    };
    let paid = 0;
    let b = 0;
    let v = 0;
    for (const p of expensePayments(e, src)) {
      paid += p.amount;
      const upTo = Math.min(1, paid / Number(e.amount));
      const nb = r2((total - vat) * upTo);
      const nv = r2(vat * upTo);
      if (nv !== v) out.push({ ...info, key: `${p.key}:${rate}`, date: p.date, method: p.method, rate, base: r2(nb - b), vat: r2(nv - v) });
      b = nb;
      v = nv;
    }
  }
  return out.filter((l) => l.date >= cfg.vat_start).sort((x, y) => x.date.localeCompare(y.date) || x.key.localeCompare(y.key));
}

/** First and last day of a VAT period ("2026-11" or "2026-Q4"). @param {string} period */
export function vatRange(period) {
  const q = period.match(/^(\d{4})-Q([1-4])$/);
  if (q) return { from: `${q[1]}-${String(Number(q[2]) * 3 - 2).padStart(2, '0')}-01`, to: monthEnd(`${q[1]}-${String(Number(q[2]) * 3).padStart(2, '0')}-01`) };
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) return null;
  return { from: `${period}-01`, to: monthEnd(`${period}-01`) };
}
/** @param {string} date @param {string} kind */
export const vatPeriodOf = (date, kind) => (kind === 'quarter' ? `${date.slice(0, 4)}-Q${Math.ceil(Number(date.slice(5, 7)) / 3)}` : date.slice(0, 7));
/** Online return and payment: before the end of the month after the period. @param {string} period */
export const vatDeadline = (period) => monthEnd(nextDay(/** @type {{ to: string }} */ (vatRange(period)).to));

/**
 * VAT return of a period. What changed since in periods already declared is added here, marked `late`.
 * @param {VatLine[]} all @param {{ period: string, lines: VatLine[], credit: number }[]} declared in order @param {string} period @param {AccSettings} cfg
 */
export function vatReturn(all, declared, period, cfg) {
  const range = /** @type {{ from: string, to: string }} */ (vatRange(period));
  const covered = declared.map((d) => /** @type {{ from: string, to: string }} */ (vatRange(d.period)));
  const isCovered = (/** @type {string} */ date) => covered.some((c) => date >= c.from && date <= c.to);
  /** @type {Map<string, VatLine>} */
  const before = new Map();
  for (const d of declared) {
    for (const l of d.lines) {
      const cur = before.get(l.key);
      before.set(l.key, cur ? { ...l, base: r2(cur.base + l.base), vat: r2(cur.vat + l.vat) } : { ...l });
    }
  }
  /** @type {VatLine[]} */
  const lines = [];
  const seen = new Set();
  for (const l of all) {
    const old = before.get(l.key);
    // The same payment on the other side or as another kind of purchase: take the old line back, add the new one.
    const same = old && old.side === l.side && old.fixed === l.fixed;
    if (same) seen.add(l.key);
    const late = isCovered(l.date) || !!old;
    if (!late && !(l.date >= range.from && l.date <= range.to)) continue;
    const base = r2(l.base - (same ? old.base : 0));
    const vat = r2(l.vat - (same ? old.vat : 0));
    if (base || vat) lines.push({ ...l, base, vat, late });
  }
  for (const [key, old] of before) if (!seen.has(key) && (old.base || old.vat)) lines.push({ ...old, base: r2(-old.base), vat: r2(-old.vat), late: true });
  const total = (/** @type {(l: VatLine) => boolean} */ f) => r2(lines.filter(f).reduce((a, l) => a + l.vat, 0));
  const collected = total((l) => l.side === 'collected');
  const fixed = total((l) => l.side === 'deductible' && l.fixed);
  const costs = total((l) => l.side === 'deductible' && !l.fixed);
  const credit = declared.length ? declared[declared.length - 1].credit : cfg.vat_opening_credit;
  const net = r2(collected - fixed - costs - credit);
  /** @type {Map<number, { rate: number, base: number, vat: number }>} */
  const rates = new Map();
  for (const l of lines) {
    if (l.side !== 'collected') continue;
    const g = rates.get(l.rate) || { rate: l.rate, base: 0, vat: 0 };
    g.base = r2(g.base + l.base);
    g.vat = r2(g.vat + l.vat);
    rates.set(l.rate, g);
  }
  return {
    period, ...range, deadline: vatDeadline(period), lines, rates: [...rates.values()].sort((a, b) => b.rate - a.rate),
    collected, deductible_fixed: fixed, deductible_costs: costs, credit_before: credit, due: Math.max(0, net), credit: Math.max(0, r2(-net)),
  };
}

/** Entry of a VAT return. @param {ReturnType<typeof vatReturn>} r @returns {EntryLine[]} */
export const vatEntry = (r) => clean([line('4455', r.collected), line('34551', -r.deductible_fixed), line('34552', -r.deductible_costs), line('3456', r2(r.credit - r.credit_before)), line('4456', -r.due)]);
