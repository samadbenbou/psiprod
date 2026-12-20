// @ts-check
/**
 * Authenticity check of issued documents: the QR code printed on each quote, invoice, credit note, delivery note,
 * purchase order, contract and HR document opens /v/<token>, a page served from our database (not from the PDF),
 * so whoever holds the paper can confirm it was issued by us and compare its key data.
 *
 * doc_verifications: one active random token per document (kind + ref_id). It is created the first time an issued
 * document is read by the admin or the public share page (and back-filled once, see schema.js). Drafts get none.
 * Regenerating revokes the old token (its QR then shows "not found"); revoking leaves the document without a QR
 * until a new one is generated. Each check of the public page increments a counter (bots and repeated views of the
 * same reader within 30 minutes excluded) and keeps a short history (date, country, device, no IP).
 *
 * The page shows the document type, number, dates, client / employee name, amounts and status, the issuer's legal
 * identifiers and a fingerprint (HMAC of the key data with a server-side key) that is also printed under the QR,
 * so a reader can spot an altered copy. Never line items, notes or contact data of the client.
 */
import crypto from 'node:crypto';
import { escapeHtml, fail, header, clientIp, queryOf, str } from './http.js';
import { one, query, rateLimit, rows, scalar } from './db.js';
import { logActivity } from './activity.js';
import { parseUa } from './analytics.js';
import { bizSettings, findDoc } from './business.js';

/** @typedef {'biz_document' | 'contract' | 'hr_document'} VerifyKind */

const TOKEN_RE = /^[A-Za-z0-9_-]{20,64}$/;
const BOT_RE = /bot\b|bot\/|crawl|spider|slurp|facebookexternalhit|embedly|whatsapp|telegram|discord|slack|skypeuripreview|preview|headless|lighthouse|curl\/|wget|python-|axios|node-fetch|undici|go-http|java\/|okhttp|httpclient|libwww|selenium|playwright|puppeteer|scrapy/i;
const SALES_TYPES = ['quote', 'invoice', 'credit', 'delivery', 'purchase'];

const newToken = () => crypto.randomBytes(16).toString('base64url');

/* ------------------------------------------------------------ fingerprint */

/** @type {string} */
let fpKey = '';

/** Dedicated random key kept in `meta` (rotating SESSION_SECRET must not change printed fingerprints). */
async function fingerprintKey() {
  if (fpKey) return fpKey;
  await query(`INSERT INTO meta ("key", value) VALUES ('doc_verify_key', $1) ON CONFLICT ("key") DO NOTHING`, [crypto.randomBytes(32).toString('hex')]);
  fpKey = String(await scalar(`SELECT value FROM meta WHERE "key" = 'doc_verify_key'`));
  return fpKey;
}

/** Key data that the fingerprint seals, per kind. @param {VerifyKind} kind @param {any} r */
function sealed(kind, r) {
  const money = (/** @type {unknown} */ v) => (Number(v) || 0).toFixed(2);
  if (kind === 'hr_document') return [kind, r.id, r.type, r.number, String(r.date).slice(0, 10), r.staff_name];
  return [kind, r.id, r.type || 'contract', r.number, String(r.date).slice(0, 10), money(r.total), r.currency];
}

/** 16 hex digits in 4 groups, e.g. 7F3A-91C2-0B4E-D8A1. @param {VerifyKind} kind @param {any} r */
export async function fingerprint(kind, r) {
  const h = crypto.createHmac('sha256', await fingerprintKey()).update(sealed(kind, r).join('|')).digest('hex').slice(0, 16).toUpperCase();
  return /** @type {string[]} */ (h.match(/.{4}/g)).join('-');
}

/* ------------------------------------------------------------ tokens */

/** Is the document issued (drafts never carry a valid QR)? @param {VerifyKind} kind @param {any} r */
const issued = (kind, r) => kind === 'hr_document' || (!!r && r.status !== 'draft');

/** Latest token row of a document (the active one first). @param {VerifyKind} kind @param {number} id */
const latest = (kind, id) =>
  one(`SELECT * FROM doc_verifications WHERE kind = $1 AND ref_id = $2 ORDER BY (revoked_at IS NULL) DESC, created_at DESC LIMIT 1`, [kind, id]);

/** @param {VerifyKind} kind @param {number} id @param {number | null} userId */
async function createToken(kind, id, userId) {
  await query(`INSERT INTO doc_verifications (token, kind, ref_id, created_by) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING`, [newToken(), kind, id, userId]);
  return one(`SELECT * FROM doc_verifications WHERE kind = $1 AND ref_id = $2 AND revoked_at IS NULL`, [kind, id]);
}

/**
 * Verification block of a document payload. The token is created the first time an issued document is read
 * (never again after the admin revoked it: then only "Generate a new QR" creates one).
 *   state: active (QR printed) | draft (not issued yet) | revoked (no QR until a new one is generated)
 * @param {VerifyKind} kind
 * @param {any} r document row (id, status, type, number, date, total, currency…)
 * @param {{ public?: boolean, recent?: boolean, userId?: number | null }} [o] public: only what the shared page needs
 */
export async function verificationFor(kind, r, o = {}) {
  try {
    let v = await latest(kind, r.id);
    if (!v && issued(kind, r)) v = await createToken(kind, r.id, o.userId ?? null);
    const active = !!v && !v.revoked_at && issued(kind, r);
    /** @type {Record<string, any>} */
    const out = { state: active ? 'active' : !issued(kind, r) ? 'draft' : 'revoked' };
    if (active) {
      out.token = v.token;
      out.path = `/v/${v.token}`;
      out.fingerprint = await fingerprint(kind, r);
    }
    if (o.public) return out;
    out.checks = active ? Number(v.checks) || 0 : 0;
    out.last_check_at = active ? v.last_check_at : null;
    out.created_at = active ? v.created_at : null;
    out.revoked_at = v?.revoked_at || null;
    if (o.recent && active) {
      out.recent = await rows(`SELECT created_at AS at, country, device FROM doc_verification_checks WHERE token = $1 ORDER BY id DESC LIMIT 8`, [v.token]);
    }
    return out;
  } catch (e) {
    // Before the table exists (first deployment) the document must still open.
    console.error('PSIPROD verify:', /** @type {Error} */ (e)?.message);
    return { state: 'unavailable' };
  }
}

/**
 * Admin actions on /…/<id>/verify: GET (details + recent checks), POST (new token, the old one is revoked), DELETE (revoke).
 * @param {VerifyKind} kind
 * @param {any} r document row
 * @param {string} method
 * @param {{ id?: number, name?: string }} me
 * @param {{ entity: string, label: string }} log activity-log entity and label of the document
 */
export async function verificationAction(kind, r, method, me, log) {
  if (method === 'GET') return verificationFor(kind, r, { recent: true, userId: me?.id ?? null });
  if (method === 'POST') {
    if (!issued(kind, r)) fail(422, 'not_issued');
    await query(`UPDATE doc_verifications SET revoked_at = LOCALTIMESTAMP(0) WHERE kind = $1 AND ref_id = $2 AND revoked_at IS NULL`, [kind, r.id]);
    await createToken(kind, r.id, me?.id ?? null);
    await logActivity(me, 'updated', log.entity, r.id, `${log.label} — nouveau QR d’authenticité`.slice(0, 255));
    return verificationFor(kind, r, { recent: true });
  }
  if (method === 'DELETE') {
    await query(`UPDATE doc_verifications SET revoked_at = LOCALTIMESTAMP(0) WHERE kind = $1 AND ref_id = $2 AND revoked_at IS NULL`, [kind, r.id]);
    await logActivity(me, 'updated', log.entity, r.id, `${log.label} — QR d’authenticité révoqué`.slice(0, 255));
    return verificationFor(kind, r, { recent: true });
  }
  fail(404, 'not_found');
}

/** A deleted document can no longer be verified. @param {{ query: Function }} c pg client (inside the delete transaction) @param {VerifyKind} kind @param {number} id */
export async function forgetVerifications(c, kind, id) {
  await c.query(`DELETE FROM doc_verification_checks WHERE token IN (SELECT token FROM doc_verifications WHERE kind = $1 AND ref_id = $2)`, [kind, id]);
  await c.query(`DELETE FROM doc_verifications WHERE kind = $1 AND ref_id = $2`, [kind, id]);
}

/* ------------------------------------------------------------ public page texts */

/** @typedef {'fr' | 'en' | 'ar'} L */

const T = {
  title: { fr: 'Vérification d’authenticité', en: 'Authenticity check', ar: 'التحقق من صحة الوثيقة' },
  authentic: { fr: 'Document authentique', en: 'Authentic document', ar: 'وثيقة أصلية' },
  authenticVoid: { fr: 'Document authentique — annulé', en: 'Authentic document — cancelled', ar: 'وثيقة أصلية — ملغاة' },
  issuedBy: { fr: 'Émis par {company} et enregistré dans notre système.', en: 'Issued by {company} and recorded in our system.', ar: 'صادرة عن {company} ومسجلة في نظامنا.' },
  notFound: { fr: 'Document introuvable ou révoqué', en: 'Document not found or revoked', ar: 'الوثيقة غير موجودة أو تم إبطال رمزها' },
  notFoundText: {
    fr: 'Ce code de vérification ne correspond à aucun document émis par {company}, ou il a été révoqué. Le document en votre possession n’est peut-être pas authentique.',
    en: 'This verification code does not match any document issued by {company}, or it has been revoked. The document you hold may not be genuine.',
    ar: 'رمز التحقق هذا لا يطابق أي وثيقة صادرة عن {company}، أو تم إبطاله. قد لا تكون الوثيقة التي بحوزتك أصلية.',
  },
  notFoundHelp: {
    fr: 'Si vous avez reçu ce document de notre part, contactez-nous pour obtenir un exemplaire à jour :',
    en: 'If you received this document from us, contact us to get an up-to-date copy:',
    ar: 'إذا توصلت بهذه الوثيقة منا، تواصل معنا للحصول على نسخة محيّنة:',
  },
  tooMany: { fr: 'Trop de vérifications', en: 'Too many checks', ar: 'عدد كبير من عمليات التحقق' },
  tooManyText: { fr: 'Veuillez réessayer dans quelques minutes.', en: 'Please try again in a few minutes.', ar: 'يرجى المحاولة مرة أخرى بعد بضع دقائق.' },
  number: { fr: 'N°', en: 'No.', ar: 'رقم' },
  status: { fr: 'Statut', en: 'Status', ar: 'الحالة' },
  issueDate: { fr: 'Date d’émission', en: 'Issue date', ar: 'تاريخ الإصدار' },
  dueDate: { fr: 'Échéance', en: 'Due date', ar: 'تاريخ الاستحقاق' },
  validUntil: { fr: 'Valable jusqu’au', en: 'Valid until', ar: 'صالح إلى غاية' },
  deliveryDate: { fr: 'Date de livraison', en: 'Delivery date', ar: 'تاريخ التسليم' },
  client: { fr: 'Client', en: 'Client', ar: 'الزبون' },
  supplier: { fr: 'Fournisseur', en: 'Supplier', ar: 'المورد' },
  employee: { fr: 'Salarié', en: 'Employee', ar: 'الأجير' },
  jobTitle: { fr: 'Fonction', en: 'Position', ar: 'المنصب' },
  startDate: { fr: 'Date d’entrée', en: 'Start date', ar: 'تاريخ الالتحاق' },
  endDate: { fr: 'Date de sortie', en: 'End date', ar: 'تاريخ المغادرة' },
  period: { fr: 'Période', en: 'Period', ar: 'الفترة' },
  contractPeriod: { fr: 'Durée de la prestation', en: 'Service period', ar: 'مدة الخدمة' },
  totalHt: { fr: 'Total HT', en: 'Total excl. VAT', ar: 'المجموع دون الضريبة' },
  vat: { fr: 'TVA', en: 'VAT', ar: 'الضريبة على القيمة المضافة' },
  totalTtc: { fr: 'Total TTC', en: 'Total incl. VAT', ar: 'المجموع مع الضريبة' },
  creditTotal: { fr: 'Montant de l’avoir', en: 'Credit note amount', ar: 'مبلغ الإشعار الدائن' },
  netPay: { fr: 'Net à payer', en: 'Net pay', ar: 'الصافي المستحق' },
  gross: { fr: 'Salaire mensuel brut', en: 'Gross monthly salary', ar: 'الأجر الشهري الإجمالي' },
  net: { fr: 'Salaire mensuel net', en: 'Net monthly salary', ar: 'الأجر الشهري الصافي' },
  fingerprint: { fr: 'Empreinte du document', en: 'Document fingerprint', ar: 'بصمة الوثيقة' },
  fingerprintHelp: {
    fr: 'Elle doit être identique à l’empreinte imprimée sous le QR code de votre exemplaire.',
    en: 'It must match the fingerprint printed under the QR code of your copy.',
    ar: 'يجب أن تكون مطابقة للبصمة المطبوعة تحت رمز QR في نسختك.',
  },
  issuer: { fr: 'Émetteur', en: 'Issuer', ar: 'الجهة المُصدِرة' },
  checkedAt: { fr: 'Vérifié le {date}', en: 'Checked on {date}', ar: 'تم التحقق في {date}' },
  compare: {
    fr: 'Comparez ces informations avec votre exemplaire. En cas de différence, contactez-nous :',
    en: 'Compare this information with your copy. If anything differs, contact us:',
    ar: 'قارن هذه المعلومات مع نسختك. في حال وجود أي اختلاف، تواصل معنا:',
  },
  served: {
    fr: 'Cette page est générée en direct par {host} à partir de notre base de données. Vérifiez que l’adresse affichée par votre navigateur est bien {host}.',
    en: 'This page is generated live by {host} from our database. Make sure the address shown by your browser is {host}.',
    ar: 'يتم إنشاء هذه الصفحة مباشرة من طرف {host} انطلاقا من قاعدة بياناتنا. تأكد من أن العنوان الظاهر في متصفحك هو {host}.',
  },
  wCancelled: {
    fr: 'Ce document a été annulé : il n’a plus de valeur.',
    en: 'This document has been cancelled and is no longer valid.',
    ar: 'تم إلغاء هذه الوثيقة ولم تعد صالحة.',
  },
  wCredited: {
    fr: 'Un avoir de {amount} a été émis sur cette facture.',
    en: 'A credit note of {amount} has been issued against this invoice.',
    ar: 'تم إصدار إشعار دائن بمبلغ {amount} على هذه الفاتورة.',
  },
  wCreditedFull: {
    fr: 'Cette facture a été intégralement annulée par avoir.',
    en: 'This invoice has been fully cancelled by a credit note.',
    ar: 'تم إلغاء هذه الفاتورة بالكامل بإشعار دائن.',
  },
  wExpired: { fr: 'La validité de ce devis est dépassée.', en: 'This quotation has expired.', ar: 'انتهت مدة صلاحية عرض السعر هذا.' },
  wRefused: { fr: 'Ce devis a été refusé.', en: 'This quotation was declined.', ar: 'تم رفض عرض السعر هذا.' },
  wDraft: {
    fr: 'Ce document est actuellement en cours de modification (brouillon) : il n’est pas émis.',
    en: 'This document is currently being edited (draft) and is not issued.',
    ar: 'هذه الوثيقة قيد التعديل حاليا (مسودة) وليست صادرة.',
  },
};

/** @type {Record<string, Record<L, string>>} */
const DOC_TYPE = {
  quote: { fr: 'Devis', en: 'Quotation', ar: 'عرض سعر' },
  invoice: { fr: 'Facture', en: 'Invoice', ar: 'فاتورة' },
  credit: { fr: 'Avoir', en: 'Credit note', ar: 'إشعار دائن' },
  delivery: { fr: 'Bon de livraison', en: 'Delivery note', ar: 'سند التسليم' },
  purchase: { fr: 'Bon de commande', en: 'Purchase order', ar: 'سند الطلب' },
  contract: { fr: 'Contrat de prestation', en: 'Service agreement', ar: 'عقد تقديم خدمات' },
  work_attestation: { fr: 'Attestation de travail', en: 'Employment certificate', ar: 'شهادة العمل' },
  work_certificate: { fr: 'Certificat de travail', en: 'Certificate of employment', ar: 'شهادة العمل (عند انتهاء العقد)' },
  salary_attestation: { fr: 'Attestation de salaire', en: 'Salary certificate', ar: 'شهادة الأجر' },
  payslip: { fr: 'Bulletin de paie', en: 'Payslip', ar: 'ورقة الأداء' },
  internship_attestation: { fr: 'Attestation de stage', en: 'Internship certificate', ar: 'شهادة التدريب' },
  leave_attestation: { fr: 'Attestation de congé', en: 'Leave certificate', ar: 'شهادة العطلة' },
  mission_order: { fr: 'Ordre de mission', en: 'Mission order', ar: 'أمر بمهمة' },
  warning: { fr: 'Avertissement', en: 'Written warning', ar: 'إنذار' },
  hiring_letter: { fr: 'Promesse d’embauche', en: 'Offer of employment', ar: 'وعد بالتشغيل' },
};
/** Feminine French nouns (for the agreement of the status: « Payée », « Annulée », « Émise »). */
const FEMININE = new Set(['invoice', 'work_attestation', 'salary_attestation', 'internship_attestation', 'leave_attestation', 'hiring_letter']);

/** Public status labels: [masculine fr, feminine fr, en, ar]. @type {Record<string, [string, string, string, string]>} */
const STATUS = {
  issued: ['Émis', 'Émise', 'Issued', 'تم الإصدار'],
  accepted: ['Accepté', 'Acceptée', 'Accepted', 'مقبول'],
  refused: ['Refusé', 'Refusée', 'Declined', 'مرفوض'],
  invoiced: ['Facturé', 'Facturée', 'Invoiced', 'تمت فوترته'],
  expired: ['Expiré', 'Expirée', 'Expired', 'منتهي الصلاحية'],
  unpaid: ['En attente de paiement', 'En attente de paiement', 'Awaiting payment', 'في انتظار الأداء'],
  partial: ['Partiellement payé', 'Partiellement payée', 'Partially paid', 'مؤداة جزئيا'],
  paid: ['Payé', 'Payée', 'Paid', 'مؤداة'],
  cancelled: ['Annulé', 'Annulée', 'Cancelled', 'تم الإلغاء'],
  validated: ['Validé', 'Validée', 'Validated', 'تم الاعتماد'],
  delivered: ['Livré', 'Livrée', 'Delivered', 'تم التسليم'],
  received: ['Reçu', 'Reçue', 'Received', 'تم الاستلام'],
  signed: ['Signé', 'Signée', 'Signed', 'موقّع'],
  draft: ['Brouillon', 'Brouillon', 'Draft', 'مسودة'],
  credited: ['Annulé par avoir', 'Annulée par avoir', 'Cancelled by credit note', 'ملغاة بإشعار دائن'],
};

/** @param {string} key @param {string} type @param {L} lang */
function statusLabel(key, type, lang) {
  const s = STATUS[key] || STATUS.issued;
  return lang === 'en' ? s[2] : lang === 'ar' ? s[3] : FEMININE.has(type) ? s[1] : s[0];
}

/** @param {Record<L, string>} e @param {L} lang @param {Record<string, string>} [vars] */
const tx = (e, lang, vars = {}) => (e[lang] || e.fr).replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));

/* ------------------------------------------------------------ public page data */

/**
 * What the public page shows for a token row, or null when the document no longer exists.
 * tone: ok (green) | warn (orange) | void (red, cancelled).
 * @param {VerifyKind} kind @param {number} id
 */
async function facts(kind, id) {
  if (kind === 'biz_document') {
    const d = await findDoc(id);
    if (!d || !SALES_TYPES.includes(d.type)) return null;
    const st = d.effective_status;
    /** @type {Record<string, string>} */
    const map = {
      draft: 'draft', sent: 'issued', accepted: 'accepted', refused: 'refused', invoiced: d.type === 'quote' ? 'accepted' : 'invoiced', expired: 'expired',
      pending: 'unpaid', unpaid: 'unpaid', overdue: 'unpaid', partial: 'partial', paid: 'paid', cancelled: 'cancelled',
      validated: 'validated', delivered: 'delivered', ordered: 'issued', received: 'received',
    };
    let status = d.type === 'delivery' && st === 'pending' ? 'issued' : map[st] || 'issued';
    if (d.type === 'invoice' && status !== 'cancelled' && d.total > 0 && d.credited >= d.total - 0.005 && d.paid < 0.005) status = 'credited';
    /** @type {Array<{ tone: string, key: keyof typeof T }>} */
    const warnings = [];
    if (status === 'cancelled') warnings.push({ tone: 'void', key: 'wCancelled' });
    if (status === 'draft') warnings.push({ tone: 'warn', key: 'wDraft' });
    if (status === 'expired') warnings.push({ tone: 'warn', key: 'wExpired' });
    if (status === 'refused') warnings.push({ tone: 'warn', key: 'wRefused' });
    if (d.type === 'invoice' && d.credited > 0.005 && status !== 'cancelled') {
      warnings.push(d.credited >= d.total - 0.005 ? { tone: 'void', key: 'wCreditedFull' } : { tone: 'warn', key: 'wCredited' });
    }
    const hidePrices = d.type === 'delivery' && !!d.options?.hide_prices;
    return {
      row: d,
      type: d.type,
      number: d.number,
      date: d.date,
      due: d.due_date ? { key: d.type === 'quote' ? 'validUntil' : d.type === 'delivery' ? 'deliveryDate' : 'dueDate', value: d.due_date } : null,
      party: d.type === 'purchase' ? { key: 'supplier', name: d.supplier_name || '' } : { key: 'client', name: d.client_name || '' },
      extra: /** @type {Array<{ key: keyof typeof T, value: string, as?: 'money' | 'text' }>} */ ([]),
      amounts: hidePrices ? null : { ht: d.total_ht, tax: d.total_tax, total: d.total, currency: d.currency, totalKey: d.type === 'credit' ? 'creditTotal' : 'totalTtc', credited: d.credited },
      status,
      warnings,
    };
  }
  if (kind === 'contract') {
    const k = await one(
      `SELECT k.id, k.number, k.date, k.start_date, k.end_date, k.status, k.total_ht, k.total_tax, k.total, k.currency, c.name AS client_name
       FROM biz_contracts k LEFT JOIN biz_clients c ON c.id = k.client_id WHERE k.id = $1`,
      [id],
    );
    if (!k) return null;
    const status = k.status === 'signed' ? 'signed' : k.status === 'cancelled' ? 'cancelled' : k.status === 'draft' ? 'draft' : 'issued';
    /** @type {Array<{ tone: string, key: keyof typeof T }>} */
    const warnings = [];
    if (status === 'cancelled') warnings.push({ tone: 'void', key: 'wCancelled' });
    if (status === 'draft') warnings.push({ tone: 'warn', key: 'wDraft' });
    const extra = [];
    if (k.start_date || k.end_date) extra.push({ key: /** @type {keyof typeof T} */ ('contractPeriod'), value: `${dmy(k.start_date) || '…'} → ${dmy(k.end_date) || '…'}` });
    return {
      row: k,
      type: 'contract',
      number: k.number,
      date: k.date,
      due: null,
      party: { key: 'client', name: k.client_name || '' },
      extra,
      amounts: { ht: k.total_ht, tax: k.total_tax, total: k.total, currency: k.currency, totalKey: 'totalTtc', credited: 0 },
      status,
      warnings,
    };
  }
  const h = await one(`SELECT id, type, number, date, period, staff_name, data FROM biz_hr_documents WHERE id = $1`, [id]);
  if (!h) return null;
  /** @type {any} */
  let data = {};
  try {
    data = JSON.parse(h.data || '{}') || {};
  } catch {
    data = {};
  }
  const emp = data.employee || {};
  const fields = data.fields || {};
  /** @type {Array<{ key: keyof typeof T, value: string, as?: 'money' | 'text' }>} */
  const extra = [];
  if (emp.job_title) extra.push({ key: 'jobTitle', value: String(emp.job_title).slice(0, 120), as: 'text' });
  if (['work_attestation', 'work_certificate', 'salary_attestation'].includes(h.type) && emp.start_date) extra.push({ key: 'startDate', value: dmy(emp.start_date) });
  if (h.type === 'work_certificate' && emp.end_date) extra.push({ key: 'endDate', value: dmy(emp.end_date) });
  if (h.type === 'payslip' && /^\d{4}-\d{2}$/.test(h.period)) extra.push({ key: 'period', value: `${h.period.slice(5)}/${h.period.slice(0, 4)}` });
  if (h.type === 'payslip' && Number(data.result?.net_to_pay) > 0) extra.push({ key: 'netPay', value: String(Number(data.result.net_to_pay)), as: 'money' });
  if (h.type === 'salary_attestation' && Number(fields.gross) > 0) extra.push({ key: 'gross', value: String(Number(fields.gross)), as: 'money' });
  if (h.type === 'salary_attestation' && Number(fields.net) > 0) extra.push({ key: 'net', value: String(Number(fields.net)), as: 'money' });
  return {
    row: h,
    type: h.type,
    number: h.number,
    date: h.date,
    due: null,
    party: { key: 'employee', name: h.staff_name || emp.name || '' },
    extra,
    amounts: null,
    status: 'issued',
    warnings: /** @type {Array<{ tone: string, key: keyof typeof T }>} */ ([]),
  };
}

/** 2026-12-19 → 19/12/2026 @param {unknown} s */
const dmy = (s) => (s ? String(s).slice(0, 10).split('-').reverse().join('/') : '');

/* ------------------------------------------------------------ public page */

/** @param {import('node:http').IncomingMessage} req @param {unknown} q */
function pageLang(req, q) {
  const asked = str(q).toLowerCase();
  if (asked === 'fr' || asked === 'en' || asked === 'ar') return /** @type {L} */ (asked);
  let best = /** @type {L} */ ('fr');
  let bestQ = 0;
  for (const part of header(req, 'accept-language').toLowerCase().split(',')) {
    const [tag, ...params] = part.trim().split(';');
    const code = tag.trim().slice(0, 2);
    const m = params.join(';').match(/q=([0-9.]+)/);
    const qv = m ? Number.parseFloat(m[1]) : 1;
    if ((code === 'fr' || code === 'en' || code === 'ar') && qv > bestQ) {
      best = code;
      bestQ = qv;
    }
  }
  return best;
}

const LOCALE = { fr: 'fr-FR', en: 'en-GB', ar: 'ar-MA-u-nu-latn' };

/** Amounts are written as on the printed (French) document, whatever the page language: 12 000,00 MAD. @param {number} v @param {string} cur */
const money = (v, cur) =>
  `${new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(v) || 0).replace(/\u202f|\u00a0/g, ' ')} ${cur}`;

const e = escapeHtml;
/** Numbers, codes and dates inside Arabic text. @param {string} s */
const ltr = (s) => `<bdi dir="ltr">${e(s)}</bdi>`;

/** @type {Record<string, string>} */
const SEAL = {
  ok: `<svg viewBox="0 0 96 96" aria-hidden="true"><circle cx="48" cy="48" r="45" fill="none" stroke="currentColor" stroke-width="2" stroke-dasharray="3 4" opacity=".45"/><circle cx="48" cy="48" r="36" fill="currentColor"/><path d="M31 49l11 11 23-24" fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  void: `<svg viewBox="0 0 96 96" aria-hidden="true"><circle cx="48" cy="48" r="45" fill="none" stroke="currentColor" stroke-width="2" stroke-dasharray="3 4" opacity=".45"/><circle cx="48" cy="48" r="36" fill="currentColor"/><path d="M48 30v22M48 64v1" fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round"/></svg>`,
  bad: `<svg viewBox="0 0 96 96" aria-hidden="true"><circle cx="48" cy="48" r="45" fill="none" stroke="currentColor" stroke-width="2" stroke-dasharray="3 4" opacity=".45"/><circle cx="48" cy="48" r="36" fill="currentColor"/><path d="M36 36l24 24M60 36L36 60" fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round"/></svg>`,
};

const CSS = `
*{box-sizing:border-box}html{-webkit-text-size-adjust:100%}
body{margin:0;background:#f3f4f6;color:#111827;font:15px/1.55 system-ui,-apple-system,"Segoe UI",Roboto,"Noto Sans Arabic","Geeza Pro",Tahoma,Arial,sans-serif}
[dir=rtl] body{font-size:16px}
.wrap{max-width:560px;margin:0 auto;padding:16px 16px 40px}
header{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:6px 2px 18px}
header img{height:30px;width:auto;display:block}
.brand{font-weight:800;letter-spacing:.02em}
nav{display:flex;gap:4px;font-size:13px}
nav a{color:#4b5563;text-decoration:none;padding:4px 9px;border-radius:999px}
nav a[aria-current]{background:#111827;color:#fff}
.hero{background:#fff;border-radius:20px;padding:26px 22px 22px;text-align:center;box-shadow:0 1px 2px rgba(0,0,0,.04),0 8px 30px rgba(0,0,0,.05);border-top:5px solid var(--c)}
.hero svg{width:92px;height:92px;color:var(--c);display:block;margin:0 auto 10px}
.hero h1{margin:0;font-size:23px;line-height:1.25;color:var(--c)}
.hero p{margin:6px 0 0;color:#4b5563}
.ok{--c:#15803d}.warn{--c:#c2410c}.void{--c:#b91c1c}.bad{--c:#b91c1c}
.alert{margin-top:12px;border-radius:14px;padding:12px 14px;font-weight:600;display:flex;gap:10px;align-items:flex-start}
.alert.warn{background:#fff7ed;color:#9a3412;border:1px solid #fed7aa}
.alert.void{background:#fef2f2;color:#991b1b;border:1px solid #fecaca}
.alert b{font-size:18px;line-height:1.2}
.card{background:#fff;border-radius:18px;padding:18px 18px;margin-top:12px;box-shadow:0 1px 2px rgba(0,0,0,.04)}
.card h2{margin:0 0 10px;font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#6b7280}
[dir=rtl] .card h2{letter-spacing:0;font-size:13px}
.doc{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:6px 12px;padding-bottom:12px;border-bottom:1px solid #f0f0f2}
.doc .t{font-size:19px;font-weight:800}
.doc .n{font-weight:600;color:#374151}
.pill{display:inline-block;border-radius:999px;padding:3px 11px;font-size:13px;font-weight:700;background:#f3f4f6;background:color-mix(in srgb,var(--c) 12%,#fff);color:var(--c)}
dl{margin:0}
.row{display:flex;justify-content:space-between;gap:14px;padding:9px 0;border-bottom:1px solid #f3f4f6}
.row:last-child{border-bottom:0}
dt{color:#6b7280}dd{margin:0;font-weight:600;text-align:end;overflow-wrap:anywhere}
.total{margin-top:6px;background:#f9fafb;border-radius:12px;padding:12px 14px;display:flex;justify-content:space-between;gap:12px;align-items:baseline}
.total span{font-weight:600}.total b{font-size:20px}
.fp{font:700 22px/1.2 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;letter-spacing:.06em;text-align:center;padding:12px;border:1.5px dashed #d1d5db;border-radius:12px;margin:2px 0 8px;direction:ltr}
.muted{color:#6b7280;font-size:13.5px;margin:0}
.ids{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px}
.ids span{background:#f3f4f6;border-radius:8px;padding:3px 9px;font-size:13px}
.note{margin-top:16px;padding:0 4px;color:#4b5563;font-size:13.5px}
.note p{margin:0 0 8px}
.note a{color:#111827;font-weight:600;white-space:nowrap}
dd bdi,.total bdi{white-space:nowrap}
.checked{font-weight:700;color:#111827}
footer{margin-top:22px;padding:14px 4px 0;border-top:1px solid #e5e7eb;color:#9ca3af;font-size:12px}
@media (min-width:600px){.wrap{padding-top:32px}.hero{padding:32px 28px 26px}.card{padding:20px 22px}}
`;

/**
 * @param {import('node:http').ServerResponse} res
 * @param {number} status
 * @param {L} lang
 * @param {string} title
 * @param {string} body
 * @param {string} token for the language links
 * @param {any} biz
 */
function send(res, status, lang, title, body, token, biz) {
  const langs = /** @type {L[]} */ (['fr', 'en', 'ar'])
    .map((l) => `<a href="/v/${encodeURIComponent(token)}?lang=${l}" hreflang="${l}" lang="${l}"${l === lang ? ' aria-current="true"' : ''}>${l === 'ar' ? 'العربية' : l.toUpperCase()}</a>`)
    .join('');
  const logo = biz?.branding?.logo && /^\/[^\s"'<>]*$|^https:\/\/[^\s"'<>]*$/.test(biz.branding.logo) ? biz.branding.logo : '/media/brand/logo-dark.svg';
  const name = biz?.company?.name || 'PSIPROD';
  const html = `<!doctype html>
<html lang="${lang}" dir="${lang === 'ar' ? 'rtl' : 'ltr'}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<meta name="referrer" content="no-referrer">
<meta name="theme-color" content="#f3f4f6">
<meta name="color-scheme" content="light">
<title>${e(title)} — ${e(name)}</title>
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<style>${CSS}</style>
</head>
<body>
<div class="wrap">
<header><img src="${e(logo)}" alt="${e(name)}" width="140" height="34"><nav aria-label="Langue / Language / اللغة">${langs}</nav></header>
<main>
${body}
</main>
</div>
</body>
</html>`;
  res.statusCode = status;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  // The page is static HTML with inline styles and an https logo (media storage may redirect to another host): no scripts, forms or frames.
  res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self' https: data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");
  res.setHeader('Content-Language', lang);
  res.end(html);
}

/** Contact line: e-mail · phones (links). @param {any} biz */
function contactLine(biz) {
  const c = biz?.company || {};
  const parts = [];
  if (c.email) parts.push(`<a href="mailto:${e(c.email)}">${ltr(c.email)}</a>`);
  for (const p of [c.phone, c.phone2].filter(Boolean)) parts.push(`<a href="tel:${e(String(p).replace(/\(0\)/g, '').replace(/[^\d+]/g, ''))}">${ltr(p)}</a>`);
  return parts.join(' · ');
}

/** @param {import('node:http').IncomingMessage} req */
function hostOf(req) {
  return (header(req, 'x-forwarded-host') || header(req, 'host') || 'psiprod.com').replace(/[^a-z0-9.\-:]/gi, '').replace(/^www\./, '');
}

/**
 * Public verification page: /v/<token>. Returns true when it answered the request.
 * @param {import('node:http').IncomingMessage} req
 * @param {import('node:http').ServerResponse} res
 * @param {string[]} segments path segments after "v"
 */
export async function verifyPublicPage(req, res, segments) {
  const method = req.method || 'GET';
  if (method !== 'GET' && method !== 'HEAD') {
    res.statusCode = 405;
    res.setHeader('Allow', 'GET, HEAD');
    res.setHeader('Cache-Control', 'no-store');
    res.end();
    return true;
  }
  const q = queryOf(req);
  const lang = pageLang(req, q.lang);
  const token = segments.length === 1 ? segments[0] : '';
  const biz = await bizSettings();
  const company = biz.company.name || 'PSIPROD';

  if (!(await rateLimit('verify', clientIp(req), 60, 600))) {
    res.setHeader('Retry-After', '600');
    send(
      res,
      429,
      lang,
      tx(T.tooMany, lang),
      `<section class="hero warn">${SEAL.void}<h1>${e(tx(T.tooMany, lang))}</h1><p>${e(tx(T.tooManyText, lang))}</p></section>`,
      token,
      biz,
    );
    return true;
  }

  const v = TOKEN_RE.test(token) ? await one('SELECT * FROM doc_verifications WHERE token = $1', [token]) : null;
  const f = v && !v.revoked_at ? await facts(v.kind, Number(v.ref_id)) : null;
  if (!v || !f) {
    const contact = contactLine(biz);
    send(
      res,
      404,
      lang,
      tx(T.notFound, lang),
      `<section class="hero bad">${SEAL.bad}<h1>${e(tx(T.notFound, lang))}</h1><p>${e(tx(T.notFoundText, lang, { company }))}</p></section>
${contact ? `<div class="note"><p>${e(tx(T.notFoundHelp, lang))} ${contact}</p></div>` : ''}`,
      token,
      biz,
    );
    return true;
  }

  // Count the check (not for HEAD, bots and link previews; once per reader every 30 minutes).
  const ua = header(req, 'user-agent');
  if (method === 'GET' && ua && !BOT_RE.test(ua)) {
    const seen = crypto.createHash('sha256').update(`${token}|${clientIp(req)}|${ua}`).digest('hex').slice(0, 40);
    if (await rateLimit('verify_seen', seen, 1, 1800)) {
      const country = header(req, 'x-vercel-ip-country').toUpperCase();
      await query(`UPDATE doc_verifications SET checks = checks + 1, last_check_at = LOCALTIMESTAMP(0) WHERE token = $1`, [token]);
      await query(`INSERT INTO doc_verification_checks (token, country, device, lang) VALUES ($1, $2, $3, $4)`, [token, /^[A-Z]{2}$/.test(country) ? country : '', parseUa(ua).device, lang]);
      await query(`DELETE FROM doc_verification_checks WHERE token = $1 AND id < (SELECT MIN(id) FROM (SELECT id FROM doc_verification_checks WHERE token = $1 ORDER BY id DESC LIMIT 100) AS keep)`, [token]);
    }
  }

  const tone = f.warnings.some((w) => w.tone === 'void') ? 'void' : f.warnings.length ? 'warn' : 'ok';
  const typeLabel = tx(DOC_TYPE[f.type] || DOC_TYPE.invoice, lang);
  const fp = await fingerprint(v.kind, f.row);
  const cur = f.amounts?.currency || 'MAD';
  const row = (/** @type {string} */ dt, /** @type {string} */ dd) => `<div class="row"><dt>${e(dt)}</dt><dd>${dd}</dd></div>`;
  const rowsHtml = [
    row(tx(T.issueDate, lang), ltr(dmy(f.date))),
    f.due ? row(tx(T[/** @type {keyof typeof T} */ (f.due.key)], lang), ltr(dmy(f.due.value))) : '',
    f.party.name ? row(tx(T[/** @type {keyof typeof T} */ (f.party.key)], lang), e(f.party.name)) : '',
    ...f.extra.map((x) => row(tx(T[x.key], lang), x.as === 'money' ? ltr(money(Number(x.value), 'MAD')) : x.as === 'text' ? e(x.value) : ltr(x.value))),
  ].join('');
  const amounts = f.amounts
    ? `${row(tx(T.totalHt, lang), ltr(money(f.amounts.ht, cur)))}${row(tx(T.vat, lang), ltr(money(f.amounts.tax, cur)))}</dl>
<div class="total"><span>${e(tx(T[/** @type {keyof typeof T} */ (f.amounts.totalKey)], lang))}</span><b>${ltr(money(f.amounts.total, cur))}</b></div><dl>`
    : '';
  const warnings = f.warnings
    .map((w) => {
      const vars = w.key === 'wCredited' ? { amount: money(f.amounts?.credited || 0, cur) } : {};
      return `<div class="alert ${w.tone}" role="alert"><b aria-hidden="true">!</b><span>${e(tx(T[w.key], lang, vars))}</span></div>`;
    })
    .join('');
  const c = biz.company;
  const address = [c.address, [c.zip, c.city].filter(Boolean).join(' '), c.country].filter(Boolean).join(', ');
  const l = biz.legal;
  const ids = [
    l.ice && `ICE ${l.ice}`,
    l.rc && `RC ${l.rc}`,
    l.if_number && `IF ${l.if_number}`,
    l.tp && `TP ${l.tp}`,
    l.cnss && `CNSS ${l.cnss}`,
    c.capital && `${lang === 'ar' ? 'رأس المال' : lang === 'en' ? 'Capital' : 'Capital'} ${c.capital}`,
  ].filter(Boolean);
  const now = new Intl.DateTimeFormat(LOCALE[lang], { timeZone: 'Africa/Casablanca', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZoneName: 'short' }).format(new Date());
  const contact = contactLine(biz);
  const host = hostOf(req);
  const heading = tone === 'void' ? tx(T.authenticVoid, lang) : tx(T.authentic, lang);

  const body = `<section class="hero ${tone}">${tone === 'void' ? SEAL.void : SEAL.ok}<h1>${e(heading)}</h1><p>${e(tx(T.issuedBy, lang, { company }))}</p></section>
${warnings}
<section class="card ${tone}" aria-label="${e(typeLabel)}">
<div class="doc"><span><span class="t">${e(typeLabel)}</span> <span class="n">${e(tx(T.number, lang))} ${ltr(f.number)}</span></span><span class="pill" title="${e(tx(T.status, lang))}">${e(statusLabel(f.status, f.type, lang))}</span></div>
<dl>${rowsHtml}${amounts}</dl>
</section>
<section class="card"><h2>${e(tx(T.fingerprint, lang))}</h2><p class="fp">${e(fp)}</p><p class="muted">${e(tx(T.fingerprintHelp, lang))}</p></section>
<section class="card"><h2>${e(tx(T.issuer, lang))}</h2><p style="margin:0"><b><bdi>${e(c.name)}</bdi></b>${address ? `<br><span class="muted"><bdi>${e(address)}</bdi></span>` : ''}</p>${ids.length ? `<div class="ids">${ids.map((x) => `<span>${ltr(String(x))}</span>`).join('')}</div>` : ''}</section>
<div class="note">
<p class="checked">${e(tx(T.checkedAt, lang, { date: now }))}</p>
<p>${e(tx(T.compare, lang))}${contact ? ` ${contact}` : ''}</p>
</div>
<footer>${e(tx(T.served, lang, { host: '\u0000' })).split('\u0000').join(ltr(host))}</footer>`;
  send(res, 200, lang, `${typeLabel} ${f.number}`, body, token, biz);
  return true;
}
