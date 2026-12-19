// @ts-check
/**
 * Production channel videos: admin helpers that read YouTube's public endpoints (no API key).
 *
 *   POST /api/admin/production_videos/import  { production_id, source?, publish?, limit? }
 *        imports the latest videos of a channel or playlist from its RSS feed (up to 15),
 *        skipping videos the production already has (same YouTube id).
 *   GET  /api/admin/production_videos/oembed?url=…
 *        title, channel name and thumbnail of one YouTube video (used to pre-fill the form).
 *
 * Only www.youtube.com/feeds/videos.xml and www.youtube.com/oembed are called, with a timeout.
 */
import { one, rows } from './db.js';
import { HttpError, jsonBody, queryOf, sendJson, slugify, str } from './http.js';
import { createRow } from './resources.js';
import { logActivity } from './activity.js';
import { youtubeId, youtubeThumb } from './video-url.js';

const TIMEOUT_MS = 8000;
const MAX_FEED_BYTES = 3 * 1024 * 1024;

/**
 * Channel id (UC…) or playlist id from what the admin typed: an id, or a channel / playlist / feed URL.
 * @-handles (youtube.com/@name) cannot be resolved without loading the channel page, so they are refused.
 * @param {unknown} input
 * @returns {{ channel_id: string } | { playlist_id: string } | null}
 */
export function feedSource(input) {
  const s = str(input).trim();
  let m;
  if ((m = s.match(/[?&](?:list|playlist_id)=([\w-]{12,64})/))) return { playlist_id: m[1] };
  if ((m = s.match(/[?&]channel_id=(UC[\w-]{22})(?![\w-])/))) return { channel_id: m[1] };
  if ((m = s.match(/youtube\.com\/channel\/(UC[\w-]{22})(?![\w-])/i))) return { channel_id: m[1] };
  if (/^UC[\w-]{22}$/.test(s)) return { channel_id: s };
  if (/^(PL|UU|OL|FL|LL)[\w-]{10,62}$/.test(s)) return { playlist_id: s };
  return null;
}

const ENTITIES = /** @type {Record<string, string>} */ ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" });

/** XML text content: CDATA and entities decoded. @param {string} s */
function decodeXml(s) {
  return String(s || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (all, e) => {
      const k = String(e).toLowerCase();
      if (k.startsWith('#x')) return String.fromCodePoint(Number.parseInt(k.slice(2), 16) || 32);
      if (k.startsWith('#')) return String.fromCodePoint(Number(k.slice(1)) || 32);
      return ENTITIES[k] ?? all;
    });
}

/** Inner text of the first <name> element. @param {string} xml @param {string} name */
const tagText = (xml, name) => {
  const m = xml.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`));
  return m ? decodeXml(m[1]).trim() : '';
};

/** Attribute of the first <name …/> element. @param {string} xml @param {string} name @param {string} attr */
const tagAttr = (xml, name, attr) => {
  const m = xml.match(new RegExp(`<${name}\\s[^>]*\\b${attr}="([^"]*)"`));
  return m ? decodeXml(m[1]) : '';
};

/**
 * YouTube channel / playlist Atom feed => videos, newest first (as YouTube lists them).
 * @param {string} xml
 */
export function parseYoutubeFeed(xml) {
  const text = String(xml || '');
  if (!/<feed[\s>]/.test(text)) throw new HttpError(502, 'youtube_invalid_feed');
  const head = text.split(/<entry[\s>]/)[0];
  /** @type {Array<{ id: string, title: string, description: string, published: string, url: string, thumbnail: string }>} */
  const entries = [];
  const seen = new Set();
  for (const m of text.matchAll(/<entry(?:\s[^>]*)?>([\s\S]*?)<\/entry>/g)) {
    const e = m[1];
    const id = tagText(e, 'yt:videoId') || youtubeId(tagAttr(e, 'link', 'href'));
    if (!/^[\w-]{11}$/.test(id) || seen.has(id)) continue;
    seen.add(id);
    const link = tagAttr(e, 'link', 'href');
    const published = tagText(e, 'published').slice(0, 10);
    entries.push({
      id,
      title: tagText(e, 'title') || tagText(e, 'media:title'),
      description: tagText(e, 'media:description'),
      published: /^\d{4}-\d{2}-\d{2}$/.test(published) ? published : '',
      // Shorts keep their /shorts/ link; everything else is a normal watch link.
      url: youtubeId(link) === id && /youtube\.com\/shorts\//.test(link) ? `https://www.youtube.com/shorts/${id}` : `https://www.youtube.com/watch?v=${id}`,
      thumbnail: tagAttr(e, 'media:thumbnail', 'url'),
    });
  }
  return { title: tagText(head, 'title'), author: tagText(head.match(/<author>([\s\S]*?)<\/author>/)?.[1] || '', 'name'), entries };
}

/** GET a YouTube endpoint with a timeout; errors become readable API errors. @param {string} url */
async function fetchYoutube(url) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const r = await fetch(url, { signal: ctrl.signal, headers: { 'User-Agent': 'Mozilla/5.0 (compatible; website-video-import/1.0)', Accept: '*/*' } });
    if (r.status === 404 || r.status === 400) throw new HttpError(404, 'youtube_not_found');
    if (r.status === 401 || r.status === 403) throw new HttpError(403, 'youtube_private');
    if (!r.ok) throw new HttpError(502, 'youtube_unreachable', { status: r.status });
    const text = await r.text();
    if (text.length > MAX_FEED_BYTES) throw new HttpError(502, 'youtube_invalid_feed');
    return text;
  } catch (e) {
    if (e instanceof HttpError) throw e;
    const aborted = /** @type {any} */ (e)?.name === 'AbortError';
    console.error('PSIPROD YouTube request failed:', aborted ? 'timeout' : /** @type {any} */ (e)?.message);
    throw new HttpError(aborted ? 504 : 502, aborted ? 'youtube_timeout' : 'youtube_unreachable');
  } finally {
    clearTimeout(timer);
  }
}

/** URL slug for an imported video: from the title, or from the YouTube id when the title has no Latin letters. */
const importSlug = (/** @type {string} */ title, /** @type {string} */ id) =>
  /[a-z0-9]/i.test(title.normalize('NFKD').replace(/[\u0300-\u036f]/g, '')) ? slugify(title).slice(0, 120) : `video-${id.toLowerCase()}`;

/**
 * @param {{ id?: number, name?: string }} me
 * @param {Record<string, any>} input
 */
export async function importYoutubeFeed(me, input) {
  const productionId = Number.parseInt(str(input.production_id), 10) || 0;
  const production = await one('SELECT id, title_en, channel_url FROM productions WHERE id = $1', [productionId]);
  if (!production) throw new HttpError(422, 'validation', { field: 'production_id' });
  const source = feedSource(str(input.source).trim() || production.channel_url);
  if (!source) throw new HttpError(422, 'youtube_source_invalid');
  const feed = parseYoutubeFeed(await fetchYoutube(`https://www.youtube.com/feeds/videos.xml?${new URLSearchParams(source)}`));

  const existing = new Set(
    (await rows('SELECT video_url FROM production_videos WHERE production_id = $1', [productionId])).map((r) => youtubeId(r.video_url)).filter(Boolean),
  );
  const limit = Math.min(Math.max(Number.parseInt(str(input.limit), 10) || 15, 1), 15);
  const fresh = feed.entries.filter((e) => !existing.has(e.id)).slice(0, limit);
  const publish = input.publish !== false && input.publish !== '0';
  /** @type {any[]} */
  const created = [];
  // Oldest first: new videos are sorted first, so the newest one ends up at the top, as on YouTube.
  for (const e of [...fresh].reverse()) {
    const title = [...(e.title || e.id)].slice(0, 250).join('');
    created.unshift(
      await createRow('production_videos', {
        production_id: productionId,
        slug: importSlug(title, e.id),
        title_en: title,
        description_en: [...e.description].slice(0, 5000).join(''),
        video_url: e.url,
        thumbnail: '', // the default YouTube thumbnail is used
        published_at: e.published,
        active: publish,
      }),
    );
  }
  if (created.length) await logActivity(me, 'imported', 'video', productionId, `${created.length} YouTube video(s) — ${production.title_en}`);
  return { imported: created.length, skipped: feed.entries.length - fresh.length, found: feed.entries.length, channel: feed.title, items: created };
}

/** Title / channel / thumbnail of one YouTube video (oEmbed). @param {unknown} url */
export async function youtubeOembed(url) {
  const id = youtubeId(url);
  if (!id) throw new HttpError(422, 'youtube_source_invalid');
  const text = await fetchYoutube(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}`);
  /** @type {any} */
  let data = {};
  try {
    data = JSON.parse(text);
  } catch {
    throw new HttpError(502, 'youtube_invalid_feed');
  }
  return { id, title: [...str(data.title)].slice(0, 250).join(''), author: str(data.author_name).slice(0, 190), author_url: str(data.author_url).slice(0, 255), thumbnail: youtubeThumb(url) };
}

/**
 * /api/admin/production_videos/(import|oembed)
 * @param {import('node:http').IncomingMessage} req @param {import('node:http').ServerResponse} res
 * @param {{ id?: number, name?: string }} me @param {string[]} seg @param {string} method
 */
export async function videosAdminRoute(req, res, me, seg, method) {
  if (seg[2] === 'import' && method === 'POST') return sendJson(res, 200, await importYoutubeFeed(me, await jsonBody(req)));
  if (seg[2] === 'oembed' && method === 'GET') return sendJson(res, 200, await youtubeOembed(queryOf(req).url));
  throw new HttpError(405, 'method_not_allowed');
}
