// @ts-check
/**
 * Marketing tools:
 *   public  POST /api/newsletter                         newsletter sign-up
 *   admin   GET/POST /api/admin/subscribers              list (q, status) / add
 *           PUT/DELETE /api/admin/subscribers/:id        status (subscribed | unsubscribed) / delete
 *           GET /api/admin/subscribers/export            CSV (UTF-8 with BOM, opens in Excel)
 *           GET/PUT /api/admin/marketing/settings        tracking IDs, verification codes, SEO defaults
 *           GET /api/admin/marketing/audit               SEO audit of the website content
 */
import { waitUntil } from '@vercel/functions';
import { recordEvent } from './analytics.js';
import { query, rateLimit, rows, one, settingsAll, settingSet } from './db.js';
import { saveLead } from './promo.js';
import { LANGS, charLength, clientIp, fail, isEmail, jsonBody, queryOf, sendJson, str } from './http.js';

const clean = (/** @type {unknown} */ v, /** @type {number} */ n) => [...str(v).trim()].slice(0, n).join('');

/* ------------------------------------------------------------ newsletter */

/**
 * Public: POST /api/newsletter { email, name?, lang, source?, website (honeypot) }
 * @param {import('node:http').IncomingMessage & { body?: unknown }} req
 * @param {import('node:http').ServerResponse} res
 * @param {string} method
 */
export async function newsletterRoute(req, res, method) {
  if (method !== 'POST') fail(405, 'method_not_allowed');
  const input = await jsonBody(req);
  if (input.website) return sendJson(res, 201, { ok: true }); // honeypot: pretend it worked
  const email = str(input.email).trim().toLowerCase();
  if (!isEmail(email)) fail(422, 'validation', { fields: { email: 'invalid' } });
  const ip = clientIp(req);
  if (!(await rateLimit('newsletter', ip, 5, 3600))) fail(429, 'too_many_requests');
  const lang = LANGS.includes(/** @type {any} */ (input.lang)) ? str(input.lang) : 'en';
  const source = clean(input.source, 60) || 'website';
  const existing = await one('SELECT id, status FROM subscribers WHERE email = $1', [email]);
  await query(
    `INSERT INTO subscribers (email, name, lang, source, status, ip) VALUES ($1, $2, $3, $4, 'subscribed', $5)
     ON CONFLICT (email) DO UPDATE SET status = 'subscribed', lang = EXCLUDED.lang,
       name = CASE WHEN EXCLUDED.name <> '' THEN EXCLUDED.name ELSE subscribers.name END`,
    [email, clean(input.name, 190), lang, source, ip],
  );
  // Every sign-up is also a lead (/admin/leads); subscribing is the consent, as the form says.
  await saveLead({ query }, { email, name: clean(input.name, 190), lang, source, consent: true, ip });
  if (!existing || existing.status !== 'subscribed') waitUntil(recordEvent(req, 'newsletter', str(input.path) || '/').catch(() => {}));
  return sendJson(res, 201, { ok: true, already: !!existing && existing.status === 'subscribed' });
}

/* ------------------------------------------------------------ marketing settings */

/** Keys of settings.marketing with their format. IDs end up in script URLs: keep them strict. */
const ID_FIELDS = /** @type {Record<string, RegExp>} */ ({
  ga4_id: /^(G|AW)-[A-Z0-9]{4,20}$/i,
  gtm_id: /^GTM-[A-Z0-9]{4,12}$/i,
  meta_pixel_id: /^\d{6,20}$/,
  linkedin_partner_id: /^\d{3,12}$/,
  tiktok_pixel_id: /^[A-Z0-9]{8,30}$/i,
  clarity_id: /^[a-z0-9]{6,20}$/i,
  hotjar_id: /^\d{4,12}$/,
  google_site_verification: /^[A-Za-z0-9_-]{10,100}$/,
  bing_site_verification: /^[A-Za-z0-9]{8,64}$/,
  facebook_domain_verification: /^[a-z0-9]{10,64}$/i,
  pinterest_verification: /^[a-z0-9]{10,64}$/i,
});

export const MARKETING_DEFAULTS = {
  ga4_id: '',
  gtm_id: '',
  meta_pixel_id: '',
  linkedin_partner_id: '',
  tiktok_pixel_id: '',
  clarity_id: '',
  hotjar_id: '',
  google_site_verification: '',
  bing_site_verification: '',
  facebook_domain_verification: '',
  pinterest_verification: '',
  newsletter: true,
  noindex: false,
  og_image: '',
  twitter_handle: '',
  keywords: { en: '', fr: '', ar: '' },
};

/** Validate + normalise an incoming settings.marketing object (unknown keys dropped). */
function cleanMarketing(/** @type {Record<string, any>} */ input, /** @type {Record<string, any>} */ current) {
  /** @type {Record<string, any>} */
  const out = { ...MARKETING_DEFAULTS, ...current };
  /** @type {Record<string, string>} */
  const errors = {};
  for (const [k, re] of Object.entries(ID_FIELDS)) {
    if (!(k in input)) continue;
    const v = str(input[k]).trim();
    if (v && !re.test(v)) errors[k] = 'invalid';
    else out[k] = v;
  }
  for (const k of ['newsletter', 'noindex']) if (k in input) out[k] = !!input[k];
  if ('og_image' in input) {
    const v = clean(input.og_image, 255);
    if (v && !/^(\/|https:\/\/)[^\s"'<>]+$/.test(v)) errors.og_image = 'invalid';
    else out.og_image = v;
  }
  if ('twitter_handle' in input) {
    const v = clean(input.twitter_handle, 40).replace(/^@?/, '');
    if (v && !/^[A-Za-z0-9_]{1,30}$/.test(v)) errors.twitter_handle = 'invalid';
    else out.twitter_handle = v ? `@${v}` : '';
  }
  if (input.keywords && typeof input.keywords === 'object') {
    out.keywords = Object.fromEntries(LANGS.map((l) => [l, clean(input.keywords[l], 500)]));
  }
  if (Object.keys(errors).length) fail(422, 'validation', { fields: errors });
  return out;
}

async function marketingSettings() {
  const all = await settingsAll();
  const m = all.marketing && typeof all.marketing === 'object' ? /** @type {Record<string, any>} */ (all.marketing) : {};
  return { ...MARKETING_DEFAULTS, ...m, keywords: { ...MARKETING_DEFAULTS.keywords, ...(m.keywords || {}) } };
}

/* ------------------------------------------------------------ SEO audit */

const TITLE_MAX = 60;
const DESC_MIN = 50;
const DESC_MAX = 160;
const SUFFIX = ' — PSIPROD';
const len = (/** @type {unknown} */ s) => charLength(str(s).replace(/\s+/g, ' ').trim());

/**
 * @typedef {{ level: 'error' | 'warning', code: string, lang?: string, detail?: string }} Issue
 * @typedef {{ type: string, id: number | string, title: string, edit: string, view: string, issues: Issue[], checks: number }} AuditItem
 */

/** Checks of one item's title/description per language. */
function metaChecks(/** @type {AuditItem} */ item, /** @type {(l: string) => { title: string, desc: string, seoTitle?: string, seoDesc?: string }} */ get) {
  for (const l of LANGS) {
    const { title, desc, seoTitle, seoDesc } = get(l);
    item.checks += 3;
    if (!str(title).trim()) item.issues.push({ level: 'error', code: 'missing_title', lang: l });
    else {
      const t = seoTitle?.trim() ? len(seoTitle) : len(title) + SUFFIX.length;
      if (t > TITLE_MAX) item.issues.push({ level: 'warning', code: 'title_too_long', lang: l, detail: `${t}/${TITLE_MAX}` });
    }
    const d = str(seoDesc).trim() || str(desc).trim();
    if (!d) item.issues.push({ level: 'error', code: 'missing_description', lang: l });
    else if (len(d) > DESC_MAX) item.issues.push({ level: 'warning', code: 'description_too_long', lang: l, detail: `${len(d)}/${DESC_MAX}` });
    else if (len(d) < DESC_MIN) item.issues.push({ level: 'warning', code: 'description_too_short', lang: l, detail: `${len(d)}/${DESC_MIN}` });
  }
}

async function audit() {
  /** @type {AuditItem[]} */
  const items = [];
  const texts = Object.fromEntries((await rows(`SELECT "key", en, fr, ar FROM texts WHERE "key" LIKE 'meta.%'`)).map((t) => [t.key, t]));
  const pagesList = ['home', 'about', 'team', 'services', 'works', 'productions', 'artists', 'blog', 'careers', 'clients', 'contact'];
  for (const p of pagesList) {
    /** @type {AuditItem} */
    const item = { type: 'page', id: p, title: p === 'home' ? 'Home' : p[0].toUpperCase() + p.slice(1), edit: `/admin/seo#meta-${p}`, view: p === 'home' ? '/en' : `/en/${p}`, issues: [], checks: 0 };
    metaChecks(item, (l) => ({ title: texts[`meta.${p}.title`]?.[l] || '', desc: texts[`meta.${p}.description`]?.[l] || '', seoTitle: p === 'home' ? texts[`meta.${p}.title`]?.[l] : '' }));
    items.push(item);
  }

  const settings = await settingsAll();
  /** @type {Array<[string, string, string, string, string, string]>} type, table, view prefix, desc column, image column, admin path */
  const sources = [
    ['project', 'projects', '/en/works/', 'summary', 'cover', '/admin/projects/'],
    ['post', 'posts', '/en/blog/', 'excerpt', 'cover', '/admin/posts/'],
    ['service', 'services', '/en/services/', 'summary', 'image', '/admin/services/'],
    ['production', 'productions', '/en/productions/', 'summary', 'cover', '/admin/productions/'],
    ['job', 'jobs', '/en/careers/', 'summary', '', '/admin/jobs/'],
  ];
  for (const [type, table, prefix, descCol, imgCol, admin] of sources) {
    let list = [];
    try {
      list = await rows(`SELECT * FROM ${table} WHERE active = true ORDER BY id`);
    } catch {
      continue; // table not there (module not installed)
    }
    for (const r of list) {
      /** @type {AuditItem} */
      const item = { type, id: r.id, title: String(r.title_en || r.slug), edit: `${admin}${r.id}`, view: `${prefix}${r.slug}`, issues: [], checks: 0 };
      metaChecks(item, (l) => ({ title: r[`title_${l}`], desc: r[`${descCol}_${l}`], seoTitle: r[`seo_title_${l}`], seoDesc: r[`seo_description_${l}`] }));
      if (imgCol) {
        item.checks++;
        if (!str(r[imgCol]).trim()) item.issues.push({ level: 'warning', code: 'missing_image' });
      }
      if ('body_en' in r) {
        for (const l of LANGS) {
          item.checks++;
          if (str(r.body_en).trim() && !str(r[`body_${l}`]).trim()) item.issues.push({ level: 'warning', code: 'missing_translation', lang: l, detail: 'body' });
          else if (!str(r.body_en).trim() && l === 'en') item.issues.push({ level: 'warning', code: 'thin_content', lang: l });
        }
      }
      if (type === 'project') {
        item.checks++;
        if (!Array.isArray(safeJson(r.gallery)) || !safeJson(r.gallery).length) item.issues.push({ level: 'warning', code: 'missing_gallery' });
      }
      items.push(item);
    }
  }

  const pages = await rows('SELECT * FROM pages WHERE active = true ORDER BY id');
  for (const r of pages) {
    /** @type {AuditItem} */
    const item = { type: 'custom_page', id: r.id, title: String(r.title_en || r.slug), edit: `/admin/pages/${r.id}`, view: `/en/${r.slug}`, issues: [], checks: 0 };
    if (r.cover) {
      // Landing page: Google title and description are checked like those of a service.
      metaChecks(item, (l) => ({ title: r[`title_${l}`], desc: r[`seo_description_${l}`], seoTitle: r[`seo_title_${l}`], seoDesc: r[`seo_description_${l}`] }));
    }
    for (const l of LANGS) {
      item.checks += 2;
      if (!r.cover && !str(r[`title_${l}`]).trim()) item.issues.push({ level: 'error', code: 'missing_title', lang: l });
      if (!str(r[`body_${l}`]).trim()) item.issues.push({ level: 'error', code: r.cover ? 'thin_content' : 'missing_description', lang: l });
    }
    items.push(item);
  }

  // Site-wide checks.
  const m = settings.marketing && typeof settings.marketing === 'object' ? /** @type {Record<string, any>} */ (settings.marketing) : {};
  /** @type {AuditItem} */
  const site = { type: 'site', id: 'site', title: 'Website settings', edit: '/admin/marketing', view: '/', issues: [], checks: 4 };
  if (m.noindex) site.issues.push({ level: 'error', code: 'noindex_on' });
  if (!m.google_site_verification) site.issues.push({ level: 'warning', code: 'no_search_console' });
  if (!m.ga4_id && !m.gtm_id) site.issues.push({ level: 'warning', code: 'no_analytics_tag' });
  if (!settings.socials || !Object.values(/** @type {Record<string, string>} */ (settings.socials)).some(Boolean)) site.issues.push({ level: 'warning', code: 'no_socials' });
  items.unshift(site);

  let checks = 0;
  let penalty = 0;
  let errors = 0;
  let warnings = 0;
  for (const it of items) {
    checks += it.checks;
    for (const i of it.issues) {
      if (i.level === 'error') {
        errors++;
        penalty += 1;
      } else {
        warnings++;
        penalty += 0.4;
      }
    }
  }
  const score = checks ? Math.max(0, Math.round(100 * (1 - penalty / checks))) : 100;
  return { score, checks, errors, warnings, items };
}

function safeJson(/** @type {unknown} */ v) {
  try {
    return JSON.parse(String(v || '[]'));
  } catch {
    return [];
  }
}

/* ------------------------------------------------------------ admin router */

/** @param {Record<string, any>} r */
const subscriberOut = (r) => ({ id: r.id, email: r.email, name: r.name, lang: r.lang, source: r.source, status: r.status, created_at: r.created_at });

/** CSV cell: quoted, and neutralised against spreadsheet formula injection. */
export const csvCell = (/** @type {unknown} */ v) => {
  let s = v == null ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
};

/**
 * Admin: /api/admin/subscribers/... and /api/admin/marketing/...
 * @param {import('node:http').IncomingMessage & { body?: unknown }} req
 * @param {import('node:http').ServerResponse} res
 * @param {{ id: number, name: string, role?: string }} me
 * @param {string[]} seg
 * @param {string} method
 */
export async function marketingAdminRoute(req, res, me, seg, method) {
  void me;
  const area = seg[1];
  const sub = seg[2] || '';
  const id = /^\d+$/.test(sub) ? Number(sub) : null;

  if (area === 'marketing') {
    if (sub === 'settings' && method === 'GET') return sendJson(res, 200, { marketing: await marketingSettings() });
    if (sub === 'settings' && method === 'PUT') {
      const input = await jsonBody(req);
      const next = cleanMarketing(input.marketing && typeof input.marketing === 'object' ? input.marketing : input, await marketingSettings());
      await settingSet('marketing', next);
      return sendJson(res, 200, { marketing: next });
    }
    if (sub === 'audit' && method === 'GET') return sendJson(res, 200, await audit());
    fail(404, 'not_found');
  }

  // ---- subscribers
  if (sub === 'export' && method === 'GET') {
    const list = await rows('SELECT * FROM subscribers ORDER BY created_at DESC, id DESC');
    const head = ['email', 'name', 'language', 'status', 'source', 'subscribed_at'];
    const lines = [head.join(','), ...list.map((r) => [r.email, r.name, r.lang, r.status, r.source, String(r.created_at instanceof Date ? r.created_at.toISOString() : r.created_at).slice(0, 19).replace('T', ' ')].map(csvCell).join(','))];
    const body = `\uFEFF${lines.join('\r\n')}\r\n`;
    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="psiprod-newsletter-${new Date().toISOString().slice(0, 10)}.csv"`);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.end(body);
    return;
  }
  if (sub === '' && method === 'GET') {
    const q = queryOf(req);
    const needle = str(q.q).trim().toLowerCase();
    const status = ['subscribed', 'unsubscribed'].includes(str(q.status)) ? str(q.status) : '';
    const list = await rows(
      `SELECT * FROM subscribers WHERE ($1 = '' OR LOWER(email) LIKE '%' || $1 || '%' OR LOWER(name) LIKE '%' || $1 || '%') AND ($2 = '' OR status = $2)
        ORDER BY created_at DESC, id DESC LIMIT 2000`,
      [needle, status],
    );
    const counts = await one(
      `SELECT COUNT(*) AS total, COUNT(*) FILTER (WHERE status = 'subscribed') AS subscribed, COUNT(*) FILTER (WHERE status <> 'subscribed') AS unsubscribed,
              COUNT(*) FILTER (WHERE status = 'subscribed' AND created_at > LOCALTIMESTAMP - INTERVAL '30 days') AS last30
         FROM subscribers`,
    );
    const byLang = await rows(`SELECT lang, COUNT(*) AS n FROM subscribers WHERE status = 'subscribed' GROUP BY 1 ORDER BY 2 DESC`);
    return sendJson(res, 200, {
      items: list.map(subscriberOut),
      counts: { total: Number(counts?.total || 0), subscribed: Number(counts?.subscribed || 0), unsubscribed: Number(counts?.unsubscribed || 0), last30: Number(counts?.last30 || 0) },
      languages: byLang.map((r) => ({ lang: String(r.lang), count: Number(r.n) })),
    });
  }
  if (sub === '' && method === 'POST') {
    const input = await jsonBody(req);
    const email = str(input.email).trim().toLowerCase();
    if (!isEmail(email)) fail(422, 'validation', { fields: { email: 'invalid' } });
    const lang = LANGS.includes(/** @type {any} */ (input.lang)) ? str(input.lang) : 'en';
    const row = await one(
      `INSERT INTO subscribers (email, name, lang, source, status) VALUES ($1, $2, $3, 'admin', 'subscribed')
       ON CONFLICT (email) DO UPDATE SET status = 'subscribed' RETURNING *`,
      [email, clean(input.name, 190), lang],
    );
    await saveLead({ query }, { email, name: clean(input.name, 190), lang, source: 'admin', consent: true });
    return sendJson(res, 201, { item: subscriberOut(row) });
  }
  if (id !== null && (method === 'PUT' || method === 'PATCH')) {
    const input = await jsonBody(req);
    const status = str(input.status);
    if (!['subscribed', 'unsubscribed'].includes(status)) fail(422, 'validation', { fields: { status: 'invalid' } });
    const row = await one('UPDATE subscribers SET status = $1 WHERE id = $2 RETURNING *', [status, id]);
    if (!row) fail(404, 'not_found');
    await query('UPDATE leads SET marketing_consent = $2 WHERE email = $1', [row.email, status === 'subscribed']);
    return sendJson(res, 200, { item: subscriberOut(row) });
  }
  if (id !== null && method === 'DELETE') {
    const row = await one('DELETE FROM subscribers WHERE id = $1 RETURNING email', [id]);
    if (row) await query('UPDATE leads SET marketing_consent = false WHERE email = $1', [row.email]);
    return sendJson(res, 200, { ok: true });
  }
  fail(id === null && sub !== '' ? 404 : 405, id === null && sub !== '' ? 'not_found' : 'method_not_allowed');
}
