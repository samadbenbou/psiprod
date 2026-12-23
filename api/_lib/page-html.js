// @ts-check
/**
 * Text of a public page as plain HTML, placed inside <div id="root"> by render.js: search engines and AI assistants
 * read the page without running JavaScript, and visitors see it when the app is slow or cannot load. React replaces it
 * when it starts. It must hold the same content as the page itself, never something written only for robots.
 */
import { LANGS, escapeHtml, str } from './http.js';

/** Same rules as frontend/src/lib/article.ts (safeHref): a site path or an https:// address, nothing else. */
const SITE_PATH = /^\/(?![/\\])[^\s\\<>"'`]*$/;
const HTTPS = /^https:\/\/[^\s\\<>"'`@]+$/i;
const LANG_PATH = /^\/(?:en|fr|ar)(?:[/?#]|$)/;
const FILE_PATH = /^\/(?:media|uploads|assets|api)\/|\.[a-z0-9]{2,5}(?:[?#]|$)/i;

/** One line with **bold** and [links](…). @param {string} text @param {string} lang */
function inline(text, lang) {
  let html = '';
  let last = 0;
  for (const m of text.matchAll(/\[([^[\]\n]+)\]\(([^()\s]+)\)|\*\*(?=\S)([^*\n]*?\S)\*\*/g)) {
    html += escapeHtml(text.slice(last, m.index));
    last = m.index + m[0].length;
    if (m[3] !== undefined) html += `<strong>${escapeHtml(m[3])}</strong>`;
    else {
      const label = escapeHtml(m[1].replace(/\*\*(?=\S)([^*\n]*?\S)\*\*/g, '$1'));
      const href = m[2];
      if (SITE_PATH.test(href)) html += `<a href="${escapeHtml(LANG_PATH.test(href) || FILE_PATH.test(href) ? href : `/${lang}${href}`)}">${label}</a>`;
      else if (HTTPS.test(href)) html += `<a href="${escapeHtml(href)}" rel="noopener noreferrer">${label}</a>`;
      else html += label;
    }
  }
  return html + escapeHtml(text.slice(last));
}

/** Article markup (frontend/src/lib/article.ts) to HTML. @param {unknown} body @param {string} lang */
export function articleHtml(body, lang) {
  let html = '';
  /** @type {string[]} */
  let para = [];
  /** @type {'' | 'ul' | 'ol'} */
  let list = '';
  const endPara = () => {
    if (para.length) html += `<p>${inline(para.join(' '), lang)}</p>`;
    para = [];
  };
  const endList = () => {
    if (list) html += `</${list}>`;
    list = '';
  };
  for (const raw of str(body).split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) {
      endPara();
      continue;
    }
    const heading = line.match(/^(#+)\s*(.*)$/);
    const item = heading ? null : line.match(/^(?:([-•*])|\d{1,2}[.)])\s+(.*)$/);
    if (item) {
      endPara();
      const type = item[1] ? 'ul' : 'ol';
      if (list !== type) {
        endList();
        html += `<${type}>`;
        list = type;
      }
      html += `<li>${inline(item[2], lang)}</li>`;
      continue;
    }
    endList();
    if (heading) {
      endPara();
      const tag = heading[1].length >= 3 ? 'h3' : 'h2';
      html += `<${tag}>${inline(heading[2], lang)}</${tag}>`;
    } else para.push(line);
  }
  endPara();
  endList();
  return html;
}

/**
 * @typedef {{ path: string, title: string, text?: string }} LinkItem
 * @typedef {{
 *   lang: string, siteName: string, title: string, intro?: string, image?: string, body?: unknown, points?: string,
 *   sections: { title: string, items: LinkItem[] }[], contact: string[]
 * }} PageContent
 */

/** The page content. @param {PageContent} p */
export function pageHtml(p) {
  const at = (/** @type {string} */ path) => escapeHtml(`/${p.lang}${path}`);
  let html = `<div class="page-text"><p><a href="${at('')}">${escapeHtml(p.siteName)}</a></p><main><h1>${escapeHtml(p.title)}</h1>`;
  if (p.intro) html += `<p>${escapeHtml(p.intro)}</p>`;
  if (p.image) html += `<img src="${escapeHtml(p.image)}" alt="${escapeHtml(p.title)}">`;
  html += articleHtml(p.body, p.lang);
  const points = str(p.points).split('\n').map((l) => l.trim()).filter(Boolean);
  if (points.length) html += `<ul>${points.map((l) => `<li>${escapeHtml(l)}</li>`).join('')}</ul>`;
  html += '</main>';
  for (const s of p.sections) {
    if (!s.items.length) continue;
    html += `<section>${s.title ? `<h2>${escapeHtml(s.title)}</h2>` : ''}<ul>`;
    for (const i of s.items) {
      html += `<li>${i.path ? `<a href="${at(i.path)}">${escapeHtml(i.title)}</a>` : `<strong>${escapeHtml(i.title)}</strong>`}${i.text ? ` <span>${escapeHtml(i.text)}</span>` : ''}</li>`;
    }
    html += '</ul></section>';
  }
  if (p.contact.length) html += `<address>${p.contact.map(escapeHtml).join('<br>')}</address>`;
  return `${html}</div>`;
}

/**
 * Hidden for the first 3 seconds, the time the app needs to start, so visitors do not see this text flash before the
 * real design. Without JavaScript, or on a very slow connection, it then appears.
 */
export const PAGE_TEXT_STYLE =
  '<style>.page-text{max-width:46rem;margin:0 auto;padding:2.5rem 1.25rem;line-height:1.65;animation:page-text 0s 3s both}@keyframes page-text{from{visibility:hidden}to{visibility:visible}}' +
  '.page-text h1{font-size:2rem;line-height:1.2;font-weight:700;margin:1.5rem 0}.page-text h2{font-size:1.4rem;font-weight:600;margin:2rem 0 .75rem}.page-text h3{font-weight:600;margin:1.25rem 0 .5rem}' +
  '.page-text p,.page-text li{margin:.6rem 0}.page-text ul,.page-text ol{padding-inline-start:1.25rem;list-style:revert}.page-text a{text-decoration:underline}.page-text img{max-width:100%;height:auto;border-radius:1rem}</style>';

/** Section of each list page: table, address prefix ('' = no page of its own), title and text columns, order. */
export const LISTS = /** @type {Record<string, { table: string, prefix: string, title: string, text: string, order: string, where?: string }>} */ ({
  services: { table: 'services', prefix: '/services/', title: 'title', text: 'summary', order: 'sort, id' },
  works: { table: 'projects', prefix: '/works/', title: 'title', text: 'summary', order: 'sort, id DESC' },
  productions: { table: 'productions', prefix: '/productions/', title: 'title', text: 'summary', order: 'sort, id' },
  blog: { table: 'posts', prefix: '/blog/', title: 'title', text: 'excerpt', order: 'published_at DESC NULLS LAST, sort, id DESC' },
  careers: { table: 'jobs', prefix: '/careers/', title: 'title', text: 'summary', order: 'sort, id DESC', where: ' AND (deadline IS NULL OR deadline >= CURRENT_DATE)' },
  team: { table: 'team', prefix: '', title: 'name', text: 'role', order: 'sort, id' },
  artists: { table: 'artists', prefix: '', title: 'name', text: 'genre', order: 'sort, id' },
  clients: { table: 'clients', prefix: '', title: 'name', text: '', order: 'sort, id' },
});

/** SQL: the rows of a list as JSON, in one language ("title" and "text", English when not translated). @param {string} key @param {string} lang @param {number} limit @param {string} [extra] */
export function listSql(key, lang, limit, extra = '') {
  if (!LANGS.includes(/** @type {any} */ (lang))) throw new Error('lang');
  const l = LISTS[key];
  const col = (/** @type {string} */ c) => (c === 'name' ? 'name' : `COALESCE(NULLIF(${c}_${lang}, ''), ${c}_en)`);
  return `(SELECT json_agg(x) FROM (SELECT ${l.prefix ? 'slug' : `'' AS slug`}, ${col(l.title)} AS title, ${l.text ? col(l.text) : `''`} AS text
    FROM ${l.table} WHERE active = true${l.where || ''}${extra} ORDER BY ${l.order} LIMIT ${limit}) x)`;
}

/** @param {string} key @param {any} rows @param {boolean} [texts] @returns {LinkItem[]} */
export const linkItems = (key, rows, texts = true) =>
  (Array.isArray(rows) ? rows : []).map((r) => ({ path: r.slug ? `${LISTS[key].prefix}${encodeURIComponent(r.slug)}` : '', title: str(r.title), text: texts ? str(r.text) : '' }));
