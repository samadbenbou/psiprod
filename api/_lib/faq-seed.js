// @ts-check
/**
 * General questions shipped with the website live chat (seeded once into the `faqs` table, then edited in
 * /admin/faqs). Answers only use facts published elsewhere on the site: services, contact details, address,
 * tools and the CCM filming authorisation. No prices or delays are promised: those come with each quote.
 * `keywords`: extra words or phrases (any language) that visitors may type; `link`: optional "Learn more" page.
 * @type {Array<{ category: string, keywords: string, link: string,
 *   question_en: string, question_fr: string, question_ar: string, answer_en: string, answer_fr: string, answer_ar: string }>}
 */
export const FAQ_SEED = [
  {
    category: 'Services',
    keywords: 'services, offer, what do you do, agency, prestations, propose, faites, خدمات, تقدمون, ماذا تفعلون',
    link: '/services',
    question_en: 'What services does PSIPROD offer?',
    question_fr: 'Quels services propose PSIPROD ?',
    question_ar: 'ما هي الخدمات التي تقدمها PSIPROD؟',
    answer_en:
      'PSIPROD is a creative, media and production agency based in Casablanca. We cover branding, UX/UI design, media production (video, photography, editing and motion design), exhibition stands and events, 3D design, web and app development, and digital marketing.',
    answer_fr:
      'PSIPROD est une agence de création, de médias et de production basée à Casablanca. Nous couvrons le branding, le design UX/UI, la production audiovisuelle (vidéo, photo, montage et motion design), les stands et l’événementiel, la 3D, le développement web et mobile, et le marketing digital.',
    answer_ar:
      'PSIPROD وكالة إبداعية للإعلام والإنتاج مقرها الدار البيضاء. نقدم خدمات الهوية البصرية، وتصميم تجربة وواجهة المستخدم، والإنتاج السمعي البصري (الفيديو والتصوير والمونتاج والموشن ديزاين)، وأجنحة المعارض والفعاليات، والتصميم ثلاثي الأبعاد، وتطوير المواقع والتطبيقات، والتسويق الرقمي.',
  },
  {
    category: 'Quotes & pricing',
    keywords: 'price, prices, pricing, cost, how much, budget, quote, quotation, estimate, rates, tarif, tarifs, prix, coût, combien, devis, estimation, سعر, أسعار, ثمن, تكلفة, كم, ميزانية, عرض سعر',
    link: '/contact',
    question_en: 'How much does a project cost and how do I get a quote?',
    question_fr: 'Combien coûte un projet et comment obtenir un devis ?',
    question_ar: 'كم تكلفة المشروع وكيف أحصل على عرض سعر؟',
    answer_en:
      'Every project is priced on its scope, so we don’t publish fixed rates. Send us your brief (goals, deliverables, deadline and budget range) through the contact form or here in the chat, and we’ll come back with a detailed quote.',
    answer_fr:
      'Chaque projet est chiffré selon son périmètre : nous ne publions donc pas de tarifs fixes. Envoyez-nous votre brief (objectifs, livrables, délai et fourchette de budget) via le formulaire de contact ou ici dans le chat, et nous revenons vers vous avec un devis détaillé.',
    answer_ar:
      'نحدد سعر كل مشروع حسب نطاقه، لذلك لا ننشر أسعاراً ثابتة. أرسل لنا ملخص مشروعك (الأهداف، المخرجات، الموعد النهائي والميزانية التقريبية) عبر نموذج الاتصال أو هنا في المحادثة، وسنرسل لك عرض سعر مفصلاً.',
  },
  {
    category: 'Process',
    keywords: 'timeline, how long, duration, deadline, delay, weeks, délai, délais, durée, combien de temps, semaines, مدة, كم من الوقت, وقت, موعد',
    link: '',
    question_en: 'How long does a project take?',
    question_fr: 'Combien de temps dure un projet ?',
    question_ar: 'كم يستغرق إنجاز المشروع؟',
    answer_en:
      'It depends on the scope. Before anything starts, we agree on a schedule with clear milestones, and it is written into the quote. Tell us your deadline and we will tell you honestly what is possible.',
    answer_fr:
      'Cela dépend du périmètre. Avant de démarrer, nous validons ensemble un planning avec des étapes claires, inscrit dans le devis. Indiquez-nous votre échéance et nous vous dirons franchement ce qui est faisable.',
    answer_ar:
      'يعتمد ذلك على نطاق المشروع. قبل البدء نتفق معك على جدول زمني بمراحل واضحة يُذكر في عرض السعر. أخبرنا بموعدك النهائي وسنخبرك بصراحة بما هو ممكن.',
  },
  {
    category: 'Process',
    keywords: 'process, steps, how does it work, methodology, workflow, brief, kick-off, étapes, déroulement, méthode, comment ça marche, مراحل, خطوات, طريقة العمل, كيف تعملون',
    link: '/about',
    question_en: 'How does working with you go?',
    question_fr: 'Comment se déroule une collaboration avec vous ?',
    question_ar: 'كيف يتم العمل معكم؟',
    answer_en:
      'We start with your brief and a short discovery call, then send a proposal and a quote. Once it is approved, we kick off, share work at each key stage for your feedback, and deliver the final files — with follow-up after delivery.',
    answer_fr:
      'Nous partons de votre brief et d’un court échange de découverte, puis nous vous envoyons une proposition et un devis. Une fois validé, le projet démarre : nous partageons le travail à chaque étape clé pour vos retours, puis livrons les fichiers finaux, avec un suivi après livraison.',
    answer_ar:
      'نبدأ بملخص مشروعك ومكالمة تعارف قصيرة، ثم نرسل لك مقترحاً وعرض سعر. بعد الموافقة ننطلق في العمل ونشاركك النتائج في كل مرحلة أساسية لتبدي ملاحظاتك، ثم نسلم الملفات النهائية مع متابعة بعد التسليم.',
  },
  {
    category: 'Contact',
    keywords: 'where, located, location, address, office, visit, map, adresse, où, bureau, situé, locaux, عنوان, أين, مكتب, مقر, العنوان',
    link: '/contact',
    question_en: 'Where are you located?',
    question_fr: 'Où êtes-vous situés ?',
    question_ar: 'أين يقع مكتبكم؟',
    answer_en:
      'Our office is at 46, Bd Zerktouni, Apt 6 — Casablanca 20500, Morocco. We work with clients all over Morocco and abroad, on site or remotely. Please contact us before visiting so we can make sure the right people are there.',
    answer_fr:
      'Notre bureau se trouve au 46, Bd Zerktouni, Appt 6 — Casablanca 20500, Maroc. Nous travaillons avec des clients partout au Maroc et à l’international, sur place ou à distance. Contactez-nous avant de passer pour que les bonnes personnes soient présentes.',
    answer_ar:
      'يقع مكتبنا في 46، شارع الزرقطوني، الشقة 6 — الدار البيضاء 20500، المغرب. نعمل مع عملاء في جميع أنحاء المغرب وخارجه، حضورياً أو عن بعد. يرجى التواصل معنا قبل الزيارة لضمان حضور الأشخاص المناسبين.',
  },
  {
    category: 'Contact',
    keywords: 'contact, call, phone, number, email, mail, whatsapp, reach, talk, joindre, appeler, téléphone, numéro, écrire, اتصال, هاتف, رقم, بريد, واتساب, تواصل',
    link: '/contact',
    question_en: 'How can I contact the team?',
    question_fr: 'Comment contacter l’équipe ?',
    question_ar: 'كيف يمكنني التواصل مع الفريق؟',
    answer_en:
      'Email us at contact@psiprod.com, call +212 (0) 661-488052 or +212 (0) 660-986693, message us on WhatsApp, or use the contact form. You can also ask to talk to the team right here in the chat.',
    answer_fr:
      'Écrivez-nous à contact@psiprod.com, appelez le +212 (0) 661-488052 ou le +212 (0) 660-986693, envoyez-nous un message sur WhatsApp ou utilisez le formulaire de contact. Vous pouvez aussi demander à parler à l’équipe directement ici dans le chat.',
    answer_ar:
      'راسلنا على contact@psiprod.com، أو اتصل على ‎+212 (0) 661-488052 أو ‎+212 (0) 660-986693، أو أرسل لنا رسالة عبر واتساب، أو استخدم نموذج الاتصال. ويمكنك أيضاً طلب التحدث مع الفريق هنا في المحادثة.',
  },
  {
    category: 'Quotes & pricing',
    keywords: 'payment, pay, payment methods, transfer, bank, cheque, check, invoice, deposit, advance, paiement, payer, virement, chèque, facture, acompte, avance, دفع, أداء, تحويل, شيك, فاتورة, تسبيق, دفعة',
    link: '',
    question_en: 'How do payments work?',
    question_fr: 'Comment se passent les paiements ?',
    question_ar: 'كيف تتم عملية الدفع؟',
    answer_en:
      'We work from a signed quote. Payment is usually made by bank transfer or cheque, following the schedule set out in the quote (for example a deposit at kick-off and the balance on delivery). Every payment comes with an official invoice.',
    answer_fr:
      'Nous travaillons sur la base d’un devis signé. Le paiement se fait généralement par virement bancaire ou par chèque, selon l’échéancier indiqué dans le devis (par exemple un acompte au lancement et le solde à la livraison). Chaque paiement donne lieu à une facture officielle.',
    answer_ar:
      'نعمل على أساس عرض سعر موقّع. يتم الدفع عادة عبر تحويل بنكي أو شيك وفق الجدول المحدد في عرض السعر (مثلاً دفعة مسبقة عند الانطلاق والباقي عند التسليم). وكل دفعة تقابلها فاتورة رسمية.',
  },
  {
    category: 'Process',
    keywords: 'revision, revisions, changes, modify, edits, feedback, corrections, modification, modifier, retouches, allers-retours, تعديل, تعديلات, تغيير, ملاحظات',
    link: '',
    question_en: 'Are revisions included?',
    question_fr: 'Les modifications sont-elles incluses ?',
    question_ar: 'هل التعديلات مشمولة؟',
    answer_en:
      'Yes. Review points are planned at each key stage so your feedback is built in, and the number of revision rounds is specified in the quote. Extra changes outside the agreed scope are always discussed with you first.',
    answer_fr:
      'Oui. Des points de validation sont prévus à chaque étape clé pour intégrer vos retours, et le nombre d’allers-retours est précisé dans le devis. Toute modification hors du périmètre convenu est d’abord discutée avec vous.',
    answer_ar:
      'نعم. نخطط لنقاط مراجعة في كل مرحلة أساسية لإدراج ملاحظاتك، ويُحدد عدد جولات التعديل في عرض السعر. وأي تعديلات خارج النطاق المتفق عليه تتم مناقشتها معك مسبقاً.',
  },
  {
    category: 'Video & filming',
    keywords: 'authorization, authorisation, permit, license, licence, certificate, ccm, filming permit, shooting permit, autorisation, permis, certificat, autorisation de tournage, centre cinématographique, ترخيص, رخصة, شهادة, إذن التصوير, المركز السينمائي',
    link: '/about',
    question_en: 'Are you authorised to film in Morocco?',
    question_fr: 'Êtes-vous autorisés à tourner au Maroc ?',
    question_ar: 'هل لديكم ترخيص للتصوير في المغرب؟',
    answer_en:
      'Yes. PSIPROD holds a filming certificate and shooting authorisation from the CCM (Centre Cinématographique Marocain) in Rabat, so we can run professional shoots in Morocco with the proper authorisation. Tell us about your locations and we will advise on what each one needs.',
    answer_fr:
      'Oui. PSIPROD est titulaire d’un certificat et d’une autorisation de tournage délivrés par le CCM (Centre Cinématographique Marocain) à Rabat : nous pouvons donc mener des tournages professionnels au Maroc dans les règles. Parlez-nous de vos lieux de tournage et nous vous conseillerons sur ce que chacun nécessite.',
    answer_ar:
      'نعم. تحمل PSIPROD شهادة وترخيص تصوير من المركز السينمائي المغربي (CCM) بالرباط، ما يتيح لنا تنفيذ تصوير احترافي في المغرب وفق الإجراءات القانونية. أخبرنا بأماكن التصوير وسننصحك بما يتطلبه كل منها.',
  },
  {
    category: 'Video & filming',
    keywords: 'video, film, filming, shoot, shooting, commercial, promo video, promotional video, corporate film, spot, clip, documentary, photography, photo, editing, motion, drone, vidéo, tournage, filmer, film publicitaire, film institutionnel, photographie, montage, فيديو, تصوير, فيلم, فيديو إعلاني, فيلم مؤسساتي, مونتاج, صور',
    link: '/services/media-production',
    question_en: 'Do you produce videos and photo shoots?',
    question_fr: 'Réalisez-vous des vidéos et des shootings photo ?',
    question_ar: 'هل تنتجون مقاطع فيديو وجلسات تصوير؟',
    answer_en:
      'Yes — from concept and script to filming, photography, editing and motion design, for brand films, commercials, social media content, events and documentaries. Our filmmakers handle the whole production.',
    answer_fr:
      'Oui : du concept et du scénario jusqu’au tournage, à la photo, au montage et au motion design, pour des films de marque, des spots publicitaires, des contenus pour les réseaux sociaux, des événements et des documentaires. Nos réalisateurs prennent en charge toute la production.',
    answer_ar:
      'نعم، من الفكرة والسيناريو إلى التصوير والصور الفوتوغرافية والمونتاج والموشن ديزاين، للأفلام التعريفية والإعلانات ومحتوى وسائل التواصل الاجتماعي والفعاليات والأفلام الوثائقية. يتولى صناع الأفلام لدينا الإنتاج بالكامل.',
  },
  {
    category: '3D & software',
    keywords: '3d, render, rendering, modeling, modelling, animation, visualization, product, architecture, cinema 4d, c4d, blender, 3ds max, adobe, software, tools, rendu, modélisation, logiciels, outils, ثلاثي الأبعاد, تصميم ثلاثي, برامج, أدوات',
    link: '/services/3d-design',
    question_en: 'Do you do 3D, and which software do you use?',
    question_fr: 'Faites-vous de la 3D, et avec quels logiciels ?',
    question_ar: 'هل تقدمون التصميم ثلاثي الأبعاد، وما البرامج التي تستخدمونها؟',
    answer_en:
      'Yes: product visualisation, architectural and stand rendering, 3D animation and motion-ready assets. Our team works with Adobe Creative Cloud (Photoshop, Illustrator, Premiere Pro, After Effects…), Cinema 4D, Blender and 3ds Max.',
    answer_fr:
      'Oui : visualisation de produits, rendus d’architecture et de stands, animation 3D et éléments prêts pour le motion. Notre équipe travaille avec Adobe Creative Cloud (Photoshop, Illustrator, Premiere Pro, After Effects…), Cinema 4D, Blender et 3ds Max.',
    answer_ar:
      'نعم: تصوير المنتجات ثلاثي الأبعاد، وإخراج التصاميم المعمارية وأجنحة المعارض، والتحريك ثلاثي الأبعاد، وعناصر جاهزة للموشن. يعمل فريقنا ببرامج Adobe Creative Cloud (Photoshop وIllustrator وPremiere Pro وAfter Effects…) وCinema 4D وBlender و3ds Max.',
  },
  {
    category: 'Web & digital',
    keywords: 'website, web, site, app, application, mobile, ecommerce, e-commerce, online store, landing page, ux, ui, développement, site internet, appli, boutique en ligne, موقع, تطبيق, متجر إلكتروني, برمجة',
    link: '/services/web-app-development',
    question_en: 'Can you build my website or mobile app?',
    question_fr: 'Pouvez-vous créer mon site web ou mon application ?',
    question_ar: 'هل يمكنكم إنشاء موقعي الإلكتروني أو تطبيقي؟',
    answer_en:
      'Yes. We design the UX/UI and develop websites and mobile applications tailored to your needs, optimised for performance, usability and search engines — from a landing page to a complete platform.',
    answer_fr:
      'Oui. Nous concevons l’UX/UI et développons des sites web et des applications mobiles adaptés à vos besoins, optimisés pour la performance, l’ergonomie et le référencement, de la landing page à la plateforme complète.',
    answer_ar:
      'نعم. نصمم تجربة وواجهة المستخدم ونطور مواقع وتطبيقات جوال مصممة حسب احتياجاتك، ومحسّنة للأداء وسهولة الاستخدام ومحركات البحث، من صفحة هبوط بسيطة إلى منصة متكاملة.',
  },
  {
    category: 'Branding',
    keywords: 'logo, branding, brand, identity, visual identity, guidelines, rebranding, naming, graphic design, design, packaging, print, flyer, brochure, charte graphique, identité visuelle, marque, design graphique, emballage, هوية, شعار, علامة تجارية, هوية بصرية, تصميم جرافيك, تغليف, مطبوعات',
    link: '/services/branding',
    question_en: 'Can you create my logo and brand identity?',
    question_fr: 'Pouvez-vous créer mon logo et mon identité visuelle ?',
    question_ar: 'هل يمكنكم تصميم شعاري وهويتي البصرية؟',
    answer_en:
      'Yes. We build strong, cohesive identities: brand platform, logo, colours, typography, visual system and brand guidelines, plus all the applications you need (stationery, packaging, signage, social media).',
    answer_fr:
      'Oui. Nous créons des identités fortes et cohérentes : plateforme de marque, logo, couleurs, typographies, système visuel et charte graphique, ainsi que toutes les déclinaisons nécessaires (papeterie, packaging, signalétique, réseaux sociaux).',
    answer_ar:
      'نعم. نبني هويات قوية ومتناسقة: منصة العلامة، والشعار، والألوان، والخطوط، والنظام البصري، ودليل الهوية، إضافة إلى كل التطبيقات التي تحتاجها (المطبوعات، والتغليف، واللافتات، ووسائل التواصل الاجتماعي).',
  },
  {
    category: 'Events',
    keywords: 'event, events, stand, booth, exhibition, trade show, fair, conference, launch, scenography, événement, événementiel, salon, exposition, scénographie, فعالية, فعاليات, معرض, جناح, مؤتمر',
    link: '/services/stands-events',
    question_en: 'Do you design exhibition stands and organise events?',
    question_fr: 'Concevez-vous des stands et organisez-vous des événements ?',
    question_ar: 'هل تصممون أجنحة المعارض وتنظمون الفعاليات؟',
    answer_en:
      'Yes. We design and produce exhibition stands and corporate events from A to Z — concept, 3D design, production, logistics and on-site coverage — combining creativity with logistical precision.',
    answer_fr:
      'Oui. Nous concevons et réalisons des stands et des événements d’entreprise de A à Z — concept, design 3D, fabrication, logistique et couverture sur place — en alliant créativité et précision logistique.',
    answer_ar:
      'نعم. نصمم وننفذ أجنحة المعارض وفعاليات الشركات من الألف إلى الياء: الفكرة، والتصميم ثلاثي الأبعاد، والتصنيع، والخدمات اللوجستية، والتغطية في الموقع، بالجمع بين الإبداع والدقة التنظيمية.',
  },
  {
    category: 'Web & digital',
    keywords: 'marketing, social media, instagram, tiktok, ads, advertising, campaign, seo, content, community, publicité, campagne, réseaux sociaux, community management, contenu, تسويق, إعلانات, حملة, وسائل التواصل, محتوى',
    link: '/services/digital-marketing',
    question_en: 'Do you handle social media and digital marketing?',
    question_fr: 'Gérez-vous les réseaux sociaux et le marketing digital ?',
    question_ar: 'هل تتولون إدارة وسائل التواصل الاجتماعي والتسويق الرقمي؟',
    answer_en:
      'Yes. We plan and run campaigns that turn attention into growth: strategy, content creation, social media management and paid advertising, for brands from Morocco to the GCC.',
    answer_fr:
      'Oui. Nous planifions et pilotons des campagnes qui transforment l’attention en croissance : stratégie, création de contenus, gestion des réseaux sociaux et publicité payante, pour des marques du Maroc jusqu’aux pays du Golfe.',
    answer_ar:
      'نعم. نخطط وننفذ حملات تحوّل الاهتمام إلى نمو: الاستراتيجية، وإنتاج المحتوى، وإدارة وسائل التواصل الاجتماعي، والإعلانات المموّلة، لعلامات تجارية من المغرب إلى دول الخليج.',
  },
  {
    category: 'Working together',
    keywords: 'international, abroad, foreign, outside morocco, remote, europe, france, gcc, dubai, currency, euro, dollar, étranger, international, à distance, devise, دولي, خارج المغرب, عن بعد, عملة',
    link: '/contact',
    question_en: 'Do you work with clients outside Morocco?',
    question_fr: 'Travaillez-vous avec des clients hors du Maroc ?',
    question_ar: 'هل تعملون مع عملاء خارج المغرب؟',
    answer_en:
      'Yes. We regularly collaborate remotely with international brands and agencies, in English, French and Arabic, and we can travel for shoots and events. Quotes can be issued in MAD, EUR or USD.',
    answer_fr:
      'Oui. Nous collaborons régulièrement à distance avec des marques et des agences internationales, en français, en anglais et en arabe, et nous pouvons nous déplacer pour les tournages et les événements. Les devis peuvent être établis en MAD, EUR ou USD.',
    answer_ar:
      'نعم. نتعاون بانتظام عن بعد مع علامات ووكالات دولية بالعربية والفرنسية والإنجليزية، ويمكننا السفر من أجل التصوير والفعاليات. ويمكن إصدار عروض الأسعار بالدرهم أو اليورو أو الدولار.',
  },
  {
    category: 'Working together',
    keywords: 'formats, files, deliverables, source files, raw, rights, usage rights, ownership, export, livrables, fichiers sources, droits, cession, صيغ, ملفات, المخرجات, حقوق, ملكية',
    link: '',
    question_en: 'In which formats do you deliver, and who owns the files?',
    question_fr: 'Dans quels formats livrez-vous, et à qui appartiennent les fichiers ?',
    question_ar: 'بأي صيغ تسلمون الأعمال، ومن يملك الملفات؟',
    answer_en:
      'We deliver in the formats each use needs (web, social media, print, screens or broadcast). Which source files are handed over and the usage rights you receive are written into the quote, so everything is clear before we start.',
    answer_fr:
      'Nous livrons dans les formats adaptés à chaque usage (web, réseaux sociaux, impression, écrans ou diffusion). Les fichiers sources remis et les droits d’utilisation cédés sont précisés dans le devis, pour que tout soit clair avant de commencer.',
    answer_ar:
      'نسلم الأعمال بالصيغ المناسبة لكل استخدام (الويب، ووسائل التواصل، والطباعة، والشاشات أو البث). ويُحدَّد في عرض السعر ما يُسلَّم من الملفات المصدرية وحقوق الاستخدام الممنوحة، حتى يكون كل شيء واضحاً قبل البدء.',
  },
  {
    category: 'Working together',
    keywords: 'urgent, rush, asap, fast, quickly, express, tight deadline, tomorrow, this week, rapide, vite, en urgence, délai serré, عاجل, سريع, مستعجل, في أقرب وقت',
    link: '/contact',
    question_en: 'Can you handle an urgent project?',
    question_fr: 'Pouvez-vous gérer un projet urgent ?',
    question_ar: 'هل يمكنكم التعامل مع مشروع عاجل؟',
    answer_en:
      'Often, yes. Share your deadline as early as possible: if the schedule allows, we set up an express production plan and confirm it in the quote. The fastest way is to call or message us on WhatsApp.',
    answer_fr:
      'Souvent, oui. Communiquez-nous votre échéance le plus tôt possible : si le planning le permet, nous mettons en place un plan de production express, confirmé dans le devis. Le plus rapide est de nous appeler ou de nous écrire sur WhatsApp.',
    answer_ar:
      'غالباً نعم. أخبرنا بموعدك النهائي في أقرب وقت: إذا سمح الجدول نضع خطة إنتاج سريعة ونؤكدها في عرض السعر. وأسرع طريقة هي الاتصال بنا أو مراسلتنا عبر واتساب.',
  },
  {
    category: 'Working together',
    keywords: 'portfolio, showreel, case studies, case study, references, examples, previous work, your work, réalisations, références, exemples, book, travaux, أعمالكم, نماذج, سابقة أعمال, أعمال سابقة',
    link: '/works',
    question_en: 'Where can I see your work?',
    question_fr: 'Où puis-je voir vos réalisations ?',
    question_ar: 'أين يمكنني الاطلاع على أعمالكم؟',
    answer_en:
      'Browse our case studies on the Works page — branding, films, 3D, websites and events — and see the brands we work with on the Clients page. We are happy to share more references related to your project.',
    answer_fr:
      'Découvrez nos études de cas sur la page Réalisations — branding, films, 3D, sites web et événements — et les marques qui nous font confiance sur la page Clients. Nous pouvons aussi vous partager d’autres références proches de votre projet.',
    answer_ar:
      'تصفح دراسات الحالة في صفحة أعمالنا: الهوية البصرية والأفلام والتصميم ثلاثي الأبعاد والمواقع والفعاليات، وتعرّف على العلامات التي نعمل معها في صفحة العملاء. ويسعدنا مشاركتك مراجع أخرى قريبة من مشروعك.',
  },
  {
    category: 'Careers',
    keywords: 'job, jobs, career, careers, hiring, recruit, recruitment, internship, intern, cv, resume, apply, work with you, emploi, recrutement, stage, candidature, postuler, carrière, وظيفة, وظائف, توظيف, تدريب, سيرة ذاتية, عمل',
    link: '/careers',
    question_en: 'Are you hiring?',
    question_fr: 'Recrutez-vous ?',
    question_ar: 'هل لديكم فرص عمل؟',
    answer_en:
      'We are always happy to meet talented designers, filmmakers, developers, content writers and producers. See our open positions on the Careers page and apply with your CV and cover letter — spontaneous applications are welcome too.',
    answer_fr:
      'Nous sommes toujours ravis de rencontrer des designers, réalisateurs, développeurs, rédacteurs et producteurs talentueux. Consultez nos offres sur la page Carrières et postulez avec votre CV et votre lettre de motivation ; les candidatures spontanées sont aussi les bienvenues.',
    answer_ar:
      'يسعدنا دائماً التعرف على مصممين وصناع أفلام ومطورين وكتّاب محتوى ومنتجين موهوبين. اطلع على الوظائف المتاحة في صفحة الوظائف وقدّم سيرتك الذاتية ورسالة التحفيز، كما نرحب بالطلبات التلقائية.',
  },
];
