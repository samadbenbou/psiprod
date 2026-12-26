// @ts-check
/**
 * Settings and lists of the offers module.
 *
 *   public  GET  /api/referral/:code         is this invitation valid?
 *           POST /api/referral               get a personal link { email, name, consent, lang }
 *   admin   GET/PUT /api/admin/cookies       cookie banner
 *           GET/PUT /api/admin/popup         e-mail popup and its welcome discount
 *           GET/POST /api/admin/coupons, PUT/DELETE /api/admin/coupons/:id
 *           GET  /api/admin/referrals        settings, leaderboard, log
 *           PUT  /api/admin/referrals/settings
 *           POST /api/admin/referrals/links  { email, name } create the link of a client or lead
 *           PUT  /api/admin/referrals/links/:id  { active }
 */
import { logActivity } from './activity.js';
import { one, query, rateLimit, rows } from './db.js';
import { LANGS, clientIp, fail, isEmail, jsonBody, originOf, sendJson, str } from './http.js';
import { TAG_CATEGORIES, TODAY, clip, cookieSettings, emailKey, isCode, langOf, normalizeCode, popupSettings, randomCode, referralSettings, round2, saveLead } from './promo.js';

/** @typedef {import('node:http').IncomingMessage & { body?: unknown }} Req */
/** @typedef {import('node:http').ServerResponse} Res */

const db = { query };
const int = (/** @type {unknown} */ v, /** @type {number} */ min, /** @type {number} */ max, /** @type {string} */ field) => {
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > max) fail(422, 'validation', { field });
  return n;
};
/** Discount type + value: 1 to 100 %, or an amount in MAD. @param {any} input */
function discount(input) {
  const type = str(input.discount_type);
  if (type !== 'percent' && type !== 'fixed') fail(422, 'validation', { field: 'discount_type' });
  const value = round2(Number(input.discount_value));
  if (!(value > 0) || value > (type === 'percent' ? 100 : 1e7)) fail(422, 'validation', { field: 'discount_value' });
  return { type, value };
}
const amount = (/** @type {unknown} */ v, /** @type {string} */ field) => {
  const n = round2(Number(v || 0));
  if (!(n >= 0 && n <= 1e8)) fail(422, 'validation', { field });
  return n;
};
/** { en: { title: … }, … } limited to known keys. @param {any} input @param {Record<string, number>} fields key => max length */
const cleanCopy = (input, fields) => Object.fromEntries(LANGS.map((l) => [l, Object.fromEntries(Object.entries(fields).map(([k, n]) => [k, clip(input?.[l]?.[k], n)]).filter(([, v]) => v))]));

/* ------------------------------------------------------------ cookie banner */

/** @param {Req} req @param {Res} res @param {string} method */
export async function cookiesAdminRoute(req, res, method) {
  const out = async () => {
    const c = await cookieSettings();
    return sendJson(res, 200, { settings: { ...c, id: undefined, categories: { ...TAG_CATEGORIES, ...c.categories } } });
  };
  if (method === 'GET') return out();
  if (method !== 'PUT') fail(405, 'method_not_allowed');
  const s = (await jsonBody(req)).settings || {};
  if (!['bar', 'corner'].includes(s.position)) fail(422, 'validation', { field: 'position' });
  for (const k of ['color_bg', 'color_text', 'color_button']) if (!/^#[0-9a-f]{6}$/i.test(str(s[k]))) fail(422, 'validation', { field: k });
  const categories = Object.fromEntries(Object.keys(TAG_CATEGORIES).map((k) => [k, s.categories?.[k] === 'analytics' || s.categories?.[k] === 'marketing' ? s.categories[k] : TAG_CATEGORIES[k]]));
  await query('UPDATE cookie_settings SET enabled = $1, position = $2, color_bg = $3, color_text = $4, color_button = $5, copy = $6, categories = $7, updated_at = LOCALTIMESTAMP(0) WHERE id = 1', [
    s.enabled === true, s.position, s.color_bg, s.color_text, s.color_button,
    JSON.stringify(cleanCopy(s.copy, { title: 120, text: 800, accept: 40, reject: 40, manage: 40 })), JSON.stringify(categories),
  ]);
  return out();
}

/* ------------------------------------------------------------ popup */

/** @param {Req} req @param {Res} res @param {string} method */
export async function popupAdminRoute(req, res, method) {
  const out = async () => sendJson(res, 200, { settings: { ...(await popupSettings()), id: undefined } });
  if (method === 'GET') return out();
  if (method !== 'PUT') fail(405, 'method_not_allowed');
  const s = (await jsonBody(req)).settings || {};
  if (!['delay', 'scroll', 'exit'].includes(s.trigger)) fail(422, 'validation', { field: 'trigger' });
  const d = discount(s);
  await query(
    `UPDATE popup_settings SET enabled = $1, trigger = $2, delay_seconds = $3, scroll_percent = $4, discount_type = $5, discount_value = $6, min_order = $7, valid_days = $8, copy = $9, updated_at = LOCALTIMESTAMP(0) WHERE id = 1`,
    [s.enabled === true, s.trigger, int(s.delay_seconds, 1, 600, 'delay_seconds'), int(s.scroll_percent, 1, 100, 'scroll_percent'), d.type, d.value, amount(s.min_order, 'min_order'), int(s.valid_days, 1, 3650, 'valid_days'),
      JSON.stringify(cleanCopy(s.copy, { title: 120, text: 600, button: 40 }))],
  );
  return out();
}

/* ------------------------------------------------------------ coupons */

const COUPONS = `SELECT k.*, k.expires_on < ${TODAY} AS expired, (SELECT COUNT(*) FROM coupon_redemptions x WHERE x.coupon_id = k.id AND x.status = 'reserved') AS reserved FROM coupons k`;

/** @param {any} input */
function couponValues(input) {
  const d = discount(input);
  const expires = str(input.expires_on);
  if (expires && (!/^\d{4}-\d{2}-\d{2}$/.test(expires) || Number.isNaN(Date.parse(expires)))) fail(422, 'validation', { field: 'expires_on' });
  const max = input.max_uses === null || input.max_uses === undefined || input.max_uses === '' ? null : int(input.max_uses, 1, 1_000_000, 'max_uses');
  return [clip(input.description, 190), d.type, d.value, amount(input.min_order, 'min_order'), max, expires || null, input.active !== false];
}

/** @param {Req} req @param {Res} res @param {{ id: number, name: string }} me @param {string[]} seg @param {string} method */
export async function couponsAdminRoute(req, res, me, seg, method) {
  const id = /^\d+$/.test(seg[2] || '') ? Number(seg[2]) : null;
  if (!seg[2] && method === 'GET') return sendJson(res, 200, { items: await rows(`${COUPONS} ORDER BY k.source = 'admin' DESC, k.id DESC LIMIT 2000`) });
  if (!seg[2] && method === 'POST') {
    const input = await jsonBody(req);
    const code = str(input.code).trim() ? normalizeCode(input.code) : randomCode('PSI-', 6);
    if (!isCode(code)) fail(422, 'validation', { field: 'code' });
    const row = await one(
      `INSERT INTO coupons (code, description, discount_type, discount_value, min_order, max_uses, expires_on, active) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT (code) DO NOTHING RETURNING id`,
      [code, ...couponValues(input)],
    );
    if (!row) fail(409, 'code_taken');
    await logActivity(me, 'created', 'coupon', row.id, code);
    return sendJson(res, 201, { item: await one(`${COUPONS} WHERE k.id = $1`, [row.id]) });
  }
  if (id === null) fail(404, 'not_found');
  if (method === 'PUT') {
    // The code itself never changes: people already have it.
    const row = await one('UPDATE coupons SET description = $2, discount_type = $3, discount_value = $4, min_order = $5, max_uses = $6, expires_on = $7, active = $8 WHERE id = $1 RETURNING id, code', [id, ...couponValues(await jsonBody(req))]);
    if (!row) fail(404, 'not_found');
    await logActivity(me, 'updated', 'coupon', id, row.code);
    return sendJson(res, 200, { item: await one(`${COUPONS} WHERE k.id = $1`, [id]) });
  }
  if (method === 'DELETE') {
    if (await one(`SELECT 1 FROM coupon_redemptions WHERE coupon_id = $1 AND status <> 'released'`, [id])) fail(409, 'coupon_in_use');
    const row = await one('DELETE FROM coupons WHERE id = $1 RETURNING code', [id]);
    if (row) await logActivity(me, 'deleted', 'coupon', id, row.code);
    return sendJson(res, 200, { ok: true });
  }
  fail(405, 'method_not_allowed');
}

/* ------------------------------------------------------------ referrals */

const LEFT = 'GREATEST(EXTRACT(EPOCH FROM expires_at - LOCALTIMESTAMP), 0)::int';
const PERIOD = 'LOCALTIMESTAMP(0) + make_interval(days => (SELECT link_valid_days FROM referral_settings WHERE id = 1))';

/**
 * The link of a person; the same one every time. Its period starts again only once it is over, so that a countdown a friend
 * already saw never moves back. @param {{ email: string, name: string, lang: string, ip: string }} p
 */
async function referrerOf(p) {
  const key = emailKey(p.email);
  for (;;) {
    await query(`UPDATE referrers SET expires_at = ${PERIOD} WHERE email_key = $1 AND active AND (expires_at IS NULL OR expires_at <= LOCALTIMESTAMP)`, [key]);
    const found = await one(`SELECT *, ${LEFT} AS left FROM referrers WHERE email_key = $1`, [key]);
    if (found) return found;
    await query(`INSERT INTO referrers (email, email_key, name, lang, code, ip, expires_at) VALUES ($1,$2,$3,$4,$5,$6,${PERIOD}) ON CONFLICT DO NOTHING`, [p.email, key, p.name, p.lang, randomCode('', 8), p.ip]);
  }
}
const inviteUrl = (/** @type {Req} */ req, /** @type {any} */ r) => `${originOf(req)}/${r.lang}?invite=${r.code}`;

/** @param {Req} req @param {Res} res @param {string[]} seg @param {string} method */
export async function referralPublicRoute(req, res, seg, method) {
  const s = await referralSettings(db);
  const ip = clientIp(req);
  if (seg[1] && method === 'GET') {
    if (!(await rateLimit('invite', ip, 60, 600))) fail(429, 'too_many_requests');
    const r = s.enabled ? await one(`SELECT name, ${LEFT} AS left FROM referrers WHERE code = $1 AND active`, [normalizeCode(seg[1])]) : null;
    if (!r) fail(404, 'not_found');
    const name = str(r.name).split(' ')[0];
    if (!r.left) fail(410, 'referral_expired', { name });
    return sendJson(res, 200, { name, friend_percent: s.friend_percent, left: r.left, days: s.link_valid_days });
  }
  if (seg[1] || method !== 'POST') fail(seg[1] ? 404 : 405, seg[1] ? 'not_found' : 'method_not_allowed');
  const input = await jsonBody(req);
  if (input.website) return sendJson(res, 201, { url: '' }); // honeypot
  if (!s.enabled) fail(404, 'referral_disabled');
  const email = str(input.email).trim().toLowerCase();
  if (!isEmail(email)) fail(422, 'validation', { fields: { email: 'invalid' } });
  if (!(await rateLimit('referral', ip, 5, 3600))) fail(429, 'too_many_requests');
  const lang = langOf(input.lang);
  const name = clip(input.name, 190);
  await saveLead(db, { email, name, lang, source: 'referral', consent: false, ip });
  const r = await referrerOf({ email, name, lang, ip });
  if (!r.active) fail(403, 'referral_disabled');
  return sendJson(res, 201, { url: inviteUrl(req, { ...r, lang }), code: r.code, left: r.left, days: s.link_valid_days });
}

/** @param {Req} req @param {Res} res @param {{ id: number, name: string }} me @param {string[]} seg @param {string} method */
export async function referralsAdminRoute(req, res, me, seg, method) {
  const sub = seg[2] || '';
  if (!sub && method === 'GET') {
    const board = await rows(
      `SELECT r.id, r.email, r.name, r.lang, r.code, r.active, r.created_at, r.expires_at, r.expires_at <= LOCALTIMESTAMP AS expired, COUNT(f.id) FILTER (WHERE f.status <> 'cancelled') AS friends, COUNT(f.id) FILTER (WHERE f.status = 'completed') AS completed,
              COALESCE(SUM(o.total) FILTER (WHERE f.status = 'completed'), 0) AS revenue
         FROM referrers r LEFT JOIN referrals f ON f.referrer_id = r.id LEFT JOIN service_orders o ON o.id = f.order_id
        GROUP BY r.id ORDER BY completed DESC, friends DESC, r.id DESC LIMIT 500`,
    );
    const log = await rows(
      `SELECT f.id, f.status, f.friend_name, f.friend_email, f.flagged, f.created_at, f.completed_at, f.reward_percent, r.name AS referrer_name, r.email AS referrer_email,
              CASE WHEN o.discount_source = 'referral' THEN o.discount ELSE 0 END AS discount, o.id AS order_id, o.service_title, k.code AS reward_code, k.used_count > 0 AS reward_used
         FROM referrals f JOIN referrers r ON r.id = f.referrer_id JOIN service_orders o ON o.id = f.order_id LEFT JOIN coupons k ON k.id = f.reward_coupon_id ORDER BY f.id DESC LIMIT 500`,
    );
    return sendJson(res, 200, { settings: { ...(await referralSettings(db)), id: undefined }, board: board.map((r) => ({ ...r, url: inviteUrl(req, r) })), log });
  }
  if (sub === 'settings' && method === 'PUT') {
    const s = (await jsonBody(req)).settings || {};
    const pct = (/** @type {string} */ k, /** @type {number} */ min) => {
      const n = round2(Number(s[k]));
      if (!(n >= min && n <= 100)) fail(422, 'validation', { field: k });
      return n;
    };
    await query('UPDATE referral_settings SET enabled = $1, friend_percent = $2, reward_percent = $3, reward_valid_days = $4, link_valid_days = $5, updated_at = LOCALTIMESTAMP(0) WHERE id = 1', [
      s.enabled === true, pct('friend_percent', 1), pct('reward_percent', 0), int(s.reward_valid_days, 1, 3650, 'reward_valid_days'), int(s.link_valid_days, 1, 365, 'link_valid_days'),
    ]);
    await logActivity(me, 'updated', 'referral', null, 'Parrainage');
    return sendJson(res, 200, { settings: { ...(await referralSettings(db)), id: undefined } });
  }
  if (sub === 'links' && !seg[3] && method === 'POST') {
    const input = await jsonBody(req);
    const email = str(input.email).trim().toLowerCase();
    if (!isEmail(email)) fail(422, 'validation', { field: 'email' });
    const r = await referrerOf({ email, name: clip(input.name, 190), lang: langOf(input.lang), ip: '' });
    return sendJson(res, 201, { url: inviteUrl(req, r), code: r.code });
  }
  if (sub === 'links' && /^\d+$/.test(seg[3] || '') && method === 'PUT') {
    const r = await one('UPDATE referrers SET active = $2 WHERE id = $1 RETURNING id, active', [Number(seg[3]), (await jsonBody(req)).active === true]);
    return r ? sendJson(res, 200, r) : fail(404, 'not_found');
  }
  fail(404, 'not_found');
}
