// @ts-check
/**
 * E-mails of the offers module (welcome code, promotions, referral rewards, online bookings) in EN / FR / AR.
 * Sent through Resend, or through SMTP when only that is configured (same rule as the calendar).
 */
import { one, query, settingsAll } from './db.js';
import { escapeHtml, isEmail, str } from './http.js';
import { bizSettings } from './business.js';
import { DEFAULT_AVAILABILITY } from './calendar-booking.js';
import { teamCalendar } from './calendar-store.js';
import { mailConfigured, sendMail } from './mail.js';

/** @typedef {{ to: string, subject: string, text: string, html: string, lang?: string, unsubscribe?: string, attachment?: { filename: string, content: Buffer } }} Mail */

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
  mails = await signed(mails);
  const headers = (/** @type {Mail} */ m) => (m.unsubscribe ? { 'List-Unsubscribe': `<${m.unsubscribe}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } : undefined);
  const key = resendKey();
  const resend = async (/** @type {string} */ path, /** @type {unknown} */ body) => {
    const r = await fetch(`https://api.resend.com/${path}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(20_000),
    }).catch((e) => new Response(String(e?.message), { status: 599 }));
    if (!r.ok) console.error('PSIPROD offer mail failed:', r.status, (await r.text().catch(() => '')).slice(0, 300));
    return r.ok;
  };
  const message = (/** @type {Mail} */ m) => ({ from: `${from.name.replace(/["<>\\\r\n,;]/g, '')} <${from.email}>`, to: [m.to], subject: m.subject, text: m.text, html: m.html, headers: headers(m) });
  try {
    if (key) {
      // The batch call takes no attachments: those messages are sent one by one.
      const plain = mails.filter((m) => !m.attachment);
      const [batch, ...single] = await Promise.all([
        plain.length ? resend('emails/batch', plain.map(message)) : true,
        ...mails.filter((m) => m.attachment).map((m) => resend('emails', { ...message(m), attachments: [{ filename: m.attachment?.filename, content: m.attachment?.content.toString('base64') }] })),
      ]);
      return mails.map((m) => (m.attachment ? !!single.shift() : batch));
    }
    if (!mailConfigured()) return mails.map(() => false);
    return await Promise.all(
      mails.map((m) =>
        sendMail({ to: m.to, subject: m.subject, text: m.text, html: m.html, replyTo: from.email, headers: headers(m), attachments: m.attachment ? [{ ...m.attachment, contentType: 'application/pdf' }] : undefined }).then(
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

/* ------------------------------------------------------------ company details */

/** Pictures and links in an e-mail need a public address. */
const SITE = 'https://psiprod.com';
const PICTURES = `${SITE}/media/brand/email`;
const SOCIALS = { instagram: 'Instagram', facebook: 'Facebook', linkedin: 'LinkedIn', tiktok: 'TikTok', youtube: 'YouTube', x: 'X', pinterest: 'Pinterest' };
/** Where layout() leaves room for the company details. */
const FOOTER = '<!--company-->';

/** Adds the company details of the website settings to the foot of each message. @param {Mail[]} mails */
async function signed(mails) {
  const [settings, biz] = await Promise.all([settingsAll(), bizSettings()]);
  const email = str(settings.contact_email).trim();
  const phones = (Array.isArray(settings.phones) ? settings.phones : []).map((p) => str(p).trim()).filter(Boolean);
  const whatsapp = str(settings.whatsapp).replace(/\D/g, '');
  const socials = Object.entries(SOCIALS).filter(([k]) => /^https:\/\//.test(str(settings.socials?.[k])));
  const legal = [str(biz.company.name), biz.legal.ice && `ICE ${biz.legal.ice}`, biz.legal.rc && `RC ${biz.legal.rc}`].filter(Boolean).join(' · ');
  const a = (/** @type {string} */ href, /** @type {string} */ label) => `<a href="${escapeHtml(href)}" style="color:#17181b;text-decoration:none"><span dir="ltr">${escapeHtml(label)}</span></a>`;
  return mails.map((m) => {
    if (!m.html.includes(FOOTER)) return m;
    const address = str(settings.address?.[m.lang || 'fr'] || settings.address?.fr).trim();
    const lines = [
      address && `<a href="https://www.google.com/maps/search/?api=1&amp;query=${encodeURIComponent(`PSIPROD, ${str(settings.map_query) || address}`)}" style="color:#17181b;text-decoration:none">${escapeHtml(address)}</a>`,
      phones.map((p) => a(`tel:${p.replace(/\(0\)/g, '').replace(/[^\d+]/g, '')}`, p)).join(' &nbsp;·&nbsp; '),
      [whatsapp && a(`https://wa.me/${whatsapp}`, 'WhatsApp'), email && a(`mailto:${email}`, email)].filter(Boolean).join(' &nbsp;·&nbsp; '),
      a(SITE, 'psiprod.com'),
    ].filter(Boolean);
    const icons = socials.map(([k, label]) => `<a href="${escapeHtml(str(settings.socials[k]))}" style="display:inline-block;margin:0 4px;text-decoration:none"><img src="${PICTURES}/${k}.png" width="32" height="32" alt="${label}" style="display:block;border:0;width:32px;height:32px"></a>`).join('');
    const html = `<div style="padding:22px 28px 26px;border-top:1px solid #ececef;text-align:center;font-size:13px;line-height:1.5;color:#17181b">${icons ? `<div style="margin:0 0 14px">${icons}</div>` : ''}${lines.map((l) => `<div style="margin:0 0 6px">${l}</div>`).join('')}${legal ? `<div style="margin:12px 0 0;font-size:11px;color:#74747c">${escapeHtml(legal)}</div>` : ''}</div>`;
    const text = ['', '--', legal, address, phones.join(' / '), [email, SITE].filter(Boolean).join(' / '), ...socials.map(([k, label]) => `${label}: ${settings.socials[k]}`)].filter((l, i) => l || !i).join('\n');
    return { ...m, html: m.html.replace(FOOTER, () => html), text: `${m.text}\n${text}` };
  });
}

/* ------------------------------------------------------------ templates */

const T = {
  en: {
    hello: 'Hello {name},', helloAnon: 'Hello,', code: 'Your code', book: 'Book a service', until: 'Valid until {date}, for one booking.', min: 'For bookings of {min} or more.',
    unsub: 'You receive this e-mail because you agreed to hear from PSIPROD.', unsubLink: 'Unsubscribe',
    welcome: 'Welcome to PSIPROD: {off} off your first service', welcomeText: 'Thank you for signing up. Here is your welcome discount of {off}. Enter this code when you book a service on our website.',
    reward: 'Thank you! {off} off your next service', rewardText: '{friend} booked a service with your link. To thank you, here is a discount of {off} on your next service.',
    order: 'We received your booking: {service}', orderText: 'Thank you for your booking. Our team will contact you shortly to confirm the details.', service: 'Service', price: 'Price', discount: 'Discount', total: 'Total', quote: 'On quote', date: 'Preferred date', number: 'Booking',
    quoted: 'Your quote {number}: {service}', quotedText: 'Thank you for your booking. Your quote is ready and attached to this e-mail as a PDF. To go ahead, sign it and send it back to us, or talk to our sales team.', quotedLinkText: 'Thank you for your booking. Your quote is ready: open it with the first button below. To go ahead, sign it and send it back to us, or talk to our sales team.',
    quoteNo: 'Quote', beforeTax: 'Total before VAT', vat: 'VAT', totalVat: 'Total incl. VAT', validity: 'Valid until', seeQuote: 'View my quote', meet: 'Book a meeting', whatsapp: 'Talk to us on WhatsApp', waText: 'Hello, I received the quote {number} ({service}) and I would like to talk about it.', waOrder: 'Hello, I booked the service "{service}" (booking no. {number}) and I would like to talk about it.',
    later: 'Thank you for your booking. The price of this service depends on your project: our team prepares your quote and sends it to you by e-mail, with your discount of {off} applied. To go faster, talk to our sales team.',
  },
  fr: {
    hello: 'Bonjour {name},', helloAnon: 'Bonjour,', code: 'Votre code', book: 'Réserver un service', until: 'Valable jusqu’au {date}, pour une réservation.', min: 'Pour les réservations à partir de {min}.',
    unsub: 'Vous recevez cet e-mail car vous avez accepté de recevoir les nouvelles de PSIPROD.', unsubLink: 'Se désabonner',
    welcome: 'Bienvenue chez PSIPROD : {off} de réduction sur votre premier service', welcomeText: 'Merci pour votre inscription. Voici votre réduction de bienvenue de {off}. Saisissez ce code lorsque vous réservez un service sur notre site.',
    reward: 'Merci ! {off} de réduction sur votre prochain service', rewardText: '{friend} a réservé un service grâce à votre lien. Pour vous remercier, voici une réduction de {off} sur votre prochain service.',
    order: 'Nous avons bien reçu votre réservation : {service}', orderText: 'Merci pour votre réservation. Notre équipe vous contactera rapidement pour confirmer les détails.', service: 'Service', price: 'Prix', discount: 'Réduction', total: 'Total', quote: 'Sur devis', date: 'Date souhaitée', number: 'Réservation',
    quoted: 'Votre devis {number} : {service}', quotedText: 'Merci pour votre réservation. Votre devis est prêt : il est joint à cet e-mail en PDF. Pour lancer le projet, renvoyez-le-nous signé, ou parlez-en avec notre commercial.', quotedLinkText: 'Merci pour votre réservation. Votre devis est prêt : ouvrez-le avec le premier bouton ci-dessous. Pour lancer le projet, renvoyez-le-nous signé, ou parlez-en avec notre commercial.',
    quoteNo: 'Devis', beforeTax: 'Total HT', vat: 'TVA', totalVat: 'Total TTC', validity: 'Valable jusqu’au', seeQuote: 'Voir mon devis', meet: 'Prendre rendez-vous', whatsapp: 'Parler à notre commercial sur WhatsApp', waText: 'Bonjour, j’ai reçu le devis {number} ({service}) et je souhaite en parler.', waOrder: 'Bonjour, j’ai réservé le service « {service} » (réservation n° {number}) et je souhaite en parler.',
    later: 'Merci pour votre réservation. Le prix de ce service dépend de votre projet : notre équipe prépare votre devis et vous l’envoie par e-mail, avec votre réduction de {off} déduite. Pour aller plus vite, parlez avec notre commercial.',
  },
  ar: {
    hello: 'مرحباً {name}،', helloAnon: 'مرحباً،', code: 'الرمز الخاص بك', book: 'احجز خدمة', until: 'صالح حتى {date}، لحجز واحد.', min: 'للحجوزات ابتداءً من {min}.',
    unsub: 'تصلك هذه الرسالة لأنك وافقت على تلقي أخبار PSIPROD.', unsubLink: 'إلغاء الاشتراك',
    welcome: 'مرحباً بك في PSIPROD: خصم {off} على خدمتك الأولى', welcomeText: 'شكراً لتسجيلك. إليك خصم الترحيب بقيمة {off}. أدخل هذا الرمز عند حجز خدمة على موقعنا.',
    reward: 'شكراً لك! خصم {off} على خدمتك القادمة', rewardText: 'قام {friend} بحجز خدمة عبر رابطك. لنشكرك، إليك خصم {off} على خدمتك القادمة.',
    order: 'لقد توصلنا بحجزك: {service}', orderText: 'شكراً لحجزك. سيتصل بك فريقنا قريباً لتأكيد التفاصيل.', service: 'الخدمة', price: 'السعر', discount: 'الخصم', total: 'المجموع', quote: 'حسب عرض السعر', date: 'التاريخ المفضل', number: 'الحجز',
    quoted: 'عرض السعر {number}: {service}', quotedText: 'شكراً لحجزك. عرض السعر جاهز ومرفق بهذه الرسالة بصيغة PDF. للانطلاق في المشروع، أعد إرساله إلينا موقعاً أو تحدث مع فريقنا التجاري.', quotedLinkText: 'شكراً لحجزك. عرض السعر جاهز: افتحه بالزر الأول أسفله. للانطلاق في المشروع، أعد إرساله إلينا موقعاً أو تحدث مع فريقنا التجاري.',
    quoteNo: 'عرض السعر', beforeTax: 'المجموع دون الضريبة', vat: 'الضريبة على القيمة المضافة', totalVat: 'المجموع مع الضريبة', validity: 'صالح حتى', seeQuote: 'الاطلاع على عرض السعر', meet: 'حجز موعد', whatsapp: 'تحدث مع فريقنا التجاري عبر واتساب', waText: 'مرحباً، توصلت بعرض السعر {number} ({service}) وأود التحدث بشأنه.', waOrder: 'مرحباً، حجزت خدمة «{service}» (الحجز رقم {number}) وأود التحدث بشأنها.',
    later: 'شكراً لحجزك. يتوقف سعر هذه الخدمة على مشروعك: يُعد فريقنا عرض السعر ويرسله إليك عبر البريد الإلكتروني مع احتساب خصم {off}. لتسريع الأمر، تحدث مع فريقنا التجاري.',
  },
};
const LOCALES = /** @type {Record<string, string>} */ ({ en: 'en-GB', fr: 'fr-FR', ar: 'ar-MA' });
const texts = (/** @type {string} */ lang) => T[/** @type {'fr'} */ (lang)] || T.fr;
export const fill = (/** @type {string} */ s, /** @type {Record<string, string>} */ v) => s.replace(/\{(\w+)\}/g, (m, k) => v[k] ?? m);

export const moneyText = (/** @type {number} */ n, /** @type {string} */ lang) => `${new Intl.NumberFormat(LOCALES[lang] || 'fr-FR', { maximumFractionDigits: 2, numberingSystem: 'latn' }).format(n)} MAD`;
export const offText = (/** @type {string} */ type, /** @type {number} */ value, /** @type {string} */ lang) => (type === 'percent' ? `${value}%` : moneyText(value, lang));
const dateText = (/** @type {string} */ d, /** @type {string} */ lang) => new Intl.DateTimeFormat(LOCALES[lang] || 'fr-FR', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric', numberingSystem: 'latn' }).format(new Date(`${d}T00:00:00Z`));

/**
 * One layout for every e-mail. The header is a picture, because mail programs recolour text and backgrounds in dark mode;
 * deliverAll() fills in the company details at the foot.
 * @param {{ lang: string, name?: string, to: string, subject: string, body: string, code?: string, notes?: string[], facts?: Array<[string, string]>, link?: string, buttons?: Array<{ label: string, href: string, color: string }>, unsubscribe?: string }} m
 * @returns {Mail}
 */
export function layout(m) {
  const t = texts(m.lang);
  const hello = m.name ? fill(t.hello, { name: m.name }) : t.helloAnon;
  const notes = (m.notes || []).filter(Boolean);
  const text = [
    hello, '', m.body,
    ...(m.facts?.length ? ['', ...m.facts.map(([k, v]) => `${k}: ${v}`)] : []),
    ...(m.code ? ['', `${t.code}: ${m.code}`, ...notes] : []),
    ...(m.link ? ['', `${t.book}: ${m.link}`] : []),
    ...(m.buttons || []).flatMap((b) => ['', `${b.label}: ${b.href}`]),
    ...(m.unsubscribe ? ['', '--', `${t.unsub} ${t.unsubLink}: ${m.unsubscribe}`] : []),
  ].join('\n');
  const p = 'margin:0 0 16px;font-size:15px;line-height:1.6;white-space:pre-line';
  const html = `<!doctype html><html lang="${m.lang}" dir="${m.lang === 'ar' ? 'rtl' : 'ltr'}"><body style="margin:0;background:#f4f4f5;padding:24px 12px;font-family:'IBM Plex Sans',Segoe UI,Helvetica,Arial,sans-serif;color:#17181b">
<div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:14px;overflow:hidden">
<a href="${SITE}/${m.lang}" style="display:block;background:#0b0b0c;color:#ffffff;font-size:22px;font-weight:700;text-decoration:none"><img src="${PICTURES}/header.jpg" width="560" alt="PSIPROD" style="display:block;width:100%;height:auto;border:0"></a>
<div style="padding:28px">
<p style="${p}">${escapeHtml(hello)}</p><p style="${p}">${escapeHtml(m.body)}</p>
${m.facts?.length ? `<table role="presentation" style="border-collapse:collapse;font-size:14px;line-height:1.5;margin:0 0 18px">${m.facts.map(([k, v]) => `<tr><td style="padding:3px 0;padding-inline-end:18px;color:#74747c">${escapeHtml(k)}</td><td style="padding:3px 0;font-weight:600">${escapeHtml(v)}</td></tr>`).join('')}</table>` : ''}
${m.code ? `<div style="margin:6px 0 18px;padding:18px;border:2px dashed #ed2123;border-radius:12px;text-align:center"><div style="font-size:12px;color:#74747c">${escapeHtml(t.code)}</div><div dir="ltr" style="margin-top:4px;font-size:24px;font-weight:700;letter-spacing:.08em">${escapeHtml(m.code)}</div>${notes.map((n) => `<div style="margin-top:6px;font-size:12px;color:#74747c">${escapeHtml(n)}</div>`).join('')}</div>` : ''}
${m.link ? `<p style="margin:0"><a href="${escapeHtml(m.link)}" style="display:inline-block;padding:12px 22px;border-radius:999px;background:#ed2123;color:#ffffff;font-weight:600;text-decoration:none">${escapeHtml(t.book)}</a></p>` : ''}
${(m.buttons || []).map((b) => `<p style="margin:0 0 10px"><a href="${escapeHtml(b.href)}" style="display:block;padding:13px 22px;border-radius:999px;background:${b.color};color:#ffffff;font-weight:600;font-size:15px;text-align:center;text-decoration:none">${escapeHtml(b.label)}</a></p>`).join('')}
${m.unsubscribe ? `<p style="margin:26px 0 0;padding-top:16px;border-top:1px solid #ececef;font-size:12px;line-height:1.5;color:#74747c">${escapeHtml(t.unsub)} <a href="${escapeHtml(m.unsubscribe)}" style="color:#74747c">${escapeHtml(t.unsubLink)}</a></p>` : ''}
</div>
${FOOTER}
</div></body></html>`;
  return { to: m.to, subject: m.subject.replace(/[\r\n]+/g, ' ').slice(0, 240), text, html, lang: m.lang, unsubscribe: m.unsubscribe };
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

/**
 * Page where a client picks a time with the sales team: "rendez-vous" when it is open, else the oldest page of an
 * administrator mailbox. The first time, "rendez-vous" is created; it is edited like any other in the calendar (Booking links).
 */
async function meetingPath() {
  const open = () => one(`SELECT p.slug FROM cal_booking_pages p JOIN mail_accounts a ON a.id = p.account_id WHERE p.active AND a.is_active AND (a.role = 'admin' OR p.slug = 'rendez-vous') ORDER BY (p.slug = 'rendez-vous') DESC, p.id LIMIT 1`);
  let page = await open();
  if (!page) {
    const box = await one(`SELECT id FROM mail_accounts WHERE is_active AND role = 'admin' ORDER BY id LIMIT 1`);
    if (!box) return '';
    await query(
      `INSERT INTO cal_booking_pages (account_id, calendar_id, slug, title, duration, availability, skip_holidays) VALUES ($1, $2, 'rendez-vous', 'Rendez-vous PSIPROD', 30, $3, 'MA') ON CONFLICT (slug) DO NOTHING`,
      [box.id, (await teamCalendar()).id, JSON.stringify(DEFAULT_AVAILABILITY)],
    );
    page = await open();
  }
  return page ? `/book/${page.slug}` : '';
}

/** "Book a meeting" and "WhatsApp" buttons. The number is the WhatsApp number of the website settings. @param {string} lang @param {string} origin @param {string} message */
async function salesButtons(lang, origin, message) {
  const t = texts(lang);
  const settings = await settingsAll();
  const phone = str(settings.whatsapp).replace(/\D/g, '');
  const meeting = await meetingPath().catch((e) => (console.error('PSIPROD meeting page failed:', e?.message), ''));
  return [
    { label: t.meet, href: meeting ? `${origin}${meeting}?lang=${lang}` : `${origin}/${lang}/contact`, color: '#17181b' },
    ...(phone ? [{ label: t.whatsapp, href: `https://wa.me/${phone}?text=${encodeURIComponent(message)}`, color: '#128c4a' }] : []),
  ];
}

/** Confirmation to the customer. Someone with a discount and no price yet learns that the quote is on its way. @param {any} order @param {string} origin */
export async function orderMail(order, origin) {
  const t = texts(order.lang);
  const later = order.discount_source && order.subtotal === null;
  return layout({
    lang: order.lang, name: order.name, to: order.email, subject: fill(t.order, { service: order.service_title }), body: later ? fill(t.later, { off: offText(order.discount_type, order.discount_value, order.lang) }) : t.orderText, facts: orderFacts(order, order.lang),
    buttons: await salesButtons(order.lang, origin, fill(t.waOrder, { service: order.service_title, number: String(order.id) })),
  });
}

/**
 * The quote of a booking, in the client's language, with the PDF (in French, like every commercial document).
 * @param {{ order: any, doc: any, token: string, origin: string, pdf: Buffer | null }} q
 */
export async function quoteMail({ order, doc, token, origin, pdf }) {
  const { lang } = order;
  const t = texts(lang);
  const money = (/** @type {number} */ n) => moneyText(n, lang);
  const vars = { number: doc.number, service: order.service_title };
  /** @type {Array<[string, string]>} */
  const facts = [[t.quoteNo, doc.number], [t.service, order.service_title]];
  if (order.preferred_date) facts.push([t.date, dateText(str(order.preferred_date), lang)]);
  if (doc.discount_total > 0) facts.push([t.price, money(doc.subtotal)], [doc.discount_type === 'percent' && doc.discount_value > 0 ? `${t.discount} (${doc.discount_value}%)` : t.discount, `− ${money(doc.discount_total)}`]);
  facts.push([t.beforeTax, money(doc.total_ht)], [t.vat, money(doc.total_tax)], [t.totalVat, money(doc.total)]);
  if (doc.due_date) facts.push([t.validity, dateText(str(doc.due_date), lang)]);
  const mail = layout({
    lang, name: order.name, to: order.email, subject: fill(t.quoted, vars), body: pdf ? t.quotedText : t.quotedLinkText, facts,
    buttons: [{ label: t.seeQuote, href: `${origin}/doc/${token}`, color: '#ed2123' }, ...(await salesButtons(lang, origin, fill(t.waText, vars)))],
  });
  return { ...mail, attachment: pdf ? { filename: `${doc.number}.pdf`.replace(/[^\w.-]+/g, '_'), content: pdf } : undefined };
}

/** Notice to the team, in French like the rest of the admin. @param {any} order @param {string} to @param {string} origin @param {string} [quote] what happened to the quote */
export function orderNotice(order, to, origin, quote = '') {
  const m = layout({
    lang: 'fr', to, subject: `Nouvelle réservation : ${order.service_title} (${order.name})`, body: `${order.name} a réservé un service sur le site.${order.message ? `\n\n${order.message}` : ''}`,
    facts: [...orderFacts(order, 'fr'), ['E-mail', order.email], ['Téléphone', order.phone], ['Société', order.company], ['Offre', order.discount_source === 'referral' ? 'Parrainage' : order.coupon_code], ['Devis', quote], ['Admin', `${origin}/admin/orders?id=${order.id}`]].filter(([, v]) => v).map(([k, v]) => /** @type {[string, string]} */ ([k, v])),
  });
  return m;
}
