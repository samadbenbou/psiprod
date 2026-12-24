// @ts-check
/**
 * Tab of an incoming message in the inbox: '' (Primary), 'promotions' or 'social', and the way to unsubscribe from it.
 * Pure functions: the choice a mailbox made for a sender (mail_category_rules) is read in webmail.js.
 */
import { str } from './http.js';

export const CATEGORIES = /** @type {const} */ (['', 'promotions', 'social']);

/** Social networks and sharing sites, by the end of the sender's domain. */
const SOCIAL = ['facebook.com', 'facebookmail.com', 'instagram.com', 'threads.net', 'linkedin.com', 'twitter.com', 'x.com', 'tiktok.com', 'youtube.com', 'pinterest.com', 'snapchat.com', 'reddit.com', 'redditmail.com', 'tumblr.com', 'discord.com', 'discordapp.com', 'quora.com', 'telegram.org', 'whatsapp.com', 'vimeo.com', 'behance.net', 'dribbble.com', 'twitch.tv', 'meetup.com', 'nextdoor.com', 'medium.com', 'soundcloud.com'];

/** Orders, payments, codes and appointments are read at once: they stay in Primary, even from a shop or a social network. */
const IMPORTANT =
  /\b(invoice|receipt|payment|order (#|no|confirm)|your order|shipp(ed|ing)|deliver(y|ed)|refund|booking|reservation|appointment|password|passcode|verif(y|ication)|security (alert|code)|sign[- ]in|log[- ]?in|(code|otp)\b.{0,20}\d{4}|\d{4,8} is your|domain renewal|expires?|suspended)\b|facture|reçu|paiement|commande|livraison|expédi|rembours|réservation|rendez-vous|mot de passe|vérifi|sécurité|connexion|code de|فاتورة|إيصال|دفع|طلبك|توصيل|حجز|موعد|كلمة المرور|رمز|تحقق|أمان/i;

const UNSUBSCRIBE = /unsubscribe|opt[- ]?out|email preferences|manage (your )?(email |notification )?(preferences|subscriptions?)|se désabonner|désabonne|désinscri|désinscription|gérer (vos|mes) (préférences|abonnements)|إلغاء الاشتراك|الغاء الاشتراك/i;

const web = (/** @type {string} */ s) => {
  try {
    const u = new URL(s.trim().replace(/&amp;/g, '&'));
    return (u.protocol === 'https:' || u.protocol === 'http:') && !u.username && !u.password && u.href.length <= 2000 ? u.href : '';
  } catch {
    return '';
  }
};

/**
 * How to leave the list a message was sent to: the List-Unsubscribe header (RFC 2369 and 8058), or else the link in the text.
 * `post`: the address accepts the "one click" request, sent by us without opening a page. Only for a signed message.
 * @param {{ html: string, text: string, listUnsubscribe?: string, listUnsubscribePost?: string, authResults?: string }} m
 * @returns {{ url: string, mail: string, post: boolean }}
 */
export function unsubscribeOf(m) {
  const header = str(m.listUnsubscribe);
  const parts = [...header.matchAll(/(https?:\/\/[^\s<>"]+|mailto:[^\s<>"]+)/gi)].map((x) => x[1].replace(/,$/, ''));
  let url = parts.map((p) => (/^http/i.test(p) ? web(p) : '')).find(Boolean) || '';
  const mail = (parts.find((p) => /^mailto:/i.test(p)) || '').slice(0, 500);
  const post = url.startsWith('https:') && /one-click/i.test(str(m.listUnsubscribePost)) && /\bdkim=pass\b/i.test(str(m.authResults));
  if (!url && !mail) {
    const html = m.html.slice(-300_000);
    // The last link that says so: it is in the footer.
    for (const a of html.matchAll(/<a\b([^>]{0,4000})>([\s\S]{0,600}?)<\/a>/gi)) {
      const href = /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(a[1]);
      if (href && (UNSUBSCRIBE.test(a[2].replace(/<[^>]+>/g, ' ')) || /unsubscri|optout|opt-out|desabonn|desinscri/i.test(href[1] ?? href[2]))) url = web(href[1] ?? href[2]) || url;
    }
    if (!url && !html) url = web(new RegExp(`(?:${UNSUBSCRIBE.source})[^\\n]{0,80}?\\s<?(https?://[^\\s<>]+)`, 'i').exec(m.text.slice(-20_000))?.at(-1) || '');
  }
  return { url, mail, post };
}

/**
 * @param {{ from: string, subject: string, inReplyTo?: string, precedence?: string, listed: boolean }} m listed: it has a way to unsubscribe
 * @returns {'' | 'promotions' | 'social'}
 */
export function categoryOf(m) {
  const domain = m.from.toLowerCase().split('@')[1] || '';
  if (!domain || domain === 'psiprod.com' || m.inReplyTo || IMPORTANT.test(m.subject)) return '';
  if (SOCIAL.some((d) => domain === d || domain.endsWith(`.${d}`))) return 'social';
  return m.listed || /\b(bulk|list)\b/i.test(str(m.precedence)) ? 'promotions' : '';
}
