// @ts-check
/**
 * Language a chat visitor writes in: English, French, Arabic or Moroccan Darija ("ary", in Arabic or Latin letters).
 * Worked out here from common words, without any outside service: visitors' messages never leave our server.
 */

/** Chat languages. The website itself only has the first three. */
export const CHAT_LANGS = ['en', 'fr', 'ar', 'ary'];
/** Website language closest to a chat language (links, job titles, e-mails). @param {string} lang */
export const siteLang = (lang) => (lang === 'ary' ? 'ar' : lang);

const words = (/** @type {string} */ s) => new Set(s.split(/\s+/).filter(Boolean));

const EN = words(
  'the is are am was were be been do does did you your yours i we our us they them he she it its this that these those what which who how when where why can could would should will have has had and or of to in with for from about ' +
    'my any some need want like get give make much many long please thanks thank hello hi hey good morning evening yes no not there here know tell help looking price prices cost quote work working if than then also just more ' +
    'im ive id youre dont doesnt cant whats build create website someone team speak talk',
);
const FR = words(
  'le la les un une des du de et ou est sont suis etes sommes avez avons ont ai je j vous nous tu il elle ils elles on ce cet cette ces c ca cela qui que qu quoi quel quelle quels quelles dont pour par sur dans en avec sans plus tres bien pas ne n ' +
    'mon ma mes ton ta tes son sa ses notre nos votre vos leur leurs si oui non svp stp faire fait faites peux pouvez peut puis voudrais veux souhaite aimerais comment combien quand pourquoi chez bonjour bonsoir salut merci coucou ' +
    'au aux l d m s t prix devis besoin tarif tarifs coute cout creer realiser parler equipe quelqu site avoir etre aussi mais donc car comme',
);
/** Darija in Latin letters. Digits used as letters (ch7al, 3afak, n9der) are recognised apart. */
const ARY_LATIN = words(
  'wach wash wesh ouach bghit bghina bgha baghi baghya bghiti chhal chehal bchhal bchehal chno chnou chnowa achno achnou ach chkoun kifach kifash kifech 3lach fin fine fayn feen mnin imta fo9ach fou9ach dyal dial dyali dyalkom dyalk dyalna diali ' +
    'andkom andek endkom endi andi ntoma ntouma nta nti ana hna 7na had hadchi dakchi chi chy wahed wa7ed rah rahi rani rakom ghadi ghada bach hit 7it bzaf bezaf chwiya kayn kayna kaynin kayen machi mzyan mezyan lia liya likom lik lina ' +
    'khasni khassni khasna khass khas nqder n9der nkder t9dro tqdro taqdro afak 3afak 3afakom afakom daba salam slm labas hamdullah hamdolah chokran choukran chukran bslama katdiro kadiro tdiro ndir dir dirou diro nchof nchouf nhder nahder m3a maa ' +
    'sahbi khoya khouya khti nkhdem nkhdm tkhdmo katkhdmo taman tamane wla oula ola walakin bla fih fiha 3la ila lah allah safi wakha waxa iyeh ayeh smiti mochkil sifto siftli 3tini goliya golia kanqelleb kan9elleb',
);
/** Short or ambiguous Latin words: they only tip the balance. */
const ARY_WEAK = words('fi li o w f b d mn ma la m3 ou bi men hta m l');
/** Darija in Arabic letters (normalised like the chat's texts: ة → ه, أ → ا, ى → ي). */
const ARY_ARABIC = words(
  'واش بغيت بغينا بغا باغي باغيه بغيتي شحال بشحال شنو اشنو شنا شناهي شناهو اش شكون كيفاش علاش فاش فين فاين منين امتا فوقاش ديال ديالي ديالك ديالكم ديالنا ديالو ديالها عندكوم نتا نتي نتوما نتوم حنا هاد هادشي داكشي هادي هادا شي واحد ' +
    'راه راها راني راكم غادي غاديه باش حيت بزاف شويه كاين كاينه كاينين كاينش ماشي مزيان مزيانه ليا ليكم لينا خاصني خصني خاصنا خصنا خاص نقدر نقدرو تقدرو تقدر عافاك عفاك عافاكم دابا معاكم معايا معاك سلام لاباس لباس بخير ' +
    'كتديرو كديرو تديرو نديرو ندير دير ديرو كتخدمو تخدمو نخدم خدامين نشوف نشوفو نهضر نهدر نسول صيفط صيفطو صيفطلي عطيني عطيوني قوليا كنقلب مزروب دغيا زوين زوينه بلا ولا ولكن حتي واخا صافي ايه اييه بصح تصاور تصاوبو صاوب صاوبو نصاوب مكاين ماكاينش مابغيتش سميتي خويا ختي وخا',
);
/** Words of Darija and standard Arabic alike, or short: not a proof on their own. */
const ARY_ARABIC_WEAK = words('واحد ولا ولكن حتي خاص دير تقدر نقدر سلام بخير لينا هادي ايه بلا');
/** Standard Arabic only. */
const AR = words(
  'هل ما ماذا لماذا كيف متي اين كم اريد نريد ارغب ارجو هذا هذه ذلك تلك الذي التي الذين يمكن يمكنني يمكنكم استطيع لديكم لديك لدي نحن انتم انتي لكم لنا سوف ليس ليست ايضا جدا الان لكي حول عبر مرحبا اهلا من فضلك فضلكم احتاج نحتاج تقدمون تقدموا تعملون',
);

/** Numbers glued to letters that are no Darija: 3d, 4k, 3dsmax, 7days, 2nd, mp4… */
const NOT_ARABIZI = /^\d+(d|k|h|g|x|p|e|s|m|min|mn|am|pm|st|nd|rd|th|ds|dsmax|dmax|days?|weeks?|months?|years?|hours?|eme|er|ere|jours?|mois|ans?|semaines?|heures?|dh|dhs|mad|eur|euros?|usd|km|cm|mm|m2|px|kg|go|gb|mb|to|pages?|videos?|photos?|personnes?|people)$/;
/** @param {string} w */
const arabizi = (w) => !NOT_ARABIZI.test(w) && (/[a-z][379][a-z]/.test(w) || /^[379][a-z]{2,}$/.test(w) || /^[a-z]{2,}[379]$/.test(w)) && !/^(mp|ps|win|html|web|top|h|v)\d+$/.test(w);

/** @param {string} s */
const clean = (s) =>
  s
    .toLowerCase()
    .replace(/https?:\/\/\S+|www\.\S+|\S+@\S+/g, ' ')
    .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه');

/**
 * Language of a message. Nothing recognisable (a name, "ok", "logo") or a tie: the language of the conversation so far.
 * @param {string} text @param {string} current @returns {string}
 */
export function detectLang(text, current) {
  const s = clean(String(text || ''));
  const arabicLetters = (s.match(/[\u0600-\u06FF]/g) || []).length;
  const latinLetters = (s.match(/[a-z\u00c0-\u024f]/g) || []).length;
  if (!arabicLetters && !latinLetters) return current;

  if (arabicLetters >= latinLetters * 0.5) {
    let ary = 0;
    let ar = 0;
    for (const w of s.split(/[^\p{L}\p{N}]+/u)) {
      if (!w) continue;
      // "وشحال", "فالموقع": the word may carry a one-letter prefix.
      const bare = w.length > 3 && /^[وف]/.test(w) ? w.slice(1) : '';
      if (ARY_ARABIC_WEAK.has(w)) ary += 0.5;
      else if (ARY_ARABIC.has(w) || (bare && ARY_ARABIC.has(bare) && !ARY_ARABIC_WEAK.has(bare))) ary += 2;
      else if (AR.has(w)) ar += 1;
    }
    if (ary > ar) return 'ary';
    if (ar > ary) return 'ar';
    return current === 'ary' ? 'ary' : 'ar';
  }

  const accents = /[éèêëàâçùûîïôœ]/.test(s) ? 1 : 0;
  const plain = s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/\b(i|you|we|they|he|she|it|don|doesn|can|won|isn|aren|what|that|let|there)['’](m|re|ve|ll|d|s|t)\b/g, '$1$2 you');
  const score = /** @type {Record<string, number>} */ ({ en: 0, fr: accents, ary: 0 });
  for (const w of plain.split(/[^\p{L}\p{N}]+/u)) {
    if (!w) continue;
    if (EN.has(w)) score.en += 1;
    if (FR.has(w)) score.fr += 1;
    // Darija borrows French words ("bghit devis dyal site"), so its own words count double.
    if (ARY_LATIN.has(w)) score.ary += 2;
    else if (arabizi(w)) score.ary += 2;
    else if (ARY_WEAK.has(w)) score.ary += 0.5;
  }
  const best = Math.max(score.en, score.fr, score.ary);
  if (best < 1) return current;
  const top = Object.keys(score).filter((l) => score[l] === best);
  return top.length === 1 ? top[0] : top.includes(current) ? current : top[0];
}
