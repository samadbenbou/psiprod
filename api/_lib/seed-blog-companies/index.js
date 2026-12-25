// @ts-check
/**
 * Long blog articles for companies looking for a supplier: Casablanca, Rabat, and companies outside Morocco
 * (docs/SEO-PLAN.md). One file per article, one search intent per article. Inserted once by the DATA_MIGRATIONS entry
 * 'blog_company_articles' (schema.js), only for slugs that are not taken yet.
 *
 * Only clients, projects and places already published on the website are named. No price, figure or Rabat office is
 * claimed, because none is known. Body markup: see frontend/src/lib/article.ts.
 */
import abroad from './entreprises-etrangeres.js';
import photo from './photographe-entreprise.js';
import rabat from './communication-rabat.js';
import stand from './stand-exposition.js';
import video from './video-entreprise.js';

/** @typedef {import('../seed-blog-seo.js').SeoPost} SeoPost */

/** @type {SeoPost[]} */
export default [rabat, photo, stand, video, abroad];
