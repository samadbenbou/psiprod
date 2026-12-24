// @ts-check
/**
 * Spam scoring of inbound mail. A single promotional word is never enough: a message is spam only when several
 * independent signals add up. "Report spam" / "Not spam" in the webmail are remembered per sender and win over the score.
 */
import { one } from './db.js';

/** [pattern, points] on the lowercase subject + text (English, French, Arabic). */
const PHRASES = /** @type {Array<[RegExp, number]>} */ ([
  [/\b(viagra|cialis|xanax|online casino|casino en ligne)\b/, 4],
  [/\b(nigerian prince|next of kin|inheritance fund|unclaimed (funds?|inheritance)|million (us )?dollars|millions? de dollars)\b/, 4],
  [/\b(you(?:'ve| have) won|vous avez gagné|lottery winner|claim your (prize|reward)|réclamez votre (prix|gain))\b|لقد ربحت/, 4],
  [/\b(verify|confirm|update|vérifiez|confirmez|mettez à jour) (your|votre|vos) (account|identity|password|payment|compte|identité|mot de passe|paiement|coordonnées bancaires)\b/, 3],
  [/\b(account|compte|mailbox|boîte mail)\b.{0,30}\b(suspended|will be closed|suspendu|bloqué|sera fermé)\b/, 3],
  [/\b(double your (money|bitcoin)|guaranteed (income|profit|returns)|gains? garantis?|100% free money|argent facile)\b/, 3],
  [/\b(act now|limited time offer|risk[- ]free|sans aucun risque|offre à durée limitée|make money fast|gagnez de l'argent)\b/, 2],
  [/\b(weight loss|perdre du poids|enlargement|cheap seo|buy followers|acheter des abonnés)\b/, 2],
  // Unasked offers of search ranking, the usual spam of contact forms.
  [/\b(first page of google|rank(ing)? (your (web)?site )?(on|in) google|première page (de|sur) google|seo (audit|services|packages?|experts?))\b/, 3],
  [/\b(backlinks?|domain authority|guest post(s|ing)?|link insertion|sponsored post|article sponsorisé)\b/, 3],
  [/\b(more|increase|boost|augmenter) (your |the |le |votre )?(website |organic |web )?(traffic|trafic)\b/, 2],
]);
const SHORTENERS = /https?:\/\/(bit\.ly|tinyurl\.com|cutt\.ly|is\.gd|rb\.gy|t\.ly)\//i;
const THRESHOLD = 5;

/**
 * Whether a message goes to Spam. In order: what this mailbox said about the sender, what a colleague reported (unless
 * this mailbox has already written to the sender), then the score.
 * @param {number} accountId @param {{ from: string, subject: string, text: string, html: string, authResults?: string }} m
 */
export async function isSpamFor(accountId, m) {
  const r = await one(
    `SELECT (SELECT is_spam FROM mail_spam_rules WHERE account_id = $1 AND address = $2) AS own,
            EXISTS (SELECT 1 FROM mail_spam_rules WHERE address = $2 AND is_spam AND NOT personal) AND $2 NOT LIKE '%@psiprod.com'
              AND NOT EXISTS (SELECT 1 FROM mail_messages WHERE account_id = $1 AND direction = 'outbound' AND position($2 IN lower(to_addresses)) > 0) AS reported`,
    [accountId, m.from.toLowerCase()],
  );
  return r.own ?? (r.reported || spamScore(m).spam);
}

/**
 * @param {{ from: string, subject: string, text: string, html: string, authResults?: string }} m
 * @returns {{ spam: boolean, score: number }}
 */
export function spamScore(m) {
  const text = `${m.subject}\n${m.text}`;
  const lower = text.slice(0, 50_000).toLowerCase();
  let score = 0;
  for (const [re, points] of PHRASES) if (re.test(lower)) score += points;

  const letters = m.subject.replace(/[^a-z]/gi, '');
  if (letters.length >= 12 && letters === letters.toUpperCase()) score += 1;
  if (/[!?]{3,}|\${2,}|€{2,}/.test(text)) score += 1;
  if (SHORTENERS.test(`${m.text} ${m.html}`)) score += 2;
  // A link whose visible text is one web address but which opens another one (phishing).
  for (const a of m.html.slice(0, 200_000).matchAll(/<a\b[^>]*href=["']https?:\/\/([^/"'?#:]+)[^>]*>\s*(?:https?:\/\/)?(?:www\.)?([a-z0-9-]+(?:\.[a-z0-9-]+)+)[^<]*<\/a>/gi)) {
    const base = (/** @type {string} */ h) => h.toLowerCase().split('.').slice(-2).join('.');
    if (base(a[1]) !== base(a[2])) {
      score += 3;
      break;
    }
  }
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(m.from)) score += 2;
  const auth = (m.authResults || '').toLowerCase();
  if (/\bdmarc=fail\b/.test(auth)) score += 4;
  else if (/\bspf=(fail|softfail)\b/.test(auth) && !/\bdkim=pass\b/.test(auth)) score += 2;
  return { spam: score >= THRESHOLD, score };
}
