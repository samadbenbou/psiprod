// @ts-check
/**
 * Public pages of the website: /sitemap.xml (Google, Bing) and IndexNow (Bing and the other search engines that take
 * part, https://www.indexnow.org/documentation). Google has no such address for articles: it reads the sitemap, and
 * the dates in it tell which pages to visit again.
 */
import { waitUntil } from '@vercel/functions';
import { query, rows, scalar } from './db.js';
import { LANGS } from './http.js';

const ORIGIN = 'https://psiprod.com';
/** Public by design: IndexNow reads it at /<key>.txt (frontend/public) to check that the pages are ours. */
const INDEXNOW_KEY = '525acc148d861effe492fbd2e03ff7e6';
const SENT = 'indexnow_sent';

const STATIC_PATHS = ['', '/about', '/team', '/services', '/works', '/productions', '/artists', '/blog', '/careers', '/clients', '/contact', '/order', '/support'];
const LISTS = [
  { table: 'services', prefix: '/services/', order: 'sort' },
  { table: 'projects', prefix: '/works/', order: 'sort' },
  { table: 'productions', prefix: '/productions/', order: 'sort' },
  { table: 'posts', prefix: '/blog/', order: 'published_at DESC NULLS LAST' },
  { table: 'jobs', prefix: '/careers/', order: 'sort', where: ' AND (deadline IS NULL OR deadline >= CURRENT_DATE)' },
  { table: 'pages', prefix: '/', order: 'sort' },
];
export const INDEXED = new Set(LISTS.map((l) => l.table));

/** Pages with their last change (UTC day). @param {string} [since] only the pages changed after this database time */
async function contentPages(since) {
  /** @type {{ path: string, lastmod: string }[]} */
  const out = [];
  for (const l of LISTS) {
    const found = await rows(
      `SELECT slug, to_char(updated_at, 'YYYY-MM-DD') AS lastmod FROM ${l.table}
        WHERE active = true AND noindex = false${l.where || ''}${since ? ' AND updated_at >= $1::timestamp' : ''} ORDER BY ${l.order}`,
      since ? [since] : [],
    );
    for (const r of found) out.push({ path: l.prefix + encodeURIComponent(r.slug), lastmod: r.lastmod || '' });
  }
  return out;
}

/** All the pages of the sitemap. @returns {Promise<{ path: string, lastmod: string }[]>} */
export async function sitemapPages() {
  const fixed = STATIC_PATHS.map((path) => ({ path, lastmod: '' }));
  try {
    return [...fixed, ...(await contentPages())];
  } catch {
    return fixed; // no database yet
  }
}

/**
 * Sends the pages changed since the last time to IndexNow (all of them the first time). Production only, after the
 * answer. Two runs at the same moment may send a page twice, which is harmless.
 */
export function announceChanges() {
  if (process.env.VERCEL_ENV !== 'production') return;
  waitUntil(sendChanges().catch((e) => console.error('PSIPROD IndexNow failed:', e?.message)));
}

export async function sendChanges(send = fetch) {
  const since = await scalar('SELECT value FROM meta WHERE "key" = $1', [SENT]);
  const now = String(await scalar("SELECT to_char(LOCALTIMESTAMP, 'YYYY-MM-DD HH24:MI:SS')"));
  const pages = await contentPages(since ? String(since) : undefined);
  if (!pages.length) return 0;
  const urlList = (since ? pages.map((p) => p.path) : [...STATIC_PATHS, ...pages.map((p) => p.path)]).flatMap((p) => LANGS.map((l) => `${ORIGIN}/${l}${p}`));
  const r = await send('https://api.indexnow.org/indexnow', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify({ host: 'psiprod.com', key: INDEXNOW_KEY, keyLocation: `${ORIGIN}/${INDEXNOW_KEY}.txt`, urlList }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!r.ok) throw new Error(`HTTP ${r.status}`); // sent again with the next change
  await query('INSERT INTO meta ("key", value) VALUES ($1, $2) ON CONFLICT ("key") DO UPDATE SET value = EXCLUDED.value', [SENT, now]);
  console.log(`PSIPROD IndexNow: ${urlList.length} addresses sent`);
  return urlList.length;
}
