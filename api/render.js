// @ts-check
/**
 * Serves the React app shell (app.html) with per-page SEO tags, language/direction attributes,
 * language redirects (/works -> /fr/works) and real 404 status codes. vercel.json sends every
 * request that is not a static file or /api/* here, with ?__path=...
 */
import fs from 'node:fs';
import path from 'node:path';
import { one, ready } from './_lib/db.js';
import { LANGS, cookies, escapeHtml, header, originOf, queryOf, str } from './_lib/http.js';

/** @type {string | null} */
let shell = null;

/** The built index.html (renamed app.html so that "/" is not served as a static file). */
async function loadShell(/** @type {string} */ origin) {
  if (shell) return shell;
  for (const file of [path.join(process.cwd(), 'frontend/dist/app.html'), path.join(process.cwd(), 'app.html')]) {
    try {
      shell = fs.readFileSync(file, 'utf8');
      return shell;
    } catch {
      /* try next */
    }
  }
  // Fallback: read the static copy from this deployment.
  const r = await fetch(`${origin}/app.html`);
  if (!r.ok) throw new Error(`app.html not available (${r.status})`);
  shell = await r.text();
  return shell;
}

let dbOk = false;

const safe = async (/** @type {() => Promise<any>} */ fn, fallback = /** @type {any} */ (undefined)) => {
  if (!dbOk) return fallback;
  try {
    return await fn();
  } catch {
    return fallback; // no database (yet): fall back to generic tags and let the app decide
  }
};

async function text(/** @type {string} */ key, /** @type {string} */ lang) {
  const r = await safe(() => one(`SELECT en, fr, ar FROM texts WHERE "key" = $1`, [key]), null);
  return r ? String(r[lang] || r.en || '') : '';
}

function preferredLang(req, defaultLang) {
  const c = cookies(req).psi_lang;
  if (LANGS.includes(/** @type {any} */ (c))) return c;
  let best = '';
  let bestQ = 0;
  for (const part of header(req, 'accept-language').toLowerCase().split(',')) {
    const [tag, ...params] = part.trim().split(';');
    const code = tag.trim().slice(0, 2);
    const qm = params.join(';').match(/q=([0-9.]+)/);
    const q = qm ? Number.parseFloat(qm[1]) : 1;
    if (LANGS.includes(/** @type {any} */ (code)) && q > bestQ) {
      best = code;
      bestQ = q;
    }
  }
  if (best) return best;
  return LANGS.includes(defaultLang) ? defaultLang : 'en';
}

// Last path segment that looks like a file name (slugs never contain a dot).
const FILE_EXT = /\.(js|mjs|css|map|json|txt|xml|png|jpe?g|gif|webp|avif|svg|ico|mp4|webm|mov|mp3|pdf|woff2?|ttf|otf)$/i;

const PAGES = ['about', 'team', 'services', 'works', 'clients', 'contact', 'productions', 'artists', 'blog', 'careers'];
/** Detail pages: URL section => [table, image column, description column] */
const DETAILS = /** @type {Record<string, [string, string, string]>} */ ({
  services: ['services', 'image', 'summary'],
  works: ['projects', 'cover', 'summary'],
  productions: ['productions', 'cover', 'summary'],
  blog: ['posts', 'cover', 'excerpt'],
});
const LOCALES = /** @type {Record<string, string>} */ ({ en: 'en_US', fr: 'fr_FR', ar: 'ar_MA' });

/**
 * @param {import('node:http').IncomingMessage} req
 * @param {import('node:http').ServerResponse} res
 */
export default async function handler(req, res) {
  const origin = originOf(req);
  const q = queryOf(req);
  const rawPath = q.__path !== undefined ? `/${str(q.__path)}` : new URL(req.url || '/', 'http://x').pathname;
  const segments = rawPath.split('/').filter(Boolean).map((s) => {
    try {
      return decodeURIComponent(s);
    } catch {
      return s;
    }
  });
  const search = new URLSearchParams(Object.entries(q).filter(([k]) => k !== '__path').flatMap(([k, v]) => (Array.isArray(v) ? v.map((x) => [k, x]) : [[k, String(v)]]))).toString();

  // Static files that do not exist (old build assets, deleted media): plain 404, no language redirect.
  if (['assets', 'media', 'uploads'].includes(segments[0] || '') || FILE_EXT.test(segments[segments.length - 1] || '')) {
    res.statusCode = 404;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=60');
    res.end('Not found');
    return;
  }

  let html;
  try {
    html = await loadShell(origin);
  } catch (e) {
    console.error('PSIPROD render:', e);
    res.statusCode = 500;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.end('Website build is missing (app.html).');
    return;
  }

  // Database check once per request: when it is missing or down, generic tags are used.
  dbOk = await ready().then(
    () => true,
    () => false,
  );

  // ---- Admin panel and shared documents (/doc/<token>): plain shell, never indexed or cached.
  if (segments[0] === 'admin' || segments[0] === 'doc') {
    const title = segments[0] === 'doc' ? 'Document — PSIPROD' : 'PSIPROD Admin';
    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.end(html.replace(/<title>[\s\S]*?<\/title>/, '').replace('<!--psi-head-->', `<title>${title}</title><meta name="robots" content="noindex, nofollow">`));
    return;
  }

  // ---- Language prefix redirect: /works -> /fr/works
  const first = segments[0] || '';
  if (!LANGS.includes(/** @type {any} */ (first))) {
    const setting = await safe(() => one(`SELECT value FROM settings WHERE "key" = 'default_lang'`), null);
    let defaultLang = 'en';
    try {
      defaultLang = setting ? JSON.parse(setting.value) : 'en';
    } catch {
      /* keep en */
    }
    const lang = preferredLang(req, defaultLang);
    const rest = segments.map(encodeURIComponent).join('/');
    res.statusCode = 302;
    res.setHeader('Location', `/${lang}${rest ? `/${rest}` : ''}${search ? `?${search}` : ''}`);
    res.setHeader('Vary', 'Accept-Language, Cookie');
    res.setHeader('Cache-Control', 'private, no-store');
    res.end();
    return;
  }

  const lang = first;
  const dir = lang === 'ar' ? 'rtl' : 'ltr';
  const page = segments[1] || '';
  const slug = segments[2] || '';
  let status = 200;

  const siteName = 'PSIPROD';
  let title = (await text('meta.home.title', lang)) || 'PSIPROD — Media Production & Creative Agency';
  let desc = (await text('meta.home.description', lang)) || 'PSIPROD is a full-service media production and creative agency founded in 2018 in Casablanca.';
  let image = `${origin}/media/og-image.jpg`;

  /** null = not found, false = database unavailable, row otherwise */
  const fetchRow = (/** @type {string} */ sql, /** @type {unknown[]} */ args) => safe(async () => (await one(sql, args)) || null, false);

  if (page !== '' && !PAGES.includes(page)) {
    // Editable pages from the admin (privacy policy, terms, join us…)
    const row = slug === '' ? await fetchRow('SELECT title_en, title_fr, title_ar, body_en, body_fr, body_ar FROM pages WHERE slug = $1 AND active = true', [page]) : null;
    if (row === null) status = 404;
    else if (row) {
      title = `${row[`title_${lang}`] || row.title_en} — ${siteName}`;
      desc = String(row[`body_${lang}`] || row.body_en || desc).replace(/^#+\s*/gm, '');
    }
  } else if (page !== '') {
    const t = await text(`meta.${page}.title`, lang);
    const d = await text(`meta.${page}.description`, lang);
    if (t) title = `${t} — ${siteName}`;
    if (d) desc = d;
  }
  if (slug !== '' && DETAILS[page]) {
    const [table, imgCol, descCol] = DETAILS[page];
    const row = await fetchRow(
      `SELECT title_en, title_fr, title_ar, ${descCol}_en AS d_en, ${descCol}_fr AS d_fr, ${descCol}_ar AS d_ar, ${imgCol} AS img FROM ${table} WHERE slug = $1 AND active = true`,
      [slug],
    );
    if (row === null) status = 404;
    else if (row) {
      title = `${row[`title_${lang}`] || row.title_en} — ${siteName}`;
      desc = String(row[`d_${lang}`] || row.d_en || desc);
      if (row.img) image = (String(row.img).startsWith('http') ? '' : origin) + row.img;
    }
  } else if (slug !== '' || segments.length > 3) {
    status = 404;
  }

  const rest = segments.slice(1).map(encodeURIComponent).join('/');
  const url = (/** @type {string} */ l) => `${origin}/${l}${rest ? `/${rest}` : ''}`;
  desc = [...desc.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim()].slice(0, 300).join('');

  let head =
    `<title>${escapeHtml(title)}</title>` +
    `<meta name="description" content="${escapeHtml(desc)}">` +
    `<link rel="canonical" href="${escapeHtml(url(lang))}">`;
  for (const l of LANGS) head += `<link rel="alternate" hreflang="${l}" href="${escapeHtml(url(l))}">`;
  head +=
    `<link rel="alternate" hreflang="x-default" href="${escapeHtml(url('en'))}">` +
    '<meta property="og:type" content="website">' +
    `<meta property="og:site_name" content="${siteName}">` +
    `<meta property="og:title" content="${escapeHtml(title)}">` +
    `<meta property="og:description" content="${escapeHtml(desc)}">` +
    `<meta property="og:url" content="${escapeHtml(url(lang))}">` +
    `<meta property="og:image" content="${escapeHtml(image)}">` +
    `<meta property="og:locale" content="${LOCALES[lang]}">` +
    '<meta name="twitter:card" content="summary_large_image">';
  if (status === 404) head += '<meta name="robots" content="noindex">';

  const out = html
    .replace(/<title>[\s\S]*?<\/title>/, '')
    .replace(/<html[^>]*>/, `<html lang="${lang}" dir="${dir}">`)
    .replace('<!--psi-head-->', head);

  res.statusCode = status;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  // Cached briefly at Vercel's edge: SEO tags follow admin edits within a minute.
  res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=60, stale-while-revalidate=600');
  res.end(out);
}
