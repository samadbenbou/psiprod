// @ts-check
/**
 * Searches PSIPROD wants to be found for, given to the AI when it writes meta titles, descriptions and keywords.
 * Chosen from the services offered and the wording of pages that rank, not from measured volumes. Pages: docs/SEO-PLAN.md.
 */
const TOPICS = /** @type {Record<string, { topics: string[], places: string }>} */ ({
  fr: {
    topics: ['production audiovisuelle', 'agence de production vidéo', 'société de production', 'vidéaste', 'film institutionnel', 'vidéo événementielle', 'tournage drone', 'agence de communication', 'création site web', 'agence événementielle', 'stand salon', 'photographe événementiel', 'aftermovie', 'live streaming', 'photographe hôtel', 'fixer', 'organisation séminaire', 'agence SEO', 'référencement local'],
    places: 'Marrakech, Casablanca, Maroc',
  },
  en: {
    topics: ['media production', 'video production company', 'videographer', 'corporate video', 'filming', 'event agency', 'creative agency', 'event photographer', 'live streaming', 'hotel photographer', 'film fixer', 'corporate seminar', 'web design', 'local SEO'],
    places: 'Marrakech, Casablanca, Morocco',
  },
  ar: {
    topics: ['إنتاج سمعي بصري', 'شركة إنتاج فيديو', 'تصوير فيديو', 'تصوير فعاليات', 'وكالة تواصل', 'إنشاء مواقع', 'تنظيم فعاليات', 'بث مباشر', 'تصوير فنادق', 'تنظيم ندوة', 'تحسين محركات البحث'],
    places: 'مراكش، الدار البيضاء، المغرب',
  },
});

/** The instruction for one language. */
export function targetKeywords(/** @type {string} */ lang) {
  const k = TOPICS[lang] || TOPICS.en;
  return [
    `Searches the agency wants to rank for: ${k.topics.join(lang === 'ar' ? '، ' : ', ')} + a place (${k.places}).`,
    'If one of them truly matches this page, use it as the main keyword, once in the title and once in the description; a few more may go in the keywords. If none matches, ignore the list.',
    'The agency is based in Casablanca and works all over Morocco. Never state an office, address, client, project or price in Marrakech that is not in the item, and keep the place of a project as given.',
  ].join('\n');
}
