// @ts-check
/**
 * Long blog articles for wedding searches in Marrakech (docs/SEO-PLAN.md). One file per article, one search intent per
 * article. Inserted once by the DATA_MIGRATIONS entry 'blog_wedding_articles' (schema.js), only for free slugs.
 *
 * No wedding project, client, venue partner, price or figure is claimed, because none is published. The marriage rules
 * for foreigners are given in general terms and send the reader to the consulate. Recheck the 2027 dates over time.
 * Body markup: see frontend/src/lib/article.ts.
 */
import foreigners from './mariage-etrangers.js';
import images from './photo-video.js';
import organise from './organiser.js';
import venue from './lieu-budget.js';

/** @typedef {import('../seed-blog-seo.js').SeoPost} SeoPost */

/** @type {SeoPost[]} */
export default [foreigners, venue, images, organise];
