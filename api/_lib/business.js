// @ts-check
/**
 * Commercial module (PSIPROD SARL AU): sales, purchases, stock, staff, payments, statistics.
 *
 * Everything lives under /api/admin/biz/<resource>[/<id>[/<action>]] and is reachable by the
 * "admin", "finance" and "commercial" roles (staff also by "hr", see roles.js). Amounts are stored in the
 * document's currency with fx_rate = value of 1 unit in MAD; dashboards and statistics convert to MAD.
 *
 * Documents (biz_documents.type):
 *   quote     Devis                 draft | sent | accepted | refused | invoiced   (+ expired, computed)
 *   invoice   Facture               draft | pending | unpaid | paid | cancelled    (+ partial, overdue, computed)
 *   credit    Avoir                 draft | validated | cancelled
 *   delivery  Bon de livraison      pending | delivered | invoiced | cancelled
 *   purchase  Bon de commande       draft | ordered | received | cancelled         (+ payment state, computed)
 *
 * Totals are computed here (authoritative) and in frontend/src/admin/biz/calc.ts (live form preview)
 * with the same algorithm. Stock = biz_items.stock_initial + SUM(biz_stock_moves.qty); moves are
 * rebuilt from a document every time it is saved.
 */
import crypto from 'node:crypto';
import { fail, sendJson, jsonBody, queryOf, str, isEmail, escapeHtml, originOf } from './http.js';
import { query, rows, one, scalar, getPool, ready, settingsAll, settingSet } from './db.js';
import { logActivity } from './activity.js';
import { mailConfigured, sendMail } from './mail.js';
import { can } from './roles.js';
import { forgetVerifications, verificationAction, verificationFor } from './verify.js';
import { staffBankIds } from './bank-ids.js';
import { writeDesignations } from './designations.js';
import { clientCardsRoute, closeForm, publicClient, submitClientForm } from './client-cards.js';

// ------------------------------------------------------------------ constants

export const DOC_TYPES = /** @type {const} */ (['quote', 'invoice', 'credit', 'delivery', 'purchase']);
/** @typedef {typeof DOC_TYPES[number]} DocType */
const SALES_TYPES = ['quote', 'invoice', 'credit', 'delivery'];
/** @type {Record<string, string>} */
const DOC_LABEL = { quote: 'Devis', invoice: 'Facture', credit: 'Avoir', delivery: 'Bon de livraison', purchase: 'Bon de commande' };
/** @type {Record<string, string[]>} */
const STATUSES = {
  quote: ['draft', 'sent', 'accepted', 'refused', 'invoiced'],
  invoice: ['draft', 'pending', 'unpaid', 'paid', 'cancelled'],
  credit: ['draft', 'validated', 'cancelled'],
  delivery: ['pending', 'delivered', 'invoiced', 'cancelled'],
  purchase: ['draft', 'ordered', 'received', 'cancelled'],
};
/** French status labels for the activity log. @type {Record<string, string>} */
const STATUS_FR = {
  draft: 'Brouillon', pending: 'En attente', unpaid: 'Non payée', paid: 'Payée', partial: 'Partielle', overdue: 'En retard', cancelled: 'Annulé',
  sent: 'Envoyé', accepted: 'Accepté', refused: 'Refusé', invoiced: 'Facturé', expired: 'Expiré', validated: 'Validé', delivered: 'Livré', ordered: 'Commandé', received: 'Reçu',
};
/** @type {Record<string, string>} */
const DEFAULT_STATUS = { quote: 'draft', invoice: 'pending', credit: 'validated', delivery: 'pending', purchase: 'ordered' };
export const CURRENCIES = ['MAD', 'EUR', 'USD', 'GBP', 'DZD'];
export const TAX_RATES = [0, 5.5, 7, 10, 14, 20];
const METHODS = ['transfer', 'cash', 'check', 'card', 'lcr', 'direct_debit', 'other'];
const COLUMN_KEYS = ['ref', 'designation', 'qty', 'unit', 'price', 'discount', 'tax', 'total_ht', 'total_ttc'];

const numbering = (/** @type {string} */ prefix) => ({ prefix, sep: '-', year: 'YYYY', start: 1, pad: 3, reset: 'yearly' });

/** Defaults for settings key "biz" (Paramètres & Modèles). Stored values are merged over these. */
export const BIZ_DEFAULTS = {
  company: {
    name: 'PSIPROD SARL AU',
    tagline: 'Creative, Media & Production Agency',
    address: '46, Bd Zerktouni, Apt 6',
    city: 'Casablanca',
    zip: '20500',
    country: 'Maroc',
    phone: '+212 (0) 661-488052',
    phone2: '+212 (0) 660-986693',
    email: 'contact@psiprod.com',
    website: 'www.psiprod.com',
    capital: '',
  },
  legal: { ice: '', rc: '', if_number: '', tp: '', cnss: '' },
  bank: { name: '', account_name: 'PSIPROD SARL AU', rib: '', iban: '', swift: '' },
  currency: 'MAD',
  /** Value of 1 unit in MAD, used to convert documents in other currencies for statistics (editable). */
  fx: { EUR: 10.8, USD: 10, GBP: 12.6, DZD: 0.075 },
  tax_rate: 20,
  price_mode: 'ht',
  payment_terms: 30,
  quote_validity: 30,
  branding: {
    logo: '/media/brand/logo-dark.svg',
    logo_width: 150,
    watermark: '',
    watermark_enabled: false,
    watermark_size: 60,
    watermark_opacity: 6,
    stamp: '',
    stamp_width: 160,
    primary: '#0b0b0c',
    head_bg: '#0b0b0c',
    head_text: '#ffffff',
  },
  numbering: {
    quote: numbering('Dev'),
    invoice: numbering('Fac'),
    credit: numbering('Av'),
    delivery: numbering('BL'),
    purchase: numbering('BC'),
    contract: numbering('CTR'),
    hr: numbering('RH'),
  },
  /** Contracts (Contrats): signatory, defaults and the clause library overrides (texts live in the admin, see contract-clauses.ts). */
  contract: {
    representative: '',
    representative_title: { fr: 'Gérant', ar: 'المسير', en: 'Managing Director' },
    place: { fr: 'Casablanca', ar: 'الدار البيضاء', en: 'Casablanca' },
    revisions: 2,
    extra_rate: 0,
    extra_unit: 'hour',
    approval_days: 5,
    acceptance_days: 8,
    notice_days: 15,
    show_initials: true,
    /** @type {Array<{ key: string, lang: string, title: string, body: string, enabled: boolean, custom: boolean }>} */
    clauses: [],
  },
  print: {
    compact: false, show_amount_words: true, show_bank: true, show_signature: true, show_legal: true, show_client_ice: true,
    /** Authenticity QR (verify.js): printed on issued documents of these types, bottom left or right of the page. */
    verify_qr: true,
    verify_position: 'left',
    verify_types: ['quote', 'invoice', 'credit', 'delivery', 'contract', 'hr'],
  },
  columns: [
    { key: 'ref', label: 'Réf.', visible: false },
    { key: 'designation', label: 'Désignation', visible: true },
    { key: 'qty', label: 'Qté', visible: true },
    { key: 'unit', label: 'Unité', visible: false },
    { key: 'price', label: 'P.U.', visible: true },
    { key: 'discount', label: 'Remise', visible: true },
    { key: 'tax', label: 'TVA', visible: true },
    { key: 'total_ht', label: 'Total HT', visible: true },
    { key: 'total_ttc', label: 'Total TTC', visible: false },
  ],
  footer: {
    terms: 'Paiement par virement bancaire ou chèque à l’ordre de PSIPROD SARL AU, à 30 jours date de facture.',
    quote_terms: 'Devis valable 30 jours. Un acompte de 50 % est demandé à la signature pour lancer la production ; le solde est dû à la livraison.',
    notes: 'Merci pour votre confiance.',
    text: '',
  },
  email: {
    subject: '{type} {number} — {company}',
    body: 'Bonjour {client},\n\nVeuillez trouver ci-joint {type_lower} n° {number} d’un montant de {total}.\n\nNous restons à votre disposition pour toute question.\n\nCordialement,\n{company}',
  },
  expense_categories: [
    'Loyer & charges',
    'Salaires & honoraires',
    'Sous-traitance',
    'Matériel & équipement',
    'Location matériel (tournage)',
    'Logiciels & abonnements',
    'Transport & déplacements',
    'Marketing & publicité',
    'Télécom & internet',
    'Fournitures',
    'Frais bancaires',
    'Impôts & taxes',
    'Autre',
  ],
};

// ------------------------------------------------------------------ small helpers

const round2 = (/** @type {number} */ n) => Math.round((n + Number.EPSILON) * 100) / 100;
const round3 = (/** @type {number} */ n) => Math.round((n + Number.EPSILON) * 1000) / 1000;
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
/** @param {string} date @param {number} days */
const addDays = (date, days) => {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};
/** @param {string} a @param {string} b days from a to b */
const daysBetween = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);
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

/** Run fn inside a transaction. @template T @param {(c: import('pg').PoolClient) => Promise<T>} fn @returns {Promise<T>} */
export async function tx(fn) {
  await ready();
  const c = await getPool().connect();
  try {
    await c.query('BEGIN');
    const out = await fn(c);
    await c.query('COMMIT');
    return out;
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {});
    if (/** @type {any} */ (e)?.code === '23505') fail(409, 'duplicate_number');
    throw e;
  } finally {
    c.release();
  }
}

// ------------------------------------------------------------------ settings

/** Deep-merge stored values over defaults, keeping the defaults' shape and types. */
function shape(/** @type {any} */ def, /** @type {any} */ val) {
  if (Array.isArray(def)) return Array.isArray(val) ? val : def;
  if (isPlain(def)) {
    /** @type {Record<string, any>} */
    const out = {};
    for (const k of Object.keys(def)) out[k] = shape(def[k], isPlain(val) ? val[k] : undefined);
    // keep extra keys of open maps (fx rates)
    if (def === BIZ_DEFAULTS.fx && isPlain(val)) for (const [k, v] of Object.entries(val)) if (CURRENCIES.includes(k)) out[k] = num(v, out[k] ?? 1);
    return out;
  }
  if (val === undefined || val === null) return def;
  if (typeof def === 'number') return num(val, def);
  if (typeof def === 'boolean') return val === true || val === 'true' || val === 1;
  return String(val).slice(0, 4000);
}

/** @param {any} input */
function sanitizeBiz(input) {
  /** @type {any} */
  const b = shape(BIZ_DEFAULTS, input);
  b.currency = oneOf(b.currency, CURRENCIES, 'MAD');
  b.price_mode = oneOf(b.price_mode, ['ht', 'ttc'], 'ht');
  b.tax_rate = Math.min(100, Math.max(0, b.tax_rate));
  b.payment_terms = Math.min(365, Math.max(0, Math.round(b.payment_terms)));
  b.quote_validity = Math.min(365, Math.max(0, Math.round(b.quote_validity)));
  for (const [k, v] of Object.entries(b.fx)) b.fx[k] = v > 0 ? v : /** @type {any} */ (BIZ_DEFAULTS.fx)[k] || 1;
  const hex = (/** @type {string} */ v, /** @type {string} */ d) => (/^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : d);
  const br = b.branding;
  br.primary = hex(br.primary, BIZ_DEFAULTS.branding.primary);
  br.head_bg = hex(br.head_bg, BIZ_DEFAULTS.branding.head_bg);
  br.head_text = hex(br.head_text, BIZ_DEFAULTS.branding.head_text);
  br.logo_width = Math.min(320, Math.max(40, br.logo_width));
  br.stamp_width = Math.min(320, Math.max(60, br.stamp_width));
  br.watermark_size = Math.min(100, Math.max(10, br.watermark_size));
  br.watermark_opacity = Math.min(40, Math.max(1, br.watermark_opacity));
  const img = (/** @type {string} */ v) => (/^(\/|https:\/\/)[^\s"'<>]*$/.test(v) ? v.slice(0, 500) : '');
  br.logo = img(br.logo);
  br.watermark = img(br.watermark);
  br.stamp = img(br.stamp);
  for (const t of [...DOC_TYPES, 'contract', 'hr']) {
    const n = b.numbering[t];
    n.prefix = String(n.prefix).replace(/[^\p{L}\p{N}_./-]/gu, '').slice(0, 12);
    n.sep = ['-', '/', '_', '.', ''].includes(n.sep) ? n.sep : '-';
    n.year = oneOf(n.year, ['YYYY', 'YY', 'none'], 'YYYY');
    n.reset = oneOf(n.reset, ['yearly', 'never'], 'yearly');
    n.start = Math.max(1, Math.round(n.start));
    n.pad = Math.min(8, Math.max(1, Math.round(n.pad)));
  }
  /** @type {Array<{key: string, label: string, visible: boolean}>} */
  const cols = [];
  for (const c of Array.isArray(b.columns) ? b.columns : []) {
    if (!isPlain(c) || !COLUMN_KEYS.includes(c.key) || cols.some((x) => x.key === c.key)) continue;
    cols.push({ key: c.key, label: str(c.label).slice(0, 40), visible: c.visible !== false });
  }
  for (const d of BIZ_DEFAULTS.columns) if (!cols.some((x) => x.key === d.key)) cols.push({ ...d });
  const desig = cols.find((c) => c.key === 'designation');
  if (desig) desig.visible = true; // the designation column is always shown
  b.columns = cols;
  b.print.verify_position = oneOf(b.print.verify_position, ['left', 'right'], 'left');
  b.print.verify_types = [...DOC_TYPES, 'contract', 'hr'].filter((t) => b.print.verify_types.includes(t));
  b.expense_categories = (Array.isArray(b.expense_categories) ? b.expense_categories : BIZ_DEFAULTS.expense_categories)
    .map((/** @type {unknown} */ c) => str(c).trim().slice(0, 80))
    .filter(Boolean)
    .slice(0, 60);
  if (!b.expense_categories.length) b.expense_categories = [...BIZ_DEFAULTS.expense_categories];
  const ct = b.contract;
  ct.representative = str(ct.representative).slice(0, 190);
  ct.revisions = Math.min(20, Math.max(0, Math.round(ct.revisions)));
  ct.extra_rate = Math.max(0, round2(ct.extra_rate));
  ct.extra_unit = oneOf(ct.extra_unit, ['hour', 'day', 'flat'], 'hour');
  for (const k of ['approval_days', 'acceptance_days', 'notice_days']) ct[k] = Math.min(365, Math.max(0, Math.round(ct[k])));
  /** @type {any[]} */
  const clauses = [];
  for (const c of Array.isArray(ct.clauses) ? ct.clauses.slice(0, 200) : []) {
    if (!isPlain(c) || !/^[a-z0-9_]{1,40}$/.test(str(c.key)) || !['fr', 'ar', 'en'].includes(str(c.lang))) continue;
    if (clauses.some((x) => x.key === c.key && x.lang === c.lang)) continue;
    clauses.push({ key: str(c.key), lang: str(c.lang), title: str(c.title).slice(0, 200), body: str(c.body).slice(0, 8000), enabled: c.enabled !== false, custom: c.custom === true });
  }
  ct.clauses = clauses;
  return b;
}

/** Current commercial settings (defaults merged with saved values). */
export async function bizSettings() {
  const all = await settingsAll();
  return sanitizeBiz(all.biz);
}

// ------------------------------------------------------------------ numbering

/** @param {any} cfg @param {number} year @param {number} seq */
export function formatNumber(cfg, year, seq) {
  const parts = [cfg.prefix];
  if (cfg.year === 'YYYY') parts.push(String(year));
  else if (cfg.year === 'YY') parts.push(String(year).slice(2));
  parts.push(String(seq).padStart(cfg.pad, '0'));
  return parts.filter((p) => p !== '').join(cfg.sep);
}

/** @param {import('pg').PoolClient | null} c @param {string} type @param {string} date @param {any} biz */
async function nextNumber(c, type, date, biz) {
  const run = (/** @type {string} */ sql, /** @type {unknown[]} */ p) => (c ? c.query(sql, p) : query(sql, p));
  const cfg = biz.numbering[type];
  const year = Number(date.slice(0, 4)) || new Date().getFullYear();
  const yearly = cfg.reset === 'yearly' && cfg.year !== 'none';
  const r = yearly
    ? await run('SELECT MAX(seq) AS m FROM biz_documents WHERE type = $1 AND seq_year = $2', [type, year])
    : await run('SELECT MAX(seq) AS m FROM biz_documents WHERE type = $1', [type]);
  let seq = Math.max(Number(r.rows[0]?.m || 0) + 1, cfg.start);
  for (let i = 0; i < 1000; i++, seq++) {
    const number = formatNumber(cfg, year, seq);
    const taken = await run('SELECT 1 FROM biz_documents WHERE type = $1 AND number = $2', [type, number]);
    if (!taken.rowCount) return { number, seq, seq_year: year };
  }
  fail(409, 'duplicate_number');
}

// ------------------------------------------------------------------ lines & totals

/**
 * @typedef {{ kind: 'item' | 'section' | 'note', item_id?: number | null, ref?: string, name: string, description?: string,
 *   qty?: number, unit?: string, price?: number, discount?: number, tax_rate?: number, exempt?: boolean }} Line
 */

/** @param {unknown} input @param {number} defaultRate @returns {Line[]} */
export function cleanLines(input, defaultRate) {
  /** @type {Line[]} */
  const out = [];
  for (const l of Array.isArray(input) ? input.slice(0, 300) : []) {
    if (!isPlain(l)) continue;
    const kind = l.kind === 'section' || l.kind === 'note' ? l.kind : 'item';
    const name = str(l.name).slice(0, 500);
    if (kind !== 'item') {
      if (name || str(l.description)) out.push({ kind, name, description: str(l.description).slice(0, 4000) });
      continue;
    }
    if (!name.trim() && !intOrNull(l.item_id)) continue;
    const exempt = l.exempt === true;
    out.push({
      kind,
      item_id: intOrNull(l.item_id),
      ref: str(l.ref).slice(0, 40),
      name,
      description: str(l.description).slice(0, 4000),
      qty: round3(num(l.qty, 1)),
      unit: str(l.unit).slice(0, 30),
      price: Math.round(num(l.price) * 10000) / 10000,
      discount: Math.min(100, Math.max(0, num(l.discount))),
      tax_rate: exempt ? 0 : Math.min(100, Math.max(0, num(l.tax_rate, defaultRate))),
      exempt,
    });
  }
  return out;
}

/**
 * Same algorithm as calc.ts (computeTotals). HT mode: prices exclude VAT, VAT added per rate.
 * TTC mode: prices include VAT, VAT extracted per rate. The global discount is spread pro rata.
 * @param {Line[]} lines @param {string} mode @param {string} discountType @param {number} discountValue
 */
export function computeTotals(lines, mode, discountType, discountValue) {
  let gross = 0;
  let lineDisc = 0;
  /** @type {Array<{ net: number, rate: number, exempt: boolean }>} */
  const nets = [];
  for (const l of lines) {
    if (l.kind !== 'item') continue;
    const g = (l.qty || 0) * (l.price || 0);
    const d = (g * (l.discount || 0)) / 100;
    gross += g;
    lineDisc += d;
    nets.push({ net: g - d, rate: l.exempt ? 0 : l.tax_rate || 0, exempt: !!l.exempt });
  }
  const afterLines = gross - lineDisc;
  let globalDisc = discountType === 'amount' ? Math.max(0, discountValue) : (afterLines * Math.min(100, Math.max(0, discountValue))) / 100;
  globalDisc = Math.min(globalDisc, Math.max(0, afterLines));
  const factor = afterLines > 0 ? 1 - globalDisc / afterLines : 1;
  /** @type {Map<string, { rate: number, exempt: boolean, amount: number }>} */
  const groups = new Map();
  for (const n of nets) {
    const k = n.exempt ? 'x' : String(n.rate);
    const g = groups.get(k) || { rate: n.rate, exempt: n.exempt, amount: 0 };
    g.amount += n.net * factor;
    groups.set(k, g);
  }
  let totalHt = 0;
  let totalTax = 0;
  /** @type {Array<{ rate: number, exempt: boolean, base: number, amount: number }>} */
  const taxes = [];
  for (const g of [...groups.values()].sort((a, b) => b.rate - a.rate)) {
    const base = mode === 'ttc' ? round2(g.amount / (1 + g.rate / 100)) : round2(g.amount);
    const tax = mode === 'ttc' ? round2(g.amount - base) : round2((base * g.rate) / 100);
    totalHt += base;
    totalTax += tax;
    taxes.push({ rate: g.rate, exempt: g.exempt, base, amount: tax });
  }
  totalHt = round2(totalHt);
  totalTax = round2(totalTax);
  return {
    subtotal: round2(gross),
    line_discounts: round2(lineDisc),
    global_discount: round2(globalDisc),
    discount_total: round2(lineDisc + globalDisc),
    total_ht: totalHt,
    total_tax: totalTax,
    total: round2(totalHt + totalTax),
    taxes,
  };
}

// ------------------------------------------------------------------ documents: read

const DOC_SELECT = `
  SELECT d.*, c.name AS client_name, c.email AS client_email, c.phone AS client_phone, s.name AS supplier_name, s.email AS supplier_email,
    st.name AS staff_name,
    COALESCE((SELECT SUM(p.amount) FROM biz_payments p WHERE p.document_id = d.id), 0) AS paid,
    COALESCE((SELECT MAX(p.date) FROM biz_payments p WHERE p.document_id = d.id), NULL) AS last_payment,
    COALESCE((SELECT SUM(cr.total) FROM biz_documents cr WHERE cr.type = 'credit' AND cr.invoice_id = d.id AND cr.status = 'validated'), 0) AS credited
  FROM biz_documents d
  LEFT JOIN biz_clients c ON c.id = d.client_id
  LEFT JOIN biz_suppliers s ON s.id = d.supplier_id
  LEFT JOIN biz_staff st ON st.id = d.staff_id`;

/** Add computed balance & status fields. @param {any} d @param {string} [now] */
function decorate(d, now = today()) {
  d.options = parseJson(d.options, {}) || {};
  d.source_ids = parseJson(d.source_ids, []) || [];
  if (typeof d.lines === 'string') d.lines = parseJson(d.lines, []);
  d.paid = round2(Number(d.paid) || 0);
  d.credited = round2(Number(d.credited) || 0);
  const billable = d.type === 'invoice' || d.type === 'purchase';
  const open = billable && !['draft', 'cancelled'].includes(d.status);
  d.remaining = open ? round2(Math.max(0, d.total - d.paid - d.credited)) : 0;
  d.days_overdue = open && d.remaining > 0 && d.due_date && d.due_date < now ? daysBetween(d.due_date, now) : 0;
  let st = d.status;
  if (d.type === 'invoice' && open) {
    if (d.total > 0 && d.remaining <= 0.005) st = 'paid';
    else if (d.days_overdue > 0) st = 'overdue';
    else if (d.paid + d.credited > 0.005) st = 'partial';
    else if (st === 'paid') st = 'pending'; // marked paid but the payment was removed
  }
  if (d.type === 'quote' && ['draft', 'sent'].includes(st) && d.due_date && d.due_date < now) st = 'expired';
  d.effective_status = st;
  d.pay_status = !open ? null : d.total > 0 && d.remaining <= 0.005 ? 'paid' : d.days_overdue > 0 ? 'overdue' : d.paid + d.credited > 0.005 ? 'partial' : 'unpaid';
  d.partial = open && d.paid + d.credited > 0.005 && d.remaining > 0.005;
  d.party_name = d.type === 'purchase' ? d.supplier_name || '' : d.client_name || '';
  return d;
}

/**
 * @param {{ where?: string[], params?: unknown[], lines?: boolean, limit?: number, order?: string }} o
 */
export async function listDocs(o = {}) {
  const where = o.where && o.where.length ? `WHERE ${o.where.join(' AND ')}` : '';
  const list = await rows(`${DOC_SELECT} ${where} ORDER BY ${o.order || 'd.date DESC, d.id DESC'} LIMIT ${Math.min(o.limit || 5000, 20000)}`, o.params || []);
  const now = today();
  return list.map((d) => {
    decorate(d, now);
    if (!o.lines) {
      d.lines_count = Array.isArray(d.lines) ? d.lines.filter((/** @type {Line} */ l) => l.kind === 'item').length : 0;
      delete d.lines;
    }
    return d;
  });
}

/** @param {number} id */
async function getDoc(id) {
  const d = await one(`${DOC_SELECT} WHERE d.id = $1`, [id]);
  if (!d) fail(404, 'not_found');
  return decorate(d);
}

/** Decorated document or null (public authenticity page, verify.js). @param {number} id */
export async function findDoc(id) {
  const d = await one(`${DOC_SELECT} WHERE d.id = $1`, [id]);
  return d ? decorate(d) : null;
}

// ------------------------------------------------------------------ documents: write

/** @param {any} d */
const docLabel = (d) => `${d.number}${d.party_name || d.client_name || d.supplier_name ? ` — ${d.party_name || d.client_name || d.supplier_name}` : ''}`;

/** Rebuild the stock moves generated by a document. @param {import('pg').PoolClient} c @param {any} d */
async function syncStock(c, d) {
  await c.query('DELETE FROM biz_stock_moves WHERE document_id = $1', [d.id]);
  const opts = parseJson(d.options, {}) || {};
  if (opts.skip_stock) return;
  const lines = /** @type {Line[]} */ (parseJson(d.lines, []) || []);
  let sign = 0;
  if (d.type === 'delivery' && d.status !== 'cancelled') sign = -1;
  if (d.type === 'invoice' && !['draft', 'cancelled'].includes(d.status) && !(parseJson(d.source_ids, []) || []).length) sign = -1;
  if (d.type === 'credit' && d.status === 'validated' && opts.restock) sign = 1;
  if (d.type === 'purchase' && d.status === 'received') sign = 1;
  if (!sign) return;
  const ids = [...new Set(lines.filter((l) => l.kind === 'item' && l.item_id).map((l) => Number(l.item_id)))];
  if (!ids.length) return;
  const tracked = new Set((await c.query('SELECT id FROM biz_items WHERE id = ANY($1) AND track_stock', [ids])).rows.map((r) => Number(r.id)));
  for (const l of lines) {
    if (l.kind !== 'item' || !l.item_id || !tracked.has(Number(l.item_id)) || !l.qty) continue;
    await c.query('INSERT INTO biz_stock_moves (item_id, document_id, qty, reason, note, date, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7)', [
      l.item_id,
      d.id,
      sign * l.qty,
      d.type,
      d.number,
      d.date,
      d.created_by ?? null,
    ]);
  }
}

/**
 * Validate a document payload. With `existing`, missing fields keep their current value.
 * @param {Record<string, any>} input @param {string} type @param {any} biz @param {any} [existing]
 */
async function docFields(input, type, biz, existing) {
  const has = (/** @type {string} */ k) => Object.prototype.hasOwnProperty.call(input, k);
  const pick = (/** @type {string} */ k) => (has(k) ? input[k] : existing ? existing[k] : undefined);
  /** @type {Record<string, any>} */
  const f = {};
  let party = null;
  if (type === 'purchase') {
    f.supplier_id = intOrNull(pick('supplier_id'));
    if (!f.supplier_id) fail(422, 'supplier_required');
    party = await one('SELECT * FROM biz_suppliers WHERE id = $1', [f.supplier_id]);
    if (!party) fail(422, 'supplier_required');
    f.client_id = null;
  } else {
    f.client_id = intOrNull(pick('client_id'));
    if (!f.client_id) fail(422, 'client_required');
    party = await one('SELECT * FROM biz_clients WHERE id = $1', [f.client_id]);
    if (!party) fail(422, 'client_required');
    f.supplier_id = null;
  }
  f.staff_id = intOrNull(pick('staff_id'));
  f.date = isoDate(pick('date')) || existing?.date || today();
  const terms = type === 'quote' ? biz.quote_validity : Number.isFinite(Number(party?.payment_terms)) ? Number(party.payment_terms) : biz.payment_terms;
  f.due_date = has('due_date') ? isoDate(input.due_date) : existing ? existing.due_date : null;
  if (!f.due_date && !existing && type !== 'delivery' && type !== 'credit') f.due_date = addDays(f.date, terms);
  f.subject = str(pick('subject')).slice(0, 255);
  f.po_number = str(pick('po_number')).slice(0, 80);
  f.payment_method = oneOf(pick('payment_method'), METHODS, '');
  f.currency = oneOf(pick('currency'), CURRENCIES, party?.currency && CURRENCIES.includes(party.currency) ? party.currency : biz.currency);
  f.fx_rate = f.currency === 'MAD' ? 1 : num(pick('fx_rate'), 0) > 0 ? num(pick('fx_rate')) : biz.fx[f.currency] || 1;
  f.tax_mode = oneOf(pick('tax_mode'), ['ht', 'ttc'], biz.price_mode);
  const lines = cleanLines(has('lines') ? input.lines : parseJson(existing?.lines, []), biz.tax_rate);
  if (!lines.some((l) => l.kind === 'item')) fail(422, 'invalid_lines');
  f.lines = JSON.stringify(lines);
  f.discount_type = oneOf(pick('discount_type'), ['percent', 'amount'], 'percent');
  f.discount_value = Math.max(0, num(pick('discount_value')));
  f.status = oneOf(pick('status'), STATUSES[type], existing?.status || DEFAULT_STATUS[type]);
  f.notes = str(pick('notes')).slice(0, 4000);
  f.terms = str(pick('terms')).slice(0, 4000);
  if (type === 'credit') {
    f.invoice_id = intOrNull(pick('invoice_id'));
    if (f.invoice_id) {
      const inv = await one('SELECT id, client_id FROM biz_documents WHERE id = $1 AND type = $2', [f.invoice_id, 'invoice']);
      if (!inv || Number(inv.client_id) !== f.client_id) f.invoice_id = null;
    }
  }
  const prevOpts = parseJson(existing?.options, {}) || {};
  const o = isPlain(input.options) ? input.options : {};
  f.options = JSON.stringify({
    ...prevOpts,
    ...(has('options')
      ? {
          restock: o.restock === true,
          hide_prices: o.hide_prices === true,
          show_signature: o.show_signature !== false,
          deposit: Math.min(100, Math.max(0, num(o.deposit))),
        }
      : {}),
  });
  const t = computeTotals(lines, f.tax_mode, f.discount_type, f.discount_value);
  Object.assign(f, { subtotal: t.subtotal, discount_total: t.discount_total, total_ht: t.total_ht, total_tax: t.total_tax, total: t.total });
  const number = str(pick('number')).trim().slice(0, 60);
  if (number) f.number = number;
  return f;
}

/** Insert a document inside a transaction. @param {import('pg').PoolClient} c @param {string} type @param {Record<string, any>} f @param {any} me @param {any} biz */
async function insertDoc(c, type, f, me, biz) {
  if (!f.number || (await c.query('SELECT 1 FROM biz_documents WHERE type = $1 AND number = $2', [type, f.number])).rowCount) {
    if (f.number && f.__explicit) fail(409, 'duplicate_number');
    Object.assign(f, await nextNumber(c, type, f.date, biz));
  } else {
    f.seq = Number((f.number.match(/(\d+)\D*$/) || [])[1] || 0);
    f.seq_year = Number(f.date.slice(0, 4));
  }
  delete f.__explicit;
  f.type = type;
  f.created_by = me?.id ?? null;
  const cols = Object.keys(f);
  const r = await c.query(
    `INSERT INTO biz_documents (${cols.join(', ')}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING *`,
    cols.map((k) => f[k]),
  );
  const d = r.rows[0];
  await syncStock(c, d);
  return d;
}

/** Record the remaining balance as one payment (used when a document is marked "Payée"). @param {import('pg').PoolClient} c @param {number} id @param {any} me */
async function settleBalance(c, id, me) {
  const d = (await c.query(`${DOC_SELECT} WHERE d.id = $1`, [id])).rows[0];
  if (!d) return;
  decorate(d);
  if (d.remaining > 0.005) {
    await c.query('INSERT INTO biz_payments (document_id, date, amount, method, reference, notes, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7)', [
      id,
      today(),
      d.remaining,
      d.payment_method || 'transfer',
      '',
      'Solde — document marqué payé',
      me?.id ?? null,
    ]);
  }
}

// ------------------------------------------------------------------ generic CRUD for simple tables

/** @typedef {'str' | 'text' | 'int' | 'num' | 'bool' | 'date' | 'money'} FieldType */
/** @type {Record<string, { table: string, entity: string, label: string, fields: Record<string, [FieldType, number?, string[]?]>, required: string[], order: string }>} */
const TABLES = {
  clients: {
    table: 'biz_clients',
    entity: 'client',
    label: 'name',
    order: 'name ASC',
    required: ['name'],
    fields: {
      code: ['str', 30], type: ['str', 20, ['company', 'individual']], name: ['str', 190], contact_name: ['str', 190], email: ['str', 190], website: ['str', 190],
      phone: ['str', 60], address: ['text'], city: ['str', 120], country: ['str', 120], ice: ['str', 30], rc: ['str', 40], if_number: ['str', 40],
      legal_form: ['str', 60], capital: ['str', 60], rc_court: ['str', 120], tp_number: ['str', 40], cnss_number: ['str', 40], vat_number: ['str', 40], site_number: ['str', 40], activity: ['str', 255],
      currency: ['str', 3, CURRENCIES], payment_terms: ['int'], notes: ['text'], active: ['bool'],
    },
  },
  suppliers: {
    table: 'biz_suppliers',
    entity: 'supplier',
    label: 'name',
    order: 'name ASC',
    required: ['name'],
    fields: {
      code: ['str', 30], type: ['str', 20, ['company', 'individual']], name: ['str', 190], contact_name: ['str', 190], email: ['str', 190],
      phone: ['str', 60], address: ['text'], city: ['str', 120], country: ['str', 120], ice: ['str', 30], if_number: ['str', 40], category: ['str', 80],
      payment_terms: ['int'], opening_balance: ['money'], notes: ['text'], active: ['bool'],
    },
  },
  items: {
    table: 'biz_items',
    entity: 'item',
    label: 'name',
    order: 'kind DESC, category ASC, name ASC',
    required: ['name'],
    fields: {
      ref: ['str', 40], name: ['str', 190], kind: ['str', 10, ['service', 'product']], category: ['str', 80], description: ['text'],
      unit: ['str', 30], price: ['money'], cost: ['money'], tax_rate: ['num'], tax_exempt: ['bool'], track_stock: ['bool'],
      stock_initial: ['num'], stock_min: ['num'], active: ['bool'],
    },
  },
  staff: {
    table: 'biz_staff',
    entity: 'staff',
    label: 'name',
    order: "CASE status WHEN 'active' THEN 0 WHEN 'on_leave' THEN 1 ELSE 2 END, name ASC",
    required: ['name'],
    fields: {
      name: ['str', 190], role: ['str', 120], department: ['str', 120], email: ['str', 190], phone: ['str', 60],
      status: ['str', 20, ['active', 'on_leave', 'left']], contract: ['str', 20, ['cdi', 'cdd', 'freelance', 'intern', 'anapec', 'other']],
      start_date: ['date'], monthly_cost: ['money'], user_id: ['int'], photo: ['str', 500], skills: ['text'], permissions: ['text'], notes: ['text'],
      // Dossier RH (attestations, certificats, bulletins de paie)
      matricule: ['str', 30], gender: ['str', 1, ['', 'm', 'f']], cin: ['str', 20], cnss_number: ['str', 30], birth_date: ['date'], birth_place: ['str', 120],
      nationality: ['str', 80], address: ['text'], city: ['str', 120], category: ['str', 120], base_salary: ['money'], end_date: ['date'],
      family_status: ['str', 20, ['', 'single', 'married', 'divorced', 'widowed']], children: ['int'], bank_name: ['str', 120], rib: ['str', 40],
      // Identity & bank file (see ASSISTANT_DDL; CIN recto / verso images: staff-files.js)
      first_name: ['str', 120], last_name: ['str', 120], name_ar: ['str', 190], cin_expiry: ['date'], personal_email: ['str', 190],
      emergency_contact_name: ['str', 190], emergency_contact_phone: ['str', 60], iban: ['str', 64], swift: ['str', 20], cimr_number: ['str', 30],
    },
  },
  expenses: {
    table: 'biz_expenses',
    entity: 'expense',
    label: 'description',
    order: 'date DESC, id DESC',
    required: [],
    fields: {
      date: ['date'], category: ['str', 80], supplier_id: ['int'], description: ['str', 255], reference: ['str', 80], amount: ['money'],
      tax_rate: ['num'], currency: ['str', 3, CURRENCIES], fx_rate: ['num'], payment_method: ['str', 30, ['', ...METHODS]], paid_amount: ['money'],
      due_date: ['date'], attachment: ['str', 500], notes: ['text'],
    },
  },
};

/** @param {keyof typeof TABLES} name @param {Record<string, any>} input @param {boolean} partial */
function cleanRow(name, input, partial) {
  const def = TABLES[name];
  /** @type {Record<string, any>} */
  const out = {};
  for (const [k, [t, max, list]] of Object.entries(def.fields)) {
    if (!(k in input)) {
      if (partial) continue;
      if (t === 'bool') out[k] = k === 'active' || (name === 'staff' && false);
      continue;
    }
    const v = input[k];
    if (t === 'str') {
      const s = str(v).trim().slice(0, max || 190);
      out[k] = list ? (list.includes(s) ? s : list[0]) : s;
    } else if (t === 'text') out[k] = str(v).slice(0, 8000);
    else if (t === 'int') out[k] = k.endsWith('_id') ? intOrNull(v) : Math.round(num(v));
    else if (t === 'num') out[k] = round3(num(v));
    else if (t === 'money') out[k] = v === '' || v == null ? (name === 'staff' ? null : 0) : round2(num(v));
    else if (t === 'bool') out[k] = v === true || v === 'true' || v === 1 || v === '1';
    else if (t === 'date') out[k] = isoDate(v);
  }
  for (const r of def.required) if (!partial || r in out) if (!str(out[r]).trim()) fail(422, 'field_required', { field: r });
  if (name === 'expenses') {
    if (!partial && !out.date) out.date = today();
    if ('currency' in out && out.currency === 'MAD') out.fx_rate = 1;
    if ('tax_rate' in out) out.tax_rate = Math.min(100, Math.max(0, out.tax_rate));
  }
  if (name === 'items' && 'tax_rate' in out) out.tax_rate = Math.min(100, Math.max(0, out.tax_rate));
  if (name === 'staff' && 'children' in out) out.children = Math.min(30, Math.max(0, out.children || 0));
  if (name === 'staff') staffBankIds(out);
  if ((name === 'clients' || name === 'suppliers') && 'email' in out && out.email && !isEmail(out.email)) fail(422, 'invalid_email');
  return out;
}

/** Next free code such as CLT-007. @param {string} table @param {string} prefix */
async function nextCode(table, prefix) {
  const max = Number(await scalar(`SELECT MAX(CAST(SUBSTRING(code FROM '([0-9]+)$') AS INT)) FROM ${table} WHERE code ~ $1`, [`^${prefix}-[0-9]+$`])) || 0;
  return `${prefix}-${String(max + 1).padStart(3, '0')}`;
}

/** @param {keyof typeof TABLES} name @param {Record<string, any>} input @param {any} me */
async function createRow(name, input, me) {
  const def = TABLES[name];
  const f = cleanRow(name, input, false);
  if (name === 'clients' && !f.code) f.code = await nextCode('biz_clients', 'CLT');
  if (name === 'suppliers' && !f.code) f.code = await nextCode('biz_suppliers', 'FRS');
  if (name === 'expenses' && 'created_by' in f === false) f.created_by = me?.id ?? null;
  if (name === 'items' && !('tax_rate' in f)) f.tax_rate = (await bizSettings()).tax_rate;
  const cols = Object.keys(f);
  const r = await one(`INSERT INTO ${def.table} (${cols.join(', ')}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING *`, cols.map((k) => f[k]));
  if (name === 'expenses') await syncExpensePayments(null, r, input, me);
  await logActivity(me, 'created', def.entity, r.id, String(r[def.label] || r.category || r.id));
  return r;
}

/** @param {keyof typeof TABLES} name @param {number} id @param {Record<string, any>} input @param {any} me */
async function updateRow(name, id, input, me) {
  const def = TABLES[name];
  const f = cleanRow(name, input, true);
  const cols = Object.keys(f);
  if (!cols.length) return one(`SELECT * FROM ${def.table} WHERE id = $1`, [id]);
  const before = name === 'expenses' ? await one('SELECT * FROM biz_expenses WHERE id = $1', [id]) : null;
  const r = await one(
    `UPDATE ${def.table} SET ${cols.map((k, i) => `${k} = $${i + 1}`).join(', ')}, updated_at = LOCALTIMESTAMP(0) WHERE id = $${cols.length + 1} RETURNING *`,
    [...cols.map((k) => f[k]), id],
  );
  if (!r) fail(404, 'not_found');
  if (before) await syncExpensePayments(before, r, input, me);
  await logActivity(me, 'updated', def.entity, id, String(r[def.label] || r.category || id));
  return r;
}

/**
 * Keep the dated payments of an expense (biz_expense_payments) in step with its paid amount: the accounting needs to
 * know when the money left. Expenses from before these rows existed count as paid on their own date.
 * @param {any} before the expense before the change, or null for a new one @param {any} e @param {Record<string, any>} input @param {any} me
 */
async function syncExpensePayments(before, e, input, me) {
  const paid = Number(e.paid_amount) || 0;
  const was = Number(before?.paid_amount) || 0;
  const on = isoDate(input.paid_on);
  const list = await rows('SELECT * FROM biz_expense_payments WHERE expense_id = $1 ORDER BY date DESC, id DESC', [e.id]);
  const add = (/** @type {string} */ date, /** @type {number} */ amount) =>
    query('INSERT INTO biz_expense_payments (expense_id, date, amount, method, created_by) VALUES ($1,$2,$3,$4,$5)', [e.id, date, amount, e.payment_method || '', me?.id ?? null]);
  if (!before) {
    if (paid > 0 && on && on !== e.date) await add(on, paid);
    return;
  }
  const last = list[0];
  const recorded = list.reduce((a, p) => a + Number(p.amount), 0);
  if (last && paid === was && 'payment_method' in input && last.method !== e.payment_method) await query('UPDATE biz_expense_payments SET method = $1 WHERE id = $2', [e.payment_method || '', last.id]);
  if (paid === was) {
    // Only the date was corrected.
    if (!on || !paid || on === (last?.date ?? e.date)) return;
    if (last) await query('UPDATE biz_expense_payments SET date = $1 WHERE id = $2', [on, last.id]);
    else await add(on, paid);
  } else if (was >= Number(before.amount) && paid >= Number(e.amount) && was > 0) {
    // Paid in full before and after: the amount was corrected, it is still the same payment.
    const amount = last ? round2(Number(last.amount) + paid - was) : 0;
    if (amount > 0) await query('UPDATE biz_expense_payments SET amount = $1, date = $2 WHERE id = $3', [amount, on || last.date, last.id]);
    else if (last) await query('DELETE FROM biz_expense_payments WHERE expense_id = $1', [e.id]);
    else if (on && on !== e.date) await add(on, paid);
  } else if (paid > was) await add(on || today(), round2(paid - was));
  else {
    let extra = round2(recorded - paid);
    for (const p of list) {
      if (extra <= 0) break;
      const cut = Math.min(extra, Number(p.amount));
      if (cut >= Number(p.amount)) await query('DELETE FROM biz_expense_payments WHERE id = $1', [p.id]);
      else await query('UPDATE biz_expense_payments SET amount = amount - $1 WHERE id = $2', [cut, p.id]);
      extra = round2(extra - cut);
    }
  }
}

// ------------------------------------------------------------------ aggregates

/** Stock level of each item (initial + moves). */
async function itemsWithStock() {
  const list = await rows(`
    SELECT i.*,
      COALESCE((SELECT SUM(m.qty) FROM biz_stock_moves m WHERE m.item_id = i.id), 0) AS moved,
      COALESCE((SELECT -SUM(m.qty) FROM biz_stock_moves m WHERE m.item_id = i.id AND m.qty < 0), 0) AS out_qty,
      COALESCE((SELECT SUM(m.qty) FROM biz_stock_moves m WHERE m.item_id = i.id AND m.qty > 0 AND m.reason = 'purchase'), 0) AS in_qty
    FROM biz_items i ORDER BY ${TABLES.items.order}`);
  return list.map((i) => {
    i.stock = round3(Number(i.stock_initial) + Number(i.moved));
    i.stock_state = !i.track_stock ? 'service' : i.stock <= 0 ? 'out' : i.stock <= Number(i.stock_min) ? 'critical' : 'ok';
    i.stock_value = i.track_stock ? round2(Math.max(0, i.stock) * Number(i.cost || i.price)) : 0;
    return i;
  });
}

/** MAD value of a document amount. @param {any} d @param {number} v */
const mad = (d, v) => round2(v * (Number(d.fx_rate) || 1));

/** Per-client balances (MAD), from invoices, payments and validated credit notes. */
async function clientBalances() {
  const docs = await listDocs({ where: ["d.type IN ('invoice','credit')", "d.status NOT IN ('draft','cancelled')"] });
  /** @type {Map<number, { invoiced: number, paid: number, credited: number, open_credit: number, remaining: number, overdue: number, count: number, last_date: string | null }>} */
  const map = new Map();
  for (const d of docs) {
    const id = Number(d.client_id);
    const b = map.get(id) || { invoiced: 0, paid: 0, credited: 0, open_credit: 0, remaining: 0, overdue: 0, count: 0, last_date: null };
    if (d.type === 'invoice') {
      b.invoiced += mad(d, d.total);
      b.paid += mad(d, d.paid);
      b.credited += mad(d, d.credited);
      b.remaining += mad(d, d.remaining);
      if (d.days_overdue > 0) b.overdue += mad(d, d.remaining);
      b.count++;
      if (!b.last_date || d.date > b.last_date) b.last_date = d.date;
    } else if (d.type === 'credit' && d.status === 'validated' && !d.invoice_id) b.open_credit += mad(d, d.total);
    map.set(id, b);
  }
  for (const b of map.values()) {
    for (const k of /** @type {const} */ (['invoiced', 'paid', 'credited', 'open_credit', 'remaining', 'overdue'])) b[k] = round2(b[k]);
    b.remaining = round2(Math.max(0, b.remaining - b.open_credit));
  }
  return map;
}

/** Per-supplier debt (MAD): opening balance + unpaid purchase orders + unpaid expenses. */
async function supplierDebts() {
  const now = today();
  const pos = await listDocs({ where: ["d.type = 'purchase'", "d.status NOT IN ('draft','cancelled')"] });
  const exps = await rows('SELECT * FROM biz_expenses WHERE supplier_id IS NOT NULL');
  const sups = await rows('SELECT id, opening_balance FROM biz_suppliers');
  /** @type {Map<number, { debt: number, overdue: number, purchased: number, paid: number, count: number, next_due: string | null }>} */
  const map = new Map();
  for (const s of sups) map.set(Number(s.id), { debt: Number(s.opening_balance) || 0, overdue: 0, purchased: 0, paid: 0, count: 0, next_due: null });
  for (const d of pos) {
    const b = map.get(Number(d.supplier_id));
    if (!b) continue;
    b.purchased += mad(d, d.total);
    b.paid += mad(d, d.paid);
    b.debt += mad(d, d.remaining);
    b.count++;
    if (d.remaining > 0 && d.due_date) {
      if (d.due_date < now) b.overdue += mad(d, d.remaining);
      else if (!b.next_due || d.due_date < b.next_due) b.next_due = d.due_date;
    }
  }
  for (const e of exps) {
    const b = map.get(Number(e.supplier_id));
    if (!b) continue;
    const rem = Math.max(0, Number(e.amount) - Number(e.paid_amount)) * (Number(e.fx_rate) || 1);
    b.purchased += Number(e.amount) * (Number(e.fx_rate) || 1);
    b.paid += Number(e.paid_amount) * (Number(e.fx_rate) || 1);
    b.debt += rem;
    b.count++;
    if (rem > 0 && e.due_date) {
      if (e.due_date < now) b.overdue += rem;
      else if (!b.next_due || e.due_date < b.next_due) b.next_due = e.due_date;
    }
  }
  for (const b of map.values()) {
    b.debt = round2(b.debt);
    b.overdue = round2(b.overdue);
    b.purchased = round2(b.purchased);
    b.paid = round2(b.paid);
  }
  return map;
}

/** @param {any} e */
function decorateExpense(e, now = today()) {
  e.remaining = round2(Math.max(0, Number(e.amount) - Number(e.paid_amount)));
  e.status = e.remaining <= 0.005 ? 'paid' : e.due_date && e.due_date < now ? 'overdue' : Number(e.paid_amount) > 0 ? 'partial' : 'unpaid';
  e.amount_mad = round2(Number(e.amount) * (Number(e.fx_rate) || 1));
  return e;
}

/** Net HT value of each line in MAD, after line & global discounts (for "top services"). @param {any} d */
function lineValues(d) {
  const lines = /** @type {Line[]} */ (Array.isArray(d.lines) ? d.lines : parseJson(d.lines, []) || []);
  const items = lines.filter((l) => l.kind === 'item');
  const nets = items.map((l) => (l.qty || 0) * (l.price || 0) * (1 - (l.discount || 0) / 100));
  const sum = nets.reduce((a, b) => a + b, 0);
  const factor = sum > 0 && d.total_ht > 0 ? d.total_ht / (d.tax_mode === 'ttc' ? sum : sum) : 0;
  // total_ht already includes the global discount (and VAT extraction in TTC mode): spread it pro rata.
  return items.map((l, i) => ({ line: l, ht: mad(d, sum > 0 ? (nets[i] / sum) * d.total_ht : 0), qty: l.qty || 0, factor }));
}

// ------------------------------------------------------------------ overview & statistics

/** @param {Record<string, string | string[]>} q */
export async function overview(q) {
  const now = today();
  const from = isoDate(q.from) || `${now.slice(0, 4)}-01-01`;
  const to = isoDate(q.to) || now;
  const docs = await listDocs({ where: ["d.status NOT IN ('draft','cancelled')"] });
  const exps = (await rows('SELECT * FROM biz_expenses')).map((e) => decorateExpense(e, now));
  const pays = await rows(`SELECT p.*, d.type, d.fx_rate, d.number, d.client_id FROM biz_payments p JOIN biz_documents d ON d.id = p.document_id`);
  const inRange = (/** @type {string} */ date) => date >= from && date <= to;

  let revenue = 0;
  let revenueHt = 0;
  let collected = 0;
  let expenses = 0;
  let expensesHt = 0;
  let unpaidCount = 0;
  let unpaidAmount = 0;
  let overdueCount = 0;
  let overdueAmount = 0;
  let partialRemaining = 0;
  let quotesOpen = 0;
  let quotesOpenAmount = 0;
  let purchasesDue = 0;
  /** @type {any[]} */
  const overdue = [];
  /** @type {any[]} */
  const dueSoon = [];
  for (const d of docs) {
    if (d.type === 'invoice') {
      if (inRange(d.date)) {
        revenue += mad(d, d.total);
        revenueHt += mad(d, d.total_ht);
      }
      if (d.remaining > 0.005) {
        unpaidCount++;
        unpaidAmount += mad(d, d.remaining);
        if (d.partial) partialRemaining += mad(d, d.remaining);
        if (d.days_overdue > 0) {
          overdueCount++;
          overdueAmount += mad(d, d.remaining);
          overdue.push(d);
        } else if (d.due_date && daysBetween(now, d.due_date) <= 7) dueSoon.push(d);
      }
    } else if (d.type === 'credit' && d.status === 'validated' && inRange(d.date)) {
      revenue -= mad(d, d.total);
      revenueHt -= mad(d, d.total_ht);
    } else if (d.type === 'purchase') {
      if (d.status === 'received' && inRange(d.date)) {
        expenses += mad(d, d.total);
        expensesHt += mad(d, d.total_ht);
      }
      purchasesDue += mad(d, d.remaining);
    } else if (d.type === 'quote' && ['draft', 'sent'].includes(d.status) && d.effective_status !== 'expired') {
      quotesOpen++;
      quotesOpenAmount += mad(d, d.total);
    }
  }
  for (const e of exps) {
    if (!inRange(e.date)) continue;
    expenses += e.amount_mad;
    expensesHt += e.amount_mad / (1 + (Number(e.tax_rate) || 0) / 100);
  }
  for (const p of pays) if (p.type === 'invoice' && inRange(p.date)) collected += mad(p, p.amount);

  // last 12 months (MAD): billed, collected, expenses
  const months = [];
  const base = new Date(`${now.slice(0, 7)}-01T00:00:00Z`);
  for (let i = 11; i >= 0; i--) {
    const m = new Date(base);
    m.setUTCMonth(m.getUTCMonth() - i);
    months.push(m.toISOString().slice(0, 7));
  }
  const series = months.map((m) => ({ month: m, revenue: 0, collected: 0, expenses: 0 }));
  const at = (/** @type {string} */ date) => series[months.indexOf(date.slice(0, 7))];
  for (const d of docs) {
    const s = at(d.date);
    if (!s) continue;
    if (d.type === 'invoice') s.revenue += mad(d, d.total);
    if (d.type === 'credit' && d.status === 'validated') s.revenue -= mad(d, d.total);
    if (d.type === 'purchase' && d.status === 'received') s.expenses += mad(d, d.total);
  }
  for (const e of exps) {
    const s = at(e.date);
    if (s) s.expenses += e.amount_mad;
  }
  for (const p of pays) {
    const s = at(p.date);
    if (s && p.type === 'invoice') s.collected += mad(p, p.amount);
  }
  for (const s of series) for (const k of /** @type {const} */ (['revenue', 'collected', 'expenses'])) s[k] = round2(s[k]);

  const items = await itemsWithStock();
  const recent = docs.filter((d) => d.type !== 'purchase').slice(0, 8);
  const slim = (/** @type {any} */ d) => ({
    id: d.id, type: d.type, number: d.number, party_name: d.party_name, date: d.date, due_date: d.due_date, total: d.total, currency: d.currency,
    remaining: d.remaining, days_overdue: d.days_overdue, effective_status: d.effective_status,
  });
  return {
    period: { from, to },
    currency: 'MAD',
    revenue: round2(revenue),
    revenue_ht: round2(revenueHt),
    expenses: round2(expenses),
    expenses_ht: round2(expensesHt),
    profit: round2(revenueHt - expensesHt),
    collected: round2(collected),
    unpaid: { count: unpaidCount, amount: round2(unpaidAmount) },
    remaining: round2(unpaidAmount),
    partial_remaining: round2(partialRemaining),
    overdue: { count: overdueCount, amount: round2(overdueAmount), items: overdue.sort((a, b) => b.days_overdue - a.days_overdue).slice(0, 8).map(slim) },
    due_soon: dueSoon.sort((a, b) => String(a.due_date).localeCompare(String(b.due_date))).slice(0, 6).map(slim),
    quotes: { count: quotesOpen, amount: round2(quotesOpenAmount) },
    purchases_due: round2(purchasesDue),
    expenses_due: round2(exps.reduce((a, e) => a + e.remaining * (Number(e.fx_rate) || 1), 0)),
    stock: {
      out: items.filter((i) => i.stock_state === 'out').length,
      critical: items.filter((i) => i.stock_state === 'critical').length,
      alerts: items.filter((i) => i.stock_state === 'out' || i.stock_state === 'critical').slice(0, 6).map((i) => ({ id: i.id, name: i.name, ref: i.ref, stock: i.stock, stock_min: i.stock_min, unit: i.unit })),
    },
    series,
    recent: recent.map(slim),
  };
}

/**
 * Overview for a role: the totals of the company need "reports", the stock alerts need "stock".
 * @param {string | undefined} role @param {Awaited<ReturnType<typeof overview>>} o
 */
function overviewFor(role, o) {
  /** @type {Partial<typeof o>} */
  const out = { ...o };
  if (!can(role, 'reports')) for (const k of /** @type {const} */ (['revenue', 'revenue_ht', 'expenses', 'expenses_ht', 'profit', 'collected', 'series'])) delete out[k];
  if (!can(role, 'stock')) delete out.stock;
  return out;
}

/** @param {Record<string, string | string[]>} q */
async function statistics(q) {
  const now = today();
  const year = Math.min(2100, Math.max(2000, Number(str(q.year)) || Number(now.slice(0, 4))));
  const prev = year - 1;
  const docs = await listDocs({ where: ["d.status NOT IN ('draft','cancelled')", 'EXTRACT(YEAR FROM d.date) IN ($1, $2)'], params: [year, prev], lines: true });
  const exps = (await rows('SELECT * FROM biz_expenses WHERE EXTRACT(YEAR FROM date) IN ($1, $2)', [year, prev])).map((e) => decorateExpense(e, now));
  const pays = await rows(
    `SELECT p.*, d.type, d.fx_rate FROM biz_payments p JOIN biz_documents d ON d.id = p.document_id WHERE EXTRACT(YEAR FROM p.date) IN ($1, $2)`,
    [year, prev],
  );
  const items = await rows('SELECT id, name, category, kind FROM biz_items');
  const itemById = new Map(items.map((i) => [Number(i.id), i]));
  const y = (/** @type {string} */ date) => Number(date.slice(0, 4));
  const mi = (/** @type {string} */ date) => Number(date.slice(5, 7)) - 1;
  const zero = () => Array.from({ length: 12 }, () => 0);
  const monthly = { revenue: zero(), revenue_prev: zero(), expenses: zero(), collected: zero(), purchases: zero() };
  const totals = { revenue: 0, revenue_prev: 0, revenue_ht: 0, expenses: 0, expenses_prev: 0, collected: 0, collected_prev: 0, tax_collected: 0, tax_deductible: 0 };
  /** @type {Record<string, { count: number, amount: number }>} */
  const byStatus = { paid: { count: 0, amount: 0 }, partial: { count: 0, amount: 0 }, unpaid: { count: 0, amount: 0 }, overdue: { count: 0, amount: 0 } };
  /** @type {Map<string, { name: string, amount: number, count: number }>} */
  const clients = new Map();
  /** @type {Map<string, { name: string, category: string, amount: number, qty: number }>} */
  const services = new Map();
  /** @type {Map<string, number>} */
  const categories = new Map();
  /** @type {Map<string, number>} */
  const expenseCats = new Map();
  let quotesTotal = 0;
  let quotesWon = 0;
  let quotesAmount = 0;
  let payDays = 0;
  let payCount = 0;
  for (const d of docs) {
    const cur = y(d.date) === year;
    if (d.type === 'invoice') {
      const v = mad(d, d.total);
      if (!cur) {
        monthly.revenue_prev[mi(d.date)] += v;
        totals.revenue_prev += v;
        continue;
      }
      monthly.revenue[mi(d.date)] += v;
      totals.revenue += v;
      totals.revenue_ht += mad(d, d.total_ht);
      totals.tax_collected += mad(d, d.total_tax);
      const st = d.pay_status === 'paid' ? 'paid' : d.days_overdue > 0 ? 'overdue' : d.partial ? 'partial' : 'unpaid';
      byStatus[st].count++;
      byStatus[st].amount += st === 'paid' ? v : mad(d, d.remaining);
      if (d.pay_status === 'paid' && d.last_payment) {
        payDays += Math.max(0, daysBetween(d.date, d.last_payment));
        payCount++;
      }
      const ck = String(d.client_id);
      const c = clients.get(ck) || { name: d.client_name || '—', amount: 0, count: 0 };
      c.amount += mad(d, d.total_ht);
      c.count++;
      clients.set(ck, c);
      for (const lv of lineValues(d)) {
        const it = lv.line.item_id ? itemById.get(Number(lv.line.item_id)) : null;
        const key = it ? `i${it.id}` : `n${lv.line.name.toLowerCase().slice(0, 80)}`;
        const s = services.get(key) || { name: it?.name || lv.line.name || '—', category: it?.category || 'Autre', amount: 0, qty: 0 };
        s.amount += lv.ht;
        s.qty += lv.qty;
        services.set(key, s);
        categories.set(s.category, (categories.get(s.category) || 0) + lv.ht);
      }
    } else if (d.type === 'credit' && d.status === 'validated') {
      const v = mad(d, d.total);
      if (cur) {
        monthly.revenue[mi(d.date)] -= v;
        totals.revenue -= v;
        totals.revenue_ht -= mad(d, d.total_ht);
        totals.tax_collected -= mad(d, d.total_tax);
      } else {
        monthly.revenue_prev[mi(d.date)] -= v;
        totals.revenue_prev -= v;
      }
    } else if (d.type === 'purchase' && d.status === 'received') {
      const v = mad(d, d.total);
      if (cur) {
        monthly.expenses[mi(d.date)] += v;
        monthly.purchases[mi(d.date)] += v;
        totals.expenses += v;
        totals.tax_deductible += mad(d, d.total_tax);
        expenseCats.set('Achats fournisseurs', (expenseCats.get('Achats fournisseurs') || 0) + v);
      } else totals.expenses_prev += v;
    } else if (d.type === 'quote' && cur) {
      quotesTotal++;
      quotesAmount += mad(d, d.total);
      if (['accepted', 'invoiced'].includes(d.status)) quotesWon++;
    }
  }
  for (const e of exps) {
    if (y(e.date) !== year) {
      totals.expenses_prev += e.amount_mad;
      continue;
    }
    monthly.expenses[mi(e.date)] += e.amount_mad;
    totals.expenses += e.amount_mad;
    const rate = Number(e.tax_rate) || 0;
    totals.tax_deductible += e.amount_mad - e.amount_mad / (1 + rate / 100);
    const cat = e.category || 'Autre';
    expenseCats.set(cat, (expenseCats.get(cat) || 0) + e.amount_mad);
  }
  for (const p of pays) {
    if (p.type !== 'invoice') continue;
    const v = mad(p, p.amount);
    if (y(p.date) === year) {
      monthly.collected[mi(p.date)] += v;
      totals.collected += v;
    } else totals.collected_prev += v;
  }
  const staff = await rows("SELECT COUNT(*)::int AS n, COALESCE(SUM(monthly_cost), 0) AS cost FROM biz_staff WHERE status <> 'left'");
  const r2 = (/** @type {number[]} */ a) => a.map(round2);
  /** @param {Map<string, number>} m */
  const top = (m, n = 8) => [...m.entries()].map(([label, value]) => ({ label, value: round2(value) })).sort((a, b) => b.value - a.value).slice(0, n);
  return {
    year,
    currency: 'MAD',
    monthly: { revenue: r2(monthly.revenue), revenue_prev: r2(monthly.revenue_prev), expenses: r2(monthly.expenses), collected: r2(monthly.collected), purchases: r2(monthly.purchases) },
    totals: Object.fromEntries(Object.entries(totals).map(([k, v]) => [k, round2(v)])),
    profit: round2(totals.revenue_ht - (totals.expenses - totals.tax_deductible)),
    by_status: Object.fromEntries(Object.entries(byStatus).map(([k, v]) => [k, { count: v.count, amount: round2(v.amount) }])),
    top_clients: [...clients.values()].map((c) => ({ ...c, amount: round2(c.amount) })).sort((a, b) => b.amount - a.amount).slice(0, 10),
    top_services: [...services.values()].map((s) => ({ ...s, amount: round2(s.amount), qty: round3(s.qty) })).sort((a, b) => b.amount - a.amount).slice(0, 10),
    by_category: top(categories),
    expenses_by_category: top(expenseCats, 10),
    quotes: { count: quotesTotal, won: quotesWon, amount: round2(quotesAmount), conversion: quotesTotal ? round2((quotesWon / quotesTotal) * 100) : 0 },
    avg_payment_days: payCount ? Math.round(payDays / payCount) : null,
    payroll: { headcount: Number(staff[0]?.n || 0), monthly: round2(Number(staff[0]?.cost || 0)) },
  };
}

/** Token of the public link of a document, created the first time. @param {{ id: number, share_token?: string | null }} doc */
export async function shareToken(doc) {
  if (doc.share_token) return doc.share_token;
  const token = crypto.randomBytes(18).toString('base64url');
  await query('UPDATE biz_documents SET share_token = $1 WHERE id = $2', [token, doc.id]);
  return token;
}

// ------------------------------------------------------------------ e-mail

/** @param {string} tpl @param {Record<string, string>} vars */
const fill = (tpl, vars) => tpl.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));

/** @param {number} v @param {string} cur */
const fmtMoney = (v, cur) => `${new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v).replace(/\u202f|\u00a0/g, ' ')} ${cur === 'MAD' ? 'DH' : cur}`;

// ------------------------------------------------------------------ quotes of online bookings (promo-orders.js)

/** The client of the commercial module with this address, created when there is none. @param {any} o service_orders row @param {any} me */
async function clientOfOrder(o, me) {
  const found = await one('SELECT id FROM biz_clients WHERE lower(email) = $1 ORDER BY active DESC, id LIMIT 1', [o.email]);
  if (found) return found.id;
  const row = await createRow('clients', { type: o.company ? 'company' : 'individual', name: o.company || o.name, contact_name: o.company ? o.name : '', email: o.email, phone: o.phone, currency: 'MAD', payment_terms: 30, active: true }, me);
  return row.id;
}

/** Client file of a CRM contact, created when nobody has this address yet. @param {{ email: string, name: string, company: string, phone: string }} p @param {any} me @returns {Promise<number>} */
export const clientOfContact = async (p, me) =>
  p.email
    ? clientOfOrder({ ...p, email: p.email.toLowerCase() }, me)
    : (await createRow('clients', { type: p.company ? 'company' : 'individual', name: p.company || p.name, contact_name: p.company ? p.name : '', phone: p.phone, currency: 'MAD', payment_terms: 30, active: true }, me)).id;

/** Quote fields of a booking. The price on the website is what the client pays, so it includes VAT. @param {any} o @param {any} biz */
async function orderLines(o, biz) {
  const service = o.service_id ? await one('SELECT title_fr, title_en FROM services WHERE id = $1', [o.service_id]) : null;
  const name = str(service?.title_fr || service?.title_en || o.service_title);
  const percent = o.discount_type === 'percent';
  return {
    subject: name,
    tax_mode: 'ttc',
    lines: [{ kind: 'item', name, description: `Réservation en ligne n° ${o.id}`, qty: 1, unit: 'forfait', price: o.subtotal, tax_rate: biz.tax_rate }],
    // Below the coupon's minimum there is no discount at all.
    discount_type: o.discount > 0 && percent ? 'percent' : 'amount',
    discount_value: o.discount > 0 ? (percent ? o.discount_value : o.discount) : 0,
  };
}

/**
 * Quote (devis) of a booking that has a price. Called again, it returns the same quote.
 * @param {any} o service_orders row @param {{ id: number, name: string } | null} me null when the client booked it @returns {Promise<number>} document id
 */
export async function quoteOfOrder(o, me) {
  const existing = o.quote_id ? await scalar('SELECT id FROM biz_documents WHERE id = $1', [o.quote_id]) : null;
  if (existing) return Number(existing);
  if (o.subtotal === null) fail(422, 'amount_required');
  const biz = await bizSettings();
  const user = me || { name: 'Site web' };
  const offer = !(o.discount > 0) ? '' : o.discount_source === 'referral' ? 'Remise : parrainage.' : `Remise : code promo ${o.coupon_code}.`;
  const f = await docFields(
    { ...(await orderLines(o, biz)), client_id: await clientOfOrder(o, user), currency: 'MAD', status: 'draft', notes: [offer, biz.footer.notes].filter(Boolean).join('\n'), terms: biz.footer.quote_terms },
    'quote',
    biz,
  );
  for (let attempt = 0; ; attempt++) {
    try {
      const { id, created } = await tx(async (c) => {
        // Two requests for the same booking wait here for each other: only the first one creates the quote.
        const now = (await c.query('SELECT quote_id FROM service_orders WHERE id = $1 FOR UPDATE', [o.id])).rows[0];
        // A separate query, to see a quote saved while waiting for the lock.
        if (now?.quote_id && (await c.query('SELECT 1 FROM biz_documents WHERE id = $1', [now.quote_id])).rowCount) return { id: now.quote_id, created: false };
        const d = await insertDoc(c, 'quote', { ...f }, me, biz);
        await c.query('UPDATE service_orders SET quote_id = $2 WHERE id = $1', [o.id, d.id]);
        return { id: d.id, created: true };
      });
      if (created) await logActivity(user, 'created', 'quote', id, `${docLabel(await getDoc(id))} (réservation n° ${o.id})`);
      return id;
    } catch (e) {
      // Another quote took the number at the same moment: take the next one.
      if (/** @type {any} */ (e)?.code !== 'duplicate_number' || attempt >= 3) throw e;
    }
  }
}

/**
 * The team changed the price of a booking: change its quote too, unless the client answered it or someone edited it by hand.
 * @param {any} o service_orders row, with the new price @param {number | null} before previous total @param {any} me
 */
export async function repriceOrderQuote(o, before, me) {
  const doc = o.quote_id ? await getDoc(o.quote_id) : null;
  if (!doc || o.subtotal === null || !['draft', 'sent'].includes(doc.status) || Math.abs(doc.total - Number(before)) > 0.02) return;
  const f = await docFields(await orderLines(o, await bizSettings()), 'quote', await bizSettings(), doc);
  const cols = ['tax_mode', 'lines', 'discount_type', 'discount_value', 'subtotal', 'discount_total', 'total_ht', 'total_tax', 'total'];
  await query(`UPDATE biz_documents SET ${cols.map((k, i) => `${k} = $${i + 2}`).join(', ')}, updated_at = LOCALTIMESTAMP(0) WHERE id = $1`, [doc.id, ...cols.map((k) => f[k])]);
  await logActivity(me, 'updated', 'quote', doc.id, docLabel(await getDoc(doc.id)));
}

/** Everything needed to print and send a quote, with its public link. @param {number} id */
export async function quoteToSend(id) {
  const doc = await getDoc(id);
  const party = await one('SELECT * FROM biz_clients WHERE id = $1', [doc.client_id]);
  return { doc, party, biz: await bizSettings(), token: await shareToken(doc) };
}

/** @param {any} doc @param {string} to @param {any} me */
export async function quoteSent(doc, to, me) {
  await query(`UPDATE biz_documents SET sent_at = LOCALTIMESTAMP(0), status = CASE WHEN status = 'draft' THEN 'sent' ELSE status END WHERE id = $1`, [doc.id]);
  await logActivity(me || { name: 'Site web' }, 'sent', 'quote', doc.id, `${docLabel(doc)} → ${to}`);
}

// ------------------------------------------------------------------ router

/**
 * Admin: /api/admin/biz/...
 * @param {import('node:http').IncomingMessage & { body?: unknown }} req
 * @param {import('node:http').ServerResponse} res
 * @param {{ id: number, name: string, role?: string }} me
 * @param {string[]} seg
 * @param {string} method
 */
export async function bizRoute(req, res, me, seg, method) {
  const resource = seg[2] || '';
  const idSeg = seg[3] || '';
  const id = /^\d+$/.test(idSeg) ? Number(idSeg) : null;
  const action = id ? seg[4] || '' : idSeg;
  const q = queryOf(req);
  const input = method === 'GET' || method === 'DELETE' ? {} : await jsonBody(req);
  const ok = (/** @type {unknown} */ data, status = 200) => sendJson(res, status, data);

  switch (resource) {
    // ------------------------------------------------------------ settings
    case 'settings': {
      if (!id && action === 'apply-vat' && method === 'POST') {
        const rate = Math.min(100, Math.max(0, num(input.rate, NaN)));
        if (!Number.isFinite(rate)) fail(422, 'invalid_rate');
        const from = input.from_rate === null || input.from_rate === undefined || input.from_rate === '' ? null : num(input.from_rate, NaN);
        const r =
          from === null || !Number.isFinite(from)
            ? await query('UPDATE biz_items SET tax_rate = $1, updated_at = LOCALTIMESTAMP(0) WHERE NOT tax_exempt', [rate])
            : await query('UPDATE biz_items SET tax_rate = $1, updated_at = LOCALTIMESTAMP(0) WHERE NOT tax_exempt AND tax_rate = $2', [rate, from]);
        await logActivity(me, 'updated', 'item', null, `TVA ${rate} % appliquée à ${r.rowCount} article(s)`);
        return ok({ ok: true, updated: r.rowCount });
      }
      if (action) break;
      if (method === 'GET') {
        return ok({
          settings: await bizSettings(),
          defaults: BIZ_DEFAULTS,
          meta: { currencies: CURRENCIES, tax_rates: TAX_RATES, methods: METHODS, column_keys: COLUMN_KEYS, mail: mailConfigured(), statuses: STATUSES },
        });
      }
      if (method === 'PUT') {
        const b = sanitizeBiz(input.settings ?? input);
        await settingSet('biz', b);
        await logActivity(me, 'updated', 'biz_settings', null, 'Paramètres & modèles');
        return ok({ ok: true, settings: b });
      }
      break;
    }

    // ------------------------------------------------------------ overview / stats
    case 'overview':
      if (method === 'GET') return ok(overviewFor(me.role, await overview(q)));
      break;
    case 'stats':
      if (method === 'GET') return ok(await statistics(q));
      break;

    // ------------------------------------------------------------ clients & suppliers
    case 'clients':
    case 'suppliers': {
      const isClient = resource === 'clients';
      const def = TABLES[resource];
      if (isClient && action) {
        const done = await clientCardsRoute(req, me, method, id, action, seg[id ? 5 : 4] || '', input);
        if (done) return ok(done);
        break;
      }
      if (!id && method === 'GET') {
        const list = await rows(`SELECT * FROM ${def.table} ORDER BY ${def.order}`);
        const bal = isClient ? await clientBalances() : await supplierDebts();
        return ok({
          items: list.map((r) => ({ ...r, ...(bal.get(Number(r.id)) || (isClient ? { invoiced: 0, paid: 0, credited: 0, open_credit: 0, remaining: 0, overdue: 0, count: 0, last_date: null } : { debt: Number(r.opening_balance) || 0, overdue: 0, purchased: 0, paid: 0, count: 0, next_due: null })) })),
        });
      }
      if (!id && method === 'POST') {
        const item = await createRow(resource, input, me);
        if (isClient) await closeForm(input.form_id, item.id);
        return ok({ item }, 201);
      }
      if (id && !action && method === 'GET') {
        const item = await one(`SELECT * FROM ${def.table} WHERE id = $1`, [id]);
        if (!item) fail(404, 'not_found');
        const docs = await listDocs({ where: [isClient ? 'd.client_id = $1' : 'd.supplier_id = $1'], params: [id] });
        const payments = await rows(
          `SELECT p.*, d.number, d.type, d.currency FROM biz_payments p JOIN biz_documents d ON d.id = p.document_id WHERE ${isClient ? 'd.client_id' : 'd.supplier_id'} = $1 ORDER BY p.date DESC, p.id DESC`,
          [id],
        );
        const expenses = isClient ? [] : (await rows('SELECT * FROM biz_expenses WHERE supplier_id = $1 ORDER BY date DESC', [id])).map((e) => decorateExpense(e));
        const bal = isClient ? (await clientBalances()).get(id) : (await supplierDebts()).get(id);
        return ok({ item: { ...item, ...(bal || {}) }, documents: docs, payments, expenses });
      }
      if (id && !action && (method === 'PUT' || method === 'PATCH')) {
        const item = await updateRow(resource, id, input, me);
        if (isClient) await closeForm(input.form_id, id);
        return ok({ item });
      }
      if (id && !action && method === 'DELETE') {
        const used = Number(await scalar(`SELECT COUNT(*) FROM biz_documents WHERE ${isClient ? 'client_id' : 'supplier_id'} = $1`, [id]));
        const usedExp = isClient ? 0 : Number(await scalar('SELECT COUNT(*) FROM biz_expenses WHERE supplier_id = $1', [id]));
        if (used + usedExp > 0) {
          // keep history: archive instead of deleting
          await query(`UPDATE ${def.table} SET active = false, updated_at = LOCALTIMESTAMP(0) WHERE id = $1`, [id]);
          return ok({ ok: true, archived: true });
        }
        const r = await one(`DELETE FROM ${def.table} WHERE id = $1 RETURNING name`, [id]);
        if (!r) fail(404, 'not_found');
        await logActivity(me, 'deleted', def.entity, id, String(r.name));
        return ok({ ok: true });
      }
      break;
    }

    // ------------------------------------------------------------ lines written by the AI
    case 'designations':
      if (!idSeg && method === 'POST') return ok(await writeDesignations(me, input));
      break;

    // ------------------------------------------------------------ catalogue & stock
    case 'items': {
      if (!id && method === 'GET') return ok({ items: await itemsWithStock() });
      if (!id && method === 'POST') return ok({ item: await createRow('items', input, me) }, 201);
      if (id && action === 'moves' && method === 'GET') {
        return ok({
          items: await rows(
            `SELECT m.*, d.type AS doc_type, d.number AS doc_number, u.name AS user_name FROM biz_stock_moves m
             LEFT JOIN biz_documents d ON d.id = m.document_id LEFT JOIN users u ON u.id = m.created_by
             WHERE m.item_id = $1 ORDER BY m.date DESC, m.id DESC LIMIT 300`,
            [id],
          ),
        });
      }
      if (id && action === 'adjust' && method === 'POST') {
        const item = await one('SELECT * FROM biz_items WHERE id = $1', [id]);
        if (!item) fail(404, 'not_found');
        let qty = num(input.qty, NaN);
        if (input.mode === 'set') {
          const cur = Number(item.stock_initial) + Number(await scalar('SELECT COALESCE(SUM(qty), 0) FROM biz_stock_moves WHERE item_id = $1', [id]));
          qty = num(input.qty, NaN) - cur;
        }
        if (!Number.isFinite(qty) || qty === 0) fail(422, 'invalid_quantity');
        const reason = oneOf(input.reason, ['adjustment', 'inventory', 'loss', 'return', 'purchase', 'usage'], 'adjustment');
        await query('INSERT INTO biz_stock_moves (item_id, qty, reason, note, date, created_by) VALUES ($1,$2,$3,$4,$5,$6)', [
          id,
          round3(qty),
          reason,
          str(input.note).slice(0, 255),
          isoDate(input.date) || today(),
          me.id,
        ]);
        await logActivity(me, 'updated', 'stock', id, `${item.name} : ${qty > 0 ? '+' : ''}${round3(qty)} ${item.unit}`);
        return ok({ ok: true, item: (await itemsWithStock()).find((i) => Number(i.id) === id) });
      }
      if (id && !action && method === 'GET') {
        const item = (await itemsWithStock()).find((i) => Number(i.id) === id);
        return item ? ok({ item }) : fail(404, 'not_found');
      }
      if (id && !action && (method === 'PUT' || method === 'PATCH')) return ok({ item: await updateRow('items', id, input, me) });
      if (id && !action && method === 'DELETE') {
        const r = await one('DELETE FROM biz_items WHERE id = $1 RETURNING name', [id]);
        if (!r) fail(404, 'not_found');
        await query('DELETE FROM biz_stock_moves WHERE item_id = $1 AND document_id IS NULL', [id]);
        await logActivity(me, 'deleted', 'item', id, String(r.name));
        return ok({ ok: true });
      }
      break;
    }

    // ------------------------------------------------------------ staff
    case 'staff': {
      if (!id && method === 'GET') {
        const list = await rows(
          `SELECT s.*, u.email AS user_email, u.role AS user_role,
             (SELECT COUNT(*)::int FROM biz_documents d WHERE d.staff_id = s.id) AS documents,
             (SELECT COUNT(*)::int FROM biz_hr_documents h WHERE h.staff_id = s.id) AS hr_documents
           FROM biz_staff s LEFT JOIN users u ON u.id = s.user_id ORDER BY ${TABLES.staff.order}`,
        );
        const users = await rows('SELECT id, name, email, role FROM users ORDER BY name');
        return ok({ items: list, users });
      }
      if (!id && method === 'POST') return ok({ item: await createRow('staff', input, me) }, 201);
      if (id && !action && method === 'GET') {
        const item = await one('SELECT * FROM biz_staff WHERE id = $1', [id]);
        if (!item) fail(404, 'not_found');
        return ok({ item, documents: await listDocs({ where: ['d.staff_id = $1'], params: [id], limit: 100 }) });
      }
      if (id && !action && (method === 'PUT' || method === 'PATCH')) return ok({ item: await updateRow('staff', id, input, me) });
      if (id && !action && method === 'DELETE') {
        const r = await one('DELETE FROM biz_staff WHERE id = $1 RETURNING name', [id]);
        if (!r) fail(404, 'not_found');
        await query('UPDATE biz_documents SET staff_id = NULL WHERE staff_id = $1', [id]);
        // HR documents keep a copy of the employee's details: they stay in the history.
        await query('UPDATE biz_hr_documents SET staff_id = NULL WHERE staff_id = $1', [id]);
        await logActivity(me, 'deleted', 'staff', id, String(r.name));
        return ok({ ok: true });
      }
      break;
    }

    // ------------------------------------------------------------ expenses
    case 'expenses': {
      if (!id && method === 'GET') {
        const where = [];
        const params = [];
        const from = isoDate(q.from);
        const to = isoDate(q.to);
        if (from) where.push(`e.date >= $${params.push(from)}`);
        if (to) where.push(`e.date <= $${params.push(to)}`);
        const list = await rows(
          `SELECT e.*, s.name AS supplier_name, (SELECT MAX(p.date) FROM biz_expense_payments p WHERE p.expense_id = e.id) AS paid_on
             FROM biz_expenses e LEFT JOIN biz_suppliers s ON s.id = e.supplier_id ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY e.date DESC, e.id DESC LIMIT 5000`,
          params,
        );
        const now = today();
        return ok({ items: list.map((e) => decorateExpense(e, now)) });
      }
      if (!id && method === 'POST') return ok({ item: decorateExpense(await createRow('expenses', input, me)) }, 201);
      if (id && !action && (method === 'PUT' || method === 'PATCH')) return ok({ item: decorateExpense(await updateRow('expenses', id, input, me)) });
      if (id && !action && method === 'DELETE') {
        const r = await one('DELETE FROM biz_expenses WHERE id = $1 RETURNING description, category', [id]);
        if (!r) fail(404, 'not_found');
        await logActivity(me, 'deleted', 'expense', id, String(r.description || r.category));
        return ok({ ok: true });
      }
      break;
    }

    // ------------------------------------------------------------ payments
    case 'payments': {
      if (!id && method === 'GET') {
        const where = [];
        const params = [];
        const kind = str(q.kind) === 'out' ? 'purchase' : 'invoice';
        where.push(`d.type = $${params.push(kind)}`);
        if (intOrNull(q.client_id)) where.push(`d.client_id = $${params.push(intOrNull(q.client_id))}`);
        if (intOrNull(q.supplier_id)) where.push(`d.supplier_id = $${params.push(intOrNull(q.supplier_id))}`);
        if (intOrNull(q.document_id)) where.push(`p.document_id = $${params.push(intOrNull(q.document_id))}`);
        const from = isoDate(q.from);
        const to = isoDate(q.to);
        if (from) where.push(`p.date >= $${params.push(from)}`);
        if (to) where.push(`p.date <= $${params.push(to)}`);
        const s = str(q.q).trim();
        if (s) where.push(`(d.number ILIKE $${params.push(`%${s}%`)} OR c.name ILIKE $${params.length} OR s.name ILIKE $${params.length} OR p.reference ILIKE $${params.length})`);
        const list = await rows(
          `SELECT p.*, d.number, d.type, d.currency, d.fx_rate, d.total AS doc_total, d.client_id, d.supplier_id,
             COALESCE(c.name, s.name, '') AS party_name, u.name AS user_name
           FROM biz_payments p JOIN biz_documents d ON d.id = p.document_id
           LEFT JOIN biz_clients c ON c.id = d.client_id LEFT JOIN biz_suppliers s ON s.id = d.supplier_id
           LEFT JOIN users u ON u.id = p.created_by
           WHERE ${where.join(' AND ')} ORDER BY p.date DESC, p.id DESC LIMIT 5000`,
          params,
        );
        return ok({ items: list });
      }
      if (!id && method === 'POST') {
        const docId = intOrNull(input.document_id);
        if (!docId) fail(422, 'document_required');
        const d = await getDoc(docId);
        if (!['invoice', 'purchase'].includes(d.type) || ['draft', 'cancelled'].includes(d.status)) fail(422, 'not_payable');
        const amount = round2(num(input.amount));
        if (!(amount > 0)) fail(422, 'invalid_amount');
        if (amount > d.remaining + 0.005) fail(422, 'amount_exceeds_balance', { remaining: d.remaining });
        const next = isoDate(input.due_date);
        const p = await one(
          'INSERT INTO biz_payments (document_id, date, amount, method, reference, notes, due_date, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *',
          [docId, isoDate(input.date) || today(), amount, oneOf(input.method, METHODS, 'transfer'), str(input.reference).slice(0, 120), str(input.notes).slice(0, 2000), next, me.id],
        );
        // Next Échéance for what is left to pay.
        if (next && amount < d.remaining - 0.005) await query('UPDATE biz_documents SET due_date = $1, updated_at = LOCALTIMESTAMP(0) WHERE id = $2', [next, docId]);
        await logActivity(me, 'paid', 'payment', docId, `${fmtMoney(amount, d.currency)} — ${docLabel(d)}`);
        return ok({ item: p, document: await getDoc(docId) }, 201);
      }
      if (id && !action && method === 'DELETE') {
        const p = await one('DELETE FROM biz_payments WHERE id = $1 RETURNING *', [id]);
        if (!p) fail(404, 'not_found');
        const d = await getDoc(Number(p.document_id));
        if (d.status === 'paid' && d.remaining > 0.005) await query(`UPDATE biz_documents SET status = 'unpaid' WHERE id = $1`, [d.id]);
        await logActivity(me, 'deleted', 'payment', d.id, `${fmtMoney(Number(p.amount), d.currency)} — ${docLabel(d)}`);
        return ok({ ok: true, document: await getDoc(d.id) });
      }
      break;
    }

    // ------------------------------------------------------------ documents
    case 'documents':
      return documentsRoute(req, res, me, id, action, method, q, input);

    // ------------------------------------------------------------ contracts (finance) & HR documents (staff section, see roles.js)
    case 'contracts':
      return (await import('./contracts.js')).contractsRoute(req, res, me, id, action, method, q, input);
    case 'hr-documents':
      return (await import('./hr-documents.js')).hrDocumentsRoute(req, res, me, id, action, method, q, input);
  }
  fail(404, 'not_found');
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
async function documentsRoute(req, res, me, id, action, method, q, input) {
  const ok = (/** @type {unknown} */ data, status = 200) => sendJson(res, status, data);
  const biz = await bizSettings();

  if (!id && action === 'next-number' && method === 'GET') {
    const type = oneOf(q.type, DOC_TYPES, 'invoice');
    return ok(await nextNumber(null, type, isoDate(q.date) || today(), biz));
  }

  if (!id && !action && method === 'GET') {
    const where = [];
    const params = [];
    const type = str(q.type);
    if (type) where.push(`d.type = $${params.push(oneOf(type, DOC_TYPES, 'invoice'))}`);
    if (intOrNull(q.client_id)) where.push(`d.client_id = $${params.push(intOrNull(q.client_id))}`);
    if (intOrNull(q.supplier_id)) where.push(`d.supplier_id = $${params.push(intOrNull(q.supplier_id))}`);
    const from = isoDate(q.from);
    const to = isoDate(q.to);
    if (from) where.push(`d.date >= $${params.push(from)}`);
    if (to) where.push(`d.date <= $${params.push(to)}`);
    const s = str(q.q).trim();
    if (s) where.push(`(d.number ILIKE $${params.push(`%${s}%`)} OR c.name ILIKE $${params.length} OR s.name ILIKE $${params.length} OR d.subject ILIKE $${params.length} OR d.po_number ILIKE $${params.length})`);
    let list = await listDocs({ where, params, lines: str(q.lines) === '1' });
    const balance = str(q.balance);
    if (balance === 'open') list = list.filter((d) => d.remaining > 0.005);
    if (balance === 'partial') list = list.filter((d) => d.partial);
    if (balance === 'overdue') list = list.filter((d) => d.days_overdue > 0);
    const status = str(q.status);
    if (status) list = list.filter((d) => d.effective_status === status || d.status === status);
    return ok({ items: list });
  }

  if (!id && !action && method === 'POST') {
    const type = oneOf(input.type, DOC_TYPES, '');
    if (!type) fail(422, 'invalid_type');
    const f = await docFields(input, type, biz);
    if (f.number) f.__explicit = true;
    const d = await tx(async (c) => {
      const row = await insertDoc(c, type, f, me, biz);
      if (row.status === 'paid') await settleBalance(c, row.id, me);
      return row;
    });
    // Quote made from a deal of the CRM.
    if (type === 'quote' && intOrNull(input.deal_id)) await query(`UPDATE crm_deals SET quote_id = $1, quote_status = '' WHERE id = $2 AND quote_id IS NULL`, [d.id, intOrNull(input.deal_id)]);
    const full = await getDoc(d.id);
    await logActivity(me, 'created', type, d.id, docLabel(full));
    return ok({ item: full }, 201);
  }

  if (!id && action === 'group' && method === 'POST') {
    // Factures groupées: several delivery notes (BL) of one client -> one invoice.
    const ids = [...new Set((Array.isArray(input.ids) ? input.ids : []).map(intOrNull).filter(Boolean))].slice(0, 100);
    if (!ids.length) fail(422, 'nothing_selected');
    const bls = await listDocs({ where: ["d.type = 'delivery'", 'd.id = ANY($1)'], params: [ids], lines: true, order: 'd.date ASC, d.id ASC' });
    if (bls.length !== ids.length) fail(404, 'not_found');
    if (bls.some((b) => b.status === 'invoiced' || b.status === 'cancelled' || b.invoice_id)) fail(422, 'already_invoiced');
    if (new Set(bls.map((b) => b.client_id)).size > 1) fail(422, 'mixed_clients');
    if (new Set(bls.map((b) => b.currency)).size > 1) fail(422, 'mixed_currencies');
    /** @type {Line[]} */
    const lines = [];
    for (const b of bls) {
      lines.push({ kind: 'section', name: `${b.number} du ${b.date.split('-').reverse().join('/')}` });
      for (const l of b.lines) if (l.kind === 'item') lines.push(l);
    }
    const first = bls[0];
    const f = await docFields(
      {
        client_id: first.client_id,
        date: isoDate(input.date) || today(),
        subject: str(input.subject) || `Facturation des bons de livraison ${bls.map((b) => b.number).join(', ')}`.slice(0, 255),
        currency: first.currency,
        fx_rate: first.fx_rate,
        tax_mode: first.tax_mode,
        payment_method: first.payment_method,
        lines,
        status: 'pending',
        terms: biz.footer.terms,
      },
      'invoice',
      biz,
    );
    f.source_ids = JSON.stringify(bls.map((b) => b.id));
    f.options = JSON.stringify({ ...(parseJson(f.options, {}) || {}), skip_stock: true, grouped: true });
    const inv = await tx(async (c) => {
      const row = await insertDoc(c, 'invoice', f, me, biz);
      await c.query(`UPDATE biz_documents SET status = 'invoiced', invoice_id = $1, updated_at = LOCALTIMESTAMP(0) WHERE id = ANY($2)`, [row.id, ids]);
      return row;
    });
    const full = await getDoc(inv.id);
    await logActivity(me, 'converted', 'invoice', inv.id, `${docLabel(full)} (${bls.length} BL)`);
    return ok({ item: full }, 201);
  }

  if (!id) fail(404, 'not_found');
  const doc = await getDoc(id);

  if (!action && method === 'GET') {
    const payments = await rows('SELECT p.*, u.name AS user_name FROM biz_payments p LEFT JOIN users u ON u.id = p.created_by WHERE p.document_id = $1 ORDER BY p.date ASC, p.id ASC', [id]);
    const related = await rows(
      `SELECT id, type, number, date, total, status, currency FROM biz_documents
       WHERE id <> $1 AND (source_id = $1 OR invoice_id = $1 OR id = $2 OR id = $3 OR (source_ids IS NOT NULL AND source_ids <> '' AND source_ids::jsonb @> to_jsonb($1::int)) OR id = ANY($4))
       ORDER BY date ASC, id ASC`,
      [id, doc.source_id || 0, doc.invoice_id || 0, doc.source_ids.length ? doc.source_ids : [0]],
    );
    const party = doc.type === 'purchase'
      ? await one('SELECT * FROM biz_suppliers WHERE id = $1', [doc.supplier_id])
      : await one('SELECT * FROM biz_clients WHERE id = $1', [doc.client_id]);
    doc.verify = await verificationFor('biz_document', doc, { recent: true, userId: me?.id ?? null });
    return ok({ item: doc, payments, related, party });
  }

  // Authenticity QR: GET details, POST new token (the old QR stops working), DELETE revoke.
  if (action === 'verify') return ok({ verify: await verificationAction('biz_document', doc, method, me, { entity: doc.type, label: docLabel(doc) }) });

  if (!action && (method === 'PUT' || method === 'PATCH')) {
    const f = await docFields(input, doc.type, biz, doc);
    if (f.number && f.number !== doc.number) {
      const taken = await scalar('SELECT 1 FROM biz_documents WHERE type = $1 AND number = $2 AND id <> $3', [doc.type, f.number, id]);
      if (taken) fail(409, 'duplicate_number');
      f.seq = Number((f.number.match(/(\d+)\D*$/) || [])[1] || doc.seq);
    } else delete f.number;
    const markPaid = f.status === 'paid' && (doc.type === 'invoice' || doc.type === 'purchase');
    await tx(async (c) => {
      const cols = Object.keys(f);
      const r = await c.query(
        `UPDATE biz_documents SET ${cols.map((k, i) => `${k} = $${i + 1}`).join(', ')}, updated_at = LOCALTIMESTAMP(0) WHERE id = $${cols.length + 1} RETURNING *`,
        [...cols.map((k) => f[k]), id],
      );
      await syncStock(c, r.rows[0]);
      if (markPaid) await settleBalance(c, id, me);
    });
    const full = await getDoc(id);
    const statusChanged = input.status !== undefined && input.status !== doc.status;
    await logActivity(me, statusChanged ? 'status' : 'updated', doc.type, id, `${docLabel(full)}${statusChanged ? ` → ${STATUS_FR[full.effective_status] || full.effective_status}` : ''}`);
    return ok({ item: full });
  }

  if (!action && method === 'DELETE') {
    if (doc.paid > 0) fail(409, 'has_payments');
    const credits = Number(await scalar(`SELECT COUNT(*) FROM biz_documents WHERE type = 'credit' AND invoice_id = $1`, [id]));
    if (credits) fail(409, 'in_use');
    await tx(async (c) => {
      await c.query('DELETE FROM biz_stock_moves WHERE document_id = $1', [id]);
      // Grouped / converted BL go back to "delivered"; a converted quote goes back to "accepted".
      await c.query(`UPDATE biz_documents SET status = 'delivered', invoice_id = NULL WHERE type = 'delivery' AND invoice_id = $1`, [id]);
      if (doc.source_id) {
        await c.query(`UPDATE biz_documents SET status = 'accepted' WHERE id = $1 AND type = 'quote' AND status = 'invoiced'`, [doc.source_id]);
        await c.query(`UPDATE biz_documents SET status = 'delivered', invoice_id = NULL WHERE id = $1 AND type = 'delivery' AND invoice_id = $2`, [doc.source_id, id]);
      }
      await c.query('DELETE FROM biz_payments WHERE document_id = $1', [id]);
      await forgetVerifications(c, 'biz_document', id);
      await c.query('DELETE FROM biz_documents WHERE id = $1', [id]);
    });
    await logActivity(me, 'deleted', doc.type, id, docLabel(doc));
    return ok({ ok: true });
  }

  if (action === 'duplicate' && method === 'POST') {
    const f = await docFields({ ...doc, number: '', date: today(), due_date: '', status: DEFAULT_STATUS[doc.type], options: doc.options }, doc.type, biz);
    delete f.number;
    f.options = JSON.stringify({ ...doc.options, skip_stock: false, grouped: false });
    const d = await tx((c) => insertDoc(c, doc.type, f, me, biz));
    const full = await getDoc(d.id);
    await logActivity(me, 'created', doc.type, d.id, `${docLabel(full)} (copie de ${doc.number})`);
    return ok({ item: full }, 201);
  }

  if (action === 'convert' && method === 'POST') {
    const to = oneOf(input.to, DOC_TYPES, '');
    /** @type {Record<string, string[]>} */
    const allowed = { quote: ['invoice', 'delivery'], delivery: ['invoice'], invoice: ['credit', 'delivery'], credit: [], purchase: [] };
    if (!to || !allowed[doc.type].includes(to)) fail(422, 'not_convertible');
    if (doc.type === 'delivery' && (doc.status === 'invoiced' || doc.invoice_id)) fail(422, 'already_invoiced');
    const f = await docFields(
      {
        client_id: doc.client_id,
        staff_id: doc.staff_id,
        date: today(),
        subject: doc.subject,
        po_number: doc.po_number,
        payment_method: doc.payment_method,
        currency: doc.currency,
        fx_rate: doc.fx_rate,
        tax_mode: doc.tax_mode,
        lines: doc.lines,
        discount_type: doc.discount_type,
        discount_value: doc.discount_value,
        notes: doc.notes,
        terms: to === 'invoice' ? biz.footer.terms : to === 'quote' ? biz.footer.quote_terms : '',
        status: DEFAULT_STATUS[to],
        invoice_id: to === 'credit' ? doc.id : null,
      },
      to,
      biz,
    );
    f.source_id = doc.id;
    /** @type {Record<string, any>} */
    const opts = {};
    if (doc.type === 'delivery' && to === 'invoice') opts.skip_stock = true; // stock already left with the BL
    if (doc.type === 'invoice' && to === 'delivery') opts.skip_stock = true; // stock already left with the invoice
    if (to === 'credit') opts.restock = input.restock === true;
    f.options = JSON.stringify({ ...(parseJson(f.options, {}) || {}), ...opts });
    const d = await tx(async (c) => {
      const row = await insertDoc(c, to, f, me, biz);
      if (doc.type === 'quote') await c.query(`UPDATE biz_documents SET status = $1, updated_at = LOCALTIMESTAMP(0) WHERE id = $2`, [to === 'invoice' ? 'invoiced' : 'accepted', doc.id]);
      if (doc.type === 'delivery') await c.query(`UPDATE biz_documents SET status = 'invoiced', invoice_id = $1, updated_at = LOCALTIMESTAMP(0) WHERE id = $2`, [row.id, doc.id]);
      return row;
    });
    const full = await getDoc(d.id);
    await logActivity(me, 'converted', to, d.id, `${doc.number} → ${full.number}`);
    return ok({ item: full }, 201);
  }

  if (action === 'share') {
    if (method === 'POST') {
      const token = await shareToken(doc);
      await logActivity(me, 'shared', doc.type, id, docLabel(doc));
      return ok({ token, url: `${originOf(req)}/doc/${token}` });
    }
    if (method === 'DELETE') {
      await query('UPDATE biz_documents SET share_token = NULL WHERE id = $1', [id]);
      return ok({ ok: true });
    }
  }

  if (action === 'email' && method === 'POST') {
    if (!mailConfigured()) fail(503, 'mail_not_configured');
    const to = str(input.to).split(/[,;\s]+/).filter(Boolean).slice(0, 5);
    if (!to.length || !to.every(isEmail)) fail(422, 'invalid_email');
    const cc = str(input.cc).split(/[,;\s]+/).filter(Boolean).slice(0, 5);
    if (cc.length && !cc.every(isEmail)) fail(422, 'invalid_email');
    const vars = {
      type: DOC_LABEL[doc.type],
      type_lower: `${doc.type === 'invoice' || doc.type === 'quote' ? 'la ' : 'le '}${DOC_LABEL[doc.type].toLowerCase()}`.replace('la devis', 'le devis'),
      number: doc.number,
      company: biz.company.name,
      client: doc.party_name || '',
      total: fmtMoney(doc.total, doc.currency),
      due_date: doc.due_date ? doc.due_date.split('-').reverse().join('/') : '',
    };
    const subject = (str(input.subject).trim() || fill(biz.email.subject, vars)).slice(0, 200);
    let text = (str(input.message).trim() || fill(biz.email.body, vars)).slice(0, 10000);
    if (input.include_link && doc.share_token) text += `\n\nConsulter en ligne : ${originOf(req)}/doc/${doc.share_token}`;
    /** @type {Array<{ filename: string, content: Buffer, contentType: string }>} */
    const attachments = [];
    const pdf = str(input.pdf).replace(/^data:application\/pdf;base64,/, '');
    if (pdf) {
      const buf = Buffer.from(pdf, 'base64');
      if (buf.length > 3.5 * 1024 * 1024 || buf.subarray(0, 4).toString() !== '%PDF') fail(422, 'invalid_attachment');
      attachments.push({ filename: `${str(input.filename).replace(/[^\w.-]+/g, '_').slice(0, 80) || doc.number}.pdf`.replace(/\.pdf\.pdf$/, '.pdf'), content: buf, contentType: 'application/pdf' });
    }
    const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.6;color:#111">${escapeHtml(text).replace(/\n/g, '<br>')}</div>`;
    await sendMail({ to: to.join(', '), cc: cc.join(', '), subject, text, html, attachments, replyTo: biz.company.email || undefined, from: process.env.SMTP_FROM ? undefined : `${biz.company.name} <${process.env.SMTP_USER}>` });
    await query(`UPDATE biz_documents SET sent_at = LOCALTIMESTAMP(0)${doc.type === 'quote' && doc.status === 'draft' ? ", status = 'sent'" : ''} WHERE id = $1`, [id]);
    await logActivity(me, 'sent', doc.type, id, `${docLabel(doc)} → ${to.join(', ')}`);
    return ok({ ok: true });
  }

  if (action === 'status' && method === 'POST') {
    const status = oneOf(input.status, STATUSES[doc.type], '');
    if (!status) fail(422, 'invalid_status');
    await tx(async (c) => {
      const r = await c.query('UPDATE biz_documents SET status = $1, updated_at = LOCALTIMESTAMP(0) WHERE id = $2 RETURNING *', [status, id]);
      await syncStock(c, r.rows[0]);
      if (status === 'paid') await settleBalance(c, id, me);
    });
    const full = await getDoc(id);
    await logActivity(me, 'status', doc.type, id, `${docLabel(full)} → ${STATUS_FR[full.effective_status] || full.effective_status}`);
    return ok({ item: full });
  }

  fail(404, 'not_found');
}

/**
 * Public read-only shared document: GET /api/doc/<token> (also contracts, client cards, and the client's form: POST)
 * The token is unguessable (144 bits); revoking it (DELETE …/share) disables the link.
 * @param {import('node:http').IncomingMessage} req
 * @param {import('node:http').ServerResponse} res
 * @param {string[]} seg
 * @param {string} method
 */
export async function publicDocRoute(req, res, seg, method) {
  const token = seg[1] || '';
  if (!['GET', 'POST'].includes(method) || !/^[A-Za-z0-9_-]{16,64}$/.test(token)) fail(404, 'not_found');
  if (method === 'POST') return submitClientForm(req, res, token);
  const row = await one(`${DOC_SELECT} WHERE d.share_token = $1`, [token]);
  if (!row) {
    // Shared contracts, client cards and client forms use the same /doc/<token> page.
    const contract = (await (await import('./contracts.js')).publicContract(token)) || (await publicClient(token, bizSettings));
    if (!contract) fail(404, 'not_found');
    return sendJson(res, 200, contract, { 'X-Robots-Tag': 'noindex, nofollow', 'Referrer-Policy': 'no-referrer' });
  }
  const d = decorate(row);
  const party = d.type === 'purchase'
    ? await one('SELECT name, contact_name, email, phone, address, city, country, ice FROM biz_suppliers WHERE id = $1', [d.supplier_id])
    : await one('SELECT name, contact_name, email, phone, address, city, country, ice, rc, rc_court, if_number, vat_number, site_number FROM biz_clients WHERE id = $1', [d.client_id]);
  const biz = await bizSettings();
  const doc = {
    id: d.id, type: d.type, number: d.number, date: d.date, due_date: d.due_date, subject: d.subject, po_number: d.po_number,
    payment_method: d.payment_method, currency: d.currency, tax_mode: d.tax_mode, lines: d.lines, discount_type: d.discount_type,
    discount_value: d.discount_value, subtotal: d.subtotal, discount_total: d.discount_total, total_ht: d.total_ht, total_tax: d.total_tax,
    total: d.total, status: d.status, effective_status: d.effective_status, notes: d.notes, terms: d.terms, options: d.options,
    paid: d.paid, credited: d.credited, remaining: d.remaining, party_name: d.party_name,
    verify: await verificationFor('biz_document', d, { public: true }),
  };
  const { company, legal, bank, branding, print, columns, footer } = biz;
  sendJson(res, 200, { document: doc, party, biz: { company, legal, bank, branding, print, columns, footer } }, { 'X-Robots-Tag': 'noindex, nofollow', 'Referrer-Policy': 'no-referrer' });
}
