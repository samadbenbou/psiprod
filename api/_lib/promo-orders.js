// @ts-check
/**
 * Services booked on the website (there is no online payment: the team confirms, then marks the booking completed).
 *
 *   public  POST /api/orders/check   price of a service with a coupon or an invitation, without booking
 *           POST /api/orders         book
 *   admin   GET  /api/admin/orders?q=&status=
 *           PUT  /api/admin/orders/:id   { subtotal?, status?, notes?, send_quote? }
 *
 * status: new -> confirmed -> completed, or cancelled at any time.
 * An open order reserves one use of its coupon. Completing it counts the use and rewards the referrer; cancelling
 * gives the use back.
 *
 * A booking with a promo code and a known price gets its quote (devis) at once: it is created in the commercial module and
 * sent to the client. For the others the team sets the price, and send_quote does the same in one click. The offer is a snapshot taken at booking: a coupon edited later does not change the order.
 */
import { waitUntil } from '@vercel/functions';
import { logActivity } from './activity.js';
import { quoteOfOrder, quoteSent, quoteToSend, repriceOrderQuote } from './business.js';
import { recordEvent } from './analytics.js';
import { one, query, rateLimit, rows, settingsAll } from './db.js';
import { charLength, clientIp, fail, isEmail, jsonBody, originOf, queryOf, sendJson, str } from './http.js';
import { NO_OFFER, clip, discountOf, emailKey, findCoupon, issueCoupon, langOf, normalizeCode, phoneKey, referralSettings, round2, saveLead, tx } from './promo.js';
import { deliverAll, moneyText, orderMail, orderNotice, promoMailReady, quoteMail, rewardMail } from './promo-mail.js';
import { pushToAdmins } from './push.js';
import { quotePdf } from './quote-pdf.js';

/** @typedef {import('./promo.js').Db} Db */
/** @typedef {import('./promo.js').Offer} Offer */

/** @type {Db} */
const db = { query };

/**
 * Invitation this customer may use, or null: the programme is on, the link is not their own, and it has not expired, and
 * they never booked before.
 * The answer does not say which rule failed, so that nobody can test whether an address is a customer.
 * @param {Db} d @param {string} code @param {string} key email key, '' when not typed yet @param {string} phone phone key
 */
async function findInvite(d, code, key, phone) {
  const settings = await referralSettings(d);
  if (!settings.enabled || !code) return null;
  const referrer = (await d.query('SELECT *, EXTRACT(EPOCH FROM expires_at - LOCALTIMESTAMP)::int AS left FROM referrers WHERE code = $1 AND active AND expires_at > LOCALTIMESTAMP', [code])).rows[0];
  if (!referrer || referrer.email_key === key) return null;
  if (phone) {
    const own = (await d.query(`SELECT 1 FROM service_orders WHERE email_key = $1 AND phone_key = $2 UNION ALL SELECT 1 FROM leads WHERE email_key = $1 AND right(regexp_replace(phone, '\\D', '', 'g'), 9) = $2 LIMIT 1`, [referrer.email_key, phone])).rows.length;
    if (own) return null;
  }
  const known = (await d.query(`SELECT 1 FROM service_orders WHERE status <> 'cancelled' AND (email_key = $1 OR (phone_key <> '' AND phone_key = $2)) LIMIT 1`, [key, phone])).rows.length;
  if (key && known) return null;
  /** @type {Offer} */
  const offer = { source: 'referral', type: 'percent', value: settings.friend_percent, min: 0, code: '', left: referrer.left };
  return { referrer, offer, reward_percent: settings.reward_percent };
}

/**
 * Service, price and discount for a request. One discount per booking: a coupon that was typed replaces the invitation's
 * discount, but the referrer is still rewarded.
 * @param {Db} d @param {Record<string, any>} input @param {boolean} lock
 */
async function priceOf(d, input, lock) {
  const service = (await d.query('SELECT id, title_en, title_fr, title_ar, online_price FROM services WHERE id = $1 AND active = true', [Number.parseInt(str(input.service_id), 10) || 0])).rows[0];
  if (!service) fail(422, 'validation', { fields: { service_id: 'invalid' } });
  const email = str(input.email).trim().toLowerCase();
  const key = isEmail(email) ? emailKey(email) : '';
  const subtotal = service.online_price > 0 ? Number(service.online_price) : null;
  const invite = await findInvite(d, normalizeCode(input.invite), key, phoneKey(str(input.phone)));
  const code = normalizeCode(input.coupon);
  const coupon = code ? await findCoupon(d, code, key, subtotal, lock) : null;
  const offer = coupon?.offer || invite?.offer || NO_OFFER;
  const discount = subtotal === null ? 0 : discountOf(subtotal, offer);
  const total = subtotal === null ? null : round2(subtotal - discount);
  const quote = { subtotal, discount, total, currency: 'MAD', offer: offer.source ? { source: offer.source, type: offer.type, value: offer.value, code: offer.code, min_order: offer.min, left: offer.left ?? null } : null };
  return { service, email, key, coupon, invite, offer, quote };
}

/**
 * @param {import('node:http').IncomingMessage & { body?: unknown }} req
 * @param {import('node:http').ServerResponse} res
 * @param {string[]} seg
 * @param {string} method
 */
export async function ordersPublicRoute(req, res, seg, method) {
  if (method !== 'POST') fail(405, 'method_not_allowed');
  const input = await jsonBody(req);
  const ip = clientIp(req);

  if (seg[1] === 'check' && !seg[2]) {
    // Only codes are limited strictly: they could be guessed. A price without a code can be asked freely.
    if (!(await (input.coupon ? rateLimit('coupon', ip, 20, 600) : rateLimit('order_check', ip, 120, 600)))) fail(429, 'too_many_requests');
    return sendJson(res, 200, (await priceOf(db, input, false)).quote);
  }
  if (seg[1]) fail(404, 'not_found');

  if (input.website) return sendJson(res, 201, { ok: true, order: null }); // honeypot
  const name = clip(input.name, 190);
  const email = str(input.email).trim().toLowerCase();
  const phone = clip(input.phone, 60);
  const message = clip(input.message, 5000);
  const date = str(input.preferred_date);
  /** @type {Record<string, string>} */
  const errors = {};
  if (charLength(name) < 2) errors.name = 'invalid';
  if (!isEmail(email)) errors.email = 'invalid';
  if (!phoneKey(phone)) errors.phone = 'invalid';
  if (date && (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date)))) errors.preferred_date = 'invalid';
  if (Object.keys(errors).length) fail(422, 'validation', { fields: errors });
  if (!(await rateLimit('order', ip, 6, 3600))) fail(429, 'too_many_requests');
  const lang = langOf(input.lang);

  const order = await tx(async (c) => {
    const p = await priceOf(c, input, true);
    // The visitor saw a price: if it changed since (offer ended, not a new customer…), show the new one before booking.
    const seen = input.seen && typeof input.seen === 'object' ? input.seen : {};
    if ((seen.total ?? null) !== p.quote.total || str(seen.source) !== p.offer.source) fail(409, 'price_changed', { quote: p.quote });
    const o = (
      await c.query(
        `INSERT INTO service_orders (service_id, service_title, name, email, email_key, phone, phone_key, company, message, preferred_date, lang, subtotal, discount, total,
                                     discount_source, discount_type, discount_value, min_order, coupon_code, ip)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20) RETURNING *`,
        [p.service.id, str(p.service[`title_${lang}`] || p.service.title_en), name, email, p.key, phone, phoneKey(phone), clip(input.company, 190), message, date || null, lang,
          p.quote.subtotal, p.quote.discount, p.quote.total, p.offer.source, p.offer.type, p.offer.value, p.offer.min, p.offer.code, ip],
      )
    ).rows[0];
    if (p.coupon) await c.query('INSERT INTO coupon_redemptions (coupon_id, order_id, email_key) VALUES ($1,$2,$3)', [p.coupon.id, o.id, p.key]);
    if (p.invite) {
      await c.query('INSERT INTO referrals (referrer_id, order_id, friend_email, friend_email_key, friend_name, reward_percent, flagged) VALUES ($1,$2,$3,$4,$5,$6,$7)', [
        p.invite.referrer.id, o.id, email, p.key, name, p.invite.reward_percent, !!p.invite.referrer.ip && p.invite.referrer.ip === ip,
      ]);
    }
    await saveLead(c, { email, name, phone, lang, source: p.invite ? 'referral' : 'booking', consent: false, ip });
    return o;
  }, 'offer_already_used');

  let quoted = false;
  if (order.discount_source === 'coupon' && order.subtotal !== null && promoMailReady()) {
    try {
      order.quote_id = await quoteOfOrder(order, null);
      quoted = true;
    } catch (e) {
      // The booking stands: the client gets the usual confirmation and the team can send the quote from the admin.
      console.error('PSIPROD automatic quote failed:', /** @type {Error} */ (e)?.message);
    }
  }
  // No fixed price: the client waits for a quote from the team.
  pushToAdmins('orders', order.subtotal === null ? 'quote' : 'order', {
    name: [order.name, order.company].filter(Boolean).join(' · '),
    text: [[order.service_title, order.total === null ? '' : moneyText(order.total, 'fr')].filter(Boolean).join(' · '), order.message].filter(Boolean).join('\n'),
    url: `/admin/orders?id=${order.id}`,
    tag: `order-${order.id}`,
  });
  waitUntil(notifyOrder(order, originOf(req), quoted));
  waitUntil(recordEvent(req, 'order', '/order').catch(() => {}));
  return sendJson(res, 201, { ok: true, order: { id: order.id, service: order.service_title, subtotal: order.subtotal, discount: order.discount, total: order.total, quoted } });
}

/** @param {any} order @param {string} origin @param {boolean} quoted */
async function notifyOrder(order, origin, quoted) {
  try {
    if (!promoMailReady()) return;
    const settings = await settingsAll();
    const team = str(settings.notify_email || settings.contact_email);
    const number = quoted ? await sendQuote(order, origin, null) : '';
    // When the quote could not be sent, the client still gets the confirmation.
    const quote = number ? `${number}, envoyé au client` : quoted ? 'Créé mais pas envoyé : envoyez-le depuis la réservation' : order.subtotal === null ? 'Indiquez le prix dans la réservation pour envoyer le devis' : '';
    await deliverAll([...(number ? [] : [await orderMail(order, origin)]), ...(isEmail(team) ? [orderNotice(order, team, origin, quote)] : [])]);
  } catch (e) {
    console.error('PSIPROD order mail failed:', /** @type {Error} */ (e)?.message);
  }
}

/** Sends the quote of a booking to its client. @param {any} order @param {string} origin @param {any} me @returns {Promise<string>} its number, or '' when it was not sent */
async function sendQuote(order, origin, me) {
  const { doc, party, biz, token } = await quoteToSend(order.quote_id);
  const pdf = await quotePdf({ doc, party, biz, origin }).catch((e) => {
    console.error('PSIPROD quote PDF failed:', e?.message); // the message then only links to the quote
    return null;
  });
  const [sent] = await deliverAll([await quoteMail({ order, doc, token, origin, pdf })]);
  if (!sent) return '';
  await quoteSent(doc, order.email, me);
  return doc.number;
}

/* ------------------------------------------------------------ admin */

const STATUSES = ['new', 'confirmed', 'completed', 'cancelled'];
const LIST = `SELECT o.*, r.name AS referrer_name, r.email AS referrer_email, f.flagged,
                     d.number AS quote_number, d.status AS quote_status, d.total AS quote_total, d.sent_at AS quote_sent_at
                FROM service_orders o LEFT JOIN referrals f ON f.order_id = o.id LEFT JOIN referrers r ON r.id = f.referrer_id LEFT JOIN biz_documents d ON d.id = o.quote_id`;
const orderOut = (/** @type {any} */ o) => {
  const { ip: _ip, email_key: _key, phone_key: _phone, ...rest } = o;
  return rest;
};

/** Count the coupon, reward the referrer, mark the lead as converted. @param {import('pg').PoolClient} c @param {any} o */
async function complete(c, o) {
  const used = (await c.query(`UPDATE coupon_redemptions SET status = $2 WHERE order_id = $1 RETURNING coupon_id`, [o.id, o.discount > 0 ? 'used' : 'released'])).rows[0];
  if (used && o.discount > 0) await c.query('UPDATE coupons SET used_count = used_count + 1 WHERE id = $1', [used.coupon_id]);
  await c.query(`UPDATE leads SET status = 'converted', converted_at = COALESCE(converted_at, LOCALTIMESTAMP(0)) WHERE email_key = $1`, [o.email_key]);
  const ref = (await c.query(`SELECT f.*, r.email, r.name, r.lang FROM referrals f JOIN referrers r ON r.id = f.referrer_id WHERE f.order_id = $1 AND f.status = 'pending'`, [o.id])).rows[0];
  if (!ref) return null;
  let coupon = null;
  if (ref.reward_percent > 0) {
    const { reward_valid_days: days } = await referralSettings(c);
    coupon = await issueCoupon(c, { prefix: 'MERCI-', type: 'percent', value: ref.reward_percent, days, email: ref.email, source: 'referral', description: `Parrainage : ${ref.friend_name}`.slice(0, 190) });
  }
  await c.query(`UPDATE referrals SET status = 'completed', completed_at = LOCALTIMESTAMP(0), discount_applied = $2, reward_coupon_id = $3 WHERE id = $1`, [ref.id, o.discount_source === 'referral' ? o.discount : 0, coupon?.id ?? null]);
  return coupon ? { referrer: { email: ref.email, name: ref.name, lang: ref.lang }, friend: str(ref.friend_name).split(' ')[0], coupon } : null;
}

/** Give the coupon use back; a reward that was not used yet is switched off. @param {import('pg').PoolClient} c @param {any} o */
async function cancel(c, o) {
  const red = (await c.query('SELECT * FROM coupon_redemptions WHERE order_id = $1 FOR UPDATE', [o.id])).rows[0];
  if (red?.status === 'used') await c.query('UPDATE coupons SET used_count = GREATEST(used_count - 1, 0) WHERE id = $1', [red.coupon_id]);
  if (red) await c.query(`UPDATE coupon_redemptions SET status = 'released' WHERE id = $1`, [red.id]);
  const ref = (await c.query(`UPDATE referrals SET status = 'cancelled' WHERE order_id = $1 RETURNING reward_coupon_id`, [o.id])).rows[0];
  if (ref?.reward_coupon_id) await c.query('UPDATE coupons SET active = false WHERE id = $1 AND used_count = 0', [ref.reward_coupon_id]);
}

/**
 * @param {import('node:http').IncomingMessage & { body?: unknown }} req
 * @param {import('node:http').ServerResponse} res
 * @param {{ id: number, name: string, role?: string }} me
 * @param {string[]} seg
 * @param {string} method
 */
export async function ordersAdminRoute(req, res, me, seg, method) {
  const id = /^\d+$/.test(seg[2] || '') ? Number(seg[2]) : null;
  if (!seg[2] && method === 'GET') {
    const q = queryOf(req);
    const status = STATUSES.includes(str(q.status)) ? str(q.status) : '';
    const list = await rows(
      `${LIST} WHERE ($1 = '' OR o.status = $1) AND ($2 = '' OR strpos(lower(concat_ws(' ', '#' || o.id, o.name, o.email, o.company, o.service_title, o.coupon_code, d.number)), $2) > 0) ORDER BY o.id DESC LIMIT 500`,
      [status, str(q.q).trim().toLowerCase()],
    );
    const counts = Object.fromEntries((await rows('SELECT status, COUNT(*) AS n FROM service_orders GROUP BY 1')).map((r) => [r.status, r.n]));
    const revenue = (await one(`SELECT COALESCE(SUM(total), 0) AS total, COALESCE(SUM(discount), 0) AS discount FROM service_orders WHERE status = 'completed'`)) || {};
    return sendJson(res, 200, { items: list.map(orderOut), counts, revenue: revenue.total, discounts: revenue.discount });
  }
  if (id === null) fail(404, 'not_found');
  if (method !== 'PUT') fail(405, 'method_not_allowed');

  const input = await jsonBody(req);
  if (input.send_quote === true && !promoMailReady()) fail(503, 'mail_not_configured');
  const { order, reward, changed, before } = await tx(async (c) => {
    const o = (await c.query('SELECT * FROM service_orders WHERE id = $1 FOR UPDATE', [id])).rows[0];
    if (!o) fail(404, 'not_found');
    const total = o.total;
    const next = input.status === undefined ? o.status : str(input.status);
    if (!STATUSES.includes(next)) fail(422, 'validation', { field: 'status' });
    const closed = o.status === 'completed' || o.status === 'cancelled';
    // A completed order can only be cancelled; a cancelled one stays so (its coupon may have been used elsewhere).
    if (next !== o.status && (o.status === 'cancelled' || (o.status === 'completed' && next !== 'cancelled'))) fail(409, 'order_closed');
    if ('notes' in input) o.notes = clip(input.notes, 5000);
    if ('subtotal' in input) {
      const v = input.subtotal === null || input.subtotal === '' ? null : round2(Number(input.subtotal));
      if (v !== null && !(v > 0 && v < 1e9)) fail(422, 'invalid_amount');
      if (v !== o.subtotal && closed) fail(409, 'order_closed');
      if (!closed) {
        o.subtotal = v;
        o.discount = v === null ? 0 : discountOf(v, { source: o.discount_source, type: o.discount_type, value: o.discount_value, min: o.min_order, code: o.coupon_code });
        o.total = v === null ? null : round2(v - o.discount);
      }
    }
    if ((next === 'completed' || input.send_quote === true) && o.subtotal === null) fail(422, 'amount_required');
    if (input.send_quote === true && next === 'cancelled') fail(409, 'order_closed');
    let thanks = null;
    if (next !== o.status && next === 'completed') thanks = await complete(c, o);
    if (next !== o.status && next === 'cancelled') await cancel(c, o);
    await c.query(
      `UPDATE service_orders SET status = $2::varchar, subtotal = $3, discount = $4, total = $5, notes = $6,
              completed_at = CASE WHEN $2::varchar = 'completed' THEN COALESCE(completed_at, LOCALTIMESTAMP(0)) END WHERE id = $1`,
      [id, next, o.subtotal, o.discount, o.total, o.notes],
    );
    return { order: (await c.query(`${LIST} WHERE o.id = $1`, [id])).rows[0], reward: thanks, changed: next !== o.status, before: total };
  });
  if (changed) await logActivity(me, order.status, 'order', order.id, `#${order.id} — ${order.service_title} (${order.name})`);
  if (reward && promoMailReady()) waitUntil(deliverAll([rewardMail({ origin: originOf(req), ...reward })]));
  if (order.total !== before) await repriceOrderQuote(order, before, me);
  let quote = '';
  if (input.send_quote === true) {
    order.quote_id = await quoteOfOrder(order, me);
    quote = await sendQuote(order, originOf(req), me);
    if (!quote) fail(502, 'quote_not_sent');
  }
  return sendJson(res, 200, { item: orderOut(order), quote, reward: reward ? { code: reward.coupon.code, email: reward.referrer.email } : null });
}
