// @ts-check
/**
 * Public pages of the dynamic QR codes (/q/<code>): server-rendered, mobile-first HTML with inline CSS
 * (no SPA shell, no external font or script), in French / English / Arabic, plus the vCard (.vcf) and
 * calendar (.ics) downloads. Every value coming from the database goes through escapeHtml().
 */
import { escapeHtml } from './http.js';
import { vimeoId, youtubeId } from './video-url.js';

/** @typedef {'fr' | 'en' | 'ar'} PageLang */

const T = {
  fr: {
    notFoundTitle: 'QR code introuvable',
    notFoundText: "Ce QR code n'existe pas ou n'est plus disponible.",
    disabledTitle: 'QR code désactivé',
    disabledText: "Ce QR code a été désactivé par son propriétaire. Contactez l'organisateur si vous pensez qu'il s'agit d'une erreur.",
    expiredTitle: 'QR code expiré',
    expiredText: "La validité de ce QR code est terminée.",
    visit: 'Visiter psiprod.com',
    addContact: 'Ajouter aux contacts',
    call: 'Appeler',
    email: 'E-mail',
    whatsapp: 'WhatsApp',
    website: 'Site web',
    mobile: 'Mobile',
    phone: 'Téléphone',
    address: 'Adresse',
    directions: 'Itinéraire',
    tickets: 'Billetterie',
    addCalendar: 'Ajouter au calendrier',
    openGoogle: 'Ouvrir dans Google Maps',
    openWaze: 'Ouvrir dans Waze',
    openApple: 'Ouvrir dans Plans (Apple)',
    appStore: "Télécharger sur l'App Store",
    googlePlay: 'Disponible sur Google Play',
    sendEmail: 'Envoyer un e-mail',
    sendSms: 'Envoyer un SMS',
    callNow: 'Appeler maintenant',
    openWhatsapp: 'Ouvrir WhatsApp',
    download: 'Télécharger',
    open: 'Ouvrir',
    watch: 'Regarder la vidéo',
    prev: 'Précédente',
    next: 'Suivante',
    poweredBy: 'QR code par PSIPROD',
    from: 'Du',
    to: 'au',
    linkedin: 'LinkedIn',
    gallery: 'Galerie',
    when: 'Date',
    where: 'Lieu',
    organizer: 'Organisateur',
  },
  en: {
    notFoundTitle: 'QR code not found',
    notFoundText: 'This QR code does not exist or is no longer available.',
    disabledTitle: 'QR code disabled',
    disabledText: 'This QR code has been disabled by its owner. Contact the organiser if you think this is a mistake.',
    expiredTitle: 'QR code expired',
    expiredText: 'This QR code is no longer valid.',
    visit: 'Visit psiprod.com',
    addContact: 'Add to contacts',
    call: 'Call',
    email: 'Email',
    whatsapp: 'WhatsApp',
    website: 'Website',
    mobile: 'Mobile',
    phone: 'Phone',
    address: 'Address',
    directions: 'Directions',
    tickets: 'Tickets',
    addCalendar: 'Add to calendar',
    openGoogle: 'Open in Google Maps',
    openWaze: 'Open in Waze',
    openApple: 'Open in Apple Maps',
    appStore: 'Download on the App Store',
    googlePlay: 'Get it on Google Play',
    sendEmail: 'Send an email',
    sendSms: 'Send a text message',
    callNow: 'Call now',
    openWhatsapp: 'Open WhatsApp',
    download: 'Download',
    open: 'Open',
    watch: 'Watch the video',
    prev: 'Previous',
    next: 'Next',
    poweredBy: 'QR code by PSIPROD',
    from: 'From',
    to: 'to',
    linkedin: 'LinkedIn',
    gallery: 'Gallery',
    when: 'Date',
    where: 'Venue',
    organizer: 'Organiser',
  },
  ar: {
    notFoundTitle: 'رمز QR غير موجود',
    notFoundText: 'رمز QR هذا غير موجود أو لم يعد متاحا.',
    disabledTitle: 'رمز QR معطّل',
    disabledText: 'قام مالك رمز QR هذا بتعطيله. تواصل مع المنظم إذا كنت تعتقد أن هناك خطأ.',
    expiredTitle: 'انتهت صلاحية رمز QR',
    expiredText: 'لم يعد رمز QR هذا صالحا.',
    visit: 'زيارة psiprod.com',
    addContact: 'إضافة إلى جهات الاتصال',
    call: 'اتصال',
    email: 'البريد الإلكتروني',
    whatsapp: 'واتساب',
    website: 'الموقع الإلكتروني',
    mobile: 'الجوال',
    phone: 'الهاتف',
    address: 'العنوان',
    directions: 'الاتجاهات',
    tickets: 'التذاكر',
    addCalendar: 'إضافة إلى التقويم',
    openGoogle: 'فتح في خرائط Google',
    openWaze: 'فتح في Waze',
    openApple: 'فتح في خرائط Apple',
    appStore: 'التنزيل من App Store',
    googlePlay: 'متوفر على Google Play',
    sendEmail: 'إرسال بريد إلكتروني',
    sendSms: 'إرسال رسالة نصية',
    callNow: 'اتصل الآن',
    openWhatsapp: 'فتح واتساب',
    download: 'تنزيل',
    open: 'فتح',
    watch: 'مشاهدة الفيديو',
    prev: 'السابق',
    next: 'التالي',
    poweredBy: 'رمز QR من PSIPROD',
    from: 'من',
    to: 'إلى',
    linkedin: 'لينكدإن',
    gallery: 'معرض الصور',
    when: 'التاريخ',
    where: 'المكان',
    organizer: 'المنظم',
  },
};

/** @param {PageLang} lang @param {keyof typeof T.fr} key */
export const t = (lang, key) => T[lang][key] || T.fr[key];

const LOCALE = { fr: 'fr-FR', en: 'en-GB', ar: 'ar-MA' };

/* ------------------------------------------------------------ small helpers */

const e = escapeHtml;
/** Text with line breaks kept (escaped). @param {unknown} s */
const multiline = (s) => e(s).replace(/\r?\n/g, '<br>');
/** Absolute URL for a media path ("/uploads/…") or an http(s) URL. @param {string} origin @param {unknown} p */
export const abs = (origin, p) => {
  const s = String(p || '');
  if (!s) return '';
  return s.startsWith('/') && !s.startsWith('//') ? origin + s : s;
};
const digits = (/** @type {unknown} */ s) => String(s || '').replace(/[^\d+]/g, '');
const waLink = (/** @type {unknown} */ phone, /** @type {unknown} */ text) => `https://wa.me/${digits(phone).replace(/^\+/, '')}${text ? `?text=${encodeURIComponent(String(text))}` : ''}`;
const telLink = (/** @type {unknown} */ phone) => `tel:${digits(phone)}`;
const hex = (/** @type {unknown} */ v, /** @type {string} */ d) => (/^#[0-9a-f]{6}$/i.test(String(v || '')) ? String(v) : d);

/** Icons (24×24, stroke). */
const ICONS = {
  phone: 'M5 4h3.5l1.5 4.5-2.2 1.3a11 11 0 0 0 6.4 6.4l1.3-2.2L20 15.5V19a1.5 1.5 0 0 1-1.6 1.5A16.5 16.5 0 0 1 3.5 5.6 1.5 1.5 0 0 1 5 4Z',
  mail: 'M3 5h18v14H3zM3 7l9 6 9-6',
  globe: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20ZM2 12h20M12 2a15 15 0 0 1 4 10 15 15 0 0 1-4 10 15 15 0 0 1-4-10 15 15 0 0 1 4-10Z',
  pin: 'M12 22s7-6.3 7-12a7 7 0 1 0-14 0c0 5.7 7 12 7 12ZM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z',
  whatsapp: 'M3 21l1.7-5A9 9 0 1 1 8 19.3L3 21ZM9 8.5c0 3.5 3 6.5 6.5 6.5l1.5-1.5-2-1-1 1c-1.2-.5-2.5-1.8-3-3l1-1-1-2L9 8.5Z',
  calendar: 'M3 5h18v16H3zM16 3v4M8 3v4M3 10h18',
  ticket: 'M3 7h18v3a2 2 0 0 0 0 4v3H3v-3a2 2 0 0 0 0-4zM14 7v10',
  user: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z',
  plus: 'M12 5v14M5 12h14',
  download: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3',
  play: 'M6 4l14 8-14 8z',
  chat: 'M21 11.5a8.5 8.5 0 0 1-12.3 7.6L3 20.5l1.4-5.2A8.5 8.5 0 1 1 21 11.5Z',
  link: 'M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7',
  file: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6',
  alert: 'M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0ZM12 9v4M12 17h.01',
  apple: 'M16.5 13.2c0-2.4 2-3.5 2-3.6a4.3 4.3 0 0 0-3.4-1.8c-1.4-.2-2.8.8-3.5.8s-1.8-.8-3-.8a4.5 4.5 0 0 0-3.8 2.3c-1.6 2.8-.4 7 1.2 9.2.8 1.1 1.7 2.3 2.8 2.3s1.6-.7 3-.7 1.8.7 3 .7 2-1.1 2.7-2.2a9 9 0 0 0 1.2-2.5 3.9 3.9 0 0 1-2.2-3.7ZM14.2 6.2A3.9 3.9 0 0 0 15.1 3a4 4 0 0 0-2.6 1.3 3.7 3.7 0 0 0-.9 3 3.3 3.3 0 0 0 2.6-1.1Z',
  android: 'M7 10h10v8a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1zM7 9a5 5 0 0 1 10 0zM9.5 6.5h.01M14.5 6.5h.01M8 4l1.2 1.8M16 4l-1.2 1.8M4.5 11v5M19.5 11v5M10 19v2.5M14 19v2.5',
};
/** @param {keyof typeof ICONS} name */
const icon = (name, size = 20) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${ICONS[name]}"/></svg>`;

/** PSIPROD mark (from the site logo). */
const MARK = `<svg viewBox="-100 -100 200 200" width="22" height="22" aria-hidden="true"><defs><linearGradient id="pm1" x1="0" y1="0.75" x2="1" y2="0.35"><stop offset="0" stop-color="#ED2123"/><stop offset="0.38" stop-color="#E2302B"/><stop offset="0.72" stop-color="#4A2C6B"/><stop offset="1" stop-color="#233C84"/></linearGradient></defs><circle r="100" fill="url(#pm1)"/><circle r="68.5" fill="none" stroke="#fff" stroke-width="9"/><rect x="-4.35" y="-28.8" width="8.7" height="66" rx="4.35" fill="#fff"/><rect x="-31.45" y="-28.8" width="8.7" height="35.1" rx="4.35" fill="#fff"/><rect x="22.75" y="-28.8" width="8.7" height="35.1" rx="4.35" fill="#fff"/></svg>`;

/** Social / link kinds of the "links" page: label and brand colour. */
export const LINK_KINDS = /** @type {Record<string, { label: string, color: string, glyph: string }>} */ ({
  instagram: { label: 'Instagram', color: '#E1306C', glyph: 'IG' },
  facebook: { label: 'Facebook', color: '#1877F2', glyph: 'f' },
  tiktok: { label: 'TikTok', color: '#111111', glyph: '♪' },
  youtube: { label: 'YouTube', color: '#FF0000', glyph: '▶' },
  linkedin: { label: 'LinkedIn', color: '#0A66C2', glyph: 'in' },
  behance: { label: 'Behance', color: '#1769FF', glyph: 'Bē' },
  x: { label: 'X', color: '#111111', glyph: 'X' },
  whatsapp: { label: 'WhatsApp', color: '#25D366', glyph: 'W' },
  spotify: { label: 'Spotify', color: '#1DB954', glyph: 'S' },
  soundcloud: { label: 'SoundCloud', color: '#FF5500', glyph: 'SC' },
  vimeo: { label: 'Vimeo', color: '#1AB7EA', glyph: 'V' },
  pinterest: { label: 'Pinterest', color: '#E60023', glyph: 'P' },
  snapchat: { label: 'Snapchat', color: '#F7D300', glyph: 'S' },
  telegram: { label: 'Telegram', color: '#26A5E4', glyph: 'T' },
  dribbble: { label: 'Dribbble', color: '#EA4C89', glyph: 'D' },
  website: { label: '', color: '#0b0b0c', glyph: '' },
  email: { label: '', color: '#0b0b0c', glyph: '' },
  phone: { label: '', color: '#0b0b0c', glyph: '' },
  other: { label: '', color: '#0b0b0c', glyph: '' },
});

/* ------------------------------------------------------------ page shell */

/**
 * @param {{ lang: PageLang, title: string, accent?: string, body: string, nonce: string, script?: string, wide?: boolean, branding?: boolean, origin: string }} p
 */
export function pageHtml(p) {
  const accent = hex(p.accent, '#ed2123');
  const dir = p.lang === 'ar' ? 'rtl' : 'ltr';
  return `<!doctype html>
<html lang="${p.lang}" dir="${dir}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex, nofollow">
<meta name="theme-color" content="#0b0b0c">
<title>${e(p.title)}</title>
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<style>
:root{--accent:${accent};--ink:#0b0b0c;--fg:#0b0b0c;--mute:#6b6b73;--line:rgba(11,11,12,.09);--card:#fff;--bg:#f4f4f5}
@media (prefers-color-scheme:dark){:root{--fg:#ececee;--mute:#a1a1aa;--line:rgba(255,255,255,.1);--card:#17181b;--bg:#0e0f11}}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,"Noto Sans","Noto Naskh Arabic",Tahoma,Arial,sans-serif;-webkit-font-smoothing:antialiased;min-height:100vh;display:flex;flex-direction:column}
a{color:inherit}
.wrap{width:100%;max-width:${p.wide ? 720 : 480}px;margin:0 auto;padding:16px 16px 28px;flex:1}
.card{background:var(--card);border:1px solid var(--line);border-radius:22px;overflow:hidden;box-shadow:0 1px 2px rgba(0,0,0,.04),0 12px 32px -12px rgba(0,0,0,.12)}
.hero{position:relative;background:linear-gradient(135deg,var(--ink) 0%,#1c1d20 55%,var(--accent) 160%);color:#fff;padding:28px 22px 24px}
.hero.cover{padding:0;background:#111}
.hero.cover img{display:block;width:100%;aspect-ratio:16/9;object-fit:cover}
.pad{padding:22px}
.avatar{width:104px;height:104px;border-radius:50%;object-fit:cover;border:4px solid var(--card);background:#e5e5e5;display:grid;place-items:center;font-size:34px;font-weight:700;color:#fff;margin:-70px auto 10px;position:relative;box-shadow:0 6px 20px rgba(0,0,0,.18)}
.avatar.ph{background:linear-gradient(135deg,var(--accent),#233c84)}
h1{font-size:24px;line-height:1.2;margin:0;letter-spacing:-.01em}
.center{text-align:center}
.sub{color:var(--mute);margin:6px 0 0;font-size:15px}
.hero .sub{color:rgba(255,255,255,.75)}
.kicker{display:inline-block;font-size:12px;font-weight:600;letter-spacing:.14em;text-transform:uppercase;color:var(--accent);margin-bottom:8px}
.hero .kicker{color:#fff;opacity:.8}
.btn{display:flex;align-items:center;justify-content:center;gap:10px;width:100%;min-height:52px;padding:12px 18px;border-radius:14px;font-weight:600;font-size:16px;text-decoration:none;border:1px solid var(--line);background:var(--card);color:var(--fg);transition:transform .15s}
.btn:active{transform:scale(.98)}
.btn.primary{background:var(--accent);border-color:var(--accent);color:#fff}
.btn.dark{background:var(--ink);border-color:var(--ink);color:#fff}
@media (prefers-color-scheme:dark){.btn.dark{background:#fff;color:#0b0b0c;border-color:#fff}}
.stack{display:grid;gap:10px}
.row{display:grid;grid-template-columns:repeat(auto-fit,minmax(0,1fr));gap:10px}
.qa{display:flex;flex-direction:column;align-items:center;gap:6px;padding:12px 4px;border-radius:14px;background:rgba(127,127,127,.08);text-decoration:none;font-size:12px;font-weight:600;color:var(--fg)}
.qa span.i{display:grid;place-items:center;width:40px;height:40px;border-radius:50%;background:var(--accent);color:#fff}
.list{margin:0;padding:0;list-style:none}
.list li{display:flex;gap:14px;align-items:flex-start;padding:14px 0;border-top:1px solid var(--line)}
.list li:first-child{border-top:0}
.list .ic{flex:none;display:grid;place-items:center;width:38px;height:38px;border-radius:12px;background:rgba(127,127,127,.1);color:var(--accent)}
.list small{display:block;color:var(--mute);font-size:12px}
.list a{text-decoration:none;word-break:break-word}
.ltr{direction:ltr;unicode-bidi:isolate}
.desc{color:var(--fg);opacity:.85;white-space:normal;margin:0}
.foot{display:flex;align-items:center;justify-content:center;gap:8px;padding:18px 16px 26px;font-size:12px;color:var(--mute);text-decoration:none}
.state{text-align:center;padding:48px 24px}
.state .ic{display:inline-grid;place-items:center;width:64px;height:64px;border-radius:50%;background:rgba(237,33,35,.1);color:var(--accent);margin-bottom:16px}
.links .btn{justify-content:flex-start}
.glyph{flex:none;display:grid;place-items:center;width:34px;height:34px;border-radius:10px;color:#fff;font-weight:800;font-size:13px}
.links .btn .lbl{flex:1;text-align:center;margin-inline-end:34px}
.logo{width:84px;height:84px;border-radius:22px;object-fit:cover;background:#fff;display:block;margin:0 auto 14px;box-shadow:0 6px 20px rgba(0,0,0,.15)}
.gal{position:relative}
.track{display:flex;overflow-x:auto;scroll-snap-type:x mandatory;scrollbar-width:none;background:#0b0b0c}
.track::-webkit-scrollbar{display:none}
.slide{flex:0 0 100%;scroll-snap-align:center;display:grid;place-items:center;aspect-ratio:4/5;max-height:78vh}
.slide img{max-width:100%;max-height:78vh;object-fit:contain;display:block}
.nav{position:absolute;inset-inline:0;bottom:12px;display:flex;align-items:center;justify-content:center;gap:12px}
.nav button{width:42px;height:42px;border-radius:50%;border:0;background:rgba(255,255,255,.92);color:#0b0b0c;font-size:20px;cursor:pointer;box-shadow:0 2px 10px rgba(0,0,0,.25)}
.count{min-width:64px;text-align:center;padding:6px 12px;border-radius:999px;background:rgba(0,0,0,.6);color:#fff;font-size:13px;font-weight:600;direction:ltr}
.date{display:flex;gap:14px;align-items:center}
.dbox{flex:none;width:62px;border-radius:14px;overflow:hidden;text-align:center;border:1px solid var(--line);background:var(--card)}
.dbox b{display:block;background:var(--accent);color:#fff;font-size:12px;padding:3px 0;text-transform:uppercase;letter-spacing:.08em}
.dbox span{display:block;font-size:24px;font-weight:800;padding:4px 0}
.map{display:block;width:100%;height:220px;border:0;border-top:1px solid var(--line)}
.video{position:relative;aspect-ratio:16/9;background:#000}
.video iframe,.video video{position:absolute;inset:0;width:100%;height:100%;border:0}
.store{display:flex;align-items:center;gap:12px;justify-content:center}
.muted{color:var(--mute)}
[dir=rtl] .flip{transform:scaleX(-1)}
</style>
</head>
<body>
<main class="wrap">${p.body}</main>
${
  p.branding === false
    ? ''
    : `<a class="foot" href="${e(p.origin)}/" rel="noopener">${MARK}<span>${e(t(p.lang, 'poweredBy'))}</span></a>`
}
${p.script ? `<script nonce="${p.nonce}">${p.script}</script>` : ''}
</body>
</html>`;
}

/** Error / state page (not found, disabled, expired). */
export function statePage(/** @type {PageLang} */ lang, /** @type {'notFound' | 'disabled' | 'expired'} */ kind, /** @type {string} */ origin, /** @type {string} */ nonce) {
  const title = t(lang, /** @type {any} */ (`${kind}Title`));
  const text = t(lang, /** @type {any} */ (`${kind}Text`));
  return pageHtml({
    lang,
    title,
    nonce,
    origin,
    body: `<div class="card state"><div class="ic">${icon('alert', 28)}</div><h1>${e(title)}</h1><p class="sub">${e(text)}</p><p style="margin-top:22px"><a class="btn dark" href="${e(origin)}/">${e(t(lang, 'visit'))}</a></p></div>`,
  });
}

/* ------------------------------------------------------------ per-type pages */

/**
 * @typedef {{ lang: PageLang, origin: string, code: string, nonce: string, name: string }} Ctx
 */

/** @param {Ctx} ctx @param {Record<string, any>} c */
export function vcardPage(ctx, c) {
  const { lang, origin } = ctx;
  const full = [c.first_name, c.last_name].filter(Boolean).join(' ') || c.org || ctx.name;
  const initials = full
    .split(/\s+/)
    .slice(0, 2)
    .map((/** @type {string} */ w) => [...w][0] || '')
    .join('')
    .toUpperCase();
  const photo = abs(origin, c.photo);
  const actions = [];
  const phone = c.mobile || c.phone;
  if (phone) actions.push(`<a class="qa" href="${e(telLink(phone))}"><span class="i">${icon('phone')}</span>${e(t(lang, 'call'))}</a>`);
  if (c.email) actions.push(`<a class="qa" href="mailto:${e(c.email)}"><span class="i">${icon('mail')}</span>${e(t(lang, 'email'))}</a>`);
  if (c.whatsapp) actions.push(`<a class="qa" href="${e(waLink(c.whatsapp, ''))}"><span class="i">${icon('whatsapp')}</span>${e(t(lang, 'whatsapp'))}</a>`);
  if (c.website) actions.push(`<a class="qa" href="${e(abs(origin, c.website))}" rel="noopener"><span class="i">${icon('globe')}</span>${e(t(lang, 'website'))}</a>`);
  const rows = [];
  if (c.mobile) rows.push(['phone', t(lang, 'mobile'), `<a class="ltr" href="${e(telLink(c.mobile))}">${e(c.mobile)}</a>`]);
  if (c.phone) rows.push(['phone', t(lang, 'phone'), `<a class="ltr" href="${e(telLink(c.phone))}">${e(c.phone)}</a>`]);
  if (c.email) rows.push(['mail', t(lang, 'email'), `<a class="ltr" href="mailto:${e(c.email)}">${e(c.email)}</a>`]);
  if (c.website) rows.push(['globe', t(lang, 'website'), `<a class="ltr" href="${e(abs(origin, c.website))}" rel="noopener">${e(String(c.website).replace(/^https?:\/\//, '').replace(/\/$/, ''))}</a>`]);
  if (c.linkedin) rows.push(['link', t(lang, 'linkedin'), `<a class="ltr" href="${e(c.linkedin)}" rel="noopener">${e(String(c.linkedin).replace(/^https?:\/\/(www\.)?/, ''))}</a>`]);
  const addr = [c.address, [c.zip, c.city].filter(Boolean).join(' '), c.country].filter(Boolean).join(', ');
  if (addr) rows.push(['pin', t(lang, 'address'), `<a href="https://www.google.com/maps/search/?api=1&amp;query=${e(encodeURIComponent(addr))}" rel="noopener">${e(addr)}</a>`]);
  const body = `<div class="card">
<div class="hero" style="height:96px"></div>
<div class="pad center" style="padding-top:0">
${photo ? `<img class="avatar" src="${e(photo)}" alt="">` : `<div class="avatar ph">${e(initials)}</div>`}
<h1>${e(full)}</h1>
${c.title || c.org ? `<p class="sub">${e([c.title, c.org].filter(Boolean).join(' · '))}</p>` : ''}
${actions.length ? `<div class="row" style="margin-top:20px">${actions.join('')}</div>` : ''}
<div class="stack" style="margin-top:16px"><a class="btn primary" href="/q/${e(ctx.code)}/vcf">${icon('plus')}${e(t(lang, 'addContact'))}</a></div>
</div>
${rows.length ? `<div class="pad" style="padding-top:4px"><ul class="list">${rows.map(([i, l, v]) => `<li><span class="ic">${icon(/** @type {any} */ (i))}</span><div><small>${e(l)}</small>${v}</div></li>`).join('')}</ul></div>` : ''}
${c.note ? `<div class="pad" style="border-top:1px solid var(--line)"><p class="desc">${multiline(c.note)}</p></div>` : ''}
</div>`;
  return pageHtml({ lang, title: full, accent: c.accent, body, nonce: ctx.nonce, origin, branding: c.branding !== false });
}

/** Event start / end as UTC instants. @param {Record<string, any>} c */
function eventTimes(c) {
  const tz = validTz(c.tz) ? c.tz : 'Africa/Casablanca';
  const start = c.start ? localToUtc(String(c.start), tz) : null;
  const end = c.end ? localToUtc(String(c.end), tz) : null;
  return { tz, start, end };
}

/** @param {Ctx} ctx @param {Record<string, any>} c */
export function eventPage(ctx, c) {
  const { lang, origin } = ctx;
  const { tz, start, end } = eventTimes(c);
  const loc = LOCALE[lang];
  const fmtDate = (/** @type {Date} */ d) => new Intl.DateTimeFormat(loc, { timeZone: tz, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(d);
  const fmtTime = (/** @type {Date} */ d) => new Intl.DateTimeFormat(loc, { timeZone: tz, hour: '2-digit', minute: '2-digit' }).format(d);
  let when = '';
  if (start) {
    const sameDay = end && fmtDate(start) === fmtDate(end);
    if (c.all_day) when = end && !sameDay ? `${fmtDate(start)} – ${fmtDate(end)}` : fmtDate(start);
    else if (!end) when = `${fmtDate(start)} · ${fmtTime(start)}`;
    else if (sameDay) when = `${fmtDate(start)} · ${fmtTime(start)} – ${fmtTime(end)}`;
    else when = `${fmtDate(start)} ${fmtTime(start)} – ${fmtDate(end)} ${fmtTime(end)}`;
  }
  const month = start ? new Intl.DateTimeFormat(loc, { timeZone: tz, month: 'short' }).format(start) : '';
  const day = start ? new Intl.DateTimeFormat('en-GB', { timeZone: tz, day: 'numeric' }).format(start) : '';
  const place = [c.venue, c.address].filter(Boolean).join(', ');
  const mapsUrl = mapsLink(c);
  const cover = abs(origin, c.cover);
  const buttons = [];
  if (c.ticket_url) buttons.push(`<a class="btn primary" href="${e(abs(origin, c.ticket_url))}" rel="noopener">${icon('ticket')}${e(c.ticket_label || t(lang, 'tickets'))}</a>`);
  if (start) buttons.push(`<a class="btn dark" href="/q/${e(ctx.code)}/ics">${icon('calendar')}${e(t(lang, 'addCalendar'))}</a>`);
  if (mapsUrl) buttons.push(`<a class="btn" href="${e(mapsUrl)}" rel="noopener">${icon('pin')}${e(t(lang, 'directions'))}</a>`);
  if (c.website) buttons.push(`<a class="btn" href="${e(abs(origin, c.website))}" rel="noopener">${icon('globe')}${e(t(lang, 'website'))}</a>`);
  const body = `<div class="card">
${cover ? `<div class="hero cover"><img src="${e(cover)}" alt=""></div>` : ''}
<div class="${cover ? 'pad' : 'hero'}">
${c.organizer ? `<span class="kicker">${e(c.organizer)}</span>` : ''}
<h1>${e(c.title || ctx.name)}</h1>
${c.subtitle ? `<p class="sub">${e(c.subtitle)}</p>` : ''}
</div>
<div class="pad" ${cover ? 'style="padding-top:0"' : ''}>
${
  start
    ? `<div class="date"><div class="dbox"><b>${e(month)}</b><span>${e(day)}</span></div><div><small class="muted">${e(t(lang, 'when'))}</small><div style="font-weight:600">${e(when)}</div></div></div>`
    : ''
}
${place ? `<div class="date" style="margin-top:14px"><div class="dbox" style="display:grid;place-items:center;height:62px;color:var(--accent)">${icon('pin', 26)}</div><div><small class="muted">${e(t(lang, 'where'))}</small><div style="font-weight:600">${e(place)}</div></div></div>` : ''}
${buttons.length ? `<div class="stack" style="margin-top:20px">${buttons.join('')}</div>` : ''}
${c.description ? `<p class="desc" style="margin-top:20px">${multiline(c.description)}</p>` : ''}
</div>
${mapEmbed(c)}
</div>`;
  return pageHtml({ lang, title: c.title || ctx.name, accent: c.accent, body, nonce: ctx.nonce, origin, branding: c.branding !== false });
}

/** Google Maps link for a place (coordinates first, then the address). @param {Record<string, any>} c */
function mapsLink(c) {
  if (c.maps_url) return String(c.maps_url);
  if (isNum(c.lat) && isNum(c.lng)) return `https://www.google.com/maps/search/?api=1&query=${Number(c.lat)},${Number(c.lng)}`;
  const q = [c.venue || c.name, c.address].filter(Boolean).join(', ');
  return q ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}` : '';
}
const isNum = (/** @type {unknown} */ v) => v !== '' && v !== null && v !== undefined && Number.isFinite(Number(v));

/** OpenStreetMap embed when coordinates are known. @param {Record<string, any>} c */
function mapEmbed(c) {
  if (!isNum(c.lat) || !isNum(c.lng)) return '';
  const lat = Number(c.lat);
  const lng = Number(c.lng);
  const d = 0.006;
  const src = `https://www.openstreetmap.org/export/embed.html?bbox=${lng - d},${lat - d},${lng + d},${lat + d}&layer=mapnik&marker=${lat},${lng}`;
  return `<iframe class="map" src="${e(src)}" loading="lazy" title="Map" referrerpolicy="no-referrer"></iframe>`;
}

/** @param {Ctx} ctx @param {Record<string, any>} c */
export function locationPage(ctx, c) {
  const { lang, origin } = ctx;
  const q = isNum(c.lat) && isNum(c.lng) ? `${Number(c.lat)},${Number(c.lng)}` : [c.name, c.address].filter(Boolean).join(', ');
  const google = c.maps_url ? String(c.maps_url) : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
  const waze = isNum(c.lat) && isNum(c.lng) ? `https://waze.com/ul?ll=${Number(c.lat)},${Number(c.lng)}&navigate=yes` : `https://waze.com/ul?q=${encodeURIComponent(q)}&navigate=yes`;
  const apple = isNum(c.lat) && isNum(c.lng) ? `https://maps.apple.com/?ll=${Number(c.lat)},${Number(c.lng)}&q=${encodeURIComponent(c.name || q)}` : `https://maps.apple.com/?q=${encodeURIComponent(q)}`;
  const body = `<div class="card">
<div class="hero"><span class="kicker">${icon('pin', 14)}</span><h1>${e(c.name || ctx.name)}</h1>${c.address ? `<p class="sub">${e(c.address)}</p>` : ''}</div>
${mapEmbed(c)}
<div class="pad stack">
<a class="btn primary" href="${e(google)}" rel="noopener">${icon('pin')}${e(t(lang, 'openGoogle'))}</a>
<a class="btn dark" href="${e(waze)}" rel="noopener">${icon('pin')}${e(t(lang, 'openWaze'))}</a>
<a class="btn" href="${e(apple)}" rel="noopener">${icon('pin')}${e(t(lang, 'openApple'))}</a>
${c.note ? `<p class="desc" style="margin-top:8px">${multiline(c.note)}</p>` : ''}
</div>
</div>`;
  return pageHtml({ lang, title: c.name || ctx.name, accent: c.accent, body, nonce: ctx.nonce, origin, branding: c.branding !== false });
}

/** @param {Ctx} ctx @param {Record<string, any>} c */
export function linksPage(ctx, c) {
  const { lang, origin } = ctx;
  const logo = abs(origin, c.logo);
  const cover = abs(origin, c.cover);
  const items = (Array.isArray(c.links) ? c.links : []).map((/** @type {Record<string, any>} */ l) => {
    const k = LINK_KINDS[l.kind] || LINK_KINDS.other;
    const href = linkHref(origin, l);
    if (!href) return '';
    const label = l.label || k.label || String(l.url || '').replace(/^(https?:\/\/(www\.)?|mailto:|tel:)/, '');
    const glyph =
      l.kind === 'website' || l.kind === 'other' ? icon('globe', 18) : l.kind === 'email' ? icon('mail', 18) : l.kind === 'phone' ? icon('phone', 18) : e(k.glyph);
    return `<a class="btn" href="${e(href)}" rel="noopener"><span class="glyph" style="background:${l.kind === 'instagram' ? 'linear-gradient(45deg,#F58529,#DD2A7B,#8134AF)' : k.color}">${glyph}</span><span class="lbl">${e(label)}</span></a>`;
  });
  const body = `<div class="card">
${cover ? `<div class="hero cover"><img src="${e(cover)}" alt=""></div>` : `<div class="hero" style="height:84px"></div>`}
<div class="pad center" style="padding-top:0">
${logo ? `<img class="logo" src="${e(logo)}" alt="" style="margin-top:-42px;position:relative">` : '<div style="height:18px"></div>'}
<h1>${e(c.title || ctx.name)}</h1>
${c.description ? `<p class="sub">${multiline(c.description)}</p>` : ''}
<div class="stack links" style="margin-top:20px">${items.join('')}</div>
</div>
</div>`;
  return pageHtml({ lang, title: c.title || ctx.name, accent: c.accent, body, nonce: ctx.nonce, origin, branding: c.branding !== false });
}

/** Link of a "links" page entry (phone numbers and e-mails become tel: / mailto:). @param {string} origin @param {Record<string, any>} l */
export function linkHref(origin, l) {
  const u = String(l.url || '').trim();
  if (!u) return '';
  if (l.kind === 'whatsapp' && !/^https?:/i.test(u)) return waLink(u, '');
  if (l.kind === 'email' && !/^mailto:/i.test(u)) return `mailto:${u}`;
  if (l.kind === 'phone' && !/^tel:/i.test(u)) return telLink(u);
  return abs(origin, u);
}

/** @param {Ctx} ctx @param {Record<string, any>} c */
export function imagesPage(ctx, c) {
  const { lang, origin } = ctx;
  const imgs = (Array.isArray(c.images) ? c.images : []).map((/** @type {string} */ p) => abs(origin, p)).filter(Boolean);
  const body = `<div class="card">
<div class="pad"><span class="kicker">${e(t(lang, 'gallery'))}</span><h1>${e(c.title || ctx.name)}</h1>${c.description ? `<p class="sub">${multiline(c.description)}</p>` : ''}</div>
${
  imgs.length
    ? `<div class="gal"><div class="track" id="track">${imgs.map((src, i) => `<div class="slide"><img src="${e(src)}" alt="" ${i > 1 ? 'loading="lazy"' : ''}></div>`).join('')}</div>
${imgs.length > 1 ? `<div class="nav"><button type="button" id="prev" aria-label="${e(t(lang, 'prev'))}"><span class="flip">‹</span></button><span class="count" id="count">1 / ${imgs.length}</span><button type="button" id="next" aria-label="${e(t(lang, 'next'))}"><span class="flip">›</span></button></div>` : ''}</div>`
    : ''
}
${c.button_url ? `<div class="pad"><a class="btn primary" href="${e(abs(origin, c.button_url))}" rel="noopener">${e(c.button_label || t(lang, 'open'))}</a></div>` : ''}
</div>`;
  const script =
    imgs.length > 1
      ? `(function(){var t=document.getElementById('track'),c=document.getElementById('count'),n=${imgs.length},rtl=document.dir==='rtl';function i(){return Math.round(Math.abs(t.scrollLeft)/t.clientWidth)}function go(d){var k=Math.max(0,Math.min(n-1,i()+d));t.scrollTo({left:(rtl?-1:1)*k*t.clientWidth,behavior:'smooth'})}t.addEventListener('scroll',function(){c.textContent=(i()+1)+' / '+n},{passive:true});document.getElementById('prev').onclick=function(){go(-1)};document.getElementById('next').onclick=function(){go(1)}})();`
      : '';
  return pageHtml({ lang, title: c.title || ctx.name, accent: c.accent, body, nonce: ctx.nonce, origin, script, wide: true, branding: c.branding !== false });
}

/** @param {Ctx} ctx @param {Record<string, any>} c */
export function videoPage(ctx, c) {
  const { lang, origin } = ctx;
  const url = abs(origin, c.url);
  const yt = youtubeId(url);
  const vm = vimeoId(url);
  let player = '';
  if (yt) player = `<iframe src="https://www.youtube-nocookie.com/embed/${e(yt)}?rel=0&amp;playsinline=1" title="YouTube" allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture; fullscreen" allowfullscreen></iframe>`;
  else if (vm) player = `<iframe src="https://player.vimeo.com/video/${e(vm)}" title="Vimeo" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen></iframe>`;
  else player = `<video src="${e(url)}" controls playsinline preload="metadata"></video>`;
  const body = `<div class="card">
<div class="video">${player}</div>
<div class="pad">
<h1>${e(c.title || ctx.name)}</h1>
${c.description ? `<p class="desc" style="margin-top:10px">${multiline(c.description)}</p>` : ''}
${c.button_url ? `<div class="stack" style="margin-top:18px"><a class="btn primary" href="${e(abs(origin, c.button_url))}" rel="noopener">${e(c.button_label || t(lang, 'open'))}</a></div>` : ''}
</div>
</div>`;
  return pageHtml({ lang, title: c.title || ctx.name, accent: c.accent, body, nonce: ctx.nonce, origin, wide: true, branding: c.branding !== false });
}

/** @param {Ctx} ctx @param {Record<string, any>} c */
export function appPage(ctx, c) {
  const { lang, origin } = ctx;
  const logo = abs(origin, c.logo);
  const body = `<div class="card"><div class="pad center" style="padding-top:30px">
${logo ? `<img class="logo" src="${e(logo)}" alt="">` : ''}
<h1>${e(c.name || ctx.name)}</h1>
${c.description ? `<p class="sub">${multiline(c.description)}</p>` : ''}
<div class="stack" style="margin-top:22px">
${c.ios_url ? `<a class="btn dark store" href="${e(c.ios_url)}" rel="noopener">${icon('apple', 22)}${e(t(lang, 'appStore'))}</a>` : ''}
${c.android_url ? `<a class="btn dark store" href="${e(c.android_url)}" rel="noopener">${icon('android', 22)}${e(t(lang, 'googlePlay'))}</a>` : ''}
${c.fallback_url ? `<a class="btn" href="${e(abs(origin, c.fallback_url))}" rel="noopener">${icon('globe')}${e(t(lang, 'website'))}</a>` : ''}
</div></div></div>`;
  return pageHtml({ lang, title: c.name || ctx.name, accent: c.accent, body, nonce: ctx.nonce, origin, branding: c.branding !== false });
}

/** E-mail / phone / SMS / WhatsApp: a card with one big action, opened automatically. @param {Ctx} ctx @param {string} type @param {Record<string, any>} c */
export function actionPage(ctx, type, c) {
  const { lang, origin } = ctx;
  let href = '';
  let label = '';
  let value = '';
  /** @type {keyof typeof ICONS} */
  let ic = 'phone';
  if (type === 'email') {
    const q = [c.subject ? `subject=${encodeURIComponent(c.subject)}` : '', c.body ? `body=${encodeURIComponent(c.body)}` : ''].filter(Boolean).join('&');
    href = `mailto:${c.to}${q ? `?${q}` : ''}`;
    label = t(lang, 'sendEmail');
    value = c.to;
    ic = 'mail';
  } else if (type === 'sms') {
    href = `sms:${digits(c.phone)}${c.message ? `?&body=${encodeURIComponent(c.message)}` : ''}`;
    label = t(lang, 'sendSms');
    value = c.phone;
    ic = 'chat';
  } else {
    href = telLink(c.phone);
    label = t(lang, 'callNow');
    value = c.phone;
  }
  const body = `<div class="card state"><div class="ic">${icon(ic, 28)}</div>
<h1 class="${type === 'email' ? '' : 'ltr'}">${e(c.title || value)}</h1>
${c.title ? `<p class="sub ltr">${e(value)}</p>` : ''}
${type !== 'phone' && (c.subject || c.message) ? `<p class="desc" style="margin-top:12px">${multiline(c.subject || c.message)}</p>` : ''}
<div class="stack" style="margin-top:22px"><a class="btn primary" id="go" href="${e(href)}">${icon(ic)}${e(label)}</a></div></div>`;
  // Open the phone / mail / SMS app right away; the button stays for a second try.
  const script = `setTimeout(function(){location.href=document.getElementById('go').href},350);`;
  return pageHtml({ lang, title: c.title || value, accent: c.accent, body, nonce: ctx.nonce, origin, script, branding: c.branding !== false });
}

/* ------------------------------------------------------------ vCard + calendar */

/** vCard 3.0 text value: backslash, semicolon, comma and new lines escaped. @param {unknown} s */
const vEsc = (s) =>
  String(s ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');

/** Fold long lines at 75 octets (RFC 6350 / 5545), never inside a UTF-8 sequence. @param {string} line */
function fold(line) {
  const out = [];
  let cur = '';
  let bytes = 0;
  for (const ch of line) {
    const n = Buffer.byteLength(ch);
    if (bytes + n > (out.length ? 74 : 75)) {
      out.push(cur);
      cur = '';
      bytes = 0;
    }
    cur += ch;
    bytes += n;
  }
  out.push(cur);
  return out.join('\r\n ');
}

/** vCard 3.0 of a contact (same fields as the admin form). @param {Record<string, any>} c @param {string} origin */
export function buildVcard(c, origin) {
  const lines = ['BEGIN:VCARD', 'VERSION:3.0'];
  lines.push(`N:${vEsc(c.last_name)};${vEsc(c.first_name)};;;`);
  lines.push(`FN:${vEsc([c.first_name, c.last_name].filter(Boolean).join(' ') || c.org || 'Contact')}`);
  if (c.org) lines.push(`ORG:${vEsc(c.org)}${c.department ? `;${vEsc(c.department)}` : ''}`);
  if (c.title) lines.push(`TITLE:${vEsc(c.title)}`);
  if (c.mobile) lines.push(`TEL;TYPE=CELL:${vEsc(c.mobile)}`);
  if (c.phone) lines.push(`TEL;TYPE=WORK,VOICE:${vEsc(c.phone)}`);
  if (c.email) lines.push(`EMAIL;TYPE=INTERNET:${vEsc(c.email)}`);
  if (c.website) lines.push(`URL:${vEsc(abs(origin, c.website))}`);
  if (c.linkedin) lines.push(`X-SOCIALPROFILE;TYPE=linkedin:${vEsc(c.linkedin)}`);
  if (c.address || c.city || c.country) lines.push(`ADR;TYPE=WORK:;;${vEsc(c.address)};${vEsc(c.city)};;${vEsc(c.zip)};${vEsc(c.country)}`);
  if (c.photo && /^(https?:\/\/|\/)/.test(String(c.photo))) lines.push(`PHOTO;VALUE=URI:${abs(origin, c.photo)}`);
  if (c.note) lines.push(`NOTE:${vEsc(c.note)}`);
  lines.push('END:VCARD');
  return lines.map(fold).join('\r\n') + '\r\n';
}

const icsEsc = (/** @type {unknown} */ s) =>
  String(s ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
const icsUtc = (/** @type {Date} */ d) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const icsDate = (/** @type {string} */ s) => s.slice(0, 10).replace(/-/g, '');

/** iCalendar file of an event. @param {Record<string, any>} c @param {{ code: string, origin: string, name: string }} meta */
export function buildIcs(c, meta) {
  const { start, end } = eventTimes(c);
  if (!start) return '';
  const host = meta.origin.replace(/^https?:\/\//, '');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//PSIPROD//QR codes//FR', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'BEGIN:VEVENT'];
  lines.push(`UID:qr-${meta.code}@${host}`);
  lines.push(`DTSTAMP:${icsUtc(new Date())}`);
  if (c.all_day) {
    const s = String(c.start).slice(0, 10);
    const eDay = String(c.end || c.start).slice(0, 10);
    const next = new Date(`${eDay}T12:00:00Z`);
    next.setUTCDate(next.getUTCDate() + 1);
    lines.push(`DTSTART;VALUE=DATE:${icsDate(s)}`, `DTEND;VALUE=DATE:${icsDate(next.toISOString())}`);
  } else {
    lines.push(`DTSTART:${icsUtc(start)}`);
    lines.push(`DTEND:${icsUtc(end && end > start ? end : new Date(start.getTime() + 2 * 3600_000))}`);
  }
  lines.push(`SUMMARY:${icsEsc(c.title || meta.name)}`);
  const place = [c.venue, c.address].filter(Boolean).join(', ');
  if (place) lines.push(`LOCATION:${icsEsc(place)}`);
  if (isNum(c.lat) && isNum(c.lng)) lines.push(`GEO:${Number(c.lat)};${Number(c.lng)}`);
  const desc = [c.description, c.ticket_url ? `${c.ticket_url}` : ''].filter(Boolean).join('\n\n');
  if (desc) lines.push(`DESCRIPTION:${icsEsc(desc)}`);
  lines.push(`URL:${meta.origin}/q/${meta.code}`);
  if (c.organizer) lines.push(`ORGANIZER;CN=${icsEsc(c.organizer)}:mailto:noreply@${host.replace(/:\d+$/, '')}`);
  lines.push('END:VEVENT', 'END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}

/* ------------------------------------------------------------ time zones */

export function validTz(/** @type {unknown} */ tz) {
  if (typeof tz !== 'string' || !/^[A-Za-z_]+(\/[A-Za-z0-9_+-]+){0,2}$/.test(tz)) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** Offset (ms) of a time zone at a UTC instant. */
function tzOffset(/** @type {Date} */ date, /** @type {string} */ tz) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
      .formatToParts(date)
      .map((p) => [p.type, p.value]),
  );
  return Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second) - date.getTime();
}

/** "2027-06-12T18:30" (wall clock in `tz`) => UTC Date, or null. */
export function localToUtc(/** @type {string} */ s, /** @type {string} */ tz) {
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/);
  if (!m) return null;
  const guess = Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0));
  const off = tzOffset(new Date(guess), tz);
  let utc = guess - off;
  const off2 = tzOffset(new Date(utc), tz);
  if (off2 !== off) utc = guess - off2;
  return new Date(utc);
}
