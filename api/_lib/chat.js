// @ts-check
/**
 * Website live chat.
 *
 * Visitors chat from the sticky widget on every public page (frontend/src/components/LiveChat.tsx).
 * The assistant answers instantly from the FAQ managed in /admin/faqs (table `faqs`): matching runs here,
 * on the server, so FAQ edits apply at once and questions it could not answer are logged for the team
 * (/admin/chat → Unanswered). A visitor can ask for a human at any time: they leave a name and an email or
 * phone, the conversation is flagged "needs reply", the team is e-mailed, and agents answer from
 * /admin/chat. The agent who accepts a conversation (or answers first) keeps it: the visitor sees their name, role
 * and photo, the team sees who has it, and a colleague must take it over to answer. Visitors poll for replies; when they are away, agent replies are also sent by e-mail.
 *
 * The language is not chosen: each message is answered in the language it is written in (chat-lang.js), Moroccan
 * Darija included.
 *
 * Public:  GET  /api/chat/config?lang=          widget settings + popular questions
 *          POST /api/chat/message               { text | faq_id, lang, page } (creates the conversation; lang = page language)
 *          GET  /api/chat/messages?after=<id>   new messages            (header X-Chat-Token)
 *          POST /api/chat/audio                 { mime, data, seconds, lang, page }: voice message, for the team
 *          GET  /api/chat/audio/<id>            the recording          (header X-Chat-Token)
 *          POST /api/chat/handoff               ask for the team        (header X-Chat-Token)
 *          POST /api/chat/contact               { name, email, phone }  (header X-Chat-Token)
 *          POST /api/chat/assistant             back to the assistant after an agent joined
 * Admin:   /api/admin/chat/{summary, conversations[/<id>[/accept|/transfer|/reply|/read|/audio/<id>]], agents, unanswered[/dismiss], settings, faqs, test}
 */
import crypto from 'node:crypto';
import { waitUntil } from '@vercel/functions';
import { pushToAdmins } from './push.js';
import { can } from './roles.js';
import { clientIp, fail, header, isEmail, jsonBody, originOf, queryOf, sendJson, str } from './http.js';
import { one, query, rateLimit, rows, scalar, settingSet, settingsAll } from './db.js';
import { mailConfigured, sendMail } from './mail.js';
import { recordEvent } from './analytics.js';
import { CHAT_LANGS, detectLang, siteLang } from './chat-lang.js';
import { AUDIO_DARIJA, CHAT_DARIJA } from './chat-darija.js';

const LANGS = CHAT_LANGS;
const MAX_TEXT = 1000;
const MAX_MESSAGES = 300;
const TOKEN_RE = /^[A-Za-z0-9_-]{24,64}$/;

// ------------------------------------------------------------------ settings

/** Editable in /admin/chat → Settings (settings key "chat"). Texts per language: <name>_<lang>. */
export const CHAT_DEFAULTS = {
  enabled: true,
  agent_name: 'PSIPROD',
  whatsapp: '',
  notify: true,
  email_replies: true,
  greeting_en: 'Hello! I’m the PSIPROD assistant. Ask me about our services, quotes, filming or anything else — or talk directly to our team.',
  greeting_fr: 'Bonjour ! Je suis l’assistant PSIPROD. Posez-moi vos questions sur nos services, les devis, les tournages… ou parlez directement à notre équipe.',
  greeting_ar: 'مرحباً! أنا مساعد PSIPROD. اسألني عن خدماتنا أو عروض الأسعار أو التصوير أو أي شيء آخر، أو تحدث مباشرة مع فريقنا.',
  reply_time_en: 'The team usually replies within a few hours',
  reply_time_fr: 'L’équipe répond généralement en quelques heures',
  reply_time_ar: 'يرد الفريق عادة خلال بضع ساعات',
  hours_en: '',
  hours_fr: '',
  hours_ar: '',
  fallback_en: 'I don’t have a ready answer for that yet. Would you like to talk to our team? They’ll get back to you quickly.',
  fallback_fr: 'Je n’ai pas encore de réponse toute prête à cette question. Voulez-vous en parler à notre équipe ? Elle vous répondra rapidement.',
  fallback_ar: 'ليس لدي جواب جاهز على هذا السؤال بعد. هل ترغب في التحدث مع فريقنا؟ سيرد عليك بسرعة.',
  suggest_en: 'I found a few answers that might help. Did you mean:',
  suggest_fr: 'J’ai trouvé quelques réponses qui pourraient vous aider. Vouliez-vous dire :',
  suggest_ar: 'وجدت بعض الإجابات التي قد تفيدك. هل تقصد:',
  handoff_en: 'Of course. Leave your name and an email or phone number, and the team will reply here and by email.',
  handoff_fr: 'Bien sûr. Laissez votre nom et un e-mail ou un numéro de téléphone : l’équipe vous répondra ici et par e-mail.',
  handoff_ar: 'بكل سرور. اترك اسمك وبريدك الإلكتروني أو رقم هاتفك، وسيرد عليك الفريق هنا وعبر البريد الإلكتروني.',
  handoff_done_en: 'Thanks, {name}! The team has been notified and will reply here as soon as possible. You can keep writing in the meantime.',
  handoff_done_fr: 'Merci, {name} ! L’équipe a été prévenue et vous répondra ici dès que possible. Vous pouvez continuer à écrire en attendant.',
  handoff_done_ar: 'شكراً {name}! تم إبلاغ الفريق وسيرد عليك هنا في أقرب وقت. يمكنك مواصلة الكتابة في هذه الأثناء.',
  hello_en: 'Hello! How can I help you today? Here are some popular questions:',
  hello_fr: 'Bonjour ! Comment puis-je vous aider ? Voici quelques questions fréquentes :',
  hello_ar: 'مرحباً! كيف يمكنني مساعدتك اليوم؟ إليك بعض الأسئلة الشائعة:',
  thanks_en: 'You’re welcome! Is there anything else I can help you with?',
  thanks_fr: 'Avec plaisir ! Puis-je vous aider pour autre chose ?',
  thanks_ar: 'على الرحب والسعة! هل هناك شيء آخر يمكنني مساعدتك فيه؟',
  ...CHAT_DARIJA,
};
/** @typedef {typeof CHAT_DEFAULTS} ChatSettings */

/** @param {any} input @returns {ChatSettings} */
function cleanSettings(input) {
  const src = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  /** @type {Record<string, any>} */
  const out = {};
  for (const [k, def] of Object.entries(CHAT_DEFAULTS)) {
    const v = src[k];
    if (typeof def === 'boolean') out[k] = v === undefined || v === null ? def : v === true || v === 'true' || v === 1 || v === '1';
    else if (v === undefined || v === null) out[k] = def;
    else out[k] = String(v).trim().slice(0, k === 'agent_name' ? 60 : k === 'whatsapp' ? 30 : 600);
  }
  out.whatsapp = String(out.whatsapp).replace(/[^\d+]/g, '');
  if (!out.agent_name) out.agent_name = CHAT_DEFAULTS.agent_name;
  return /** @type {ChatSettings} */ (out);
}

async function loadSettings() {
  const all = await settingsAll();
  return { chat: cleanSettings(all.chat), site: all };
}

/** Texts that may stay empty (the widget then hides them). */
const OPTIONAL_TEXTS = new Set(['hours', 'reply_time']);
/** Localised setting text; bot messages fall back to the built-in text when the admin left them empty. @param {Record<string, any>} s @param {string} name @param {string} lang */
const txt = (s, name, lang) => {
  const own = String(s[`${name}_${lang}`] || '');
  if (own) return own;
  // Optional texts (hours…) left empty in this language: the same text in another language, if any.
  if (OPTIONAL_TEXTS.has(name)) return (FALLBACK[lang] || FALLBACK.en).map((l) => String(s[`${name}_${l}`] || '')).find(Boolean) || '';
  // Messages left empty in this language: the built-in text of this language (not the admin's English one).
  const d = /** @type {Record<string, any>} */ (CHAT_DEFAULTS);
  return String(d[`${name}_${lang}`] || d[`${name}_en`] || '');
};
/** @param {unknown} v */
const langOf = (v) => (LANGS.includes(str(v)) ? str(v) : 'en');
/** Language used when a text is missing in the visitor's: French and Arabic readers in Morocco usually read French. */
const FALLBACK = /** @type {Record<string, string[]>} */ ({ en: ['en', 'fr', 'ar'], fr: ['fr', 'en', 'ar'], ar: ['ar', 'fr', 'en'], ary: ['ary', 'ar', 'fr', 'en'] });

// ------------------------------------------------------------------ text normalisation

const AR_MARKS = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g;

/** Lower case, no accents, unified Arabic letters, punctuation as spaces. @param {string} s */
export function normalize(s) {
  return String(s || '')
    .toLowerCase()
    .replace(AR_MARKS, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(AR_MARKS, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

const STOP = new Set(
  (
    // en
    'a an the and or but is are was were be been being do does did doing can could would should will shall may might must i me my mine we us our ours you your yours he him his she her it its they them their this that these those ' +
    'what which who whom whose how when why to of in on at for from with by about as into than then so if not no yes please there here have has had get got any some also just very more most much many ok okay want would like need ' +
    'tell know let lets im ive id youre dont doesnt cant thing things one ' +
    // fr
    'le la les un une des du de d l et ou mais est sont etre etes suis avoir ai as avez avons ont au aux ce cet cette ces c ca cela je j me m moi nous vous tu te t toi il elle ils elles on qui que qu quoi quel quelle quels quelles dont ' +
    'pour par sur dans en avec sans plus tres bien pas ne n y se s mon ma mes ton ta tes son sa ses notre nos votre vos leur leurs si oui non svp stp faire fait faites peux pouvez puis peut voudrais veux souhaite aimerais comment ' +
    'est-ce chez tout tous toute toutes autre autres aussi alors donc car comme quand combien besoin ' +
    // ar (normalised)
    'في من الي الى علي على عن مع هل ما ماذا هذا هذه ذلك تلك هو هي هم انا نحن انت انتم انتي لي لك لكم لنا معك معكم معنا منك منكم عنك عنكم عليك عليكم اليك اليكم فيك فيكم و او ثم كل اي ان قد لا نعم كان يكون عند عندي عندكم لدي لديكم لديك يمكن يمكنني يمكنكم هناك اريد نريد ممكن كيف متي اذا لو ' +
    // Darija (normalised), in Arabic and Latin letters
    'واش بغيت بغينا بغيتي شنو اشنو شنا اش شكون كيفاش علاش فاش فين منين امتا فوقاش ديال ديالي ديالك ديالكم ديالنا ديالو نتا نتي نتوما حنا هاد هادشي داكشي هادي هادو شي واحد وحده راه راني راكم غادي باش حيت بزاف شويه كاين كاينه كاينين ' +
    'ماشي ايه مزيان ليا ليك ليكم لينا خاصني خصني خاصنا خاصك خاص نقدر نقدرو تقدر تقدرو عافاك عفاك عافاكم دابا معاكم معايا معاك كتديرو كديرو تديرو ندير نديرو دير ولا ولكن حتي واخا صافي تصاوبو صاوبو صاوب نصاوب كتصاوبو نشوف نعرف نسول سلام ' +
    'wach wash bghit bghina bghiti chno chnou achno ach chkoun kifach kifash 3lach fin fine fayn mnin imta dyal dial dyali dyalk dyalkom dyalna andkom andek 3andkom 3andek endkom ntoma ntouma nta nti ana hna 7na hadchi dakchi chi wahed wa7ed rah rani rakom ghadi ' +
    'bach hit 7it bzaf chwiya kayn kayna kaynin machi mzyan lia liya lik likom lina khasni khassni khasna khass khas n9der nqder t9dro tqdro t9der afak 3afak 3afakom daba m3a m3akom katdiro kadiro tdiro ndir dir diro wla walakin hta wakha safi salam nchof n3ref nswel tsawbo tsaybo saybo fi li bi men mn'
  ).split(/\s+/),
);

/** Phrases replaced by concept tokens before tokenisation (normalised text). */
const PHRASES = /** @type {Array<[RegExp, string]>} */ ([
  [/\bhow much\b/g, ' zzprice '],
  [/\bhow long\b/g, ' zztime '],
  [/\bwhere are you\b|\bwhere is your\b/g, ' zzlocation '],
  [/\bhow does it work\b|\bhow do you work\b/g, ' zzprocess '],
  [/\bwhat do you do\b/g, ' zzservices '],
  [/\bget in touch\b/g, ' zzcontact '],
  [/\bafter effects\b|\bpremiere pro\b/g, ' zzsoftware '],
  [/\bcinema 4d\b|\b3ds max\b|\b3d max\b/g, ' zz3d '],
  [/\bsocial media\b|\breseaux sociaux\b/g, ' zzmarketing '],
  [/\b(brand|visual) identity\b|\bidentite visuelle\b|\bcharte graphique\b/g, ' zzbrand '],
  // Darija in Latin letters ("ch7al dyal lwe9t", "fin kaynin").
  [/\b(ch7al|chhal|chehal)( dyal| dial| d)?( l| lw| al)? ?(we9t|wa9t|lwe9t|lwa9t|lw9t|lweqt|lwaqt|weqt|waqt|kay?akhod|katakhod|lyam)\b/g, ' zztime '],
  [/\b(b ?)?(ch7al|chhal|chehal)\b/g, ' zzprice '],
  [/\b(fin|fine|fayn|feen) (kaynin|kaynine|kayn|kayna|ja|jay|jaya|jayin|lmaktab|lmakteb|l?bureau|l?local)\b/g, ' zzlocation '],
  [/\b(chno|chnou|achno|ach|chnahoma) (katdiro|kadiro|kat9admo|kat9edmo|tdiro)\b/g, ' zzservices '],
  [/\b(kifach|kifash) (katkhdmo|kadkhdmo|tkhdmo|khdamin)\b/g, ' zzprocess '],
  [/\b(chi|bghit|kan9elleb 3la|3la) (khdma|khedma)\b/g, ' zzjob '],
  [/\b(nchof|nchouf|chof|chouf) (l ?)?(khdma dyalkom|khedma dyalkom|khdmtkom|khdemtkom|a3mal dyalkom|projet dyalkom|projets dyalkom)\b/g, ' realisations '],
  [/\bbra (l ?)?(mghrib|maghrib|maroc)\b/g, ' zzinternational '],
  [/\bcombien de temps\b/g, ' zztime '],
  [/\bcombien (ca )?coute\b|\bquel prix\b|\bquel tarif\b/g, ' zzprice '],
  [/\bou etes vous\b|\bou se trouve\b|\bou se situe\b|\bou vous trouver\b/g, ' zzlocation '],
  [/\bcomment ca marche\b|\bcomment se deroule\b/g, ' zzprocess '],
  [/\bsite (web|internet)\b/g, ' zzweb '],
  // Arabic: \b does not work outside ASCII, so phrases are delimited by the spaces around them.
  // Darija in Arabic letters.
  [/(?<=\s)شحال (ديال )?(الوقت|الايام|المده|كياخد|كتاخد|كتاخدو|غادي ياخد)(?=\s)/g, ' zztime '],
  [/(?<=\s)(بشحال|شحال)(?=\s)/g, ' zzprice '],
  [/(?<=\s)(فين|فاين) (كاينين|كاين|كاينه|جايين|جاي|جا|المكتب|المحل)(?=\s)/g, ' zzlocation '],
  [/(?<=\s)(شنو|اشنو|اش) (كتديرو|كديرو|كتقدمو)(?=\s)/g, ' zzservices '],
  [/(?<=\s)كيفاش (كتخدمو|خدامين)(?=\s)/g, ' zzprocess '],
  [/(?<=\s)(شي|علي) خدمه(?=\s)/g, ' zzjob '],
  [/(?<=\s)(نشوف|نشوفو) (الخدمه ديالكم|خدمتكم|اعمالكم|المشاريع ديالكم)(?=\s)/g, ' realisations '],
  [/(?<=\s)برا المغرب(?=\s)/g, ' zzinternational '],
  [/(?<=\s)(كم من الوقت|كم يستغرق|كم مده)(?=\s)/g, ' zztime '],
  [/(?<=\s)(كم سعر|كم ثمن|كم تكلفه|كم يكلف|بكم)(?=\s)/g, ' zzprice '],
  [/(?<=\s)(اين تقع|اين مكتبكم|اين انتم|اين يوجد)(?=\s)/g, ' zzlocation '],
  [/(?<=\s)(وسايل التواصل|مواقع التواصل)(?=\s)/g, ' zzmarketing '],
  [/(?<=\s)(كيف تعملون|طريقه العمل)(?=\s)/g, ' zzprocess '],
]);

/** word -> concept (both sides of the match use it, so synonyms in any language meet). */
const CONCEPTS = /** @type {Record<string, string>} */ ({
  price: 'price prices pricing cost costs budget budgets quote quotes quotation quotations estimate estimates rate rates tarif tarifs prix cout couts devis estimation سعر اسعار ثمن تكلفه تكاليف ميزانيه taman tamane دوفي الدوفي اثمنه',
  time: 'timeline timelines duration deadline deadlines delay delays weeks week delai delais duree semaine semaines مده وقت موعد اسبوع we9t wa9t lwe9t lwa9t',
  payment: 'payment payments pay paid paying transfer cheque check invoice invoices deposit advance paiement paiements payer virement facture factures acompte avance دفع اداء تحويل شيك فاتوره تسبيق نخلص نخلصو خلاص khlass nkhless nkhelless nkhlso tsbi9',
  location: 'where located location address office offices visit map adresse bureau bureaux situe locaux عنوان اين مكتب مقر',
  contact: 'contact call phone number email mail whatsapp reach joindre appeler telephone numero ecrire اتصال اتصل نتصل هاتف رقم بريد واتساب تواصل اتواصل نتواصل راسل مراسله نعيط نمره تيليفون nmra nemra nmira n3ayet tilifoun telifoun',
  video: 'video videos film films filming shoot shooting clip clips spot commercial documentary tournage tournages filmer فيديو فيديوهات تصوير فيلم افلام taswir teswir tswir nsewer nsawer نصور',
  photo: 'photo photos photography photographer photographie photographe صور صوره فوتوغرافي تصاور tsawer tsawr tsawar',
  permit: 'authorization authorisation authorized authorised allowed permission permit permits license licence certificate certified ccm autorisation autorisations autorise permis certificat ترخيص رخصه شهاده اذن مرخص',
  '3d': '3d render rendering renders modeling modelling blender c4d cinema4d 3dsmax rendu rendus modelisation ثلاثي ابعاد مجسم',
  software: 'software softwares tools tool program programs adobe photoshop illustrator premiere logiciel logiciels outil outils برامج برنامج ادوات',
  web: 'website websites web site sites app apps application applications mobile ecommerce shop store landing appli موقع مواقع تطبيق تطبيقات متجر سيت mawqi3 maw9i3',
  brand: 'brand brands branding logo logos identity identite marque marques rebranding هويه شعار علامه لوغو ماركه',
  event: 'event events stand stands booth booths exhibition exhibitions fair fairs conference evenement evenements evenementiel salon salons exposition فعاليه فعاليات معرض معارض جناح مؤتمر',
  marketing: 'marketing ads advertising advert campaign campaigns seo instagram tiktok facebook community publicite campagne campagnes تسويق اعلان اعلانات حمله حملات',
  job: 'job jobs career careers hiring hire recruit recruiting recruitment internship intern cv resume apply vacancy vacancies emploi emplois recrutement recrutez stage stagiaire candidature postuler carriere وظيفه وظايف توظيف تدريب سيره نخدم nkhdem nkhdm سطاج',
  revision: 'revision revisions change changes modify modification modifications edits edit corrections correction retouche retouches تعديل تعديلات تغيير نبدل تبديل nbdel nbeddel',
  urgent: 'urgent urgently rush asap fast quickly quick express rapide rapidement vite urgence عاجل سريع مستعجل مزروب مزروبه دغيا mzroub mzrob mezroub dghya',
  international: 'international abroad foreign remote remotely europe france gcc dubai etranger دولي خارج',
  format: 'format formats file files deliverable deliverables source sources rights ownership livrable livrables fichier fichiers droits صيغه صيغ ملف ملفات حقوق',
  process: 'process processes steps step methodology workflow etape etapes deroulement مراحل مرحله خطوات',
  services: 'service services offer offers prestation prestations خدمه خدمات',
});

/** Light stemming so that plural / -ing / al- forms meet. @param {string} t */
function stem(t) {
  if (t.startsWith('zz')) return t;
  if (/^[a-z0-9]+$/.test(t)) {
    if (t.length > 5 && t.endsWith('ing')) t = t.slice(0, -3);
    else if (t.length > 4 && t.endsWith('ies')) t = `${t.slice(0, -3)}y`;
    else if (t.length > 4 && t.endsWith('eaux')) t = t.slice(0, -1);
    else if (t.length > 3 && t.endsWith('s') && !t.endsWith('ss')) t = t.slice(0, -1);
    if (t.length > 4 && t.endsWith('e')) t = t.slice(0, -1);
    return t;
  }
  if (/[\u0600-\u06FF]/.test(t)) {
    for (const p of ['وال', 'بال', 'كال', 'فال', 'لل', 'ال']) {
      if (t.startsWith(p) && t.length - p.length >= 3) {
        t = t.slice(p.length);
        break;
      }
    }
    // attached pronoun, then plural: خدماتكم → خدمات → خدم
    for (const group of [['كم', 'ها', 'نا', 'هم'], ['ات', 'ون', 'ين']]) {
      const sfx = group.find((x) => t.endsWith(x) && t.length - x.length >= 3);
      if (sfx) t = t.slice(0, -sfx.length);
    }
  }
  return t;
}

/** @type {Map<string, string>} stem -> concept token */
const CONCEPT_OF = new Map();
for (const [name, words] of Object.entries(CONCEPTS)) {
  for (const w of words.split(/\s+/)) {
    const n = normalize(w);
    if (n && !n.includes(' ')) CONCEPT_OF.set(stem(n), `zz${name}`);
  }
}

/** Damerau-Levenshtein (adjacent swaps count as one edit), capped: typo tolerance. @param {string} a @param {string} b @param {number} max */
function within(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return false;
  /** @type {number[][]} */
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 0; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    let best = Infinity;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      best = Math.min(best, d[i][j]);
    }
    if (best > max) return false;
  }
  return d[a.length][b.length] <= max;
}

/** Concept of a misspelt word ("webiste" → website), for query words of 6+ letters. @param {string} st */
function fuzzyConcept(st) {
  if (st.length < 6 || st.startsWith('zz')) return null;
  const max = st.length >= 9 ? 2 : 1;
  for (const [k, c] of CONCEPT_OF) if (k.length >= 5 && k[0] === st[0] && within(st, k, max)) return c;
  return null;
}

/**
 * Tokens of a text: normalised, phrases → concepts, stop words removed, stemmed, synonyms → concepts.
 * @param {string} text @param {boolean} [fuzzy] also map misspelt words to concepts (visitor questions)
 */
export function tokens(text, fuzzy = false) {
  let s = ` ${normalize(text)} `;
  for (const [re, rep] of PHRASES) s = s.replace(re, rep);
  /** @type {string[]} */
  const out = [];
  for (const raw of s.split(/\s+/)) {
    if (!raw || STOP.has(raw)) continue;
    if (raw.length < 2 && !/\d/.test(raw)) continue;
    const st = stem(raw);
    // Darija glues the article to the word: lvideo, lmarketing.
    const bare = fuzzy && raw.length >= 5 && /^l[a-z]/.test(raw) ? CONCEPT_OF.get(stem(raw.slice(1))) : undefined;
    out.push(CONCEPT_OF.get(st) || bare || (fuzzy && fuzzyConcept(st)) || st);
  }
  return out;
}

// ------------------------------------------------------------------ intents

const INTENTS = /** @type {Array<[string, RegExp]>} */ ([
  [
    'human',
    /\b(human|humain|agent|real person|someone|somebody|representative|conseiller|conseillere|operator|customer service|service client|talk to (the |your |a )?(team|person|someone)|speak (to|with)|parler (a|avec)|une personne|quelqu un)\b|موظف|شخص حقيقي|التحدث مع|اريد التحدث|خدمه العملاء|مع الفريق|(نهضر|نهدر|نتكلم|تهضر) مع|\b(nhder|nahder|nehder|nhdar|ntkellem|ntkelem) (m3a|maa|ma3a|m3)\b/,
  ],
  ['thanks', /^(thanks?( you)?( so much| a lot)?|thx|ty|merci( beaucoup| bien)?|super merci|parfait|great|perfect|cool|شكرا( لك| لكم| جزيلا)?|مشكور|chokran|choukran|chukran|لله يرحم الوالدين|تبارك الله عليك|بارك الله فيك)( [a-z\u0600-\u06ff]+)?$/],
  ['bye', /^(bye|goodbye|see you|au revoir|a bientot|bonne journee|bslama|beslama|مع السلامه|بسلامه|الي اللقاء)( [a-z\u0600-\u06ff]+)?$/],
  ['hello', /^(hi|hello|hey|hola|good (morning|afternoon|evening)|salut|bonjour|bonsoir|coucou|salam( alaykoum| alikoum| aleykoum)?|slm|labas|السلام عليكم|سلام|مرحبا|اهلا|صباح الخير|مساء الخير)(?=\s|$)/],
]);

/** @param {string} text */
function detectIntent(text) {
  const n = normalize(text);
  for (const [name, re] of INTENTS) {
    if (!re.test(n)) continue;
    if (name === 'hello') {
      // "Hello, how much is a logo?" is a question, not just a greeting.
      const rest = n.replace(re, '').trim();
      if (tokens(rest).length >= 1) return { intent: 'question', text: rest };
    }
    return { intent: name, text: n };
  }
  return { intent: 'question', text };
}

// ------------------------------------------------------------------ FAQ index & matching

/**
 * @typedef {{ id: number, category: string, link: string, sort: number, hits: number, q: Record<string, string>, a: Record<string, string>,
 *   kw: Set<string>, qt: Set<string>, ct: Set<string>, at: Set<string>, vocab: string[], focus: string }} FaqEntry
 */
/** @type {{ version: string, faqs: FaqEntry[], df: Map<string, number> } | null} */
let INDEX = null;

async function faqIndex() {
  const v = await one(
    `SELECT COUNT(*) AS n, MAX(updated_at) AS u, COALESCE(SUM(LENGTH(COALESCE(keywords,'')) + LENGTH(question_en) + LENGTH(question_fr) + LENGTH(question_ar)
       + LENGTH(COALESCE(answer_en,'')) + LENGTH(COALESCE(answer_fr,'')) + LENGTH(COALESCE(answer_ar,''))
       + LENGTH(COALESCE(question_ary,'')) + LENGTH(COALESCE(answer_ary,'')) + sort + id), 0) AS h
     FROM faqs WHERE active = true`,
  );
  const version = `${v?.n}|${v?.u}|${v?.h}`;
  if (INDEX && INDEX.version === version) return INDEX;
  const list = await rows('SELECT * FROM faqs WHERE active = true ORDER BY sort ASC, id ASC');
  /** @type {FaqEntry[]} */
  const faqs = list.map((f) => {
    const q = { en: f.question_en || '', fr: f.question_fr || '', ar: f.question_ar || '', ary: f.question_ary || '' };
    const a = { en: f.answer_en || '', fr: f.answer_fr || '', ar: f.answer_ar || '', ary: f.answer_ary || '' };
    const kwList = tokens(String(f.keywords || '').replace(/[,;|]/g, ' '));
    const kw = new Set(kwList);
    // Main topic: the concept the keywords repeat most (e.g. "zzpermit" for the filming-authorisation entry).
    /** @type {Map<string, number>} */
    const tf = new Map();
    for (const t of kwList) if (t.startsWith('zz')) tf.set(t, (tf.get(t) || 0) + 1);
    const focus = [...tf.entries()].sort((x, y) => y[1] - x[1])[0]?.[0] || '';
    const qt = new Set(tokens(`${q.en} ${q.fr} ${q.ar} ${q.ary}`));
    const ct = new Set(tokens(String(f.category || '')));
    const at = new Set(tokens(`${a.en} ${a.fr} ${a.ar} ${a.ary}`));
    return { id: Number(f.id), category: f.category || '', link: f.link || '', sort: Number(f.sort), hits: Number(f.hits || 0), q, a, kw, qt, ct, at, vocab: [...new Set([...kw, ...qt])], focus };
  });
  /** @type {Map<string, number>} */
  const df = new Map();
  for (const f of faqs) for (const t of new Set([...f.kw, ...f.qt])) df.set(t, (df.get(t) || 0) + 1);
  INDEX = { version, faqs, df };
  return INDEX;
}

/**
 * Score every FAQ against a question.
 * Each query token earns its weight in the best field it appears in (keywords 3, question 2, category 1,
 * answer 0.5; typo-close words 1.4), times its rarity across the FAQ (idf); an entry whose main topic is asked
 * about gets a 40 % boost; the total is scaled by how much of the question was understood (coverage), so one
 * shared word is not enough to answer. Words no FAQ knows count less in the coverage (idf capped at 1).
 * @param {string} text
 */
export async function matchFaq(text) {
  const idx = await faqIndex();
  const qs = [...new Set(tokens(text, true))];
  if (!qs.length || !idx.faqs.length) return { tokens: qs, ranked: [] };
  const n = idx.faqs.length;
  const idf = (/** @type {string} */ t) => Math.log(1 + n / (1 + (idx.df.get(t) || 0)));
  const total = qs.reduce((a, t) => a + (idx.df.get(t) ? idf(t) : Math.min(1, idf(t))), 0) || 1;
  const ranked = idx.faqs
    .map((f) => {
      let score = 0;
      let covered = 0;
      for (const t of qs) {
        let w = f.kw.has(t) ? 3 : f.qt.has(t) ? 2 : f.ct.has(t) ? 1 : f.at.has(t) ? 0.5 : 0;
        if (!w && t.length >= 5 && !t.startsWith('zz')) {
          const max = t.length >= 8 ? 2 : 1;
          if (f.vocab.some((v) => v.length >= 4 && within(t, v, max))) w = 1.4;
        }
        if (w) {
          score += w * idf(t);
          if (w >= 1) covered += idf(t);
        }
      }
      const coverage = Math.min(1, covered / total);
      if (f.focus && qs.includes(f.focus)) score *= 1.4;
      return { faq: f, score: Math.round(score * (0.35 + 0.65 * coverage) * 100) / 100, coverage: Math.round(coverage * 100) / 100 };
    })
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score || a.faq.sort - b.faq.sort);
  return { tokens: qs, ranked };
}

const CONFIDENT = 2.6;
const POSSIBLE = 1.2;

/** Cross-cutting questions ("how much…", "how long…"): asked about a service, both answers are relevant. */
const ASPECTS = ['zzprice', 'zztime'];

/** @param {Awaited<ReturnType<typeof matchFaq>>} m */
function decide(m) {
  const [best, second] = m.ranked;
  if (!best || best.score < POSSIBLE) return { kind: 'fallback' };
  const aspect = ASPECTS.find((a) => m.tokens.includes(a) && best.faq.focus !== a);
  if (aspect) {
    const general = m.ranked.find((r) => r.faq.focus === aspect && r.score >= POSSIBLE);
    if (general) return { kind: 'suggest', faqs: [general.faq, best.faq] };
  }
  const clear = !second || second.score < best.score * 0.72 || best.score >= 7;
  if (best.score >= CONFIDENT && clear && best.coverage >= 0.34) return { kind: 'answer', faq: best.faq };
  const picks = m.ranked.filter((r) => r.score >= Math.max(POSSIBLE, best.score * 0.45)).slice(0, 3);
  if (picks.length === 1 && best.score >= CONFIDENT * 0.75) return { kind: 'answer', faq: best.faq };
  return { kind: 'suggest', faqs: picks.map((r) => r.faq) };
}

// ------------------------------------------------------------------ helpers

/** @param {any} m */
function publicMessage(m) {
  let meta = null;
  try {
    meta = m.meta ? JSON.parse(m.meta) : null;
  } catch {
    meta = null;
  }
  return { id: Number(m.id), sender: m.sender, agent_name: m.agent_name || '', body: m.body, faq_id: m.faq_id ? Number(m.faq_id) : null, meta, created_at: m.created_at };
}

// ------------------------------------------------------------------ voice messages

/** Formats recorded by browsers, checked on the first bytes. */
const AUDIO_TYPES = /** @type {Record<string, (b: Buffer) => boolean>} */ ({
  'audio/webm': (b) => b.readUInt32BE(0) === 0x1a45dfa3,
  'audio/mp4': (b) => b.toString('latin1', 4, 8) === 'ftyp',
  'audio/ogg': (b) => b.toString('latin1', 0, 4) === 'OggS',
});
/** Vercel refuses request bodies over 4.5 MB (base64 included). */
const MAX_AUDIO = 2.5 * 1024 * 1024;
const MAX_SECONDS = 180;

/** @param {any} input */
function readAudio(input) {
  const mime = str(input?.mime).toLowerCase().split(';')[0].trim();
  const b64 = str(input?.data);
  if (!Object.hasOwn(AUDIO_TYPES, mime)) fail(422, 'audio_not_supported');
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(b64)) fail(422, 'validation', { field: 'data' });
  const data = Buffer.from(b64, 'base64');
  if (data.length > MAX_AUDIO) fail(413, 'file_too_large');
  if (data.length < 100 || !AUDIO_TYPES[mime](data)) fail(422, 'audio_not_supported');
  return { mime, data, seconds: Math.min(MAX_SECONDS, Math.max(1, Math.round(Number(input.seconds)) || 1)) };
}

/** Text of a voice message in lists, notifications and e-mails. @param {number} seconds */
const audioLabel = (seconds) => `🎤 ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

/** @param {number} conversationId @param {'visitor' | 'agent'} sender @param {ReturnType<typeof readAudio>} audio @param {{ agent_name?: string, lang?: string }} [o] */
async function addAudio(conversationId, sender, audio, o = {}) {
  const row = await one('INSERT INTO chat_audio (conversation_id, mime, seconds, data) VALUES ($1,$2,$3,$4) RETURNING id', [conversationId, audio.mime, audio.seconds, audio.data]);
  return addMessage(conversationId, sender, audioLabel(audio.seconds), { agent_name: o.agent_name, meta: { kind: 'audio', audio: Number(row.id), seconds: audio.seconds, lang: o.lang } });
}

/** @param {import('node:http').ServerResponse} res @param {number} conversationId @param {string} id */
async function sendAudio(res, conversationId, id) {
  const a = /^\d{1,9}$/.test(id) ? await one('SELECT mime, data FROM chat_audio WHERE id = $1 AND conversation_id = $2', [Number(id), conversationId]) : null;
  if (!a) fail(404, 'not_found');
  res.statusCode = 200;
  res.setHeader('Content-Type', a.mime);
  res.setHeader('Content-Length', String(a.data.length));
  res.setHeader('Cache-Control', 'private, max-age=86400');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(a.data);
}

/** Answer to the first voice message: the assistant cannot listen, the team does. */
const AUDIO_TEXT = /** @type {Record<string, { ask: string, done: string }>} */ ({
  en: { ask: 'Thank you for your voice message. The team will listen to it. Leave your name and an email or phone number so that they can reach you.', done: 'Thank you for your voice message. The team will listen to it and reply here.' },
  fr: { ask: 'Merci pour votre message vocal. L’équipe va l’écouter. Laissez votre nom et un e-mail ou un téléphone pour qu’elle puisse vous joindre.', done: 'Merci pour votre message vocal. L’équipe va l’écouter et vous répondre ici.' },
  ar: { ask: 'شكراً على رسالتك الصوتية. سيستمع إليها الفريق. اترك اسمك وبريدك الإلكتروني أو رقم هاتفك ليتمكن من التواصل معك.', done: 'شكراً على رسالتك الصوتية. سيستمع إليها الفريق ويرد عليك هنا.' },
  ary: AUDIO_DARIJA,
});

/** The visitor's conversation, created on their first message. @param {import('node:http').IncomingMessage} req @param {any} input @param {string} ip @param {string} lang */
async function openConversation(req, input, ip, lang) {
  const token = str(input.token || header(req, 'x-chat-token'));
  let conv = TOKEN_RE.test(token) ? await one('SELECT * FROM chat_conversations WHERE token = $1', [token]) : null;
  if (!conv) {
    if (!(await rateLimit('chat_new', ip, 8, 3600))) fail(429, 'too_many_requests');
    conv = await one(`INSERT INTO chat_conversations (token, lang, page, country, device) VALUES ($1,$2,$3,$4,$5) RETURNING *`, [
      crypto.randomBytes(24).toString('base64url'),
      lang,
      // A site path only: no "//host" (it is a link in the admin inbox).
      str(input.page).replace(/[^\w\-/.~%]/g, '').replace(/^\/+/, '/').slice(0, 300),
      header(req, 'x-vercel-ip-country').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 2),
      deviceOf(header(req, 'user-agent')),
    ]);
  }
  if (Number(await scalar('SELECT COUNT(*) FROM chat_messages WHERE conversation_id = $1', [conv.id])) >= MAX_MESSAGES) fail(429, 'too_many_requests');
  return conv;
}

/**
 * How an admin user is presented to visitors: their profile of the Team page when one is linked (/admin/users),
 * else their account name and picture.
 * @param {number} userId @param {string} name used when the account no longer exists
 */
export async function agentOf(userId, name) {
  const a = await one(
    `SELECT COALESCE(NULLIF(t.name, ''), u.name) AS name, COALESCE(NULLIF(t.photo, ''), u.avatar) AS photo, t.role_en, t.role_fr, t.role_ar, t.department
     FROM users u LEFT JOIN team t ON t.id = u.team_id WHERE u.id = $1`,
    [userId],
  );
  return {
    name: str(a?.name).trim().slice(0, 120) || name || 'PSIPROD',
    photo: str(a?.photo),
    title: { en: str(a?.role_en), fr: str(a?.role_fr), ar: str(a?.role_ar) },
    sales: a?.department === 'sales',
  };
}

/** Colleagues who can answer clients: users whose role opens the inbox. */
export async function inboxAgents() {
  const list = await rows(
    `SELECT u.id, u.role, COALESCE(NULLIF(t.name, ''), u.name) AS name, COALESCE(NULLIF(t.photo, ''), u.avatar) AS photo, t.role_en, t.role_fr, t.role_ar
     FROM users u LEFT JOIN team t ON t.id = u.team_id ORDER BY 3`,
  );
  return list.filter((u) => can(u.role, 'inbox')).map((u) => ({ id: Number(u.id), name: u.name, photo: str(u.photo), title: { en: str(u.role_en), fr: str(u.role_fr), ar: str(u.role_ar) } }));
}

/** @param {any} c */
const stateOf = async (c) => ({
  agent: c.agent_id ? await agentOf(Number(c.agent_id), c.agent_name) : null,
  status: c.status,
  bot_paused: !!c.bot_paused,
  handoff: !!c.handoff,
  needs_reply: !!c.needs_reply,
  has_contact: !!(c.email || c.phone),
  name: c.name || '',
  lang: langOf(c.lang),
});

/**
 * @param {number} conversationId @param {'visitor' | 'bot' | 'agent' | 'system'} sender @param {string} body
 * @param {{ faq_id?: number | null, matched?: boolean | null, meta?: unknown, agent_name?: string }} [o]
 */
async function addMessage(conversationId, sender, body, o = {}) {
  const m = await one(
    `INSERT INTO chat_messages (conversation_id, sender, agent_name, body, faq_id, matched, meta) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
    [conversationId, sender, o.agent_name || '', body, o.faq_id ?? null, o.matched ?? null, o.meta ? JSON.stringify(o.meta) : null],
  );
  return publicMessage(m);
}

/** FAQ text in the visitor's language, else in the closest one that has it (see FALLBACK). @param {any} f @param {'q' | 'a'} part @param {string} lang */
const faqText = (f, part, lang) => {
  const field = part === 'q' ? 'question' : 'answer';
  for (const l of FALLBACK[lang] || FALLBACK.en) {
    const v = f[part]?.[l] || f[`${field}_${l}`];
    if (v && String(v).trim()) return String(v);
  }
  return '';
};
/** @param {any} f @param {string} lang */
const faqQuestion = (f, lang) => faqText(f, 'q', lang);
/** @param {any} f @param {string} lang */
const faqAnswer = (f, lang) => faqText(f, 'a', lang);

/** Popular questions: the first FAQ entries (order set in /admin/faqs). @param {string} lang @param {number} limit */
async function popular(lang, limit = 4) {
  const idx = await faqIndex();
  return idx.faqs.slice(0, limit).map((f) => ({ id: f.id, question: faqQuestion(f, lang) }));
}

/** @param {string} ua */
function deviceOf(ua) {
  if (/ipad|tablet|kindle|playbook|silk|(android(?!.*mobile))/i.test(ua)) return 'tablet';
  if (/mobi|iphone|ipod|android|blackberry|opera mini|iemobile/i.test(ua)) return 'mobile';
  return 'desktop';
}

/** @param {import('node:http').IncomingMessage} req */
async function conversationOf(req) {
  const token = header(req, 'x-chat-token') || str(queryOf(req).token);
  if (!TOKEN_RE.test(token)) fail(404, 'not_found');
  const c = await one('SELECT * FROM chat_conversations WHERE token = $1', [token]);
  if (!c) fail(404, 'not_found');
  return c;
}

/** E-mail the team when a visitor asks for a human. @param {import('node:http').IncomingMessage} req @param {any} conv @param {Record<string, any>} site */
async function notifyTeam(req, conv, site) {
  if (!mailConfigured()) return;
  const to = str(site.notify_email || site.contact_email);
  if (!to || !isEmail(to)) return;
  const msgs = await rows(`SELECT sender, agent_name, body FROM chat_messages WHERE conversation_id = $1 ORDER BY id DESC LIMIT 12`, [conv.id]);
  const transcript = msgs
    .reverse()
    .map((m) => `${m.sender === 'visitor' ? conv.name || 'Visitor' : m.sender === 'agent' ? m.agent_name || 'Team' : 'Assistant'}: ${m.body}`)
    .join('\n\n');
  const text = [
    `${conv.name || 'A visitor'} would like to talk to the team on the website chat.`,
    '',
    `Name: ${conv.name || '—'}`,
    `Email: ${conv.email || '—'}`,
    `Phone: ${conv.phone || '—'}`,
    `Language: ${conv.lang}   Page: ${conv.page || '—'}   Country: ${conv.country || '—'}`,
    '',
    '— Conversation —',
    transcript,
    '',
    `Reply from the dashboard: ${originOf(req)}/admin/chat?c=${conv.id}`,
  ].join('\n');
  await sendMail({ to, subject: `Website chat — ${conv.name || 'new visitor'} is waiting for a reply`, text, replyTo: conv.email && isEmail(conv.email) ? conv.email : undefined });
}

/** Rate limit and size cap of the visitor's other actions (handoff, back to the assistant). @param {string} ip @param {any} conv */
async function guardAction(ip, conv) {
  if (!(await rateLimit('chat_act', ip, 20, 600))) fail(429, 'too_many_requests');
  if (Number(await scalar('SELECT COUNT(*) FROM chat_messages WHERE conversation_id = $1', [conv.id])) >= MAX_MESSAGES) fail(429, 'too_many_requests');
}

/** Phones of the team: a visitor wrote, or waits for a person. @param {any} conv @param {string} text */
const pushChat = (conv, text) => pushToAdmins('inbox', conv.needs_reply ? 'chat' : 'visitor', { name: conv.name || conv.email || '', text, url: `/admin/chat?c=${conv.id}`, tag: `chat-${conv.id}` });

/** Flag a conversation for the team, and notify them (first request, or the chat had been closed). @param {import('node:http').IncomingMessage} req @param {any} conv @param {boolean} [push] false: the caller tells the phones */
async function requestHuman(req, conv, push = true) {
  const first = !conv.handoff || conv.status === 'closed';
  const c = await one(
    `UPDATE chat_conversations SET handoff = true, needs_reply = true, status = 'open', last_message_at = LOCALTIMESTAMP(0) WHERE id = $1 RETURNING *`,
    [conv.id],
  );
  if (first) {
    const { chat, site } = await loadSettings();
    if (push) pushChat(c, '');
    if (chat.notify) waitUntil(notifyTeam(req, c, site).catch((e) => console.error('PSIPROD chat mail failed:', e?.message)));
    waitUntil(recordEvent(req, 'chat', c.page || '/').catch(() => {}));
  }
  return c;
}

// ------------------------------------------------------------------ public routes

/**
 * Public: /api/chat/...
 * @param {import('node:http').IncomingMessage & { body?: unknown }} req
 * @param {import('node:http').ServerResponse} res
 * @param {string[]} seg
 * @param {string} method
 */
export async function chatPublicRoute(req, res, seg, method) {
  const action = seg[1] || '';
  const { chat } = await loadSettings();

  if (action === 'config' && method === 'GET') {
    const lang = langOf(queryOf(req).lang);
    if (!chat.enabled) return sendJson(res, 200, { enabled: false });
    const all = await settingsAll();
    return sendJson(
      res,
      200,
      {
        enabled: true,
        agent_name: chat.agent_name,
        greeting: txt(chat, 'greeting', lang),
        reply_time: txt(chat, 'reply_time', lang),
        hours: txt(chat, 'hours', lang),
        whatsapp: chat.whatsapp || String(all.whatsapp || '').replace(/[^\d+]/g, ''),
        suggestions: await popular(lang, 4),
      },
      { 'Cache-Control': 'public, max-age=60, s-maxage=60, stale-while-revalidate=300' },
    );
  }

  if (!chat.enabled) fail(404, 'chat_disabled');
  const ip = clientIp(req);

  // ---- visitor message (creates the conversation on the first one)
  if (action === 'message' && method === 'POST') {
    const input = await jsonBody(req);
    if (input.website) return sendJson(res, 200, { ok: true, messages: [] }); // honeypot
    if (!(await rateLimit('chat_msg', ip, 40, 600))) fail(429, 'too_many_requests');
    const faqId = Number.parseInt(str(input.faq_id), 10) || null;
    let text = str(input.text).replace(/\s+/g, ' ').trim().slice(0, MAX_TEXT);
    const idx = await faqIndex();
    const picked = faqId ? idx.faqs.find((f) => f.id === faqId) : null;
    if (faqId && !picked) fail(404, 'not_found');
    if (!picked && !text) fail(422, 'validation', { field: 'text' });

    let conv = await openConversation(req, input, ip, langOf(input.lang));
    // The answer is in the language of the message; a picked question keeps the language it was shown in.
    const lang = picked ? langOf(conv.lang) : detectLang(text, langOf(conv.lang));
    if (picked && !text) text = faqQuestion(picked, lang);

    const { intent, text: cleanText } = picked ? { intent: 'question', text } : detectIntent(text);
    /** @type {any[]} */
    const out = [];
    /** @type {any} */
    let reply = null;
    let matched = /** @type {boolean | null} */ (null);
    let faqMatched = null;
    let needsReply = false;

    if (conv.bot_paused && intent !== 'human') {
      // An agent is in the conversation: messages go to them, the assistant stays quiet.
      needsReply = true;
    } else if (picked) {
      faqMatched = picked;
      // The visitor chose one of the "Did you mean" suggestions: their question did find an answer.
      const lastBot = await one(`SELECT meta FROM chat_messages WHERE conversation_id = $1 AND sender = 'bot' ORDER BY id DESC LIMIT 1`, [conv.id]);
      const meta = publicMessage({ id: 0, meta: lastBot?.meta }).meta;
      if (meta?.kind === 'suggest' && Array.isArray(meta.suggestions) && meta.suggestions.some((/** @type {any} */ x) => Number(x.id) === Number(picked.id))) {
        await query(
          `UPDATE chat_messages SET matched = true WHERE id = (SELECT id FROM chat_messages WHERE conversation_id = $1 AND sender = 'visitor' ORDER BY id DESC LIMIT 1) AND matched = false`,
          [conv.id],
        );
      }
    } else if (intent === 'question') {
      const d = decide(await matchFaq(cleanText));
      if (d.kind === 'answer') faqMatched = d.faq;
      else if (d.kind === 'suggest' && d.faqs) {
        matched = false;
        reply = { body: txt(chat, 'suggest', lang), meta: { kind: 'suggest', suggestions: d.faqs.map((f) => ({ id: f.id, question: faqQuestion(f, lang) })) } };
      } else {
        matched = false;
        if (conv.handoff) needsReply = true; // the team is already following this conversation
        else reply = { body: txt(chat, 'fallback', lang), meta: { kind: 'fallback' } };
      }
    }
    if (faqMatched) matched = true;

    const visitorMsg = await addMessage(conv.id, 'visitor', text, { matched, faq_id: picked ? picked.id : null, meta: { lang } });
    out.push(visitorMsg);

    if (faqMatched) {
      await query('UPDATE faqs SET hits = hits + 1 WHERE id = $1', [faqMatched.id]);
      reply = {
        body: faqAnswer(faqMatched, lang),
        faq_id: faqMatched.id,
        meta: { kind: 'answer', question: faqQuestion(faqMatched, lang), link: faqMatched.link || '' },
      };
    } else if (!conv.bot_paused || intent === 'human') {
      if (intent === 'hello') reply = { body: txt(chat, 'hello', lang), meta: { kind: 'smalltalk', suggestions: await popular(lang, 4) } };
      if (intent === 'thanks' || intent === 'bye') reply = { body: txt(chat, 'thanks', lang), meta: { kind: 'smalltalk' } };
      if (intent === 'human') {
        if (conv.email || conv.phone) {
          conv = await requestHuman(req, conv, false);
          reply = { body: txt(chat, 'handoff_done', lang).replace('{name}', conv.name || ''), meta: { kind: 'handoff_done' } };
        } else reply = { body: txt(chat, 'handoff', lang), meta: { kind: 'handoff' } };
      }
    }
    if (reply) out.push(await addMessage(conv.id, 'bot', reply.body, { faq_id: reply.faq_id ?? null, meta: reply.meta }));

    conv = await one(
      `UPDATE chat_conversations SET last_message_at = LOCALTIMESTAMP(0), last_visitor_at = LOCALTIMESTAMP(0), unread_admin = unread_admin + 1,
         status = 'open', lang = $2${needsReply ? ', needs_reply = true' : ''} WHERE id = $1 RETURNING *`,
      [conv.id, lang],
    );
    pushChat(conv, text);
    return sendJson(res, 200, { token: conv.token, messages: out, state: await stateOf(conv) });
  }

  // ---- voice message: always for the team, the assistant cannot listen
  if (action === 'audio' && method === 'POST') {
    if (!(await rateLimit('chat_audio', ip, 15, 600))) fail(429, 'too_many_requests');
    const input = await jsonBody(req);
    const audio = readAudio(input);
    let conv = await openConversation(req, input, ip, langOf(input.lang));
    const lang = langOf(conv.lang);
    const out = [await addAudio(conv.id, 'visitor', audio, { lang })];
    if (!conv.handoff && !conv.bot_paused) {
      const known = !!(conv.email || conv.phone);
      out.push(await addMessage(conv.id, 'bot', AUDIO_TEXT[lang][known ? 'done' : 'ask'], { meta: { kind: known ? 'handoff_done' : 'handoff' } }));
      conv = await requestHuman(req, conv, false);
    }
    conv = await one(
      `UPDATE chat_conversations SET last_message_at = LOCALTIMESTAMP(0), last_visitor_at = LOCALTIMESTAMP(0), unread_admin = unread_admin + 1, status = 'open', needs_reply = true
       WHERE id = $1 RETURNING *`,
      [conv.id],
    );
    pushChat(conv, audioLabel(audio.seconds));
    return sendJson(res, 200, { token: conv.token, messages: out, state: await stateOf(conv) });
  }
  if (action === 'audio' && method === 'GET') return sendAudio(res, (await conversationOf(req)).id, seg[2] || '');

  // ---- poll for new messages
  if (action === 'messages' && method === 'GET') {
    const conv = await conversationOf(req);
    const after = Math.max(0, Number.parseInt(str(queryOf(req).after), 10) || 0);
    const list = await rows('SELECT * FROM chat_messages WHERE conversation_id = $1 AND id > $2 ORDER BY id ASC LIMIT 200', [conv.id, after]);
    // "seen" for agents (online dot) — written at most every 30 s
    await query(`UPDATE chat_conversations SET last_visitor_at = LOCALTIMESTAMP(0) WHERE id = $1 AND last_visitor_at < LOCALTIMESTAMP(0) - INTERVAL '30 seconds'`, [conv.id]);
    return sendJson(res, 200, { messages: list.map(publicMessage), state: await stateOf(conv) });
  }

  // ---- "Talk to the team"
  if (action === 'handoff' && method === 'POST') {
    let conv = await conversationOf(req);
    await guardAction(ip, conv);
    const lang = langOf(conv.lang);
    /** @type {any[]} */
    const out = [];
    if (conv.email || conv.phone) {
      conv = await requestHuman(req, conv);
      out.push(await addMessage(conv.id, 'bot', txt(chat, 'handoff_done', lang).replace('{name}', conv.name || ''), { meta: { kind: 'handoff_done' } }));
    } else {
      out.push(await addMessage(conv.id, 'bot', txt(chat, 'handoff', lang), { meta: { kind: 'handoff' } }));
    }
    await query('UPDATE chat_conversations SET last_message_at = LOCALTIMESTAMP(0) WHERE id = $1', [conv.id]);
    return sendJson(res, 200, { messages: out, state: await stateOf(conv), need_contact: !(conv.email || conv.phone) });
  }

  // ---- contact details for the team
  if (action === 'contact' && method === 'POST') {
    const input = await jsonBody(req);
    if (input.website) return sendJson(res, 200, { ok: true, messages: [] }); // honeypot
    if (!(await rateLimit('chat_contact', ip, 6, 3600))) fail(429, 'too_many_requests');
    let conv = await conversationOf(req);
    const name = str(input.name).replace(/\s+/g, ' ').trim().slice(0, 120);
    const email = str(input.email).trim().slice(0, 190);
    const phone = str(input.phone).trim().slice(0, 60);
    if (name.length < 2) fail(422, 'validation', { field: 'name' });
    if (email && !isEmail(email)) fail(422, 'validation', { field: 'email' });
    if (phone && !/^\+?[\d\s().-]{6,24}$/.test(phone)) fail(422, 'validation', { field: 'phone' });
    if (!email && !phone) fail(422, 'validation', { field: 'email' });
    conv = await one('UPDATE chat_conversations SET name = $2, email = $3, phone = $4 WHERE id = $1 RETURNING *', [conv.id, name, email, phone]);
    conv = await requestHuman(req, conv);
    const lang = langOf(conv.lang);
    const msg = await addMessage(conv.id, 'bot', txt(chat, 'handoff_done', lang).replace('{name}', name.split(' ')[0]), { meta: { kind: 'handoff_done' } });
    return sendJson(res, 200, { messages: [msg], state: await stateOf(conv) });
  }

  // ---- back to the assistant
  if (action === 'assistant' && method === 'POST') {
    let conv = await conversationOf(req);
    await guardAction(ip, conv);
    conv = await one('UPDATE chat_conversations SET bot_paused = false, agent_id = NULL, agent_name = \'\' WHERE id = $1 RETURNING *', [conv.id]);
    const lang = langOf(conv.lang);
    const msg = await addMessage(conv.id, 'bot', txt(chat, 'hello', lang), { meta: { kind: 'smalltalk', suggestions: await popular(lang, 4) } });
    return sendJson(res, 200, { messages: [msg], state: await stateOf(conv) });
  }

  fail(404, 'not_found');
}

// ------------------------------------------------------------------ admin routes

/** @param {Record<string, string | string[]>} q */
async function conversationsList(q) {
  const where = [];
  const params = [];
  const status = str(q.status) || 'all';
  if (status === 'needs_reply') where.push("c.needs_reply = true AND c.status = 'open'");
  else if (status === 'open') where.push("c.status = 'open'");
  else if (status === 'closed') where.push("c.status = 'closed'");
  const s = str(q.q).trim();
  if (s) {
    params.push(`%${s}%`);
    where.push(`(c.name ILIKE $1 OR c.email ILIKE $1 OR c.phone ILIKE $1 OR EXISTS (SELECT 1 FROM chat_messages m2 WHERE m2.conversation_id = c.id AND m2.body ILIKE $1))`);
  }
  const list = await rows(
    `SELECT c.*, lm.body AS last_body, lm.sender AS last_sender, lm.agent_name AS last_agent,
        (SELECT COUNT(*) FROM chat_messages m3 WHERE m3.conversation_id = c.id) AS message_count,
        LOCALTIMESTAMP(0) AS db_now
     FROM chat_conversations c
     LEFT JOIN LATERAL (SELECT body, sender, agent_name FROM chat_messages m WHERE m.conversation_id = c.id ORDER BY m.id DESC LIMIT 1) lm ON true
     ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
     ORDER BY c.last_message_at DESC, c.id DESC LIMIT 300`,
    params,
  );
  const counts = await one(
    `SELECT COUNT(*) FILTER (WHERE needs_reply AND status = 'open') AS needs_reply, COUNT(*) FILTER (WHERE status = 'open') AS open,
            COUNT(*) FILTER (WHERE status = 'closed') AS closed, COUNT(*) AS all FROM chat_conversations`,
  );
  return {
    items: list.map((c) => withOnline(c)),
    counts: { needs_reply: Number(counts?.needs_reply || 0), open: Number(counts?.open || 0), closed: Number(counts?.closed || 0), all: Number(counts?.all || 0) },
  };
}

/** Online = seen in the last 75 s, measured with the database clock. @param {any} c */
function withOnline(c) {
  const seen = c.last_visitor_at ? Date.parse(`${String(c.last_visitor_at).replace(' ', 'T')}Z`) : 0;
  const now = c.db_now ? Date.parse(`${String(c.db_now).replace(' ', 'T')}Z`) : Date.now();
  const out = { ...c, id: Number(c.id), unread_admin: Number(c.unread_admin || 0), agent_id: c.agent_id ? Number(c.agent_id) : null, online: !!seen && now - seen < 75_000 };
  if (c.message_count !== undefined) out.message_count = Number(c.message_count);
  delete out.db_now;
  delete out.token;
  return out;
}

/** Language a visitor message was written in: stored with it, else worked out from the text. @param {any} m */
function messageLang(m) {
  const meta = publicMessage({ id: 0, meta: m.meta }).meta;
  if (meta && LANGS.includes(meta.lang)) return meta.lang;
  return detectLang(String(m.body || ''), langOf(m.lang));
}

/** Unanswered visitor questions, grouped by normalised text. @param {number} days */
async function unanswered(days) {
  const list = await rows(
    `SELECT m.id, m.body, m.created_at, m.conversation_id, m.meta, c.lang FROM chat_messages m JOIN chat_conversations c ON c.id = m.conversation_id
     WHERE m.sender = 'visitor' AND m.matched = false AND m.created_at >= LOCALTIMESTAMP(0) - ($1 || ' days')::interval
     ORDER BY m.id DESC LIMIT 2000`,
    [String(days)],
  );
  /** @type {Map<string, { text: string, count: number, last_at: string, lang: string, conversation_id: number, ids: number[] }>} */
  const groups = new Map();
  for (const m of list) {
    const key = normalize(m.body).slice(0, 160) || String(m.id);
    const g = groups.get(key);
    if (g) {
      g.count++;
      g.ids.push(Number(m.id));
    } else groups.set(key, { text: m.body, count: 1, last_at: m.created_at, lang: messageLang(m), conversation_id: Number(m.conversation_id), ids: [Number(m.id)] });
  }
  return [...groups.values()].sort((a, b) => b.count - a.count || String(b.last_at).localeCompare(String(a.last_at))).slice(0, 200);
}

const VOICE = /** @type {Record<string, string>} */ ({ en: 'You have a new voice message', fr: 'Vous avez un nouveau message vocal', ar: 'لديك رسالة صوتية جديدة' });

/** E-mail an agent reply to a visitor who left an address and is not on the site. @param {import('node:http').IncomingMessage} req @param {any} conv @param {string} body @param {string} agent */
async function emailVisitor(req, conv, body, agent) {
  if (!mailConfigured() || !conv.email || !isEmail(conv.email)) return;
  const { site } = await loadSettings();
  const lang = siteLang(langOf(conv.lang));
  const subject = { en: `New reply from ${agent} — PSIPROD`, fr: `Nouvelle réponse de ${agent} — PSIPROD`, ar: `رد جديد من ${agent} — PSIPROD` }[lang];
  const intro = { en: `Hello ${conv.name || ''},`, fr: `Bonjour ${conv.name || ''},`, ar: `مرحباً ${conv.name || ''}،` }[lang];
  const cont = { en: 'Continue the conversation:', fr: 'Poursuivre la conversation :', ar: 'تابع المحادثة:' }[lang];
  const text = `${intro}\n\n${body}\n\n— ${agent}, PSIPROD\n\n${cont} ${originOf(req)}/${lang}?chat=${conv.token}`;
  const replyTo = str(site.contact_email);
  await sendMail({ to: conv.email, subject: String(subject), text, replyTo: replyTo && isEmail(replyTo) ? replyTo : undefined });
}

/**
 * Give the conversation to an agent and tell the visitor. A colleague's conversation is refused (409 chat_taken)
 * unless the agent takes it over from that colleague.
 * @param {any} conv @param {{ id: number, name: string }} me @param {number | null} [from] the colleague it is taken from
 */
async function assign(conv, me, from = null) {
  const agent = await agentOf(me.id, str(me.name).trim());
  const updated = await one(
    `UPDATE chat_conversations SET agent_id = $2, agent_name = $3, bot_paused = true, transferred_at = CASE WHEN agent_id = $2 THEN transferred_at END, last_message_at = LOCALTIMESTAMP(0)
     WHERE id = $1 AND (agent_id IS NULL OR agent_id = $2 OR agent_id = $4) RETURNING *, LOCALTIMESTAMP(0) AS db_now`,
    [conv.id, me.id, agent.name, from],
  );
  if (!updated) fail(409, 'chat_taken');
  const mine = Number(conv.agent_id) === Number(me.id);
  return { conv: updated, agent, messages: mine ? [] : [await addMessage(conv.id, 'system', agent.name, { agent_name: agent.name, meta: { kind: 'joined' } })] };
}

/**
 * Admin: /api/admin/chat/...
 * @param {import('node:http').IncomingMessage & { body?: unknown }} req
 * @param {import('node:http').ServerResponse} res
 * @param {{ id: number, name: string, role?: string }} me
 * @param {string[]} seg
 * @param {string} method
 */
export async function chatAdminRoute(req, res, me, seg, method) {
  const action = seg[2] || '';
  const id = seg[3] && /^\d+$/.test(seg[3]) ? Number(seg[3]) : null;
  const sub = seg[4] || '';
  const q = queryOf(req);
  const ok = (/** @type {unknown} */ data, status = 200) => sendJson(res, status, data);

  if (action === 'summary' && method === 'GET') {
    const r = await one(
      `SELECT
         (SELECT COUNT(*) FROM chat_conversations WHERE status = 'open') AS open,
         (SELECT COUNT(*) FROM chat_conversations WHERE status = 'open' AND needs_reply) AS needs_reply,
         (SELECT COUNT(*) FROM chat_conversations WHERE created_at >= CURRENT_DATE) AS today,
         (SELECT COUNT(*) FROM chat_messages WHERE sender = 'visitor' AND matched = false AND created_at >= LOCALTIMESTAMP(0) - INTERVAL '7 days') AS unanswered_7d`,
    );
    return ok({ open: Number(r?.open || 0), needs_reply: Number(r?.needs_reply || 0), today: Number(r?.today || 0), unanswered_7d: Number(r?.unanswered_7d || 0) });
  }

  if (action === 'conversations') {
    if (!id && method === 'GET') return ok(await conversationsList(q));
    if (id) {
      const conv = await one('SELECT c.*, LOCALTIMESTAMP(0) AS db_now FROM chat_conversations c WHERE c.id = $1', [id]);
      if (!conv) fail(404, 'not_found');
      if (!sub && method === 'GET') {
        if (str(q.read) === '1' && Number(conv.unread_admin) > 0) await query('UPDATE chat_conversations SET unread_admin = 0 WHERE id = $1', [id]);
        const after = Math.max(0, Number.parseInt(str(q.after), 10) || 0);
        const msgs = await rows('SELECT * FROM chat_messages WHERE conversation_id = $1 AND id > $2 ORDER BY id ASC LIMIT 500', [id, after]);
        return ok({ item: withOnline({ ...conv, unread_admin: str(q.read) === '1' ? 0 : conv.unread_admin }), messages: msgs.map((m) => ({ ...publicMessage(m), matched: m.matched, lang: m.sender === 'visitor' ? messageLang({ ...m, lang: conv.lang }) : undefined })) });
      }
      if (sub === 'read' && method === 'POST') {
        await query('UPDATE chat_conversations SET unread_admin = 0 WHERE id = $1', [id]);
        return ok({ ok: true });
      }
      if (sub === 'accept' && method === 'POST') {
        const input = await jsonBody(req);
        const r = await assign(conv, me, Number.parseInt(str(input.from), 10) || null);
        return ok({ messages: r.messages.map((m) => ({ ...m, matched: null })), item: withOnline(r.conv) });
      }
      // Hand the chat to a colleague: by the agent who has it, by anyone while nobody has it, or by an administrator.
      if (sub === 'transfer' && method === 'POST') {
        const to = Number.parseInt(str((await jsonBody(req)).to), 10) || 0;
        const agent = to === Number(conv.agent_id) ? null : (await inboxAgents()).find((a) => a.id === to);
        if (!agent) fail(422, 'validation', { field: 'to' });
        const updated = await one(
          `UPDATE chat_conversations SET agent_id = $2, agent_name = $3, bot_paused = true, needs_reply = true, status = 'open', transferred_at = LOCALTIMESTAMP(0), last_message_at = LOCALTIMESTAMP(0)
           WHERE id = $1 AND (agent_id IS NULL OR agent_id = $4 OR $5::boolean) RETURNING *, LOCALTIMESTAMP(0) AS db_now`,
          [id, to, agent.name, me.id, can(me.role, 'users')],
        );
        if (!updated) fail(409, 'chat_taken');
        const by = (await agentOf(me.id, str(me.name).trim())).name;
        const msg = await addMessage(id, 'system', agent.name, { agent_name: agent.name, meta: { kind: 'transferred', by } });
        if (to !== Number(me.id)) pushToAdmins('inbox', 'transfer', { name: updated.name || '', text: by, url: `/admin/chat?c=${id}`, tag: `chat-${id}`, only: to });
        return ok({ messages: [{ ...msg, matched: null }], item: withOnline(updated) });
      }
      if (sub === 'audio' && method === 'GET') return sendAudio(res, id, seg[5] || '');
      if (sub === 'reply' && method === 'POST') {
        const input = await jsonBody(req);
        const audio = input.audio ? readAudio(input.audio) : null;
        const body = audio ? audioLabel(audio.seconds) : str(input.body).trim().slice(0, 4000);
        if (!body) fail(422, 'validation', { field: 'body' });
        // The first agent to answer has the conversation.
        const { agent: { name: agent }, messages: out } = await assign(conv, me);
        out.push(audio ? await addAudio(id, 'agent', audio, { agent_name: agent }) : await addMessage(id, 'agent', body, { agent_name: agent }));
        const updated = await one(
          `UPDATE chat_conversations SET bot_paused = true, needs_reply = false, unread_admin = 0, status = 'open', last_message_at = LOCALTIMESTAMP(0)
           WHERE id = $1 RETURNING *, LOCALTIMESTAMP(0) AS db_now`,
          [id],
        );
        const { chat } = await loadSettings();
        const away = !conv.last_visitor_at || Date.parse(`${String(conv.db_now).replace(' ', 'T')}Z`) - Date.parse(`${String(conv.last_visitor_at).replace(' ', 'T')}Z`) > 90_000;
        let emailed = false;
        if (chat.email_replies && away && conv.email && mailConfigured()) {
          emailed = true;
          waitUntil(emailVisitor(req, conv, audio ? `${VOICE[siteLang(langOf(conv.lang))]} (${body})` : body, agent).catch((e) => console.error('PSIPROD chat reply mail failed:', e?.message)));
        }
        return ok({ messages: out.map((m) => ({ ...m, matched: null })), item: withOnline(updated), emailed });
      }
      if (!sub && (method === 'PUT' || method === 'PATCH')) {
        const input = await jsonBody(req);
        const sets = [];
        const params = [];
        if (input.status === 'open' || input.status === 'closed') {
          params.push(input.status);
          sets.push(`status = $${params.length}`);
          if (input.status === 'closed') sets.push('needs_reply = false');
        }
        if (typeof input.needs_reply === 'boolean') {
          params.push(input.needs_reply);
          sets.push(`needs_reply = $${params.length}`);
        }
        if (typeof input.bot_paused === 'boolean') {
          params.push(input.bot_paused);
          sets.push(`bot_paused = $${params.length}`);
          // Back to the assistant: nobody has the conversation any more.
          if (!input.bot_paused) sets.push("agent_id = NULL, agent_name = ''");
        }
        if (!sets.length) fail(422, 'validation');
        params.push(id);
        const updated = await one(`UPDATE chat_conversations SET ${sets.join(', ')} WHERE id = $${params.length} RETURNING *, LOCALTIMESTAMP(0) AS db_now`, params);
        return ok({ item: withOnline(updated) });
      }
      if (!sub && method === 'DELETE') {
        await query('DELETE FROM chat_messages WHERE conversation_id = $1', [id]);
        await query('DELETE FROM chat_conversations WHERE id = $1', [id]);
        return ok({ ok: true });
      }
    }
  }

  if (action === 'agents' && method === 'GET') return ok({ items: await inboxAgents() });

  if (action === 'unanswered') {
    if (!seg[3] && method === 'GET') {
      const days = Math.min(365, Math.max(1, Number.parseInt(str(q.days), 10) || 30));
      return ok({ items: await unanswered(days), days });
    }
    if (seg[3] === 'dismiss' && method === 'POST') {
      const input = await jsonBody(req);
      const ids = (Array.isArray(input.ids) ? input.ids : []).map((x) => Number.parseInt(String(x), 10)).filter((x) => x > 0).slice(0, 2000);
      if (ids.length) await query(`UPDATE chat_messages SET matched = NULL WHERE sender = 'visitor' AND id = ANY($1)`, [ids]);
      return ok({ ok: true, dismissed: ids.length });
    }
  }

  if (action === 'settings') {
    if (method === 'GET') {
      const { chat, site } = await loadSettings();
      return ok({ settings: chat, defaults: CHAT_DEFAULTS, site_whatsapp: String(site.whatsapp || ''), notify_to: str(site.notify_email || site.contact_email), mail: mailConfigured() });
    }
    if (method === 'PUT') {
      const input = await jsonBody(req);
      const clean = cleanSettings(input.settings ?? input);
      await settingSet('chat', clean);
      return ok({ ok: true, settings: clean });
    }
  }

  // FAQ answers for the reply composer (inbox users may not have access to /admin/faqs).
  if (action === 'faqs' && method === 'GET') {
    const list = await rows('SELECT id, category, question_en, question_fr, question_ar, question_ary, answer_en, answer_fr, answer_ar, answer_ary, hits, active FROM faqs ORDER BY sort ASC, id ASC');
    return ok({ items: list.map((f) => ({ ...f, id: Number(f.id), hits: Number(f.hits || 0) })) });
  }

  // "Test the assistant" box in Settings.
  if (action === 'test' && method === 'GET') {
    const text = str(q.q).slice(0, MAX_TEXT);
    const lang = detectLang(text, 'fr');
    const intent = detectIntent(text);
    const m = await matchFaq(intent.text);
    const d = intent.intent === 'question' ? decide(m) : { kind: intent.intent };
    return ok({
      lang,
      intent: intent.intent,
      tokens: m.tokens,
      result: d.kind,
      faq_id: 'faq' in d && d.faq ? d.faq.id : null,
      suggestions: 'faqs' in d && d.faqs ? d.faqs.map((f) => f.id) : [],
      top: m.ranked.slice(0, 5).map((r) => ({ id: r.faq.id, question: faqQuestion(r.faq, lang), score: r.score, coverage: r.coverage })),
      thresholds: { confident: CONFIDENT, possible: POSSIBLE },
    });
  }

  fail(404, 'not_found');
}
