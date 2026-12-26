// @ts-check
/**
 * Serves the React app shell (app.html) with per-page SEO tags, language/direction attributes,
 * language redirects (/works -> /fr/works) and real 404 status codes. vercel.json sends every
 * request that is not a static file or /api/* here, with ?__path=...
 *
 * SEO head: title / description (per-item overrides from the admin), canonical + hreflang,
 * Open Graph + Twitter cards, verification metas (Search Console, Bing, Meta, Pinterest),
 * optional site-wide noindex, and schema.org JSON-LD (Organization/ProfessionalService, WebSite,
 * WebPage, BreadcrumbList, BlogPosting, CreativeWork, Service, JobPosting).
 * The text of the page is also written in the HTML (_lib/page-html.js), for robots that do not run JavaScript.
 * Texts, settings and the detail row are read in a single database round trip.
 */
import fs from 'node:fs';
import path from 'node:path';
import { one, ready } from './_lib/db.js';
import { LANGS, cookies, escapeHtml, header, originOf, queryOf, str } from './_lib/http.js';
import { LISTS, PAGE_TEXT_STYLE, linkItems, listSql, pageHtml } from './_lib/page-html.js';
import { isVideoFile, isoDuration, vimeoId, youtubeId, youtubeThumb } from './_lib/video-url.js';
import { qrPublicPage } from './_lib/qr.js';
import { verifyPublicPage } from './_lib/verify.js';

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
  } catch (e) {
    console.error('PSIPROD render query:', /** @type {any} */ (e)?.message);
    return fallback; // no database (yet): fall back to generic tags and let the app decide
  }
};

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

const PAGES = ['about', 'team', 'services', 'works', 'clients', 'contact', 'productions', 'artists', 'blog', 'careers', 'order', 'support'];

/**
 * Detail pages: URL section => table, image column, description column, extra SQL condition.
 * @type {Record<string, { table: string, img: string, desc: string, where?: string }>}
 */
const DETAILS = {
  services: { table: 'services', img: 'image', desc: 'summary' },
  works: { table: 'projects', img: 'cover', desc: 'summary' },
  productions: { table: 'productions', img: 'cover', desc: 'summary' },
  blog: { table: 'posts', img: 'cover', desc: 'excerpt' },
  careers: { table: 'jobs', img: '', desc: 'summary', where: ' AND (deadline IS NULL OR deadline >= CURRENT_DATE)' },
};
const LOCALES = /** @type {Record<string, string>} */ ({ en: 'en_US', fr: 'fr_FR', ar: 'ar_MA' });
const LANG_NAMES = ['English', 'French', 'Arabic'];

/** schema.org WebPage subtype of each section. */
const PAGE_TYPES = /** @type {Record<string, string>} */ ({
  about: 'AboutPage',
  team: 'AboutPage',
  contact: 'ContactPage',
  services: 'CollectionPage',
  works: 'CollectionPage',
  productions: 'CollectionPage',
  artists: 'CollectionPage',
  blog: 'CollectionPage',
  careers: 'CollectionPage',
  clients: 'CollectionPage',
});

/** Cities a page can target, found in its title: schema.org areaServed. */
const CITIES = /** @type {Array<[RegExp, string]>} */ ([
  [/marrakech|marrakesh|مراكش/i, 'Marrakech'],
  [/casablanca|الدار البيضاء/i, 'Casablanca'],
]);
const cityArea = (/** @type {string} */ name) => ({ '@type': 'City', name, containedInPlace: { '@type': 'Country', name: 'Morocco' } });
const MOROCCO_AREAS = [cityArea('Casablanca'), cityArea('Marrakech'), { '@type': 'Country', name: 'Morocco' }, 'Worldwide'];

/** Texts shown at the top of each page (frontend/src/pages): heading and introduction. */
const HERO_TEXTS = /** @type {Record<string, [string[], string[]]>} */ ({
  '': [['home.hero.eyebrow', 'home.hero.line1', 'home.hero.line2', 'home.hero.line3'], ['home.hero.text', 'home.overview.text']],
  about: [['about.hero.title'], ['about.hero.text', 'about.story.text', 'about.vision.text', 'about.mission.text']],
  team: [['team.hero.title'], ['team.hero.text']],
  services: [['services.hero.title'], ['services.hero.text']],
  works: [['works.hero.title'], ['works.hero.text']],
  contact: [['contact.hero.title'], ['contact.hero.text']],
  blog: [['blog.hero.title'], ['blog.hero.text']],
  support: [['support.title'], ['support.text']],
  clients: [['clientspage.hero.title'], []],
  productions: [['productions.hero.title'], ['productions.hero.text']],
  artists: [['artists.hero.title'], ['artists.hero.text']],
  careers: [['careers.hero.title'], ['careers.hero.text']],
  order: [['order.title'], []],
});

/** Contract type (admin) => schema.org employmentType. */
const EMPLOYMENT = /** @type {Record<string, string>} */ ({
  cdi: 'FULL_TIME',
  full_time: 'FULL_TIME',
  cdd: 'TEMPORARY',
  interim: 'TEMPORARY',
  freelance: 'CONTRACTOR',
  contractor: 'CONTRACTOR',
  internship: 'INTERN',
  stage: 'INTERN',
  alternance: 'INTERN',
  part_time: 'PART_TIME',
});

const SETTING_KEYS = ['site_name', 'contact_email', 'phones', 'address', 'socials', 'social_handle', 'marketing'];

/** JSON for a <script type="application/ld+json"> block (cannot close the script tag). */
const ldJson = (/** @type {unknown} */ data) =>
  JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');

/** Plain text: no tags, no "## " / "- " markup, links [text](url) and **bold** reduced to their text, collapsed spaces. */
const plain = (/** @type {unknown} */ s) =>
  str(s)
    .replace(/<[^>]*>/g, '')
    .replace(/^\s*#+\s*/gm, '')
    .replace(/^\s*[-•*]\s+/gm, '')
    .replace(/\[([^[\]\n]+)\]\(([^()\s]+)\)/g, '$1')
    .replace(/\*\*(?=\S)([^*\n]*?\S)\*\*/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
const cut = (/** @type {string} */ s, /** @type {number} */ n) => {
  const chars = [...s];
  return chars.length > n ? `${chars.slice(0, n - 1).join('').replace(/\s+\S*$/, '')}…` : s;
};

/** Same headings as frontend/src/lib/article.ts: a "## FAQ" section of an article. */
const FAQ_TITLE = /^(?:faq|f\.a\.q|questions? fréquentes|foire aux questions|frequently asked questions|الأسئلة الشائعة|أسئلة شائعة)/i;

/** Questions ("### …" or "Q: …") and answers of the "## FAQ" section of an article body, as plain text. */
function faqOf(/** @type {unknown} */ body) {
  /** @type {{ q: string, a: string[] }[]} */
  const out = [];
  /** @type {{ q: string, a: string[] } | null} */
  let current = null;
  let inFaq = false;
  for (const raw of str(body).split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const h = line.match(/^(#+)\s*(.*)$/);
    if (h && h[1].length < 3) {
      inFaq = FAQ_TITLE.test(h[2].trim());
      current = null;
      continue;
    }
    if (!inFaq) continue;
    const q = h ? h[2] : line.match(/^(?:Q|س)\s?[:：]\s*(.+)$/)?.[1];
    if (q) out.push((current = { q: plain(q), a: [] }));
    else if (current) current.a.push(plain(line.replace(/^(?:R|A|ج)\s?[:：]\s*/, '').replace(/^\d{1,2}[.)]\s+/, '')));
  }
  return out.filter((f) => f.q && f.a.length).map((f) => ({ q: f.q, a: f.a.join(' ') }));
}

/** Small text markup ("## h", "- item", blank line) to the simple HTML Google accepts in JobPosting.description. */
function textToHtml(/** @type {unknown} */ text) {
  let html = '';
  /** @type {string[]} */
  let list = [];
  const flush = () => {
    if (list.length) html += `<ul>${list.map((i) => `<li>${escapeHtml(i)}</li>`).join('')}</ul>`;
    list = [];
  };
  for (const block of str(text).split(/\n\s*\n/)) {
    for (const raw of block.split('\n')) {
      const line = raw.trim();
      if (!line) continue;
      if (/^[-•*]\s+/.test(line)) list.push(line.replace(/^[-•*]\s+/, ''));
      else {
        flush();
        html += line.startsWith('#') ? `<h3>${escapeHtml(line.replace(/^#+\s*/, ''))}</h3>` : `<p>${escapeHtml(line)}</p>`;
      }
    }
    flush();
  }
  return html;
}

/** "8 000 - 12 000 MAD / mois" => schema.org MonetaryAmount, or undefined. */
function salaryOf(/** @type {string} */ salary) {
  const nums = (salary.replace(/(\d)[\s.,](?=\d{3}\b)/g, '$1').match(/\d+/g) || []).map(Number).filter((n) => n >= 500);
  if (!nums.length || nums.length > 2) return undefined;
  const currency = /€|eur/i.test(salary) ? 'EUR' : /\$|usd/i.test(salary) ? 'USD' : 'MAD';
  const unitText = /an\b|year|annuel|annual|سنو/i.test(salary) ? 'YEAR' : /heure|hour|ساعة/i.test(salary) ? 'HOUR' : /jour|day|يوم/i.test(salary) ? 'DAY' : 'MONTH';
  const value = nums.length === 2 ? { '@type': 'QuantitativeValue', minValue: Math.min(...nums), maxValue: Math.max(...nums), unitText } : { '@type': 'QuantitativeValue', value: nums[0], unitText };
  return { '@type': 'MonetaryAmount', currency, value };
}

/** Postal address from the free-text address setting ("46, Bd Zerktouni, Apt 6 — Casablanca 20500, Morocco"). */
function postalAddress(/** @type {string} */ address) {
  if (!address) return undefined;
  const [street, rest = ''] = address.split(/\s+[—–-]\s+/);
  const postal = rest.match(/\b\d{5}\b/)?.[0];
  const locality = rest.split(/[\d,]/)[0].trim();
  return {
    '@type': 'PostalAddress',
    streetAddress: street.replace(/,\s*$/, '').trim() || undefined,
    addressLocality: locality || undefined,
    postalCode: postal,
    addressCountry: 'MA',
  };
}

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

  // ---- QR code scans (/q/<code>) and document authenticity checks (/v/<token>): server-rendered, no SPA shell.
  try {
    if (segments[0] === 'q' && segments.length >= 2 && (await qrPublicPage(req, res, segments.slice(1)))) return;
    if (segments[0] === 'v' && segments.length >= 2 && (await verifyPublicPage(req, res, segments.slice(1)))) return;
  } catch (e) {
    console.error('PSIPROD render (q/v):', e);
    if (!res.headersSent) {
      res.statusCode = 503;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.end('Service temporarily unavailable.');
    }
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

  // ---- app.psiprod.com: page to download the mobile app. Its other addresses are those of the main site.
  const appHost = (header(req, 'x-forwarded-host') || header(req, 'host') || '').trim().toLowerCase().startsWith('app.');
  if (appHost && segments.length) {
    res.statusCode = 302;
    res.setHeader('Location', `https://psiprod.com/${segments.map(encodeURIComponent).join('/')}${search ? `?${search}` : ''}`);
    res.end();
    return;
  }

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

  // ---- Mobile app (/app): plain shell with the manifest that lets a phone add it to its home screen.
  // The download page (app.psiprod.com, or /app/download) has none: adding it to the home screen would not open the app.
  if (appHost || segments[0] === 'app') {
    const head =
      appHost || segments[1] === 'download'
        ? '<title>Application PSIPROD</title>'
        : '<title>PSIPROD</title><link rel="manifest" href="/app.webmanifest"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="PSIPROD">';
    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.end(html.replace(/<title>[\s\S]*?<\/title>/, '').replace('<!--psi-head-->', `${head}<meta name="robots" content="noindex, nofollow">`));
    return;
  }

  const host = (header(req, 'x-forwarded-host') || header(req, 'host') || '').split(',')[0].split(':')[0].trim().toLowerCase();

  // ---- Calendar (calendar.psiprod.com, or /calendar on any domain) and its public pages. Same rules as frontend/src/lib/surface.ts.
  const calendarApp = segments[0] === 'calendar' || (host.startsWith('calendar.') && !['mail', 'webmail', 'chat'].includes(segments[0]));
  const calendarTitle = /** @type {Record<string, string>} */ ({ book: 'PSIPROD | Rendez-vous', booking: 'PSIPROD | Rendez-vous', rsvp: 'PSIPROD | Invitation' })[segments[0]] || (calendarApp ? 'PSIPROD Calendar' : '');
  if (calendarTitle) {
    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.end(html.replace(/<title>[\s\S]*?<\/title>/, '').replace('<!--psi-head-->', `<title>${calendarTitle}</title><meta name="robots" content="noindex, nofollow">`));
    return;
  }

  // ---- PSIPROD Meet (/meet on any domain): clients open it from a link sent on WhatsApp or by e-mail.
  if (segments[0] === 'meet') {
    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.end(html.replace(/<title>[\s\S]*?<\/title>/, '').replace('<!--psi-head-->', '<title>PSIPROD Meet</title><meta name="robots" content="noindex, nofollow"><meta property="og:title" content="PSIPROD Meet"><meta property="og:description" content="Rejoindre la réunion · Join the meeting · انضم إلى الاجتماع">'));
    return;
  }

  // ---- Chat of the team (/chat on any domain).
  if (segments[0] === 'chat') {
    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.end(html.replace(/<title>[\s\S]*?<\/title>/, '').replace('<!--psi-head-->', '<title>PSIPROD Chat</title><meta name="robots" content="noindex, nofollow">'));
    return;
  }

  // ---- Webmail (mail.psiprod.com, or /mail on any domain): plain shell, never indexed or cached.
  if (host.startsWith('mail.') || segments[0] === 'mail' || segments[0] === 'webmail') {
    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.end(html.replace(/<title>[\s\S]*?<\/title>/, '').replace('<!--psi-head-->', '<title>PSIPROD Mail</title><meta name="robots" content="noindex, nofollow">'));
    return;
  }

  // ---- Addresses of the former WordPress site still listed by Google (/category/…, /author/…, /2025/01/07): the blog.
  const first = segments[0] || '';
  if ((['category', 'author', 'tag'].includes(first) && segments.length > 1) || (/^20\d\d$/.test(first) && segments.slice(1).every((s) => /^\d{1,2}$/.test(s)))) {
    res.statusCode = 301;
    res.setHeader('Location', `/${preferredLang(req, 'en')}/blog`);
    res.setHeader('Vary', 'Accept-Language, Cookie');
    res.setHeader('Cache-Control', 'private, no-store');
    res.end();
    return;
  }

  // ---- Language prefix redirect: /works -> /fr/works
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
  if (segments.length > 3) status = 404;

  // ---- One round trip: texts, settings, and the detail row (or editable page).
  const detail = slug !== '' && status === 200 ? DETAILS[page] : undefined;
  const custom = page !== '' && !PAGES.includes(page) && slug === '';
  const textKeys = ['meta.home.title', 'meta.home.description'];
  if (PAGES.includes(page)) textKeys.push(`meta.${page}.title`, `meta.${page}.description`, `nav.${page}`);
  if (page === 'productions' && slug !== '') textKeys.push('productions.videos');
  if (slug === '' && HERO_TEXTS[page]) textKeys.push(...HERO_TEXTS[page].flat());
  textKeys.push('services.h1_place', 'nav.services', 'nav.blog', 'nav.contact', 'nav.works', 'common.related_works', 'common.guides');
  let sql = `SELECT (SELECT json_object_agg("key", json_build_object('en', en, 'fr', fr, 'ar', ar)) FROM texts WHERE "key" = ANY($1::text[])) AS texts,
                    (SELECT json_object_agg("key", value) FROM settings WHERE "key" = ANY($2::text[])) AS settings`;
  // Links of every page: the services, the landing pages (pages with a cover) and the latest articles; then the list of a list page.
  sql += `, ${listSql('services', lang, 20)} AS nav_services, ${listSql('blog', lang, 6)} AS nav_posts,
    (SELECT json_agg(x) FROM (SELECT slug, COALESCE(NULLIF(title_${lang}, ''), title_en) AS title FROM pages WHERE active = true AND noindex = false AND cover <> '' ORDER BY sort, id LIMIT 12) x) AS nav_pages`;
  if (slug === '' && LISTS[page]) sql += `, ${listSql(page, lang, 100)} AS list`;
  if (page === '') sql += `, ${listSql('works', lang, 12, ' AND featured = true')} AS list`;
  /** @type {unknown[]} */
  const args = [textKeys, SETTING_KEYS];
  if (detail) {
    sql += `, (SELECT row_to_json(x) FROM (SELECT * FROM ${detail.table} WHERE slug = $3 AND active = true${detail.where || ''} LIMIT 1) x) AS item`;
    if (page === 'productions') {
      // Published videos of the production (its channel page), for VideoObject structured data.
      sql += `, (SELECT json_agg(v ORDER BY v.sort, v.id DESC) FROM (SELECT id, slug, title_en, title_fr, title_ar, description_en, description_fr, description_ar,
                 video_url, thumbnail, duration, published_at, created_at, sort FROM production_videos
                 WHERE active = true AND production_id = (SELECT id FROM productions WHERE slug = $3 AND active = true LIMIT 1)
                 ORDER BY sort, id DESC LIMIT 60) v) AS videos`;
    }
    args.push(slug);
  } else if (custom) {
    sql += `, (SELECT row_to_json(x) FROM (SELECT * FROM pages WHERE slug = $3 AND active = true LIMIT 1) x) AS item,
              (SELECT slug FROM posts WHERE slug = $3 AND active = true LIMIT 1) AS post_slug`;
    args.push(page);
  }
  /** @type {any} */
  const data = await safe(() => one(sql, args), false);

  // Articles were at the root of the former WordPress site: /my-article -> /fr/blog/my-article.
  if (custom && data && !data.item && data.post_slug) {
    res.statusCode = 301;
    res.setHeader('Location', `/${lang}/blog/${encodeURIComponent(data.post_slug)}`);
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=3600');
    res.end();
    return;
  }

  /** @type {Record<string, Record<string, string>>} */
  const texts = (data && data.texts) || {};
  /** @type {Record<string, any>} */
  const settings = {};
  for (const [k, v] of Object.entries((data && data.settings) || {})) {
    try {
      settings[k] = JSON.parse(String(v));
    } catch {
      settings[k] = v;
    }
  }
  const mk = /** @type {Record<string, any>} */ (settings.marketing && typeof settings.marketing === 'object' ? settings.marketing : {});
  const text = (/** @type {string} */ key) => {
    const t = texts[key];
    return t ? String(t[lang] || t.en || '') : '';
  };
  /** null = not found, false = database unavailable (generic tags, no 404), row otherwise */
  /** @type {Record<string, any> | null | false} */
  const item = data === false ? false : data?.item || null;
  const tf = (/** @type {Record<string, any>} */ row, /** @type {string} */ f) => str(row[`${f}_${lang}`] || row[`${f}_en`]);
  const abs = (/** @type {string} */ src) => (!src ? '' : /^https?:\/\//.test(src) ? src : `${origin}${src.startsWith('/') ? '' : '/'}${src}`);

  const siteName = str(settings.site_name) || 'PSIPROD';
  const homeTitle = text('meta.home.title') || 'PSIPROD — Media Production & Creative Agency';
  const homeDesc = text('meta.home.description') || 'PSIPROD is a full-service media production and creative agency founded in 2018 in Casablanca.';
  let title = homeTitle;
  let desc = homeDesc;
  let image = abs(str(mk.og_image)) || `${origin}/media/og-image.jpg`;
  let imageAlt = siteName;
  let ogType = 'website';
  let sectionName = '';
  /** @type {string[]} */
  let keywords = str(mk.keywords?.[lang]).split(',').map((k) => k.trim()).filter(Boolean);
  /** @type {Record<string, any> | null} */
  let entity = null;
  /** schema.org FAQPage of the "## FAQ" section of an article. @type {Record<string, any> | null} */
  let faqEntity = null;
  /** schema.org VideoObject of each video on a production (channel) page. @type {any[]} */
  let videoObjects = [];
  let ogUrl = '';
  /** Per-page SEO from the admin: canonical override and noindex switch. */
  let canonical = '';
  let itemNoindex = false;

  const rest = segments.slice(1).map(encodeURIComponent).join('/');
  const url = (/** @type {string} */ l) => `${origin}/${l}${rest ? `/${rest}` : ''}`;
  const pageUrl = url(lang);
  const orgId = `${origin}/#organization`;
  const websiteId = `${origin}/#website`;

  /** Admin SEO card: share image, page keywords (before the site-wide ones), canonical, noindex. @param {Record<string, any>} row */
  const applySeoCard = (row) => {
    if (str(row.og_image).trim()) image = abs(str(row.og_image).trim());
    const pageKeywords = str(row[`seo_keywords_${lang}`]).split(',').map((k) => k.trim()).filter(Boolean);
    if (pageKeywords.length) keywords = [...pageKeywords, ...keywords];
    if (/^https?:\/\/[^\s"'<>]+$/.test(str(row.canonical_url).trim())) canonical = str(row.canonical_url).trim();
    if (row.noindex === true) itemNoindex = true;
  };
  /** schema.org FAQPage of the "## FAQ" section of a text, or null. @param {string} body */
  const faqPage = (body) => {
    const faq = faqOf(body);
    if (!faq.length) return null;
    return {
      '@type': 'FAQPage',
      '@id': `${pageUrl}#faq`,
      url: pageUrl,
      inLanguage: lang,
      isPartOf: { '@id': `${pageUrl}#webpage` },
      mainEntity: faq.slice(0, 20).map((f) => ({ '@type': 'Question', name: cut(f.q, 300), acceptedAnswer: { '@type': 'Answer', text: cut(f.a, 1500) } })),
    };
  };

  if (page !== '' && !PAGES.includes(page)) {
    // Editable pages from the admin (privacy policy, terms, join us…)
    if (slug !== '' || item === null) status = 404;
    else if (item) {
      title = str(item[`seo_title_${lang}`]).trim() || `${tf(item, 'title')} — ${siteName}`;
      desc = str(item[`seo_description_${lang}`]).trim() || plain(tf(item, 'body')) || desc;
      sectionName = tf(item, 'title');
      applySeoCard(item);
      if (str(item.cover)) {
        // Landing page: a service, offered in the city named in its title.
        image = str(item.og_image).trim() ? image : abs(str(item.cover));
        imageAlt = sectionName;
        const names = `${item.title_en} ${item.title_fr} ${item.title_ar}`;
        const cities = CITIES.filter(([re]) => re.test(names)).map(([, name]) => cityArea(name));
        entity = {
          '@type': 'Service',
          '@id': `${pageUrl}#service`,
          name: sectionName,
          serviceType: sectionName,
          description: desc,
          url: pageUrl,
          image,
          provider: { '@id': orgId },
          areaServed: cities.length ? cities : MOROCCO_AREAS,
        };
        faqEntity = faqPage(tf(item, 'body'));
      }
    }
  } else if (page !== '') {
    sectionName = text(`meta.${page}.title`) || page[0].toUpperCase() + page.slice(1);
    title = `${sectionName} — ${siteName}`;
    desc = text(`meta.${page}.description`) || desc;
  }

  if (slug !== '' && status === 200) {
    if (!DETAILS[page]) status = 404;
    else if (item === null) status = 404;
    else if (item) {
      const d = DETAILS[page];
      const itemTitle = tf(item, 'title');
      title = str(item[`seo_title_${lang}`]).trim() || `${itemTitle} — ${siteName}`;
      desc = str(item[`seo_description_${lang}`]).trim() || plain(tf(item, d.desc)) || plain(tf(item, 'body')) || desc;
      imageAlt = itemTitle;
      if (d.img && item[d.img]) image = abs(str(item[d.img]));
      applySeoCard(item);

      if (page === 'blog') {
        ogType = 'article';
        keywords = [...keywords, ...str(item.tags).split(',').map((t) => t.trim()).filter(Boolean)];
        entity = {
          '@type': 'BlogPosting',
          '@id': `${pageUrl}#article`,
          headline: cut(itemTitle, 110),
          description: desc,
          image: [image],
          datePublished: str(item.published_at || item.created_at).slice(0, 10) || undefined,
          dateModified: str(item.updated_at || item.published_at).slice(0, 19) || undefined,
          // An article signed with the agency's own name is by the organisation, not a person.
          author: str(item.author).trim() && str(item.author).trim().toLowerCase() !== siteName.toLowerCase() ? { '@type': 'Person', name: str(item.author).trim() } : { '@id': orgId },
          publisher: { '@id': orgId },
          mainEntityOfPage: { '@id': `${pageUrl}#webpage` },
          inLanguage: lang,
          keywords: str(item.tags).trim() || undefined,
        };
        faqEntity = faqPage(tf(item, 'body'));
      } else if (page === 'works' || page === 'productions') {
        let gallery = [];
        try {
          gallery = JSON.parse(str(item.gallery) || '[]');
        } catch {
          /* none */
        }
        entity = {
          '@type': 'CreativeWork',
          '@id': `${pageUrl}#work`,
          name: itemTitle,
          description: desc,
          url: pageUrl,
          image: [image, ...(Array.isArray(gallery) ? gallery : []).slice(0, 6).map((g) => abs(str(g)))].filter((v, i, a) => v && a.indexOf(v) === i),
          creator: { '@id': orgId },
          dateCreated: /^\d{4}$/.test(str(item.year)) ? str(item.year) : undefined,
          genre: page === 'productions' ? tf(item, 'kind') || undefined : undefined,
          keywords: str(item.tools).trim() || undefined,
          locationCreated: tf(item, 'location') ? { '@type': 'Place', name: tf(item, 'location') } : undefined,
          sameAs: str(item.behance_url).startsWith('https://') ? str(item.behance_url) : undefined,
          inLanguage: lang,
        };
        /** @type {any[]} */
        const videos = page === 'productions' && Array.isArray(data?.videos) ? data.videos : [];
        if (videos.length) {
          // Channel page: one VideoObject per video; ?v=<slug> (a shared video) gets its own title, text and image.
          const label = text('productions.videos') || 'Videos';
          const videoUrl = (/** @type {any} */ v) => `${pageUrl}?v=${encodeURIComponent(str(v.slug))}`;
          videoObjects = videos.slice(0, 30).map((v) => {
            const yt = youtubeId(v.video_url);
            const vm = yt ? '' : vimeoId(v.video_url);
            const name = tf(v, 'title') || itemTitle;
            return {
              '@type': 'VideoObject',
              '@id': `${videoUrl(v)}#video`,
              name: cut(name, 100),
              description: cut(plain(tf(v, 'description')) || `${name} — ${itemTitle}`, 300),
              thumbnailUrl: [abs(str(v.thumbnail)) || youtubeThumb(v.video_url) || image],
              uploadDate: str(v.published_at || v.created_at).slice(0, 10) || undefined,
              duration: isoDuration(v.duration),
              embedUrl: yt ? `https://www.youtube.com/embed/${yt}` : vm ? `https://player.vimeo.com/video/${vm}` : undefined,
              contentUrl: !yt && !vm && isVideoFile(v.video_url) ? abs(str(v.video_url)) : undefined,
              url: videoUrl(v),
              inLanguage: lang,
              publisher: { '@id': orgId },
              isPartOf: { '@id': `${pageUrl}#work` },
            };
          });
          entity.video = videoObjects.map((v) => ({ '@id': v['@id'] }));
          const selected = videos.find((v) => str(v.slug) === str(q.v));
          if (selected) {
            const name = tf(selected, 'title') || itemTitle;
            title = `${name} — ${itemTitle} | ${siteName}`;
            desc = plain(tf(selected, 'description')) || desc;
            image = abs(str(selected.thumbnail)) || youtubeThumb(selected.video_url) || image;
            imageAlt = name;
            ogType = 'video.other';
            ogUrl = videoUrl(selected);
          } else {
            if (!str(item[`seo_title_${lang}`]).trim()) title = `${itemTitle} — ${label} | ${siteName}`;
            if (!str(item[`seo_description_${lang}`]).trim()) {
              const latest = videos.slice(0, 3).map((v) => tf(v, 'title')).filter(Boolean);
              if (latest.length) desc = `${plain(desc).replace(/[.\s]+$/, '')}. ${label}: ${latest.join(' · ')}`;
            }
          }
        }
      } else if (page === 'services') {
        entity = {
          '@type': 'Service',
          '@id': `${pageUrl}#service`,
          name: itemTitle,
          serviceType: itemTitle,
          description: desc,
          url: pageUrl,
          image,
          provider: { '@id': orgId },
          areaServed: MOROCCO_AREAS,
        };
      } else if (page === 'careers') {
        const remote = str(item.location_type) === 'remote';
        const body = [tf(item, 'summary'), tf(item, 'body'), tf(item, 'requirements'), tf(item, 'benefits')].filter(Boolean).join('\n\n');
        entity = {
          '@type': 'JobPosting',
          '@id': `${pageUrl}#job`,
          title: itemTitle,
          description: textToHtml(body) || escapeHtml(desc),
          datePosted: str(item.created_at).slice(0, 10) || undefined,
          validThrough: item.deadline ? `${str(item.deadline).slice(0, 10)}T23:59:59` : undefined,
          employmentType: EMPLOYMENT[str(item.contract)] || 'FULL_TIME',
          hiringOrganization: { '@type': 'Organization', name: siteName, sameAs: `${origin}/`, logo: `${origin}/media/brand/apple-touch-icon.png` },
          jobLocation: {
            '@type': 'Place',
            address: { '@type': 'PostalAddress', addressLocality: str(item.city).trim() || 'Casablanca', addressCountry: 'MA' },
          },
          jobLocationType: remote ? 'TELECOMMUTE' : undefined,
          applicantLocationRequirements: remote ? { '@type': 'Country', name: 'Morocco' } : undefined,
          baseSalary: salaryOf(str(item.salary)),
          occupationalCategory: str(item.department).trim() || undefined,
          experienceRequirements: str(item.experience).trim() || undefined,
          industry: 'Media production & creative services',
          directApply: true,
          identifier: { '@type': 'PropertyValue', name: siteName, value: String(item.id) },
          url: pageUrl,
        };
      }
    }
  }

  desc = cut(plain(desc), 300);
  const noindex = status === 404 || !!mk.noindex || itemNoindex;

  // ---- JSON-LD graph
  const socials = settings.socials && typeof settings.socials === 'object' ? Object.values(settings.socials).filter((u) => typeof u === 'string' && /^https:\/\//.test(u)) : [];
  const phones = Array.isArray(settings.phones) ? settings.phones.map(String) : [];
  const address = settings.address && typeof settings.address === 'object' ? str(settings.address.en || settings.address[lang]) : '';
  const email = str(settings.contact_email);
  /** @type {any[]} */
  const graph = [
    {
      '@type': ['Organization', 'ProfessionalService'],
      '@id': orgId,
      name: siteName,
      url: `${origin}/`,
      logo: { '@type': 'ImageObject', url: `${origin}/media/brand/apple-touch-icon.png`, width: 180, height: 180 },
      image: `${origin}/media/og-image.jpg`,
      description: cut(plain(homeDesc), 300),
      email: email || undefined,
      telephone: phones[0] || undefined,
      address: postalAddress(address),
      foundingDate: '2018',
      areaServed: MOROCCO_AREAS,
      knowsLanguage: LANG_NAMES,
      sameAs: socials.length ? socials : undefined,
      contactPoint: email || phones[0] ? { '@type': 'ContactPoint', contactType: 'customer service', email: email || undefined, telephone: phones[0] || undefined, availableLanguage: LANG_NAMES } : undefined,
    },
  ];
  if (status === 200) {
    if (page === '') graph.push({ '@type': 'WebSite', '@id': websiteId, url: `${origin}/`, name: siteName, inLanguage: LANGS, publisher: { '@id': orgId } });
    /** @type {any[]} */
    const crumbs = [{ '@type': 'ListItem', position: 1, name: siteName, item: `${origin}/${lang}` }];
    if (page !== '') crumbs.push({ '@type': 'ListItem', position: 2, name: text(`nav.${page}`) || sectionName || page, item: `${origin}/${lang}/${encodeURIComponent(page)}` });
    if (slug !== '' && item) crumbs.push({ '@type': 'ListItem', position: 3, name: tf(item, 'title'), item: pageUrl });
    graph.push({
      '@type': slug !== '' ? 'WebPage' : PAGE_TYPES[page] || 'WebPage',
      '@id': `${pageUrl}#webpage`,
      url: pageUrl,
      name: title,
      description: desc,
      inLanguage: lang,
      isPartOf: { '@type': 'WebSite', '@id': websiteId, url: `${origin}/`, name: siteName },
      primaryImageOfPage: { '@type': 'ImageObject', url: image },
      breadcrumb: crumbs.length > 1 ? { '@id': `${pageUrl}#breadcrumb` } : undefined,
      about: page === '' ? { '@id': orgId } : undefined,
    });
    if (crumbs.length > 1) graph.push({ '@type': 'BreadcrumbList', '@id': `${pageUrl}#breadcrumb`, itemListElement: crumbs });
    if (entity) graph.push(entity);
    if (faqEntity) graph.push(faqEntity);
    graph.push(...videoObjects);
  }

  // ---- Head tags
  let head =
    `<title>${escapeHtml(title)}</title>` +
    `<meta name="description" content="${escapeHtml(desc)}">` +
    `<link rel="canonical" href="${escapeHtml(canonical || pageUrl)}">`;
  for (const l of LANGS) head += `<link rel="alternate" hreflang="${l}" href="${escapeHtml(url(l))}">`;
  head +=
    `<link rel="alternate" hreflang="x-default" href="${escapeHtml(url('en'))}">` +
    `<meta property="og:type" content="${ogType}">` +
    `<meta property="og:site_name" content="${escapeHtml(siteName)}">` +
    `<meta property="og:title" content="${escapeHtml(title)}">` +
    `<meta property="og:description" content="${escapeHtml(desc)}">` +
    `<meta property="og:url" content="${escapeHtml(ogUrl || pageUrl)}">` +
    `<meta property="og:image" content="${escapeHtml(image)}">` +
    `<meta property="og:image:alt" content="${escapeHtml(imageAlt)}">` +
    `<meta property="og:locale" content="${LOCALES[lang]}">`;
  // The large image of the home page, asked for before the scripts run (same srcset and sizes as Hero.tsx).
  if (page === '' && status === 200)
    head +=
      '<link rel="preload" as="image" fetchpriority="high" href="/media/brand/mark-3d.webp" imagesrcset="/media/brand/mark-3d-640.webp 640w, /media/brand/mark-3d-960.webp 960w, /media/brand/mark-3d.webp 1286w" imagesizes="(min-width: 1024px) 44vw, (min-width: 640px) 62vw, 85vw">';
  for (const l of LANGS) if (l !== lang) head += `<meta property="og:locale:alternate" content="${LOCALES[l]}">`;
  if (ogType === 'article' && item) {
    if (item.published_at || item.created_at) head += `<meta property="article:published_time" content="${escapeHtml(str(item.published_at || item.created_at).slice(0, 10))}">`;
    if (item.updated_at) head += `<meta property="article:modified_time" content="${escapeHtml(str(item.updated_at).slice(0, 19))}">`;
    if (str(item.author).trim()) head += `<meta property="article:author" content="${escapeHtml(str(item.author).trim())}">`;
    for (const tag of str(item.tags).split(',').map((t) => t.trim()).filter(Boolean).slice(0, 8)) head += `<meta property="article:tag" content="${escapeHtml(tag)}">`;
  }
  head +=
    '<meta name="twitter:card" content="summary_large_image">' +
    `<meta name="twitter:title" content="${escapeHtml(title)}">` +
    `<meta name="twitter:description" content="${escapeHtml(desc)}">` +
    `<meta name="twitter:image" content="${escapeHtml(image)}">` +
    `<meta name="twitter:image:alt" content="${escapeHtml(imageAlt)}">`;
  if (/^@\w{1,30}$/.test(str(mk.twitter_handle))) head += `<meta name="twitter:site" content="${escapeHtml(mk.twitter_handle)}">`;
  if (keywords.length) head += `<meta name="keywords" content="${escapeHtml([...new Set(keywords)].slice(0, 20).join(', '))}">`;
  /** @type {Array<[string, string, RegExp]>} */
  const verifications = [
    ['google-site-verification', 'google_site_verification', /^[A-Za-z0-9_-]{10,100}$/],
    ['msvalidate.01', 'bing_site_verification', /^[A-Za-z0-9]{8,64}$/],
    ['facebook-domain-verification', 'facebook_domain_verification', /^[a-z0-9]{10,64}$/i],
    ['p:domain_verify', 'pinterest_verification', /^[a-z0-9]{10,64}$/i],
  ];
  for (const [name, key, re] of verifications) if (re.test(str(mk[key]))) head += `<meta name="${name}" content="${escapeHtml(mk[key])}">`;
  if (noindex) head += `<meta name="robots" content="${status === 404 ? 'noindex' : 'noindex, nofollow'}">`;
  else head += '<meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1">';
  head += `<script type="application/ld+json">${ldJson({ '@context': 'https://schema.org', '@graph': graph })}</script>`;

  // ---- Text of the page inside #root (replaced by React when it starts).
  let content = '';
  if (status === 200 && data) {
    /** @type {{ title: string, items: import('./_lib/page-html.js').LinkItem[] }[]} */
    const sections = [];
    const heroTexts = HERO_TEXTS[page];
    if (page === '') sections.push({ title: text('nav.services'), items: linkItems('services', data.nav_services) }, { title: text('nav.works'), items: linkItems('works', data.list) });
    else if (slug === '' && LISTS[page]) sections.push({ title: '', items: linkItems(page, data.list) });
    if (page !== '' && page !== 'services') sections.push({ title: text('nav.services'), items: linkItems('services', data.nav_services, false) });
    sections.push({ title: '', items: (data.nav_pages || []).filter((/** @type {any} */ p) => p.slug !== page).map((/** @type {any} */ p) => ({ path: `/${encodeURIComponent(p.slug)}`, title: str(p.title) })) });
    if (page !== 'blog' || slug !== '') sections.push({ title: text('nav.blog'), items: linkItems('blog', data.nav_posts, false) });
    sections.push({ title: '', items: [{ path: '/contact', title: text('nav.contact') }] });
    const addressText = settings.address && typeof settings.address === 'object' ? str(settings.address[lang] || settings.address.en) : '';
    const intro = item ? tf(item, 'summary') || tf(item, 'excerpt') : slug === '' && heroTexts ? '' : desc;
    content =
      PAGE_TEXT_STYLE +
      pageHtml({
        lang,
        siteName,
        title: item ? [tf(item, 'title'), page === 'services' ? text('services.h1_place') : ''].filter(Boolean).join(' ') : (heroTexts?.[0] || []).map(text).filter(Boolean).join(' ') || sectionName || title,
        intro: plain(intro),
        image: item ? abs(str(item.cover || item.image)) : '',
        body: item ? [tf(item, 'body'), tf(item, 'requirements'), tf(item, 'benefits')].filter(Boolean).join('\n\n') : (heroTexts?.[1] || []).map(text).filter(Boolean).join('\n\n'),
        points: item ? tf(item, 'deliverables') || tf(item, 'scope') : '',
        sections,
        contact: [siteName, addressText, ...phones, email].filter(Boolean),
      });
  }

  const out = html
    .replace(/<title>[\s\S]*?<\/title>/, '')
    .replace(/<html[^>]*>/, `<html lang="${lang}" dir="${dir}">`)
    .replace('<!--psi-head-->', () => head)
    .replace('<div id="root"></div>', (root) => (content ? `<div id="root">${content}</div>` : root));

  res.statusCode = status;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  if (mk.noindex || itemNoindex) res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  // Cached briefly at Vercel's edge: SEO tags follow admin edits within a minute.
  res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=60, stale-while-revalidate=600');
  res.end(out);
}
