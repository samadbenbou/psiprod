# SEO plan: PSIPROD in Moroccan search

What was added for search, how the pages are meant to rank, and what the team has to do next (Google
Business Profile, Search Console, backlinks). The website is trilingual: **French is the primary language for
Moroccan searches**, English targets international clients (foreign productions, Gulf and European brands),
Arabic (Modern Standard Arabic) targets Arabic-language searches in Morocco and the region.

> **Search volumes are not included on purpose.** The keywords below come from the agency's offer, Moroccan
> buyer language and competitor wording, not from measured data. Before investing in a cluster, check the
> volumes and the competition in **Google Ads → Keyword Planner** (location: Morocco, languages: French, Arabic,
> English) and, after a few weeks, in **Search Console → Performance**, which shows the queries that really
> bring impressions. Adjust titles and new articles from there.

## 1. What is in place

| Item | Where |
| --- | --- |
| 9 long-form articles (FR, EN, AR), inserted once by a data migration | `api/_lib/seed-blog-seo.js`, migration `blog_seo_articles_morocco` in `api/_lib/schema.js` |
| Cover images, 16:9 WebP, all under 100 KB | `frontend/public/media/blog/<slug>.webp` |
| Article renderer: headings, lists, numbered steps, **bold**, safe links, FAQ block, table of contents | `frontend/src/lib/article.ts`, `frontend/src/components/RichText.tsx`, `frontend/src/pages/Blog.tsx` |
| Server-rendered SEO head for every page: title, description, keywords, canonical, hreflang (en, fr, ar, x-default), Open Graph, Twitter, JSON-LD (`Organization`, `WebPage`, `BreadcrumbList`, `BlogPosting`) | `api/render.js` |
| `FAQPage` JSON-LD built from an article's "## FAQ" section | `api/render.js` (`faqOf`) |
| Articles in `/sitemap.xml` with hreflang alternates (all active, non-noindex posts) | `api/main.js` (unchanged, already the case) |
| AI writing help follows the same markup (link and FAQ rules) | `api/_lib/ai.js` (`fieldRules`, posts body) |
| Editor hint under the article body in /admin | `frontend/src/admin/resources.tsx` + `frontend/src/admin/i18n/content.json` |

Every article has its own `seo_title`, `seo_description` and `seo_keywords` per language (editable in
**/admin → Blog → article → SEO**). The author is "PSIPROD", so `BlogPosting.author` points to the organisation.

### About FAQ rich results

The `FAQPage` markup is valid and helps search engines and AI answer engines understand the questions an
article answers. Since 2023, Google only shows FAQ rich results for a small set of authoritative government and
health websites, so **do not expect FAQ snippets in Google results** for these pages. The questions still
target real long-tail searches and appear in the page itself.

## 2. Article markup (for editors)

The article body in /admin is plain text with a few conventions (the hint under the field says the same):

```
Intro paragraph that answers the search in 2–4 sentences.

## Section heading            → h2 (two or more add a table of contents)
### Sub-heading               → h3
- Bullet point                → bullet list
1. Step                       → numbered steps
**important words**           → bold
[descriptive anchor](/fr/services/branding)   → internal link (in-site navigation)
[source name](https://www.example.ma)         → external link (new tab, rel="noopener noreferrer")

## FAQ
### Question one?
Answer paragraph.
### Question two?
Answer paragraph.
```

- Internal links start with `/`. Use the article's own language prefix (`/fr/…`, `/en/…`, `/ar/…`); a path
  without a language (e.g. `/contact`) is sent to the reader's language.
- External links must be `https://`. Anything else (`http:`, `javascript:`, `//host`, …) is shown as plain text.
- The FAQ heading can also be "Questions fréquentes", "Frequently asked questions", "الأسئلة الشائعة" or
  "أسئلة شائعة". The FAQ ends at the next "## " heading. "Q:"/"R:"/"A:"/"س:"/"ج:" prefixes are also accepted.
- Old articles without these marks render exactly as before.

## 3. Keyword map

Intent: **T** transactional (wants a provider), **C** commercial investigation (compares, prepares a purchase),
**I** informational. One primary keyword per page and language; the article titles below avoid competing with the
service pages by targeting the "how / guide / choose" form of the query.

| Cluster | Page | Primary FR | Primary EN | Primary AR | Secondary / long tail (examples) | Intent |
| --- | --- | --- | --- | --- | --- | --- |
| Communication agency | Home `/fr` | agence de communication Casablanca | creative agency Casablanca | وكالة تواصل الدار البيضاء | agence 360 Casablanca, agence de publicité Casablanca, agence de communication Maroc | T |
| | `/fr/blog/agence-communication-casablanca` | comment choisir une agence de communication | how to choose a marketing agency | كيف تختار وكالة تواصل | brief agence, agence 360 ou spécialisée, questions à poser à une agence | C |
| Digital agency | `/fr/services/digital-marketing` | agence digitale Maroc | digital marketing agency Morocco | وكالة تسويق رقمي المغرب | agence marketing digital Casablanca, gestion réseaux sociaux, publicité Facebook Instagram Maroc | T |
| | `/fr/blog/referencement-seo-maroc` | référencement naturel Maroc | SEO Morocco | تحسين محركات البحث المغرب | agence SEO Casablanca, SEO local Casablanca, Google Business Profile, audit SEO | I/C |
| | `/fr/blog/community-management-maroc` | community management Maroc | social media management Morocco | إدارة مواقع التواصل الاجتماعي المغرب | agence réseaux sociaux Casablanca, TikTok entreprise, LinkedIn B2B, contenu en darija | I/C |
| Video production | `/fr/services/media-production` | production audiovisuelle Maroc | video production company Morocco | إنتاج سمعي بصري المغرب | société de production Casablanca, spot publicitaire, clip vidéo, captation événement | T |
| | `/fr/blog/film-institutionnel-maroc` | film institutionnel Maroc | corporate video Morocco | فيلم مؤسساتي المغرب | vidéo d'entreprise Casablanca, film corporate, durée film institutionnel | C |
| | `/en/blog/tournage-au-maroc` (EN first) | tournage au Maroc | filming in Morocco | التصوير في المغرب | Morocco film permit, production services Morocco, fixer, drone permit, Ouarzazate | C |
| Websites | `/fr/services/web-app-development` | création site web Maroc | website design Morocco | إنشاء موقع إلكتروني المغرب | agence web Casablanca, site e-commerce Maroc, application mobile Maroc | T |
| | `/fr/blog/creation-site-web-maroc` | création site web Maroc (prix, délais) | website development Morocco cost | مدة وتكلفة إنشاء موقع | site vitrine, site trilingue français arabe, cahier des charges | C |
| Branding | `/fr/services/branding` | agence branding Casablanca | branding agency Casablanca | وكالة هوية بصرية الدار البيضاء | création logo Maroc, charte graphique | T |
| | `/fr/blog/identite-visuelle-maroc` | identité visuelle Maroc | logo design Morocco | الهوية البصرية المغرب | dépôt de marque OMPIC, logo arabe français, protéger son logo | C/I |
| 3D & motion | `/fr/services/3d-design` | motion design Maroc | 3D animation Morocco | موشن ديزاين المغرب | animation 3D Casablanca, rendu 3D produit, visualisation stand | T |
| | `/fr/blog/motion-design-maroc` | vidéo explicative | explainer video | فيديو تفسيري | script vidéo explicative, animation 2D ou 3D, vidéo animée entreprise | C |
| Events & stands | `/fr/services/stands-events` | stand salon Casablanca | exhibition stand design Morocco | تصميم رواق معرض المغرب | conception de stand, stand modulaire, scénographie | T |
| | `/fr/blog/agence-evenementielle-casablanca` | agence événementielle Casablanca | event agency Casablanca | وكالة تنظيم الفعاليات الدار البيضاء | gala entreprise, rétroplanning salon, SIAM, GITEX Africa | C |
| UX/UI | `/fr/services/ux-ui-design` | design UX/UI Maroc | UX UI design agency Morocco | تصميم واجهات المستخدم المغرب | maquette application, refonte UX | T (no article yet) |

Full keyword lists per article and language are in each article's `seo_keywords` (seed file and /admin).

### Marrakech landing pages (December 2026)

Three pages, one per search intent, seeded by `api/_lib/seed-landing-pages.js` (migration `seo_landing_marrakech`) and then
edited in **/admin → Pages**. Do not clone them for every city: near-identical city pages are "doorway pages" for Google.

| Page (same slug in FR, EN, AR) | FR | EN | AR | Pages that rank today |
| --- | --- | --- | --- | --- |
| `/production-audiovisuelle-marrakech` | production audiovisuelle / vidéo Marrakech, société de production, vidéaste, film institutionnel, drone | media production Marrakech, video production company, videographer, filming in Marrakech | إنتاج سمعي بصري مراكش، شركة إنتاج فيديو | rawmedia.ma, adkeyprod.ma, h264films.com, directories (Clutch, Sortlist, Telecontact, Kerix) |
| `/agence-communication-marrakech` | agence de communication Marrakech, création site web Marrakech | creative / marketing agency, web design Marrakech | وكالة تواصل مراكش، إنشاء مواقع مراكش | seocom.ma, carre.agency, imago.ma, akna-digital.com |
| `/agence-evenementielle-marrakech` | agence événementielle, séminaire, stand salon Marrakech | event agency, exhibition stand Marrakech | تنظيم فعاليات مراكش | not analysed |

The pages mention the Marrakech office (opened in 2026, website history) without an address: add it in the text and in the
Google Business Profile once it is known. The strongest competitor differences are a Marrakech address, Google reviews and local
projects, which only the team can add.

### Marrakech articles (December 2026)

Seven long articles (about 1,300 to 1,500 words in French), FR/EN/AR, in `api/_lib/seed-blog-marrakech/`, inserted once by the
migration `blog_marrakech_articles` and then edited in **/admin → Blog**. One search intent each, chosen from the subjects
competitors cover. They appear on the blog only: on 2026-12-25 Samad asked for no Marrakech text elsewhere on the website, so
`ServiceDetail.tsx` leaves articles tagged "Marrakech" out of the guides of the service pages.

| Article | Main searches (FR) | Competitors seen on the subject |
| --- | --- | --- |
| `prix-video-professionnelle-marrakech` | prix vidéo professionnelle, tarif vidéaste Marrakech | rawmedia.ma |
| `video-hotel-riad-marrakech` | vidéo / photographe hôtel, riad, restaurant Marrakech | rawmedia.ma, thechihab.com, yahyasabraoui.ma |
| `tournage-drone-marrakech-autorisations` | tournage, autorisation, drone, fixer Marrakech | adkeyprod.ma, kaizerprod.com, rawmedia.ma |
| `organiser-seminaire-marrakech` | organiser un séminaire, team building Marrakech | rawmedia.ma |
| `photographe-videaste-evenement-marrakech` | photographe événementiel, aftermovie, captation, live streaming | rawmedia.ma, adkeyprod.ma |
| `creation-site-web-marrakech` | création site web, site riad / hôtel, agence web Marrakech | nooralto.com, proboostagency.com, cadencemaroc.com |
| `referencement-local-marrakech` | SEO local, agence SEO, Google Business Profile Marrakech | cleverix.ma, lahza.ma, marocseo.ma |

To check over time: drone rules (a 2025 draft decree was not in force in December 2026), and the dates of Ramadan and GITEX Africa
2027 in the seminar article.

### Wedding articles, Marrakech (December 2026)

Samad asked on 2026-12-25 to compete with the wedding agencies of Marrakech. Four articles FR/EN/AR in
`api/_lib/seed-blog-weddings/`, inserted once by the migration `blog_wedding_articles`. Blog only, like the other Marrakech
articles.

| Article | Main searches | Competitors seen on the subject |
| --- | --- | --- |
| `organiser-mariage-marrakech` | wedding planner, agence mariage, organisation mariage Marrakech | mariage-marrakech-maroc.com, maroc-sensations.com, weddingsmarrakech.com |
| `lieu-mariage-marrakech-riad-villa-agafay` | lieu / prix mariage Marrakech, mariage Agafay, wedding venues | mariage-marrakech-maroc.com, marrakechprivate.com |
| `photographe-videaste-mariage-marrakech` | photographe / vidéaste mariage Marrakech | thechihab.com, lesgarssympas.com, akariweddings.com |
| `mariage-etrangers-marrakech-formalites` | destination wedding, cérémonie symbolique, mariage mixte | amelie.wedding, weddings-design.com |

No wedding project, price or partner is claimed: none is published. The covers are drawings; replace them with PSIPROD's own
wedding photos when there are some (with the couple's agreement). The marriage rules are general and come from pages about
consular requirements (netherlandsworldwide.nl, demarchesmaroc.com): recheck them, and the 2027 religious dates, over time.

### How Google reads the pages

- `robots.txt` must keep `Allow: /api/site`: the pages get their text from that address. While it was blocked, Google saw
  "Page introuvable" on the nine articles added in December 2026.
- `api/render.js` also writes the text of each page in the HTML (`api/_lib/page-html.js`), for robots without JavaScript.
- Addresses of the former WordPress site (`/category/…`, `/author/…`, `/2025/01/07`, articles at the root) lead to the blog (301).

### Telling search engines about new pages

- `/sitemap.xml` gives the date of the last change of each page (`api/_lib/sitemap.js`): Google uses it to choose what to visit again.
- Pages added or changed in /admin, or by an update of the website, are sent to IndexNow (Bing and others). The key file
  `frontend/public/<key>.txt` must stay online. In the logs: "PSIPROD IndexNow".
- Google offers no way to do this for articles: its Indexing API is for job offers and live videos only. "Demander une indexation" in
  Search Console is manual and optional.
- `google5967d3131433f84f.html`, `google16ba5b70178d4a2b.html` (one per Google account) and `BingSiteAuth.xml` prove that the site is ours. Do not delete them.

## 4. The nine articles

| # | Slug (shared by FR/EN/AR) | FR title | Primary keyword FR | Service | Published |
| --- | --- | --- | --- | --- | --- |
| 1 | `agence-communication-casablanca` ★ | Agence de communication à Casablanca : comment bien choisir | agence de communication Casablanca | Digital marketing | 2026-12-16 |
| 2 | `creation-site-web-maroc` ★ | Création de site web au Maroc : étapes, délais et budget | création site web Maroc | Web & app development | 2026-12-09 |
| 3 | `film-institutionnel-maroc` ★ | Film institutionnel au Maroc : réussir votre vidéo d'entreprise | film institutionnel Maroc | Media production | 2026-12-02 |
| 4 | `referencement-seo-maroc` | Référencement naturel au Maroc : le guide SEO pour entreprises | référencement naturel Maroc | Digital marketing | 2026-11-25 |
| 5 | `identite-visuelle-maroc` | Identité visuelle et logo au Maroc : du brief au dépôt OMPIC | identité visuelle Maroc | Branding | 2026-11-18 |
| 6 | `community-management-maroc` | Community management au Maroc : Instagram, TikTok et LinkedIn | community management Maroc | Digital marketing | 2026-11-11 |
| 7 | `tournage-au-maroc` | Tournage au Maroc : le guide pour les productions étrangères | tournage au Maroc (EN: filming in Morocco) | Media production | 2026-11-04 |
| 8 | `motion-design-maroc` | Motion design et 3D : réussir votre vidéo explicative | motion design Maroc | 3D design | 2026-10-28 |
| 9 | `agence-evenementielle-casablanca` | Agence événementielle à Casablanca : stands, salons et galas | agence événementielle Casablanca | Stands & events | 2026-10-21 |

★ featured (the blog page shows the most recent featured article as its hero; the home page shows the three
latest articles).

Each article: French 1,100–1,330 words (EN and AR adapted, not word-for-word), an intro that answers the search
at once, "## " sections, lists, a checklist or numbered steps, a "## FAQ" of 4–5 questions, a call to action
to `/contact` and the related service, 4–7 internal links and 1–3 external links to official or reference
sources (CNDP, CCM, OMPIC, WIPO, Google Search Central, web.dev, W3C WAI). No statistics, prices, client results
or quotes were invented; the projects cited are the agency's own portfolio pages.

**Backlog for later articles** (validate demand first): UX/UI design (the only service without an article),
mobile app development in Morocco, product photography in Casablanca, music video production (PSI Records),
corporate podcasts, Google Ads in Morocco, drone filming, Ramadan campaign planning.

## 5. Internal linking map

```
Home ──► services ──► service pages ◄── articles (CTA + in-text links)
                                     ◄── /contact (every article ends with a contact CTA)
```

| Article | Links to |
| --- | --- |
| agence-communication-casablanca | services: branding, web-app-development, media-production, digital-marketing · works: oxima-digital-academy-branding · blog: creation-site-web-maroc · contact |
| creation-site-web-maroc | services: ux-ui-design, web-app-development · works: ecohabitat-lux-website, hvac-expert-website · blog: referencement-seo-maroc · contact |
| film-institutionnel-maroc | services: media-production · works: auto-hall-video-series, efca-school-film · blog: motion-design-maroc, tournage-au-maroc · team (CCM card) · contact |
| tournage-au-maroc | services: media-production · works: efca-school-film · blog: film-institutionnel-maroc · team · contact |
| identite-visuelle-maroc | services: branding · works: proway-branding-guidelines, oxima-digital-academy-branding, ecohabitat-lux-brand-identity · blog: community-management-maroc · contact |
| motion-design-maroc | services: 3d-design · works: cagor-generation-green, skoda-animated-spot, petrostar-3d-stand · blog: film-institutionnel-maroc, identite-visuelle-maroc · contact |
| referencement-seo-maroc | services: digital-marketing, web-app-development · blog: creation-site-web-maroc · contact |
| community-management-maroc | services: digital-marketing, media-production · works: proway-branding-guidelines · blog: identite-visuelle-maroc · contact |
| agence-evenementielle-casablanca | services: stands-events, 3d-design · works: petrostar-3d-stand, fairouz-exhibition-stand, green-eyes-awards-2023 · blog: common-event-mistakes-to-avoid · contact |

Still to do (manual, in /admin):

- **Service pages → articles.** Service pages do not list related articles yet. Add one sentence with a link
  in each service body (e.g. on Branding: "Lire notre guide [identité visuelle au Maroc](/fr/blog/identite-visuelle-maroc)"),
  or add a "related articles" block to the service page later (posts already carry `service_id`).
- **Older posts → new posts.** The three short event posts can link to `agence-evenementielle-casablanca`.
- Use descriptive anchors ("création de site web au Maroc"), never "cliquez ici"; vary them naturally.

## 6. On-page checklist for every new article

- [ ] One search intent, one primary keyword per language, checked in Keyword Planner / Search Console
- [ ] Slug in French, short, no accents or stop words; the same slug for the three languages
- [ ] Title ≤ 65 characters; SEO title ≤ 60 (ends with "| PSIPROD" when it fits); meta description 140–158
- [ ] The first paragraph answers the question; the primary keyword appears naturally in the title, intro and one "## " heading
- [ ] "## " sections, lists, a checklist or steps; short paragraphs
- [ ] 3–7 internal links (service page, a related project, a related article, contact), 1–3 external links to official sources
- [ ] "## FAQ" with 3–5 real questions (from Search Console queries, client calls, "People also ask")
- [ ] Call to action to `/contact` and to the service
- [ ] Cover 1600×900 WebP under 250 KB, no text burned into the image, an image you own or hold a licence for
- [ ] 2–3 featured articles at most; tags shared by the three languages
- [ ] Arabic written for Arabic readers (not a literal translation), English adapted for international clients
- [ ] No invented numbers, prices, clients or quotes; cite sources
- [ ] After publishing: open the page, check the preview, ask for indexing in Search Console (URL inspection)
- [ ] Review the article every 6–12 months (rules, dates, links)

## 7. Suggested default meta texts

> December 2026: the services now have Google texts (`SERVICE_SEO` in `api/_lib/seed-landing-pages.js`, empty fields only), so the
> service table below is kept for reference.

Not changed in the database on purpose: the current texts are acceptable and may already be edited by the team.
To apply, paste them in **/admin → SEO** (meta texts) and **/admin → Services → service → SEO**. Lengths are
counted in characters.

**Home** (`meta.home.title` / `meta.home.description`; the home title is used as is, without a suffix)

| | Title | Description |
| --- | --- | --- |
| FR | Agence de communication & production à Casablanca \| PSIPROD (59) | Agence de communication à Casablanca depuis 2018 : branding, création de sites web, production audiovisuelle, stands, 3D et marketing digital au Maroc. (151) |
| EN | Creative & Video Production Agency in Casablanca \| PSIPROD (58) | Creative agency in Casablanca since 2018: branding, website design, video production, exhibition stands, 3D and digital marketing across Morocco. (145) |
| AR | PSIPROD \| وكالة تواصل وإنتاج سمعي بصري في الدار البيضاء (55) | وكالة تواصل في الدار البيضاء منذ 2018: الهوية البصرية، وإنشاء المواقع، والإنتاج السمعي البصري، والأروقة، والتصميم ثلاثي الأبعاد، والتسويق الرقمي في المغرب. (155) |

The current home description (about 170 characters) is cut by Google; the suggestion above fits.

**Services overview** (`meta.services.description` only; keep `meta.services.title` short, it is also the breadcrumb name)

| | Description |
| --- | --- |
| FR | Branding, création de site web, production audiovisuelle, stands, 3D et marketing digital : les services de PSIPROD, agence digitale au Maroc. (142) |
| EN | Branding, website design, video production, exhibition stands, 3D and digital marketing: the services of PSIPROD, a digital agency in Morocco. (142) |
| AR | الهوية البصرية، وإنشاء المواقع، والإنتاج السمعي البصري، والأروقة، والتصميم ثلاثي الأبعاد، والتسويق الرقمي: خدمات PSIPROD، وكالة رقمية في المغرب. (144) |

**Service pages** (SEO title / SEO description of the service)

| Service | Lang | SEO title | SEO description |
| --- | --- | --- | --- |
| digital-marketing | FR | Agence digitale au Maroc : SEO, social media, Ads \| PSIPROD (59) | Agence digitale au Maroc : référencement SEO, community management, publicité Google et Meta, contenus et reporting mensuel, en français, arabe et anglais. (155) |
| | EN | Digital Marketing Agency Morocco: SEO, Social, Ads \| PSIPROD (60) | Digital marketing agency in Morocco: SEO, social media management, Google and Meta ads, content and monthly reporting, in French, Arabic and English. (149) |
| | AR | وكالة تسويق رقمي في المغرب: سيو وتواصل وإعلانات \| PSIPROD (57) | وكالة تسويق رقمي في المغرب: تحسين محركات البحث، وإدارة مواقع التواصل، وإعلانات Google وMeta، والمحتوى، وتقارير شهرية بالعربية والفرنسية والإنجليزية. (148) |
| media-production | FR | Production audiovisuelle au Maroc : films & vidéos \| PSIPROD (60) | Production audiovisuelle au Maroc : films institutionnels, spots, clips, captation d'événements et production exécutive pour tournages étrangers. Casablanca. (157) |
| | EN | Video Production Company in Morocco: Films & Ads \| PSIPROD (58) | Video production in Morocco: corporate films, commercials, music videos, event coverage and production services for foreign shoots. Based in Casablanca. (152) |
| | AR | إنتاج سمعي بصري في المغرب: أفلام وفيديوهات \| PSIPROD (52) | إنتاج سمعي بصري في المغرب: أفلام مؤسساتية، وإعلانات، وفيديو كليب، وتغطية الفعاليات، وخدمات الإنتاج للتصوير الأجنبي، انطلاقاً من الدار البيضاء. (142) |
| web-app-development | FR | Création de site web au Maroc & applications \| PSIPROD (54) | Création de site web au Maroc : sites vitrines, e-commerce et applications sur mesure, rapides, trilingues et optimisés pour Google. Agence à Casablanca. (153) |
| | EN | Website & App Development in Morocco \| PSIPROD (46) | Website and app development in Morocco: business sites, e-commerce and custom apps that are fast, multilingual and built for Google. Casablanca agency. (151) |
| | AR | إنشاء المواقع والتطبيقات في المغرب \| PSIPROD (44) | إنشاء المواقع الإلكترونية في المغرب: مواقع تعريفية، ومتاجر إلكترونية، وتطبيقات حسب الطلب، سريعة ومتعددة اللغات ومهيأة لمحركات البحث. وكالة بالدار البيضاء. (154) |

Only promise what the agency delivers (check each service line with the team before pasting).

## 8. Measurement

**Set up once** (in **/admin → Marketing tools**, `/admin/marketing`):

1. **Google Search Console**: add a *URL prefix* property for the live domain, choose the *HTML tag* method and
   paste only the code from `content="…"` in the *Google Search Console* field. Save, then click *Verify* in
   Search Console.
2. In Search Console, **Sitemaps → add `sitemap.xml`** (the full URL is `https://<domain>/sitemap.xml`). It lists
   every page and article in the three languages with hreflang alternates.
3. **Google Analytics 4**: create a GA4 property and web data stream, paste the Measurement ID (`G-…`) in the
   *Google Analytics 4* field. Link GA4 and Search Console (GA4 → Admin → Product links).
4. **/admin → SEO** (`/admin/seo`) lists pages with missing or too-long titles and descriptions and warns while
   Search Console or analytics are not set.

**Watch every month**

| What | Where | Why |
| --- | --- | --- |
| Impressions, clicks, average position per article | Search Console → Performance → Pages (filter `/blog/`) | Is the article found, and for which queries? |
| Queries per language | Performance → filter page contains `/fr/`, `/en/`, `/ar/` | Which language brings demand; rewrite titles with the queries that really appear |
| Pages indexed / not indexed | Search Console → Pages | Catch noindex, duplicates, crawl issues |
| Core Web Vitals | Search Console → Core Web Vitals | Speed on mobile |
| Landing pages → contact requests | GA4 → Reports → Engagement → Landing page (and your contact/lead events if configured) | Which articles bring enquiries, not only visits |

Rules of thumb: wait 6–12 weeks before judging a new article; when an article has impressions but a low click
rate, improve its SEO title and description; when it ranks on page 2, strengthen it (content, internal links
from service pages, a backlink).

## 9. Google Business Profile (Casablanca)

For "agence … Casablanca" searches, the map results often come before the websites. In
[Google Business Profile](https://www.google.com/business/):

- Claim or create **PSIPROD** with the exact name, address and phone shown on the website (Contact page:
  46, Bd Zerktouni, Casablanca). The same name, address and phone everywhere (site, directories, social pages).
- **One primary category** that matches the main activity (for example *Advertising agency* or *Marketing
  agency*), then secondary categories such as *Video production service* or *Graphic designer*, only if accurate.
- Website link to the French home page (`/fr`), opening hours, the services list (one entry per service, with a
  short description), and real photos: office, team at work, shoots, stands built (with client agreement).
- Publish a Google post when an article or a project goes live (link to the page).
- **Reviews**: after each delivered project, send the client the review link. Never offer anything in exchange
  and never write reviews for yourself (against Google policy). Reply to every review, in the reviewer's language.
- Keep the profile in step with the site when the address, phone or hours change.

## 10. Backlink plan

Backlinks are links **from other websites** to psiprod pages. They cannot be created inside this code base:
they are earned by being listed, cited or published elsewhere. A few relevant, real links beat many weak ones.
Never buy links or use link networks, mass directory submissions or automated comments: they break Google's spam
policies and can cost rankings.

| Source | Action | Link to |
| --- | --- | --- |
| Google Business Profile, LinkedIn company page, YouTube, Instagram, Facebook, Vimeo | Complete every profile, website field filled in | Home |
| Behance and Dribbble | Publish the main case studies (branding, UI, 3D) with a link back to the project page | `/fr/works/<slug>` |
| Moroccan business directories | List the agency on established, moderated directories (for example Telecontact or Kerix); check the quality of each before signing up | Home or Contact |
| Professional bodies and chambers | If eligible: member directories of chambers of commerce (CFCIM, AmCham Morocco), the Moroccan association of communication agencies (AACM) | Home |
| Film and production directories | Make sure PSIPROD appears in production-company lists relevant to its CCM credential, and in international production directories used by foreign crews (for example KFTV or The Location Guide) | `/en/blog/tournage-au-maroc`, media-production service |
| Clients' websites | With the client's agreement, a credit in the footer of websites built ("Site réalisé par PSIPROD") or in the credits of videos posted on YouTube | Service page |
| Partners and events | Event organisers, venues, award ceremonies and suppliers often have partner pages: ask to be listed with a link (e.g. events delivered) | Project page |
| Press | Pitch real stories to Moroccan business and marketing media (a launch, a notable project, a guide with useful advice); offer the article's checklist as expert content | Article or project page |
| Guest articles and talks | Write for partner blogs, schools and industry newsletters; speak at school or industry events whose pages list speakers | Related article |

Track new links in Search Console → Links (top linking sites). Aim for steady, relevant links over time.

## 11. Cover images and credits

Licensed stock photo sources (Openverse, Wikimedia Commons, Unsplash) could not be reached from the build
environment, so **no third-party photo was used**. Every cover is a 16:9 crop of PSIPROD's own project media
already published on the website (ImageMagick, WebP quality 80):

| Cover | Source image (PSIPROD project) | Size |
| --- | --- | --- |
| `media/blog/agence-communication-casablanca.webp` | `media/works/oxima-billboard.webp` (Oxima billboard) | 1600×900 |
| `media/blog/creation-site-web-maroc.webp` | `media/works/ecohabitat-website.webp` (EcoHabitat website) | 1285×722 |
| `media/blog/film-institutionnel-maroc.webp` | `media/works/autohall-interview.webp` (Auto Hall video series) | 1285×722 |
| `media/blog/tournage-au-maroc.webp` | `media/works/efca-aerial.webp` (EFCA school film, drone shot) | 1394×784 |
| `media/blog/identite-visuelle-maroc.webp` | `media/works/proway-cover.webp` (Proway brand guidelines) | 1600×900 |
| `media/blog/motion-design-maroc.webp` | `media/works/skoda-animation.webp` (Skoda animated spot) | 1169×657 |
| `media/blog/referencement-seo-maroc.webp` | `media/works/hvac-website.webp` (HVAC Expert website) | 1169×657 |
| `media/blog/community-management-maroc.webp` | `media/works/proway-social.webp` (Proway social templates) | 1600×900 |
| `media/blog/agence-evenementielle-casablanca.webp` | `media/works/petrostar-stand-2.webp` (Petrostar stand) | 1600×900 |

Sources smaller than 1600 px wide were not upscaled. Suggested improvements: replace the `tournage-au-maroc`
cover (its drone frame carries the film's title text) with a clean frame from PSIPROD's own footage or a
licensed photo of a Moroccan location, and use behind-the-scenes photos from real shoots when available. Any
photo added later must be owned by PSIPROD or used under a licence that allows commercial use; note its
author and licence in this table.

## 12. Limits and notes

- The migration adds the articles **once**, only for slugs that do not exist yet. Editing or deleting them in
  /admin is safe: they are never re-created.
- Tags are one field shared by the three languages (French words are used, as on the existing posts).
- The Hostinger/PHP back end (`backend/`) does not run `api/_lib/schema.js`: on that hosting the articles must
  be added in /admin, and its own page renderer does not emit the `FAQPage` markup. The front-end article
  renderer (links, FAQ block, table of contents) works on both.
- Dates were set over the last weeks so the blog shows a regular publishing rhythm; publish new articles at a
  steady pace rather than in bursts.

## Companies, Morocco and international (December 2026)

Goal: requests for quotes from companies in Casablanca, Rabat, the rest of Morocco and abroad.

| Article | Main search |
| --- | --- |
| `/blog/video-entreprise-casablanca` | production vidéo Casablanca, vidéo d'entreprise |
| `/blog/photographe-entreprise-casablanca` | photographe corporate Casablanca |
| `/blog/stand-exposition-casablanca` | stand exposition Casablanca, exhibition stand Morocco |
| `/blog/agence-communication-rabat` | agence de communication Rabat (no Rabat office is claimed) |
| `/blog/agence-creative-maroc-entreprises-etrangeres` | creative agency Morocco, externaliser au Maroc |

- Texts: `api/_lib/seed-blog-companies/`. The three first articles were lengthened (`seed-blog-longer.js`).
- Titles, descriptions and main headings (H1) of the main pages: `api/_lib/seed-page-seo.js`, applied only where the shipped text was unchanged.
- Headings: one H1 per page, no heading text written twice, H2 for the sections and for the cards of the Works and Blog lists, no heading in the footer.
- Every article ends with a quote box (contact form and WhatsApp).
- No measured search volumes: check Search Console after two to three weeks and adjust titles from real searches.
