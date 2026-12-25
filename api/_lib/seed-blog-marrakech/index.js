// @ts-check
/**
 * Long blog articles for searches in Marrakech (docs/SEO-PLAN.md, section 3), one file per article and one search
 * intent per article. Inserted once by the DATA_MIGRATIONS entry 'blog_marrakech_articles' (schema.js), only for slugs
 * that are not taken yet: articles edited or deleted in /admin are never touched again.
 *
 * No Marrakech address, client, project, price or search volume is given here, because none is known.
 * Body markup: see frontend/src/lib/article.ts.
 */
import price from './prix-video.js';
import hotel from './video-hotel.js';
import filming from './tournage-drone.js';
import seminar from './seminaire.js';
import eventMedia from './evenement-photo-video.js';
import website from './site-web.js';
import localSeo from './seo-local.js';

/** @typedef {import('../seed-blog-seo.js').SeoPost} SeoPost */

/** @type {SeoPost[]} */
export default [localSeo, website, eventMedia, seminar, filming, hotel, price];
