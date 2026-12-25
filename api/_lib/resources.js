// @ts-check
/** Editable content types and their generic CRUD handlers (same behaviour as the PHP API). */
import { one, query, rows, scalar, settingsAll } from './db.js';
import { HttpError, LANGS, slugify } from './http.js';
import { saveTeamPhoto } from './people.js';
import { publicPromo } from './promo.js';
import { youtubeThumb } from './video-url.js';

const tr = (/** @type {string[]} */ ...names) => names.flatMap((n) => LANGS.map((l) => `${n}_${l}`));

/**
 * @typedef {{
 *   fields: string[], int: string[], bool: string[], json: string[], jsonobj?: string[], date?: string[], nullable?: string[],
 *   slug_from?: string, required?: string[], reserved_slugs?: string[], order: string, no_create?: boolean,
 *   timestamps?: boolean, refs?: Record<string, string>, new_first?: boolean
 * }} ResourceDef
 * refs: { column: table } ids that must exist in another table (422 otherwise).
 * new_first: new rows are sorted first instead of last.
 */

// Per-page SEO: meta title / description / keywords per language, share image, canonical URL, noindex.
const SEO = [...tr('seo_title', 'seo_description', 'seo_keywords'), 'og_image', 'canonical_url', 'noindex'];

/** @type {Record<string, ResourceDef>} */
export const RESOURCES = {
  services: {
    fields: ['slug', 'icon', 'image', 'online_price', 'sort', 'active', ...tr('title', 'summary', 'body', 'deliverables'), ...SEO],
    int: ['online_price', 'sort'], bool: ['active'], json: [],
    slug_from: 'title_en', required: ['title_en'], order: 'sort ASC, id ASC', timestamps: true,
  },
  projects: {
    fields: [
      'slug', 'service_id', 'client', 'year', 'cover', 'gallery', 'gallery_captions', 'video_url', 'behance_url', 'tools', 'featured', 'sort', 'active',
      ...tr('title', 'location', 'summary', 'body', 'scope'), ...SEO,
    ],
    int: ['service_id', 'sort'], bool: ['featured', 'active'], json: ['gallery'], jsonobj: ['gallery_captions'], nullable: ['service_id'],
    slug_from: 'title_en', required: ['title_en'], order: 'sort ASC, id DESC', timestamps: true,
  },
  clients: {
    fields: ['name', 'logo', 'url', 'sort', 'active'],
    int: ['sort'], bool: ['active'], json: [], required: ['name'], order: 'sort ASC, id ASC',
  },
  milestones: {
    fields: ['year', 'icon', 'sort', 'active', ...tr('place', 'text')],
    int: ['sort'], bool: ['active'], json: [], required: ['year'], order: 'sort ASC, year ASC',
  },
  team: {
    fields: ['name', 'photo', 'department', 'linkedin', 'portfolio', 'skills', 'featured', 'sort', 'active', ...tr('role', 'bio')],
    int: ['sort'], bool: ['active', 'featured'], json: [], required: ['name'], order: 'sort ASC, id ASC',
  },
  testimonials: {
    fields: ['name', 'company', 'photo', 'sort', 'active', ...tr('quote')],
    int: ['sort'], bool: ['active'], json: [], required: ['name'], order: 'sort ASC, id ASC',
  },
  productions: {
    fields: ['slug', 'cover', 'logo', 'channel_url', 'video_url', 'gallery', 'sort', 'active', ...tr('title', 'kind', 'summary', 'body'), ...SEO],
    int: ['sort'], bool: ['active'], json: ['gallery'],
    slug_from: 'title_en', required: ['title_en'], order: 'sort ASC, id ASC', timestamps: true,
  },
  artists: {
    fields: ['name', 'photo', 'url', 'sort', 'active', ...tr('genre')],
    int: ['sort'], bool: ['active'], json: [], required: ['name'], order: 'sort ASC, id ASC',
  },
  posts: {
    fields: ['slug', 'service_id', 'cover', 'published_at', 'author', 'tags', 'featured', 'sort', 'active', ...tr('title', 'excerpt', 'body'), ...SEO],
    int: ['service_id', 'sort'], bool: ['active', 'featured'], json: [], date: ['published_at'], nullable: ['service_id'],
    slug_from: 'title_en', required: ['title_en'], order: 'published_at IS NULL, published_at DESC, sort ASC, id DESC', timestamps: true,
  },
  pages: {
    // With a cover, the page is shown as a landing page (CustomPage.tsx); service_id links it to its service.
    fields: ['slug', 'service_id', 'cover', 'sort', 'active', ...tr('title', 'body'), ...SEO],
    int: ['service_id', 'sort'], bool: ['active'], json: [], nullable: ['service_id'],
    slug_from: 'title_en', required: ['title_en'],
    // URLs already used by the website: a page cannot take them.
    reserved_slugs: ['admin', 'api', 'install', 'uploads', 'media', 'assets', 'about', 'services', 'works', 'clients', 'contact', 'productions', 'artists', 'blog', 'team', 'careers', 'doc', 'order', 'support'],
    order: 'sort ASC, id ASC', timestamps: true,
  },
  jobs: {
    fields: [
      'slug', 'department', 'city', 'location_type', 'contract', 'experience', 'salary', 'deadline', 'featured', 'sort', 'active',
      ...tr('title', 'summary', 'body', 'requirements', 'benefits'), ...SEO,
    ],
    int: ['sort'], bool: ['featured', 'active'], json: [], date: ['deadline'],
    slug_from: 'title_en', required: ['title_en'], order: 'sort ASC, id DESC', timestamps: true,
  },
  faqs: {
    // Questions answered by the website chat assistant (see chat.js); keywords help the matching.
    fields: ['category', 'keywords', 'link', 'sort', 'active', ...tr('question', 'answer'), 'question_ary', 'answer_ary'],
    int: ['sort'], bool: ['active'], json: [], required: ['question_en'], order: 'sort ASC, id ASC', timestamps: true,
  },
  production_videos: {
    // Episodes / videos of a production, shown on its channel page. video_url: YouTube, Vimeo or an uploaded MP4/WebM.
    fields: ['production_id', 'slug', 'video_url', 'thumbnail', 'duration', 'published_at', 'featured', 'sort', 'active', ...tr('title', 'description')],
    int: ['production_id', 'sort'], bool: ['featured', 'active'], json: [], date: ['published_at'], refs: { production_id: 'productions' },
    slug_from: 'title_en', required: ['production_id', 'title_en', 'video_url'], order: 'production_id ASC, sort ASC, id DESC', timestamps: true, new_first: true,
  },
  messages: {
    fields: ['is_read', 'is_archived'], int: [], bool: ['is_read', 'is_archived'], json: [], order: 'created_at DESC, id DESC', no_create: true,
  },
};
// The SEO "noindex" switch is a boolean wherever the SEO fields are used.
for (const def of Object.values(RESOURCES)) if (def.fields.includes('noindex') && !def.bool.includes('noindex')) def.bool.push('noindex');

const TABLES_WITH_UPDATED_AT = new Set(['services', 'projects', 'productions', 'posts', 'pages', 'jobs', 'faqs', 'production_videos']);

/** Cast DB values to proper JSON types. @param {string} resource @param {Record<string, any>} row */
export function normalizeRow(resource, row) {
  const def = RESOURCES[resource];
  const out = { ...row };
  if (out.id !== undefined) out.id = Number(out.id);
  for (const f of def.int) if (out[f] !== undefined && out[f] !== null) out[f] = Number(out[f]);
  for (const f of def.bool) if (out[f] !== undefined) out[f] = out[f] === true || out[f] === 1 || out[f] === '1' || out[f] === 't';
  for (const f of def.json) {
    if (out[f] !== undefined) {
      try {
        const d = JSON.parse(out[f] || '[]');
        out[f] = Array.isArray(d) ? d : [];
      } catch {
        out[f] = [];
      }
    }
  }
  for (const f of def.jsonobj || []) {
    if (out[f] !== undefined) {
      try {
        const d = JSON.parse(out[f] || '{}');
        out[f] = d && typeof d === 'object' && !Array.isArray(d) ? d : {};
      } catch {
        out[f] = {};
      }
    }
  }
  return out;
}

export async function listRows(/** @type {string} */ resource, onlyActive = false) {
  const def = RESOURCES[resource];
  const where = onlyActive && def.fields.includes('active') ? ' WHERE active = true' : '';
  return (await rows(`SELECT * FROM ${resource}${where} ORDER BY ${def.order}`)).map((r) => normalizeRow(resource, r));
}

export async function getRow(/** @type {string} */ resource, /** @type {number} */ id) {
  const row = await one(`SELECT * FROM ${resource} WHERE id = $1`, [id]);
  return row ? normalizeRow(resource, row) : null;
}

async function uniqueSlug(/** @type {string} */ table, /** @type {string} */ slug, /** @type {number | null} */ ignoreId) {
  const base = slug;
  for (let i = 2; ; i++) {
    const n = ignoreId
      ? await scalar(`SELECT COUNT(*) FROM ${table} WHERE slug = $1 AND id <> $2`, [slug, ignoreId])
      : await scalar(`SELECT COUNT(*) FROM ${table} WHERE slug = $1`, [slug]);
    if (Number(n) === 0) return slug;
    slug = `${base}-${i}`;
  }
}

/**
 * Validate + prepare values from the request body.
 * @param {string} resource @param {Record<string, any>} input @param {number | null} [id]
 */
async function prepareValues(resource, input, id = null) {
  const def = RESOURCES[resource];
  /** @type {Record<string, any>} */
  const values = {};
  for (const f of def.fields) {
    if (!(f in input)) continue;
    let v = input[f];
    if (def.json.includes(f)) {
      v = JSON.stringify((Array.isArray(v) ? v : []).filter((x) => typeof x === 'string'));
    } else if (def.jsonobj?.includes(f)) {
      // { key: string | { en, fr, ar } } — e.g. gallery image captions keyed by image path.
      /** @type {Record<string, unknown>} */
      const clean = {};
      if (v && typeof v === 'object' && !Array.isArray(v)) {
        for (const [k, val] of Object.entries(v).slice(0, 300)) {
          if (typeof val === 'string') clean[k.slice(0, 500)] = val.slice(0, 2000);
          else if (val && typeof val === 'object') {
            clean[k.slice(0, 500)] = Object.fromEntries(
              Object.entries(val).filter(([, x]) => typeof x === 'string').map(([l, x]) => [l.slice(0, 5), String(x).slice(0, 2000)]),
            );
          }
        }
      }
      v = JSON.stringify(clean);
    } else if (def.date?.includes(f)) {
      v = typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) ? v : null;
    } else if (def.bool.includes(f)) {
      v = !!v && v !== '0' && v !== 'false';
    } else if (def.int.includes(f)) {
      v = (v === '' || v === null || v === undefined) && def.nullable?.includes(f) ? null : Number.parseInt(String(v), 10) || 0;
    } else {
      v = ['string', 'number', 'boolean'].includes(typeof v) ? String(v === false ? '' : v === true ? '1' : v).trim() : '';
    }
    values[f] = v;
  }
  for (const req of def.required || []) {
    if (id === null && (values[req] === undefined || values[req] === '')) throw new HttpError(422, 'validation', { field: req });
    if (id !== null && req in values && values[req] === '') throw new HttpError(422, 'validation', { field: req });
  }
  for (const [col, table] of Object.entries(def.refs || {})) {
    if (!(col in values) || (values[col] === null && def.nullable?.includes(col))) continue;
    if (!(await one(`SELECT id FROM ${table} WHERE id = $1`, [values[col]]))) throw new HttpError(422, 'validation', { field: col });
  }
  if (def.slug_from) {
    let source = values.slug || '';
    if (source === '' && id === null) source = String(values[def.slug_from] || '');
    if (source !== '') {
      const slug = slugify(source);
      if (def.reserved_slugs?.includes(slug)) throw new HttpError(422, 'validation', { field: 'slug', reason: 'reserved' });
      values.slug = await uniqueSlug(resource, slug, id);
    } else {
      delete values.slug;
    }
  }
  return values;
}

export async function createRow(/** @type {string} */ resource, /** @type {Record<string, any>} */ input) {
  const values = await prepareValues(resource, input);
  if (!('sort' in values) && RESOURCES[resource].fields.includes('sort')) {
    values.sort = Number(await scalar(RESOURCES[resource].new_first ? `SELECT COALESCE(MIN(sort), 1) - 1 FROM ${resource}` : `SELECT COALESCE(MAX(sort), 0) + 1 FROM ${resource}`));
  }
  const cols = Object.keys(values);
  const r = await query(
    `INSERT INTO ${resource} (${cols.map((c) => `"${c}"`).join(', ')}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING id`,
    Object.values(values),
  );
  return getRow(resource, r.rows[0].id);
}

export async function updateRow(/** @type {string} */ resource, /** @type {number} */ id, /** @type {Record<string, any>} */ input) {
  const before = await getRow(resource, id);
  if (!before) throw new HttpError(404, 'not_found');
  const values = await prepareValues(resource, input, id);
  const cols = Object.keys(values);
  const sets = cols.map((c, i) => `"${c}" = $${i + 1}`);
  if (TABLES_WITH_UPDATED_AT.has(resource)) sets.push('updated_at = LOCALTIMESTAMP(0)');
  if (sets.length) await query(`UPDATE ${resource} SET ${sets.join(', ')} WHERE id = $${cols.length + 1}`, [...Object.values(values), id]);
  if (resource === 'team' && values.photo !== undefined && values.photo !== before.photo) await saveTeamPhoto(id, values.photo);
  return getRow(resource, id);
}

export async function deleteRow(/** @type {string} */ resource, /** @type {number} */ id) {
  if (resource === 'services') {
    await query('UPDATE projects SET service_id = NULL WHERE service_id = $1', [id]);
    await query('UPDATE posts SET service_id = NULL WHERE service_id = $1', [id]);
    await query('UPDATE pages SET service_id = NULL WHERE service_id = $1', [id]);
  }
  await query(`DELETE FROM ${resource} WHERE id = $1`, [id]);
}

export async function reorderRows(/** @type {string} */ resource, /** @type {unknown[]} */ ids) {
  if (!RESOURCES[resource].fields.includes('sort')) throw new HttpError(400, 'not_sortable');
  for (const [i, id] of ids.entries()) await query(`UPDATE ${resource} SET sort = $1 WHERE id = $2`, [i + 1, Number.parseInt(String(id), 10) || 0]);
}

/** Everything the public website needs, in one payload. */
/** Words of an article, for the "min read" of its card (the body itself is not in the payload). */
const wordCount = (/** @type {unknown} */ body) => String(body ?? '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').trim().split(/\s+/).filter(Boolean).length;
const BODY = /** @type {const} */ (['body_en', 'body_fr', 'body_ar']);

/** Google texts are written in the page by api/render.js: the scripts of the website do not use them. */
function withoutSeo(/** @type {Record<string, any>} */ row) {
  return Object.fromEntries(Object.entries(row).filter(([k]) => !/^seo_(description|keywords)_/.test(k)));
}

/** Article for the lists: its text is asked for apart (publicPostBodies), it was two thirds of the payload. */
function postSummary(/** @type {Record<string, any>} */ post) {
  const { body_en, body_fr, body_ar, ...rest } = withoutSeo(post);
  return { ...rest, words: { en: wordCount(body_en), fr: wordCount(body_fr || body_en), ar: wordCount(body_ar || body_en) } };
}

/** Texts of the published articles by slug: one article, or all of them (search of the blog page). */
export async function publicPostBodies(/** @type {string | null} */ slug = null) {
  const list = await rows(`SELECT slug, ${BODY.join(', ')} FROM posts WHERE active = true${slug === null ? '' : ' AND slug = $1'}`, slug === null ? [] : [slug]);
  return Object.fromEntries(list.map((p) => [p.slug, Object.fromEntries(BODY.map((k) => [k, p[k] ?? '']))]));
}

export async function publicSitePayload() {
  const settings = await settingsAll();
  delete settings.notify_email;
  delete settings.biz; // commercial module settings are private
  delete settings.biz_hr; // payroll scale & HR signatory: private
  delete settings.careers_email; // HR inbox address: private
  delete settings.careers_autoreply;
  delete settings.chat; // live chat settings: served by /api/chat/config
  settings.promo = await publicPromo(); // cookie banner, offer popup, referral programme
  /** @type {Record<string, { en: string, fr: string, ar: string }>} */
  const texts = {};
  for (const t of await rows(`SELECT "key", en, fr, ar FROM texts`)) texts[t.key] = { en: t.en ?? '', fr: t.fr ?? '', ar: t.ar ?? '' };
  const [services, projects, clients, milestones, team, testimonials, productions, artists, posts, pages] = await Promise.all(
    ['services', 'projects', 'clients', 'milestones', 'team', 'testimonials', 'productions', 'artists', 'posts', 'pages'].map((r) => listRows(r, true)),
  );
  // Open job offers only: published and not past their deadline.
  const today = new Date().toISOString().slice(0, 10);
  const jobs = (await listRows('jobs', true)).filter((j) => !j.deadline || String(j.deadline) >= today);
  // FAQ (also answered by the chat assistant): public fields only.
  const faqs = (await listRows('faqs', true)).map((f) => ({
    id: f.id, category: f.category, link: f.link, sort: f.sort,
    question_en: f.question_en, question_fr: f.question_fr, question_ar: f.question_ar,
    answer_en: f.answer_en, answer_fr: f.answer_fr, answer_ar: f.answer_ar,
  }));
  // Videos of published productions (channel pages), in the order set in /admin.
  const productionIds = new Set(productions.map((p) => p.id));
  const production_videos = (await listRows('production_videos', true))
    .filter((v) => productionIds.has(v.production_id))
    .map((v) => ({
      id: v.id, production_id: v.production_id, slug: v.slug, video_url: v.video_url,
      thumbnail: v.thumbnail || youtubeThumb(v.video_url), duration: v.duration,
      published_at: v.published_at || String(v.created_at || '').slice(0, 10) || null, featured: v.featured, sort: v.sort,
      ...Object.fromEntries(tr('title', 'description').map((k) => [k, v[k] ?? ''])),
    }));
  return {
    settings, texts, services: services.map(withoutSeo), projects: projects.map(withoutSeo), clients, milestones, team, testimonials,
    productions: productions.map(withoutSeo), artists, posts: posts.map(postSummary), pages: pages.map(withoutSeo), jobs: jobs.map(withoutSeo), faqs, production_videos,
  };
}
