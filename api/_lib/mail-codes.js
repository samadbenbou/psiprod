// @ts-check
/** The code of a sign-in or confirmation e-mail, so that the list can offer to copy it without opening the message. */

/** What names the code itself, in French, English and Arabic. */
const NAME = /\b(?:codes?|otp|pin|passcode|(?:one[- ]time|temporary|single[- ]use) password|mot de passe (?:à usage unique|temporaire|provisoire))\b|(?:ال)?(?:رمز|كود)|كلمة (?:ال)?مرور (?:ال)?مؤقتة/giu;
/** What the code is for. Without it, "code" can be a postcode, a discount or a product. */
const PURPOSE = /verif|vérif|confirm|authenti|sécurité|security|sign[- ]?in|log[- ]?in|connexion|connect(?:er|ez)|identi|one[- ]time|usage unique|two[- ]factor|2fa|\botp\b|access code|code d['’]accès|activat|passcode|temporary|temporaire|تحقق|تأكيد|تفعيل|الدخول|الأمان|لمرة واحدة|مؤقت/iu;
/** "code promo", "code postal", "QR code"…: another kind of code. */
const OTHER_BEFORE = /(?:promo(?:tional|tion)?|discount|coupon|postal|zip|qr|bar|country|area|gift|source|error|voucher|referral|invite|dress)[ -]?$/iu;
const OTHER_AFTER = /^[ -]?(?:promo|postal|pays|barres?|qr|parrain|coupon|cadeau|erreur|source|de réduction|de remise|client|article|produit|review|of conduct|تخفيض|خصم|بريدي)/iu;
/** 123456, 123 456, 123-456, G-123456, or capitals and digits such as X7K2QP and AB12-CD34. */
const TOKEN = /(?<![\p{L}\p{N}_+@#./:,€$£-])(?:[A-Z]{1,3}-\d{4,8}|\d{3}[ -]\d{3}|\d{4}[ -]\d{4}|\d{4,8}|(?=[A-Z-]*\d)[A-Z0-9]{5,10}|(?=[A-Z-]*\d)[A-Z0-9]{3,5}-[A-Z0-9]{3,5})(?![\p{L}\p{N}_@/€$£%-]|[.,:]\d|\s?(?:€|\$|£|%|dhs?\b|mad\b|eur\b|usd\b|minutes?\b|heures?\b|hours?\b|دقيقة|درهم))/gu;
/** How far from the word "code" the code can be. */
const AFTER = 160;
const BEFORE = 60;

/** @param {string} subject @param {string} text @returns {string | null} */
export function findCode(subject, text) {
  const all = `${subject}\n${text}`.replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff\u00ad]/g, '').replace(/[\u00a0\u2007\u202f]/g, ' ');
  if (!PURPOSE.test(all)) return null;
  const names = [...all.matchAll(NAME)].flatMap((m) => {
    const end = m.index + m[0].length;
    return OTHER_BEFORE.test(all.slice(Math.max(0, m.index - 14), m.index)) || OTHER_AFTER.test(all.slice(end, end + 16)) ? [] : [{ start: m.index, end }];
  });
  if (!names.length) return null;
  let best = null;
  let least = Infinity;
  for (const m of all.matchAll(TOKEN)) {
    const [code] = m;
    const end = m.index + code.length;
    const lineStart = all.lastIndexOf('\n', m.index - 1) + 1;
    const lineEnd = all.indexOf('\n', end);
    const alone = !all.slice(lineStart, m.index).trim() && !all.slice(end, lineEnd < 0 ? undefined : lineEnd).trim();
    for (const n of names) {
      const after = m.index - n.end;
      const before = n.start - end;
      if (after < 0 ? before < 0 || before > BEFORE : after > AFTER) continue;
      // Before the word: "123456 is your code", or a line of its own.
      if (after < 0 && !alone && !/^ (?:is|est|هو) /i.test(all.slice(end, n.start))) continue;
      // In a line of text, the code is in the same part of the sentence.
      if (!alone && after > 12 && /[.!?,;،؟]\s/.test(all.slice(n.end, m.index))) continue;
      // A year, or the first part of a phone number or date, is not a code.
      if (/^(?:19|20)\d\d$/.test(code) && !/^[\s:]*$|^ (?:is|est)[\s:]*$/i.test(all.slice(n.end, Math.max(n.end, m.index)))) continue;
      if (/^\s?\d/.test(all.slice(end, end + 2)) || /\d\s?$/.test(all.slice(Math.max(0, m.index - 2), m.index).replace(/\n/g, 'x'))) continue;
      const far = (after < 0 ? before * 2 + 20 : after) - (alone ? 60 : 0);
      if (far < least) (least = far), (best = code);
    }
  }
  // Written in two parts to be read; typed in one.
  return best && (/^\d+[ -]\d+$/.test(best) ? best.replace(/\D/g, '') : best);
}
