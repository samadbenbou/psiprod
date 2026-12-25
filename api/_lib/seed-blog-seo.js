// @ts-check
/**
 * Blog articles written for search in Morocco (French first, plus English and Arabic), see docs/SEO-PLAN.md.
 * Inserted once by the DATA_MIGRATIONS entry 'blog_seo_articles_morocco' (schema.js), only for slugs that are
 * not taken yet: articles edited or deleted in /admin are never touched again.
 *
 * Body markup: see frontend/src/lib/article.ts ("## " headings, "- " bullets, "1. " steps, **bold**,
 * [text](/fr/…) internal links, [text](https://…) external links, "## FAQ" + "### Question" lines).
 * service: slug of the service (category) the article belongs to; tags are shared by the three languages.
 */

/** @typedef {{ title: string, excerpt: string, seo_title: string, seo_description: string, seo_keywords: string, body: string }} SeoPostText */
/**
 * @typedef {{ slug: string, service: string, cover: string, published_at: string, author: string, featured: boolean, tags: string,
 *   fr: SeoPostText, en: SeoPostText, ar: SeoPostText }} SeoPost
 */

/** @type {SeoPost[]} */
export default [
  /* ------------------------------------------------------------------ 1. agence de communication Casablanca (pillar) */
  {
    slug: 'agence-communication-casablanca',
    service: 'digital-marketing',
    cover: '/media/blog/agence-communication-casablanca.webp',
    published_at: '2026-12-16',
    author: 'PSIPROD',
    featured: true,
    tags: 'Agence de communication, Casablanca, Communication 360, Branding, Marketing digital',
    fr: {
      title: "Agence de communication à Casablanca : comment bien choisir",
      excerpt: "Agence 360 ou spécialisée, critères de choix, questions à poser et signaux d'alerte : la méthode pour choisir votre agence de communication à Casablanca.",
      seo_title: "Agence de communication Casablanca : bien choisir | PSIPROD",
      seo_description: "Agence 360 ou spécialisée ? Critères, questions à poser et pièges à éviter pour choisir votre agence de communication à Casablanca. Envoyez votre brief.",
      seo_keywords: "agence de communication Casablanca, agence de communication Maroc, agence 360 Casablanca, agence de publicité Casablanca, agence de communication digitale, comment choisir une agence de communication, brief agence",
      body: `Choisir une agence de communication à Casablanca, c'est choisir un partenaire qui va parler au nom de votre entreprise. La bonne agence n'est ni forcément la plus grande ni la moins chère : c'est celle qui comprend votre objectif, montre des réalisations comparables à votre besoin, présente l'équipe qui travaillera réellement sur votre projet et s'engage par écrit sur les livrables, les délais et la propriété des fichiers. Voici une méthode simple pour comparer les agences, les questions à poser et les signaux qui doivent vous alerter.

## Agence 360 ou agence spécialisée : que vous faut-il vraiment ?

Une agence 360 réunit sous un même toit la stratégie, la création graphique, la production vidéo, le digital et souvent l'événementiel. Son intérêt principal est la cohérence : le même message et la même identité se retrouvent sur votre site, vos réseaux sociaux, vos stands et vos supports imprimés, sans que vous ayez à coordonner cinq prestataires différents.

Une agence spécialisée (studio de design, société de production, agence SEO…) va plus loin sur un seul métier. Elle convient lorsque le besoin est précis et ponctuel : un film institutionnel, un site e-commerce, une campagne d'affichage.

Pour trancher, posez-vous une seule question : **qui va garantir la cohérence de votre communication sur douze mois ?** Si vous n'avez pas de responsable communication en interne, une agence 360 qui coordonne l'ensemble vous fera gagner un temps précieux. Si votre équipe marketing pilote déjà la stratégie, des experts par métier peuvent suffire.

## Ce qu'une agence de communication fait concrètement

Derrière l'expression « agence de communication », les périmètres varient beaucoup d'un prestataire à l'autre. Avant de comparer des devis, vérifiez quels métiers sont réellement assurés en interne :

- La stratégie de marque et la [création d'identité visuelle et de logo](/fr/services/branding)
- La [création de sites web et d'applications](/fr/services/web-app-development), avec le design UX/UI
- La [production audiovisuelle](/fr/services/media-production) : films institutionnels, spots, interviews, photographie
- Le [marketing digital](/fr/services/digital-marketing) : réseaux sociaux, publicité en ligne, référencement
- Les stands et événements, les visuels et animations 3D

Un prestataire qui sous-traite la majorité de ces métiers n'est pas forcément un mauvais choix, mais vous devez le savoir dès le départ : les délais, la maîtrise de la qualité et la confidentialité de vos informations en dépendent.

## 7 critères pour choisir votre agence à Casablanca

1. **Des réalisations comparables.** Demandez des projets proches du vôtre par la taille, le secteur ou le canal, pas seulement les plus spectaculaires. Un portfolio public avec des cas détaillés est un bon signe.
2. **L'équipe réelle.** Qui sera votre interlocuteur au quotidien ? Qui conçoit, qui produit, qui valide ? Rencontrez au moins le chef de projet et le directeur artistique.
3. **Une méthode claire.** Une agence sérieuse explique ses étapes (brief, recommandation, création, validations, production, livraison) et le nombre d'allers-retours prévus.
4. **La maîtrise des langues.** Au Maroc, une campagne se joue souvent en français, en arabe et en darija, parfois en anglais. Vérifiez que l'agence rédige et met en page correctement l'arabe, y compris de droite à gauche.
5. **La capacité de production.** Pour la vidéo, la photo ou l'événementiel, demandez si le matériel et les équipes sont internes et si l'agence dispose des autorisations nécessaires pour tourner.
6. **La transparence contractuelle.** Devis détaillé par livrable, calendrier, conditions de paiement, facture conforme (avec ICE) et, surtout, cession des droits et remise des fichiers sources.
7. **La mesure des résultats.** Quels indicateurs seront suivis (demandes de devis, appels, visites, abonnés qualifiés) et à quelle fréquence recevrez-vous un reporting ?

## Les questions à poser lors du premier rendez-vous

- Quel projet similaire avez-vous mené, et quel était le problème de départ ?
- Qui, dans votre équipe, travaillera sur notre compte ?
- Combien de propositions créatives et de séries de corrections sont incluses ?
- Que se passe-t-il si nous devons décaler une date de tournage ou de lancement ?
- Les fichiers sources (logo, maquettes, rushes, code) nous seront-ils remis ?
- Comment mesurerez-vous l'efficacité de la campagne ?

La précision des réponses compte plus que leur contenu. Une agence qui reste vague sur ces points le restera pendant le projet.

## Rédiger un brief qui fait gagner du temps

Le meilleur moyen d'obtenir des propositions comparables est d'envoyer le même brief à chaque agence consultée. Une ou deux pages suffisent :

- Votre entreprise, votre offre et ce qui vous distingue
- L'objectif précis : notoriété, prospects, recrutement, lancement de produit…
- Les cibles prioritaires, leurs langues et leurs canaux
- Les livrables attendus et les contraintes (charte existante, dates clés, salon, Ramadan)
- Une fourchette de budget, même large, pour que les recommandations restent réalistes
- Le nom de la personne qui valide côté entreprise

Annoncer une enveloppe n'affaiblit pas votre position de négociation : cela évite surtout de recevoir des propositions impossibles à financer.

## Les signaux d'alerte

- Un devis forfaitaire sans détail des livrables ni du nombre de corrections
- Des « exemples » qui ressemblent à des modèles achetés en ligne
- Aucune clause sur la propriété des créations et des fichiers
- Des résultats garantis à l'avance : un nombre d'abonnés, une première position sur Google
- Un interlocuteur commercial qui disparaît une fois le contrat signé

## Le contexte marocain : langues, calendrier et relation client

Travailler avec une agence installée à Casablanca présente des avantages concrets : réunions en présentiel, repérages rapides, connaissance des usages locaux. Les entreprises marocaines communiquent rarement dans une seule langue : la publicité grand public mélange volontiers darija et français, tandis que la communication institutionnelle reste surtout en français et en arabe. Le calendrier pèse aussi : Ramadan, les fêtes religieuses et l'été modifient les audiences comme les délais de production.

Enfin, si votre campagne collecte des données (formulaire, concours, inscription à un événement), votre agence doit connaître les obligations de la loi 09-08 relative à la protection des données personnelles, dont le respect est contrôlé par la [CNDP](https://www.cndp.ma).

## Comment nous travaillons chez PSIPROD

Fondée en 2018 à Casablanca, PSIPROD réunit en interne la direction artistique, le design, le développement, la production vidéo, la 3D et le marketing. Une même équipe peut ainsi créer une identité et la déployer en affichage et en digital, comme pour [Oxima Digital Academy](/fr/works/oxima-digital-academy-branding), la faire vivre sur scène, comme lors des Green Eyes Awards à Khouribga, ou en vidéo, avec la série tournée pour Auto Hall à Béni Mellal.

Chaque projet démarre par un brief, une recommandation écrite et un planning partagé, avec un chef de projet unique côté agence. Vous voulez comparer notre approche à celle d'autres agences ? [Envoyez-nous votre brief](/fr/contact) : nous revenons vers vous avec des questions précises avant toute proposition. Pour aller plus loin, lisez aussi notre guide sur la [création de site web au Maroc](/fr/blog/creation-site-web-maroc).

## FAQ

### Quelle différence entre une agence de communication et une agence de publicité ?
L'agence de publicité se concentre sur la conception de campagnes et l'achat d'espaces (affichage, télévision, digital). L'agence de communication couvre un champ plus large : identité de marque, contenus, événements, relations avec les publics, digital. Beaucoup d'agences marocaines combinent aujourd'hui les deux.

### Combien coûte une agence de communication à Casablanca ?
Il n'existe pas de tarif standard : le budget dépend des livrables, du nombre de langues, des jours de production et de la durée de l'accompagnement. Demandez un devis détaillé par livrable pour comparer les agences sur une base identique.

### Faut-il s'engager sur un contrat annuel ?
Pas nécessairement. Un premier projet ponctuel (une identité, un site, une vidéo) permet de tester la relation. Un accompagnement mensuel devient pertinent quand vous avez besoin d'une présence régulière, par exemple sur les réseaux sociaux.

### Une agence de Casablanca peut-elle travailler pour une entreprise à Rabat, Marrakech ou Tanger ?
Oui. Les échanges se font en visioconférence et les équipes se déplacent pour les tournages, les repérages, les montages de stands et les événements partout au Maroc.`,
    },
    en: {
      title: "Communication agency in Casablanca: how to choose the right one",
      excerpt: "Full-service or specialist, selection criteria, questions to ask and red flags: a practical method to choose a communication agency in Casablanca.",
      seo_title: "Communication Agency in Casablanca: How to Choose | PSIPROD",
      seo_description: "Full-service or specialist? Criteria, questions to ask and red flags to choose the right communication agency in Casablanca. Send us your brief today.",
      seo_keywords: "communication agency Casablanca, creative agency Morocco, advertising agency Casablanca, 360 marketing agency Morocco, digital agency Casablanca, how to choose a marketing agency, agency brief",
      body: `Choosing a communication agency in Casablanca means choosing a partner who will speak on behalf of your company. The right agency is not necessarily the biggest or the cheapest. It is the one that understands your goal, shows work comparable to your project, introduces the people who will actually do the work and commits in writing to deliverables, deadlines and file ownership. Here is a simple method to compare agencies, the questions worth asking and the warning signs to watch for.

## Full-service or specialist agency?

A full-service (360) agency brings strategy, graphic design, video production, digital and often events under one roof. Its main advantage is consistency: the same message and the same identity appear on your website, social media, exhibition stands and printed material, without you having to coordinate five suppliers.

A specialist agency (design studio, production company, SEO agency) goes deeper into a single discipline. It is the right choice when the need is precise and one-off: a corporate film, an e-commerce website, a billboard campaign.

To decide, ask yourself one question: **who will keep your communication consistent over the next twelve months?** If you have no communication manager in-house, a full-service agency that coordinates everything will save you a lot of time. If your marketing team already drives the strategy, discipline experts may be enough.

## What a communication agency actually does

"Communication agency" covers very different scopes from one supplier to another. Before comparing quotes, check which disciplines are really handled in-house:

- Brand strategy and [visual identity and logo design](/en/services/branding)
- [Website and app development](/en/services/web-app-development), with UX/UI design
- [Media production](/en/services/media-production): corporate films, commercials, interviews, photography
- [Digital marketing](/en/services/digital-marketing): social media, paid advertising, search engine optimisation
- Stands and events, 3D visuals and animation

An agency that subcontracts most of these is not automatically a bad choice, but you should know it from day one: lead times, quality control and confidentiality all depend on it.

## 7 criteria to choose your agency in Casablanca

1. **Comparable work.** Ask for projects close to yours in size, sector or channel, not just the most spectacular ones. A public portfolio with detailed case studies is a good sign.
2. **The real team.** Who will be your day-to-day contact? Who designs, who produces, who approves? Meet at least the project manager and the art director.
3. **A clear process.** A serious agency explains its steps (brief, recommendation, creation, approvals, production, delivery) and how many rounds of changes are included.
4. **Language skills.** In Morocco, campaigns often run in French, Arabic and Darija, sometimes English. Check that the agency writes and typesets Arabic properly, right to left.
5. **Production capacity.** For video, photography or events, ask whether equipment and crews are in-house and whether the agency holds the authorisations required to film.
6. **Contract transparency.** A quote itemised by deliverable, a schedule, payment terms, compliant invoices and, above all, transfer of rights and delivery of source files.
7. **Measurable results.** Which indicators will be tracked (quote requests, calls, visits, qualified followers) and how often will you receive a report?

## Questions to ask at the first meeting

- Which similar project have you delivered, and what was the initial problem?
- Who in your team will work on our account?
- How many creative options and rounds of changes are included?
- What happens if we need to move a shooting or launch date?
- Will we receive the source files (logo, layouts, rushes, code)?
- How will you measure the campaign's performance?

How precise the answers are matters more than what they say. An agency that stays vague on these points will stay vague during the project.

## Write a brief that saves everyone time

The best way to receive comparable proposals is to send the same brief to every agency you consult. One or two pages are enough:

- Your company, your offer and what makes you different
- The precise goal: awareness, leads, recruitment, product launch
- Priority audiences, their languages and their channels
- Expected deliverables and constraints (existing guidelines, key dates, trade fair, Ramadan)
- A budget range, even a wide one, so that recommendations stay realistic
- The name of the person who approves on your side

Sharing a budget range does not weaken your negotiating position: it mainly prevents proposals you could never fund.

## Red flags

- A lump-sum quote with no list of deliverables or rounds of changes
- "Examples" that look like templates bought online
- No clause on ownership of the creative work and files
- Results guaranteed in advance: a number of followers, first position on Google
- A sales contact who disappears once the contract is signed

## The Moroccan context: languages, calendar and relationships

Working with an agency based in Casablanca has practical benefits: face-to-face meetings, fast location scouting and a feel for local habits. Moroccan companies rarely communicate in a single language: consumer advertising readily mixes Darija and French, while corporate communication remains mostly French and Arabic. The calendar matters too: Ramadan, religious holidays and summer change both audiences and production schedules.

Finally, if your campaign collects data (forms, contests, event registration), your agency must know the obligations of Moroccan law 09-08 on personal data protection, overseen by the [CNDP](https://www.cndp.ma).

## How we work at PSIPROD

Founded in 2018 in Casablanca, PSIPROD brings art direction, design, development, video production, 3D and marketing together in-house. The same team can create an identity and roll it out on billboards and online, as for [Oxima Digital Academy](/en/works/oxima-digital-academy-branding), bring it to life on stage, as at the Green Eyes Awards in Khouribga, or on video, with the series filmed for Auto Hall in Beni Mellal.

Every project starts with a brief, a written recommendation and a shared schedule, with a single project manager on our side. Want to compare our approach with other agencies? [Send us your brief](/en/contact) and we will come back with precise questions before any proposal. You may also like our guide to [building a website in Morocco](/en/blog/creation-site-web-maroc).

## FAQ

### What is the difference between a communication agency and an advertising agency?
An advertising agency focuses on campaign creation and media buying (billboards, TV, digital). A communication agency covers a wider field: brand identity, content, events, public relations and digital. Many Moroccan agencies now combine both.

### How much does a communication agency in Casablanca cost?
There is no standard rate: the budget depends on deliverables, the number of languages, production days and the length of the engagement. Ask for a quote itemised by deliverable so you can compare agencies on the same basis.

### Do I need to sign a yearly contract?
Not necessarily. A first one-off project (an identity, a website, a video) is a good way to test the relationship. A monthly retainer makes sense when you need a regular presence, for example on social media.

### Can a Casablanca agency work for a company in Rabat, Marrakech or Tangier?
Yes. Meetings happen by video call and crews travel for shoots, scouting, stand installation and events anywhere in Morocco.`,
    },
    ar: {
      title: "وكالة تواصل في الدار البيضاء: كيف تختار الوكالة المناسبة؟",
      excerpt: "وكالة شاملة أم متخصصة؟ معايير الاختيار والأسئلة التي يجب طرحها وعلامات التحذير: منهجية عملية لاختيار وكالة التواصل المناسبة في الدار البيضاء.",
      seo_title: "وكالة تواصل في الدار البيضاء: دليل الاختيار | PSIPROD",
      seo_description: "وكالة شاملة 360 أم متخصصة؟ تعرّف على معايير اختيار وكالة التواصل في الدار البيضاء والأسئلة الواجب طرحها والأخطاء التي يجب تجنبها. أرسل إلينا ملخص مشروعك.",
      seo_keywords: "وكالة تواصل الدار البيضاء, وكالة تواصل المغرب, وكالة إشهار الدار البيضاء, وكالة تسويق 360, وكالة رقمية المغرب, كيف تختار وكالة تواصل, ملخص مشروع تواصل",
      body: `اختيار وكالة تواصل في الدار البيضاء يعني اختيار شريك سيتحدث باسم مؤسستك. والوكالة المناسبة ليست بالضرورة الأكبر ولا الأرخص، بل هي التي تفهم هدفك، وتقدّم أعمالاً مشابهة لمشروعك، وتعرّفك على الفريق الذي سيعمل فعلاً عليه، وتلتزم كتابياً بالمخرجات والآجال وملكية الملفات. إليك منهجية بسيطة لمقارنة الوكالات، والأسئلة التي ينبغي طرحها، والعلامات التي يجب أن تثير انتباهك.

## وكالة شاملة أم وكالة متخصصة؟

تجمع الوكالة الشاملة (360) تحت سقف واحد الاستراتيجية والتصميم الجرافيكي وإنتاج الفيديو والتسويق الرقمي، وغالباً تنظيم الفعاليات. وميزتها الأساسية هي الانسجام: الرسالة نفسها والهوية نفسها تظهران في موقعك الإلكتروني وحساباتك على مواقع التواصل وأجنحة المعارض والمطبوعات، دون أن تضطر إلى التنسيق بين خمسة مزودين.

أما الوكالة المتخصصة، كاستوديو التصميم أو شركة الإنتاج أو وكالة تحسين محركات البحث، فتتعمق في مجال واحد. وهي الخيار المناسب عندما تكون الحاجة محددة ومؤقتة: فيلم مؤسساتي، أو متجر إلكتروني، أو حملة لوحات إعلانية.

ولحسم القرار، اطرح على نفسك سؤالاً واحداً: **من سيضمن انسجام تواصلك خلال الاثني عشر شهراً القادمة؟** إذا لم يكن لديك مسؤول تواصل داخل المؤسسة، فإن وكالة شاملة تنسّق كل شيء ستوفر عليك وقتاً ثميناً. أما إذا كان فريقك التسويقي يقود الاستراتيجية بالفعل، فقد يكفيك التعامل مع خبراء متخصصين.

## ما الذي تقوم به وكالة التواصل فعلياً؟

تختلف مجالات عمل "وكالة التواصل" كثيراً من مزوّد إلى آخر. قبل مقارنة عروض الأسعار، تحقق من المهن التي تُنجز داخلياً:

- استراتيجية العلامة و[تصميم الهوية البصرية والشعار](/ar/services/branding)
- [تطوير المواقع والتطبيقات](/ar/services/web-app-development) مع تصميم تجربة وواجهة المستخدم
- [الإنتاج السمعي البصري](/ar/services/media-production): أفلام مؤسساتية، وصلات إشهارية، مقابلات وتصوير فوتوغرافي
- [التسويق الرقمي](/ar/services/digital-marketing): مواقع التواصل الاجتماعي والإعلانات المدفوعة وتحسين الظهور في محركات البحث
- الأجنحة والفعاليات والمرئيات والرسوم المتحركة ثلاثية الأبعاد

الوكالة التي تُسند معظم هذه المهام إلى جهات خارجية ليست بالضرورة اختياراً سيئاً، لكن من حقك أن تعرف ذلك منذ البداية، لأن الآجال وجودة التنفيذ وسرية معلوماتك تتوقف عليه.

## سبعة معايير لاختيار وكالتك في الدار البيضاء

1. **أعمال مشابهة.** اطلب مشاريع قريبة من مشروعك من حيث الحجم أو القطاع أو القناة، لا أكثرها إبهاراً فقط. ووجود ملف أعمال منشور مع دراسات حالة مفصلة مؤشر جيد.
2. **الفريق الحقيقي.** من سيكون محاورك اليومي؟ من يصمم ومن ينتج ومن يصادق؟ التقِ على الأقل بمدير المشروع والمدير الفني.
3. **منهجية واضحة.** الوكالة الجادة تشرح مراحل عملها (الملخص، التوصية، الإبداع، المصادقات، الإنتاج، التسليم) وعدد جولات التعديل المتفق عليها.
4. **إتقان اللغات.** في المغرب، كثيراً ما تُدار الحملات بالفرنسية والعربية والدارجة، وأحياناً بالإنجليزية. تأكد من أن الوكالة تكتب العربية وتنسّقها بشكل سليم من اليمين إلى اليسار.
5. **القدرة الإنتاجية.** بالنسبة للفيديو والتصوير والفعاليات، اسأل هل المعدات والفرق داخلية، وهل تتوفر الوكالة على التراخيص اللازمة للتصوير.
6. **الشفافية التعاقدية.** عرض أسعار مفصل حسب كل مُخرَج، وجدول زمني، وشروط أداء، وفاتورة قانونية تتضمن المعرّف الموحد للمقاولة (ICE)، والأهم: التنازل عن الحقوق وتسليم الملفات المصدرية.
7. **قياس النتائج.** ما المؤشرات التي ستُتابَع (طلبات عروض الأسعار، المكالمات، الزيارات، المتابعون المهتمون فعلاً)؟ وكم مرة ستتوصل بتقرير؟

## أسئلة تطرحها في الاجتماع الأول

- ما المشروع المشابه الذي أنجزتموه، وما المشكلة التي انطلق منها؟
- من في فريقكم سيعمل على حسابنا؟
- كم عدد المقترحات الإبداعية وجولات التعديل المشمولة في العرض؟
- ماذا يحدث إذا اضطررنا إلى تأجيل موعد تصوير أو إطلاق؟
- هل سنتسلم الملفات المصدرية (الشعار، النماذج، اللقطات الخام، الشيفرة البرمجية)؟
- كيف ستقيسون فعالية الحملة؟

دقة الأجوبة أهم من مضمونها؛ فالوكالة التي تبقى غامضة في هذه النقاط ستبقى كذلك أثناء المشروع.

## اكتب ملخصاً يوفّر الوقت على الجميع

أفضل طريقة للحصول على مقترحات قابلة للمقارنة هي إرسال الملخص نفسه إلى كل الوكالات التي تستشيرها. تكفي صفحة أو صفحتان:

- مؤسستك وعرضك وما يميّزك
- الهدف بدقة: التعريف بالعلامة، جلب عملاء محتملين، التوظيف، إطلاق منتج
- الفئات المستهدفة ذات الأولوية ولغاتها وقنواتها
- المخرجات المنتظرة والقيود (دليل هوية قائم، تواريخ مهمة، معرض، شهر رمضان)
- نطاق ميزانية ولو تقريبياً، حتى تبقى التوصيات واقعية
- اسم الشخص المخوّل بالمصادقة داخل مؤسستك

الإفصاح عن نطاق الميزانية لا يُضعف موقفك التفاوضي، بل يجنّبك تلقي مقترحات يستحيل تمويلها.

## علامات تستدعي الحذر

- عرض سعر جزافي دون تفصيل المخرجات أو عدد التعديلات
- "نماذج أعمال" تشبه قوالب جاهزة مشتراة من الإنترنت
- غياب أي بند يخص ملكية الإبداعات والملفات
- نتائج مضمونة مسبقاً: عدد محدد من المتابعين أو المرتبة الأولى في Google
- مسؤول تجاري يختفي بمجرد توقيع العقد

## السياق المغربي: اللغات والتقويم والعلاقة مع العميل

العمل مع وكالة مقرها الدار البيضاء يمنحك مزايا ملموسة: اجتماعات حضورية، ومعاينة سريعة لمواقع التصوير، ومعرفة بالعادات المحلية. ونادراً ما تتواصل المؤسسات المغربية بلغة واحدة؛ فالإشهار الموجّه للعموم يمزج كثيراً بين الدارجة والفرنسية، في حين يظل التواصل المؤسساتي في الغالب بالفرنسية والعربية. كما يؤثر التقويم في كل شيء: رمضان والأعياد الدينية وفصل الصيف تغيّر الجمهور وآجال الإنتاج على حد سواء.

وأخيراً، إذا كانت حملتك تجمع معطيات شخصية (استمارة، مسابقة، تسجيل في فعالية)، فيجب أن تكون وكالتك على دراية بالتزامات القانون 09-08 المتعلق بحماية المعطيات الشخصية، الذي تسهر على احترامه [اللجنة الوطنية لمراقبة حماية المعطيات ذات الطابع الشخصي](https://www.cndp.ma).

## كيف نعمل في PSIPROD

تأسست PSIPROD سنة 2018 في الدار البيضاء، وتجمع داخلياً الإدارة الفنية والتصميم والتطوير البرمجي وإنتاج الفيديو والتصميم ثلاثي الأبعاد والتسويق. وهكذا يستطيع الفريق نفسه ابتكار هوية ونشرها في اللوحات الإعلانية والفضاء الرقمي، كما فعلنا مع [Oxima Digital Academy](/ar/works/oxima-digital-academy-branding)، ثم إحياءها على الخشبة كما في حفل Green Eyes Awards بخريبكة، أو عبر الفيديو كما في السلسلة التي صورناها لفائدة Auto Hall ببني ملال.

ينطلق كل مشروع بملخص وتوصية مكتوبة وجدول زمني مشترك، مع مدير مشروع واحد من جهتنا. هل ترغب في مقارنة منهجيتنا بمنهجيات وكالات أخرى؟ [أرسل إلينا ملخص مشروعك](/ar/contact)، وسنعود إليك بأسئلة دقيقة قبل أي مقترح. ويمكنك أيضاً قراءة دليلنا حول [إنشاء موقع إلكتروني في المغرب](/ar/blog/creation-site-web-maroc).

## الأسئلة الشائعة

### ما الفرق بين وكالة التواصل ووكالة الإشهار؟
تركّز وكالة الإشهار على ابتكار الحملات وشراء المساحات الإعلانية (اللوحات، التلفزيون، الفضاء الرقمي). أما وكالة التواصل فتغطي مجالاً أوسع: هوية العلامة، المحتوى، الفعاليات، العلاقات مع الجمهور والتسويق الرقمي. وكثير من الوكالات المغربية تجمع اليوم بين الاثنين.

### كم تكلّف وكالة التواصل في الدار البيضاء؟
لا توجد تسعيرة موحدة، فالميزانية تتوقف على المخرجات وعدد اللغات وأيام الإنتاج ومدة المواكبة. اطلب عرض سعر مفصلاً حسب كل مُخرَج لتتمكن من مقارنة الوكالات على أساس واحد.

### هل يجب توقيع عقد سنوي؟
ليس بالضرورة. فمشروع أول محدد (هوية بصرية، موقع إلكتروني، فيديو) يتيح اختبار العلاقة. وتصبح المواكبة الشهرية مفيدة عندما تحتاج إلى حضور منتظم، كما هو الحال في مواقع التواصل الاجتماعي.

### هل يمكن لوكالة في الدار البيضاء أن تعمل لفائدة مؤسسة في الرباط أو مراكش أو طنجة؟
نعم. تتم الاجتماعات عبر الفيديو، وتتنقل الفرق لإنجاز التصوير ومعاينة المواقع وتركيب الأجنحة وتنظيم الفعاليات في جميع أنحاء المغرب.`,
    },
  },
  /* ------------------------------------------------------------------ 2. création site web Maroc (pillar) */
  {
    slug: 'creation-site-web-maroc',
    service: 'web-app-development',
    cover: '/media/blog/creation-site-web-maroc.webp',
    published_at: '2026-12-09',
    author: 'PSIPROD',
    featured: true,
    tags: 'Création site web, Développement web, UX/UI, SEO, Maroc',
    fr: {
      title: "Création de site web au Maroc : étapes, délais et budget",
      excerpt: "Site vitrine, e-commerce ou plateforme : les étapes d'un projet web au Maroc, ce qui fait varier les délais et le budget, et la checklist avant la mise en ligne.",
      seo_title: "Création site web Maroc : étapes, délais, budget | PSIPROD",
      seo_description: "Créer un site web au Maroc : les 8 étapes du projet, ce qui fait varier délais et budget, site trilingue, paiement et loi 09-08. Demandez votre devis.",
      seo_keywords: "création site web Maroc, création site internet Casablanca, agence web Casablanca, développement web Maroc, site vitrine Maroc, site e-commerce Maroc, site web trilingue français arabe, délai création site web",
      body: `Un site web réussi au Maroc se construit en huit étapes : cadrage, arborescence et contenus, expérience utilisateur, design, développement, référencement technique, tests, puis mise en ligne et suivi. Les délais et le budget dépendent moins du « nombre de pages » que de quatre facteurs : les fonctionnalités, le nombre de langues, la création de contenus et le niveau de personnalisation du design. Ce guide détaille chaque étape et vous donne une checklist pour lancer votre site sans mauvaise surprise.

## Site vitrine, e-commerce ou plateforme : bien nommer son projet

Le premier malentendu entre une entreprise et une agence web vient souvent du vocabulaire. Trois familles de projets coexistent :

- **Le site vitrine** présente l'entreprise, ses services et ses réalisations, et génère des contacts : formulaire, appel, WhatsApp, demande de devis.
- **Le site e-commerce** permet de commander et de payer en ligne. Au Maroc, il doit souvent gérer à la fois le paiement par carte et le paiement à la livraison.
- **La plateforme ou l'application web** offre un espace client, des tableaux de bord, des réservations, des calculs ou des échanges avec d'autres logiciels.

Nommer correctement votre projet permet de recevoir des devis comparables et d'éviter qu'un « petit site » se transforme en plateforme en cours de route.

## Les 8 étapes d'un projet web

1. **Cadrage.** Objectifs (contacts, ventes, recrutement, image), cibles, langues, fonctionnalités indispensables et indicateurs de réussite.
2. **Arborescence et contenus.** Liste des pages, parcours principaux, textes, photos et vidéos à produire ou à fournir. C'est l'étape la plus sous-estimée.
3. **Expérience utilisateur.** Maquettes fonctionnelles (wireframes) qui organisent l'information et les appels à l'action, d'abord sur mobile. Voir notre approche du [design UX/UI](/fr/services/ux-ui-design).
4. **Design de l'interface.** Application de votre identité visuelle, création des composants, validation des écrans clés.
5. **Développement.** Intégration, interface d'administration pour modifier vos contenus, formulaires, paiement, connexions à vos outils.
6. **Référencement technique et performance.** URLs propres, balises title et description, données structurées, plan du site, images optimisées et temps de chargement maîtrisés, mesurés notamment par les [Core Web Vitals de Google](https://web.dev/articles/vitals).
7. **Tests.** Téléphones et navigateurs, formulaires, e-mails, paiement, versions linguistiques, accessibilité.
8. **Mise en ligne et suivi.** Nom de domaine, hébergement, redirections de l'ancien site, Google Search Console, mesure d'audience, puis maintenance et améliorations.

## Combien de temps faut-il pour créer un site ?

Un site vitrine bien préparé se compte généralement en semaines, une plateforme sur mesure en mois. Mais la durée réelle dépend surtout de trois éléments que vous maîtrisez en partie :

- **La disponibilité des contenus.** Un site attend rarement le développeur ; il attend les textes, les photos et les validations.
- **Le nombre de décideurs.** Plus il y a de personnes qui valident, plus chaque étape s'allonge.
- **Les intégrations externes.** Passerelle de paiement, CRM, ERP ou logiciel métier ajoutent des délais qui ne dépendent pas seulement de l'agence.

Exigez un planning avec des dates de validation de votre côté : c'est le meilleur outil pour tenir une date de lancement.

## Ce qui fait varier le budget

Nous ne publions pas de grille de prix, car deux sites « de dix pages » peuvent demander un travail très différent. Voici les postes qui pèsent réellement dans un devis :

- Le nombre de **modèles de pages** différents (et non le nombre total de pages)
- Les **langues** : chaque version linguistique demande traduction, mise en page et contrôle ; l'arabe ajoute une mise en page de droite à gauche
- Les **fonctionnalités** : paiement en ligne, paiement à la livraison, réservation, espace client, simulateur, recherche avancée
- La **création de contenus** : rédaction, photographie, vidéo, illustrations ou rendus 3D
- Le **design** : adaptation d'un modèle existant ou création sur mesure
- Les **intégrations** avec vos outils et la **maintenance** après la mise en ligne

Méfiez-vous d'un devis qui ne précise ni le périmètre ni le nombre de corrections : c'est le signe qu'il sera renégocié plus tard.

## Les spécificités d'un site web au Maroc

- **Penser trilingue.** Selon vos clients, le site sera en français, en arabe et souvent en anglais. Chaque langue doit avoir sa propre URL et des balises hreflang pour que Google affiche la bonne version.
- **Soigner l'arabe.** Une version arabe crédible exige une vraie traduction, une typographie adaptée et une interface entièrement inversée de droite à gauche, y compris les icônes directionnelles.
- **Mobile d'abord.** Une grande partie des visites se fait sur smartphone, parfois avec une connexion moyenne : un site léger convertit mieux.
- **Les moyens de paiement locaux.** Paiement par carte via une passerelle marocaine, virement et paiement à la livraison doivent être prévus dès la conception.
- **Le contact direct.** Un bouton WhatsApp et un numéro cliquable restent souvent les premiers canaux de contact.
- **Les données personnelles.** Les formulaires qui collectent des informations relèvent de la loi 09-08 : renseignez-vous sur vos obligations auprès de la [CNDP](https://www.cndp.ma) et affichez une politique de confidentialité claire.

## Checklist avant la mise en ligne

- Chaque page a un titre et une description uniques, dans chaque langue
- Les formulaires arrivent bien dans la bonne boîte e-mail, avec un message de confirmation
- Les anciennes adresses sont redirigées vers les nouvelles
- Le site s'affiche correctement sur un petit écran et en mode arabe
- Les images sont compressées et disposent d'un texte alternatif
- Google Search Console et l'outil de mesure d'audience sont configurés
- Vous disposez des accès administrateur, du nom de domaine et des fichiers sources

## Quelques réalisations pour vous projeter

Nous concevons et développons des sites et des applications pour des entreprises au Maroc et à l'international : le [site de génération de devis d'EcoHabitatLux](/fr/works/ecohabitat-lux-website), le [site d'un expert CVC orienté conversion](/fr/works/hvac-expert-website), l'application mobile de Bauer Energie ou encore la plateforme de paiement à la livraison de Power Group. Chaque site est livré avec une interface d'administration et des bases SEO solides ; pour la suite, notre guide du [référencement naturel au Maroc](/fr/blog/referencement-seo-maroc) explique comment gagner en visibilité.

Vous avez un projet de site ou d'application ? [Décrivez-nous votre besoin](/fr/contact) : nous vous proposons un périmètre clair, un planning et un devis détaillé par étape. Découvrez aussi notre offre de [création de sites web et d'applications](/fr/services/web-app-development).

## FAQ

### Combien de temps faut-il pour créer un site vitrine ?
Comptez quelques semaines lorsque les contenus sont prêts et que les validations sont rapides. Le planning s'allonge surtout quand les textes, les photos ou les retours arrivent tard.

### WordPress ou développement sur mesure ?
Un CMS comme WordPress convient à de nombreux sites vitrines. Le sur-mesure se justifie pour des performances élevées, des fonctionnalités spécifiques ou une plateforme. L'important est de pouvoir modifier vous-même vos contenus et de récupérer tous les accès.

### Mon site doit-il être en arabe ?
Si une partie de vos clients ou partenaires lit l'arabe, oui : une version arabe soignée inspire confiance et vous rend visible sur des recherches en arabe. Elle doit être traduite par un professionnel et mise en page de droite à gauche.

### Qui est propriétaire du site et du nom de domaine ?
Vous devez l'être. Le nom de domaine doit être enregistré au nom de votre entreprise, et le contrat doit prévoir la remise des accès et des fichiers sources à la fin du projet.

### Le référencement naturel est-il inclus ?
Les bases techniques (structure, balises, vitesse, plan du site, versions linguistiques) doivent l'être. La production régulière de contenus et l'acquisition de liens relèvent ensuite d'un travail continu.`,
    },
    en: {
      title: "Building a website in Morocco: steps, timeline and budget",
      excerpt: "Brochure site, online shop or platform: the steps of a web project in Morocco, what drives timeline and budget, and a pre-launch checklist.",
      seo_title: "Website Design in Morocco: Steps, Timeline, Budget | PSIPROD",
      seo_description: "Building a website in Morocco: the 8 project steps, what drives timeline and budget, trilingual sites, local payments and data law. Request a quote.",
      seo_keywords: "website design Morocco, web design Casablanca, web development agency Morocco, website development Casablanca, e-commerce website Morocco, multilingual website French Arabic, website timeline",
      body: `A successful website in Morocco is built in eight steps: scoping, site structure and content, user experience, design, development, technical SEO, testing, then launch and follow-up. Timeline and budget depend less on the "number of pages" than on four factors: features, number of languages, content creation and how custom the design is. This guide walks through each step and ends with a checklist to launch without surprises.

## Brochure site, online shop or platform: name your project correctly

Many misunderstandings between a company and a web agency start with vocabulary. Three families of projects exist:

- **A brochure website** presents the company, its services and its work, and generates enquiries: form, call, WhatsApp, quote request.
- **An e-commerce website** takes orders and payments online. In Morocco it often needs both card payment and cash on delivery.
- **A web platform or app** offers a customer area, dashboards, bookings, calculators or connections with other software.

Naming the project correctly gets you comparable quotes and prevents a "small website" from turning into a platform halfway through.

## The 8 steps of a web project

1. **Scoping.** Goals (leads, sales, recruitment, image), audiences, languages, must-have features and success metrics.
2. **Structure and content.** Page list, main user journeys, texts, photos and videos to produce or supply. This is the most underestimated step.
3. **User experience.** Wireframes that organise information and calls to action, mobile first. See our approach to [UX/UI design](/en/services/ux-ui-design).
4. **Interface design.** Applying your visual identity, designing components and approving key screens.
5. **Development.** Front-end build, an admin panel to edit your content, forms, payments, connections to your tools.
6. **Technical SEO and performance.** Clean URLs, title and description tags, structured data, sitemap, optimised images and fast loading, measured among other things by [Google's Core Web Vitals](https://web.dev/articles/vitals).
7. **Testing.** Phones and browsers, forms, e-mails, payments, language versions, accessibility.
8. **Launch and follow-up.** Domain, hosting, redirects from the old site, Google Search Console, analytics, then maintenance and improvements.

## How long does it take?

A well-prepared brochure site is usually a matter of weeks; a custom platform, months. The real duration depends mostly on three things you partly control:

- **Content readiness.** A website rarely waits for the developer; it waits for texts, photos and approvals.
- **The number of decision-makers.** The more people approve, the longer each step takes.
- **External integrations.** Payment gateways, CRM, ERP or business software add lead times that do not depend on the agency alone.

Ask for a schedule that includes approval dates on your side: it is the best tool to hit a launch date.

## What drives the budget

We do not publish a price list, because two "ten-page" websites can require very different work. These are the items that really weigh in a quote:

- The number of different **page templates** (not the total number of pages)
- **Languages**: each version needs translation, layout and checking; Arabic adds a right-to-left layout
- **Features**: online payment, cash on delivery, booking, customer area, simulator, advanced search
- **Content creation**: copywriting, photography, video, illustration or 3D renders
- **Design**: adapting an existing template or creating a custom one
- **Integrations** with your tools and **maintenance** after launch

Be wary of a quote that specifies neither scope nor rounds of changes: it will be renegotiated later.

## What is specific to a website in Morocco

- **Think trilingual.** Depending on your customers, the site will be in French, Arabic and often English. Each language needs its own URL and hreflang tags so Google shows the right version.
- **Get the Arabic right.** A credible Arabic version requires real translation, suitable typography and an interface fully mirrored right to left, including directional icons.
- **Mobile first.** Many visits come from smartphones, sometimes on average connections: a light website converts better.
- **Local payment methods.** Card payment through a Moroccan gateway, bank transfer and cash on delivery should be planned from the start.
- **Direct contact.** A WhatsApp button and a tap-to-call number are often the first contact channels.
- **Personal data.** Forms that collect information fall under Moroccan law 09-08: check your obligations with the [CNDP](https://www.cndp.ma) and publish a clear privacy policy.

## Pre-launch checklist

- Every page has a unique title and description, in every language
- Forms reach the right mailbox and show a confirmation message
- Old URLs redirect to the new ones
- The site displays correctly on a small screen and in Arabic
- Images are compressed and have alt text
- Google Search Console and analytics are set up
- You hold the admin access, the domain name and the source files

## Projects to picture the result

We design and build websites and apps for companies in Morocco and abroad: the [lead-generation website for EcoHabitatLux](/en/works/ecohabitat-lux-website), a [conversion-focused website for an HVAC expert](/en/works/hvac-expert-website), the Bauer Energie mobile app and the cash-on-delivery platform for Power Group. Every site ships with an admin panel and solid SEO foundations; to go further, our guide to [SEO in Morocco](/en/blog/referencement-seo-maroc) explains how to grow your visibility.

Planning a website or an app? [Tell us about your project](/en/contact) and we will come back with a clear scope, a schedule and a quote itemised by step. Learn more about our [web and app development](/en/services/web-app-development) service.

## FAQ

### How long does a brochure website take?
A few weeks when the content is ready and approvals are quick. Schedules slip mostly when texts, photos or feedback arrive late.

### WordPress or custom development?
A CMS such as WordPress suits many brochure sites. Custom development makes sense for high performance, specific features or a platform. What matters is being able to edit your own content and getting all the access.

### Does my website need an Arabic version?
If some of your customers or partners read Arabic, yes: a careful Arabic version builds trust and makes you visible in Arabic searches. It must be translated by a professional and laid out right to left.

### Who owns the website and the domain name?
You should. The domain must be registered in your company's name, and the contract should provide for handing over access and source files at the end of the project.

### Is SEO included?
The technical foundations (structure, tags, speed, sitemap, language versions) should be. Regular content and link building are ongoing work after launch.`,
    },
    ar: {
      title: "إنشاء موقع إلكتروني في المغرب: المراحل والآجال والميزانية",
      excerpt: "موقع تعريفي أو متجر إلكتروني أو منصة: مراحل مشروع الويب في المغرب، والعوامل التي تحدد الآجال والميزانية، وقائمة التحقق قبل الإطلاق.",
      seo_title: "إنشاء موقع إلكتروني في المغرب: المراحل والميزانية | PSIPROD",
      seo_description: "دليل إنشاء موقع إلكتروني في المغرب: المراحل الثماني، وما يحدد الآجال والميزانية، والموقع ثلاثي اللغات، والأداء المحلي والقانون 09-08. اطلب عرض سعر الآن.",
      seo_keywords: "إنشاء موقع إلكتروني المغرب, تصميم مواقع الدار البيضاء, وكالة تطوير مواقع المغرب, متجر إلكتروني المغرب, موقع تعريفي للشركات, موقع بالعربية والفرنسية, مدة إنشاء موقع",
      body: `يُبنى الموقع الإلكتروني الناجح في المغرب عبر ثماني مراحل: التأطير، ثم هيكلة الصفحات والمحتوى، فتجربة المستخدم، فالتصميم، فالتطوير البرمجي، فتحسين الظهور التقني في محركات البحث، فالاختبارات، وأخيراً الإطلاق والمتابعة. والآجال والميزانية لا تتوقف على "عدد الصفحات" بقدر ما تتوقف على أربعة عوامل: الوظائف المطلوبة، وعدد اللغات، وإنتاج المحتوى، ودرجة تخصيص التصميم. يشرح هذا الدليل كل مرحلة ويقدم لك قائمة تحقق لإطلاق موقعك دون مفاجآت.

## موقع تعريفي أم متجر إلكتروني أم منصة؟

كثير من سوء الفهم بين المؤسسة ووكالة الويب يبدأ من المصطلحات. وهناك ثلاثة أنواع من المشاريع:

- **الموقع التعريفي** يقدّم المؤسسة وخدماتها وأعمالها، ويجلب طلبات التواصل: استمارة، مكالمة، واتساب، طلب عرض سعر.
- **المتجر الإلكتروني** يتيح الطلب والأداء عبر الإنترنت، وفي المغرب يحتاج غالباً إلى الأداء بالبطاقة البنكية والدفع عند الاستلام معاً.
- **المنصة أو تطبيق الويب** يوفّر فضاءً خاصاً بالعملاء ولوحات قيادة وحجوزات وحسابات أو ربطاً مع برامج أخرى.

تسمية مشروعك بدقة تمنحك عروض أسعار قابلة للمقارنة، وتمنع تحوّل "الموقع الصغير" إلى منصة في منتصف الطريق.

## المراحل الثماني لمشروع الويب

1. **التأطير.** الأهداف (طلبات تواصل، مبيعات، توظيف، صورة العلامة)، والفئات المستهدفة، واللغات، والوظائف الأساسية، ومؤشرات النجاح.
2. **الهيكلة والمحتوى.** قائمة الصفحات، ومسارات الزائر الرئيسية، والنصوص والصور والفيديوهات التي يجب إنتاجها أو توفيرها. وهي المرحلة الأكثر استخفافاً بها.
3. **تجربة المستخدم.** نماذج أولية تنظّم المعلومات ودعوات التفاعل، بدءاً بالهاتف المحمول. اطلع على منهجيتنا في [تصميم تجربة وواجهة المستخدم](/ar/services/ux-ui-design).
4. **تصميم الواجهة.** تطبيق هويتك البصرية، وتصميم المكونات، والمصادقة على الشاشات الأساسية.
5. **التطوير البرمجي.** برمجة الواجهة، ولوحة إدارة تتيح لك تعديل المحتوى، والاستمارات، والأداء الإلكتروني، والربط بأدواتك.
6. **تحسين الظهور التقني والأداء.** روابط واضحة، ووسوم العنوان والوصف، وبيانات منظمة، وخريطة الموقع، وصور محسّنة، وسرعة تحميل جيدة تقيسها خصوصاً [مؤشرات Core Web Vitals من Google](https://web.dev/articles/vitals).
7. **الاختبارات.** الهواتف والمتصفحات، والاستمارات، والرسائل الإلكترونية، والأداء، والنسخ اللغوية، وسهولة الوصول.
8. **الإطلاق والمتابعة.** اسم النطاق، والاستضافة، وتحويل روابط الموقع القديم، وGoogle Search Console، وقياس الزيارات، ثم الصيانة والتحسين.

## كم يستغرق إنشاء موقع؟

يُحسب الموقع التعريفي المُعدّ جيداً عادة بالأسابيع، والمنصة المخصصة بالأشهر. لكن المدة الفعلية تتوقف أساساً على ثلاثة عناصر تتحكم في جزء منها:

- **جاهزية المحتوى.** نادراً ما ينتظر الموقع المطوّر؛ بل ينتظر النصوص والصور والمصادقات.
- **عدد أصحاب القرار.** كلما زاد عدد من يصادقون، طالت كل مرحلة.
- **الربط بالأنظمة الخارجية.** بوابة الأداء أو برنامج إدارة العملاء أو نظام تخطيط الموارد تضيف آجالاً لا تتوقف على الوكالة وحدها.

اطلب جدولاً زمنياً يتضمن تواريخ المصادقة من جهتك، فهو أفضل وسيلة للالتزام بموعد الإطلاق.

## ما الذي يحدد الميزانية؟

لا ننشر لائحة أسعار، لأن موقعين من "عشر صفحات" قد يتطلبان عملاً مختلفاً تماماً. وهذه هي البنود التي تؤثر فعلاً في عرض السعر:

- عدد **نماذج الصفحات** المختلفة (وليس العدد الإجمالي للصفحات)
- **اللغات**: كل نسخة تتطلب ترجمة وتنسيقاً ومراجعة، والعربية تضيف تنسيقاً من اليمين إلى اليسار
- **الوظائف**: الأداء الإلكتروني، الدفع عند الاستلام، الحجز، فضاء العملاء، أداة المحاكاة، البحث المتقدم
- **إنتاج المحتوى**: كتابة النصوص، التصوير الفوتوغرافي، الفيديو، الرسوم أو المجسمات ثلاثية الأبعاد
- **التصميم**: تكييف قالب جاهز أو تصميم مخصص بالكامل
- **الربط** مع أدواتك و**الصيانة** بعد الإطلاق

احذر من عرض سعر لا يحدد نطاق العمل ولا عدد جولات التعديل، فهذا مؤشر على أنه سيُعاد التفاوض بشأنه لاحقاً.

## خصوصيات الموقع الإلكتروني في المغرب

- **التفكير بثلاث لغات.** حسب عملائك، سيكون الموقع بالفرنسية والعربية، وغالباً بالإنجليزية. ويجب أن يكون لكل لغة رابطها الخاص ووسوم hreflang حتى يعرض Google النسخة المناسبة.
- **العناية بالعربية.** النسخة العربية الموثوقة تتطلب ترجمة حقيقية وخطوطاً مناسبة وواجهة معكوسة بالكامل من اليمين إلى اليسار، بما في ذلك أيقونات الاتجاه.
- **الهاتف أولاً.** جزء كبير من الزيارات يتم عبر الهاتف الذكي، أحياناً باتصال متوسط، والموقع الخفيف يحقق نتائج أفضل.
- **وسائل الأداء المحلية.** الأداء بالبطاقة عبر بوابة مغربية، والتحويل البنكي، والدفع عند الاستلام، كلها يجب أن تُدرس منذ البداية.
- **التواصل المباشر.** زر واتساب ورقم هاتف قابل للنقر يظلان في الغالب أول قنوات التواصل.
- **المعطيات الشخصية.** الاستمارات التي تجمع المعلومات تخضع للقانون 09-08، فتعرّف على التزاماتك لدى [اللجنة الوطنية لمراقبة حماية المعطيات ذات الطابع الشخصي](https://www.cndp.ma) وانشر سياسة خصوصية واضحة.

## قائمة التحقق قبل الإطلاق

- لكل صفحة عنوان ووصف فريدان بكل لغة
- الاستمارات تصل إلى البريد الصحيح مع رسالة تأكيد للزائر
- الروابط القديمة محوّلة إلى الروابط الجديدة
- الموقع يظهر بشكل سليم على الشاشات الصغيرة وبالنسخة العربية
- الصور مضغوطة ولها نص بديل
- تم إعداد Google Search Console وأداة قياس الزيارات
- لديك صلاحيات الإدارة واسم النطاق والملفات المصدرية

## أعمال تساعدك على تصوّر النتيجة

نصمم ونطوّر مواقع وتطبيقات لمؤسسات في المغرب وخارجه، منها [موقع جلب طلبات العروض لشركة EcoHabitatLux](/ar/works/ecohabitat-lux-website)، و[موقع خبير في التدفئة والتكييف موجّه نحو التحويل](/ar/works/hvac-expert-website)، وتطبيق Bauer Energie للهواتف، ومنصة الدفع عند الاستلام لفائدة Power Group. ويُسلَّم كل موقع مع لوحة إدارة وأسس متينة لتحسين الظهور، ولمعرفة الخطوة التالية اقرأ دليلنا حول [تحسين الظهور في محركات البحث بالمغرب](/ar/blog/referencement-seo-maroc).

هل لديك مشروع موقع أو تطبيق؟ [صِف لنا حاجتك](/ar/contact)، وسنقترح عليك نطاق عمل واضحاً وجدولاً زمنياً وعرض سعر مفصلاً حسب كل مرحلة. اكتشف المزيد عن خدمة [تطوير المواقع والتطبيقات](/ar/services/web-app-development).

## الأسئلة الشائعة

### كم يستغرق إنشاء موقع تعريفي؟
بضعة أسابيع عندما يكون المحتوى جاهزاً والمصادقات سريعة. ويتأخر الجدول الزمني غالباً عندما تصل النصوص أو الصور أو الملاحظات متأخرة.

### WordPress أم تطوير مخصص؟
نظام إدارة محتوى مثل WordPress يناسب كثيراً من المواقع التعريفية، أما التطوير المخصص فيُبرَّر بالحاجة إلى أداء عالٍ أو وظائف خاصة أو منصة متكاملة. والمهم أن تتمكن من تعديل محتواك بنفسك وأن تتسلم جميع صلاحيات الولوج.

### هل يجب أن يكون موقعي بالعربية؟
إذا كان جزء من عملائك أو شركائك يقرأ العربية فالجواب نعم، فالنسخة العربية المتقنة تبعث على الثقة وتجعلك ظاهراً في عمليات البحث بالعربية، شرط أن يترجمها مختص وأن تُنسَّق من اليمين إلى اليسار.

### من يملك الموقع واسم النطاق؟
يجب أن تكون أنت المالك. فاسم النطاق يُسجَّل باسم مؤسستك، وينبغي أن ينص العقد على تسليم صلاحيات الولوج والملفات المصدرية في نهاية المشروع.

### هل تحسين الظهور في محركات البحث مشمول؟
يجب أن تكون الأسس التقنية مشمولة (الهيكلة، الوسوم، السرعة، خريطة الموقع، النسخ اللغوية). أما إنتاج المحتوى بانتظام واكتساب الروابط فهو عمل مستمر بعد الإطلاق.`,
    },
  },
  /* ------------------------------------------------------------------ 3. production audiovisuelle / film institutionnel (pillar) */
  {
    slug: 'film-institutionnel-maroc',
    service: 'media-production',
    cover: '/media/blog/film-institutionnel-maroc.webp',
    published_at: '2026-12-02',
    author: 'PSIPROD',
    featured: true,
    tags: 'Production audiovisuelle, Film institutionnel, Vidéo, Tournage, Casablanca',
    fr: {
      title: "Film institutionnel au Maroc : réussir votre vidéo d'entreprise",
      excerpt: "Objectif, scénario, tournage, montage et diffusion : la méthode pour réussir un film institutionnel ou une vidéo d'entreprise au Maroc, étape par étape.",
      seo_title: "Film institutionnel & vidéo d'entreprise au Maroc | PSIPROD",
      seo_description: "Film institutionnel au Maroc : étapes de production, durée, formats, autorisations de tournage et facteurs de budget. Parlez-nous de votre vidéo.",
      seo_keywords: "film institutionnel Maroc, production audiovisuelle Maroc, vidéo d'entreprise Casablanca, société de production Casablanca, film corporate Maroc, vidéo promotionnelle entreprise, tournage vidéo Casablanca, durée film institutionnel",
      body: `Un bon film institutionnel ne raconte pas tout ce que fait votre entreprise : il fait passer un message précis à un public précis, dans le format où ce public le regardera. Au Maroc, cela signifie souvent prévoir plusieurs langues, plusieurs durées et des versions verticales pour les réseaux sociaux dès l'écriture. Voici la méthode que nous suivons, de la première question au fichier livré, avec les points qui font varier le planning et le budget.

## Film institutionnel, film de marque, vidéo produit : de quoi avez-vous besoin ?

Les termes se mélangent, mais les objectifs diffèrent :

- **Le film institutionnel** présente l'entreprise, sa mission, ses métiers et ses équipes. Il sert sur le site, en salon, en réunion avec des partenaires ou des investisseurs, et lors du recrutement.
- **Le film de marque** cherche l'émotion plus que l'information : il installe un univers et une promesse.
- **La vidéo produit ou service** montre concrètement une offre, ses usages et ses bénéfices.
- **Les interviews et témoignages** donnent la parole à vos clients, dirigeants ou collaborateurs ; ce sont souvent les contenus les plus crédibles.

Un même tournage peut alimenter plusieurs de ces formats si on le prévoit dès le départ : c'est l'un des meilleurs moyens d'optimiser votre budget.

## Avant de tourner : cinq questions qui font un bon film

1. **Qui doit regarder le film ?** Clients, partenaires institutionnels, candidats, grand public : le ton et la langue en découlent.
2. **Que doit retenir ce public ?** Une seule idée forte vaut mieux qu'une liste de chiffres.
3. **Où sera-t-il diffusé ?** Site web, écran de salon, LinkedIn, Instagram, présentation commerciale.
4. **Dans quelles langues ?** Français, arabe, darija, anglais : voix off, sous-titres ou versions séparées.
5. **Qui valide ?** Identifier le décideur évite de réécrire le film après le tournage.

## Les étapes de production

1. **Brief et note d'intention.** Nous reformulons l'objectif, proposons un angle, un ton et des références visuelles.
2. **Scénario ou trame d'interview.** Le texte de la voix off, la structure du film et les questions des interviews sont validés avant toute préparation.
3. **Repérages et autorisations.** Choix des lieux, contraintes de lumière et de son, demandes d'accès et d'autorisations.
4. **Préparation.** Plan de tournage, liste des intervenants, casting si nécessaire, matériel, logistique.
5. **Tournage.** Une ou plusieurs journées selon les lieux et les intervenants, avec une équipe dimensionnée pour le projet.
6. **Montage.** Une première version, puis des corrections selon le nombre de retours prévus au devis.
7. **Étalonnage, mixage et habillage.** Couleurs homogènes, son propre, musique sous licence, titres et [motion design](/fr/blog/motion-design-maroc) aux couleurs de votre marque.
8. **Déclinaisons et livraison.** Versions longues et courtes, formats horizontal, vertical et carré, sous-titres, fichiers pour le web et la projection.

## Durée et formats : penser à la diffusion dès l'écriture

Il n'existe pas de durée idéale universelle, mais une règle simple : **plus le public est froid, plus le film doit être court.** Une vidéo de présentation sur la page d'accueil ou en ouverture d'un rendez-vous gagne à rester concise ; un film destiné à des partenaires déjà intéressés peut prendre plus de temps pour expliquer.

Sur les réseaux sociaux, une grande partie des vidéos est regardée sans le son : sous-titres et textes à l'écran sont indispensables. Prévoyez aussi des extraits verticaux de quelques secondes pour Instagram, TikTok et les stories, et une version sans voix off pour les écrans de salon.

## Interviews et témoignages : mettre vos équipes à l'aise

- Envoyez les thèmes à l'avance, pas un texte à apprendre par cœur
- Laissez chaque intervenant s'exprimer dans la langue où il est le plus naturel, puis sous-titrez
- Prévoyez un lieu calme, une tenue sobre et un peu de temps pour la mise en confiance
- Filmez aussi les gestes du métier : ils rendent le propos concret au montage

## Tourner au Maroc : autorisations et logistique

Le tournage dans l'espace public, dans certains sites ou avec un drone nécessite des autorisations à anticiper. Le [Centre Cinématographique Marocain](https://www.ccm.ma) encadre les autorisations de tournage, et chaque lieu privé ou public (usine, centre commercial, monument, administration) a ses propres conditions d'accès. Les prises de vue aériennes par drone sont particulièrement réglementées et se préparent bien en amont.

PSIPROD est titulaire d'un certificat et d'une autorisation de tournage délivrés par le CCM, présentés sur notre [page équipe](/fr/team) ; nous intégrons ces démarches au planning de production. Pour une production venue de l'étranger, lisez notre guide du [tournage au Maroc](/fr/blog/tournage-au-maroc).

## Ce qui fait varier le budget

Sans grille tarifaire universelle, les postes qui pèsent dans un devis de production sont toujours les mêmes :

- Le nombre de **jours de tournage** et de lieux, et les déplacements entre villes
- La taille de l'**équipe** (réalisation, image, son, lumière, assistanat, maquillage)
- Les **intervenants** : collaborateurs, comédiens, voix off professionnelle
- Le **matériel spécifique** : drone, stabilisateurs, éclairage lourd, prompteur
- La **post-production** : animation, effets, étalonnage avancé, musique originale
- Le nombre de **versions** linguistiques et de formats livrés

## Quelques réalisations

Nous avons réalisé pour [Auto Hall à Béni Mellal](/fr/works/auto-hall-video-series) une série de vidéos incarnées mêlant interviews, présentations de véhicules et plans d'intérieur, et pour l'[École EFCA](/fr/works/efca-school-film) un film promotionnel tourné au sol et en aérien sur le boulevard Hassan II. Notre activité de production a commencé en 2018 avec des clips musicaux à Casablanca, et couvre aujourd'hui les films institutionnels, spots, interviews et contenus pour les réseaux sociaux.

Vous préparez un film d'entreprise ? [Parlez-nous de votre projet](/fr/contact) : nous vous proposons une note d'intention et un devis détaillé par poste. Découvrez aussi notre offre de [production audiovisuelle](/fr/services/media-production).

## FAQ

### Combien de temps faut-il pour produire un film institutionnel ?
Le délai dépend surtout de la validation du scénario, de la disponibilité des intervenants et des autorisations de tournage. Une fois le tournage réalisé, le montage et les corrections prennent généralement quelques semaines.

### Faut-il des comédiens ou nos propres collaborateurs ?
Vos collaborateurs apportent de l'authenticité, surtout en interview. Les comédiens sont utiles pour des scènes jouées ou un texte exigeant. Beaucoup de films combinent les deux.

### Peut-on utiliser n'importe quelle musique ?
Non. Une musique doit être utilisée avec une licence adaptée à votre diffusion, ou composée spécialement. Nous utilisons des musiques sous licence ou originales pour éviter tout blocage sur les plateformes.

### Pouvez-vous livrer plusieurs langues ?
Oui. Nous livrons des versions sous-titrées ou avec voix off en français, en arabe, en darija ou en anglais, et adaptons les textes à l'écran à chaque langue, y compris l'arabe de droite à gauche.`,
    },
    en: {
      title: "Corporate video in Morocco: how to make a film that works",
      excerpt: "Goal, script, shooting, editing and distribution: a step-by-step method for a successful corporate film or company video in Morocco.",
      seo_title: "Corporate Video Production in Morocco | PSIPROD",
      seo_description: "Corporate film production in Morocco: production steps, length, formats, filming permits and what drives the budget. Tell us about your next video.",
      seo_keywords: "corporate video Morocco, video production company Casablanca, corporate film production Morocco, company video Casablanca, promotional video Morocco, film production Morocco, interview video, video production agency",
      body: `A good corporate film does not try to say everything your company does. It delivers one clear message to one audience, in the format where that audience will actually watch it. In Morocco, this often means planning several languages, several lengths and vertical cuts for social media from the writing stage. Here is the method we follow, from the first question to the delivered file, with the factors that move the schedule and the budget.

## Corporate film, brand film or product video: what do you need?

The terms overlap, but the goals differ:

- **A corporate film** presents the company, its mission, its trades and its people. It is used on the website, at trade fairs, in meetings with partners or investors, and for recruitment.
- **A brand film** aims for emotion rather than information: it sets a mood and a promise.
- **A product or service video** shows an offer concretely: how it is used and what it brings.
- **Interviews and testimonials** give a voice to your customers, executives or staff; they are often the most credible content of all.

One shoot can feed several of these formats if it is planned that way from the start, which is one of the best ways to make your budget go further.

## Before filming: five questions behind every good film

1. **Who should watch it?** Customers, institutional partners, candidates, the general public: tone and language follow.
2. **What should they remember?** One strong idea beats a list of figures.
3. **Where will it be shown?** Website, trade-fair screen, LinkedIn, Instagram, sales presentation.
4. **In which languages?** French, Arabic, Darija, English: voice-over, subtitles or separate versions.
5. **Who approves?** Naming the decision-maker early avoids rewriting the film after the shoot.

## The production steps

1. **Brief and creative treatment.** We restate the goal and propose an angle, a tone and visual references.
2. **Script or interview guide.** The voice-over text, the film's structure and the interview questions are approved before preparation starts.
3. **Scouting and permits.** Choosing locations, checking light and sound constraints, requesting access and authorisations.
4. **Pre-production.** Shooting plan, list of speakers, casting if needed, equipment and logistics.
5. **Shooting.** One or more days depending on locations and speakers, with a crew sized for the project.
6. **Editing.** A first cut, then changes according to the rounds included in the quote.
7. **Grading, mixing and graphics.** Consistent colour, clean sound, licensed music, titles and [motion design](/en/blog/motion-design-maroc) in your brand colours.
8. **Versions and delivery.** Long and short cuts, horizontal, vertical and square formats, subtitles, files for web and projection.

## Length and formats: plan distribution while writing

There is no universal ideal length, but there is a simple rule: **the colder the audience, the shorter the film.** A homepage video or a meeting opener should stay concise; a film for partners who are already interested can take more time to explain.

On social media, many videos are watched with the sound off, so subtitles and on-screen text are essential. Also plan short vertical clips for Instagram, TikTok and stories, and a version without voice-over for trade-fair screens.

## Interviews and testimonials: putting your people at ease

- Send the topics in advance, not a script to memorise
- Let each speaker use the language they are most natural in, then subtitle
- Choose a quiet place, simple clothing, and allow time to build trust
- Film people at work too: those shots make the message concrete in the edit

## Filming in Morocco: permits and logistics

Filming in public spaces, at certain sites or with a drone requires authorisations that must be anticipated. The [Centre Cinématographique Marocain](https://www.ccm.ma) oversees filming authorisations, and every private or public location (factory, mall, monument, government building) has its own access conditions. Aerial drone footage is particularly regulated and must be prepared well ahead.

PSIPROD holds a filming certificate and shooting authorisation issued by the CCM, shown on our [team page](/en/team), and we build these steps into the production schedule. For a production coming from abroad, read our guide to [filming in Morocco](/en/blog/tournage-au-maroc).

## What drives the budget

There is no universal price list, but the items that weigh in a production quote are always the same:

- The number of **shooting days** and locations, and travel between cities
- The **crew** size (direction, camera, sound, lighting, assistants, make-up)
- The **talent**: employees, actors, professional voice-over
- **Specific equipment**: drone, gimbals, heavy lighting, teleprompter
- **Post-production**: animation, effects, advanced grading, original music
- The number of **language versions** and formats delivered

## Selected work

For [Auto Hall in Beni Mellal](/en/works/auto-hall-video-series) we produced a series of presenter-led videos combining interviews, vehicle walkarounds and cinematic interior shots, and for [EFCA school](/en/works/efca-school-film) a promotional film shot on the ground and from the air on Boulevard Hassan II. Our production work started in 2018 with music videos in Casablanca and now covers corporate films, commercials, interviews and social media content.

Preparing a company film? [Tell us about your project](/en/contact) and we will send a creative treatment and a quote itemised by line. See also our [media production](/en/services/media-production) service.

## FAQ

### How long does it take to produce a corporate film?
It depends mostly on script approval, speaker availability and filming permits. Once the shoot is done, editing and changes usually take a few weeks.

### Should we use actors or our own employees?
Employees bring authenticity, especially in interviews. Actors help with scripted scenes or demanding lines. Many films combine both.

### Can we use any music we like?
No. Music must be licensed for your type of distribution, or composed specifically. We use licensed or original music to avoid any blocking on platforms.

### Can you deliver several languages?
Yes. We deliver subtitled or voiced versions in French, Arabic, Darija or English, and adapt on-screen text to each language, including right-to-left Arabic.`,
    },
    ar: {
      title: "الفيلم المؤسساتي في المغرب: كيف تنجح فيديو مؤسستك؟",
      excerpt: "الهدف والسيناريو والتصوير والمونتاج والنشر: منهجية خطوة بخطوة لإنجاح فيلم مؤسساتي أو فيديو تعريفي بمؤسستك في المغرب.",
      seo_title: "إنتاج فيلم مؤسساتي وفيديو للشركات في المغرب | PSIPROD",
      seo_description: "إنتاج الفيلم المؤسساتي في المغرب: مراحل الإنتاج والمدة والصيغ وتراخيص التصوير والعوامل التي تحدد الميزانية. حدّثنا عن مشروع الفيديو الخاص بمؤسستك.",
      seo_keywords: "فيلم مؤسساتي المغرب, إنتاج سمعي بصري المغرب, شركة إنتاج فيديو الدار البيضاء, فيديو تعريفي للشركات, تصوير فيديو الدار البيضاء, فيديو ترويجي للمؤسسات, مدة الفيلم المؤسساتي",
      body: `الفيلم المؤسساتي الجيد لا يحكي كل ما تقوم به مؤسستك، بل يوصل رسالة واضحة إلى جمهور محدد، بالصيغة التي سيشاهده بها هذا الجمهور فعلاً. وفي المغرب يعني ذلك غالباً التخطيط منذ مرحلة الكتابة لعدة لغات وعدة مدد ونسخ عمودية لمواقع التواصل الاجتماعي. إليك المنهجية التي نتبعها، من السؤال الأول إلى تسليم الملف النهائي، مع العوامل التي تؤثر في الجدول الزمني والميزانية.

## فيلم مؤسساتي أم فيلم علامة أم فيديو منتج؟

تتداخل المصطلحات، لكن الأهداف تختلف:

- **الفيلم المؤسساتي** يقدّم المؤسسة ورسالتها ومهنها وفرقها، ويُستعمل في الموقع الإلكتروني والمعارض واللقاءات مع الشركاء أو المستثمرين وفي التوظيف.
- **فيلم العلامة** يبحث عن التأثير العاطفي أكثر من المعلومة، فيرسّخ عالماً ووعداً.
- **فيديو المنتج أو الخدمة** يعرض العرض بشكل ملموس: كيف يُستعمل وما الذي يضيفه.
- **المقابلات والشهادات** تمنح الكلمة لعملائك أو مسيريك أو موظفيك، وهي في الغالب أكثر المحتويات مصداقية.

ويمكن لتصوير واحد أن يغذي عدة صيغ من هذه إذا خُطط له منذ البداية، وهي من أفضل الطرق لتحقيق أقصى استفادة من ميزانيتك.

## قبل التصوير: خمسة أسئلة تصنع فيلماً جيداً

1. **من يجب أن يشاهد الفيلم؟** العملاء، الشركاء المؤسساتيون، المرشحون للتوظيف، عموم الجمهور: ومن ذلك تُستمد النبرة واللغة.
2. **ماذا يجب أن يتذكر هذا الجمهور؟** فكرة قوية واحدة أفضل من قائمة أرقام.
3. **أين سيُعرض؟** الموقع الإلكتروني، شاشة معرض، LinkedIn، Instagram، عرض تجاري.
4. **بأي لغات؟** الفرنسية، العربية، الدارجة، الإنجليزية: تعليق صوتي أو ترجمة مكتوبة أو نسخ منفصلة.
5. **من يصادق؟** تحديد صاحب القرار مبكراً يجنّبك إعادة كتابة الفيلم بعد التصوير.

## مراحل الإنتاج

1. **الملخص ومذكرة النوايا.** نعيد صياغة الهدف ونقترح زاوية معالجة ونبرة ومراجع بصرية.
2. **السيناريو أو دليل المقابلات.** يُصادَق على نص التعليق الصوتي وبنية الفيلم وأسئلة المقابلات قبل أي تحضير.
3. **معاينة المواقع والتراخيص.** اختيار الأماكن، ودراسة إكراهات الإضاءة والصوت، وطلب الولوج والتراخيص.
4. **التحضير.** خطة التصوير، ولائحة المتدخلين، واختيار الممثلين عند الحاجة، والمعدات واللوجستيك.
5. **التصوير.** يوم أو عدة أيام حسب الأماكن والمتدخلين، بفريق يناسب حجم المشروع.
6. **المونتاج.** نسخة أولى، ثم تعديلات حسب عدد الجولات المتفق عليها في عرض السعر.
7. **تصحيح الألوان والمزج الصوتي والرسوم.** ألوان متجانسة، وصوت نقي، وموسيقى مرخّصة، وعناوين و[موشن ديزاين](/ar/blog/motion-design-maroc) بألوان علامتك.
8. **النسخ والتسليم.** نسخ طويلة وقصيرة، وصيغ أفقية وعمودية ومربعة، وترجمة مكتوبة، وملفات للويب والعرض.

## المدة والصيغ: فكّر في النشر منذ الكتابة

لا توجد مدة مثالية تصلح للجميع، لكن هناك قاعدة بسيطة: **كلما كان الجمهور أقل معرفة بك، وجب أن يكون الفيلم أقصر.** فالفيديو المعروض في الصفحة الرئيسية أو في بداية اجتماع يستحسن أن يبقى موجزاً، أما الفيلم الموجّه إلى شركاء مهتمين أصلاً فيمكنه أن يأخذ وقتاً أطول في الشرح.

وفي مواقع التواصل الاجتماعي، يُشاهَد جزء كبير من الفيديوهات دون صوت، لذا تصبح الترجمة المكتوبة والنصوص على الشاشة ضرورية. خطّط أيضاً لمقاطع عمودية قصيرة لـ Instagram وTikTok والقصص، ولنسخة دون تعليق صوتي لشاشات المعارض.

## المقابلات والشهادات: كيف تريح فرقك أمام الكاميرا

- أرسل المحاور مسبقاً، لا نصاً للحفظ
- دع كل متدخل يتحدث باللغة التي يرتاح إليها أكثر، ثم أضف الترجمة
- اختر مكاناً هادئاً ولباساً بسيطاً، وخصّص وقتاً لبناء الثقة
- صوّر أيضاً حركات المهنة، فهي تجعل الرسالة ملموسة عند المونتاج

## التصوير في المغرب: التراخيص واللوجستيك

يتطلب التصوير في الفضاء العام أو في بعض المواقع أو بطائرة مسيّرة تراخيص يجب الاستعداد لها مسبقاً. ويؤطر [المركز السينمائي المغربي](https://www.ccm.ma) تراخيص التصوير، كما أن لكل مكان خاص أو عام (مصنع، مركز تجاري، معلمة، إدارة) شروط ولوجه الخاصة. أما التصوير الجوي بالطائرات المسيّرة فيخضع لتنظيم صارم ويُحضَّر له قبل وقت كافٍ.

تتوفر PSIPROD على شهادة وترخيص للتصوير صادرين عن المركز السينمائي المغربي، معروضين في [صفحة فريقنا](/ar/team)، وندمج هذه الإجراءات في الجدول الزمني للإنتاج. وإذا كنت تمثل إنتاجاً قادماً من الخارج، فاقرأ دليلنا حول [التصوير في المغرب](/ar/blog/tournage-au-maroc).

## ما الذي يحدد الميزانية؟

لا توجد لائحة أسعار موحدة، لكن البنود المؤثرة في عرض سعر الإنتاج تبقى نفسها دائماً:

- عدد **أيام التصوير** والمواقع، والتنقل بين المدن
- حجم **الفريق** (الإخراج، الصورة، الصوت، الإضاءة، المساعدون، التجميل)
- **المتدخلون**: موظفون أو ممثلون أو تعليق صوتي احترافي
- **المعدات الخاصة**: طائرة مسيّرة، أجهزة تثبيت، إضاءة ثقيلة، جهاز ملقّن
- **ما بعد الإنتاج**: رسوم متحركة، مؤثرات، تصحيح ألوان متقدم، موسيقى أصلية
- عدد **النسخ اللغوية** والصيغ المسلَّمة

## من أعمالنا

أنجزنا لفائدة [Auto Hall ببني ملال](/ar/works/auto-hall-video-series) سلسلة فيديوهات يقدّمها متحدثون، تجمع بين المقابلات وتقديم السيارات ولقطات داخلية سينمائية، ولفائدة [مدرسة EFCA](/ar/works/efca-school-film) فيلماً ترويجياً صُوّر من الأرض ومن الجو في شارع الحسن الثاني. وقد بدأ نشاطنا في الإنتاج سنة 2018 بالكليبات الموسيقية في الدار البيضاء، ويشمل اليوم الأفلام المؤسساتية والوصلات الإشهارية والمقابلات ومحتوى مواقع التواصل.

هل تستعد لإنتاج فيلم لمؤسستك؟ [حدّثنا عن مشروعك](/ar/contact)، وسنرسل إليك مذكرة نوايا وعرض سعر مفصلاً حسب كل بند. واكتشف أيضاً خدمة [الإنتاج السمعي البصري](/ar/services/media-production).

## الأسئلة الشائعة

### كم يستغرق إنتاج فيلم مؤسساتي؟
تتوقف المدة أساساً على المصادقة على السيناريو، وتوفر المتدخلين، وتراخيص التصوير. وبعد إنجاز التصوير، يستغرق المونتاج والتعديلات عادة بضعة أسابيع.

### هل نستعين بممثلين أم بموظفينا؟
يضفي موظفوك المصداقية، خصوصاً في المقابلات، بينما يفيد الممثلون في المشاهد المؤداة أو النصوص المتطلبة. وكثير من الأفلام تجمع بين الاثنين.

### هل يمكن استعمال أي موسيقى؟
لا. يجب استعمال الموسيقى بترخيص يناسب طريقة النشر، أو تأليفها خصيصاً للفيلم. ونحن نعتمد موسيقى مرخّصة أو أصلية لتفادي أي حجب على المنصات.

### هل يمكنكم تسليم عدة لغات؟
نعم. نسلّم نسخاً مترجمة كتابياً أو بتعليق صوتي بالفرنسية أو العربية أو الدارجة أو الإنجليزية، ونكيّف النصوص على الشاشة مع كل لغة، بما في ذلك العربية من اليمين إلى اليسار.`,
    },
  },
  /* ------------------------------------------------------------------ 4. tournage au Maroc / production services Morocco (English-first) */
  {
    slug: 'tournage-au-maroc',
    service: 'media-production',
    cover: '/media/blog/tournage-au-maroc.webp',
    published_at: '2026-11-04',
    author: 'PSIPROD',
    featured: false,
    tags: 'Tournage, Production services, CCM, Maroc, Casablanca',
    fr: {
      title: "Tournage au Maroc : le guide pour les productions étrangères",
      excerpt: "Autorisations du CCM, décors, drones, matériel, équipes et calendrier : ce qu'une production étrangère doit savoir avant de tourner au Maroc.",
      seo_title: "Tournage au Maroc : le guide des productions étrangères",
      seo_description: "Tourner au Maroc : autorisation du CCM, décors, drones, import de matériel, équipes locales et calendrier. Le guide pour préparer votre production.",
      seo_keywords: "tournage au Maroc, autorisation de tournage Maroc, production exécutive Maroc, société de production Casablanca, décors de tournage Maroc, tournage drone Maroc, fixer Maroc, studios Ouarzazate",
      body: `Pour tourner au Maroc, une production étrangère doit obtenir une autorisation de tournage délivrée par le Centre Cinématographique Marocain (CCM), en passant en pratique par une société de production marocaine qui dépose la demande et sert d'interlocuteur local. S'ajoutent les autorisations propres à chaque lieu, des règles strictes pour les drones, l'importation temporaire du matériel et un calendrier à adapter au climat et aux fêtes religieuses. Ce guide résume ce qu'il faut anticiper, sans remplacer les textes officiels, qui évoluent.

## Pourquoi tourner au Maroc ?

Le Maroc offre une densité de décors rare à quelques heures de route les uns des autres : côte atlantique et méditerranéenne, montagnes de l'Atlas, dunes et regs du Sahara, médinas des villes impériales, architecture Art déco et quartiers d'affaires de Casablanca, ports et kasbahs. Ouarzazate et ses studios, comme Aït-Ben-Haddou ou Essaouira, ont accueilli de nombreuses productions internationales, de Gladiator à Game of Thrones.

S'y ajoutent des équipes techniques expérimentées, une forte habitude des tournages étrangers et un fuseau horaire proche de l'Europe : le pays est revenu à l'heure GMT en septembre 2026.

Pour les films publicitaires et les tournages corporate, Casablanca est souvent le point de départ logique : aéroport international, hôtels, loueurs de matériel, studios et décors variés, de l'architecture coloniale du centre-ville aux tours de Casablanca Finance City et à la corniche d'Aïn Diab. Rabat, Tanger et Marrakech complètent l'offre urbaine, tandis que le sud concentre les grands espaces. Construire le plan de travail par zones géographiques limite les déplacements, qui restent l'un des principaux postes de coût et de fatigue pour les équipes.

## L'autorisation de tournage du CCM

Le [CCM](https://www.ccm.ma) encadre les tournages cinématographiques et audiovisuels au Maroc. Pour une production étrangère, le dossier est généralement porté par une société de production marocaine. Les pièces demandées comprennent en règle générale :

- Le synopsis ou le scénario du projet
- La liste de l'équipe et des intervenants étrangers
- Le plan de travail : dates, villes et lieux de tournage
- La liste du matériel et, le cas échéant, des véhicules ou drones

Déposez votre demande le plus tôt possible : le délai dépend du projet, de la saison et des lieux demandés. Les exigences précises et les formulaires en vigueur sont à vérifier auprès du CCM ou de votre partenaire local.

## Lieux, monuments et propriétés privées

L'autorisation générale ne remplace pas l'accord de chaque lieu. Les sites patrimoniaux, les gares, aéroports, administrations, établissements privés et certains quartiers demandent des autorisations spécifiques, parfois auprès de plusieurs interlocuteurs. Les lieux de culte imposent des règles particulières. Dans les médinas, prévoyez des renforts pour la gestion du public et respectez le droit à l'image : toute personne reconnaissable filmée de près doit donner son accord écrit.

## Drones et prises de vue aériennes

Les drones sont très réglementés au Maroc. Leur importation et leur utilisation nécessitent des autorisations préalables, et un appareil non déclaré peut être retenu à la frontière. Si votre film prévoit des plans aériens, intégrez-les dès le dossier initial et passez par un partenaire local habitué à ces démarches ; il est souvent plus simple de travailler avec un opérateur et un appareil déjà autorisés sur place.

## Importer son matériel… ou le louer sur place

Le matériel de tournage entre en régime d'admission temporaire auprès des douanes marocaines. Préparez une liste détaillée (désignation, numéros de série, valeurs) et conservez-la avec l'équipe. Pour alléger la logistique, une partie du matériel (caméras, optiques, lumière, machinerie, véhicules techniques) peut être louée au Maroc.

## Équipes, casting et langues

Les équipes locales couvrent tous les postes : production, régie, image, son, lumière, machinerie, maquillage, costumes, décoration. Le casting peut s'appuyer sur des comédiens et figurants marocains. Côté langues, l'arabe dialectal (darija) et l'amazighe sont parlés au quotidien, le français est largement utilisé dans les affaires, l'espagnol dans le nord, et l'anglais progresse. Un régisseur ou fixer bilingue reste indispensable sur le terrain.

## Saisons, météo et calendrier

- **Climat.** L'été est très chaud dans le sud et le désert ; l'hiver peut apporter de la neige sur les cols de l'Atlas. Le printemps et l'automne offrent souvent les conditions les plus confortables.
- **Ramadan.** Les horaires de travail changent et l'énergie des équipes aussi : adaptez le plan de travail.
- **Fêtes religieuses.** Leurs dates suivent le calendrier lunaire et avancent chaque année ; vérifiez-les avant de fixer vos dates.
- **Vendredi.** La mi-journée du vendredi est consacrée à la prière dans de nombreux lieux.

## Les incitations financières

Le Maroc a mis en place un dispositif d'incitation pour les productions étrangères, sous forme de remboursement d'une partie des dépenses éligibles engagées localement. Les conditions, plafonds et procédures sont fixés par la réglementation en vigueur et gérés par le CCM : renseignez-vous dès la phase de financement.

## Checklist de préparation

1. Choisir une société de production marocaine partenaire
2. Constituer le dossier CCM (synopsis, équipe, plan de travail, matériel)
3. Lister les lieux et demander les autorisations spécifiques
4. Anticiper les prises de vue par drone
5. Préparer la liste du matériel pour la douane, ou réserver la location sur place
6. Recruter les équipes locales, le casting et les interprètes
7. Caler le planning sur le climat, le Ramadan et les fêtes
8. Prévoir assurances, sécurité et autorisations de droit à l'image

## Comment PSIPROD accompagne les productions

Société de production basée à Casablanca, PSIPROD est titulaire d'un certificat et d'une autorisation de tournage délivrés par le CCM, présentés sur notre [page équipe](/fr/team). Nous pouvons être votre partenaire local : coordination des autorisations, repérages, équipes techniques, matériel, prises de vue aériennes autorisées et post-production. Nos équipes ont notamment filmé au sol et en aérien pour le [film de l'École EFCA](/fr/works/efca-school-film) à Béni Mellal. Pour les entreprises marocaines, notre guide du [film institutionnel](/fr/blog/film-institutionnel-maroc) détaille la méthode de production.

Vous préparez un tournage au Maroc ? [Écrivez-nous](/fr/contact) en indiquant vos dates, vos lieux et le format du projet ; découvrez aussi notre offre de [production audiovisuelle](/fr/services/media-production).

## FAQ

### Une production étrangère doit-elle passer par une société marocaine ?
En pratique, oui : la demande d'autorisation est portée par une société de production marocaine, qui devient votre interlocuteur auprès du CCM et des autorités locales.

### Combien de temps faut-il pour obtenir une autorisation ?
Il n'existe pas de délai unique : il dépend du projet, des lieux et de la période. Plus le dossier est complet et déposé tôt, plus le calendrier est sûr.

### Peut-on tourner avec un drone ?
Oui, sous réserve d'autorisations spécifiques obtenues avant le tournage. N'apportez jamais un drone sans que les démarches aient été validées.

### Faut-il une autorisation pour filmer dans la rue ?
Oui, le tournage professionnel dans l'espace public est encadré. Les lieux privés et les sites sensibles demandent en plus l'accord de leurs responsables.`,
    },
    en: {
      title: "Filming in Morocco: a production services guide for foreign crews",
      excerpt: "CCM filming permits, locations, drones, equipment, local crews and scheduling: what a foreign production needs to know before shooting in Morocco.",
      seo_title: "Filming in Morocco: Production Services Guide | PSIPROD",
      seo_description: "Planning to film in Morocco? CCM shooting permits, locations, drones, equipment import, local crews and scheduling explained for foreign productions.",
      seo_keywords: "filming in Morocco, production services Morocco, Morocco film permit, shooting in Morocco, film fixer Morocco, Morocco film locations, drone filming permit Morocco, Casablanca production company, Ouarzazate film studios",
      body: `To film in Morocco, a foreign production needs a shooting authorisation from the Centre Cinématographique Marocain (CCM), and in practice it applies through a Moroccan production company that files the request and acts as the local counterpart. On top of that come location-specific permissions, strict rules for drones, temporary import of equipment and a schedule that must work with the climate and the religious calendar. This guide summarises what to anticipate. It does not replace the official texts, which change over time, but it will help you ask the right questions early.

## Why film in Morocco?

Morocco packs an unusual density of looks within a few hours' drive of each other: Atlantic and Mediterranean coastlines, the Atlas mountains, Saharan dunes and stony desert, the medinas of the imperial cities, Casablanca's Art Deco downtown and modern business districts, harbours and kasbahs. Ouarzazate and its studios, Aït-Ben-Haddou and Essaouira have hosted many international productions, from Gladiator to Game of Thrones.

Add experienced technical crews, a long habit of hosting foreign shoots and a time zone close to Europe: the country returned to GMT in September 2026.

For commercials and corporate shoots, Casablanca is often the logical base: an international airport, hotels, equipment rental houses, studios and varied backdrops, from the colonial-era architecture of the city centre to the towers of Casablanca Finance City and the Aïn Diab seafront. Rabat, Tangier and Marrakech complete the urban options, while the south offers the wide-open landscapes. Building the schedule by geographic zone keeps travel down, and travel remains one of the main sources of cost and fatigue for a crew.

## The CCM shooting authorisation

The [CCM](https://www.ccm.ma) oversees film and audiovisual shooting in Morocco. For a foreign production, the application is generally carried by a Moroccan production company. The file usually includes:

- The synopsis or script of the project
- The list of crew members and foreign participants
- The shooting schedule: dates, cities and locations
- The equipment list and, where relevant, vehicles or drones

Apply as early as you can: processing time depends on the project, the season and the locations requested. Exact requirements and current forms should be checked with the CCM or your local partner.

## Locations, monuments and private property

The general authorisation does not replace each location's own approval. Heritage sites, train stations, airports, government buildings, private businesses and some neighbourhoods require specific permissions, sometimes from several authorities. Places of worship have their own rules. In the medinas, plan extra staff to manage passers-by, and respect image rights: anyone recognisable filmed at close range should sign a release.

## Drones and aerial shots

Drones are tightly regulated in Morocco. Importing and flying one requires prior authorisation, and an undeclared drone can be held at the border. If your film needs aerial shots, include them in the initial application and work with a local partner used to the process; it is often simpler to hire an operator and an aircraft that are already authorised in the country.

## Bringing equipment, or renting locally

Filming equipment enters Morocco under temporary admission with Moroccan customs. Prepare a detailed list (description, serial numbers, values) and keep it with the crew. To lighten logistics, part of the kit (cameras, lenses, lighting, grip, technical vehicles) can be rented in Morocco.

## Crews, casting and languages

Local crews cover every department: production, locations, camera, sound, lighting, grip, make-up, costume and set dressing. Casting can draw on Moroccan actors and extras. As for languages, Moroccan Arabic (Darija) and Amazigh are spoken day to day, French is widely used in business, Spanish in the north, and English is growing. A bilingual location manager or fixer remains essential on the ground.

## Seasons, weather and the calendar

- **Climate.** Summers are very hot in the south and the desert; winter can bring snow to the Atlas passes. Spring and autumn often offer the most comfortable conditions.
- **Ramadan.** Working hours change and so does crew energy: adapt the shooting plan accordingly.
- **Religious holidays.** Their dates follow the lunar calendar and move every year; check them before locking your schedule.
- **Fridays.** Midday on Friday is dedicated to prayer in many places.

## Financial incentives

Morocco has introduced an incentive scheme for foreign productions, in the form of a rebate on part of the eligible spending made locally. Conditions, caps and procedures are set by the regulations in force and managed by the CCM, so look into them during financing, not after the shoot.

## Pre-production checklist

1. Choose a Moroccan production partner
2. Build the CCM file (synopsis, crew, schedule, equipment)
3. List locations and request specific permissions
4. Plan drone shots and their authorisations early
5. Prepare the equipment list for customs, or book local rentals
6. Hire local crew, casting and interpreters
7. Fit the schedule around weather, Ramadan and holidays
8. Arrange insurance, safety and image-rights releases

## How PSIPROD supports productions

PSIPROD is a production company based in Casablanca and holds a filming certificate and shooting authorisation issued by the CCM, shown on our [team page](/en/team). We can act as your local partner: permit coordination, scouting, technical crews, equipment, authorised aerial filming and post-production. Our crews have, for example, filmed on the ground and from the air for the [EFCA school film](/en/works/efca-school-film) in Beni Mellal. For Moroccan companies, our guide to [corporate films](/en/blog/film-institutionnel-maroc) explains our production method.

Planning a shoot in Morocco? [Write to us](/en/contact) with your dates, locations and format, and see our [media production](/en/services/media-production) service.

## FAQ

### Does a foreign production need a Moroccan company?
In practice, yes: the authorisation request is carried by a Moroccan production company, which becomes your counterpart with the CCM and local authorities.

### How long does a filming permit take?
There is no single answer: it depends on the project, the locations and the time of year. The more complete and the earlier the application, the safer the schedule.

### Can we fly a drone?
Yes, provided specific authorisations are obtained before the shoot. Never bring a drone before the paperwork has been approved.

### Do we need a permit to film in the street?
Yes, professional filming in public spaces is regulated. Private venues and sensitive sites also require the consent of whoever manages them.

### Which cities can you cover?
Crews travel across the country, from Casablanca and Rabat to Marrakech, Ouarzazate, Fès, Tangier, Essaouira and the desert regions.`,
    },
    ar: {
      title: "التصوير في المغرب: دليل الإنتاجات الأجنبية",
      excerpt: "تراخيص المركز السينمائي المغربي، ومواقع التصوير، والطائرات المسيّرة، والمعدات، والفرق المحلية، والتقويم: ما يجب أن يعرفه أي إنتاج أجنبي قبل التصوير في المغرب.",
      seo_title: "التصوير في المغرب: دليل الإنتاجات الأجنبية | PSIPROD",
      seo_description: "تخطط للتصوير في المغرب؟ ترخيص المركز السينمائي المغربي ومواقع التصوير والطائرات المسيّرة وإدخال المعدات والفرق المحلية والجدولة، في دليل عملي واحد.",
      seo_keywords: "التصوير في المغرب, ترخيص التصوير المغرب, المركز السينمائي المغربي, شركة إنتاج الدار البيضاء, مواقع التصوير في المغرب, التصوير بالطائرة المسيرة المغرب, استوديوهات ورزازات",
      body: `للتصوير في المغرب، يحتاج أي إنتاج أجنبي إلى ترخيص تصوير يمنحه المركز السينمائي المغربي، ويتم ذلك عملياً عبر شركة إنتاج مغربية تودع الطلب وتكون المحاور المحلي. ويضاف إلى ذلك ترخيص كل موقع على حدة، وقواعد صارمة بشأن الطائرات المسيّرة، والإدخال المؤقت للمعدات، وجدول زمني يراعي المناخ والتقويم الديني. يلخص هذا الدليل ما يجب الاستعداد له، دون أن يغني عن النصوص الرسمية التي تتطور باستمرار.

## لماذا التصوير في المغرب؟

يوفر المغرب تنوعاً نادراً في المشاهد على مسافة ساعات قليلة من بعضها: سواحل أطلسية ومتوسطية، وجبال الأطلس، وكثبان الصحراء وسهولها الحجرية، ومدن عتيقة في الحواضر التاريخية، ووسط الدار البيضاء بعمارته من طراز "آرت ديكو" وأحيائه التجارية الحديثة، وموانئ وقصبات. وقد استقبلت ورزازات واستوديوهاتها، وآيت بن حدو، والصويرة، إنتاجات دولية عديدة، من Gladiator إلى Game of Thrones.

ويضاف إلى ذلك فرق تقنية متمرسة، وخبرة طويلة في استقبال التصوير الأجنبي، وتوقيت قريب من أوروبا، إذ عاد المغرب إلى توقيت GMT في سبتمبر 2026.

وبالنسبة للوصلات الإشهارية وتصوير المؤسسات، تكون الدار البيضاء في الغالب نقطة الانطلاق المنطقية: مطار دولي، وفنادق، وشركات لكراء المعدات، واستوديوهات، وفضاءات متنوعة تمتد من العمارة الكولونيالية في وسط المدينة إلى أبراج القطب المالي للدار البيضاء وكورنيش عين الذياب. وتكمل الرباط وطنجة ومراكش العرض الحضري، بينما يزخر الجنوب بالفضاءات الواسعة. وتنظيم خطة العمل حسب المناطق الجغرافية يقلّص التنقلات، التي تبقى من أهم مصادر التكلفة والإرهاق بالنسبة للفرق.

## ترخيص التصوير من المركز السينمائي المغربي

يؤطر [المركز السينمائي المغربي](https://www.ccm.ma) التصوير السينمائي والسمعي البصري في المغرب. وبالنسبة للإنتاج الأجنبي، تتولى شركة إنتاج مغربية في الغالب إيداع الملف، الذي يتضمن عادة:

- ملخص المشروع أو السيناريو
- لائحة أعضاء الفريق والمشاركين الأجانب
- خطة العمل: التواريخ والمدن ومواقع التصوير
- لائحة المعدات، وعند الاقتضاء العربات أو الطائرات المسيّرة

أودع طلبك في أقرب وقت ممكن، فمدة المعالجة تتوقف على المشروع والموسم والمواقع المطلوبة. أما المتطلبات الدقيقة والاستمارات المعمول بها فيجب التحقق منها لدى المركز أو لدى شريكك المحلي.

## المواقع والمعالم والأملاك الخاصة

لا يعوّض الترخيص العام موافقة كل موقع على حدة. فالمواقع التراثية ومحطات القطار والمطارات والإدارات والمؤسسات الخاصة وبعض الأحياء تتطلب تراخيص خاصة، أحياناً من عدة جهات. ولأماكن العبادة قواعدها الخاصة. وفي المدن العتيقة، خصّص فريقاً إضافياً لتنظيم المارة، واحترم الحق في الصورة: كل شخص يمكن التعرف عليه ويُصوَّر عن قرب يجب أن يوقّع موافقة كتابية.

## الطائرات المسيّرة والتصوير الجوي

تخضع الطائرات المسيّرة في المغرب لتنظيم صارم، إذ يتطلب إدخالها واستعمالها تراخيص مسبقة، وقد تُحتجز الطائرة غير المصرّح بها عند الحدود. وإذا كان فيلمك يتضمن لقطات جوية، فأدرجها منذ الملف الأولي واعمل مع شريك محلي متمرس في هذه الإجراءات، فكثيراً ما يكون الأسهل الاستعانة بمشغّل وطائرة مرخّصين مسبقاً داخل البلاد.

## إدخال المعدات أو كراؤها محلياً

تدخل معدات التصوير المغرب في إطار نظام القبول المؤقت لدى الجمارك المغربية. حضّر لائحة مفصلة (الوصف، الأرقام التسلسلية، القيم) واحتفظ بها مع الفريق. ولتخفيف اللوجستيك، يمكن كراء جزء من المعدات داخل المغرب: الكاميرات والعدسات والإضاءة ومعدات الحركة والعربات التقنية.

## الفرق والممثلون واللغات

تغطي الفرق المحلية جميع المهن: الإنتاج، وإدارة المواقع، والصورة، والصوت، والإضاءة، ومعدات الحركة، والتجميل، والملابس، والديكور. ويمكن الاعتماد على ممثلين وكومبارس مغاربة. أما لغوياً، فالدارجة والأمازيغية لغتا الحياة اليومية، والفرنسية مستعملة على نطاق واسع في الأعمال، والإسبانية في الشمال، والإنجليزية في تقدم مستمر. ويبقى وجود مدير مواقع أو منسق محلي يتقن اللغتين أمراً لا غنى عنه في الميدان.

## المواسم والطقس والتقويم

- **المناخ.** الصيف شديد الحرارة في الجنوب والصحراء، والشتاء قد يحمل الثلوج إلى ممرات الأطلس، بينما يوفر الربيع والخريف غالباً أنسب الظروف.
- **رمضان.** تتغير مواعيد العمل وطاقة الفرق، فكيّف خطة التصوير وفقاً لذلك.
- **الأعياد الدينية.** تتبع تواريخها التقويم القمري وتتقدم كل سنة، فتحقق منها قبل تثبيت مواعيدك.
- **يوم الجمعة.** يُخصَّص منتصف نهار الجمعة للصلاة في أماكن كثيرة.

## الحوافز المالية

وضع المغرب آلية تحفيزية لفائدة الإنتاجات الأجنبية في شكل استرجاع جزء من النفقات المؤهلة المصروفة محلياً. وتحدد الشروط والسقوف والإجراءات وفق التنظيم الجاري به العمل ويدبرها المركز السينمائي المغربي، فاستفسر عنها منذ مرحلة التمويل.

## قائمة التحضير

1. اختيار شركة إنتاج مغربية شريكة
2. إعداد ملف المركز السينمائي (الملخص، الفريق، خطة العمل، المعدات)
3. حصر المواقع وطلب التراخيص الخاصة بها
4. التخطيط المبكر للقطات الجوية وتراخيصها
5. تحضير لائحة المعدات للجمارك أو حجز الكراء المحلي
6. توظيف الفرق المحلية والممثلين والمترجمين
7. ملاءمة الجدول مع الطقس ورمضان والأعياد
8. ترتيب التأمين والسلامة وموافقات الحق في الصورة

## كيف ترافق PSIPROD الإنتاجات

PSIPROD شركة إنتاج مقرها الدار البيضاء، تتوفر على شهادة وترخيص للتصوير صادرين عن المركز السينمائي المغربي، معروضين في [صفحة فريقنا](/ar/team). ويمكننا أن نكون شريكك المحلي: تنسيق التراخيص، ومعاينة المواقع، والفرق التقنية، والمعدات، والتصوير الجوي المرخّص، وما بعد الإنتاج. وقد صوّرت فرقنا مثلاً من الأرض ومن الجو [فيلم مدرسة EFCA](/ar/works/efca-school-film) ببني ملال. أما المؤسسات المغربية، فيشرح لها دليلنا حول [الفيلم المؤسساتي](/ar/blog/film-institutionnel-maroc) منهجيتنا في الإنتاج.

هل تحضّر لتصوير في المغرب؟ [راسلنا](/ar/contact) مع ذكر تواريخك والمواقع وصيغة المشروع، واكتشف خدمة [الإنتاج السمعي البصري](/ar/services/media-production).

## الأسئلة الشائعة

### هل يجب على الإنتاج الأجنبي المرور عبر شركة مغربية؟
عملياً نعم، إذ تتولى شركة إنتاج مغربية تقديم طلب الترخيص، وتصبح محاورك لدى المركز السينمائي المغربي والسلطات المحلية.

### كم يستغرق الحصول على ترخيص التصوير؟
لا توجد مدة موحدة، فهي تتوقف على المشروع والمواقع والفترة. وكلما كان الملف كاملاً ومودَعاً مبكراً، كان الجدول الزمني أكثر أماناً.

### هل يمكن التصوير بطائرة مسيّرة؟
نعم، شرط الحصول على تراخيص خاصة قبل التصوير. ولا تُحضر أبداً طائرة مسيّرة قبل المصادقة على الإجراءات.

### هل يلزم ترخيص للتصوير في الشارع؟
نعم، فالتصوير الاحترافي في الفضاء العام مؤطَّر، كما تتطلب الأماكن الخاصة والمواقع الحساسة موافقة المسؤولين عنها.`,
    },
  },
  /* ------------------------------------------------------------------ 5. identité visuelle / logo / OMPIC */
  {
    slug: 'identite-visuelle-maroc',
    service: 'branding',
    cover: '/media/blog/identite-visuelle-maroc.webp',
    published_at: '2026-11-18',
    author: 'PSIPROD',
    featured: false,
    tags: 'Branding, Identité visuelle, Logo, Charte graphique, OMPIC',
    fr: {
      title: "Identité visuelle et logo au Maroc : du brief au dépôt OMPIC",
      excerpt: "Logo, identité visuelle, charte graphique, version arabe et protection de la marque à l'OMPIC : les étapes d'un projet de branding réussi au Maroc.",
      seo_title: "Identité visuelle & logo au Maroc : guide complet | PSIPROD",
      seo_description: "Créer une identité visuelle au Maroc : étapes, logo bilingue français-arabe, charte graphique, livrables et dépôt de marque à l'OMPIC. Lancez votre projet.",
      seo_keywords: "identité visuelle Maroc, création de logo Maroc, agence branding Casablanca, charte graphique, création logo Casablanca, dépôt de marque OMPIC, logo arabe français, protéger son logo au Maroc",
      body: `Une identité visuelle réussie ne se résume pas à un logo : c'est un système complet (logo, couleurs, typographies, images, ton) pensé pour fonctionner partout, du site web à l'enseigne, en français comme en arabe. Au Maroc, deux points font souvent la différence entre une marque solide et une marque fragile : la qualité de la version arabe et la protection juridique de la marque auprès de l'OMPIC. Voici les étapes d'un projet de branding, les livrables à exiger et les démarches à prévoir.

## Logo, identité visuelle, charte graphique : de quoi parle-t-on ?

- **Le logo** est le signe qui identifie votre marque : un symbole, un logotype (le nom dessiné) ou les deux.
- **L'identité visuelle** regroupe tous les éléments reconnaissables : logo, palette de couleurs, typographies, iconographie, style photo, motifs, mises en page.
- **La charte graphique** est le document qui explique comment utiliser ces éléments : tailles minimales, zones de protection, usages interdits, exemples sur chaque support.

Commander « un logo » sans le reste revient souvent à devoir tout reprendre six mois plus tard, quand arrivent le site, les réseaux sociaux ou la signalétique.

## Les étapes d'un projet de branding

1. **Diagnostic.** Qui êtes-vous, à qui parlez-vous, qui sont vos concurrents et en quoi êtes-vous différent ? Un atelier avec les dirigeants suffit souvent à poser les bases.
2. **Plateforme de marque.** Positionnement, promesse, valeurs, ton de voix et, si nécessaire, nom de la marque.
3. **Pistes créatives.** Deux ou trois directions argumentées, présentées en situation réelle (enseigne, site, réseaux sociaux) plutôt que sur fond blanc.
4. **Développement du logo et du système.** Affinage de la piste retenue, couleurs, typographies, déclinaisons horizontale, verticale, monochrome et icône.
5. **Déclinaisons.** Papeterie, signatures e-mail, modèles de présentation et de publications, signalétique, uniformes, packaging, véhicules.
6. **Charte graphique et fichiers.** Remise du guide d'utilisation et de tous les fichiers sources, organisés et nommés.
7. **Déploiement.** Accompagnement des imprimeurs, des développeurs et de vos équipes pour que la marque soit appliquée correctement.

## Penser bilingue, et souvent trilingue, dès le départ

Beaucoup de marques marocaines ajoutent l'arabe après coup, avec un résultat déséquilibré. Une identité pensée pour le Maroc prévoit dès le départ :

- **Un logotype arabe dessiné en harmonie** avec la version latine (graisse, proportions, rythme), et non une police choisie au hasard
- **Des typographies qui existent en latin et en arabe**, pour que les textes gardent la même allure dans les deux écritures
- **Des mises en page qui s'inversent** de droite à gauche sans perdre leur logique
- **Une translittération cohérente** du nom, surtout s'il vient de la darija ou de l'amazighe
- **Des tests de lisibilité** sur les supports réels : enseigne vue de loin, petite icône d'application, broderie sur un uniforme

## Les livrables à exiger

- Le logo en formats vectoriels (AI, SVG, PDF) et en images (PNG transparent), en couleur, noir et blanc
- Les versions horizontale, verticale, icône et favicon
- Les codes couleur CMJN, RVB, hexadécimal et, si besoin, Pantone
- Les noms et licences des typographies utilisées
- La charte graphique en PDF et les modèles modifiables (présentation, réseaux sociaux, papeterie)
- Une cession écrite des droits d'exploitation sur les créations

Ce dernier point est souvent oublié : prévoyez dans le contrat que les droits d'utilisation du logo et de l'identité vous sont cédés pour tous les supports et tous les territoires utiles à votre activité.

## Protéger votre marque au Maroc : le rôle de l'OMPIC

Un logo non protégé peut être déposé par quelqu'un d'autre. Au Maroc, la protection des marques relève de l'[Office Marocain de la Propriété Industrielle et Commerciale (OMPIC)](https://www.ompic.ma). Quelques repères :

- **Le certificat négatif n'est pas une marque.** Il réserve une dénomination pour immatriculer une société, mais ne protège ni le nom commercial comme marque ni le logo.
- **Faites une recherche d'antériorité** avant de finaliser le nom et le logo, pour vérifier qu'aucune marque proche n'existe déjà dans votre secteur.
- **Déposez la marque dans les bonnes classes.** Les produits et services sont répartis selon la classification internationale de Nice ; un dépôt protège pour les classes choisies.
- **La protection est limitée dans le temps** (dix ans à compter du dépôt) et se renouvelle : notez l'échéance.
- **Pour l'export,** le Maroc est membre du [système de Madrid](https://www.wipo.int/madrid/en/), qui permet d'étendre la protection à d'autres pays à partir d'une demande unique.

Le dépôt se fait au nom de votre entreprise, directement auprès de l'OMPIC ou avec l'aide d'un conseil en propriété industrielle. De notre côté, nous vous livrons les fichiers du logo au format demandé pour le dépôt.

## Les erreurs les plus fréquentes

- Choisir un logo à partir d'un seul écran d'ordinateur, sans le tester en petit et de loin
- Multiplier les couleurs et les effets, difficiles à reproduire en impression ou en broderie
- Copier les codes du leader de son secteur au lieu de s'en distinguer
- Oublier la version arabe, ou la confier à une traduction automatique
- Lancer l'impression avant d'avoir vérifié la disponibilité de la marque

## Quelques identités que nous avons créées

Pour [Proway](/fr/works/proway-branding-guidelines), entreprise technologique casablancaise, nous avons conçu l'identité et la charte graphique complète. Pour [Oxima Digital Academy](/fr/works/oxima-digital-academy-branding), une identité construite autour d'un symbole de toque de diplômé, déclinée jusqu'à l'affichage grand format. Pour [EcoHabitatLux](/fr/works/ecohabitat-lux-brand-identity), une identité complète : logo, campagne, papeterie, signalétique, uniformes et affichage.

Une identité ne vit vraiment que lorsqu'elle est utilisée avec régularité ; notre guide du [community management au Maroc](/fr/blog/community-management-maroc) explique comment la faire exister sur les réseaux sociaux. Vous lancez ou renouvelez votre marque ? [Présentez-nous votre projet](/fr/contact) et découvrez notre offre de [branding et d'identité visuelle](/fr/services/branding).

## FAQ

### Combien de temps faut-il pour créer une identité visuelle ?
Cela dépend du périmètre : un logo avec une charte simple prend moins de temps qu'une identité complète avec nom, plateforme de marque et nombreuses déclinaisons. Le rythme des validations côté entreprise pèse autant que le travail créatif.

### Combien de propositions de logo allez-vous présenter ?
Nous présentons un nombre limité de pistes argumentées plutôt qu'une multitude d'esquisses. Chaque piste est montrée en situation pour faciliter la décision.

### Peut-on moderniser un logo sans perdre sa notoriété ?
Oui. Une refonte progressive conserve les éléments reconnus (couleur, symbole, forme) et corrige ce qui vieillit mal : lisibilité, détails superflus, version arabe, usage sur écran.

### Qui dépose la marque à l'OMPIC ?
Le dépôt est fait au nom de votre entreprise, par vous-même ou par un conseil en propriété industrielle. Nous fournissons les fichiers du logo nécessaires au dossier.`,
    },
    en: {
      title: "Visual identity and logo design in Morocco: from brief to OMPIC",
      excerpt: "Logo, visual identity, brand guidelines, Arabic version and trademark protection with OMPIC: the steps of a successful branding project in Morocco.",
      seo_title: "Visual Identity & Logo Design in Morocco: Guide | PSIPROD",
      seo_description: "Building a visual identity in Morocco: steps, bilingual French-Arabic logo, brand guidelines, deliverables and trademark filing with OMPIC. Start here.",
      seo_keywords: "visual identity Morocco, logo design Morocco, branding agency Casablanca, brand guidelines, logo design Casablanca, trademark registration Morocco OMPIC, Arabic logo design, protect a logo in Morocco",
      body: `A successful visual identity is more than a logo. It is a complete system (logo, colours, typefaces, imagery, tone of voice) designed to work everywhere, from the website to the shop sign, in French as well as Arabic. In Morocco, two things often separate a strong brand from a fragile one: the quality of the Arabic version and the legal protection of the trademark with OMPIC. Here are the steps of a branding project, the deliverables to ask for and the formalities to plan.

## Logo, visual identity, brand guidelines: what is what?

- **The logo** is the sign that identifies your brand: a symbol, a logotype (the name drawn as lettering) or both.
- **The visual identity** covers every recognisable element: logo, colour palette, typefaces, iconography, photo style, patterns and layouts.
- **The brand guidelines** explain how to use those elements: minimum sizes, clear space, forbidden uses and examples on each medium.

Ordering "just a logo" often means redoing everything six months later, when the website, social media or signage come along.

## The steps of a branding project

1. **Discovery.** Who are you, who are you talking to, who are your competitors and what makes you different? A workshop with the leadership team often lays the groundwork.
2. **Brand platform.** Positioning, promise, values, tone of voice and, if needed, the brand name.
3. **Creative routes.** Two or three reasoned directions, shown in real situations (sign, website, social media) rather than on a white background.
4. **Logo and system development.** Refining the chosen route, colours, typefaces, horizontal, stacked, monochrome and icon versions.
5. **Applications.** Stationery, e-mail signatures, presentation and social media templates, signage, uniforms, packaging, vehicles.
6. **Guidelines and files.** Delivery of the usage guide and every source file, organised and named.
7. **Roll-out.** Supporting printers, developers and your teams so the brand is applied correctly.

## Think bilingual, often trilingual, from day one

Many Moroccan brands add Arabic as an afterthought, and the result looks unbalanced. An identity designed for Morocco plans from the start for:

- **An Arabic logotype drawn in harmony** with the Latin one (weight, proportions, rhythm), not a randomly chosen font
- **Typefaces available in both Latin and Arabic**, so texts keep the same look in both scripts
- **Layouts that mirror** right to left without losing their logic
- **Consistent transliteration** of the name, especially when it comes from Darija or Amazigh
- **Legibility tests** on real media: a sign seen from afar, a small app icon, embroidery on a uniform

## Deliverables to ask for

- The logo in vector formats (AI, SVG, PDF) and images (transparent PNG), in colour, black and white
- Horizontal, stacked, icon and favicon versions
- CMYK, RGB, hex and, if needed, Pantone colour codes
- Names and licences of the typefaces used
- The brand guidelines as a PDF and editable templates (presentations, social media, stationery)
- A written transfer of usage rights on the creative work

That last point is often forgotten: make sure the contract assigns you the rights to use the logo and identity on every medium and in every territory your business needs.

## Protecting your brand in Morocco: the role of OMPIC

An unprotected logo can be registered by someone else. In Morocco, trademark protection is handled by the [Moroccan Office of Industrial and Commercial Property (OMPIC)](https://www.ompic.ma). A few pointers:

- **A "certificat négatif" is not a trademark.** It reserves a company name for incorporation, but protects neither the trade name as a mark nor the logo.
- **Run a prior-rights search** before finalising the name and logo, to check that no similar mark already exists in your sector.
- **File in the right classes.** Goods and services are grouped under the international Nice classification, and a filing protects the classes you choose.
- **Protection is limited in time** (ten years from filing) and must be renewed, so note the deadline.
- **For exports,** Morocco is a member of the [Madrid System](https://www.wipo.int/madrid/en/), which lets you extend protection to other countries through a single application.

The filing is made in your company's name, directly with OMPIC or through an industrial property attorney. On our side, we deliver the logo files in the format required for the application.

## Common mistakes

- Choosing a logo on a single computer screen, without testing it small and from a distance
- Piling up colours and effects that are hard to print or embroider
- Copying the codes of the market leader instead of standing apart
- Forgetting the Arabic version, or leaving it to machine translation
- Sending files to print before checking that the trademark is available

## Identities we have created

For [Proway](/en/works/proway-branding-guidelines), a Casablanca technology company, we designed the identity and complete brand guidelines. For [Oxima Digital Academy](/en/works/oxima-digital-academy-branding), an identity built around a friendly graduation-cap symbol, rolled out all the way to billboards. For [EcoHabitatLux](/en/works/ecohabitat-lux-brand-identity), a full identity: logo, campaign, stationery, signage, uniforms and outdoor advertising.

An identity only truly lives when it is used consistently; our guide to [social media management in Morocco](/en/blog/community-management-maroc) explains how to make it exist online. Launching or refreshing your brand? [Tell us about your project](/en/contact) and discover our [branding and visual identity](/en/services/branding) service.

## FAQ

### How long does a visual identity take?
It depends on the scope: a logo with simple guidelines takes less time than a full identity with naming, brand platform and many applications. The pace of approvals on your side matters as much as the creative work.

### How many logo options will you present?
We present a limited number of reasoned routes rather than dozens of sketches. Each route is shown in context to make the decision easier.

### Can we modernise a logo without losing recognition?
Yes. A gradual redesign keeps the recognised elements (colour, symbol, shape) and fixes what has aged badly: legibility, unnecessary detail, the Arabic version, on-screen use.

### Who files the trademark with OMPIC?
The filing is made in your company's name, by you or by an industrial property attorney. We provide the logo files needed for the application.`,
    },
    ar: {
      title: "الهوية البصرية والشعار في المغرب: من الملخص إلى الإيداع",
      excerpt: "الشعار والهوية البصرية ودليل الاستخدام والنسخة العربية وحماية العلامة لدى المكتب المغربي للملكية الصناعية والتجارية: مراحل مشروع هوية ناجح في المغرب.",
      seo_title: "الهوية البصرية وتصميم الشعار في المغرب: دليل | PSIPROD",
      seo_description: "بناء هوية بصرية في المغرب: المراحل، وشعار بالعربية والفرنسية، ودليل الاستخدام، والملفات الواجب تسلمها، وإيداع العلامة لدى OMPIC. ابدأ مشروعك معنا الآن.",
      seo_keywords: "الهوية البصرية المغرب, تصميم شعار المغرب, وكالة هوية بصرية الدار البيضاء, دليل الهوية البصرية, تصميم شعار بالعربية, تسجيل علامة تجارية المغرب, حماية الشعار OMPIC",
      body: `الهوية البصرية الناجحة لا تختزل في شعار، بل هي منظومة متكاملة (الشعار، الألوان، الخطوط، الصور، النبرة) صُممت لتعمل في كل مكان، من الموقع الإلكتروني إلى اللافتة، بالفرنسية كما بالعربية. وفي المغرب، هناك نقطتان تصنعان غالباً الفرق بين علامة متينة وأخرى هشة: جودة النسخة العربية، والحماية القانونية للعلامة لدى المكتب المغربي للملكية الصناعية والتجارية. إليك مراحل مشروع الهوية، والمخرجات التي يجب أن تطالب بها، والإجراءات التي ينبغي التخطيط لها.

## الشعار والهوية البصرية ودليل الاستخدام: ما الفرق؟

- **الشعار** هو العلامة التي تميّز مؤسستك: رمز، أو اسم مرسوم بخط خاص، أو الاثنان معاً.
- **الهوية البصرية** تشمل كل العناصر القابلة للتعرف: الشعار، ولوحة الألوان، والخطوط، والأيقونات، وأسلوب الصور، والزخارف، وطرق التنسيق.
- **دليل الهوية** هو الوثيقة التي تشرح كيفية استعمال هذه العناصر: الأحجام الدنيا، والمساحات المحيطة، والاستعمالات الممنوعة، وأمثلة على كل دعامة.

طلب "شعار فقط" دون الباقي يعني غالباً إعادة كل شيء بعد ستة أشهر، عندما يحين وقت الموقع أو مواقع التواصل أو اللافتات.

## مراحل مشروع الهوية البصرية

1. **التشخيص.** من أنتم؟ ولمن تتحدثون؟ ومن منافسوكم؟ وما الذي يميزكم؟ وغالباً ما تكفي ورشة مع المسيّرين لوضع الأسس.
2. **منصة العلامة.** التموقع، والوعد، والقيم، ونبرة الخطاب، واسم العلامة عند الحاجة.
3. **المسارات الإبداعية.** اتجاهان أو ثلاثة مدعومة بالحجج، تُعرض في وضعيات حقيقية (لافتة، موقع، منشورات) لا على خلفية بيضاء.
4. **تطوير الشعار والمنظومة.** تدقيق المسار المختار، والألوان، والخطوط، والنسخ الأفقية والعمودية وأحادية اللون والأيقونة.
5. **التطبيقات.** المطبوعات الإدارية، وتوقيعات البريد، ونماذج العروض والمنشورات، واللافتات، والزي الموحد، والتغليف، والعربات.
6. **الدليل والملفات.** تسليم دليل الاستخدام وكل الملفات المصدرية مرتبة ومسماة بوضوح.
7. **النشر.** مرافقة المطابع والمطورين وفرقكم لضمان تطبيق العلامة بشكل سليم.

## فكّر بلغتين، وغالباً بثلاث، منذ البداية

كثير من العلامات المغربية تضيف العربية في مرحلة لاحقة، فتأتي النتيجة غير متوازنة. أما الهوية المصممة للمغرب فتخطط منذ البداية لما يلي:

- **شعار عربي مرسوم بانسجام** مع النسخة اللاتينية (السُّمك، والنسب، والإيقاع)، لا خط مختار عشوائياً
- **خطوط متوفرة بالحروف اللاتينية والعربية** حتى تحافظ النصوص على المظهر نفسه في الكتابتين
- **تنسيقات تنعكس** من اليمين إلى اليسار دون أن تفقد منطقها
- **كتابة متسقة للاسم** بالحرفين، خاصة إذا كان مستمداً من الدارجة أو الأمازيغية
- **اختبارات للمقروئية** على الدعامات الحقيقية: لافتة تُرى من بعيد، وأيقونة تطبيق صغيرة، وتطريز على زي موحد

## المخرجات التي يجب أن تطالب بها

- الشعار بصيغ متجهة (AI وSVG وPDF) وصور (PNG بخلفية شفافة)، بالألوان وبالأسود والأبيض
- النسخ الأفقية والعمودية والأيقونة وأيقونة المتصفح
- رموز الألوان CMYK وRGB والصيغة السداسية، وPantone عند الحاجة
- أسماء الخطوط المستعملة وتراخيصها
- دليل الهوية بصيغة PDF ونماذج قابلة للتعديل (عروض، منشورات، مطبوعات)
- تنازل مكتوب عن حقوق استغلال الإبداعات

وهذه النقطة الأخيرة كثيراً ما تُنسى: تأكد من أن العقد ينص على تمكينك من حقوق استعمال الشعار والهوية على كل الدعامات وفي كل المجالات الجغرافية التي يحتاجها نشاطك.

## حماية علامتك في المغرب: دور المكتب المغربي للملكية الصناعية والتجارية

يمكن لأي شخص آخر أن يودع شعاراً غير محمي باسمه. وفي المغرب، يتولى [المكتب المغربي للملكية الصناعية والتجارية (OMPIC)](https://www.ompic.ma) حماية العلامات التجارية. وإليك بعض المعالم:

- **الشهادة السلبية ليست علامة تجارية.** فهي تحجز تسمية لتسجيل شركة، لكنها لا تحمي الاسم التجاري كعلامة ولا الشعار.
- **ابحث عن الأسبقية** قبل اعتماد الاسم والشعار نهائياً، للتأكد من عدم وجود علامة مشابهة في قطاعك.
- **أودع العلامة في الأصناف المناسبة.** تُصنَّف المنتجات والخدمات وفق تصنيف نيس الدولي، والإيداع يحمي الأصناف المختارة فقط.
- **الحماية محدودة في الزمن** (عشر سنوات ابتداءً من تاريخ الإيداع) وتُجدَّد، فدوّن تاريخ انتهائها.
- **للتصدير،** المغرب عضو في [نظام مدريد](https://www.wipo.int/madrid/en/) الذي يتيح تمديد الحماية إلى دول أخرى انطلاقاً من طلب واحد.

يتم الإيداع باسم مؤسستك، مباشرة لدى المكتب أو بمساعدة مستشار في الملكية الصناعية. ومن جهتنا، نسلّمك ملفات الشعار بالصيغة المطلوبة للإيداع.

## الأخطاء الأكثر شيوعاً

- اختيار الشعار انطلاقاً من شاشة حاسوب واحدة دون اختباره بحجم صغير ومن بعيد
- الإكثار من الألوان والمؤثرات التي يصعب طبعها أو تطريزها
- تقليد رموز رائد القطاع بدل التميز عنه
- إهمال النسخة العربية أو الاعتماد فيها على الترجمة الآلية
- إطلاق الطباعة قبل التحقق من توفر العلامة

## هويات بصرية من إنجازنا

صممنا لفائدة [Proway](/ar/works/proway-branding-guidelines)، وهي شركة تكنولوجية بالدار البيضاء، الهوية البصرية ودليل الاستخدام الكامل. ولفائدة [Oxima Digital Academy](/ar/works/oxima-digital-academy-branding) هوية مبنية حول رمز قبعة التخرج، امتدت حتى اللوحات الإعلانية الكبرى. ولفائدة [EcoHabitatLux](/ar/works/ecohabitat-lux-brand-identity) هوية متكاملة: الشعار، والحملة، والمطبوعات، واللافتات، والزي الموحد، والإعلانات الخارجية.

لا تحيا الهوية فعلاً إلا حين تُستعمل بانتظام، ودليلنا حول [إدارة مواقع التواصل الاجتماعي في المغرب](/ar/blog/community-management-maroc) يشرح كيف تجعلها حاضرة على الشبكات. هل تطلق علامتك أو تجددها؟ [قدّم لنا مشروعك](/ar/contact) واكتشف خدمة [الهوية البصرية](/ar/services/branding).

## الأسئلة الشائعة

### كم يستغرق إنشاء هوية بصرية؟
يتوقف ذلك على نطاق المشروع: فالشعار مع دليل مبسط يستغرق وقتاً أقل من هوية كاملة تشمل الاسم ومنصة العلامة وتطبيقات عديدة. وإيقاع المصادقات من جهة المؤسسة يؤثر بقدر العمل الإبداعي نفسه.

### كم عدد مقترحات الشعار التي تقدمونها؟
نقدم عدداً محدوداً من المسارات المدعومة بالحجج بدل عشرات الرسومات الأولية، ويُعرض كل مسار في سياقه لتسهيل القرار.

### هل يمكن تحديث شعار دون فقدان شهرته؟
نعم. فإعادة التصميم التدريجية تحافظ على العناصر المعروفة (اللون، الرمز، الشكل) وتصحح ما لم يصمد أمام الزمن: المقروئية، والتفاصيل الزائدة، والنسخة العربية، والاستعمال على الشاشات.

### من يودع العلامة لدى المكتب المغربي للملكية الصناعية والتجارية؟
يتم الإيداع باسم مؤسستك، من طرفك أو من طرف مستشار في الملكية الصناعية، ونحن نوفّر ملفات الشعار اللازمة للملف.`,
    },
  },
  /* ------------------------------------------------------------------ 6. motion design / animation 3D / vidéo explicative */
  {
    slug: 'motion-design-maroc',
    service: '3d-design',
    cover: '/media/blog/motion-design-maroc.webp',
    published_at: '2026-10-28',
    author: 'PSIPROD',
    featured: false,
    tags: 'Motion design, Animation 3D, Vidéo explicative, 3D, Vidéo',
    fr: {
      title: "Motion design et 3D : réussir votre vidéo explicative",
      excerpt: "2D, 3D ou mixte, script, storyboard, voix off en français, arabe ou darija : la méthode pour produire une vidéo explicative animée qui se comprend du premier coup.",
      seo_title: "Motion design & vidéo explicative au Maroc | PSIPROD",
      seo_description: "Motion design et animation 3D au Maroc : quand choisir l'animation, styles 2D et 3D, méthode en 7 étapes, langues et formats. Parlez-nous de votre vidéo.",
      seo_keywords: "motion design Maroc, vidéo explicative, animation 3D Maroc, agence motion design Casablanca, vidéo animée entreprise, animation 2D, script vidéo explicative, vidéo motion design prix",
      body: `Une vidéo explicative animée sert à rendre simple ce qui est difficile à montrer : un service immatériel, une application, un processus industriel, un projet qui n'existe pas encore. Le motion design (animation de formes, de textes et de personnages en 2D) et l'animation 3D permettent de tout contrôler, du rythme aux couleurs, et de décliner facilement le film en plusieurs langues. Encore faut-il un bon script, un style adapté au public et une méthode qui évite les allers-retours coûteux. Voici la nôtre.

## Animation ou tournage : comment choisir ?

L'animation est souvent le meilleur choix quand :

- **Votre offre est invisible** : assurance, finance, logiciel, formation, conseil
- **Le sujet n'existe pas encore** : bâtiment en construction, produit en développement, stand à venir
- **Il faut montrer l'intérieur** d'une machine, d'un corps, d'un réseau
- **Le film doit exister en plusieurs langues** : on remplace la voix et les textes sans refaire d'images
- **Les personnes ne peuvent pas apparaître à l'écran** pour des raisons de confidentialité

Le tournage reste plus fort pour montrer des personnes réelles, des lieux et des émotions. Beaucoup de projets combinent les deux : des images filmées enrichies d'habillages animés. Notre guide du [film institutionnel](/fr/blog/film-institutionnel-maroc) détaille l'approche tournée.

## 2D, 3D ou mixte : choisir le bon style

- **Le motion design 2D** anime formes, icônes, chiffres et textes. Il est clair, rapide à lire et idéal pour expliquer un processus.
- **L'animation de personnages** ajoute une histoire et de l'empathie ; un personnage bien dessiné devient un repère pour la marque.
- **La 3D** montre un produit sous tous les angles, un bâtiment avant sa construction ou un stand avant sa fabrication, avec un réalisme impossible en 2D.
- **Le mixte** associe prises de vue réelles, 2D et 3D, par exemple pour incruster un produit en 3D dans un décor filmé.

Le bon style est celui que votre public comprend immédiatement et qui reste cohérent avec votre [identité visuelle](/fr/blog/identite-visuelle-maroc).

## La méthode en 7 étapes

1. **Brief.** Objectif, public, lieu de diffusion, langues, durée visée, contraintes de marque.
2. **Script.** Le texte de la voix off et la description des scènes. C'est l'étape qui décide de la qualité du film.
3. **Storyboard.** Une suite d'images clés qui montre ce que l'on verra pendant chaque phrase.
4. **Direction artistique.** Quelques images finalisées (styleframes) qui fixent couleurs, personnages et typographies.
5. **Animatique.** Une version animée sommaire, calée sur la voix témoin, pour valider le rythme avant l'animation finale.
6. **Animation.** Production des scènes, puis corrections selon le nombre de retours prévus.
7. **Son et livraison.** Voix off professionnelle, musique sous licence, bruitages, sous-titres et exports dans tous les formats.

Valider chaque étape avant de passer à la suivante est la meilleure protection contre les dépassements : modifier un script coûte peu, modifier une animation terminée coûte cher.

## Écrire un script qui se comprend du premier coup

- **Un seul message principal**, formulé en une phrase avant même d'écrire
- **Une structure simple** : le problème du public, votre solution, comment elle fonctionne, la preuve, l'action à faire
- **Des phrases courtes**, à l'oral, sans jargon interne
- **Une durée mesurée** : lisez le texte à voix haute au rythme de la voix off et chronométrez-le ; c'est la seule mesure fiable
- **Un appel à l'action concret** : visiter une page, demander une démonstration, appeler

## Langues et voix off : français, arabe, darija

Au Maroc, la même vidéo peut exister en français pour les décideurs, en arabe pour une communication institutionnelle et en darija pour le grand public sur les réseaux sociaux. Quelques règles :

- Prévoir dès la conception de l'espace pour les textes à l'écran, qui changent de longueur selon la langue
- Animer les textes arabes de droite à gauche, avec une typographie adaptée
- Enregistrer une voix native pour chaque langue plutôt que traduire mot à mot
- Ajouter des sous-titres, utiles pour les vidéos regardées sans le son et pour l'accessibilité, comme le rappellent les [recommandations du W3C sur les médias accessibles](https://www.w3.org/WAI/media/av/)

## Formats et diffusion

Pensez dès le départ aux supports : 16:9 pour le site et les présentations, 9:16 pour les stories, Reels et TikTok, 1:1 ou 4:5 pour le fil des réseaux sociaux, boucles sans son pour les écrans de salon. Concevoir l'animation avec une zone de sécurité centrale permet de recadrer sans tout refaire.

Soignez aussi les premières secondes : sur les réseaux sociaux, le message principal et la marque doivent apparaître très tôt, avant que l'utilisateur ne fasse défiler. Une version courte de quelques secondes, tirée du film principal, sert souvent d'accroche publicitaire et renvoie vers la version complète.

## Ce qui fait varier le budget et les délais

- La **durée** du film et le nombre de scènes différentes
- Le **style** : motion design graphique, personnages animés ou 3D réaliste
- Le **niveau de détail** des décors, des personnages et des mouvements
- Le nombre de **langues** et de **formats** livrés
- La **voix off** (professionnelle, plusieurs langues) et la **musique** (sous licence ou originale)
- Le nombre de **séries de corrections** prévues

## Quelques réalisations

Nous avons produit avec Assetcom des [vidéos explicatives animées pour le programme Cagor Generation Green](/fr/works/cagor-generation-green), à Oujda, et un [spot publicitaire animé en 2D pour Škoda](/fr/works/skoda-animated-spot), porté par un personnage mémorable pour expliquer une offre tout compris. En 3D, nous concevons aussi des stands, comme celui de [Petrostar](/fr/works/petrostar-3d-stand), visualisé avant sa fabrication.

Vous avez une offre à expliquer ? [Décrivez-nous votre projet](/fr/contact) : nous vous proposons un style, un script et un devis par étape. Découvrez aussi notre offre de [design et d'animation 3D](/fr/services/3d-design).

## FAQ

### Quelle durée pour une vidéo explicative ?
La plus courte possible pour faire passer le message. Pour une première découverte sur les réseaux sociaux ou une page d'accueil, une vidéo brève fonctionne mieux ; un tutoriel ou une présentation détaillée peut être plus long.

### Combien de temps faut-il pour produire une vidéo animée ?
Le délai dépend du style, de la durée et de la rapidité des validations. Le script et le storyboard prennent une part importante du planning, et c'est normal : ce sont eux qui évitent de refaire l'animation.

### Peut-on modifier la vidéo plus tard ?
Oui, c'est l'un des avantages de l'animation : un prix, un écran d'application ou une langue peuvent être mis à jour sans tout refaire, à condition de conserver les fichiers sources.

### 2D ou 3D : laquelle coûte le plus ?
En général, la 3D réaliste demande plus de temps de modélisation et de rendu, mais un motion design 2D très détaillé peut aussi être exigeant. Le style se choisit d'abord selon le message, puis on adapte le niveau de détail au budget.`,
    },
    en: {
      title: "Motion design and 3D: how to make an explainer video that works",
      excerpt: "2D, 3D or mixed, script, storyboard, voice-over in French, Arabic or Darija: the method to produce an animated explainer video people understand the first time.",
      seo_title: "Motion Design & Explainer Videos in Morocco | PSIPROD",
      seo_description: "Motion design and 3D animation in Morocco: when to choose animation, 2D and 3D styles, a 7-step method, languages and formats. Tell us about your video.",
      seo_keywords: "motion design Morocco, explainer video, 3D animation Morocco, motion design agency Casablanca, animated company video, 2D animation, explainer video script, animated video production",
      body: `An animated explainer video makes simple what is hard to show: an intangible service, an app, an industrial process, a project that does not exist yet. Motion design (animated shapes, text and characters in 2D) and 3D animation let you control everything, from pace to colour, and make it easy to produce the film in several languages. You still need a good script, a style that suits the audience and a method that avoids costly back-and-forth. Here is ours.

## Animation or live action: how to choose?

Animation is often the best choice when:

- **Your offer is invisible**: insurance, finance, software, training, consulting
- **The subject does not exist yet**: a building under construction, a product in development, a future exhibition stand
- **You need to show the inside** of a machine, a body or a network
- **The film must exist in several languages**: you replace the voice and text without remaking the images
- **People cannot appear on screen** for confidentiality reasons

Live action remains stronger for real people, places and emotions. Many projects combine both: filmed footage enriched with animated graphics. Our guide to [corporate films](/en/blog/film-institutionnel-maroc) covers the filmed approach.

## 2D, 3D or mixed: choosing the right style

- **2D motion design** animates shapes, icons, figures and text. It is clear, quick to read and ideal for explaining a process.
- **Character animation** adds a story and empathy; a well-designed character becomes a landmark for the brand.
- **3D** shows a product from every angle, a building before it is built or a stand before it is made, with a realism 2D cannot reach.
- **Mixed media** combines live footage, 2D and 3D, for example to place a 3D product in a filmed setting.

The right style is the one your audience understands instantly and that stays consistent with your [visual identity](/en/blog/identite-visuelle-maroc).

## A 7-step method

1. **Brief.** Goal, audience, where it will be shown, languages, target length, brand constraints.
2. **Script.** The voice-over text and a description of each scene. This step decides the quality of the film.
3. **Storyboard.** A sequence of key frames showing what we see during each sentence.
4. **Art direction.** A few finished frames (style frames) that set colours, characters and typography.
5. **Animatic.** A rough animated version timed to a guide voice, to approve the pace before final animation.
6. **Animation.** Producing the scenes, then changes according to the rounds included.
7. **Sound and delivery.** Professional voice-over, licensed music, sound effects, subtitles and exports in every format.

Approving each step before moving on is the best protection against overruns: changing a script costs little, changing a finished animation costs a lot.

## Write a script people understand the first time

- **One main message**, written as a single sentence before anything else
- **A simple structure**: the audience's problem, your solution, how it works, the proof, the action to take
- **Short, spoken sentences**, without internal jargon
- **A measured length**: read the text aloud at voice-over pace and time it; it is the only reliable measure
- **A concrete call to action**: visit a page, book a demo, call

## Languages and voice-over: French, Arabic, Darija

In Morocco the same video may exist in French for decision-makers, Arabic for institutional communication and Darija for the general public on social media. A few rules:

- Leave room in the design for on-screen text, which changes length with each language
- Animate Arabic text right to left, with a suitable typeface
- Record a native voice for each language rather than translating word for word
- Add subtitles, useful for videos watched without sound and for accessibility, as the [W3C guidance on accessible media](https://www.w3.org/WAI/media/av/) points out

## Formats and distribution

Plan the formats from the start: 16:9 for the website and presentations, 9:16 for stories, Reels and TikTok, 1:1 or 4:5 for social feeds, silent loops for trade-fair screens. Designing the animation with a central safe area lets you reframe without starting again.

Take care of the first seconds too: on social media, the main message and the brand must appear early, before people scroll past. A short cut of a few seconds taken from the main film often works as an ad hook that leads to the full version.

## What drives budget and timeline

- The **length** of the film and the number of different scenes
- The **style**: graphic motion design, character animation or realistic 3D
- The **level of detail** in backgrounds, characters and movement
- The number of **languages** and **formats** delivered
- The **voice-over** (professional, several languages) and the **music** (licensed or original)
- The number of **rounds of changes** included

## Selected work

With Assetcom we produced [animated explainer videos for the Cagor Generation Green programme](/en/works/cagor-generation-green) in Oujda, and a [2D animated commercial for Škoda](/en/works/skoda-animated-spot) built around a memorable character to explain an all-inclusive offer. In 3D we also design exhibition stands, such as [Petrostar's](/en/works/petrostar-3d-stand), visualised before it was built.

Have an offer to explain? [Tell us about your project](/en/contact) and we will suggest a style, a script and a quote per step. See also our [3D design and animation](/en/services/3d-design) service.

## FAQ

### How long should an explainer video be?
As short as the message allows. For a first discovery on social media or a homepage, a brief video works best; a tutorial or detailed presentation can run longer.

### How long does an animated video take to produce?
It depends on the style, the length and how fast approvals come. Script and storyboard take a significant share of the schedule, and that is normal: they are what prevent redoing the animation.

### Can the video be updated later?
Yes, that is one of animation's strengths: a price, an app screen or a language can be updated without redoing everything, as long as the source files are kept.

### 2D or 3D: which costs more?
Realistic 3D usually needs more modelling and rendering time, but highly detailed 2D motion design can be demanding too. Choose the style for the message first, then adapt the level of detail to the budget.`,
    },
    ar: {
      title: "الموشن ديزاين والأبعاد الثلاثية: كيف تنجح فيديو تفسيرياً؟",
      excerpt: "ثنائي الأبعاد أو ثلاثي أو مزيج، السيناريو، اللوحات المصورة، التعليق الصوتي بالفرنسية أو العربية أو الدارجة: منهجية إنتاج فيديو تفسيري متحرك يُفهم من المشاهدة الأولى.",
      seo_title: "الموشن ديزاين والفيديو التفسيري في المغرب | PSIPROD",
      seo_description: "الموشن ديزاين والرسوم المتحركة ثلاثية الأبعاد في المغرب: متى تختار التحريك، والأساليب، ومنهجية من سبع مراحل، واللغات والصيغ. حدّثنا عن فيديو مشروعك.",
      seo_keywords: "موشن ديزاين المغرب, فيديو تفسيري, رسوم متحركة ثلاثية الأبعاد المغرب, وكالة موشن جرافيك الدار البيضاء, فيديو متحرك للشركات, تحريك ثنائي الأبعاد, سيناريو فيديو تفسيري",
      body: `يجعل الفيديو التفسيري المتحرك بسيطاً ما يصعب تصويره: خدمة غير ملموسة، أو تطبيق، أو عملية صناعية، أو مشروع لم يُنجز بعد. ويتيح الموشن ديزاين (تحريك الأشكال والنصوص والشخصيات ثنائية الأبعاد) والتحريك ثلاثي الأبعاد التحكم في كل شيء، من الإيقاع إلى الألوان، ويسهّل إنتاج الفيلم بعدة لغات. لكن ذلك يتطلب سيناريو جيداً، وأسلوباً يناسب الجمهور، ومنهجية تتفادى التعديلات المكلفة. وهذه منهجيتنا.

## التحريك أم التصوير: كيف تختار؟

يكون التحريك في الغالب الخيار الأفضل عندما:

- **يكون عرضك غير مرئي**: التأمين، المالية، البرمجيات، التكوين، الاستشارة
- **لا يكون الموضوع موجوداً بعد**: مبنى قيد الإنجاز، منتج قيد التطوير، جناح معرض مستقبلي
- **تحتاج إلى إظهار الداخل**: داخل آلة أو جسم أو شبكة
- **يجب أن يوجد الفيلم بعدة لغات**: يكفي تغيير الصوت والنصوص دون إعادة الصور
- **لا يمكن للأشخاص الظهور أمام الكاميرا** لأسباب تتعلق بالسرية

ويبقى التصوير أقوى لإظهار أشخاص حقيقيين وأماكن ومشاعر، وكثير من المشاريع تجمع بين الاثنين: لقطات مصورة تغنيها رسوم متحركة. ويشرح دليلنا حول [الفيلم المؤسساتي](/ar/blog/film-institutionnel-maroc) مقاربة التصوير.

## ثنائي الأبعاد أم ثلاثي أم مزيج: اختيار الأسلوب المناسب

- **الموشن ديزاين ثنائي الأبعاد** يحرك الأشكال والأيقونات والأرقام والنصوص، وهو واضح وسريع القراءة ومثالي لشرح عملية.
- **تحريك الشخصيات** يضيف قصة وتعاطفاً، والشخصية المرسومة بإتقان تصبح علامة مميزة للعلامة التجارية.
- **الأبعاد الثلاثية** تُظهر المنتج من كل الزوايا، والمبنى قبل بنائه، والجناح قبل تصنيعه، بواقعية لا يبلغها التحريك ثنائي الأبعاد.
- **المزيج** يجمع بين اللقطات الحقيقية والتحريك الثنائي والثلاثي، كإدماج منتج ثلاثي الأبعاد في فضاء مصوَّر.

والأسلوب المناسب هو الذي يفهمه جمهورك فوراً ويبقى منسجماً مع [هويتك البصرية](/ar/blog/identite-visuelle-maroc).

## منهجية من سبع مراحل

1. **الملخص.** الهدف، والجمهور، ومكان العرض، واللغات، والمدة المستهدفة، وقيود العلامة.
2. **السيناريو.** نص التعليق الصوتي ووصف كل مشهد، وهي المرحلة التي تحدد جودة الفيلم.
3. **اللوحات المصورة.** سلسلة من الصور المفتاحية توضح ما سيظهر مع كل جملة.
4. **الإدارة الفنية.** بضع صور نهائية تحدد الألوان والشخصيات والخطوط.
5. **النسخة التحريكية الأولية.** نسخة متحركة مبسطة مضبوطة على صوت تجريبي، للمصادقة على الإيقاع قبل التحريك النهائي.
6. **التحريك.** إنتاج المشاهد ثم التعديلات حسب الجولات المتفق عليها.
7. **الصوت والتسليم.** تعليق صوتي احترافي، وموسيقى مرخّصة، ومؤثرات صوتية، وترجمة مكتوبة، وتصدير بكل الصيغ.

المصادقة على كل مرحلة قبل الانتقال إلى التالية هي أفضل حماية من تجاوز الميزانية: فتعديل السيناريو قليل الكلفة، أما تعديل تحريك منتهٍ فمكلف.

## اكتب سيناريو يُفهم من المرة الأولى

- **رسالة رئيسية واحدة** تصوغها في جملة قبل أي شيء آخر
- **بنية بسيطة**: مشكلة الجمهور، ثم حلّك، ثم طريقة عمله، ثم الدليل، ثم الإجراء المطلوب
- **جمل قصيرة** بلغة شفهية دون مصطلحات داخلية
- **مدة مضبوطة**: اقرأ النص بصوت مرتفع بإيقاع التعليق الصوتي واحسب الوقت، فهذا هو المقياس الوحيد الموثوق
- **دعوة واضحة إلى الفعل**: زيارة صفحة، طلب عرض توضيحي، اتصال

## اللغات والتعليق الصوتي: الفرنسية والعربية والدارجة

في المغرب، قد يوجد الفيديو نفسه بالفرنسية لأصحاب القرار، وبالعربية للتواصل المؤسساتي، وبالدارجة لعموم الجمهور على مواقع التواصل. وإليك بعض القواعد:

- ترك مساحة في التصميم للنصوص على الشاشة، لأن طولها يتغير من لغة إلى أخرى
- تحريك النصوص العربية من اليمين إلى اليسار بخط مناسب
- تسجيل صوت بلغة المتحدث الأصلية لكل نسخة بدل الترجمة الحرفية
- إضافة ترجمة مكتوبة، فهي مفيدة للفيديوهات التي تُشاهَد دون صوت ولسهولة الوصول، كما تذكّر بذلك [توصيات W3C حول الوسائط الميسّرة](https://www.w3.org/WAI/media/av/)

## الصيغ والنشر

فكّر في الصيغ منذ البداية: 16:9 للموقع والعروض، و9:16 للقصص وReels وTikTok، و1:1 أو 4:5 لمنشورات الشبكات الاجتماعية، وحلقات صامتة لشاشات المعارض. وتصميم التحريك مع منطقة آمنة في الوسط يتيح إعادة التأطير دون البدء من جديد.

واعتنِ أيضاً بالثواني الأولى: ففي مواقع التواصل يجب أن تظهر الرسالة الرئيسية والعلامة مبكراً، قبل أن ينتقل المستخدم إلى منشور آخر. وكثيراً ما تُستعمل نسخة قصيرة من بضع ثوانٍ مقتطعة من الفيلم الرئيسي كمدخل إعلاني يقود إلى النسخة الكاملة.

## ما الذي يحدد الميزانية والآجال؟

- **مدة** الفيلم وعدد المشاهد المختلفة
- **الأسلوب**: موشن ديزاين جرافيكي، أو شخصيات متحركة، أو أبعاد ثلاثية واقعية
- **مستوى التفاصيل** في الخلفيات والشخصيات والحركات
- عدد **اللغات** و**الصيغ** المسلَّمة
- **التعليق الصوتي** (احترافي، بعدة لغات) و**الموسيقى** (مرخّصة أو أصلية)
- عدد **جولات التعديل** المتفق عليها

## من أعمالنا

أنتجنا بالشراكة مع Assetcom [فيديوهات تفسيرية متحركة لبرنامج Cagor Generation Green](/ar/works/cagor-generation-green) بوجدة، و[وصلة إشهارية متحركة ثنائية الأبعاد لفائدة Škoda](/ar/works/skoda-animated-spot) تقوم على شخصية لا تُنسى لشرح عرض شامل. وفي الأبعاد الثلاثية، نصمم أيضاً أجنحة المعارض، مثل [جناح Petrostar](/ar/works/petrostar-3d-stand) الذي جرى تصوره قبل تصنيعه.

هل لديك عرض تريد شرحه؟ [صف لنا مشروعك](/ar/contact)، وسنقترح عليك أسلوباً وسيناريو وعرض سعر لكل مرحلة. واكتشف أيضاً خدمة [التصميم والتحريك ثلاثي الأبعاد](/ar/services/3d-design).

## الأسئلة الشائعة

### ما المدة المناسبة للفيديو التفسيري؟
أقصر مدة تسمح بإيصال الرسالة. ففي الاكتشاف الأول عبر مواقع التواصل أو الصفحة الرئيسية يعمل الفيديو القصير بشكل أفضل، بينما يمكن للدروس التطبيقية أو العروض المفصلة أن تكون أطول.

### كم يستغرق إنتاج فيديو متحرك؟
يتوقف ذلك على الأسلوب والمدة وسرعة المصادقات. ويأخذ السيناريو واللوحات المصورة جزءاً مهماً من الجدول الزمني، وهذا طبيعي لأنهما ما يجنّب إعادة التحريك.

### هل يمكن تعديل الفيديو لاحقاً؟
نعم، وهذه من مزايا التحريك: يمكن تحديث سعر أو شاشة تطبيق أو لغة دون إعادة كل شيء، شرط الاحتفاظ بالملفات المصدرية.

### أيهما أكثر كلفة: ثنائي الأبعاد أم ثلاثي الأبعاد؟
يتطلب التحريك ثلاثي الأبعاد الواقعي عادة وقتاً أطول في النمذجة والإخراج، لكن الموشن ديزاين ثنائي الأبعاد المفصل جداً قد يكون متطلباً أيضاً. يُختار الأسلوب أولاً حسب الرسالة، ثم يُكيَّف مستوى التفاصيل مع الميزانية.`,
    },
  },
  /* ------------------------------------------------------------------ 7. référencement naturel SEO Maroc */
  {
    slug: 'referencement-seo-maroc',
    service: 'digital-marketing',
    cover: '/media/blog/referencement-seo-maroc.webp',
    published_at: '2026-11-25',
    author: 'PSIPROD',
    featured: false,
    tags: 'SEO, Référencement naturel, Google, Marketing digital, Casablanca',
    fr: {
      title: "Référencement naturel au Maroc : le guide SEO pour entreprises",
      excerpt: "Technique, contenus, SEO local à Casablanca, liens et mesure : un plan d'action concret pour améliorer la visibilité de votre entreprise sur Google au Maroc.",
      seo_title: "Référencement naturel Maroc : le guide SEO | PSIPROD",
      seo_description: "Référencement naturel au Maroc : bases techniques, contenus utiles, SEO local à Casablanca, backlinks et suivi Search Console. Plan d'action sur 90 jours.",
      seo_keywords: "référencement naturel Maroc, SEO Maroc, agence SEO Casablanca, référencement Google Maroc, audit SEO, SEO local Casablanca, Google Business Profile Casablanca, SEO site français arabe, comment apparaître sur Google",
      body: `Le référencement naturel (SEO) consiste à rendre votre site compréhensible, utile et crédible pour Google, afin d'apparaître sur les recherches de vos futurs clients sans payer chaque clic. Au Maroc, il a deux particularités : les recherches se font dans plusieurs langues, souvent en français pour les services aux entreprises, et une grande partie se joue localement, sur Google Maps. Ce guide présente les fondations à poser, les erreurs fréquentes et un plan d'action sur 90 jours.

## Comment vos clients cherchent au Maroc

Avant d'optimiser quoi que ce soit, il faut comprendre les mots de vos clients. Au Maroc, une même intention peut s'exprimer de plusieurs façons :

- En **français**, très présent pour les recherches professionnelles : « agence de communication Casablanca », « création site web Maroc »
- En **arabe**, pour une partie du grand public et des institutions
- En **darija écrite en lettres latines**, abrégée et sans accents : « agence de com casa »
- En **anglais**, pour les investisseurs, les entreprises étrangères ou les recherches techniques
- Avec une **ville** ou « près de moi », sur mobile, pour les services de proximité

Les volumes exacts de recherche se vérifient dans des outils comme Google Keyword Planner et, une fois le site en ligne, dans Google Search Console, qui montre les requêtes réelles qui vous affichent.

## Les fondations techniques

Les [recommandations de base de Google](https://developers.google.com/search/docs/fundamentals/seo-starter-guide) restent le meilleur point de départ. Concrètement, vérifiez que :

- Le site est en **HTTPS** et toutes ses pages importantes sont **indexables**
- Un **plan du site** (sitemap.xml) est déclaré dans Google Search Console
- Chaque page a un **titre** et une **méta-description** uniques, avec le mot-clé principal
- Les **versions linguistiques** ont chacune leur URL et des balises hreflang
- Le site est **rapide sur mobile** ; les [Core Web Vitals](https://web.dev/articles/vitals) mesurent le chargement, la réactivité et la stabilité de l'affichage
- Les **données structurées** décrivent votre entreprise, vos articles et vos services
- Les **images** sont compressées et ont un texte alternatif descriptif

Si votre site est en cours de refonte, intégrez ces points dès le cahier des charges ; notre guide de [création de site web au Maroc](/fr/blog/creation-site-web-maroc) détaille les étapes.

## Une page par intention de recherche

L'erreur la plus courante est de vouloir positionner la page d'accueil sur tous les mots-clés. Chaque intention mérite sa page : une page par service, une page par réalisation importante, un article par question fréquente. Faites correspondre chaque groupe de mots-clés à une seule page pour éviter que vos propres pages se concurrencent.

Évitez aussi les pages « ville » dupliquées à l'infini (« agence à Rabat », « agence à Tanger »…) avec le même texte : elles apportent peu et peuvent nuire à la qualité globale du site. Créez une page locale seulement si vous avez une présence ou des réalisations réelles dans cette ville.

## Des contenus utiles, signés et vérifiables

Google valorise les contenus écrits pour les personnes, avec une expertise visible. Montrez vos réalisations avec des détails concrets, expliquez votre méthode, répondez aux questions que vos clients posent au téléphone, signez vos articles et mettez-les à jour. Un article qui aide vraiment un prospect à prendre une décision vaut mieux que dix textes génériques remplis de mots-clés.

## Le SEO local : Casablanca, Rabat, Marrakech

Pour les recherches avec une ville ou « près de moi », la fiche Google Business Profile est souvent plus visible que le site lui-même. Google indique que le classement local dépend de la pertinence, de la distance et de la notoriété ([conseils de Google pour le classement local](https://support.google.com/business/answer/7091)). En pratique :

- Choisissez une catégorie principale précise et complétez toutes les informations
- Gardez le même nom, la même adresse et le même téléphone partout sur le web
- Publiez des photos réelles de vos locaux, de votre équipe et de vos réalisations
- Demandez des avis à vos clients satisfaits et répondez à chacun, positif ou non
- Ajoutez le lien vers la page la plus pertinente de votre site

## Les liens entrants, sans prendre de risques

Les liens provenant d'autres sites (backlinks) restent un signal de confiance. Les plus utiles sont ceux que vous méritez naturellement : sites de vos partenaires et clients, presse et médias spécialisés, associations professionnelles, organisateurs d'événements, annuaires sérieux, plateformes où vous publiez vos réalisations. Évitez l'achat de liens en masse et les réseaux de sites artificiels : ils exposent à des pénalités.

## Mesurer ce qui compte

- **Google Search Console** : impressions, clics, taux de clic et position moyenne par requête et par page
- **Google Analytics 4** : visites issues de la recherche naturelle et, surtout, conversions
- **Les conversions** : demandes de devis, clics sur WhatsApp ou sur le téléphone, inscriptions

Le bon indicateur n'est pas la position sur un mot-clé isolé, mais le nombre de contacts qualifiés venus de Google.

## Un plan d'action sur 90 jours

1. **Semaines 1 à 3 : audit et technique.** Indexation, vitesse, balises, versions linguistiques, Search Console et mesure d'audience.
2. **Semaines 4 à 6 : pages clés.** Réécriture des pages de services autour d'une intention claire, avec preuves et appels à l'action.
3. **Semaines 7 à 9 : local et contenus.** Optimisation de la fiche Google Business Profile, premiers articles répondant aux questions des clients.
4. **Semaines 10 à 12 : liens et suivi.** Démarches auprès des partenaires, annuaires et médias, premier bilan et priorités du trimestre suivant.

Le SEO est un travail de fond : les premiers effets apparaissent souvent au bout de quelques mois et se renforcent avec la régularité.

## Comment nous pouvons vous aider

Chez PSIPROD, chaque site que nous développons intègre des bases SEO solides : structure, balises, données structurées, versions linguistiques et performance. Nous accompagnons ensuite nos clients sur les contenus, le SEO local et la mesure, dans le cadre de notre offre de [marketing digital](/fr/services/digital-marketing) et de [développement web](/fr/services/web-app-development). [Demandez un premier diagnostic de votre site](/fr/contact).

## FAQ

### Combien de temps faut-il pour voir des résultats en SEO ?
Généralement plusieurs mois, selon l'état du site, la concurrence et la régularité du travail. Les corrections techniques peuvent produire des effets plus rapides que les contenus et les liens.

### Le SEO remplace-t-il la publicité Google Ads ?
Non, ils se complètent. La publicité apporte une visibilité immédiate et payante ; le SEO construit une visibilité durable. Les données de l'un aident souvent l'autre.

### Faut-il un blog pour être bien référencé ?
Pas obligatoirement, mais des articles utiles permettent de répondre à des questions que vos pages de services ne traitent pas et d'attirer des liens naturels.

### Une agence peut-elle garantir la première position sur Google ?
Non. Personne ne contrôle l'algorithme de Google. Une agence sérieuse s'engage sur une méthode, des actions et un reporting transparent, pas sur une position.`,
    },
    en: {
      title: "SEO in Morocco: a practical search guide for businesses",
      excerpt: "Technical foundations, content, local SEO in Casablanca, links and measurement: a concrete action plan to grow your company's visibility on Google in Morocco.",
      seo_title: "SEO in Morocco: A Practical Guide for Businesses | PSIPROD",
      seo_description: "SEO in Morocco: technical foundations, helpful content, local SEO in Casablanca, safe link building and Search Console tracking, with a 90-day action plan.",
      seo_keywords: "SEO Morocco, SEO agency Casablanca, search engine optimisation Morocco, local SEO Casablanca, Google Business Profile Morocco, SEO audit, multilingual SEO French Arabic, rank on Google Morocco",
      body: `Search engine optimisation (SEO) means making your website understandable, useful and credible for Google, so that you appear in your future customers' searches without paying for every click. In Morocco it has two particularities: searches happen in several languages, often French for business services, and a large share is local, on Google Maps. This guide covers the foundations, the common mistakes and a 90-day action plan.

## How your customers search in Morocco

Before optimising anything, you need to understand your customers' words. In Morocco the same intent can be expressed in several ways:

- In **French**, very common for professional searches: "agence de communication Casablanca", "création site web Maroc"
- In **Arabic**, for part of the general public and institutions
- In **Darija written in Latin letters**, abbreviated and without accents: "agence de com casa"
- In **English**, for investors, foreign companies and technical searches
- With a **city** or "near me", on mobile, for local services

Exact search volumes should be checked in tools such as Google Keyword Planner and, once the site is live, in Google Search Console, which shows the real queries you appear for.

## Technical foundations

[Google's SEO Starter Guide](https://developers.google.com/search/docs/fundamentals/seo-starter-guide) is still the best place to start. In practice, check that:

- The site runs on **HTTPS** and all important pages are **indexable**
- A **sitemap** (sitemap.xml) is submitted in Google Search Console
- Every page has a unique **title** and **meta description** with its main keyword
- **Language versions** each have their own URL and hreflang tags
- The site is **fast on mobile**; the [Core Web Vitals](https://web.dev/articles/vitals) measure loading, responsiveness and visual stability
- **Structured data** describes your company, your articles and your services
- **Images** are compressed and have descriptive alt text

If your website is being rebuilt, put these points in the specification from day one; our guide to [building a website in Morocco](/en/blog/creation-site-web-maroc) covers the steps.

## One page per search intent

The most common mistake is trying to rank the homepage for every keyword. Each intent deserves its own page: one page per service, one per major project, one article per frequent question. Map each keyword group to a single page so your own pages do not compete with each other.

Also avoid "city" pages duplicated endlessly ("agency in Rabat", "agency in Tangier"…) with the same text: they add little and can hurt the overall quality of the site. Create a local page only when you have a real presence or real projects in that city.

## Helpful, signed, verifiable content

Google rewards content written for people, with visible expertise. Show your projects with concrete details, explain your method, answer the questions customers ask on the phone, sign your articles and keep them up to date. One article that genuinely helps a prospect make a decision is worth more than ten generic texts stuffed with keywords.

## Local SEO: Casablanca, Rabat, Marrakech

For searches that include a city or "near me", the Google Business Profile listing is often more visible than the website itself. Google says local ranking depends on relevance, distance and prominence ([Google's tips to improve local ranking](https://support.google.com/business/answer/7091)). In practice:

- Choose a precise primary category and complete every field
- Keep the same name, address and phone number everywhere online
- Post real photos of your premises, team and work
- Ask satisfied customers for reviews and reply to every one, positive or not
- Link to the most relevant page of your website

## Inbound links, without the risk

Links from other websites (backlinks) remain a trust signal. The most useful are those you earn naturally: partner and client websites, press and trade media, professional associations, event organisers, reputable directories and platforms where you publish your work. Avoid buying links in bulk and artificial site networks: they expose you to penalties.

## Measure what matters

- **Google Search Console**: impressions, clicks, click-through rate and average position by query and page
- **Google Analytics 4**: visits from organic search and, above all, conversions
- **Conversions**: quote requests, WhatsApp or phone clicks, sign-ups

The right indicator is not your position on one keyword, but the number of qualified enquiries coming from Google.

## A 90-day action plan

1. **Weeks 1 to 3: audit and technical fixes.** Indexing, speed, tags, language versions, Search Console and analytics.
2. **Weeks 4 to 6: key pages.** Rewriting service pages around a clear intent, with proof and calls to action.
3. **Weeks 7 to 9: local and content.** Optimising the Google Business Profile and publishing first articles that answer customers' questions.
4. **Weeks 10 to 12: links and review.** Outreach to partners, directories and media, a first report and next-quarter priorities.

SEO is long-term work: the first effects often show after a few months and grow with consistency.

## How we can help

At PSIPROD, every website we build comes with solid SEO foundations: structure, tags, structured data, language versions and performance. We then support clients with content, local SEO and measurement as part of our [digital marketing](/en/services/digital-marketing) and [web development](/en/services/web-app-development) services. [Ask for a first review of your website](/en/contact).

## FAQ

### How long before SEO shows results?
Usually several months, depending on the site's condition, the competition and how consistent the work is. Technical fixes can have faster effects than content and links.

### Does SEO replace Google Ads?
No, they complement each other. Ads bring immediate, paid visibility; SEO builds lasting visibility. Data from one often helps the other.

### Do I need a blog to rank well?
Not necessarily, but useful articles answer questions your service pages do not cover and attract natural links.

### Can an agency guarantee first position on Google?
No. Nobody controls Google's algorithm. A serious agency commits to a method, actions and transparent reporting, not to a position.`,
    },
    ar: {
      title: "تحسين الظهور في محركات البحث بالمغرب: دليل عملي للمؤسسات",
      excerpt: "الأسس التقنية والمحتوى والظهور المحلي في الدار البيضاء والروابط والقياس: خطة عمل ملموسة لتعزيز ظهور مؤسستك على Google في المغرب.",
      seo_title: "تحسين الظهور في محركات البحث بالمغرب: دليل | PSIPROD",
      seo_description: "تحسين الظهور في محركات البحث بالمغرب: الأسس التقنية، والمحتوى المفيد، والظهور المحلي في الدار البيضاء، والروابط الآمنة، والمتابعة عبر Search Console.",
      seo_keywords: "تحسين محركات البحث المغرب, السيو في المغرب, وكالة سيو الدار البيضاء, الظهور في Google, السيو المحلي الدار البيضاء, ملف Google التجاري, موقع بالعربية والفرنسية, تدقيق سيو",
      body: `يعني تحسين الظهور في محركات البحث (SEO) أن تجعل موقعك مفهوماً ومفيداً وموثوقاً في نظر Google، حتى تظهر في عمليات بحث عملائك المستقبليين دون أن تدفع مقابل كل نقرة. وللسيو في المغرب خاصيتان: البحث يتم بعدة لغات، غالباً بالفرنسية في خدمات المقاولات، وجزء كبير منه محلي يجري عبر خرائط Google. يقدم هذا الدليل الأسس الواجب وضعها، والأخطاء الشائعة، وخطة عمل على مدى 90 يوماً.

## كيف يبحث عملاؤك في المغرب؟

قبل تحسين أي شيء، يجب أن تفهم الكلمات التي يستعملها عملاؤك. ففي المغرب، يمكن التعبير عن النية نفسها بعدة طرق:

- **بالفرنسية**، وهي حاضرة بقوة في البحث المهني، مثل "agence de communication Casablanca"
- **بالعربية**، لدى جزء من عموم الجمهور والمؤسسات
- **بالدارجة المكتوبة بحروف لاتينية**، مختصرة ودون علامات، مثل "agence de com casa"
- **بالإنجليزية**، لدى المستثمرين والشركات الأجنبية وفي عمليات البحث التقنية
- **مع اسم مدينة** أو عبارة "قريب مني" على الهاتف، بالنسبة لخدمات القرب

أما أحجام البحث الدقيقة فيُتحقق منها في أدوات مثل Google Keyword Planner، ثم في Google Search Console بعد إطلاق الموقع، إذ يُظهر العبارات الحقيقية التي يظهر فيها موقعك.

## الأسس التقنية

يبقى [الدليل التمهيدي لتحسين محركات البحث من Google](https://developers.google.com/search/docs/fundamentals/seo-starter-guide) أفضل نقطة انطلاق. وعملياً، تحقق من أن:

- الموقع يعمل ببروتوكول **HTTPS** وأن كل صفحاته المهمة **قابلة للفهرسة**
- **خريطة الموقع** (sitemap.xml) مُصرَّح بها في Google Search Console
- لكل صفحة **عنوان** و**وصف** فريدان يتضمنان الكلمة المفتاحية الأساسية
- لكل **نسخة لغوية** رابطها الخاص مع وسوم hreflang
- الموقع **سريع على الهاتف**، و[مؤشرات Core Web Vitals](https://web.dev/articles/vitals) تقيس التحميل والاستجابة واستقرار العرض
- **البيانات المنظمة** تصف مؤسستك ومقالاتك وخدماتك
- **الصور** مضغوطة ولها نص بديل وصفي

وإذا كان موقعك قيد إعادة البناء، فأدرج هذه النقاط منذ دفتر التحملات، ودليلنا حول [إنشاء موقع إلكتروني في المغرب](/ar/blog/creation-site-web-maroc) يشرح المراحل.

## صفحة لكل نية بحث

الخطأ الأكثر شيوعاً هو محاولة تصدّر الصفحة الرئيسية لكل الكلمات المفتاحية. فكل نية بحث تستحق صفحتها: صفحة لكل خدمة، وصفحة لكل مشروع مهم، ومقال لكل سؤال متكرر. واربط كل مجموعة من الكلمات المفتاحية بصفحة واحدة حتى لا تتنافس صفحاتك فيما بينها.

وتجنّب أيضاً صفحات "المدن" المكررة بلا نهاية بالنص نفسه، فهي لا تضيف الكثير وقد تضر بجودة الموقع ككل. أنشئ صفحة محلية فقط إذا كان لك حضور حقيقي أو أعمال فعلية في تلك المدينة.

## محتوى مفيد وموقَّع وقابل للتحقق

يكافئ Google المحتوى المكتوب للناس والذي تظهر فيه الخبرة. اعرض أعمالك بتفاصيل ملموسة، واشرح منهجيتك، وأجب عن الأسئلة التي يطرحها عملاؤك في الهاتف، ووقّع مقالاتك وحدّثها باستمرار. فمقال واحد يساعد فعلاً عميلاً محتملاً على اتخاذ قراره أفضل من عشرة نصوص عامة محشوة بالكلمات المفتاحية.

## الظهور المحلي: الدار البيضاء والرباط ومراكش

بالنسبة لعمليات البحث التي تتضمن اسم مدينة أو "قريب مني"، يكون ملف Google Business Profile في الغالب أكثر ظهوراً من الموقع نفسه. وتوضح Google أن الترتيب المحلي يعتمد على الصلة والمسافة والشهرة ([نصائح Google لتحسين الترتيب المحلي](https://support.google.com/business/answer/7091)). وعملياً:

- اختر فئة رئيسية دقيقة واملأ كل المعلومات
- حافظ على الاسم والعنوان ورقم الهاتف نفسها في كل مكان على الإنترنت
- انشر صوراً حقيقية لمقرك وفريقك وأعمالك
- اطلب آراء عملائك الراضين وأجب عن كل رأي، إيجابياً كان أو سلبياً
- أضف رابط الصفحة الأنسب من موقعك

## الروابط الواردة دون مخاطرة

تبقى الروابط القادمة من مواقع أخرى مؤشراً على الثقة. وأكثرها فائدة تلك التي تستحقها بشكل طبيعي: مواقع شركائك وعملائك، والصحافة والإعلام المتخصص، والجمعيات المهنية، ومنظمو الفعاليات، والأدلة الجادة، والمنصات التي تنشر فيها أعمالك. وتجنّب شراء الروابط بالجملة وشبكات المواقع المصطنعة، لأنها تعرّضك للعقوبات.

## قِس ما يهم فعلاً

- **Google Search Console**: مرات الظهور والنقرات ونسبة النقر ومتوسط الترتيب لكل عبارة ولكل صفحة
- **Google Analytics 4**: الزيارات القادمة من البحث الطبيعي، والأهم من ذلك التحويلات
- **التحويلات**: طلبات عروض الأسعار، والنقر على واتساب أو الهاتف، والتسجيلات

فالمؤشر الصحيح ليس ترتيبك في كلمة مفتاحية واحدة، بل عدد طلبات التواصل الجادة القادمة من Google.

## خطة عمل على مدى 90 يوماً

1. **الأسابيع 1 إلى 3: التدقيق والجانب التقني.** الفهرسة، والسرعة، والوسوم، والنسخ اللغوية، وSearch Console وقياس الزيارات.
2. **الأسابيع 4 إلى 6: الصفحات الأساسية.** إعادة كتابة صفحات الخدمات حول نية واضحة، مع أدلة ودعوات إلى الفعل.
3. **الأسابيع 7 إلى 9: الظهور المحلي والمحتوى.** تحسين ملف Google Business Profile ونشر أولى المقالات التي تجيب عن أسئلة العملاء.
4. **الأسابيع 10 إلى 12: الروابط والتقييم.** التواصل مع الشركاء والأدلة ووسائل الإعلام، وإعداد حصيلة أولى وأولويات الفصل الموالي.

السيو عمل طويل النفس، وغالباً ما تظهر نتائجه الأولى بعد بضعة أشهر ثم تتعزز مع الانتظام.

## كيف يمكننا مساعدتك

في PSIPROD، يتضمن كل موقع نطوّره أسساً متينة لتحسين الظهور: الهيكلة، والوسوم، والبيانات المنظمة، والنسخ اللغوية، والأداء. ثم نرافق عملاءنا في المحتوى والظهور المحلي والقياس، ضمن خدمتَي [التسويق الرقمي](/ar/services/digital-marketing) و[تطوير المواقع](/ar/services/web-app-development). [اطلب تشخيصاً أولياً لموقعك](/ar/contact).

## الأسئلة الشائعة

### متى تظهر نتائج السيو؟
عادة بعد عدة أشهر، حسب حالة الموقع والمنافسة وانتظام العمل. وقد تعطي التصحيحات التقنية نتائج أسرع من المحتوى والروابط.

### هل يعوّض السيو إعلانات Google Ads؟
لا، فهما متكاملان. الإعلانات تمنح ظهوراً فورياً مدفوعاً، والسيو يبني ظهوراً دائماً، وغالباً ما تفيد بيانات أحدهما الآخر.

### هل أحتاج إلى مدونة لتحسين ترتيبي؟
ليس بالضرورة، لكن المقالات المفيدة تجيب عن أسئلة لا تتناولها صفحات الخدمات، وتجلب روابط طبيعية.

### هل يمكن لوكالة أن تضمن المرتبة الأولى في Google؟
لا. لا أحد يتحكم في خوارزمية Google، والوكالة الجادة تلتزم بمنهجية وإجراءات وتقارير شفافة، لا بمرتبة معينة.`,
    },
  },
  /* ------------------------------------------------------------------ 8. community management / réseaux sociaux Maroc */
  {
    slug: 'community-management-maroc',
    service: 'digital-marketing',
    cover: '/media/blog/community-management-maroc.webp',
    published_at: '2026-11-11',
    author: 'PSIPROD',
    featured: false,
    tags: 'Community management, Réseaux sociaux, Marketing digital, Instagram, TikTok, LinkedIn',
    fr: {
      title: "Community management au Maroc : Instagram, TikTok et LinkedIn",
      excerpt: "Choix des plateformes, ton en français, arabe ou darija, calendrier marocain, modération, publicité et mesure : la méthode pour des réseaux sociaux qui servent votre activité.",
      seo_title: "Community management Maroc : guide réseaux sociaux | PSIPROD",
      seo_description: "Community management au Maroc : choisir ses réseaux, parler darija ou français, calendrier éditorial, modération, publicité, loi 09-08 et indicateurs utiles.",
      seo_keywords: "community management Maroc, agence réseaux sociaux Casablanca, marketing digital Maroc, gestion Instagram entreprise, TikTok entreprise Maroc, LinkedIn B2B Maroc, contenu en darija, calendrier éditorial Ramadan",
      body: `Un bon community management au Maroc ne consiste pas à publier tous les jours sur tous les réseaux. Il s'agit de choisir les plateformes où se trouvent vos clients, de leur parler dans leur langue, de publier avec régularité des contenus utiles ou divertissants, de répondre vite et de mesurer ce qui génère réellement des contacts. Voici une méthode concrète, adaptée aux usages marocains, pour que vos réseaux sociaux travaillent pour votre activité.

## Choisir ses plateformes selon ses clients

Chaque réseau a son rôle. Mieux vaut être excellent sur deux plateformes que médiocre sur six.

- **Instagram** : vitrine visuelle pour les marques, les produits, la restauration, la mode, l'immobilier ou l'événementiel ; Reels et stories pour la portée, messages privés pour les demandes.
- **TikTok** : vidéo courte et divertissante, idéale pour toucher un public plus jeune et gagner en notoriété, à condition d'accepter un ton spontané.
- **Facebook** : toujours utile pour toucher une audience large et plus diverse, les groupes locaux et la publicité ciblée.
- **LinkedIn** : le réseau du B2B, des décideurs et du recrutement ; parfait pour l'expertise, les études de cas et la marque employeur.
- **YouTube** : vidéos longues, tutoriels et films d'entreprise, avec l'avantage d'être aussi un moteur de recherche.
- **WhatsApp Business** : souvent le canal où se conclut la conversation, avec catalogue, réponses rapides et étiquettes.

## Parler comme votre audience : français, arabe, darija

Au Maroc, le choix de la langue est un choix de positionnement. Le français reste dominant dans le B2B et sur LinkedIn ; l'arabe standard convient aux messages institutionnels ; la darija, écrite en lettres arabes ou latines, crée de la proximité avec le grand public sur Instagram, TikTok et Facebook. Beaucoup de marques mélangent les langues selon le format : un Reel en darija sous-titré en français, un carrousel en français, une annonce officielle en arabe.

L'essentiel est la cohérence avec votre marque : définissez dans un guide éditorial les langues par plateforme, le niveau de langue, les expressions à éviter et la manière de répondre aux commentaires. Évitez la traduction mot à mot, surtout pour l'humour.

## Construire une ligne éditoriale

Une ligne éditoriale solide repose sur quatre ou cinq piliers de contenus qui reviennent régulièrement :

- **L'expertise** : conseils, coulisses du métier, réponses aux questions fréquentes
- **La preuve** : réalisations, témoignages, chiffres que vous pouvez justifier
- **L'humain** : équipe, culture, événements internes
- **L'offre** : produits, services, promotions, nouveautés
- **La communauté** : contenus partagés par vos clients, jeux, sondages, questions

Des modèles graphiques cohérents avec votre [identité visuelle](/fr/blog/identite-visuelle-maroc) permettent de produire vite sans perdre en qualité, comme les gabarits que nous avons conçus pour les réseaux sociaux de [Proway](/fr/works/proway-branding-guidelines).

## Le calendrier marocain

Un calendrier éditorial au Maroc tient compte de temps forts propres au pays :

- **Ramadan** : les habitudes de connexion changent, avec une activité forte en soirée ; les contenus solidaires et familiaux y trouvent leur place
- **Aïd al-Fitr et Aïd al-Adha**, dont les dates suivent le calendrier lunaire
- **Le Nouvel An amazigh (Yennayer)**, désormais jour férié
- **La Fête du Trône (30 juillet)**, **la Marche verte (6 novembre)** et **la Fête de l'Indépendance (18 novembre)**
- **La rentrée scolaire, l'été et les grands salons** de votre secteur

Planifiez au moins un mois à l'avance, en gardant de la place pour l'actualité.

## Produire efficacement

La régularité compte plus que le volume. Regroupez la production : une demi-journée de tournage peut alimenter plusieurs semaines de Reels, de stories et de photos. Prévoyez des formats courts verticaux, des sous-titres systématiques et des accroches dans les premières secondes. Pour les vidéos plus ambitieuses, appuyez-vous sur une équipe de [production audiovisuelle](/fr/services/media-production).

## Modération et service client

Les réseaux sociaux sont devenus un canal de service client. Fixez des règles simples :

- Un délai de réponse annoncé et respecté, y compris en soirée et le week-end si votre activité l'exige
- Des réponses types pour les questions fréquentes, personnalisées à chaque fois
- Un circuit d'escalade pour les réclamations et les sujets sensibles
- Une règle claire : on répond publiquement avec courtoisie, on règle les détails en message privé

## Publicité et influence

La portée organique ne suffit souvent plus pour toucher de nouveaux clients. La publicité sur Meta, TikTok ou LinkedIn permet de cibler par ville, par centres d'intérêt ou par fonction. Pour l'influence, privilégiez les créateurs dont l'audience correspond vraiment à votre cible, formalisez la collaboration par un contrat et signalez clairement les partenariats rémunérés avec les outils prévus par les plateformes.

## Données personnelles : concours et formulaires

Concours, formulaires de contact ou d'inscription collectent des données personnelles. Au Maroc, ces traitements relèvent de la loi 09-08 : informez les participants, limitez les données collectées et renseignez-vous sur vos obligations auprès de la [CNDP](https://www.cndp.ma). Publiez un règlement clair pour chaque jeu-concours.

## Mesurer ce qui compte

- **Portée et impressions** pour la notoriété
- **Taux d'engagement, partages et enregistrements** pour la qualité des contenus
- **Clics, messages reçus et demandes de devis** pour l'impact commercial
- **Coût par contact** pour les campagnes payantes

Un reporting mensuel compare ces indicateurs aux objectifs et décide de ce qu'on arrête, de ce qu'on garde et de ce qu'on teste.

## Checklist mensuelle

- Calendrier du mois validé, avec les temps forts
- Contenus produits et programmés à l'avance
- Réponses aux messages et commentaires suivies chaque jour
- Campagnes payantes ajustées selon les résultats
- Rapport mensuel partagé et décisions prises

Vous voulez des réseaux sociaux qui génèrent des contacts plutôt que des likes ? [Parlons de votre marque](/fr/contact) et découvrez notre offre de [marketing digital et community management](/fr/services/digital-marketing).

## FAQ

### Combien de publications par semaine faut-il prévoir ?
Il n'y a pas de chiffre magique : choisissez un rythme que vous pouvez tenir sur la durée, avec des contenus de qualité. La régularité compte davantage que la fréquence.

### Faut-il publier en darija ou en français ?
Cela dépend de votre cible et de la plateforme. Le français fonctionne bien en B2B et sur LinkedIn, la darija crée de la proximité avec le grand public. Beaucoup de marques combinent les deux selon le format.

### TikTok est-il utile pour une entreprise B2B ?
Il peut l'être pour la marque employeur, la notoriété ou la pédagogie, mais LinkedIn reste généralement prioritaire pour toucher des décideurs.

### Vaut-il mieux une agence ou un community manager interne ?
Un profil interne connaît bien l'entreprise ; une agence apporte une équipe complète (stratégie, design, vidéo, publicité) et un regard extérieur. De nombreuses entreprises combinent les deux.`,
    },
    en: {
      title: "Social media management in Morocco: Instagram, TikTok, LinkedIn",
      excerpt: "Choosing platforms, French, Arabic or Darija, the Moroccan calendar, moderation, ads and measurement: a method for social media that serves your business.",
      seo_title: "Social Media Management in Morocco: A Guide | PSIPROD",
      seo_description: "Social media management in Morocco: picking platforms, Darija or French, the content calendar, moderation, paid ads, data law 09-08 and metrics that count.",
      seo_keywords: "social media management Morocco, social media agency Casablanca, community management Morocco, digital marketing Morocco, Instagram marketing Morocco, TikTok for business Morocco, LinkedIn B2B Morocco, Darija content",
      body: `Good social media management in Morocco is not about posting every day on every network. It is about choosing the platforms where your customers are, speaking their language, publishing useful or entertaining content consistently, replying fast and measuring what actually brings enquiries. Here is a practical method, adapted to how Moroccans use social media, to make your accounts work for your business.

## Choose platforms according to your customers

Each network has its role. It is better to be excellent on two platforms than mediocre on six.

- **Instagram**: a visual showcase for brands, products, food, fashion, real estate or events; Reels and stories for reach, direct messages for enquiries.
- **TikTok**: short, entertaining video, ideal for reaching a younger audience and building awareness, as long as you accept a spontaneous tone.
- **Facebook**: still useful for reaching a broad, diverse audience, local groups and targeted ads.
- **LinkedIn**: the network for B2B, decision-makers and recruitment; perfect for expertise, case studies and employer branding.
- **YouTube**: long videos, tutorials and company films, with the bonus of also being a search engine.
- **WhatsApp Business**: often where the conversation is closed, with a catalogue, quick replies and labels.

## Speak like your audience: French, Arabic, Darija

In Morocco, choosing a language is a positioning decision. French remains dominant in B2B and on LinkedIn; Modern Standard Arabic suits institutional messages; Darija, written in Arabic or Latin letters, builds closeness with the general public on Instagram, TikTok and Facebook. Many brands mix languages by format: a Darija Reel subtitled in French, a French carousel, an official announcement in Arabic.

What matters is consistency with your brand: set out in an editorial guide the languages per platform, the register, expressions to avoid and how to reply to comments. Avoid word-for-word translation, especially for humour.

## Build an editorial line

A solid editorial line rests on four or five recurring content pillars:

- **Expertise**: tips, behind the scenes, answers to frequent questions
- **Proof**: projects, testimonials, figures you can back up
- **People**: team, culture, internal events
- **Offer**: products, services, promotions, launches
- **Community**: content shared by customers, games, polls, questions

Graphic templates consistent with your [visual identity](/en/blog/identite-visuelle-maroc) let you produce quickly without losing quality, like the social media templates we designed for [Proway](/en/works/proway-branding-guidelines).

## The Moroccan calendar

A content calendar in Morocco follows the country's own highlights:

- **Ramadan**: online habits change, with strong evening activity; family and solidarity content fits well
- **Eid al-Fitr and Eid al-Adha**, whose dates follow the lunar calendar
- **Amazigh New Year (Yennayer)**, now a public holiday
- **Throne Day (30 July)**, **the Green March (6 November)** and **Independence Day (18 November)**
- **Back to school, summer and the major trade fairs** in your sector

Plan at least a month ahead, leaving room for current events.

## Produce efficiently

Consistency matters more than volume. Batch your production: half a day of filming can feed several weeks of Reels, stories and photos. Plan short vertical formats, systematic subtitles and hooks in the first seconds. For more ambitious videos, rely on a [media production](/en/services/media-production) team.

## Moderation and customer service

Social media has become a customer service channel. Set simple rules:

- A response time that is announced and respected, including evenings and weekends if your business requires it
- Template answers for frequent questions, personalised every time
- An escalation path for complaints and sensitive topics
- A clear rule: reply publicly and courteously, settle the details in private messages

## Ads and influencers

Organic reach is often no longer enough to win new customers. Advertising on Meta, TikTok or LinkedIn lets you target by city, interests or job function. For influencer marketing, choose creators whose audience really matches your target, formalise the collaboration in a contract and clearly label paid partnerships with the tools the platforms provide.

## Personal data: contests and forms

Contests, contact and sign-up forms collect personal data. In Morocco, this processing falls under law 09-08: inform participants, limit the data you collect and check your obligations with the [CNDP](https://www.cndp.ma). Publish clear rules for every contest.

## Measure what matters

- **Reach and impressions** for awareness
- **Engagement rate, shares and saves** for content quality
- **Clicks, messages and quote requests** for business impact
- **Cost per lead** for paid campaigns

A monthly report compares these indicators with the goals and decides what to stop, keep and test.

## Monthly checklist

- The month's calendar approved, including key dates
- Content produced and scheduled in advance
- Messages and comments followed up daily
- Paid campaigns adjusted to results
- Monthly report shared and decisions made

Want social media that brings enquiries rather than likes? [Let's talk about your brand](/en/contact) and discover our [digital marketing and social media](/en/services/digital-marketing) service.

## FAQ

### How many posts per week should we plan?
There is no magic number: pick a pace you can sustain with quality content. Consistency matters more than frequency.

### Should we post in Darija or French?
It depends on your audience and the platform. French works well in B2B and on LinkedIn; Darija builds closeness with the general public. Many brands combine both depending on the format.

### Is TikTok useful for a B2B company?
It can help with employer branding, awareness or education, but LinkedIn usually remains the priority for reaching decision-makers.

### Agency or in-house community manager?
An in-house profile knows the company well; an agency brings a full team (strategy, design, video, ads) and an outside view. Many companies combine both.`,
    },
    ar: {
      title: "إدارة مواقع التواصل في المغرب: Instagram وTikTok وLinkedIn",
      excerpt: "اختيار المنصات، والكتابة بالفرنسية أو العربية أو الدارجة، والتقويم المغربي، والإشراف، والإعلانات، والقياس: منهجية تجعل حساباتك في خدمة نشاطك.",
      seo_title: "إدارة مواقع التواصل الاجتماعي في المغرب: دليل | PSIPROD",
      seo_description: "إدارة مواقع التواصل في المغرب: اختيار المنصات، والدارجة أو الفرنسية، والتقويم التحريري، والإشراف، والإعلانات، والقانون 09-08، والمؤشرات المفيدة فعلاً.",
      seo_keywords: "إدارة مواقع التواصل الاجتماعي المغرب, وكالة سوشيال ميديا الدار البيضاء, التسويق الرقمي المغرب, تسويق إنستغرام للشركات, تيك توك للشركات المغرب, لينكدإن المغرب, محتوى بالدارجة",
      body: `الإدارة الجيدة لمواقع التواصل الاجتماعي في المغرب لا تعني النشر يومياً على كل الشبكات، بل تعني اختيار المنصات التي يوجد فيها عملاؤك، ومخاطبتهم بلغتهم، ونشر محتوى مفيد أو ممتع بانتظام، والرد بسرعة، وقياس ما يجلب فعلاً طلبات التواصل. إليك منهجية عملية تراعي عادات المغاربة في استعمال هذه الشبكات، حتى تعمل حساباتك لصالح نشاطك.

## اختر المنصات حسب عملائك

لكل شبكة دورها، ومن الأفضل أن تتميز في منصتين بدل أن تكون متوسطاً في ست.

- **Instagram**: واجهة بصرية للعلامات والمنتجات والمطاعم والموضة والعقار والفعاليات، مع Reels والقصص للانتشار، والرسائل الخاصة لاستقبال الطلبات.
- **TikTok**: فيديو قصير وممتع، مثالي للوصول إلى جمهور أصغر سناً وتعزيز الشهرة، شرط تقبّل نبرة عفوية.
- **Facebook**: لا يزال مفيداً للوصول إلى جمهور واسع ومتنوع، وللمجموعات المحلية والإعلانات الموجهة.
- **LinkedIn**: شبكة التعامل بين المقاولات وأصحاب القرار والتوظيف، ومثالية لإبراز الخبرة ودراسات الحالة وعلامة المشغّل.
- **YouTube**: الفيديوهات الطويلة والدروس التطبيقية والأفلام المؤسساتية، مع ميزة كونه محرك بحث أيضاً.
- **WhatsApp Business**: غالباً القناة التي تُختتم فيها المحادثة، مع الكتالوج والردود السريعة والتصنيفات.

## خاطب جمهورك بلغته: الفرنسية والعربية والدارجة

في المغرب، اختيار اللغة هو اختيار للتموقع. فالفرنسية تبقى سائدة في التعامل بين المقاولات وعلى LinkedIn، والعربية الفصحى تناسب الرسائل المؤسساتية، أما الدارجة، المكتوبة بالحروف العربية أو اللاتينية، فتخلق القرب من عموم الجمهور على Instagram وTikTok وFacebook. وكثير من العلامات تمزج بين اللغات حسب الصيغة: Reel بالدارجة مترجم إلى الفرنسية، وعرض صور بالفرنسية، وإعلان رسمي بالعربية.

والأهم هو الانسجام مع علامتك: حدّد في دليل تحريري اللغات المعتمدة لكل منصة، ومستوى اللغة، والعبارات التي يجب تجنبها، وطريقة الرد على التعليقات. وتجنّب الترجمة الحرفية، خاصة في الدعابة.

## بناء خط تحريري

يقوم الخط التحريري المتين على أربعة أو خمسة محاور محتوى تتكرر بانتظام:

- **الخبرة**: نصائح، وكواليس المهنة، وأجوبة عن الأسئلة المتكررة
- **الدليل**: الأعمال المنجزة، والشهادات، والأرقام التي يمكنك إثباتها
- **الجانب الإنساني**: الفريق، والثقافة الداخلية، والمناسبات
- **العرض**: المنتجات، والخدمات، والتخفيضات، والجديد
- **المجتمع**: محتوى يشاركه عملاؤك، ومسابقات، واستطلاعات، وأسئلة

وتتيح القوالب الجرافيكية المنسجمة مع [هويتك البصرية](/ar/blog/identite-visuelle-maroc) الإنتاج بسرعة دون التفريط في الجودة، مثل القوالب التي صممناها لحسابات [Proway](/ar/works/proway-branding-guidelines).

## التقويم المغربي

يراعي التقويم التحريري في المغرب محطات خاصة بالبلد:

- **رمضان**: تتغير عادات الاستعمال مع نشاط قوي في المساء، ويجد المحتوى العائلي والتضامني مكانه
- **عيد الفطر وعيد الأضحى**، وتتبع تواريخهما التقويم القمري
- **رأس السنة الأمازيغية (إيض يناير)**، وقد أصبح عطلة رسمية
- **عيد العرش (30 يوليوز)** و**ذكرى المسيرة الخضراء (6 نونبر)** و**عيد الاستقلال (18 نونبر)**
- **الدخول المدرسي والصيف والمعارض الكبرى** في قطاعك

خطّط قبل شهر على الأقل، مع ترك مساحة للأحداث الطارئة.

## الإنتاج بفعالية

الانتظام أهم من الكثرة. اجمع الإنتاج في حصص: نصف يوم من التصوير قد يغذي عدة أسابيع من Reels والقصص والصور. وخطّط لصيغ عمودية قصيرة، وترجمة مكتوبة دائمة، وجمل جذابة في الثواني الأولى. أما الفيديوهات الأكثر طموحاً، فاعتمد فيها على فريق [للإنتاج السمعي البصري](/ar/services/media-production).

## الإشراف وخدمة العملاء

أصبحت مواقع التواصل قناة لخدمة العملاء، لذا ضع قواعد بسيطة:

- أجل رد مُعلن ومحترم، بما في ذلك المساء وعطلة نهاية الأسبوع إذا تطلب نشاطك ذلك
- أجوبة نموذجية للأسئلة المتكررة، تُكيَّف في كل مرة
- مسار تصعيد للشكايات والمواضيع الحساسة
- قاعدة واضحة: الرد علناً بلباقة، وتسوية التفاصيل في الرسائل الخاصة

## الإعلانات والمؤثرون

لم يعد الانتشار الطبيعي كافياً في الغالب لكسب عملاء جدد. وتتيح الإعلانات على Meta وTikTok وLinkedIn الاستهداف حسب المدينة أو الاهتمامات أو الوظيفة. أما التعاون مع المؤثرين، فاختر صناع محتوى يتطابق جمهورهم فعلاً مع فئتك المستهدفة، ووثّق التعاون بعقد، وأشر بوضوح إلى الشراكات المدفوعة باستعمال الأدوات التي توفرها المنصات.

## المعطيات الشخصية: المسابقات والاستمارات

تجمع المسابقات واستمارات التواصل والتسجيل معطيات شخصية، وهي في المغرب معالجات تخضع للقانون 09-08: أخبر المشاركين، وقلّص المعطيات المجمعة، واستعلم عن التزاماتك لدى [اللجنة الوطنية لمراقبة حماية المعطيات ذات الطابع الشخصي](https://www.cndp.ma). وانشر نظاماً واضحاً لكل مسابقة.

## قِس ما يهم فعلاً

- **الوصول ومرات الظهور** لقياس الشهرة
- **نسبة التفاعل والمشاركات والحفظ** لقياس جودة المحتوى
- **النقرات والرسائل وطلبات عروض الأسعار** لقياس الأثر التجاري
- **كلفة كل طلب تواصل** في الحملات المدفوعة

ويقارن التقرير الشهري هذه المؤشرات بالأهداف، ويحدد ما يجب إيقافه وما يجب الإبقاء عليه وما يجب تجريبه.

## قائمة التحقق الشهرية

- تقويم الشهر مُصادَق عليه مع المحطات المهمة
- المحتوى منتج ومبرمج مسبقاً
- الرسائل والتعليقات متابعة يومياً
- الحملات المدفوعة معدّلة حسب النتائج
- التقرير الشهري مشارك والقرارات متخذة

هل تريد حسابات تجلب طلبات تواصل لا مجرد إعجابات؟ [لنتحدث عن علامتك](/ar/contact)، واكتشف خدمة [التسويق الرقمي وإدارة مواقع التواصل](/ar/services/digital-marketing).

## الأسئلة الشائعة

### كم منشوراً في الأسبوع يجب التخطيط له؟
لا يوجد رقم سحري: اختر إيقاعاً تستطيع الحفاظ عليه بمحتوى جيد، فالانتظام أهم من الوتيرة.

### هل ننشر بالدارجة أم بالفرنسية؟
يتوقف ذلك على جمهورك والمنصة. فالفرنسية تعمل جيداً مع المقاولات وعلى LinkedIn، والدارجة تخلق القرب من عموم الجمهور، وكثير من العلامات تجمع بينهما حسب الصيغة.

### هل يفيد TikTok مؤسسة تتعامل مع المقاولات؟
قد يفيد في علامة المشغّل والشهرة والتوعية، لكن LinkedIn يبقى عادة الأولوية للوصول إلى أصحاب القرار.

### وكالة أم مسؤول داخلي عن مواقع التواصل؟
المسؤول الداخلي يعرف المؤسسة جيداً، والوكالة توفر فريقاً كاملاً (الاستراتيجية، والتصميم، والفيديو، والإعلانات) ونظرة خارجية، وكثير من المؤسسات تجمع بين الاثنين.`,
    },
  },
  /* ------------------------------------------------------------------ 9. agence événementielle / stands Casablanca */
  {
    slug: 'agence-evenementielle-casablanca',
    service: 'stands-events',
    cover: '/media/blog/agence-evenementielle-casablanca.webp',
    published_at: '2026-10-21',
    author: 'PSIPROD',
    featured: false,
    tags: 'Événementiel, Stands, Salons professionnels, Galas, Design 3D, Casablanca',
    fr: {
      title: "Agence événementielle à Casablanca : stands, salons et galas",
      excerpt: "Stand de salon, convention ou gala : ce que fait une agence événementielle, le rétroplanning d'un salon, la validation en 3D, les critères de choix et la checklist avant l'ouverture.",
      seo_title: "Agence événementielle Casablanca : stands & salons | PSIPROD",
      seo_description: "Agence événementielle à Casablanca : conception de stands en 3D, fabrication, salons, galas et conventions. Rétroplanning, critères de choix et checklist.",
      seo_keywords: "agence événementielle Casablanca, conception de stand Maroc, stand salon Casablanca, organisation événement entreprise Maroc, gala entreprise Casablanca, stand 3D, scénographie événementielle, agence événementielle Maroc",
      body: `Une agence événementielle à Casablanca conçoit et produit vos stands de salon, conventions, lancements et galas, de l'idée jusqu'au démontage. Son rôle : transformer un objectif (rencontrer des clients, lancer un produit, réunir vos équipes) en un espace et un déroulé qui fonctionnent le jour J, dans les délais et selon les règles de l'organisateur. Voici comment préparer un projet événementiel, valider un stand avant fabrication et choisir le bon partenaire.

## Ce que fait une agence événementielle

Selon le projet, une agence prend en charge tout ou partie de la chaîne :

- **Conception** : concept créatif, plan d'implantation, scénographie
- **Visualisation 3D** : rendus réalistes du stand ou de la scène pour valider avant de fabriquer
- **Fabrication et aménagement** : structure, habillage graphique, mobilier, signalétique, éclairage
- **Technique** : son, lumière, écrans LED, régie, contenus vidéo
- **Coordination** : planning, prestataires, montage, présence sur site, démontage
- **Couverture** : photo et vidéo de l'événement pour vos réseaux et vos archives

Notre offre [stands et événements](/fr/services/stands-events) couvre ces étapes avec une équipe de conception et une équipe terrain.

## Le stand de salon : de l'objectif au plan

Un bon stand part d'objectifs clairs : nombre de rendez-vous visés, produits à montrer, image à transmettre. On en déduit ensuite l'organisation de l'espace :

- **Une zone d'appel** visible depuis l'allée : marque, message court, éclairage
- **Une zone de démonstration** pour les produits, écrans ou expériences
- **Un espace de discussion** pour les rendez-vous, plus calme
- **Un rangement** discret pour les brochures, les stocks et les affaires de l'équipe

Le flux des visiteurs compte autant que le décor : un stand trop fermé intimide, un stand trop encombré empêche la conversation. Un stand d'angle ou ouvert sur plusieurs côtés se travaille différemment d'un stand en ligne.

## Valider en 3D avant de fabriquer

La [conception 3D](/fr/services/3d-design) permet de voir le stand sous tous les angles, de vérifier les proportions, la lisibilité des visuels et l'emplacement des écrans avant d'engager la fabrication. C'est aussi un excellent support pour obtenir la validation de la direction et de l'organisateur du salon. Le [stand 3D réalisé pour Petrostar](/fr/works/petrostar-3d-stand) illustre cette étape de visualisation.

Pour les entreprises qui exposent souvent, un stand modulaire, réutilisable et facile à transporter peut être plus rentable qu'une construction unique pour chaque salon.

## Le rétroplanning d'un salon

1. Réserver l'emplacement et récupérer le dossier exposant et le règlement technique de l'organisateur
2. Définir les objectifs, le budget et les messages clés
3. Recevoir le concept, le plan et les vues 3D, puis valider
4. Fournir les contenus : logos, visuels, vidéos, textes, liste des produits exposés
5. Soumettre les plans à l'organisateur si le règlement l'exige
6. Lancer la fabrication, l'impression et la préparation des écrans
7. Organiser le transport, le montage et les contrôles avant l'ouverture
8. Assurer le salon, puis le démontage et le retour du matériel

Les grands salons marocains, comme le SIAM à Meknès ou GITEX Africa à Marrakech, imposent des créneaux de montage et des règles de sécurité précis : anticipez-les dès le départ.

## Galas, conventions et cérémonies

Un gala ou une cérémonie repose sur un déroulé minuté : arrivée des invités, discours, remises de prix, moments forts, animation. La scénographie, la lumière, le son et les contenus diffusés sur écran LED doivent être pensés ensemble, puis répétés. Nous avons par exemple assuré l'exécution des [Green Eyes Awards à Khouribga](/fr/works/green-eyes-awards-2023) et la production technique du gala annuel de Matarat Holding à Riyad.

Les points à cadrer :

- Le conducteur détaillé, minute par minute, partagé avec tous les intervenants
- Les contenus écran et les musiques, validés avant la répétition
- Une répétition générale sur place avec la régie
- Un responsable unique côté client pour les décisions de dernière minute

## Choisir son agence événementielle à Casablanca

- **Des réalisations construites** et visitables en photos, pas seulement des rendus
- **Une capacité 3D interne** pour itérer vite sur le concept
- **Un réseau de fabrication fiable** et une équipe présente au montage
- **Une équipe technique** maîtrisant son, lumière et écrans, ou des partenaires identifiés
- **Un devis détaillé**, poste par poste, qui permet de comparer
- **La capacité à intervenir hors de Casablanca**, dans d'autres villes du Maroc ou à l'étranger

## Ce qui fait varier le budget

Chaque projet est différent, d'où l'intérêt d'un devis détaillé. Les principaux facteurs sont la surface et le type de stand, le choix entre structure sur mesure et système modulaire, les matériaux et finitions, le nombre d'écrans et l'équipement technique, le mobilier, le transport, les horaires de montage et la possibilité de réutiliser les éléments sur les salons suivants.

## Transformer les visiteurs en contacts

Un stand réussi se mesure aux contacts qualifiés qu'il génère. Prévoyez une démonstration ou une expérience qui donne envie de s'arrêter, des QR codes vers une page dédiée ou un formulaire, et une équipe formée à engager la conversation. Le [stand conçu pour Fairouz](/fr/works/fairouz-exhibition-stand) utilisait par exemple des QR codes pour encourager le téléchargement de l'application.

La collecte de coordonnées sur un salon est un traitement de données personnelles soumis à la loi 09-08 : informez les visiteurs et consultez les obligations auprès de la [CNDP](https://www.cndp.ma). Enfin, relancez les contacts dans les jours qui suivent le salon, tant que la rencontre est encore fraîche. Pour éviter les pièges classiques, lisez aussi [les erreurs à éviter dans l'organisation d'un événement](/fr/blog/common-event-mistakes-to-avoid).

## Checklist avant l'ouverture

- Règlement technique de l'organisateur lu et respecté
- Concept et vues 3D validés par la direction
- Visuels et vidéos livrés au bon format
- Montage planifié avec une marge de sécurité
- Équipe du stand briefée sur les messages et la prise de contacts
- Plan de relance des contacts prêt

Vous préparez un salon, un lancement ou un gala ? [Présentez-nous votre projet](/fr/contact) : nous vous proposerons un concept et des vues 3D adaptés à vos objectifs.

## FAQ

### Combien de temps à l'avance faut-il préparer un stand ?
Le plus tôt possible : il faut laisser du temps à la conception, à la validation, à la fabrication et aux démarches auprès de l'organisateur. Un stand sur mesure demande plus de délai qu'un stand modulaire existant.

### Stand modulaire ou sur mesure ?
Le modulaire est souvent plus économique si vous exposez régulièrement ; le sur mesure permet un impact plus fort pour un salon stratégique. Les deux peuvent se combiner.

### La visualisation 3D est-elle indispensable ?
Elle n'est pas obligatoire, mais elle évite les mauvaises surprises : proportions, lisibilité, circulation. C'est aussi un bon support pour faire valider le projet en interne.

### Intervenez-vous en dehors de Casablanca ?
Oui. Nos projets événementiels nous ont notamment menés à Khouribga et à Riyad ; dites-nous où se déroule votre événement.`,
    },
    en: {
      title: "Event agency in Casablanca: exhibition stands, trade fairs, galas",
      excerpt: "Trade fair stand, convention or gala: what an event agency does, the trade fair timeline, validating in 3D, how to choose a partner and the checklist before opening day.",
      seo_title: "Event Agency Casablanca: Stands & Trade Fairs | PSIPROD",
      seo_description: "Event agency in Casablanca: 3D exhibition stand design, build, trade fairs, galas and conventions. A practical timeline, selection criteria and a checklist.",
      seo_keywords: "event agency Casablanca, exhibition stand design Morocco, trade fair stand Casablanca, corporate events Morocco, gala production Casablanca, 3D stand design, event production Morocco",
      body: `An event agency in Casablanca designs and produces your trade fair stands, conventions, launches and galas, from the first idea to the teardown. Its job is to turn a goal (meeting customers, launching a product, bringing your teams together) into a space and a run of show that work on the day, on time and within the organiser's rules. Here is how to prepare an event project, validate a stand before it is built and choose the right partner.

## What an event agency does

Depending on the project, an agency handles all or part of the chain:

- **Concept**: creative idea, floor plan, scenography
- **3D visualisation**: realistic renders of the stand or stage to approve before building
- **Build and fit-out**: structure, graphics, furniture, signage, lighting
- **Technical**: sound, lighting, LED screens, show control, video content
- **Coordination**: schedule, suppliers, build-up, on-site presence, teardown
- **Coverage**: photo and video of the event for your social media and archives

Our [stands and events](/en/services/stands-events) service covers these steps with a design team and an on-site team.

## The trade fair stand: from goal to floor plan

A good stand starts with clear goals: the number of meetings you want, the products to show, the image to convey. The layout follows:

- **An attraction zone** visible from the aisle: brand, short message, lighting
- **A demonstration zone** for products, screens or experiences
- **A meeting space** for appointments, quieter
- **Discreet storage** for brochures, stock and the team's belongings

Visitor flow matters as much as decoration: a closed stand intimidates, a cluttered one prevents conversation. A corner or island stand is designed differently from an inline stand.

## Validate in 3D before building

[3D design](/en/services/3d-design) lets you see the stand from every angle and check proportions, the legibility of visuals and screen positions before committing to the build. It is also an excellent way to get sign-off from management and from the fair organiser. The [3D stand created for Petrostar](/en/works/petrostar-3d-stand) shows this visualisation step.

For companies that exhibit often, a modular, reusable stand that is easy to transport can be more cost-effective than a one-off build for each fair.

## The trade fair timeline

1. Book your space and get the exhibitor pack and the organiser's technical rules
2. Set goals, budget and key messages
3. Receive the concept, plan and 3D views, then approve
4. Supply content: logos, visuals, videos, copy, list of products on display
5. Submit plans to the organiser if the rules require it
6. Start the build, printing and screen content
7. Organise transport, build-up and checks before opening
8. Run the fair, then the teardown and return of materials

Major Moroccan fairs, such as SIAM in Meknes or GITEX Africa in Marrakech, set strict build-up slots and safety rules: plan for them from the start.

## Galas, conventions and ceremonies

A gala or ceremony relies on a timed run of show: guest arrivals, speeches, awards, highlights, entertainment. Scenography, lighting, sound and LED screen content must be designed together, then rehearsed. For example, we delivered the [Green Eyes Awards in Khouribga](/en/works/green-eyes-awards-2023) and the technical production of Matarat Holding's annual gala in Riyadh.

Points to agree on:

- A detailed, minute-by-minute run of show shared with everyone involved
- Screen content and music approved before rehearsal
- A full on-site rehearsal with the control room
- A single decision-maker on the client side for last-minute calls

## Choosing an event agency in Casablanca

- **Built projects** you can see in photos, not just renders
- **In-house 3D skills** to iterate quickly on the concept
- **A reliable build network** and a team present during build-up
- **A technical team** for sound, lighting and screens, or identified partners
- **A detailed quote**, line by line, so you can compare
- **The ability to work outside Casablanca**, in other Moroccan cities or abroad

## What drives the budget

Every project is different, which is why a detailed quote matters. The main factors are the size and type of stand, custom build versus modular system, materials and finishes, the number of screens and technical equipment, furniture, transport, build-up hours and whether elements can be reused at future fairs.

## Turning visitors into leads

A successful stand is measured by the qualified leads it generates. Plan a demonstration or experience that makes people stop, QR codes to a dedicated page or form, and a team trained to start conversations. The [stand designed for Fairouz](/en/works/fairouz-exhibition-stand), for example, used QR codes to encourage app downloads.

Collecting contact details at a fair is personal data processing covered by Morocco's law 09-08: inform visitors and check your obligations with the [CNDP](https://www.cndp.ma). Finally, follow up with leads in the days after the fair, while the meeting is still fresh. To avoid the classic pitfalls, also read [common event mistakes to avoid](/en/blog/common-event-mistakes-to-avoid).

## Checklist before opening day

- Organiser's technical rules read and respected
- Concept and 3D views approved by management
- Visuals and videos delivered in the right format
- Build-up scheduled with a safety margin
- Stand team briefed on messages and lead capture
- Lead follow-up plan ready

Preparing a trade fair, launch or gala? [Tell us about your project](/en/contact): we will propose a concept and 3D views suited to your goals.

## FAQ

### How far ahead should a stand be prepared?
As early as possible: you need time for design, approval, the build and the organiser's paperwork. A custom stand needs more lead time than an existing modular one.

### Modular or custom stand?
Modular is often more economical if you exhibit regularly; custom gives stronger impact at a strategic fair. The two can be combined.

### Is 3D visualisation essential?
It is not mandatory, but it avoids unpleasant surprises with proportions, legibility and circulation. It is also a good way to get internal approval.

### Do you work outside Casablanca?
Yes. Our event projects have taken us to Khouribga and Riyadh, among other places; tell us where your event is taking place.`,
    },
    ar: {
      title: "وكالة تنظيم الفعاليات في الدار البيضاء: الأروقة والمعارض والحفلات",
      excerpt: "رواق في معرض أو مؤتمر أو حفل: ما تقوم به وكالة الفعاليات، والجدول الزمني للمعرض، والمصادقة بالأبعاد الثلاثية، ومعايير الاختيار، وقائمة التحقق قبل الافتتاح.",
      seo_title: "وكالة فعاليات في الدار البيضاء: أروقة ومعارض | PSIPROD",
      seo_description: "وكالة تنظيم الفعاليات في الدار البيضاء: تصميم الأروقة بالأبعاد الثلاثية وتنفيذها، والمعارض والحفلات والمؤتمرات، مع جدول زمني ومعايير اختيار وقائمة تحقق.",
      seo_keywords: "وكالة تنظيم الفعاليات الدار البيضاء, تصميم رواق معرض المغرب, أروقة المعارض الدار البيضاء, تنظيم فعاليات الشركات المغرب, حفلات الشركات, تصميم رواق ثلاثي الأبعاد, وكالة إيفنت المغرب",
      body: `تتولى وكالة تنظيم الفعاليات في الدار البيضاء تصميم وإنتاج أروقتك في المعارض ومؤتمراتك وإطلاق منتجاتك وحفلاتك، من الفكرة الأولى إلى التفكيك. ودورها تحويل هدف معين (لقاء العملاء، أو إطلاق منتج، أو جمع فرقك) إلى فضاء وبرنامج يشتغلان بنجاح يوم الحدث، في الآجال المحددة ووفق قواعد الجهة المنظمة. إليك كيف تحضّر مشروعاً للفعاليات، وتصادق على الرواق قبل تصنيعه، وتختار الشريك المناسب.

## ما الذي تقوم به وكالة الفعاليات؟

حسب المشروع، تتكفل الوكالة بالسلسلة كلها أو بجزء منها:

- **التصور**: الفكرة الإبداعية، ومخطط التوزيع، والسينوغرافيا
- **التصور ثلاثي الأبعاد**: صور واقعية للرواق أو المنصة للمصادقة قبل التصنيع
- **التصنيع والتجهيز**: الهيكل، والتغليف الجرافيكي، والأثاث، والتشوير، والإنارة
- **الجانب التقني**: الصوت، والإضاءة، وشاشات LED، وغرفة التحكم، ومحتوى الفيديو
- **التنسيق**: الجدول الزمني، والمزودون، والتركيب، والحضور في الموقع، والتفكيك
- **التغطية**: تصوير فوتوغرافي وفيديو للحدث لحساباتك وأرشيفك

وتغطي خدمتنا [للأروقة والفعاليات](/ar/services/stands-events) هذه المراحل بفريق للتصميم وفريق ميداني.

## رواق المعرض: من الهدف إلى المخطط

ينطلق الرواق الجيد من أهداف واضحة: عدد اللقاءات المنشودة، والمنتجات المعروضة، والصورة المراد إيصالها. ثم يُستخلص منها تنظيم الفضاء:

- **منطقة جذب** مرئية من الممر: العلامة، ورسالة قصيرة، وإنارة
- **منطقة عرض** للمنتجات أو الشاشات أو التجارب
- **فضاء للنقاش** أكثر هدوءاً لعقد اللقاءات
- **مكان تخزين** غير ظاهر للكتيبات والمخزون وأغراض الفريق

ومسار الزوار لا يقل أهمية عن الديكور: فالرواق المغلق أكثر من اللازم يُنفّر، والمكتظ يمنع الحوار. كما يختلف تصميم الرواق الزاوي أو المفتوح على عدة جهات عن الرواق المصطف.

## المصادقة بالأبعاد الثلاثية قبل التصنيع

يتيح [التصميم ثلاثي الأبعاد](/ar/services/3d-design) رؤية الرواق من كل الزوايا، والتحقق من الأبعاد ووضوح المرئيات ومواقع الشاشات قبل الالتزام بالتصنيع. وهو أيضاً وسيلة ممتازة للحصول على موافقة الإدارة والجهة المنظمة للمعرض. ويجسد [الرواق ثلاثي الأبعاد المنجز لـ Petrostar](/ar/works/petrostar-3d-stand) مرحلة التصور هذه.

وبالنسبة للمؤسسات التي تشارك كثيراً في المعارض، قد يكون الرواق المعياري القابل لإعادة الاستعمال وسهل النقل أكثر مردودية من بناء رواق جديد لكل معرض.

## الجدول الزمني للمعرض

1. حجز المساحة والحصول على ملف العارض والنظام التقني للجهة المنظمة
2. تحديد الأهداف والميزانية والرسائل الأساسية
3. استلام التصور والمخطط والمشاهد ثلاثية الأبعاد ثم المصادقة عليها
4. تسليم المحتوى: الشعارات، والمرئيات، والفيديوهات، والنصوص، ولائحة المنتجات المعروضة
5. عرض المخططات على الجهة المنظمة إذا اشترط النظام ذلك
6. إطلاق التصنيع والطباعة وتحضير محتوى الشاشات
7. تنظيم النقل والتركيب والمراقبة قبل الافتتاح
8. مواكبة المعرض، ثم التفكيك وإرجاع المعدات

وتفرض المعارض المغربية الكبرى، مثل المعرض الدولي للفلاحة بمكناس أو GITEX Africa بمراكش، مواعيد تركيب وقواعد سلامة دقيقة، فاستحضرها منذ البداية.

## الحفلات والمؤتمرات والمراسم

يقوم الحفل أو الحدث الرسمي على برنامج مضبوط بالدقيقة: وصول الضيوف، والكلمات، وتسليم الجوائز، واللحظات القوية، والتنشيط. ويجب التفكير في السينوغرافيا والإضاءة والصوت ومحتوى شاشات LED معاً، ثم إجراء التمارين. فقد تولينا مثلاً تنفيذ [حفل Green Eyes Awards بخريبكة](/ar/works/green-eyes-awards-2023)، والإنتاج التقني للحفل السنوي لشركة مطارات القابضة بالرياض.

النقاط التي يجب ضبطها:

- برنامج مفصل دقيقة بدقيقة يتقاسمه جميع المتدخلين
- محتوى الشاشات والموسيقى مصادق عليهما قبل التمرين
- تمرين عام في الموقع مع غرفة التحكم
- مسؤول واحد من جهة الزبون لقرارات اللحظة الأخيرة

## كيف تختار وكالة الفعاليات في الدار البيضاء؟

- **أعمال منفذة فعلاً** يمكن رؤيتها في الصور، لا مجرد تصورات
- **كفاءة داخلية في الأبعاد الثلاثية** لتطوير التصور بسرعة
- **شبكة تصنيع موثوقة** وفريق حاضر أثناء التركيب
- **فريق تقني** يتقن الصوت والإضاءة والشاشات، أو شركاء معروفون
- **عرض أسعار مفصل** بنداً بنداً يتيح المقارنة
- **القدرة على العمل خارج الدار البيضاء**، في مدن مغربية أخرى أو في الخارج

## ما الذي يحدد الميزانية؟

كل مشروع مختلف، ولهذا تبرز أهمية عرض الأسعار المفصل. وأهم العوامل هي مساحة الرواق ونوعه، والاختيار بين هيكل حسب الطلب أو نظام معياري، والمواد والتشطيبات، وعدد الشاشات والتجهيزات التقنية، والأثاث، والنقل، وتوقيت التركيب، وإمكانية إعادة استعمال العناصر في المعارض القادمة.

## تحويل الزوار إلى فرص تواصل

يُقاس نجاح الرواق بعدد الاتصالات المؤهلة التي يولّدها. فخطّط لعرض أو تجربة تدفع الزائر إلى التوقف، ورموز QR تقود إلى صفحة مخصصة أو استمارة، وفريق مدرَّب على فتح الحوار. فقد اعتمد [الرواق المصمم لـ Fairouz](/ar/works/fairouz-exhibition-stand) مثلاً على رموز QR لتشجيع تحميل التطبيق.

وجمع بيانات الاتصال في المعرض معالجة لمعطيات شخصية يؤطرها القانون 09-08: أخبر الزوار، واطلع على التزاماتك لدى [اللجنة الوطنية لمراقبة حماية المعطيات ذات الطابع الشخصي](https://www.cndp.ma). وأخيراً، تواصل مع من التقيتهم في الأيام الموالية للمعرض ما دام اللقاء حاضراً في أذهانهم. ولتجنب الأخطاء المعتادة، اقرأ أيضاً [الأخطاء الشائعة التي يجب تجنبها في الفعاليات](/ar/blog/common-event-mistakes-to-avoid).

## قائمة التحقق قبل الافتتاح

- النظام التقني للجهة المنظمة مقروء ومحترم
- التصور والمشاهد ثلاثية الأبعاد مصادق عليها من الإدارة
- المرئيات والفيديوهات مسلّمة بالصيغة المناسبة
- التركيب مبرمج مع هامش أمان
- فريق الرواق على علم بالرسائل وبطريقة جمع الاتصالات
- خطة متابعة الاتصالات جاهزة

هل تحضّر لمعرض أو إطلاق منتج أو حفل؟ [حدثنا عن مشروعك](/ar/contact)، وسنقترح عليك تصوراً ومشاهد ثلاثية الأبعاد تلائم أهدافك.

## الأسئلة الشائعة

### كم من الوقت يلزم لتحضير رواق؟
كلما كان ذلك مبكراً كان أفضل، إذ يجب ترك الوقت للتصميم والمصادقة والتصنيع والإجراءات لدى الجهة المنظمة. ويتطلب الرواق حسب الطلب أجلاً أطول من رواق معياري جاهز.

### رواق معياري أم حسب الطلب؟
المعياري غالباً أوفر إذا كنت تشارك بانتظام، والمصمم حسب الطلب يمنح أثراً أقوى في معرض استراتيجي، ويمكن الجمع بينهما.

### هل التصور ثلاثي الأبعاد ضروري؟
ليس إلزامياً، لكنه يجنبك المفاجآت في الأبعاد والوضوح وحركة الزوار، كما أنه وسيلة جيدة للحصول على المصادقة الداخلية.

### هل تشتغلون خارج الدار البيضاء؟
نعم، فقد قادتنا مشاريعنا في الفعاليات إلى خريبكة والرياض وغيرهما، فأخبرنا بمكان تنظيم حدثك.`,
    },
  },
];

/**
 * Sentence of the filming guide before Morocco went back to GMT (20 September 2026), and its replacement.
 * @type {Array<['fr' | 'en' | 'ar', string, string]>}
 */
export const TIME_ZONE_FIX = [
  ["fr", "le pays vit à GMT+1 la majeure partie de l'année et revient à GMT pendant le Ramadan.", "le pays est revenu à l'heure GMT en septembre 2026."],
  ["en", "the country runs on GMT+1 for most of the year and switches back to GMT during Ramadan.", "the country returned to GMT in September 2026."],
  ["ar", "إذ يعتمد المغرب توقيت GMT+1 معظم أيام السنة ويعود إلى توقيت GMT خلال شهر رمضان.", "إذ عاد المغرب إلى توقيت GMT في سبتمبر 2026."],
];
