// @ts-check
/**
 * E-mails of the offers module (welcome code, promotions, referral rewards, online bookings) in EN / FR / AR.
 * Sent through Resend, or through SMTP when only that is configured (same rule as the calendar).
 */
import { one, settingsAll } from './db.js';
import { escapeHtml, isEmail, str } from './http.js';
import { mailConfigured, sendMail } from './mail.js';

/** @typedef {{ to: string, subject: string, text: string, html: string, unsubscribe?: string }} Mail */

const resendKey = () => (process.env.RESEND_API_KEY || '').trim();
export const promoMailReady = () => !!resendKey() || mailConfigured();

/** Sender: the public contact address when it is on the agency's domain, else the first administrator mailbox. */
export async function promoSender() {
  const settings = await settingsAll();
  const name = str(settings.site_name) || 'PSIPROD';
  const contact = str(settings.contact_email).trim().toLowerCase();
  if (isEmail(contact) && contact.endsWith('@psiprod.com')) return { email: contact, name };
  const box = await one(`SELECT email FROM mail_accounts WHERE is_active AND role = 'admin' ORDER BY id LIMIT 1`);
  return { email: str(box?.email) || contact, name };
}

/**
 * Sends each message to its own recipient (nobody sees the others). Never throws.
 * @param {Mail[]} mails at most 100
 * @returns {Promise<boolean[]>} sent or not, in the same order
 */
export async function deliverAll(mails) {
  const from = await promoSender();
  const headers = (/** @type {Mail} */ m) => (m.unsubscribe ? { 'List-Unsubscribe': `<${m.unsubscribe}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } : undefined);
  const key = resendKey();
  try {
    if (key) {
      const r = await fetch('https://api.resend.com/emails/batch', {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(mails.map((m) => ({ from: `${from.name.replace(/["<>\\\r\n,;]/g, '')} <${from.email}>`, to: [m.to], subject: m.subject, text: m.text, html: m.html, headers: headers(m) }))),
        signal: AbortSignal.timeout(20_000),
      });
      if (!r.ok) console.error('PSIPROD offer mail failed:', r.status, (await r.text().catch(() => '')).slice(0, 300));
      return mails.map(() => r.ok);
    }
    if (!mailConfigured()) return mails.map(() => false);
    return await Promise.all(
      mails.map((m) =>
        sendMail({ to: m.to, subject: m.subject, text: m.text, html: m.html, replyTo: from.email, headers: headers(m) }).then(
          () => true,
          (e) => {
            console.error('PSIPROD offer mail failed:', e?.message);
            return false;
          },
        ),
      ),
    );
  } catch (e) {
    console.error('PSIPROD offer mail failed:', /** @type {Error} */ (e)?.message);
    return mails.map(() => false);
  }
}

/* ------------------------------------------------------------ templates */

const T = {
  en: {
    hello: 'Hello {name},', helloAnon: 'Hello,', code: 'Your code', book: 'Book a service', until: 'Valid until {date}, for one booking.', min: 'For bookings of {min} or more.',
    unsub: 'You receive this e-mail because you agreed to hear from PSIPROD.', unsubLink: 'Unsubscribe',
    welcome: 'Welcome to PSIPROD: {off} off your first service', welcomeText: 'Thank you for signing up. Here is your welcome discount of {off}. Enter this code when you book a service on our website.',
    reward: 'Thank you! {off} off your next service', rewardText: '{friend} booked a service with your link. To thank you, here is a discount of {off} on your next service.',
    order: 'We received your booking: {service}', orderText: 'Thank you for your booking. Our team will contact you shortly to confirm the details.', service: 'Service', price: 'Price', discount: 'Discount', total: 'Total', quote: 'On quote', date: 'Preferred date', number: 'Booking',
  },
  fr: {
    hello: 'Bonjour {name},', helloAnon: 'Bonjour,', code: 'Votre code', book: 'Réserver un service', until: 'Valable jusqu’au {date}, pour une réservation.', min: 'Pour les réservations à partir de {min}.',
    unsub: 'Vous recevez cet e-mail car vous avez accepté de recevoir les nouvelles de PSIPROD.', unsubLink: 'Se désabonner',
    welcome: 'Bienvenue chez PSIPROD : {off} de réduction sur votre premier service', welcomeText: 'Merci pour votre inscription. Voici votre réduction de bienvenue de {off}. Saisissez ce code lorsque vous réservez un service sur notre site.',
    reward: 'Merci ! {off} de réduction sur votre prochain service', rewardText: '{friend} a réservé un service grâce à votre lien. Pour vous remercier, voici une réduction de {off} sur votre prochain service.',
    order: 'Nous avons bien reçu votre réservation : {service}', orderText: 'Merci pour votre réservation. Notre équipe vous contactera rapidement pour confirmer les détails.', service: 'Service', price: 'Prix', discount: 'Réduction', total: 'Total', quote: 'Sur devis', date: 'Date souhaitée', number: 'Réservation',
  },
  ar: {
    hello: 'مرحباً {name}،', helloAnon: 'مرحباً،', code: 'الرمز الخاص بك', book: 'احجز خدمة', until: 'صالح حتى {date}، لحجز واحد.', min: 'للحجوزات ابتداءً من {min}.',
    unsub: 'تصلك هذه الرسالة لأنك وافقت على تلقي أخبار PSIPROD.', unsubLink: 'إلغاء الاشتراك',
    welcome: 'مرحباً بك في PSIPROD: خصم {off} على خدمتك الأولى', welcomeText: 'شكراً لتسجيلك. إليك خصم الترحيب بقيمة {off}. أدخل هذا الرمز عند حجز خدمة على موقعنا.',
    reward: 'شكراً لك! خصم {off} على خدمتك القادمة', rewardText: 'قام {friend} بحجز خدمة عبر رابطك. لنشكرك، إليك خصم {off} على خدمتك القادمة.',
    order: 'لقد توصلنا بحجزك: {service}', orderText: 'شكراً لحجزك. سيتصل بك فريقنا قريباً لتأكيد التفاصيل.', service: 'الخدمة', price: 'السعر', discount: 'الخصم', total: 'المجموع', quote: 'حسب عرض السعر', date: 'التاريخ المفضل', number: 'الحجز',
  },
};
const LOCALES = /** @type {Record<string, string>} */ ({ en: 'en-GB', fr: 'fr-FR', ar: 'ar-MA' });
const texts = (/** @type {string} */ lang) => T[/** @type {'fr'} */ (lang)] || T.fr;
export const fill = (/** @type {string} */ s, /** @type {Record<string, string>} */ v) => s.replace(/\{(\w+)\}/g, (m, k) => v[k] ?? m);

export const moneyText = (/** @type {number} */ n, /** @type {string} */ lang) => `${new Intl.NumberFormat(LOCALES[lang] || 'fr-FR', { maximumFractionDigits: 2, numberingSystem: 'latn' }).format(n)} MAD`;
export const offText = (/** @type {string} */ type, /** @type {number} */ value, /** @type {string} */ lang) => (type === 'percent' ? `${value}%` : moneyText(value, lang));
const dateText = (/** @type {string} */ d, /** @type {string} */ lang) => new Intl.DateTimeFormat(LOCALES[lang] || 'fr-FR', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric', numberingSystem: 'latn' }).format(new Date(`${d}T00:00:00Z`));

/**
 * One layout for every e-mail.
 * @param {{ lang: string, name?: string, to: string, subject: string, body: string, code?: string, notes?: string[], facts?: Array<[string, string]>, link?: string, unsubscribe?: string }} m
 * @returns {Mail}
 */
function layout(m) {
  const t = texts(m.lang);
  const hello = m.name ? fill(t.hello, { name: m.name }) : t.helloAnon;
  const notes = (m.notes || []).filter(Boolean);
  const text = [
    hello, '', m.body,
    ...(m.facts?.length ? ['', ...m.facts.map(([k, v]) => `${k}: ${v}`)] : []),
    ...(m.code ? ['', `${t.code}: ${m.code}`, ...notes] : []),
    ...(m.link ? ['', `${t.book}: ${m.link}`] : []),
    ...(m.unsubscribe ? ['', '--', `${t.unsub} ${t.unsubLink}: ${m.unsubscribe}`] : []),
  ].join('\n');
  const p = 'margin:0 0 16px;font-size:15px;line-height:1.6;white-space:pre-line';
  const html = `<!doctype html><html lang="${m.lang}" dir="${m.lang === 'ar' ? 'rtl' : 'ltr'}"><body style="margin:0;background:#f4f4f5;padding:24px 12px;font-family:'IBM Plex Sans',Segoe UI,Helvetica,Arial,sans-serif;color:#17181b">
<div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:14px;padding:28px;border-top:4px solid #ed2123">
<p style="margin:0 0 22px;font-weight:700;letter-spacing:.02em">PSIPROD</p>
<p style="${p}">${escapeHtml(hello)}</p><p style="${p}">${escapeHtml(m.body)}</p>
${m.facts?.length ? `<table role="presentation" style="border-collapse:collapse;font-size:14px;line-height:1.5;margin:0 0 18px">${m.facts.map(([k, v]) => `<tr><td style="padding:3px 0;padding-inline-end:18px;color:#74747c">${escapeHtml(k)}</td><td style="padding:3px 0;font-weight:600">${escapeHtml(v)}</td></tr>`).join('')}</table>` : ''}
${m.code ? `<div style="margin:6px 0 18px;padding:18px;border:2px dashed #ed2123;border-radius:12px;text-align:center"><div style="font-size:12px;color:#74747c">${escapeHtml(t.code)}</div><div dir="ltr" style="margin-top:4px;font-size:24px;font-weight:700;letter-spacing:.08em">${escapeHtml(m.code)}</div>${notes.map((n) => `<div style="margin-top:6px;font-size:12px;color:#74747c">${escapeHtml(n)}</div>`).join('')}</div>` : ''}
${m.link ? `<p style="margin:0"><a href="${escapeHtml(m.link)}" style="display:inline-block;padding:12px 22px;border-radius:999px;background:#ed2123;color:#ffffff;font-weight:600;text-decoration:none">${escapeHtml(t.book)}</a></p>` : ''}
${m.unsubscribe ? `<p style="margin:26px 0 0;padding-top:16px;border-top:1px solid #ececef;font-size:12px;line-height:1.5;color:#74747c">${escapeHtml(t.unsub)} <a href="${escapeHtml(m.unsubscribe)}" style="color:#74747c">${escapeHtml(t.unsubLink)}</a></p>` : ''}
</div></body></html>`;
  return { to: m.to, subject: m.subject.replace(/[\r\n]+/g, ' ').slice(0, 240), text, html, unsubscribe: m.unsubscribe };
}

/** @param {any} coupon @param {string} lang */
const couponNotes = (coupon, lang) => {
  const t = texts(lang);
  return [coupon.expires_on ? fill(t.until, { date: dateText(str(coupon.expires_on), lang) }) : '', coupon.min_order > 0 ? fill(t.min, { min: moneyText(coupon.min_order, lang) }) : ''];
};
const orderLink = (/** @type {string} */ origin, /** @type {string} */ lang, code = '') => `${origin}/${lang}/order${code ? `?coupon=${encodeURIComponent(code)}` : ''}`;

/** @param {{ origin: string, lead: any, coupon: any }} o */
export function welcomeMail({ origin, lead, coupon }) {
  const t = texts(lead.lang);
  const off = offText(coupon.discount_type, coupon.discount_value, lead.lang);
  return layout({ lang: lead.lang, name: lead.name, to: lead.email, subject: fill(t.welcome, { off }), body: fill(t.welcomeText, { off }), code: coupon.code, notes: couponNotes(coupon, lead.lang), link: orderLink(origin, lead.lang, coupon.code) });
}

/** @param {{ origin: string, referrer: any, friend: string, coupon: any }} o */
export function rewardMail({ origin, referrer, friend, coupon }) {
  const t = texts(referrer.lang);
  const off = offText(coupon.discount_type, coupon.discount_value, referrer.lang);
  return layout({ lang: referrer.lang, name: referrer.name, to: referrer.email, subject: fill(t.reward, { off }), body: fill(t.rewardText, { off, friend }), code: coupon.code, notes: couponNotes(coupon, referrer.lang), link: orderLink(origin, referrer.lang, coupon.code) });
}

/** Promotion written in the admin; {name} and {email} are replaced. @param {{ origin: string, lead: any, subject: string, body: string, coupon?: any }} o */
export function promoMail({ origin, lead, subject, body, coupon }) {
  const vars = { name: lead.name, email: lead.email };
  return layout({
    lang: lead.lang, name: lead.name, to: lead.email, subject: fill(subject, vars).replace(/\s+([,!?.])/g, '$1').trim(), body: fill(body, vars),
    code: coupon?.code, notes: coupon ? couponNotes(coupon, lead.lang) : [], link: orderLink(origin, lead.lang, coupon?.code), unsubscribe: `${origin}/api/unsubscribe/${lead.token}`,
  });
}

/** @param {any} order @param {string} lang @returns {Array<[string, string]>} */
function orderFacts(order, lang) {
  const t = texts(lang);
  /** @type {Array<[string, string]>} */
  const facts = [[t.number, `#${order.id}`], [t.service, order.service_title]];
  if (order.preferred_date) facts.push([t.date, dateText(str(order.preferred_date), lang)]);
  facts.push([t.price, order.subtotal === null ? t.quote : moneyText(order.subtotal, lang)]);
  if (order.discount_source) facts.push([t.discount, order.subtotal === null ? offText(order.discount_type, order.discount_value, lang) : `− ${moneyText(order.discount, lang)}`]);
  if (order.total !== null) facts.push([t.total, moneyText(order.total, lang)]);
  return facts;
}

/** Confirmation to the customer. @param {any} order */
export function orderMail(order) {
  const t = texts(order.lang);
  return layout({ lang: order.lang, name: order.name, to: order.email, subject: fill(t.order, { service: order.service_title }), body: t.orderText, facts: orderFacts(order, order.lang) });
}

/** Notice to the team, in French like the rest of the admin. @param {any} order @param {string} to @param {string} origin */
export function orderNotice(order, to, origin) {
  const m = layout({
    lang: 'fr', to, subject: `Nouvelle réservation : ${order.service_title} (${order.name})`, body: `${order.name} a réservé un service sur le site.${order.message ? `\n\n${order.message}` : ''}`,
    facts: [...orderFacts(order, 'fr'), ['E-mail', order.email], ['Téléphone', order.phone], ['Société', order.company], ['Offre', order.discount_source === 'referral' ? 'Parrainage' : order.coupon_code], ['Admin', `${origin}/admin/orders?id=${order.id}`]].filter(([, v]) => v).map(([k, v]) => /** @type {[string, string]} */ ([k, v])),
  });
  return m;
}
