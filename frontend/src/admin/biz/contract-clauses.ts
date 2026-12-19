/**
 * Default clause library of the services contract (contrat de prestation de services), in French, Arabic and English.
 *
 * Moroccan law: Dahir des obligations et des contrats (DOC), Code de commerce (payment terms, as amended by law 69-21),
 * law 2-00 (copyright), law 09-08 (personal data, CNDP). References are kept general on purpose: these are
 * indicative templates, to be checked by a lawyer (the admin says so; the printed contract does not).
 *
 * The texts can be edited in Paramètres & modèles → Contrats (stored as overrides in biz.contract.clauses) and per contract.
 * Placeholders ({client}, {total}…) are filled when the contract is rendered; a line made only of {milestones},
 * {pricing} or {payment_schedule} is replaced by the corresponding table.
 */
import type { ClauseOverride, ContractClause, ContractLang, Lang3, PaymentStep } from "./types";

type Text = { title: string; body: string };
export type ClauseDef = { key: string; enabled: boolean; fr: Text; ar: Text; en: Text };

export const CONTRACT_LANGS: { code: ContractLang; label: string; short: string }[] = [
  { code: "fr", label: "Français", short: "FR" },
  { code: "ar", label: "العربية", short: "AR" },
  { code: "en", label: "English", short: "EN" },
];

export const CONTRACT_TITLE: Lang3 = { fr: "Contrat de prestation de services", ar: "عقد تقديم خدمات", en: "Services Agreement" };

/** Placeholders available in the clause texts (shown in the editors). */
export const PLACEHOLDERS: { key: string; label: string }[] = [
  { key: "{company}", label: "Raison sociale de l’agence" },
  { key: "{company_city}", label: "Ville de l’agence" },
  { key: "{client}", label: "Nom du client" },
  { key: "{subject}", label: "Objet du contrat" },
  { key: "{scope}", label: "Périmètre / livrables" },
  { key: "{date}", label: "Date du contrat" },
  { key: "{start_date}", label: "Date de début" },
  { key: "{end_date}", label: "Date de fin" },
  { key: "{deadline}", label: "Date de livraison finale" },
  { key: "{total_ht}", label: "Total HT" },
  { key: "{total_tax}", label: "TVA" },
  { key: "{total}", label: "Total TTC" },
  { key: "{total_words}", label: "Total TTC en lettres (FR / EN)" },
  { key: "{revisions}", label: "Allers-retours inclus" },
  { key: "{extra_rate}", label: "Tarif des travaux supplémentaires" },
  { key: "{approval_days}", label: "Délai de validation (jours)" },
  { key: "{acceptance_days}", label: "Délai de réserves (jours)" },
  { key: "{notice_days}", label: "Délai de mise en demeure (jours)" },
  { key: "{payment_days}", label: "Délai de paiement des factures (jours)" },
  { key: "{bank}", label: "Banque et RIB de l’agence" },
  { key: "{quote_ref}", label: "Référence du devis lié" },
  { key: "{place}", label: "Lieu de signature" },
  { key: "{milestones}", label: "Tableau du calendrier (seul sur sa ligne)" },
  { key: "{pricing}", label: "Tableau des prix (seul sur sa ligne)" },
  { key: "{payment_schedule}", label: "Tableau de l’échéancier (seul sur sa ligne)" },
];

export const CLAUSES: ClauseDef[] = [
  {
    key: "purpose",
    enabled: true,
    fr: {
      title: "Objet",
      body:
        "Le présent contrat a pour objet de définir les conditions dans lesquelles le Prestataire réalise, pour le compte du Client, la mission suivante : {subject}.\n" +
        "Le Client reconnaît avoir reçu du Prestataire, avant la signature du présent contrat, toutes les informations utiles sur la nature, le contenu et le prix de la mission.",
    },
    ar: {
      title: "موضوع العقد",
      body:
        "يهدف هذا العقد إلى تحديد الشروط التي ينجز بموجبها مقدم الخدمات لفائدة الزبون المهمة التالية: {subject}.\n" +
        "ويقر الزبون بأنه تلقى من مقدم الخدمات، قبل التوقيع على هذا العقد، جميع المعلومات المفيدة المتعلقة بطبيعة المهمة ومضمونها وثمنها.",
    },
    en: {
      title: "Purpose",
      body:
        "This Agreement sets out the terms and conditions under which the Agency shall carry out the following assignment for the Client: {subject}.\n" +
        "The Client acknowledges that, before signing this Agreement, it received from the Agency all relevant information on the nature, content and price of the assignment.",
    },
  },
  {
    key: "scope",
    enabled: true,
    fr: {
      title: "Périmètre de la mission et livrables",
      body:
        "La mission du Prestataire comprend les prestations et les livrables décrits ci-dessous :\n{scope}\n" +
        "Toute prestation qui n’est pas expressément mentionnée au présent article, dans le devis accepté ou dans un avenant signé par les deux Parties est exclue de la mission et fera, le cas échéant, l’objet d’un devis complémentaire.",
    },
    ar: {
      title: "نطاق المهمة والمخرجات",
      body:
        "تشمل مهمة مقدم الخدمات الخدمات والمخرجات المبينة أدناه:\n{scope}\n" +
        "وتعتبر خارج نطاق المهمة كل خدمة لم يرد ذكرها صراحة في هذه المادة أو في عرض الأثمان المقبول أو في ملحق موقع من الطرفين، وتكون عند الاقتضاء موضوع عرض أثمان تكميلي.",
    },
    en: {
      title: "Scope of work and deliverables",
      body:
        "The Agency’s assignment covers the services and deliverables described below:\n{scope}\n" +
        "Any service not expressly listed in this clause, in the accepted quotation or in an amendment signed by both Parties falls outside the scope of the assignment and, where requested, will be quoted separately.",
    },
  },
  {
    key: "timeline",
    enabled: true,
    fr: {
      title: "Calendrier et délais d’exécution",
      body:
        "Les travaux débutent le {start_date} et les livrables sont remis au plus tard le {deadline}, selon le calendrier prévisionnel suivant :\n{milestones}\n" +
        "Ces délais sont fixés sous réserve du respect par le Client de ses propres obligations, notamment la remise des contenus et les validations prévues à l’article « Obligations du Client ». Tout retard imputable au Client, à un tiers agissant pour son compte ou à un cas de force majeure reporte de plein droit les échéances d’une durée au moins égale, sans que la responsabilité du Prestataire puisse être engagée.",
    },
    ar: {
      title: "الجدول الزمني وآجال التنفيذ",
      body:
        "تنطلق الأشغال بتاريخ {start_date} وتسلم المخرجات في أجل أقصاه {deadline}، وفق الجدول الزمني التقديري التالي:\n{milestones}\n" +
        "وتحدد هذه الآجال شريطة وفاء الزبون بالتزاماته، لا سيما تسليم المحتويات والمصادقات المنصوص عليها في المادة المتعلقة بالتزامات الزبون. ويترتب بقوة القانون على كل تأخير يعزى إلى الزبون أو إلى أي شخص من الغير يعمل لحسابه أو إلى قوة قاهرة تمديد الآجال بمدة مساوية له على الأقل، دون أن تقوم مسؤولية مقدم الخدمات عن ذلك.",
    },
    en: {
      title: "Schedule and deadlines",
      body:
        "Work shall start on {start_date} and the deliverables shall be delivered no later than {deadline}, in accordance with the following provisional schedule:\n{milestones}\n" +
        "These deadlines are subject to the Client meeting its own obligations, in particular supplying content and approvals as set out in the “Client’s obligations” clause. Any delay attributable to the Client, to a third party acting on its behalf or to a force majeure event automatically extends the deadlines by at least the same period, and the Agency shall not be held liable for it.",
    },
  },
  {
    key: "cooperation",
    enabled: true,
    fr: {
      title: "Obligations du Client",
      body:
        "Le Client s’engage à collaborer activement à la bonne exécution de la mission et notamment à :\n" +
        "– désigner un interlocuteur unique disposant du pouvoir de valider les travaux ;\n" +
        "– remettre au Prestataire, dans les délais convenus, l’ensemble des éléments nécessaires (textes, logos, chartes graphiques, photographies, accès, informations techniques…) ;\n" +
        "– faire connaître par écrit ses validations ou ses demandes de modification dans un délai de {approval_days} jours ouvrables à compter de chaque présentation ;\n" +
        "– garantir qu’il détient les droits sur les éléments qu’il fournit et que leur utilisation ne porte pas atteinte aux droits de tiers.\n" +
        "À défaut de réponse dans ce délai, l’étape concernée est réputée validée. Lorsque le retard du Client dépasse trente (30) jours, le Prestataire peut facturer les travaux déjà réalisés et replanifier la suite de la mission en fonction de ses disponibilités.",
    },
    ar: {
      title: "التزامات الزبون",
      body:
        "يلتزم الزبون بالتعاون الفعال من أجل حسن تنفيذ المهمة، ولا سيما بما يلي:\n" +
        "– تعيين مخاطب وحيد مخول بالمصادقة على الأشغال؛\n" +
        "– موافاة مقدم الخدمات، داخل الآجال المتفق عليها، بجميع العناصر اللازمة (نصوص، شعارات، مواثيق بصرية، صور، أذونات الولوج، معلومات تقنية...)؛\n" +
        "– إبلاغ مصادقته أو طلبات التعديل كتابة داخل أجل {approval_days} أيام عمل ابتداء من تاريخ كل عرض؛\n" +
        "– ضمان تملكه للحقوق المتعلقة بالعناصر التي يقدمها وعدم مساس استعمالها بحقوق الغير.\n" +
        "وفي حالة عدم الرد داخل هذا الأجل، تعتبر المرحلة المعنية مصادقا عليها. وإذا تجاوز تأخر الزبون ثلاثين (30) يوما، جاز لمقدم الخدمات فوترة الأشغال المنجزة وإعادة برمجة ما تبقى من المهمة حسب توفره.",
    },
    en: {
      title: "Client’s obligations",
      body:
        "The Client shall cooperate actively in the performance of the assignment and, in particular, shall:\n" +
        "– appoint a single contact person with authority to approve the work;\n" +
        "– provide the Agency, within the agreed timeframes, with all the materials required (copy, logos, brand guidelines, photographs, access rights, technical information, etc.);\n" +
        "– give its approval or request changes in writing within {approval_days} business days of each presentation;\n" +
        "– warrant that it holds the rights to the materials it supplies and that their use does not infringe any third-party rights.\n" +
        "If the Client does not respond within that period, the relevant stage shall be deemed approved. If the Client’s delay exceeds thirty (30) days, the Agency may invoice the work already performed and reschedule the remainder of the assignment according to its availability.",
    },
  },
  {
    key: "price",
    enabled: true,
    fr: {
      title: "Prix",
      body:
        "En contrepartie de la réalisation de la mission, le Client verse au Prestataire un prix global et forfaitaire de {total_ht} hors taxes, soit {total} toutes taxes comprises (TVA : {total_tax}), détaillé comme suit :\n{pricing}\n" +
        "Ce prix est ferme pendant toute la durée du contrat pour le périmètre défini à l’article « Périmètre de la mission et livrables ». Sauf mention contraire, les frais de déplacement hors de {company_city}, les achats d’espaces publicitaires, les droits de diffusion, les licences de tiers et les frais engagés à la demande du Client ne sont pas inclus ; ils sont facturés sur justificatifs, après accord du Client.",
    },
    ar: {
      title: "الثمن",
      body:
        "مقابل إنجاز المهمة، يؤدي الزبون لمقدم الخدمات ثمنا إجماليا وجزافيا قدره {total_ht} دون احتساب الرسوم، أي {total} مع احتساب جميع الرسوم (الضريبة على القيمة المضافة: {total_tax})، مفصلا كما يلي:\n{pricing}\n" +
        "ويعتبر هذا الثمن ثابتا طيلة مدة العقد بالنسبة للنطاق المحدد في المادة المتعلقة بنطاق المهمة والمخرجات. وما لم ينص على خلاف ذلك، لا يشمل الثمن مصاريف التنقل خارج {company_city} واقتناء الفضاءات الإشهارية وحقوق البث وتراخيص الغير والمصاريف المنفقة بطلب من الزبون، وتتم فوترتها بناء على وثائق مثبتة بعد موافقة الزبون.",
    },
    en: {
      title: "Fees",
      body:
        "In consideration for the assignment, the Client shall pay the Agency a fixed overall fee of {total_ht} excluding VAT, i.e. {total} including VAT (VAT: {total_tax}), broken down as follows:\n{pricing}\n" +
        "The fee is fixed for the term of this Agreement for the scope defined in the “Scope of work and deliverables” clause. Unless otherwise stated, travel outside {company_city}, media buying, broadcasting rights, third-party licences and any costs incurred at the Client’s request are not included; they are invoiced on the basis of supporting documents, after the Client’s approval.",
    },
  },
  {
    key: "payment",
    enabled: true,
    fr: {
      title: "Modalités de paiement",
      body:
        "Le prix est payable selon l’échéancier suivant :\n{payment_schedule}\n" +
        "Chaque échéance donne lieu à l’émission d’une facture, payable dans un délai de {payment_days} jours à compter de sa date d’émission, par virement bancaire sur le compte du Prestataire ({bank}) ou par chèque libellé à son ordre. Le démarrage des travaux est subordonné à l’encaissement de la première échéance.",
    },
    ar: {
      title: "كيفيات الأداء",
      body:
        "يؤدى الثمن وفق الجدولة التالية:\n{payment_schedule}\n" +
        "وتصدر فاتورة عن كل قسط، يستحق أداؤها داخل أجل {payment_days} يوما ابتداء من تاريخ إصدارها، عن طريق تحويل بنكي إلى حساب مقدم الخدمات ({bank}) أو بواسطة شيك لأمره. ويتوقف انطلاق الأشغال على استخلاص القسط الأول.",
    },
    en: {
      title: "Payment terms",
      body:
        "The fee shall be paid in accordance with the following schedule:\n{payment_schedule}\n" +
        "An invoice is issued for each instalment and is payable within {payment_days} days of its issue date, by bank transfer to the Agency’s account ({bank}) or by cheque made out to the Agency. Work starts once the first instalment has been received.",
    },
  },
  {
    key: "late_payment",
    enabled: true,
    fr: {
      title: "Retard de paiement",
      body:
        "Conformément aux dispositions du Code de commerce relatives aux délais de paiement, telles que modifiées et complétées par la loi n° 69-21, toute somme non réglée à son échéance porte de plein droit, sans qu’un rappel soit nécessaire, des pénalités de retard calculées au taux fixé par la réglementation en vigueur, auxquelles s’ajoutent les frais de recouvrement justifiés.\n" +
        "En outre, après une mise en demeure restée sans effet pendant {notice_days} jours, le Prestataire peut suspendre l’exécution de la mission jusqu’au paiement complet des sommes dues ; les délais d’exécution sont alors prorogés d’autant, sans que cette suspension puisse être considérée comme un manquement de sa part.",
    },
    ar: {
      title: "التأخر في الأداء",
      body:
        "طبقا لمقتضيات مدونة التجارة المتعلقة بآجال الأداء، كما تم تغييرها وتتميمها بالقانون رقم 69.21، يترتب بقوة القانون، ودون حاجة إلى تذكير، على كل مبلغ لم يؤد في تاريخ استحقاقه، غرامات تأخير تحتسب بالسعر المحدد في النصوص التنظيمية الجاري بها العمل، تضاف إليها مصاريف التحصيل المبررة.\n" +
        "وفضلا عن ذلك، يحق لمقدم الخدمات، بعد توجيه إنذار ظل دون جدوى لمدة {notice_days} يوما، توقيف تنفيذ المهمة إلى حين الأداء الكامل للمبالغ المستحقة، وتمدد آجال التنفيذ تبعا لذلك، دون أن يعتبر هذا التوقيف إخلالا من جانبه بالتزاماته.",
    },
    en: {
      title: "Late payment",
      body:
        "In accordance with the provisions of the Moroccan Commercial Code on payment terms, as amended and supplemented by Law No. 69-21, any amount not paid by its due date shall automatically bear late-payment penalties at the rate set by the regulations in force, without any reminder being required, together with any justified collection costs.\n" +
        "In addition, if a formal notice remains unanswered for {notice_days} days, the Agency may suspend the assignment until all amounts due have been paid in full; the deadlines are then extended accordingly, and such suspension shall not constitute a breach by the Agency.",
    },
  },
  {
    key: "revisions",
    enabled: true,
    fr: {
      title: "Modifications et travaux supplémentaires",
      body:
        "Le prix comprend {revisions} série(s) de modifications (allers-retours) par livrable, portant sur des ajustements mineurs du travail présenté. Les demandes qui excèdent ce nombre, qui remettent en cause des éléments déjà validés ou qui modifient le périmètre initial constituent des travaux supplémentaires.\n" +
        "Les travaux supplémentaires sont réalisés après acceptation par le Client d’un devis ou d’un avenant et sont facturés au tarif de {extra_rate}, sauf accord particulier. Ils peuvent entraîner un report des délais, que le Prestataire indique au Client avant leur exécution.",
    },
    ar: {
      title: "التعديلات والأشغال الإضافية",
      body:
        "يشمل الثمن، عن كل مخرج، جولات من التعديلات لا يتجاوز عددها {revisions}، وتقتصر على تعديلات طفيفة على العمل المقدم.وتعتبر أشغالا إضافية الطلبات التي تتجاوز هذا العدد أو التي تمس عناصر سبقت المصادقة عليها أو التي تغير النطاق الأصلي للمهمة.\n" +
        "وتنجز الأشغال الإضافية بعد قبول الزبون لعرض أثمان أو لملحق، وتتم فوترتها بسعر {extra_rate}، ما لم يتفق على خلاف ذلك. ويمكن أن يترتب عنها تمديد للآجال يخبر به مقدم الخدمات الزبون قبل الشروع في إنجازها.",
    },
    en: {
      title: "Changes and additional work",
      body:
        "The fee includes {revisions} round(s) of revisions per deliverable, limited to minor adjustments to the work presented. Requests that exceed this number, call into question elements already approved or change the initial scope constitute additional work.\n" +
        "Additional work is carried out once the Client has accepted a quotation or an amendment and is charged at {extra_rate}, unless otherwise agreed. It may extend the deadlines; the Agency will inform the Client of any such extension before carrying out the work.",
    },
  },
  {
    key: "acceptance",
    enabled: true,
    fr: {
      title: "Livraison et réception",
      body:
        "Les livrables sont remis au Client sous la forme et selon les modalités prévues au présent contrat (lien de téléchargement, support physique ou mise en ligne). Le Client dispose d’un délai de {acceptance_days} jours ouvrables à compter de chaque livraison pour formuler par écrit des réserves motivées sur la conformité des livrables au présent contrat.\n" +
        "Les réserves justifiées sont levées par le Prestataire dans un délai raisonnable. À défaut de réserves dans ce délai, ou en cas d’utilisation ou de diffusion des livrables par le Client, la réception est réputée prononcée sans réserve.",
    },
    ar: {
      title: "التسليم والتسلم",
      body:
        "تسلم المخرجات إلى الزبون بالشكل ووفق الكيفيات المنصوص عليها في هذا العقد (رابط تحميل أو دعامة مادية أو نشر على الإنترنت). ويتوفر الزبون على أجل {acceptance_days} أيام عمل ابتداء من تاريخ كل تسليم لإبداء تحفظات معللة كتابة بشأن مطابقة المخرجات لمقتضيات هذا العقد.\n" +
        "ويرفع مقدم الخدمات التحفظات المبررة داخل أجل معقول. وفي حالة عدم إبداء أي تحفظ داخل هذا الأجل، أو في حالة استعمال الزبون للمخرجات أو نشرها، يعتبر التسلم قد تم دون تحفظ.",
    },
    en: {
      title: "Delivery and acceptance",
      body:
        "Deliverables are handed over to the Client in the form and by the means provided for in this Agreement (download link, physical media or online publication). The Client has {acceptance_days} business days from each delivery to notify the Agency in writing of any reasoned reservations regarding the conformity of the deliverables with this Agreement.\n" +
        "The Agency shall address justified reservations within a reasonable time. If no reservation is made within that period, or if the Client uses or publishes the deliverables, they shall be deemed accepted without reservation.",
    },
  },
  {
    key: "ip",
    enabled: true,
    fr: {
      title: "Propriété intellectuelle",
      body:
        "Sous réserve du paiement intégral du prix, le Prestataire cède au Client les droits patrimoniaux d’auteur sur les livrables finaux, à savoir les droits de reproduction, de représentation et d’adaptation, pour le monde entier et pour la durée de protection prévue par la loi, dans le cadre des usages prévus au présent contrat, conformément à la loi n° 2-00 relative aux droits d’auteur et droits voisins. Jusqu’au paiement complet, le Prestataire demeure seul titulaire de ces droits et toute utilisation des livrables par le Client est interdite.\n" +
        "Sauf stipulation contraire, la cession ne porte ni sur les fichiers sources et de travail, ni sur les esquisses et propositions non retenues, ni sur les outils, méthodes et savoir-faire du Prestataire, qui en conserve la propriété. Les éléments appartenant à des tiers (typographies, musiques, images, modèles 3D, logiciels…) sont utilisés dans les limites de leurs licences respectives, dont le coût éventuel est à la charge du Client. Le droit moral des auteurs est réservé.",
    },
    ar: {
      title: "الملكية الفكرية",
      body:
        "شريطة الأداء الكامل للثمن، يفوت مقدم الخدمات إلى الزبون الحقوق المادية للمؤلف المتعلقة بالمخرجات النهائية، وهي حقوق الاستنساخ والتبليغ إلى الجمهور والتحوير، بالنسبة لجميع أنحاء العالم وطيلة مدة الحماية المقررة قانونا، في حدود أوجه الاستعمال المنصوص عليها في هذا العقد، وذلك طبقا للقانون رقم 2.00 المتعلق بحقوق المؤلف والحقوق المجاورة. وإلى حين الأداء الكامل، يظل مقدم الخدمات المالك الوحيد لهذه الحقوق، ويمنع على الزبون أي استعمال للمخرجات.\n" +
        "وما لم يتفق على خلاف ذلك، لا يشمل التفويت الملفات المصدرية وملفات العمل، ولا المسودات والمقترحات غير المعتمدة، ولا أدوات مقدم الخدمات وأساليبه وخبرته التي تظل في ملكيته. وتستعمل العناصر المملوكة للغير (خطوط، موسيقى، صور، نماذج ثلاثية الأبعاد، برامج...) في حدود التراخيص الخاصة بها، ويتحمل الزبون تكلفتها المحتملة. وتظل الحقوق المعنوية للمؤلفين محفوظة.",
    },
    en: {
      title: "Intellectual property",
      body:
        "Subject to payment of the fee in full, the Agency assigns to the Client the economic rights in the final deliverables, namely the rights of reproduction, communication to the public and adaptation, worldwide and for the term of protection provided by law, for the uses provided for in this Agreement, in accordance with Law No. 2-00 on copyright and related rights. Until full payment, the Agency remains the sole owner of these rights and the Client may not use the deliverables.\n" +
        "Unless otherwise agreed, the assignment does not cover source and working files, sketches and proposals that were not selected, or the Agency’s tools, methods and know-how, which remain its property. Third-party elements (fonts, music, images, 3D models, software, etc.) are used within the limits of their respective licences, any cost of which is borne by the Client. The authors’ moral rights are reserved.",
    },
  },
  {
    key: "portfolio",
    enabled: true,
    fr: {
      title: "Références et portfolio",
      body:
        "Sauf opposition écrite du Client ou obligation de confidentialité particulière, le Prestataire peut mentionner le nom et le logo du Client à titre de référence commerciale et présenter les livrables, une fois rendus publics par le Client, dans son portfolio, sur son site internet et ses réseaux sociaux, ainsi qu’à l’occasion de candidatures à des concours ou festivals. Lorsque la nature des livrables le permet, le Prestataire peut également y faire figurer une mention discrète de crédit (« Réalisé par {company} »).",
    },
    ar: {
      title: "المراجع وملف الأعمال",
      body:
        "ما لم يعترض الزبون كتابة أو يوجد التزام خاص بالسرية، يجوز لمقدم الخدمات ذكر اسم الزبون وشعاره كمرجع تجاري، وعرض المخرجات، بعد أن يعلنها الزبون للعموم، ضمن ملف أعماله وعلى موقعه الإلكتروني وشبكات التواصل الاجتماعي الخاصة به، وكذا بمناسبة المشاركة في المسابقات والمهرجانات. كما يجوز له، متى سمحت طبيعة المخرجات بذلك، إدراج إشارة مختصرة إلى إنجازها («من إنجاز {company}»).",
    },
    en: {
      title: "References and portfolio",
      body:
        "Unless the Client objects in writing or a specific confidentiality obligation applies, the Agency may refer to the Client’s name and logo as a commercial reference and show the deliverables, once made public by the Client, in its portfolio, on its website and social media, and in entries to awards or festivals. Where the nature of the deliverables allows, the Agency may also include a discreet credit line (“Produced by {company}”).",
    },
  },
  {
    key: "confidentiality",
    enabled: true,
    fr: {
      title: "Confidentialité",
      body:
        "Chaque Partie s’engage à garder strictement confidentielles les informations de toute nature (commerciales, techniques, financières ou stratégiques) communiquées par l’autre Partie à l’occasion du présent contrat, et à ne les utiliser que pour son exécution. Cette obligation ne s’applique pas aux informations publiques ou légitimement connues par ailleurs ; elle demeure en vigueur pendant toute la durée du contrat et deux (2) ans après son terme, quelle qu’en soit la cause.",
    },
    ar: {
      title: "السرية",
      body:
        "يلتزم كل طرف بالحفاظ على السرية التامة للمعلومات أيا كانت طبيعتها (تجارية أو تقنية أو مالية أو استراتيجية) التي يطلعه عليها الطرف الآخر بمناسبة هذا العقد، وبعدم استعمالها إلا لغرض تنفيذه. ولا يسري هذا الالتزام على المعلومات المتاحة للعموم أو التي علم بها الطرف بصفة مشروعة من مصدر آخر، ويظل ساريا طيلة مدة العقد ولمدة سنتين (2) بعد انتهائه، أيا كان سبب ذلك.",
    },
    en: {
      title: "Confidentiality",
      body:
        "Each Party shall keep strictly confidential any information of any kind (commercial, technical, financial or strategic) disclosed by the other Party in connection with this Agreement and shall use it solely for the performance of this Agreement. This obligation does not apply to information that is public or lawfully known from another source; it remains in force for the term of this Agreement and for two (2) years after it ends, for whatever reason.",
    },
  },
  {
    key: "personal_data",
    enabled: true,
    fr: {
      title: "Données à caractère personnel",
      body:
        "Chaque Partie s’engage à respecter les dispositions de la loi n° 09-08 relative à la protection des personnes physiques à l’égard du traitement des données à caractère personnel et de ses textes d’application. Lorsque la mission implique le traitement de données personnelles pour le compte du Client (fichiers clients, formulaires, inscriptions à des événements, tournages avec des personnes identifiables…), le Client demeure responsable du traitement, notamment des déclarations ou autorisations auprès de la Commission nationale de contrôle de la protection des données à caractère personnel (CNDP) et de l’obtention des consentements nécessaires, y compris au titre du droit à l’image. Le Prestataire ne traite ces données que sur instruction du Client et en assure la sécurité et la confidentialité.",
    },
    ar: {
      title: "حماية المعطيات ذات الطابع الشخصي",
      body:
        "يلتزم كل طرف باحترام مقتضيات القانون رقم 09.08 المتعلق بحماية الأشخاص الذاتيين تجاه معالجة المعطيات ذات الطابع الشخصي ونصوصه التطبيقية. وإذا اقتضت المهمة معالجة معطيات شخصية لحساب الزبون (ملفات الزبناء، الاستمارات، التسجيل في الفعاليات، التصوير مع أشخاص يمكن التعرف عليهم...)، يظل الزبون هو المسؤول عن المعالجة، ولا سيما عن التصريحات أو الأذونات لدى اللجنة الوطنية لمراقبة حماية المعطيات ذات الطابع الشخصي وعن الحصول على الموافقات اللازمة، بما في ذلك ما يتعلق بالحق في الصورة. ولا يعالج مقدم الخدمات هذه المعطيات إلا بناء على تعليمات الزبون، ويضمن أمنها وسريتها.",
    },
    en: {
      title: "Personal data",
      body:
        "Each Party shall comply with Law No. 09-08 on the protection of individuals with regard to the processing of personal data and its implementing regulations. Where the assignment involves processing personal data on the Client’s behalf (customer files, forms, event registrations, filming of identifiable people, etc.), the Client remains the data controller and is responsible, in particular, for any filings or authorisations with the National Commission for the Control of Personal Data Protection (CNDP) and for obtaining the necessary consents, including image rights. The Agency processes such data only on the Client’s instructions and keeps it secure and confidential.",
    },
  },
  {
    key: "liability",
    enabled: true,
    fr: {
      title: "Responsabilité",
      body:
        "Le Prestataire est tenu d’une obligation de moyens et s’engage à exécuter la mission avec soin, conformément aux règles de l’art. Sa responsabilité ne peut être engagée qu’en cas de faute prouvée ; elle est limitée, tous préjudices confondus, au montant hors taxes effectivement payé par le Client au titre du présent contrat. Le Prestataire ne répond pas des dommages indirects, tels que la perte d’exploitation, de chiffre d’affaires ou d’image.\n" +
        "Le Client est seul responsable des contenus, informations et éléments qu’il fournit ou dont il impose l’utilisation, ainsi que de l’usage qu’il fait des livrables ; il garantit le Prestataire contre tout recours de tiers à ce titre.",
    },
    ar: {
      title: "المسؤولية",
      body:
        "يلتزم مقدم الخدمات ببذل عناية، وبتنفيذ المهمة بإتقان وفقا لأصول المهنة. ولا تقوم مسؤوليته إلا في حالة ثبوت خطأ من جانبه، وتنحصر، عن جميع الأضرار مجتمعة، في المبلغ دون احتساب الرسوم الذي أداه الزبون فعليا برسم هذا العقد. ولا يسأل مقدم الخدمات عن الأضرار غير المباشرة كخسارة النشاط أو رقم المعاملات أو السمعة.\n" +
        "ويتحمل الزبون وحده المسؤولية عن المحتويات والمعلومات والعناصر التي يقدمها أو يفرض استعمالها، وعن استعماله للمخرجات، ويضمن مقدم الخدمات ضد أي دعوى يرفعها الغير بهذا الشأن.",
    },
    en: {
      title: "Liability",
      body:
        "The Agency is bound by an obligation of means and shall perform the assignment with due care and in accordance with professional standards. It may only be held liable for proven fault, and its total liability for all losses combined is limited to the amount, excluding VAT, actually paid by the Client under this Agreement. The Agency is not liable for indirect losses such as loss of business, revenue or reputation.\n" +
        "The Client is solely responsible for the content, information and materials it supplies or requires to be used, and for its use of the deliverables; it shall hold the Agency harmless against any third-party claim in this respect.",
    },
  },
  {
    key: "force_majeure",
    enabled: true,
    fr: {
      title: "Force majeure",
      body:
        "Aucune Partie ne peut être tenue pour responsable de l’inexécution ou du retard dans l’exécution de ses obligations résultant d’un cas de force majeure ou d’un cas fortuit au sens du Dahir des obligations et des contrats, c’est-à-dire d’un événement imprévisible et irrésistible échappant à son contrôle (catastrophe naturelle, épidémie, décision des autorités, interruption générale des réseaux…). La Partie empêchée en informe l’autre sans délai et l’exécution est suspendue pendant la durée de l’empêchement. Si celui-ci se prolonge au-delà de trente (30) jours, chaque Partie peut résilier le contrat par écrit, le Client restant redevable du prix des travaux réalisés à la date de la résiliation.",
    },
    ar: {
      title: "القوة القاهرة",
      body:
        "لا يسأل أي من الطرفين عن عدم تنفيذ التزاماته أو التأخر في تنفيذها إذا كان ذلك ناتجا عن قوة قاهرة أو حادث فجائي بمفهوم ظهير الالتزامات والعقود، أي عن حدث غير متوقع لا يمكن دفعه ويخرج عن إرادته (كارثة طبيعية، وباء، قرار صادر عن السلطات، انقطاع عام للشبكات...). ويخبر الطرف المتضرر الطرف الآخر بذلك دون تأخير، ويوقف التنفيذ طيلة مدة المانع. وإذا استمر المانع أكثر من ثلاثين (30) يوما، جاز لكل طرف فسخ العقد كتابة، مع بقاء الزبون ملزما بأداء ثمن الأشغال المنجزة إلى تاريخ الفسخ.",
    },
    en: {
      title: "Force majeure",
      body:
        "Neither Party shall be liable for any failure or delay in performing its obligations caused by force majeure or a fortuitous event within the meaning of the Moroccan Code of Obligations and Contracts (Dahir des obligations et des contrats), that is, an unforeseeable and irresistible event beyond its control (natural disaster, epidemic, decision of the authorities, general network outage, etc.). The affected Party shall notify the other without delay, and performance is suspended for as long as the event lasts. If it lasts more than thirty (30) days, either Party may terminate this Agreement in writing, and the Client shall remain liable for the price of the work performed up to the termination date.",
    },
  },
  {
    key: "termination",
    enabled: true,
    fr: {
      title: "Résiliation",
      body:
        "En cas de manquement grave de l’une des Parties à ses obligations, l’autre Partie peut résilier le présent contrat de plein droit, par lettre recommandée avec accusé de réception ou par tout moyen écrit permettant d’en prouver la réception, {notice_days} jours après une mise en demeure restée sans effet, sans préjudice des dommages-intérêts auxquels elle pourrait prétendre.\n" +
        "Le Client peut également mettre fin au contrat de manière anticipée, à tout moment, par notification écrite ; il reste alors redevable des sommes indiquées ci-après.\n" +
        "En cas de cessation du contrat, quelle qu’en soit la cause, le Client règle au Prestataire les travaux réalisés jusqu’à la date de cessation, calculés au prorata de l’avancement de la mission, ainsi que les frais engagés et les engagements souscrits auprès de tiers qui ne peuvent être annulés. Les sommes déjà versées restent acquises au Prestataire à due concurrence. La cession de droits prévue à l’article « Propriété intellectuelle » ne porte que sur les livrables intégralement payés.",
    },
    ar: {
      title: "فسخ العقد وإنهاؤه",
      body:
        "في حالة إخلال أحد الطرفين إخلالا جسيما بالتزاماته، يحق للطرف الآخر فسخ هذا العقد بقوة القانون، بواسطة رسالة مضمونة مع إشعار بالتوصل أو بأي وسيلة كتابية تثبت التوصل، بعد مرور {notice_days} يوما على توجيه إنذار ظل دون جدوى، وذلك دون الإخلال بحقه في المطالبة بالتعويض.\n" +
        "كما يجوز للزبون إنهاء العقد قبل أوانه في أي وقت بإشعار كتابي، ويظل في هذه الحالة ملزما بأداء المبالغ المبينة أدناه.\n" +
        "وفي جميع حالات انتهاء العقد، أيا كان سببه، يؤدي الزبون لمقدم الخدمات ثمن الأشغال المنجزة إلى تاريخ الانتهاء، محتسبا بحسب نسبة تقدم المهمة، وكذا المصاريف المنفقة والالتزامات المبرمة مع الغير التي لا يمكن إلغاؤها. وتظل المبالغ المؤداة مكتسبة لمقدم الخدمات في حدود ذلك. ولا يشمل تفويت الحقوق المنصوص عليه في المادة المتعلقة بالملكية الفكرية إلا المخرجات المؤدى ثمنها كاملا.",
    },
    en: {
      title: "Termination",
      body:
        "If either Party commits a serious breach of its obligations, the other Party may terminate this Agreement automatically, by registered letter with acknowledgement of receipt or by any written means providing proof of receipt, {notice_days} days after a formal notice has remained unanswered, without prejudice to any damages it may claim.\n" +
        "The Client may also terminate this Agreement early, at any time, by written notice; it then remains liable for the amounts set out below.\n" +
        "When this Agreement ends, for whatever reason, the Client shall pay the Agency for the work performed up to the termination date, calculated in proportion to the progress of the assignment, together with costs incurred and commitments made to third parties that cannot be cancelled. Amounts already paid remain with the Agency to that extent. The assignment of rights under the “Intellectual property” clause covers only deliverables paid in full.",
    },
  },
  {
    key: "non_solicitation",
    enabled: false,
    fr: {
      title: "Non-sollicitation du personnel",
      body:
        "Pendant la durée du présent contrat et douze (12) mois après son terme, le Client s’interdit de solliciter ou d’engager, directement ou par personne interposée, tout salarié ou collaborateur du Prestataire ayant participé à la mission, sauf accord écrit préalable du Prestataire.",
    },
    ar: {
      title: "عدم استقطاب المستخدمين",
      body:
        "يمتنع الزبون، طيلة مدة هذا العقد ولمدة اثني عشر (12) شهرا بعد انتهائه، عن استقطاب أو تشغيل أي أجير أو متعاون لدى مقدم الخدمات شارك في تنفيذ المهمة، بصفة مباشرة أو بواسطة شخص آخر، إلا بموافقة كتابية مسبقة من مقدم الخدمات.",
    },
    en: {
      title: "Non-solicitation",
      body:
        "During the term of this Agreement and for twelve (12) months after it ends, the Client shall not solicit or hire, directly or indirectly, any employee or contractor of the Agency who took part in the assignment, without the Agency’s prior written consent.",
    },
  },
  {
    key: "term",
    enabled: true,
    fr: {
      title: "Entrée en vigueur et durée",
      body:
        "Le présent contrat entre en vigueur à la date de sa signature par les deux Parties. Il prend fin à la réception définitive des livrables et au paiement intégral du prix, sous réserve des stipulations qui, par leur nature, survivent à son terme (propriété intellectuelle, confidentialité, responsabilité, références).",
    },
    ar: {
      title: "دخول العقد حيز التنفيذ ومدته",
      body:
        "يدخل هذا العقد حيز التنفيذ من تاريخ توقيعه من طرف الطرفين، وينتهي بالتسلم النهائي للمخرجات وأداء الثمن كاملا، مع مراعاة البنود التي تظل سارية بطبيعتها بعد انتهائه (الملكية الفكرية، السرية، المسؤولية، المراجع).",
    },
    en: {
      title: "Entry into force and term",
      body:
        "This Agreement enters into force on the date it is signed by both Parties. It ends upon final acceptance of the deliverables and payment of the fee in full, without prejudice to the provisions which by their nature survive its termination (intellectual property, confidentiality, liability, references).",
    },
  },
  {
    key: "law",
    enabled: true,
    fr: {
      title: "Droit applicable et règlement des litiges",
      body:
        "Le présent contrat est régi par le droit marocain, notamment par le Dahir des obligations et des contrats. En cas de différend relatif à sa validité, à son interprétation ou à son exécution, les Parties s’efforcent de le régler à l’amiable dans un délai de trente (30) jours à compter de la notification écrite du différend par l’une d’elles. À défaut d’accord amiable dans ce délai, le litige est soumis à la compétence exclusive du Tribunal de commerce de Casablanca.",
    },
    ar: {
      title: "القانون الواجب التطبيق وتسوية النزاعات",
      body:
        "يخضع هذا العقد للقانون المغربي، ولا سيما ظهير الالتزامات والعقود. وفي حالة نشوء نزاع حول صحته أو تفسيره أو تنفيذه، يسعى الطرفان إلى تسويته وديا داخل أجل ثلاثين (30) يوما من تاريخ الإشعار الكتابي بالنزاع الذي يوجهه أحدهما. وفي حالة تعذر التسوية الودية داخل هذا الأجل، يعرض النزاع على المحكمة التجارية بالدار البيضاء المختصة دون غيرها.",
    },
    en: {
      title: "Governing law and disputes",
      body:
        "This Agreement is governed by Moroccan law, in particular the Code of Obligations and Contracts (Dahir des obligations et des contrats). The Parties shall endeavour to settle amicably any dispute concerning its validity, interpretation or performance within thirty (30) days of written notice of the dispute by either of them. Failing an amicable settlement within that period, the dispute shall be submitted to the exclusive jurisdiction of the Commercial Court of Casablanca.",
    },
  },
  {
    key: "general",
    enabled: true,
    fr: {
      title: "Dispositions générales",
      body:
        "Le présent contrat, ses annexes et, le cas échéant, le devis accepté{quote_ref} expriment l’intégralité de l’accord des Parties ; en cas de contradiction, les stipulations du présent contrat prévalent. Toute modification du contrat doit faire l’objet d’un avenant écrit signé par les deux Parties. Si l’une des clauses était déclarée nulle, les autres conserveraient leur plein effet. Le fait pour une Partie de ne pas se prévaloir d’un manquement ne vaut pas renonciation à s’en prévaloir ultérieurement.\n" +
        "Pour l’exécution du présent contrat, les Parties élisent domicile à leurs adresses respectives indiquées en tête des présentes.",
    },
    ar: {
      title: "مقتضيات عامة",
      body:
        "يشكل هذا العقد وملحقاته، وعند الاقتضاء عرض الأثمان المقبول{quote_ref}، مجموع ما اتفق عليه الطرفان، وفي حالة التعارض تكون الأولوية لمقتضيات هذا العقد. ولا يعتد بأي تعديل للعقد إلا إذا تم بموجب ملحق كتابي موقع من الطرفين. وإذا تقرر بطلان أحد بنوده، تظل باقي البنود سارية المفعول. ولا يعتبر عدم تمسك أحد الطرفين بإخلال ما تنازلا منه عن التمسك به لاحقا.\n" +
        "ولتنفيذ هذا العقد، يختار الطرفان محل المخابرة بعنوانيهما المبينين أعلاه.",
    },
    en: {
      title: "General provisions",
      body:
        "This Agreement, its schedules and, where applicable, the accepted quotation{quote_ref} constitute the entire agreement between the Parties; in the event of any inconsistency, this Agreement prevails. Any amendment must be made in writing and signed by both Parties. If any provision is held to be invalid, the remaining provisions shall remain in full force and effect. A Party’s failure to enforce a breach shall not constitute a waiver of its right to do so later.\n" +
        "For the performance of this Agreement, the Parties elect domicile at their respective addresses stated above.",
    },
  },
];

const DEFS = new Map(CLAUSES.map((c) => [c.key, c]));

/** Default text of a library clause (without settings overrides). */
export const defaultClause = (key: string, lang: ContractLang): Text | null => DEFS.get(key)?.[lang] ?? null;

/**
 * The clause library in one language: defaults with the overrides of Paramètres & modèles applied,
 * followed by the custom clauses added there.
 */
export function clauseLibrary(lang: ContractLang, overrides: ClauseOverride[] = []): ContractClause[] {
  const own = overrides.filter((o) => o.lang === lang);
  const out: ContractClause[] = CLAUSES.map((c) => {
    const o = own.find((x) => x.key === c.key && !x.custom);
    return o ? { key: c.key, enabled: o.enabled, title: o.title || c[lang].title, body: o.body || c[lang].body } : { key: c.key, enabled: c.enabled, title: c[lang].title, body: c[lang].body };
  });
  for (const o of own) if (o.custom && !DEFS.has(o.key)) out.push({ key: o.key, enabled: o.enabled, title: o.title, body: o.body, custom: true });
  return out;
}

/** Same clause as the library (title, text and on/off), i.e. not edited for this contract. */
export const sameAsLibrary = (c: ContractClause, lib: ContractClause[]) => {
  const l = lib.find((x) => x.key === c.key);
  return !!l && l.title === c.title && l.body === c.body;
};

export const SCHEDULE_DEFAULT: Record<ContractLang, PaymentStep[]> = {
  fr: [
    { label: "À la signature du contrat", percent: 30, amount: 0, due: "À la signature" },
    { label: "À la validation des maquettes / du concept", percent: 40, amount: 0, due: "À la validation" },
    { label: "À la livraison finale", percent: 30, amount: 0, due: "À la livraison" },
  ],
  ar: [
    { label: "عند توقيع العقد", percent: 30, amount: 0, due: "عند التوقيع" },
    { label: "عند المصادقة على النماذج / الفكرة", percent: 40, amount: 0, due: "عند المصادقة" },
    { label: "عند التسليم النهائي", percent: 30, amount: 0, due: "عند التسليم" },
  ],
  en: [
    { label: "On signature of the Agreement", percent: 30, amount: 0, due: "On signature" },
    { label: "On approval of the mock-ups / concept", percent: 40, amount: 0, due: "On approval" },
    { label: "On final delivery", percent: 30, amount: 0, due: "On delivery" },
  ],
};
