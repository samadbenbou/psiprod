// @ts-check
/**
 * Leads: people who left their e-mail address (offer popup, newsletter, bookings, referral links).
 *
 *   public  POST /api/popup                 sign up for the welcome discount
 *           GET  /api/popup?code=           may this browser see the popup again? (its lead was deleted)
 *           GET/POST /api/unsubscribe/:token  confirmation page / unsubscribe (also one-click from mail apps)
 *   admin   GET  /api/admin/leads?q=&status=&source=&consent=1
 *           GET  /api/admin/leads/export    CSV
 *           POST /api/admin/leads           add
 *           PUT/DELETE /api/admin/leads/:id
 *           POST /api/admin/leads/send      { ids (50 at most), campaign, kind: promo | welcome, subject, body, coupon_id }
 *
 * Promotions only go to people who agreed to receive them (marketing_consent, a box they tick themselves).
 * The welcome code is what they asked for when signing up, so it can be sent to everybody who has one.
 */
import { waitUntil } from '@vercel/functions';
import { logActivity } from './activity.js';
import { recordEvent } from './analytics.js';
import { one, query, rateLimit, rows } from './db.js';
import { clientIp, escapeHtml, fail, isEmail, jsonBody, originOf, queryOf, sendJson, str } from './http.js';
import { csvCell } from './marketing.js';
import { TODAY, clip, emailKey, isCode, issueCoupon, langOf, popupSettings, saveLead, tx } from './promo.js';
import { deliverAll, promoMail, promoMailReady, promoSender, welcomeMail } from './promo-mail.js';

/** @typedef {import('node:http').IncomingMessage & { body?: unknown }} Req */
/** @typedef {import('node:http').ServerResponse} Res */

/** Keep the newsletter list in step with the consent of a lead. @param {import('./promo.js').Db} db @param {any} lead */
const subscribe = (db, lead) =>
  db.query(
    `INSERT INTO subscribers (email, name, lang, source, status, ip) VALUES ($1,$2,$3,$4,'subscribed',$5)
     ON CONFLICT (email) DO UPDATE SET status = 'subscribed'`,
    [lead.email, lead.name, lead.lang, lead.source, lead.ip],
  );

/* ------------------------------------------------------------ popup */

/**
 * The welcome offer of a person whose lead was deleted starts again: an unused code is removed, a used one stays with its booking
 * but no longer counts. @param {import('./promo.js').Db} db @param {string} key
 */
async function forgetWelcome(db, key) {
  await db.query(`DELETE FROM coupons k WHERE k.email_key = $1 AND k.source = 'welcome' AND NOT EXISTS (SELECT 1 FROM coupon_redemptions WHERE coupon_id = k.id AND status <> 'released')`, [key]);
  await db.query(`UPDATE coupons SET source = 'retired', active = false WHERE email_key = $1 AND source = 'welcome'`, [key]);
}

/** POST /api/popup { email, consent, lang, website (honeypot) } @param {Req} req @param {Res} res @param {string} method */
export async function popupRoute(req, res, method) {
  if (method === 'GET') {
    if (!(await rateLimit('popup_check', clientIp(req), 60, 600))) fail(429, 'too_many_requests');
    const code = str(queryOf(req).code);
    const known = isCode(code) && (await one(`SELECT 1 FROM coupons k JOIN leads l ON l.email_key = k.email_key WHERE k.code = $1 AND k.source = 'welcome'`, [code]));
    return sendJson(res, 200, { again: !known });
  }
  if (method !== 'POST') fail(405, 'method_not_allowed');
  const input = await jsonBody(req);
  if (input.website) return sendJson(res, 201, { ok: true, code: '' });
  const p = await popupSettings();
  if (!p.enabled) fail(404, 'popup_disabled');
  const email = str(input.email).trim().toLowerCase();
  if (!isEmail(email)) fail(422, 'validation', { fields: { email: 'invalid' } });
  const ip = clientIp(req);
  // Offices and mobile networks share one address: leave room for several people.
  if (!(await rateLimit('popup', ip, 20, 3600))) fail(429, 'too_many_requests');

  const key = emailKey(email);
  const { lead, coupon } = await tx(async (c) => {
    // One sign-up at a time for the same person.
    await c.query(`SELECT pg_advisory_xact_lock(hashtext('popup:' || $1))`, [key]);
    const known = (await c.query('SELECT 1 FROM leads WHERE email_key = $1 LIMIT 1', [key])).rows.length > 0;
    const l = await saveLead(c, { email, lang: langOf(input.lang), source: 'popup', consent: input.consent === true, ip });
    if (input.consent === true) await subscribe(c, l);
    // One welcome discount per person, and only before their first booking. Everybody who signed up or booked is a lead:
    // without one, the team deleted this person and the address may be used again.
    if (!known) await forgetWelcome(c, key);
    const had = known && (await c.query(`SELECT 1 FROM coupons WHERE email_key = $1 AND source = 'welcome' UNION ALL SELECT 1 FROM service_orders WHERE email_key = $1 AND status <> 'cancelled' LIMIT 1`, [key])).rows.length;
    if (had) return { lead: l, coupon: null };
    const issued = await issueCoupon(c, { prefix: 'WELCOME-', type: p.discount_type, value: p.discount_value, min: p.min_order, days: p.valid_days, email, source: 'welcome', description: 'Offre de bienvenue' });
    await c.query('UPDATE leads SET coupon_id = $2 WHERE id = $1', [l.id, issued.id]);
    return { lead: l, coupon: issued };
  }, 'already_subscribed');

  if (!coupon) return sendJson(res, 200, { ok: true, already: true });
  if (promoMailReady()) waitUntil(deliverAll([welcomeMail({ origin: originOf(req), lead, coupon })]));
  waitUntil(recordEvent(req, 'newsletter', '/').catch(() => {}));
  return sendJson(res, 201, { ok: true, code: coupon.code, expires_on: coupon.expires_on, emailed: promoMailReady() });
}

/* ------------------------------------------------------------ unsubscribe */

const U = {
  en: { title: 'Unsubscribe', ask: 'Stop receiving offers and news from PSIPROD at {email}?', yes: 'Unsubscribe', done: 'Done. You will not receive our offers any more.', bad: 'This link is not valid any more.' },
  fr: { title: 'Désabonnement', ask: 'Ne plus recevoir les offres et les nouvelles de PSIPROD à l’adresse {email} ?', yes: 'Se désabonner', done: 'C’est fait. Vous ne recevrez plus nos offres.', bad: 'Ce lien n’est plus valable.' },
  ar: { title: 'إلغاء الاشتراك', ask: 'هل تريد التوقف عن تلقي عروض وأخبار PSIPROD على {email}؟', yes: 'إلغاء الاشتراك', done: 'تم. لن تصلك عروضنا بعد الآن.', bad: 'هذا الرابط لم يعد صالحاً.' },
};

/** Opening the link only shows a button: mail filters open links by themselves. @param {Req} req @param {Res} res @param {string[]} seg @param {string} method */
export async function unsubscribeRoute(req, res, seg, method) {
  if (method !== 'GET' && method !== 'POST') fail(405, 'method_not_allowed');
  const token = str(seg[1]);
  const lead = /^[a-f0-9]{48}$/.test(token) ? await one('SELECT id, email, lang FROM leads WHERE token = $1', [token]) : null;
  const lang = lead ? /** @type {'fr'} */ (langOf(lead.lang)) : 'fr';
  const t = U[lang];
  if (lead && method === 'POST') await withdraw(lead.email);
  const body = !lead ? t.bad : method === 'POST' ? t.done : t.ask.replace('{email}', lead.email);
  res.statusCode = lead ? 200 : 404;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.end(`<!doctype html><html lang="${lang}" dir="${lang === 'ar' ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${t.title} — PSIPROD</title></head>
<body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#0b0b0c;color:#fff;font-family:'IBM Plex Sans',Segoe UI,Helvetica,Arial,sans-serif"><main style="max-width:420px;padding:32px;text-align:center"><p style="font-weight:700;color:#ed2123">PSIPROD</p><h1 style="font-size:24px">${t.title}</h1><p style="line-height:1.6;color:#c9c9cf">${escapeHtml(body)}</p>
${lead && method === 'GET' ? `<form method="post"><button style="margin-top:12px;padding:14px 28px;border:0;border-radius:999px;background:#ed2123;color:#fff;font:inherit;font-weight:600;cursor:pointer">${t.yes}</button></form>` : ''}</main></body></html>`);
}

/** No more promotions to this address, as a lead and as a newsletter subscriber. */
export async function withdraw(/** @type {string} */ email) {
  await query('UPDATE leads SET marketing_consent = false WHERE email = $1', [email]);
  await query(`UPDATE subscribers SET status = 'unsubscribed' WHERE email = $1`, [email]);
}

/* ------------------------------------------------------------ admin */

const STATUSES = ['new', 'contacted', 'converted', 'lost'];
const SELECT = `SELECT l.id, l.email, l.name, l.phone, l.lang, l.source, l.status, l.marketing_consent, l.consent_at, l.converted_at, l.created_at,
                       k.code AS coupon_code, k.used_count > 0 AS coupon_used, r.code AS invite_code, m.sent, m.last_sent
                  FROM leads l LEFT JOIN coupons k ON k.id = l.coupon_id LEFT JOIN referrers r ON r.email_key = l.email_key
                  LEFT JOIN LATERAL (SELECT COUNT(*) AS sent, MAX(created_at) AS last_sent FROM lead_emails WHERE lead_id = l.id AND status = 'sent') m ON true`;

/** @param {Req} req @param {Res} res @param {{ id: number, name: string }} me @param {string[]} seg @param {string} method */
export async function leadsAdminRoute(req, res, me, seg, method) {
  const sub = seg[2] || '';
  const id = /^\d+$/.test(sub) ? Number(sub) : null;

  if ((sub === '' || sub === 'export') && method === 'GET') {
    const q = queryOf(req);
    const list = await rows(
      `${SELECT} WHERE ($1 = '' OR l.status = $1) AND ($2 = '' OR l.source = $2) AND (NOT $3::boolean OR l.marketing_consent)
          AND ($4 = '' OR strpos(lower(concat_ws(' ', l.email, l.name, l.phone, k.code)), $4) > 0) ORDER BY l.created_at DESC, l.id DESC LIMIT ${sub ? 50_000 : 1000}`,
      [str(q.status), str(q.source), str(q.consent) === '1', str(q.q).trim().toLowerCase()],
    );
    if (sub === 'export') {
      const cols = ['email', 'name', 'phone', 'lang', 'source', 'status', 'marketing_consent', 'coupon_code', 'coupon_used', 'created_at', 'converted_at'];
      const lines = [cols.join(','), ...list.map((r) => cols.map((k) => csvCell(r[k] === true ? 'yes' : r[k] === false ? 'no' : r[k])).join(','))];
      res.statusCode = 200;
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="psiprod-leads-${new Date().toISOString().slice(0, 10)}.csv"`);
      res.setHeader('Cache-Control', 'no-store');
      res.end(`\uFEFF${lines.join('\r\n')}\r\n`);
      return;
    }
    const counts = await one(`SELECT COUNT(*) AS total, COUNT(*) FILTER (WHERE marketing_consent) AS consent, COUNT(*) FILTER (WHERE status = 'converted') AS converted, COUNT(*) FILTER (WHERE created_at > LOCALTIMESTAMP - INTERVAL '30 days') AS last30 FROM leads`);
    const sources = (await rows('SELECT DISTINCT source FROM leads ORDER BY 1')).map((r) => r.source);
    return sendJson(res, 200, { items: list, counts, sources, mail: { ready: promoMailReady(), from: (await promoSender()).email } });
  }

  if (sub === '' && method === 'POST') {
    const input = await jsonBody(req);
    const email = str(input.email).trim().toLowerCase();
    if (!isEmail(email)) fail(422, 'validation', { field: 'email' });
    const lead = await saveLead({ query }, { email, name: clip(input.name, 190), phone: clip(input.phone, 60), lang: langOf(input.lang), source: 'admin', consent: input.consent === true });
    if (input.consent === true) await subscribe({ query }, lead);
    return sendJson(res, 201, { item: await one(`${SELECT} WHERE l.id = $1`, [lead.id]) });
  }

  if (sub === 'send' && method === 'POST') return send(req, res, me);

  if (id === null) fail(404, 'not_found');
  if (method === 'PUT') {
    const input = await jsonBody(req);
    const lead = await one('SELECT * FROM leads WHERE id = $1', [id]);
    if (!lead) fail(404, 'not_found');
    if ('status' in input) {
      if (!STATUSES.includes(str(input.status))) fail(422, 'validation', { field: 'status' });
      await query(`UPDATE leads SET status = $2::varchar, converted_at = CASE WHEN $2::varchar = 'converted' THEN COALESCE(converted_at, LOCALTIMESTAMP(0)) END WHERE id = $1`, [id, str(input.status)]);
    }
    // The team can withdraw a consent for somebody, not give one.
    if (input.marketing_consent === false) await withdraw(lead.email);
    return sendJson(res, 200, { item: await one(`${SELECT} WHERE l.id = $1`, [id]) });
  }
  if (method === 'DELETE') {
    const lead = await one('DELETE FROM leads WHERE id = $1 RETURNING email', [id]);
    if (lead) await query('DELETE FROM subscribers WHERE email = $1', [lead.email]);
    return sendJson(res, 200, { ok: true });
  }
  fail(405, 'method_not_allowed');
}

/** @param {Req} req @param {Res} res @param {{ id: number, name: string }} me */
async function send(req, res, me) {
  const input = await jsonBody(req);
  if (!promoMailReady()) fail(409, 'mail_not_configured');
  const ids = [...new Set((Array.isArray(input.ids) ? input.ids : []).map(Number).filter((n) => Number.isInteger(n) && n > 0))];
  if (!ids.length) fail(422, 'nothing_selected');
  if (ids.length > 50) fail(422, 'too_many_recipients');
  const campaign = str(input.campaign);
  if (!/^[a-z0-9-]{8,40}$/i.test(campaign)) fail(422, 'validation', { field: 'campaign' });
  const welcome = input.kind === 'welcome';
  const subject = clip(input.subject, 200).replace(/[\r\n]+/g, ' ');
  const body = clip(input.body, 10_000);
  if (!welcome && !subject) fail(422, 'field_required', { field: 'subject' });
  if (!welcome && !body) fail(422, 'field_required', { field: 'body' });
  let coupon = null;
  if (!welcome && input.coupon_id) {
    coupon = await one(`SELECT * FROM coupons WHERE id = $1 AND active AND email_key = '' AND (expires_on IS NULL OR expires_on >= ${TODAY})`, [Number(input.coupon_id) || 0]);
    if (!coupon) fail(422, 'coupon_invalid');
  }

  // Unused welcome coupons only; promotions only with consent.
  const list = welcome
    ? await rows(`SELECT l.*, row_to_json(k) AS coupon FROM leads l JOIN coupons k ON k.id = l.coupon_id WHERE l.id = ANY($1::int[]) AND k.active AND k.used_count = 0 AND (k.expires_on IS NULL OR k.expires_on >= ${TODAY})`, [ids])
    : await rows('SELECT * FROM leads WHERE id = ANY($1::int[]) AND marketing_consent', [ids]);
  // Claim each recipient first: a retry of the same campaign only reaches those it failed for.
  const claimed = new Set(
    (
      await rows(
        `INSERT INTO lead_emails (lead_id, campaign, kind, subject, sent_by) SELECT unnest($1::int[]), $2, $3, $4, $5
         ON CONFLICT (campaign, lead_id) DO UPDATE SET status = 'sending' WHERE lead_emails.status = 'failed' RETURNING lead_id`,
        [list.map((l) => l.id), campaign, welcome ? 'welcome' : 'promo', welcome ? 'Welcome' : subject, me.id],
      )
    ).map((r) => r.lead_id),
  );
  const todo = list.filter((l) => claimed.has(l.id));
  const origin = originOf(req);
  const results = todo.length ? await deliverAll(todo.map((l) => (welcome ? welcomeMail({ origin, lead: l, coupon: l.coupon }) : promoMail({ origin, lead: l, subject, body, coupon })))) : [];
  const ok = todo.filter((_, i) => results[i]).map((l) => l.id);
  const failed = todo.filter((_, i) => !results[i]).map((l) => l.id);
  await query(`UPDATE lead_emails SET status = CASE WHEN lead_id = ANY($2::int[]) THEN 'sent' ELSE 'failed' END WHERE campaign = $1 AND lead_id = ANY($3::int[])`, [campaign, ok, [...ok, ...failed]]);
  await query(`UPDATE leads SET status = 'contacted' WHERE id = ANY($1::int[]) AND status = 'new'`, [ok]);
  if (ok.length) await logActivity(me, 'sent', 'lead', null, `${welcome ? 'Welcome' : subject} → ${ok.length}`);
  return sendJson(res, 200, { sent: ok.length, failed: failed.length, skipped: ids.length - todo.length });
}
