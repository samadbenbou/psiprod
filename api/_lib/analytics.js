// @ts-check
/**
 * First-party, cookie-less website analytics (page views + conversions) and the admin reports.
 *
 * Privacy by design: no cookie, no raw IP stored. A visitor id is a short hash of
 * (daily salt + IP + user agent); the salt changes every UTC day, so a visitor cannot be followed
 * from one day to the next and the hash cannot be reversed to an IP. "Visitors" are therefore
 * daily unique visitors (summed over the period), like Plausible / Fathom.
 */
import crypto from 'node:crypto';
import { getSessionSecret, one, query, rows } from './db.js';
import { LANGS, clientIp, fail, header, jsonBody, queryOf, sendJson, str } from './http.js';

const BOT_RE =
  /bot\b|bot\/|crawl|spider|slurp|mediapartners|facebookexternalhit|facebookcatalog|embedly|quora link preview|whatsapp|telegrambot|discordbot|slackbot|skypeuripreview|bitlybot|vkshare|pinterest\/|preview|headless|lighthouse|pagespeed|gtmetrix|pingdom|uptime|monitor|statuscake|curl\/|wget|python-|axios|node-fetch|undici|go-http|java\/|okhttp|httpclient|libwww|phantom|selenium|playwright|puppeteer|electron|scrapy|semrush|ahrefs|mj12|dotbot|petalbot|yandex|baidu|bingpreview|applebot|duckduck|seznam/i;

const CONVERSIONS = new Set(['contact', 'apply', 'newsletter', 'order']);

/* ------------------------------------------------------------ helpers */

/** @param {string} ua */
export function parseUa(ua) {
  const s = ua || '';
  let device = 'desktop';
  if (/iPad|Tablet|PlayBook|Silk|Kindle|(Android(?!.*Mobile))/i.test(s)) device = 'tablet';
  else if (/Mobi|iPhone|iPod|Android|Windows Phone|Opera Mini/i.test(s)) device = 'mobile';

  let browser = 'Other';
  if (/Edg(e|A|iOS)?\//.test(s)) browser = 'Edge';
  else if (/OPR\/|Opera/.test(s)) browser = 'Opera';
  else if (/SamsungBrowser/.test(s)) browser = 'Samsung Internet';
  else if (/YaBrowser/.test(s)) browser = 'Yandex';
  else if (/FBAN|FBAV|FB_IAB/.test(s)) browser = 'Facebook app';
  else if (/Instagram/.test(s)) browser = 'Instagram app';
  else if (/LinkedInApp/.test(s)) browser = 'LinkedIn app';
  else if (/Firefox|FxiOS/.test(s)) browser = 'Firefox';
  else if (/Chrome|CriOS|Chromium/.test(s)) browser = 'Chrome';
  else if (/Safari/.test(s)) browser = 'Safari';
  else if (/MSIE|Trident/.test(s)) browser = 'Internet Explorer';

  let os = 'Other';
  if (/Windows/.test(s)) os = 'Windows';
  else if (/iPhone|iPad|iPod/.test(s)) os = 'iOS';
  else if (/Android/.test(s)) os = 'Android';
  else if (/CrOS/.test(s)) os = 'ChromeOS';
  else if (/Mac OS X|Macintosh/.test(s)) os = 'macOS';
  else if (/Linux/.test(s)) os = 'Linux';
  return { device, browser, os };
}

/** @type {{ day: string, salt: string } | null} */
let saltCache = null;

/** Visitor id for today: 16 hex chars of sha256(daily salt + ip + user agent). */
async function visitorId(/** @type {import('node:http').IncomingMessage} */ req) {
  const day = new Date().toISOString().slice(0, 10);
  if (!saltCache || saltCache.day !== day) {
    const secret = await getSessionSecret();
    saltCache = { day, salt: crypto.createHash('sha256').update(`psi-analytics|${secret}|${day}`).digest('hex') };
  }
  return crypto.createHash('sha256').update(`${saltCache.salt}|${clientIp(req)}|${header(req, 'user-agent')}`).digest('hex').slice(0, 16);
}

/** Country / city from Vercel's geo headers (empty in local development). */
function geo(/** @type {import('node:http').IncomingMessage} */ req) {
  const country = header(req, 'x-vercel-ip-country').toUpperCase();
  let city = header(req, 'x-vercel-ip-city');
  try {
    city = decodeURIComponent(city);
  } catch {
    /* keep raw */
  }
  return { country: /^[A-Z]{2}$/.test(country) ? country : '', city: [...city].slice(0, 100).join('') };
}

const clip = (/** @type {unknown} */ v, /** @type {number} */ n) => [...str(v).trim()].slice(0, n).join('');

/** Host of a referrer URL, without "www.", or '' (same site, invalid, none). */
function referrerHost(/** @type {string} */ ref, /** @type {string} */ ownHost) {
  if (!ref) return '';
  try {
    const u = new URL(ref);
    if (u.protocol === 'android-app:') return u.hostname.slice(0, 190);
    if (!/^https?:$/.test(u.protocol)) return '';
    const host = u.hostname.toLowerCase().replace(/^www\./, '');
    const own = ownHost.toLowerCase().replace(/:\d+$/, '').replace(/^www\./, '');
    if (!host || host === own) return '';
    return host.slice(0, 190);
  } catch {
    return '';
  }
}

/** Normalised page path: pathname only (no query string or hash), no trailing slash. */
function cleanPath(/** @type {unknown} */ p) {
  let s = str(p).trim();
  if (!s.startsWith('/')) return '';
  s = s.split(/[?#]/)[0];
  try {
    s = decodeURI(s);
  } catch {
    /* keep */
  }
  s = s.replace(/\/{2,}/g, '/');
  if (s.length > 1) s = s.replace(/\/$/, '');
  return [...s].slice(0, 300).join('');
}

// Cheap per-instance throttle: the same visitor + path is counted once per 10 s (double mounts,
// reloads) and at most 120 events per visitor per 10 minutes.
/** @type {Map<string, number>} */
const recent = new Map();
/** @type {Map<string, { n: number, t: number }>} */
const perVisitor = new Map();

function throttled(/** @type {string} */ vid, /** @type {string} */ key) {
  const now = Date.now();
  if (recent.size > 5000) {
    for (const [k, t] of recent) if (now - t > 10_000) recent.delete(k);
    if (recent.size > 5000) recent.clear();
  }
  if (perVisitor.size > 5000) perVisitor.clear();
  const k = `${vid}|${key}`;
  const last = recent.get(k);
  if (last && now - last < 10_000) return true;
  recent.set(k, now);
  const pv = perVisitor.get(vid);
  if (!pv || now - pv.t > 600_000) perVisitor.set(vid, { n: 1, t: now });
  else if (++pv.n > 120) return true;
  return false;
}

function isBot(/** @type {import('node:http').IncomingMessage} */ req) {
  const ua = header(req, 'user-agent');
  return !ua || ua.length < 20 || BOT_RE.test(ua) || header(req, 'purpose') === 'prefetch' || header(req, 'sec-purpose').includes('prefetch');
}

/* ------------------------------------------------------------ public beacon */

/**
 * Public beacon: POST /api/track  { p: path, r: referrer, l: lang, w: screen width, u: { source, medium, campaign } }
 * @param {import('node:http').IncomingMessage & { body?: unknown }} req
 * @param {import('node:http').ServerResponse} res
 * @param {string} method
 */
export async function trackRoute(req, res, method) {
  if (method !== 'POST') fail(405, 'method_not_allowed');
  const input = await jsonBody(req);
  const path = cleanPath(input.p);
  if (!path || isBot(req) || /^\/(admin|doc|api)(\/|$)/.test(path)) return sendJson(res, 202, { ok: true });

  const vid = await visitorId(req);
  if (throttled(vid, path)) return sendJson(res, 202, { ok: true });

  const ua = header(req, 'user-agent');
  const { device: uaDevice, browser, os } = parseUa(ua);
  const width = Number(input.w) || 0;
  const device = uaDevice === 'desktop' && width > 0 && width < 768 && /Android|Mobile/i.test(ua) ? 'mobile' : uaDevice;
  const first = path.split('/')[1] || '';
  const lang = LANGS.includes(/** @type {any} */ (input.l)) ? str(input.l) : LANGS.includes(/** @type {any} */ (first)) ? first : '';
  const u = input.u && typeof input.u === 'object' ? /** @type {Record<string, unknown>} */ (input.u) : {};
  const { country, city } = geo(req);
  const ownHost = header(req, 'x-forwarded-host') || header(req, 'host');

  await query(
    `INSERT INTO analytics_events (type, path, referrer, utm_source, utm_medium, utm_campaign, country, city, device, browser, os, lang, vid)
     VALUES ('pageview', $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
    [
      path,
      referrerHost(str(input.r), ownHost),
      clip(u.source, 100).toLowerCase(),
      clip(u.medium, 100).toLowerCase(),
      clip(u.campaign, 100),
      country,
      city,
      device,
      browser,
      os,
      lang,
      vid,
    ],
  );
  // Retention: keep about 13 months of raw events (cleaned up now and then).
  if (Math.random() < 0.002) await query(`DELETE FROM analytics_events WHERE ts < LOCALTIMESTAMP - INTERVAL '400 days'`).catch(() => {});
  return sendJson(res, 202, { ok: true });
}

/**
 * Server-side conversion event (contact form sent, job application, newsletter sign-up…).
 * @param {import('node:http').IncomingMessage} req @param {string} type @param {string} [path]
 */
export async function recordEvent(req, type, path = '') {
  if (!CONVERSIONS.has(type) || isBot(req)) return;
  const vid = await visitorId(req);
  const { device, browser, os } = parseUa(header(req, 'user-agent'));
  const { country, city } = geo(req);
  await query(
    `INSERT INTO analytics_events (type, path, country, city, device, browser, os, vid) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [type, cleanPath(path) || '', country, city, device, browser, os, vid],
  );
}

/* ------------------------------------------------------------ admin reports */

/** @typedef {{ start: string, end: string, prevStart: string, unit: 'day' | 'month', buckets: string[] }} Period */

const pad = (/** @type {number} */ n) => String(n).padStart(2, '0');
const ymd = (/** @type {Date} */ d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;

/**
 * Period boundaries (UTC dates, end exclusive) and the list of buckets for the series.
 * @param {string} range 7d | 30d | 90d | 12m
 * @returns {Period}
 */
function periodOf(range) {
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  const tomorrow = new Date(today.getTime() + 86_400_000);
  if (range === '12m') {
    const start = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 11, 1));
    const prevStart = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 23, 1));
    const buckets = [];
    for (let i = 0; i < 12; i++) {
      const d = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + i, 1));
      buckets.push(`${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`);
    }
    return { start: ymd(start), end: ymd(tomorrow), prevStart: ymd(prevStart), unit: 'month', buckets };
  }
  const days = range === '7d' ? 7 : range === '90d' ? 90 : 30;
  const start = new Date(today.getTime() - (days - 1) * 86_400_000);
  const prevStart = new Date(start.getTime() - days * 86_400_000);
  const buckets = [];
  for (let i = 0; i < days; i++) buckets.push(ymd(new Date(start.getTime() + i * 86_400_000)));
  return { start: ymd(start), end: ymd(tomorrow), prevStart: ymd(prevStart), unit: 'day', buckets };
}

/** Totals for [from, to): visitors (daily uniques), page views, bounce rate, conversions. */
async function totals(/** @type {string} */ from, /** @type {string} */ to) {
  const r = await one(
    `WITH ev AS (SELECT type, vid FROM analytics_events WHERE ts >= $1::date AND ts < $2::date),
          v AS (SELECT vid, COUNT(*) FILTER (WHERE type = 'pageview') AS pv FROM ev GROUP BY vid)
     SELECT (SELECT COUNT(*) FROM v WHERE pv > 0) AS visitors,
            (SELECT COUNT(*) FROM ev WHERE type = 'pageview') AS pageviews,
            (SELECT COUNT(*) FROM v WHERE pv = 1) AS bounces,
            (SELECT COUNT(*) FROM ev WHERE type = 'contact') AS contact,
            (SELECT COUNT(*) FROM ev WHERE type = 'apply') AS apply,
            (SELECT COUNT(*) FROM ev WHERE type = 'newsletter') AS newsletter,
            (SELECT COUNT(*) FROM ev WHERE type = 'order') AS orders`,
    [from, to],
  );
  const visitors = Number(r?.visitors || 0);
  const pageviews = Number(r?.pageviews || 0);
  const conversions = { contact: Number(r?.contact || 0), apply: Number(r?.apply || 0), newsletter: Number(r?.newsletter || 0), order: Number(r?.orders || 0) };
  const conv = conversions.contact + conversions.apply + conversions.newsletter + conversions.order;
  return {
    visitors,
    pageviews,
    pages_per_visit: visitors ? Math.round((pageviews / visitors) * 100) / 100 : 0,
    bounce_rate: visitors ? Math.round((Number(r?.bounces || 0) / visitors) * 1000) / 10 : 0,
    conversions,
    conversion_total: conv,
    conversion_rate: visitors ? Math.round((conv / visitors) * 1000) / 10 : 0,
  };
}

/** Visitors / page views per bucket (day or month). */
async function series(/** @type {Period} */ p) {
  const fmt = p.unit === 'month' ? 'YYYY-MM' : 'YYYY-MM-DD';
  const list = await rows(
    `SELECT to_char(ts, '${fmt}') AS b,
            COUNT(DISTINCT vid) FILTER (WHERE type = 'pageview') AS visitors,
            COUNT(*) FILTER (WHERE type = 'pageview') AS pageviews,
            COUNT(*) FILTER (WHERE type <> 'pageview') AS conversions
       FROM analytics_events WHERE ts >= $1::date AND ts < $2::date GROUP BY 1`,
    [p.start, p.end],
  );
  /** @type {Record<string, any>} */
  const by = Object.fromEntries(list.map((r) => [r.b, r]));
  // Per month, "visitors" is the sum of daily uniques (the hash changes every day).
  if (p.unit === 'month') {
    const daily = await rows(
      `SELECT to_char(d, 'YYYY-MM') AS b, SUM(n) AS visitors FROM (
         SELECT date_trunc('day', ts) AS d, COUNT(DISTINCT vid) AS n FROM analytics_events
          WHERE type = 'pageview' AND ts >= $1::date AND ts < $2::date GROUP BY 1) x GROUP BY 1`,
      [p.start, p.end],
    );
    for (const r of daily) if (by[r.b]) by[r.b].visitors = r.visitors;
  }
  return p.buckets.map((b) => ({ date: b, visitors: Number(by[b]?.visitors || 0), pageviews: Number(by[b]?.pageviews || 0), conversions: Number(by[b]?.conversions || 0) }));
}

/**
 * Top values of one column over the period: [{ label, visitors, pageviews }].
 * @param {string} col @param {string} from @param {string} to @param {number} [limit]
 */
async function breakdown(col, from, to, limit = 12) {
  const list = await rows(
    `SELECT ${col} AS label, COUNT(DISTINCT vid) AS visitors, COUNT(*) AS pageviews
       FROM analytics_events WHERE type = 'pageview' AND ts >= $1::date AND ts < $2::date AND ${col} <> ''
      GROUP BY 1 ORDER BY 2 DESC, 3 DESC LIMIT ${limit}`,
    [from, to],
  );
  return list.map((r) => ({ label: String(r.label), visitors: Number(r.visitors), pageviews: Number(r.pageviews) }));
}

async function realtime() {
  const [count, pages] = await Promise.all([
    one(`SELECT COUNT(DISTINCT vid) AS n FROM analytics_events WHERE type = 'pageview' AND ts > LOCALTIMESTAMP - INTERVAL '5 minutes'`),
    rows(
      `SELECT path AS label, COUNT(DISTINCT vid) AS visitors FROM analytics_events
        WHERE type = 'pageview' AND ts > LOCALTIMESTAMP - INTERVAL '5 minutes' GROUP BY 1 ORDER BY 2 DESC LIMIT 6`,
    ),
  ]);
  return { visitors: Number(count?.n || 0), pages: pages.map((r) => ({ label: String(r.label), visitors: Number(r.visitors) })) };
}

/** Last 30 days vs the 30 days before, for the main dashboard. */
async function summary() {
  const p = periodOf('30d');
  const [now, prev, daily, rt] = await Promise.all([totals(p.start, p.end), totals(p.prevStart, p.start), series(p), realtime()]);
  return {
    visitors30: now.visitors,
    pageviews30: now.pageviews,
    prevVisitors30: prev.visitors,
    prevPageviews30: prev.pageviews,
    conversions30: now.conversion_total,
    conversions: now.conversions,
    bounce_rate: now.bounce_rate,
    daily: daily.map(({ date, visitors, pageviews }) => ({ date, visitors, pageviews })),
    realtime: rt.visitors,
  };
}

/**
 * Admin reports: GET /api/admin/analytics?range=7d|30d|90d|12m and GET /api/admin/analytics/summary
 * @param {import('node:http').IncomingMessage & { body?: unknown }} req
 * @param {import('node:http').ServerResponse} res
 * @param {{ id: number, name: string, role?: string }} me
 * @param {string[]} seg
 * @param {string} method
 */
export async function analyticsAdminRoute(req, res, me, seg, method) {
  void me;
  if (method !== 'GET') fail(405, 'method_not_allowed');
  const sub = seg[2] || '';
  if (sub === 'summary') return sendJson(res, 200, await summary());
  if (sub === 'realtime') return sendJson(res, 200, await realtime());
  if (sub !== '') fail(404, 'not_found');

  const q = queryOf(req);
  const range = ['7d', '30d', '90d', '12m'].includes(str(q.range)) ? str(q.range) : '30d';
  const p = periodOf(range);
  const [now, prev, points, pages, entry, referrers, sources, mediums, campaigns, countries, cities, devices, browsers, oses, langs, rt, convPages] = await Promise.all([
    totals(p.start, p.end),
    totals(p.prevStart, p.start),
    series(p),
    breakdown('path', p.start, p.end, 15),
    rows(
      `SELECT path AS label, COUNT(*) AS visitors FROM (
         SELECT DISTINCT ON (vid) vid, path FROM analytics_events
          WHERE type = 'pageview' AND ts >= $1::date AND ts < $2::date ORDER BY vid, ts, id) f
        GROUP BY 1 ORDER BY 2 DESC LIMIT 10`,
      [p.start, p.end],
    ),
    breakdown('referrer', p.start, p.end),
    breakdown('utm_source', p.start, p.end),
    breakdown('utm_medium', p.start, p.end),
    breakdown('utm_campaign', p.start, p.end),
    breakdown('country', p.start, p.end),
    breakdown('city', p.start, p.end, 10),
    breakdown('device', p.start, p.end),
    breakdown('browser', p.start, p.end),
    breakdown('os', p.start, p.end),
    breakdown('lang', p.start, p.end),
    realtime(),
    rows(
      `SELECT type, COUNT(*) AS n FROM analytics_events WHERE type <> 'pageview' AND ts >= $1::date AND ts < $2::date GROUP BY 1 ORDER BY 2 DESC`,
      [p.start, p.end],
    ),
  ]);
  return sendJson(res, 200, {
    range,
    unit: p.unit,
    from: p.start,
    to: p.end,
    totals: now,
    previous: prev,
    series: points,
    pages,
    entry_pages: entry.map((r) => ({ label: String(r.label), visitors: Number(r.visitors) })),
    referrers,
    sources,
    mediums,
    campaigns,
    countries,
    cities,
    devices,
    browsers,
    os: oses,
    languages: langs,
    conversions: convPages.map((r) => ({ type: String(r.type), count: Number(r.n) })),
    realtime: rt,
  });
}
