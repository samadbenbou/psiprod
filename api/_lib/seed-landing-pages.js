// @ts-check
/**
 * Landing pages for searches in Marrakech (docs/SEO-PLAN.md, section 3), plus the Google titles and descriptions of
 * the services. Used once by the DATA_MIGRATIONS entry 'seo_landing_marrakech' (schema.js): pages are added only when
 * their address is free, and service texts only fill empty fields. Everything stays editable in /admin.
 *
 * One page per search intent, not one per city and service: near-identical city pages are what Google calls doorway pages.
 * The Marrakech office comes from the history shown on the website (2026). No Marrakech address, client or project is
 * given here, because none is published.
 *
 * Body markup: see frontend/src/lib/article.ts. service: slug of the related service (its projects are shown on the page).
 */

/** @typedef {{ title: string, seo_title: string, seo_description: string, seo_keywords: string, body: string }} LandingText */
/** @typedef {{ slug: string, service: string, cover: string, fr: LandingText, en: LandingText, ar: LandingText }} Landing */

/** @type {Landing[]} */
export const LANDING_PAGES = [
  {
    slug: 'production-audiovisuelle-marrakech',
    service: 'media-production',
    cover: '/media/works/autohall-interview.webp',
    fr: {
      title: 'Production audiovisuelle à Marrakech',
      seo_title: 'Production audiovisuelle Marrakech : film, vidéo | PSIPROD',
      seo_description: "Agence de production vidéo à Marrakech : films institutionnels, publicités, hôtels et riads, événements, photo et drone. Du scénario au montage. Devis détaillé.",
      seo_keywords: 'production audiovisuelle Marrakech, production vidéo Marrakech, agence de production Marrakech, société de production Marrakech, vidéaste Marrakech, film institutionnel Marrakech, tournage Marrakech, drone Marrakech',
      body: `PSIPROD est une agence de production audiovisuelle fondée à Casablanca en 2018, avec un bureau à Marrakech depuis 2026. Nous prenons en charge votre film ou votre reportage photo du premier brief à la livraison : idée, scénario, autorisations, tournage, montage, étalonnage et versions pour chaque écran. Vous avez un seul interlocuteur, en français, en arabe ou en anglais.

## Les vidéos que nous produisons à Marrakech

- **Film institutionnel et film de marque** : présenter une entreprise, un site ou un savoir-faire
- **Spot publicitaire** pour la télévision, le web et les réseaux sociaux
- **Vidéo pour hôtels, riads et restaurants** : visite, ambiance, équipe, expérience client
- **Captation d'événements** : séminaires, congrès, lancements, soirées, avec un film récapitulatif
- **Interviews et témoignages** de clients, de dirigeants ou de collaborateurs
- **Contenus verticaux** pour Instagram, TikTok et YouTube Shorts
- **Clips musicaux et documentaires**
- **Photographie** d'entreprise, de lieux et de produits
- **Motion design** et animation 2D ou 3D, quand une image filmée ne suffit pas

Le détail de nos prestations se trouve sur la page [production audiovisuelle](/fr/services/media-production).

## Hôtels, riads et tourisme : filmer une expérience

À Marrakech, une grande partie des clients réservent depuis l'étranger, après avoir vu des images. Une bonne vidéo d'hôtel ne montre pas seulement des chambres : elle fait sentir la lumière du patio, l'accueil, le petit déjeuner sur la terrasse. Nous préparons donc le tournage selon les heures de lumière et l'occupation de l'établissement, pour ne pas gêner vos clients.

Une seule journée bien préparée peut fournir un film principal, des extraits verticaux pour les réseaux sociaux et une série de photos pour votre site et les plateformes de réservation.

## Séminaires, congrès et événements d'entreprise

La ville accueille des salons, des congrès et des voyages d'entreprise toute l'année. Pour un événement, nous définissons avec vous, avant le jour J, les moments à ne pas manquer, les personnes à interviewer et les formats attendus. Un court montage destiné aux réseaux sociaux peut être prévu en priorité, puis le film complet est livré après validation.

Vous organisez aussi l'événement ? Voyez notre page [agence événementielle à Marrakech](/fr/agence-evenementielle-marrakech).

## Autorisations de tournage et drone

Un tournage professionnel dans la rue, dans la médina ou dans un monument se prépare : selon le lieu et le projet, il faut une autorisation de tournage et l'accord du gestionnaire du site. Les prises de vues par drone sont soumises à une autorisation spécifique au Maroc, à demander longtemps à l'avance. Nous vérifions ces points dès le brief, et proposons une autre solution quand un délai est trop court.

Vous venez de l'étranger pour tourner ? Notre guide du [tournage au Maroc](/fr/blog/tournage-au-maroc) explique les démarches, le matériel et les équipes.

## Comment se passe un projet

1. **Brief** : votre objectif, votre public, vos dates et votre budget
2. **Proposition** : une idée, un plan de tournage et un devis détaillé
3. **Préparation** : scénario, repérage, autorisations, casting si nécessaire
4. **Tournage** à Marrakech ou dans la région : Palmeraie, Agafay, Atlas, Essaouira
5. **Montage** : musique, étalonnage, sous-titres et versions en français, arabe ou anglais
6. **Livraison** des fichiers adaptés à votre site, aux réseaux sociaux et à la projection

## Combien coûte une vidéo professionnelle à Marrakech ?

Le prix dépend surtout du nombre de jours de tournage, de la taille de l'équipe, des lieux, des autorisations, des comédiens et du nombre de versions à livrer. Un témoignage filmé en une demi-journée et une publicité avec décors n'ont pas le même budget. Avec un objectif clair et deux ou trois exemples de vidéos que vous aimez, nous pouvons établir un devis poste par poste.

Pour bien préparer votre demande, lisez aussi [réussir son film institutionnel au Maroc](/fr/blog/film-institutionnel-maroc), puis [envoyez-nous votre projet](/fr/contact).

## FAQ

### PSIPROD a-t-elle une équipe à Marrakech ?
Nous avons ouvert un bureau à Marrakech en 2026, en plus de notre siège de Casablanca. L'équipe de tournage est constituée selon votre projet et vos dates.

### Combien de temps faut-il pour produire une vidéo ?
Cela dépend du scénario, des autorisations et du nombre de validations. Nous vous donnons un calendrier précis avec le devis. Si vous avez une date fixe, comme un salon ou une ouverture, dites-le dès le premier message.

### Filmez-vous en dehors de Marrakech ?
Oui. Nous tournons dans tout le Maroc et à l'international. Nos projets nous ont menés à Casablanca, à Béni Mellal, à Khouribga et dans les pays du Golfe.

### Pouvez-vous livrer la vidéo en plusieurs langues ?
Oui, en français, en arabe et en anglais, avec des sous-titres ou une voix off.

### Faites-vous aussi les photos pendant le tournage ?
Oui, si c'est prévu au planning. Regrouper photo et vidéo le même jour évite de mobiliser deux fois votre établissement ou votre équipe.`,
    },
    en: {
      title: 'Media production in Marrakech',
      seo_title: 'Media Production Marrakech: Video & Film Company | PSIPROD',
      seo_description: 'Media production company in Marrakech: corporate films, commercials, hotel and riad videos, event coverage, photography and drone. Get a detailed quote.',
      seo_keywords: 'media production Marrakech, video production Marrakech, video production company Marrakech, production company Marrakech, videographer Marrakech, corporate video Marrakech, filming in Marrakech, drone Marrakech',
      body: `PSIPROD is a media production company founded in Casablanca in 2018, with an office in Marrakech since 2026. We take your film or photo shoot from first brief to final files: idea, script, permits, filming, editing, colour grading and versions for every screen. You deal with one contact person, in English, French or Arabic.

## What we produce in Marrakech

- **Corporate and brand films** that present a company, a site or a craft
- **Commercials** for television, the web and social media
- **Hotel, riad and restaurant videos**: the place, the mood, the team, the guest experience
- **Event coverage** for conferences, seminars, launches and gala evenings, with a highlights film
- **Interviews and testimonials** with clients, managers or staff
- **Vertical content** for Instagram, TikTok and YouTube Shorts
- **Music videos and documentaries**
- **Photography** of companies, places and products
- **Motion design** and 2D or 3D animation, when live footage is not enough

You will find the full list on our [media production](/en/services/media-production) page.

## Hotels, riads and tourism: filming an experience

Many of Marrakech's guests book from abroad, after seeing pictures. A good hotel video does more than show rooms: it lets people feel the light in the courtyard, the welcome, breakfast on the roof terrace. We plan the shoot around the light and your occupancy, so that your guests are not disturbed.

One well-prepared day can give you a main film, vertical clips for social media and a set of photos for your website and booking platforms.

## Conferences, seminars and corporate events

The city hosts trade shows, conferences and company trips all year round. Before your event, we agree with you on the moments that matter, the people to interview and the formats you need. A short edit for social media can be planned first, and the full film follows once you approve it.

Do you also need someone to run the event? See our [event agency in Marrakech](/en/agence-evenementielle-marrakech) page.

## Filming permits and drones

Professional filming in the street, in the medina or in a monument needs preparation: depending on the place and the project, you need a filming permit and the agreement of whoever manages the site. Drone filming requires a specific authorisation in Morocco, to be requested well in advance. We check this from the first brief, and suggest an alternative when time is too short.

Coming from abroad? Our guide to [filming in Morocco](/en/blog/tournage-au-maroc) covers permits, equipment and crews.

## How a project works

1. **Brief**: your goal, your audience, your dates and your budget
2. **Proposal**: an idea, a shooting plan and a detailed quote
3. **Preparation**: script, location scouting, permits, casting if needed
4. **Filming** in Marrakech or nearby: the Palmeraie, Agafay, the Atlas, Essaouira
5. **Editing**: music, colour grading, subtitles and versions in English, French or Arabic
6. **Delivery** of files made for your website, social media and the big screen

## How much does a professional video cost in Marrakech?

The price depends mostly on the number of shooting days, the size of the crew, the locations, the permits, the actors and the number of versions. A testimonial filmed in half a day and a commercial with sets do not have the same budget. With a clear goal and two or three videos you like, we can prepare an itemised quote.

To prepare your request, read our guide to [corporate films in Morocco](/en/blog/film-institutionnel-maroc), then [tell us about your project](/en/contact).

## FAQ

### Does PSIPROD have a team in Marrakech?
We opened an office in Marrakech in 2026, in addition to our head office in Casablanca. The crew is put together for your project and your dates.

### How long does it take to produce a video?
It depends on the script, the permits and the number of approval rounds. You receive a precise schedule with the quote. If you have a fixed date, such as a trade show or an opening, tell us in your first message.

### Do you film outside Marrakech?
Yes. We film across Morocco and abroad. Our projects have taken us to Casablanca, Beni Mellal, Khouribga and the Gulf countries.

### Can you work with a foreign production or agency?
Yes. We work in English and French, and can handle a full production or only the part you need in Morocco.

### Can you deliver the video in several languages?
Yes, in English, French and Arabic, with subtitles or a voice-over.`,
    },
    ar: {
      title: 'الإنتاج السمعي البصري في مراكش',
      seo_title: 'إنتاج سمعي بصري في مراكش: أفلام وفيديوهات | PSIPROD',
      seo_description: 'شركة إنتاج فيديو في مراكش: أفلام مؤسساتية وإعلانات وفيديوهات للفنادق والرياضات وتغطية الفعاليات والتصوير الفوتوغرافي والجوي. اطلب عرض أسعار مفصلاً.',
      seo_keywords: 'إنتاج سمعي بصري مراكش, إنتاج إعلامي مراكش, شركة إنتاج فيديو مراكش, شركة إنتاج مراكش, تصوير فيديو مراكش, مصور فيديو مراكش, تصوير فعاليات مراكش, فيلم مؤسساتي مراكش',
      body: `PSIPROD وكالة إنتاج سمعي بصري تأسست في الدار البيضاء سنة 2018، ولها مكتب في مراكش منذ سنة 2026. نتولى فيلمك أو جلسة التصوير من أول لقاء إلى تسليم الملفات: الفكرة والسيناريو والتراخيص والتصوير والمونتاج وتصحيح الألوان ونسخ تناسب كل شاشة. تتعامل مع مخاطب واحد، بالعربية أو الفرنسية أو الإنجليزية.

## ماذا ننتج في مراكش؟

- **الأفلام المؤسساتية وأفلام العلامات التجارية** للتعريف بشركة أو موقع أو خبرة
- **الوصلات الإشهارية** للتلفزيون والويب ومواقع التواصل
- **فيديوهات الفنادق والرياضات والمطاعم**: المكان والأجواء والفريق وتجربة الزبون
- **تغطية الفعاليات**: الندوات والمؤتمرات وإطلاق المنتجات والحفلات، مع فيلم يلخص أبرز اللحظات
- **المقابلات والشهادات** مع الزبائن أو المسؤولين أو الموظفين
- **المحتوى العمودي** لإنستغرام وتيك توك ويوتيوب شورتس
- **الفيديو كليب والأفلام الوثائقية**
- **التصوير الفوتوغرافي** للشركات والأماكن والمنتجات
- **الموشن ديزاين** والرسوم المتحركة ثنائية وثلاثية الأبعاد، حين لا تكفي اللقطات المصورة

تجد تفاصيل خدماتنا في صفحة [الإنتاج الإعلامي](/ar/services/media-production).

## الفنادق والرياضات والسياحة: تصوير تجربة

يحجز كثير من زوار مراكش من الخارج بعد مشاهدة الصور. والفيديو الجيد لفندق لا يعرض الغرف فقط، بل ينقل ضوء الفناء وحفاوة الاستقبال وفطور السطح. لذلك نبرمج التصوير حسب أوقات الضوء ونسبة الإشغال، حتى لا نزعج نزلاءك.

ويمكن ليوم واحد محضّر جيداً أن يوفر فيلماً رئيسياً ومقاطع عمودية لمواقع التواصل ومجموعة صور لموقعك ومنصات الحجز.

## الندوات والمؤتمرات وفعاليات الشركات

تستقبل المدينة المعارض والمؤتمرات ورحلات الشركات طوال السنة. قبل الفعالية، نحدد معك اللحظات المهمة والأشخاص الذين سنحاورهم والصيغ المطلوبة. ويمكن إعطاء الأولوية لمقطع قصير لمواقع التواصل، ثم نسلم الفيلم الكامل بعد مصادقتك.

هل تحتاج أيضاً إلى من ينظم الفعالية؟ اطلع على صفحة [وكالة تنظيم الفعاليات في مراكش](/ar/agence-evenementielle-marrakech).

## تراخيص التصوير والطائرات المسيّرة

يتطلب التصوير المهني في الشارع أو المدينة العتيقة أو المعالم التاريخية تحضيراً مسبقاً: فحسب المكان والمشروع، يلزم ترخيص بالتصوير وموافقة الجهة المسيرة للموقع. ويخضع التصوير بالطائرات المسيّرة في المغرب لترخيص خاص ينبغي طلبه قبل الموعد بوقت كافٍ. نتحقق من هذه النقاط منذ البداية، ونقترح بديلاً عندما يكون الأجل قصيراً.

هل ستأتي من الخارج للتصوير؟ يشرح دليلنا حول [التصوير في المغرب](/ar/blog/tournage-au-maroc) التراخيص والمعدات والفرق.

## كيف يسير المشروع؟

1. **الموجز**: هدفك وجمهورك ومواعيدك وميزانيتك
2. **المقترح**: فكرة وخطة تصوير وعرض أسعار مفصل
3. **التحضير**: السيناريو ومعاينة المواقع والتراخيص واختيار الممثلين عند الحاجة
4. **التصوير** في مراكش أو ضواحيها: النخيل وأكفاي والأطلس والصويرة
5. **المونتاج**: الموسيقى وتصحيح الألوان والترجمة ونسخ بالعربية أو الفرنسية أو الإنجليزية
6. **التسليم** بملفات تناسب موقعك ومواقع التواصل والعرض على الشاشات الكبيرة

## كم تكلف صناعة فيديو احترافي في مراكش؟

يتوقف السعر أساساً على عدد أيام التصوير وحجم الفريق والمواقع والتراخيص والممثلين وعدد النسخ. فشهادة مصورة في نصف يوم لا تكلف مثل إعلان بديكورات. وبهدف واضح ومثالين أو ثلاثة لفيديوهات تعجبك، يمكننا إعداد عرض أسعار مفصل بنداً بنداً.

لتحضير طلبك، اقرأ أيضاً دليلنا حول [الفيلم المؤسساتي في المغرب](/ar/blog/film-institutionnel-maroc)، ثم [حدثنا عن مشروعك](/ar/contact).

## الأسئلة الشائعة

### هل لدى PSIPROD فريق في مراكش؟
افتتحنا مكتباً في مراكش سنة 2026، إضافة إلى مقرنا في الدار البيضاء. ونشكل فريق التصوير حسب مشروعك ومواعيدك.

### كم يستغرق إنتاج فيديو؟
يتوقف ذلك على السيناريو والتراخيص وعدد مراحل المصادقة. نقدم لك جدولاً زمنياً دقيقاً مع عرض الأسعار. وإذا كان لديك موعد ثابت، كمعرض أو افتتاح، فأخبرنا به منذ أول رسالة.

### هل تصورون خارج مراكش؟
نعم، نصور في جميع أنحاء المغرب وخارجه. فقد قادتنا مشاريعنا إلى الدار البيضاء وبني ملال وخريبكة ودول الخليج.

### هل يمكن تسليم الفيديو بعدة لغات؟
نعم، بالعربية والفرنسية والإنجليزية، مع ترجمة مكتوبة أو تعليق صوتي.

### هل تلتقطون الصور أيضاً أثناء التصوير؟
نعم، إذا كان ذلك مبرمجاً. فالجمع بين الصور والفيديو في اليوم نفسه يوفر عليك الوقت.`,
    },
  },
  {
    slug: 'agence-communication-marrakech',
    service: 'branding',
    cover: '/media/works/oxima-billboard.webp',
    fr: {
      title: 'Agence de communication à Marrakech',
      seo_title: 'Agence de communication Marrakech : web, branding | PSIPROD',
      seo_description: "Agence de communication à Marrakech : logo et identité visuelle, création de site web, réseaux sociaux, publicité et vidéo. Une seule équipe, un devis clair.",
      seo_keywords: 'agence de communication Marrakech, agence digitale Marrakech, création site web Marrakech, agence web Marrakech, création logo Marrakech, agence marketing digital Marrakech, community manager Marrakech',
      body: `Un logo dessiné par l'un, un site créé par un autre, des réseaux sociaux tenus par un troisième : c'est souvent ainsi qu'une marque perd sa cohérence. PSIPROD réunit ces métiers dans une même agence de communication, à Casablanca depuis 2018 et à Marrakech depuis 2026.

## Nos services de communication à Marrakech

- **Identité visuelle** : logo, charte graphique, papeterie, signalétique, en français et en arabe. Voir le [branding](/fr/services/branding)
- **Création de site web** : site vitrine, boutique en ligne, réservation, application mobile. Voir le [développement web et mobile](/fr/services/web-app-development)
- **Design d'interface** : parcours et écrans simples à utiliser. Voir le [design UX/UI](/fr/services/ux-ui-design)
- **Réseaux sociaux et publicité** : contenus, calendrier, campagnes Google et Meta. Voir le [marketing digital](/fr/services/digital-marketing)
- **Vidéo et photo** : des images originales plutôt que des banques d'images. Voir la [production audiovisuelle à Marrakech](/fr/production-audiovisuelle-marrakech)

## Créer un site web à Marrakech : ce qui compte vraiment

Beaucoup d'entreprises de la ville s'adressent à deux publics : des habitants, qui cherchent en français ou en arabe, et des visiteurs étrangers, qui cherchent souvent en anglais. Votre site doit donc parler plusieurs langues, avec une vraie adaptation des textes.

Il doit aussi s'ouvrir vite sur un téléphone, afficher clairement vos coordonnées et permettre de réserver ou de demander un devis sans effort. Nous intégrons le référencement dès la conception, car il coûte plus cher de le corriger après la mise en ligne. Notre guide sur la [création de site web au Maroc](/fr/blog/creation-site-web-maroc) détaille les étapes et les délais.

## Être trouvé sur Google à Marrakech

Pour une recherche locale, Google affiche souvent la carte avant les sites. Une fiche Google Business Profile complète, des avis de vrais clients, des coordonnées identiques partout et des pages utiles sont la base. Le [référencement naturel au Maroc](/fr/blog/referencement-seo-maroc) demande ensuite de la régularité : personne ne peut garantir la première place, et une agence sérieuse vous le dira.

## Pour qui travaillons-nous ?

Nous accompagnons des entreprises, des écoles, des marques et des institutions au Maroc, en Europe et dans le Golfe. L'identité et la campagne d'[Oxima Digital Academy](/fr/works/oxima-digital-academy-branding) ou le site d'[EcoHabitat Lux](/fr/works/ecohabitat-lux-website) montrent comment une même idée passe d'un support à l'autre.

## Comment démarrer

1. Vous nous décrivez votre activité, vos clients et votre objectif
2. Nous proposons une approche, un calendrier et un devis par prestation
3. Vous validez chaque étape avant la suivante
4. Nous livrons les fichiers sources et vous apprenons à les utiliser

[Parlez-nous de votre projet](/fr/contact) : un court message suffit pour commencer.

## FAQ

### Quel est le prix d'un site web à Marrakech ?
Il dépend du nombre de pages, des langues, des fonctions (paiement, réservation) et de la rédaction des contenus. Nous vous remettons un devis détaillé après un premier échange.

### Peut-on se rencontrer à Marrakech ?
Oui, sur rendez-vous. Les points de suivi peuvent aussi se faire en visioconférence.

### Puis-je confier seulement un logo ou un site ?
Oui. Chaque prestation peut être commandée seule, puis complétée plus tard.

### Travaillez-vous en arabe et en anglais ?
Oui. Nous concevons des supports en français, en arabe et en anglais, avec une mise en page adaptée au sens de lecture de l'arabe.`,
    },
    en: {
      title: 'Creative and communication agency in Marrakech',
      seo_title: 'Creative & Marketing Agency Marrakech: Web, Brand | PSIPROD',
      seo_description: 'Creative agency in Marrakech: logo and brand identity, website design, social media, online ads and video. One team, three languages and a clear quote.',
      seo_keywords: 'creative agency Marrakech, marketing agency Marrakech, communication agency Marrakech, web design Marrakech, website development Marrakech, branding agency Marrakech, digital agency Marrakech, social media agency Marrakech',
      body: `A logo from one supplier, a website from another, social media handled by a third: this is how brands lose their consistency. PSIPROD brings these skills together in one communication agency, in Casablanca since 2018 and in Marrakech since 2026.

## Our communication services in Marrakech

- **Brand identity**: logo, guidelines, stationery and signage, in Latin and Arabic scripts. See [branding](/en/services/branding)
- **Website design**: company websites, online shops, booking and mobile apps. See [web and app development](/en/services/web-app-development)
- **Interface design**: journeys and screens that are easy to use. See [UX/UI design](/en/services/ux-ui-design)
- **Social media and advertising**: content, calendar, Google and Meta campaigns. See [digital marketing](/en/services/digital-marketing)
- **Video and photography**: original images instead of stock pictures. See [media production in Marrakech](/en/production-audiovisuelle-marrakech)

## Web design in Marrakech: what really matters

Many businesses in the city serve two audiences: residents, who search in French or Arabic, and foreign visitors, who often search in English. Your website should speak to both, with texts that are adapted rather than simply translated.

It should also open fast on a phone, show your contact details clearly and let people book or ask for a quote without effort. We include search optimisation from the design stage, because fixing it after launch costs more. Our guide to [website development in Morocco](/en/blog/creation-site-web-maroc) explains the steps and timelines.

## Being found on Google in Marrakech

For a local search, Google often shows the map before the websites. A complete Google Business Profile, reviews from real customers, the same contact details everywhere and useful pages are the foundation. After that, [SEO in Morocco](/en/blog/referencement-seo-maroc) takes consistency: nobody can guarantee first place, and a serious agency will tell you so.

## Who we work with

We support companies, schools, brands and institutions in Morocco, Europe and the Gulf. The identity and campaign for [Oxima Digital Academy](/en/works/oxima-digital-academy-branding) and the [EcoHabitat Lux website](/en/works/ecohabitat-lux-website) show how one idea moves from one medium to the next.

## How to start

1. You tell us about your business, your customers and your goal
2. We propose an approach, a schedule and a quote for each service
3. You approve each step before the next one
4. We hand over the source files and show you how to use them

[Tell us about your project](/en/contact): a short message is enough to begin.

## FAQ

### How much does a website cost in Marrakech?
It depends on the number of pages, the languages, the features (payment, booking) and who writes the content. You receive a detailed quote after a first conversation.

### Can we meet in Marrakech?
Yes, by appointment. Follow-up meetings can also take place by video call.

### Can I order only a logo or only a website?
Yes. Each service can be ordered on its own and completed later.

### Do you work in Arabic and French?
Yes. We design in English, French and Arabic, with layouts adapted to the right-to-left reading of Arabic.`,
    },
    ar: {
      title: 'وكالة تواصل في مراكش',
      seo_title: 'وكالة تواصل في مراكش: مواقع وهوية بصرية | PSIPROD',
      seo_description: 'وكالة تواصل في مراكش: تصميم الشعار والهوية البصرية، وإنشاء المواقع الإلكترونية، ومواقع التواصل، والإعلانات، والفيديو. فريق واحد وعرض أسعار واضح.',
      seo_keywords: 'وكالة تواصل مراكش, وكالة تسويق رقمي مراكش, إنشاء مواقع مراكش, تصميم مواقع مراكش, تصميم شعار مراكش, وكالة إشهار مراكش, إدارة مواقع التواصل مراكش',
      body: `شعار من مزود، وموقع من آخر، ومواقع تواصل يديرها ثالث: هكذا تفقد العلامة التجارية انسجامها في كثير من الأحيان. تجمع PSIPROD هذه المهن في وكالة تواصل واحدة، في الدار البيضاء منذ 2018 وفي مراكش منذ 2026.

## خدماتنا في التواصل بمراكش

- **الهوية البصرية**: الشعار والدليل البصري والمطبوعات واللوحات، بالعربية والفرنسية. اطلع على [الهوية البصرية](/ar/services/branding)
- **إنشاء المواقع الإلكترونية**: مواقع تعريفية ومتاجر إلكترونية وحجز وتطبيقات. اطلع على [تطوير المواقع والتطبيقات](/ar/services/web-app-development)
- **تصميم الواجهات**: شاشات سهلة الاستعمال. اطلع على [تصميم تجربة المستخدم](/ar/services/ux-ui-design)
- **مواقع التواصل والإعلانات**: محتوى وجدول نشر وحملات على Google وMeta. اطلع على [التسويق الرقمي](/ar/services/digital-marketing)
- **الفيديو والتصوير**: صور أصلية بدل الصور الجاهزة. اطلع على [الإنتاج السمعي البصري في مراكش](/ar/production-audiovisuelle-marrakech)

## إنشاء موقع إلكتروني في مراكش: ما المهم فعلاً؟

تتوجه شركات كثيرة في المدينة إلى جمهورين: سكان يبحثون بالعربية أو الفرنسية، وزوار أجانب يبحثون غالباً بالإنجليزية. لذلك ينبغي أن يتحدث موقعك عدة لغات، بنصوص مكيّفة لا مترجمة حرفياً فقط.

وينبغي أيضاً أن يفتح بسرعة على الهاتف، وأن يعرض معلومات الاتصال بوضوح، وأن يتيح الحجز أو طلب عرض أسعار بسهولة. ندمج تحسين محركات البحث منذ مرحلة التصميم، لأن تصحيحه بعد الإطلاق أكثر كلفة. ويشرح دليلنا حول [إنشاء المواقع في المغرب](/ar/blog/creation-site-web-maroc) المراحل والآجال.

## الظهور على Google في مراكش

في عمليات البحث المحلية، يعرض Google الخريطة غالباً قبل المواقع. والأساس هو ملف Google Business Profile مكتمل، وتقييمات من زبائن حقيقيين، ومعلومات اتصال موحدة في كل مكان، وصفحات مفيدة. بعد ذلك يحتاج [تحسين محركات البحث في المغرب](/ar/blog/referencement-seo-maroc) إلى الاستمرارية: لا أحد يستطيع ضمان المرتبة الأولى، والوكالة الجادة ستخبرك بذلك.

## مع من نعمل؟

نرافق شركات ومدارس وعلامات تجارية ومؤسسات في المغرب وأوروبا والخليج. وتوضح هوية وحملة [Oxima Digital Academy](/ar/works/oxima-digital-academy-branding) وموقع [EcoHabitat Lux](/ar/works/ecohabitat-lux-website) كيف تنتقل فكرة واحدة من وسيلة إلى أخرى.

## كيف نبدأ؟

1. تصف لنا نشاطك وزبائنك وهدفك
2. نقترح مقاربة وجدولاً زمنياً وعرض أسعار لكل خدمة
3. تصادق على كل مرحلة قبل المرور إلى التالية
4. نسلمك الملفات المصدرية ونشرح لك طريقة استعمالها

[حدثنا عن مشروعك](/ar/contact)، فرسالة قصيرة تكفي للبدء.

## الأسئلة الشائعة

### كم يكلف إنشاء موقع إلكتروني في مراكش؟
يتوقف ذلك على عدد الصفحات واللغات والوظائف (الدفع والحجز) وكتابة المحتوى. نقدم لك عرض أسعار مفصلاً بعد أول محادثة.

### هل يمكن أن نلتقي في مراكش؟
نعم، بموعد مسبق. ويمكن أن تتم اجتماعات المتابعة عن بعد أيضاً.

### هل يمكنني طلب شعار فقط أو موقع فقط؟
نعم، يمكن طلب كل خدمة على حدة ثم إكمالها لاحقاً.

### هل تعملون بالفرنسية والإنجليزية؟
نعم، نصمم بالعربية والفرنسية والإنجليزية، مع إخراج يراعي اتجاه القراءة في العربية.`,
    },
  },
  {
    slug: 'agence-evenementielle-marrakech',
    service: 'stands-events',
    cover: '/media/works/green-eyes-awards.webp',
    fr: {
      title: 'Agence événementielle à Marrakech',
      seo_title: 'Agence événementielle Marrakech : stands & galas | PSIPROD',
      seo_description: "Agence événementielle à Marrakech : séminaires, galas, lancements et stands de salon. Conception 3D, scénographie, son, lumière, écrans et film de l'événement.",
      seo_keywords: 'agence événementielle Marrakech, organisation événement Marrakech, organisation séminaire Marrakech, stand salon Marrakech, stand GITEX Africa, soirée de gala Marrakech, scénographie Marrakech',
      body: `Un séminaire, une remise de prix ou un stand de salon à Marrakech se joue sur des détails : un plan clair, des fournisseurs coordonnés et quelqu'un sur place pour décider. PSIPROD conçoit et produit des événements d'entreprise et des stands d'exposition, depuis Casablanca et, depuis 2026, avec un bureau à Marrakech.

## Ce que nous organisons

- **Séminaires et congrès** : scène, écrans, signalétique, accueil, contenus projetés
- **Soirées de gala et remises de prix** : déroulé, scénographie, son et lumière
- **Lancements de produits** et inaugurations
- **Stands d'exposition** : concept 3D, fabrication, montage et démontage
- **Captation photo et vidéo** de l'événement, avec un film récapitulatif

Retrouvez le détail sur la page [stands et événements](/fr/services/stands-events).

## Exposer à Marrakech : préparer son stand

Pour un grand rendez-vous comme GITEX Africa, l'organisateur fixe le règlement technique, les créneaux de montage et les consignes de sécurité. Nous commençons par lire ce cahier des charges, puis nous dessinons le stand en 3D. Vous voyez les volumes, la circulation et la place des écrans avant la fabrication, quand une modification reste simple.

Le stand [Petrostar](/fr/works/petrostar-3d-stand) et le stand [Fairouz](/fr/works/fairouz-exhibition-stand) donnent une idée de ce travail.

## Une scène, des images et un film

Notre particularité est de réunir l'événement et l'image dans une même équipe. Les animations des écrans, l'identité de la soirée et le film final suivent la même direction artistique. C'est ainsi que nous avons travaillé pour les [Green Eyes Awards](/fr/works/green-eyes-awards-2023) à Khouribga. Pour la captation, voyez la [production audiovisuelle à Marrakech](/fr/production-audiovisuelle-marrakech).

## Les étapes d'un événement réussi

1. Définir l'objectif, le public et le budget
2. Réserver le lieu et vérifier ses contraintes techniques
3. Valider le concept, les visuels 3D et le déroulé minute par minute
4. Coordonner les fournisseurs et les autorisations nécessaires
5. Monter, tester et répéter avant l'arrivée des invités
6. Livrer les photos et le film, puis faire le bilan

Avant de vous lancer, lisez [les erreurs à éviter dans l'organisation d'un événement](/fr/blog/common-event-mistakes-to-avoid). Vous avez déjà une date ? [Écrivez-nous](/fr/contact).

## FAQ

### Combien de temps à l'avance faut-il s'y prendre ?
Le plus tôt possible, surtout au printemps et en automne, quand les lieux de Marrakech sont très demandés. Un stand sur mesure demande aussi du temps pour la conception, la validation et la fabrication.

### Pouvez-vous gérer seulement le stand ou la captation ?
Oui. Nous pouvons prendre en charge tout l'événement ou une seule partie, en coordination avec vos autres prestataires.

### Travaillez-vous avec des entreprises étrangères ?
Oui, en français, en anglais et en arabe. Nous avons déjà travaillé sur des événements au Maroc et en Arabie saoudite.

### Comment obtenir un devis ?
Indiquez-nous la date, le nombre d'invités ou la surface du stand, le lieu et votre objectif. Nous revenons vers vous avec des questions, puis un devis détaillé.`,
    },
    en: {
      title: 'Event agency in Marrakech',
      seo_title: 'Event Agency Marrakech: Conferences & Stands | PSIPROD',
      seo_description: 'Event agency in Marrakech: conferences, gala evenings, launches and exhibition stands. 3D design, staging, sound, lighting, screens and the event film.',
      seo_keywords: 'event agency Marrakech, event production Marrakech, corporate events Marrakech, conference organiser Marrakech, exhibition stand Marrakech, GITEX Africa stand, gala dinner Marrakech',
      body: `A conference, an awards night or a trade show stand in Marrakech depends on details: a clear plan, coordinated suppliers and someone on site who can decide. PSIPROD designs and produces corporate events and exhibition stands, from Casablanca and, since 2026, with an office in Marrakech.

## What we organise

- **Conferences and seminars**: stage, screens, signage, welcome desk, on-screen content
- **Gala evenings and award ceremonies**: running order, staging, sound and lighting
- **Product launches** and openings
- **Exhibition stands**: 3D concept, build, installation and removal
- **Photo and video coverage** of the event, with a highlights film

More details on our [stands and events](/en/services/stands-events) page.

## Exhibiting in Marrakech: preparing your stand

For a large show such as GITEX Africa, the organiser sets the technical rules, the build-up slots and the safety instructions. We read them first, then design the stand in 3D. You see the volumes, the visitor flow and the position of the screens before anything is built, when a change is still simple.

The [Petrostar](/en/works/petrostar-3d-stand) and [Fairouz](/en/works/fairouz-exhibition-stand) stands show what this looks like.

## One team for the stage, the visuals and the film

What sets us apart is that events and images are handled by the same team. Screen animations, the visual identity of the evening and the final film follow one creative direction. This is how we worked on the [Green Eyes Awards](/en/works/green-eyes-awards-2023) in Khouribga. For filming, see [media production in Marrakech](/en/production-audiovisuelle-marrakech).

## The steps of a successful event

1. Define the goal, the audience and the budget
2. Book the venue and check its technical limits
3. Approve the concept, the 3D visuals and the minute-by-minute schedule
4. Coordinate suppliers and the permits you need
5. Build, test and rehearse before guests arrive
6. Deliver the photos and the film, then review the results

Before you begin, read about [common event mistakes to avoid](/en/blog/common-event-mistakes-to-avoid). Already have a date? [Write to us](/en/contact).

## FAQ

### How early should we start?
As early as possible, especially for spring and autumn, when Marrakech venues are in high demand. A custom stand also needs time for design, approval and construction.

### Can you handle only the stand or only the filming?
Yes. We can take care of the whole event or a single part, together with your other suppliers.

### Do you work with foreign companies?
Yes, in English, French and Arabic. We have already worked on events in Morocco and Saudi Arabia.

### How do I get a quote?
Tell us the date, the number of guests or the size of the stand, the venue and your goal. We come back with questions, then a detailed quote.`,
    },
    ar: {
      title: 'وكالة تنظيم الفعاليات في مراكش',
      seo_title: 'تنظيم فعاليات في مراكش: مؤتمرات وأروقة | PSIPROD',
      seo_description: 'وكالة تنظيم فعاليات في مراكش: ندوات ومؤتمرات وحفلات وإطلاق منتجات وأروقة معارض. تصميم ثلاثي الأبعاد وسينوغرافيا وصوت وإضاءة وشاشات وفيلم للفعالية.',
      seo_keywords: 'تنظيم فعاليات مراكش, وكالة فعاليات مراكش, تنظيم مؤتمرات مراكش, تنظيم ندوات مراكش, تصميم أروقة معارض مراكش, تنظيم حفلات مراكش, GITEX Africa',
      body: `يتوقف نجاح ندوة أو حفل جوائز أو رواق معرض في مراكش على التفاصيل: خطة واضحة، ومزودون منسقون، وشخص حاضر في الموقع يتخذ القرار. تصمم PSIPROD فعاليات الشركات وأروقة المعارض وتنتجها، انطلاقاً من الدار البيضاء، ومن مكتبها في مراكش منذ سنة 2026.

## ماذا ننظم؟

- **الندوات والمؤتمرات**: المنصة والشاشات واللوحات والاستقبال والمحتوى المعروض
- **الحفلات وتسليم الجوائز**: البرنامج والسينوغرافيا والصوت والإضاءة
- **إطلاق المنتجات** وحفلات الافتتاح
- **أروقة المعارض**: التصور ثلاثي الأبعاد والتصنيع والتركيب والتفكيك
- **التغطية بالصور والفيديو**، مع فيلم يلخص أبرز اللحظات

تجد التفاصيل في صفحة [الأجنحة والفعاليات](/ar/services/stands-events).

## المشاركة في معرض بمراكش: كيف تحضّر رواقك؟

في موعد كبير مثل GITEX Africa، تحدد الجهة المنظمة القواعد التقنية ومواعيد التركيب وتعليمات السلامة. نبدأ بقراءتها، ثم نصمم الرواق بالأبعاد الثلاثية. فترى الأحجام وحركة الزوار ومواقع الشاشات قبل التصنيع، حين يكون التعديل ما زال سهلاً.

يعطيك رواق [Petrostar](/ar/works/petrostar-3d-stand) ورواق [Fairouz](/ar/works/fairouz-exhibition-stand) فكرة عن هذا العمل.

## فريق واحد للمنصة والصورة والفيلم

ما يميزنا هو أن الفريق نفسه يتولى الفعالية والصورة. فالرسوم المتحركة على الشاشات وهوية الحفل والفيلم النهائي تتبع توجهاً فنياً واحداً. هكذا اشتغلنا على حفل [Green Eyes Awards](/ar/works/green-eyes-awards-2023) في خريبكة. وللتصوير، اطلع على [الإنتاج السمعي البصري في مراكش](/ar/production-audiovisuelle-marrakech).

## مراحل فعالية ناجحة

1. تحديد الهدف والجمهور والميزانية
2. حجز المكان والتحقق من شروطه التقنية
3. المصادقة على التصور والمشاهد ثلاثية الأبعاد والبرنامج دقيقة بدقيقة
4. تنسيق المزودين والتراخيص اللازمة
5. التركيب والاختبار والتمرين قبل وصول الضيوف
6. تسليم الصور والفيلم ثم تقييم النتائج

قبل أن تبدأ، اقرأ [الأخطاء الشائعة التي يجب تجنبها في الفعاليات](/ar/blog/common-event-mistakes-to-avoid). هل حددت الموعد؟ [راسلنا](/ar/contact).

## الأسئلة الشائعة

### متى ينبغي أن نبدأ التحضير؟
في أقرب وقت ممكن، خصوصاً في الربيع والخريف حين يزداد الطلب على أماكن مراكش. ويحتاج الرواق المصمم حسب الطلب أيضاً إلى وقت للتصميم والمصادقة والتصنيع.

### هل يمكنكم تولي الرواق فقط أو التصوير فقط؟
نعم، يمكننا تولي الفعالية كاملة أو جزء منها، بالتنسيق مع باقي المزودين.

### هل تعملون مع شركات أجنبية؟
نعم، بالعربية والفرنسية والإنجليزية. وقد سبق أن عملنا على فعاليات في المغرب والمملكة العربية السعودية.

### كيف أحصل على عرض أسعار؟
أخبرنا بالتاريخ وعدد الضيوف أو مساحة الرواق والمكان والهدف. سنعود إليك بأسئلة ثم بعرض أسعار مفصل.`,
    },
  },
];

/**
 * Google title, description and keywords of each service, [fr, en, ar]. Only for fields still empty in /admin.
 * @type {Record<string, { title: [string, string, string], description: [string, string, string], keywords: [string, string, string] }>}
 */
export const SERVICE_SEO = {
  'media-production': {
    title: ['Production audiovisuelle Maroc : films & vidéos | PSIPROD', 'Media & Video Production Company in Morocco | PSIPROD', 'إنتاج سمعي بصري في المغرب: أفلام وفيديوهات | PSIPROD'],
    description: [
      "Production audiovisuelle à Casablanca, Marrakech et partout au Maroc : films institutionnels, spots, interviews, clips, photo et montage. Demandez un devis.",
      'Media production in Casablanca, Marrakech and across Morocco: corporate films, commercials, interviews, music videos, photography and editing. Get a quote.',
      'إنتاج سمعي بصري في الدار البيضاء ومراكش وكل المغرب: أفلام مؤسساتية وإعلانات ومقابلات وفيديو كليب وتصوير فوتوغرافي ومونتاج. اطلب عرض أسعار.',
    ],
    keywords: [
      'production audiovisuelle Maroc, société de production Casablanca, production vidéo Marrakech, film institutionnel, spot publicitaire, vidéaste Maroc',
      'media production Morocco, video production company Casablanca, video production Marrakech, corporate video Morocco, film production Morocco',
      'إنتاج سمعي بصري المغرب, شركة إنتاج الدار البيضاء, إنتاج فيديو مراكش, فيلم مؤسساتي, وصلة إشهارية',
    ],
  },
  branding: {
    title: ['Agence branding Maroc : logo et identité visuelle | PSIPROD', 'Branding Agency in Morocco: Logo & Identity | PSIPROD', 'وكالة هوية بصرية في المغرب: شعار وعلامة | PSIPROD'],
    description: [
      "Agence de branding à Casablanca et Marrakech : création de logo, charte graphique et identité visuelle en français et en arabe, prêtes pour tous vos supports.",
      'Branding agency in Casablanca and Marrakech: logo design, brand guidelines and visual identity in Latin and Arabic scripts, ready for every medium.',
      'وكالة هوية بصرية في الدار البيضاء ومراكش: تصميم الشعار والدليل البصري والهوية الكاملة بالعربية والفرنسية، جاهزة لكل الوسائط.',
    ],
    keywords: [
      'agence branding Casablanca, création logo Maroc, identité visuelle Maroc, charte graphique, création logo Marrakech',
      'branding agency Morocco, logo design Casablanca, brand identity Morocco, brand guidelines, logo design Marrakech',
      'هوية بصرية المغرب, تصميم شعار الدار البيضاء, تصميم شعار مراكش, دليل بصري',
    ],
  },
  'ux-ui-design': {
    title: ['Design UX/UI Maroc : sites et applications | PSIPROD', 'UX/UI Design Agency in Morocco: Web & Apps | PSIPROD', 'تصميم واجهات المستخدم UX/UI في المغرب | PSIPROD'],
    description: [
      "Design UX/UI au Maroc : parcours utilisateur, maquettes et interfaces de sites et d'applications, en français, arabe et anglais. Des écrans simples à utiliser.",
      'UX/UI design in Morocco: user journeys, mock-ups and interfaces for websites and apps, in English, French and Arabic. Screens that are easy to use.',
      'تصميم UX/UI في المغرب: مسار المستخدم والنماذج وواجهات المواقع والتطبيقات بالعربية والفرنسية والإنجليزية. شاشات بسيطة وسهلة الاستعمال.',
    ],
    keywords: [
      'design UX UI Maroc, agence UX Casablanca, maquette application mobile, webdesign Maroc, refonte site web',
      'UX UI design Morocco, UX agency Casablanca, app design Morocco, web design Morocco',
      'تصميم واجهات المستخدم المغرب, تجربة المستخدم, تصميم تطبيقات المغرب',
    ],
  },
  'stands-events': {
    title: ['Stands de salon et événements au Maroc | PSIPROD', 'Exhibition Stands & Events in Morocco | PSIPROD', 'أروقة المعارض والفعاليات في المغرب | PSIPROD'],
    description: [
      "Conception de stands d'exposition et organisation d'événements à Casablanca, Marrakech et partout au Maroc : concept 3D, fabrication, scène et montage.",
      'Exhibition stand design and corporate events in Casablanca, Marrakech and across Morocco: 3D concept, build, staging and installation.',
      'تصميم أروقة المعارض وتنظيم فعاليات الشركات في الدار البيضاء ومراكش وكل المغرب: تصور ثلاثي الأبعاد وتصنيع ومنصة وتركيب.',
    ],
    keywords: [
      'stand salon Casablanca, conception stand Maroc, agence événementielle Maroc, stand exposition Marrakech, scénographie',
      'exhibition stand Morocco, stand builder Casablanca, event agency Morocco, exhibition stand Marrakech',
      'تصميم رواق معرض المغرب, تنظيم فعاليات الدار البيضاء, أروقة معارض مراكش',
    ],
  },
  '3d-design': {
    title: ['Design 3D au Maroc : rendu et visualisation | PSIPROD', '3D Design & Rendering Studio in Morocco | PSIPROD', 'تصميم ثلاثي الأبعاد في المغرب: مشاهد وعرض | PSIPROD'],
    description: [
      "Design 3D au Maroc : visualisation de produits, rendu architectural, stands et animation. Voyez votre projet avant de le fabriquer ou de le construire.",
      '3D design in Morocco: product visualisation, architectural rendering, exhibition stands and animation. See your project before it is made or built.',
      'تصميم ثلاثي الأبعاد في المغرب: عرض المنتجات والتصور المعماري وأروقة المعارض والتحريك. شاهد مشروعك قبل تصنيعه أو بنائه.',
    ],
    keywords: [
      'design 3D Maroc, rendu 3D Casablanca, visualisation architecturale Maroc, animation 3D Maroc, rendu 3D Marrakech',
      '3D design Morocco, 3D rendering Casablanca, architectural visualisation Morocco, 3D animation Morocco',
      'تصميم ثلاثي الأبعاد المغرب, رندر معماري, موشن ديزاين المغرب',
    ],
  },
  'web-app-development': {
    title: ['Création de site web au Maroc & applications | PSIPROD', 'Website & App Development in Morocco | PSIPROD', 'إنشاء المواقع والتطبيقات في المغرب | PSIPROD'],
    description: [
      "Création de site web à Casablanca, Marrakech et partout au Maroc : sites vitrines, e-commerce et applications mobiles sur mesure, rapides et multilingues.",
      'Website and app development in Casablanca, Marrakech and across Morocco: company sites, online shops and custom mobile apps, fast and multilingual.',
      'إنشاء المواقع الإلكترونية في الدار البيضاء ومراكش وكل المغرب: مواقع تعريفية ومتاجر إلكترونية وتطبيقات حسب الطلب، سريعة ومتعددة اللغات.',
    ],
    keywords: [
      'création site web Maroc, agence web Casablanca, création site web Marrakech, site e-commerce Maroc, application mobile Maroc',
      'website development Morocco, web agency Casablanca, web design Marrakech, mobile app development Morocco',
      'إنشاء موقع إلكتروني المغرب, تطوير تطبيقات المغرب, إنشاء مواقع مراكش, متجر إلكتروني',
    ],
  },
  'digital-marketing': {
    title: ['Agence marketing digital au Maroc : social, Ads | PSIPROD', 'Digital Marketing Agency in Morocco | PSIPROD', 'وكالة تسويق رقمي في المغرب | PSIPROD'],
    description: [
      "Agence de marketing digital à Casablanca et Marrakech : contenus, réseaux sociaux et publicité en ligne, en français, arabe et anglais, du Maroc au Golfe.",
      'Digital marketing agency in Casablanca and Marrakech: content, social media and online advertising in English, French and Arabic, from Morocco to the Gulf.',
      'وكالة تسويق رقمي في الدار البيضاء ومراكش: محتوى ومواقع التواصل وإعلانات رقمية بالعربية والفرنسية والإنجليزية، من المغرب إلى الخليج.',
    ],
    keywords: [
      'agence marketing digital Maroc, agence digitale Casablanca, community management Maroc, publicité en ligne, agence digitale Marrakech',
      'digital marketing agency Morocco, social media agency Casablanca, online advertising Morocco, marketing agency Marrakech',
      'وكالة تسويق رقمي المغرب, إدارة مواقع التواصل, إعلانات رقمية, تسويق رقمي مراكش',
    ],
  },
};
