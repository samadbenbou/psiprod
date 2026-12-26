// @ts-check
/**
 * Coupons, offers and referrals: shared rules. Prices are always computed here, never taken from the browser.
 *
 *   promo.js         settings, codes, discount rules, transactions (this file)
 *   promo-orders.js  services booked online: price check, booking, completion, referral rewards
 *   promo-leads.js   offer popup sign-ups, leads, e-mails to leads, unsubscribe page
 *   promo-admin.js   coupons, referral programme, cookie banner and popup settings
 *   promo-mail.js    e-mail templates and sending
 */
import crypto from 'node:crypto';
import { getPool, one, ready } from './db.js';
import { HttpError, LANGS, fail, str } from './http.js';

/** @typedef {{ query: (sql: string, params?: unknown[]) => Promise<{ rows: any[] }> }} Db */

/** Today in Morocco, as an SQL expression (the database runs in UTC). */
export const TODAY = `(now() AT TIME ZONE 'Africa/Casablanca')::date`;

export const clip = (/** @type {unknown} */ v, /** @type {number} */ n) => [...str(v).trim()].slice(0, n).join('');
export const langOf = (/** @type {unknown} */ l) => (LANGS.includes(/** @type {any} */ (l)) ? str(l) : 'fr');
export const round2 = (/** @type {number} */ n) => Math.round((n + Number.EPSILON) * 100) / 100;

/** The mailbox behind an address: name+tag@… and g.mail@gmail.com are the same person as name@… and gmail@gmail.com. */
export function emailKey(/** @type {string} */ email) {
  const [local = '', host = ''] = email.trim().toLowerCase().split('@');
  const domain = host === 'googlemail.com' ? 'gmail.com' : host;
  const name = local.split('+')[0] || local;
  return `${domain === 'gmail.com' ? name.replace(/\./g, '') : name}@${domain}`;
}

/** Last 9 digits: 0661-488052 and +212 661 488 052 are the same phone. Empty when too short to compare. */
export function phoneKey(/** @type {string} */ phone) {
  const digits = phone.replace(/\D/g, '');
  return digits.length >= 9 ? digits.slice(-9) : '';
}

export const normalizeCode = (/** @type {unknown} */ v) => str(v).trim().toUpperCase().replace(/\s+/g, '').slice(0, 40);
export const isCode = (/** @type {string} */ s) => /^[A-Z0-9][A-Z0-9_-]{2,39}$/.test(s);

/** Random code without look-alike characters (0/O, 1/I/L). */
export function randomCode(prefix = '', length = 8) {
  const abc = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  return prefix + Array.from({ length }, () => abc[crypto.randomInt(abc.length)]).join('');
}

/**
 * Run fn in a transaction. A unique index that refuses a second use (coupon, referral) answers 409 with `conflict`.
 * @template T @param {(c: import('pg').PoolClient) => Promise<T>} fn @param {string} [conflict] @returns {Promise<T>}
 */
export async function tx(fn, conflict = 'conflict') {
  await ready();
  const c = await getPool().connect();
  try {
    await c.query('BEGIN');
    const out = await fn(c);
    await c.query('COMMIT');
    return out;
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {});
    if (/** @type {any} */ (e)?.code === '23505') throw new HttpError(409, conflict);
    throw e;
  } finally {
    c.release();
  }
}

/* ------------------------------------------------------------ settings */

export const cookieSettings = async () => (await one('SELECT * FROM cookie_settings WHERE id = 1')) || {};
export const popupSettings = async () => (await one('SELECT * FROM popup_settings WHERE id = 1')) || {};
export const referralSettings = async (/** @type {Db} */ db) => (await db.query('SELECT * FROM referral_settings WHERE id = 1')).rows[0] || { enabled: false };

/** Tracking tags and the consent category each one belongs to unless the admin says otherwise. */
export const TAG_CATEGORIES = /** @type {Record<string, 'analytics' | 'marketing'>} */ ({
  ga4_id: 'analytics',
  clarity_id: 'analytics',
  hotjar_id: 'analytics',
  gtm_id: 'marketing',
  meta_pixel_id: 'marketing',
  linkedin_partner_id: 'marketing',
  tiktok_pixel_id: 'marketing',
});

/** What the public website needs to know (added to /api/site as settings.promo). */
export async function publicPromo() {
  const [c, p, r] = await Promise.all([cookieSettings(), popupSettings(), one('SELECT * FROM referral_settings WHERE id = 1')]);
  return {
    cookies: { enabled: c.enabled, position: c.position, color_bg: c.color_bg, color_text: c.color_text, color_button: c.color_button, copy: c.copy, categories: { ...TAG_CATEGORIES, ...c.categories } },
    popup: p.enabled ? { trigger: p.trigger, delay_seconds: p.delay_seconds, scroll_percent: p.scroll_percent, discount_type: p.discount_type, discount_value: p.discount_value, copy: p.copy } : null,
    referral: r?.enabled ? { friend_percent: r.friend_percent, reward_percent: r.reward_percent } : null,
    orders: true,
  };
}

/* ------------------------------------------------------------ discounts */

/**
 * @typedef {{ source: '' | 'coupon' | 'referral', type: string, value: number, min: number, code: string, left?: number | null }} Offer left: seconds before it expires, null = never
 * @type {Offer}
 */
export const NO_OFFER = { source: '', type: '', value: 0, min: 0, code: '' };

/** Discount on a price; 0 below the minimum, never more than the price. @param {number} subtotal @param {Offer} offer */
export function discountOf(subtotal, offer) {
  if (!offer.source || subtotal < offer.min) return 0;
  return round2(Math.min(subtotal, offer.type === 'percent' ? (subtotal * offer.value) / 100 : offer.value));
}

/**
 * Coupon that this person may use now, or an error. `lock` holds the row until the end of the transaction, so that
 * two orders cannot take the last use at the same time.
 * @param {Db} db @param {string} code @param {string} key email key of the customer ('' = not known yet) @param {number | null} subtotal null = on quote
 */
export async function findCoupon(db, code, key, subtotal, lock = false) {
  const c = isCode(code) ? (await db.query(`SELECT *, expires_on < ${TODAY} AS expired, FLOOR(EXTRACT(EPOCH FROM (expires_on + 1)::timestamp - (now() AT TIME ZONE 'Africa/Casablanca')))::int AS left FROM coupons WHERE code = $1${lock ? ' FOR UPDATE' : ''}`, [code])).rows[0] : null;
  if (!c || !c.active) fail(422, 'coupon_invalid');
  if (c.email_key && c.email_key !== key) fail(422, 'coupon_other_email');
  if (c.expired) fail(422, 'coupon_expired');
  const open = (await db.query(`SELECT COUNT(*) FILTER (WHERE status = 'reserved') AS reserved, COUNT(*) FILTER (WHERE email_key = $2) AS mine FROM coupon_redemptions WHERE coupon_id = $1 AND status <> 'released'`, [c.id, key])).rows[0];
  if (key && open.mine > 0) fail(422, 'coupon_already_used');
  if (c.max_uses !== null && c.used_count + open.reserved >= c.max_uses) fail(422, 'coupon_used_up');
  if (subtotal !== null && subtotal < c.min_order) fail(422, 'coupon_min_order', { min_order: c.min_order });
  /** @type {Offer} */
  const offer = { source: 'coupon', type: c.discount_type, value: c.discount_value, min: c.min_order, code: c.code, left: c.left };
  return { id: Number(c.id), offer };
}

/**
 * Short code of a personal coupon, easy to type: PSI + two digits + a letter (PSI47K). It can stay this short because only the
 * address it was sent to can use it. Once many are taken, it gets longer. @param {number} attempt
 */
function shortCode(attempt) {
  const letters = 'ABCDEFGHJKMNPQRSTUVWXYZ';
  const pick = (/** @type {string} */ abc, /** @type {number} */ n) => Array.from({ length: n }, () => abc[crypto.randomInt(abc.length)]).join('');
  return `PSI${pick('0123456789', attempt < 6 ? 2 : 4)}${pick(letters, attempt < 6 ? 1 : 2)}`;
}

/**
 * New personal coupon with a short random code. @param {Db} db
 * @param {{ type: string, value: number, min?: number, days: number, email: string, source: string, description: string }} o
 */
export async function issueCoupon(db, o) {
  for (let attempt = 0; ; attempt++) {
    const r = await db.query(
      `INSERT INTO coupons (code, description, discount_type, discount_value, min_order, max_uses, expires_on, email, email_key, source)
       VALUES ($1,$2,$3,$4,$5,1,${TODAY} + $6::int,$7,$8,$9) ON CONFLICT (code) DO NOTHING RETURNING *`,
      [shortCode(attempt), o.description, o.type, o.value, o.min || 0, o.days, o.email, emailKey(o.email), o.source],
    );
    if (r.rows[0]) return r.rows[0];
  }
}

/**
 * Create or update the lead of an address. Consent is only ever added here, never removed.
 * @param {Db} db @param {{ email: string, name?: string, phone?: string, lang: string, source: string, consent: boolean, ip?: string }} l
 */
export async function saveLead(db, l) {
  return (
    await db.query(
      `INSERT INTO leads (email, email_key, name, phone, lang, source, marketing_consent, consent_at, token, ip)
       VALUES ($1,$2,$3,$4,$5,$6,$7, CASE WHEN $7 THEN LOCALTIMESTAMP(0) END, $8, $9)
       ON CONFLICT (email) DO UPDATE SET
         name = CASE WHEN leads.name = '' THEN EXCLUDED.name ELSE leads.name END,
         phone = CASE WHEN leads.phone = '' THEN EXCLUDED.phone ELSE leads.phone END,
         consent_at = CASE WHEN EXCLUDED.marketing_consent AND NOT leads.marketing_consent THEN LOCALTIMESTAMP(0) ELSE leads.consent_at END,
         marketing_consent = leads.marketing_consent OR EXCLUDED.marketing_consent
       RETURNING *`,
      [l.email, emailKey(l.email), l.name || '', l.phone || '', l.lang, l.source, l.consent, crypto.randomBytes(24).toString('hex'), l.ip || ''],
    )
  ).rows[0];
}
