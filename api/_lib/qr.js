// @ts-check
/**
 * QR codes: generator records (static + dynamic), public /q/<code> redirects and landing pages, scan analytics.
 *
 * Admin API (section "marketing", see roles.js):
 *   GET    /api/admin/qr                      list + scan stats (total, last scan, last 7 days) + folders
 *   POST   /api/admin/qr                      create
 *   GET    /api/admin/qr/:id                  one code
 *   PUT    /api/admin/qr/:id                  update (PATCH: active / folder / name only)
 *   DELETE /api/admin/qr/:id                  delete (and its scans)
 *   POST   /api/admin/qr/:id/duplicate        copy with a new short code
 *   GET    /api/admin/qr/analytics            report: ?from=YYYY-MM-DD&to=YYYY-MM-DD&qr=<id>&folder=&unit=day|week|month&tz=
 *   GET    /api/admin/qr/analytics/export     raw scans as CSV (no IP hash)
 *   GET    /api/admin/qr/people               badge sources: website team (+ staff when the role has "staff")
 *   POST   /api/admin/qr/badge                create or reuse the dynamic vCard code of a person { ref, name, content }
 * Public (api/render.js): /q/<code> (redirect or landing page, counted), /q/<code>/vcf, /q/<code>/ics.
 *
 * Privacy: no raw IP is stored. ip_hash = sha256(secret | UTC day | IP | user agent), so a scanner is
 * "unique" for one day only and the hash cannot be turned back into an IP.
 */
import crypto from 'node:crypto';
import { waitUntil } from '@vercel/functions';
import { logActivity } from './activity.js';
import { getSessionSecret, one, query, rows } from './db.js';
import { clientIp, cookies, fail, header, jsonBody, originOf, queryOf, sendJson, str } from './http.js';
import { can } from './roles.js';
import {
  LINK_KINDS,
  abs,
  actionPage,
  appPage,
  buildIcs,
  buildVcard,
  eventPage,
  imagesPage,
  linksPage,
  localToUtc,
  locationPage,
  statePage,
  validTz,
  vcardPage,
  videoPage,
} from './qr-pages.js';

/* ------------------------------------------------------------ types & validation */

/** dynamic: 'both' | 'only' (always dynamic) | 'never' (static only) */
const TYPES = /** @type {Record<string, 'both' | 'only' | 'never'>} */ ({
  url: 'both',
  vcard: 'both',
  images: 'only',
  pdf: 'both',
  video: 'both',
  location: 'both',
  links: 'only',
  event: 'only',
  app: 'only',
  whatsapp: 'both',
  email: 'both',
  phone: 'both',
  sms: 'both',
  wifi: 'never',
  text: 'never',
});

const clip = (/** @type {unknown} */ v, /** @type {number} */ n) => [...str(v).trim()].slice(0, n).join('');
const bad = (/** @type {string} */ field, reason = 'invalid') => fail(422, 'validation', { field, reason });

/**
 * Safe link: http(s) URL, or a site path ("/uploads/…", "/media/…"), or (when allowed) mailto: / tel: / sms: / geo: / whatsapp:.
 * Anything else (javascript:, data:, vbscript:, file:…) is refused.
 * @param {unknown} v @param {string} field @param {{ required?: boolean, schemes?: boolean }} [o]
 */
function safeUrl(v, field, o = {}) {
  const s = clip(v, 1000);
  if (!s) {
    if (o.required) bad(field, 'required');
    return '';
  }
  if (/[\u0000-\u001f\u007f]/.test(s)) bad(field);
  if (s.startsWith('/') && !s.startsWith('//')) {
    if (/[<>"'`\\]/.test(s)) bad(field);
    return s;
  }
  let u;
  try {
    u = new URL(s);
  } catch {
    // "www.example.com" without the scheme: assume https
    if (/^[a-z0-9-]+(\.[a-z0-9-]+)+([/?#].*)?$/i.test(s)) return safeUrl(`https://${s}`, field, o);
    return bad(field);
  }
  const proto = u.protocol.toLowerCase();
  if (proto === 'http:' || proto === 'https:') {
    if (!u.hostname) bad(field);
    return u.toString();
  }
  if (o.schemes && ['mailto:', 'tel:', 'sms:', 'geo:', 'whatsapp:'].includes(proto)) return s;
  return bad(field);
}

const phone = (/** @type {unknown} */ v, /** @type {string} */ field, required = false) => {
  const s = clip(v, 40);
  if (!s) {
    if (required) bad(field, 'required');
    return '';
  }
  if (!/^\+?[\d\s().-]{4,30}$/.test(s) || s.replace(/\D/g, '').length < 4) bad(field);
  return s;
};
const email = (/** @type {unknown} */ v, /** @type {string} */ field, required = false) => {
  const s = clip(v, 190);
  if (!s) {
    if (required) bad(field, 'required');
    return '';
  }
  if (!/^[^\s@<>"',;]+@[^\s@<>"',;]+\.[a-z0-9-]{2,}$/i.test(s)) bad(field);
  return s;
};
const coord = (/** @type {unknown} */ v, /** @type {number} */ max, /** @type {string} */ field) => {
  if (v === '' || v === null || v === undefined) return '';
  const n = Number(String(v).replace(',', '.'));
  if (!Number.isFinite(n) || Math.abs(n) > max) bad(field);
  return Math.round(n * 1e6) / 1e6;
};
const dateTime = (/** @type {unknown} */ v, /** @type {string} */ field) => {
  const s = clip(v, 16);
  if (!s) return '';
  if (!/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/.test(s) || Number.isNaN(Date.parse(s.length === 10 ? `${s}T00:00:00Z` : `${s}:00Z`))) bad(field);
  return s;
};
const color = (/** @type {unknown} */ v) => (/^#[0-9a-f]{6}$/i.test(str(v)) ? str(v).toLowerCase() : '');

/**
 * Validate and normalise the content of a code for its type (unknown keys are dropped).
 * @param {string} type @param {Record<string, any>} c @returns {Record<string, any>}
 */
export function cleanContent(type, c) {
  const x = c && typeof c === 'object' ? c : {};
  /** @type {Record<string, any>} */
  const common = { accent: color(x.accent), branding: x.branding !== false, lang: ['fr', 'en', 'ar'].includes(x.lang) ? x.lang : '' };
  const media = (/** @type {unknown} */ v, /** @type {string} */ f) => safeUrl(v, f);
  switch (type) {
    case 'url':
      return { ...common, url: safeUrl(x.url, 'url', { required: true }) };
    case 'vcard': {
      const out = {
        ...common,
        first_name: clip(x.first_name, 80),
        last_name: clip(x.last_name, 80),
        org: clip(x.org, 120),
        title: clip(x.title, 120),
        department: clip(x.department, 120),
        mobile: phone(x.mobile, 'mobile'),
        phone: phone(x.phone, 'phone'),
        whatsapp: phone(x.whatsapp, 'whatsapp'),
        email: email(x.email, 'email'),
        website: safeUrl(x.website, 'website'),
        linkedin: safeUrl(x.linkedin, 'linkedin'),
        address: clip(x.address, 190),
        zip: clip(x.zip, 20),
        city: clip(x.city, 80),
        country: clip(x.country, 80),
        note: clip(x.note, 500),
        photo: media(x.photo, 'photo'),
      };
      if (!out.first_name && !out.last_name && !out.org) bad('first_name', 'required');
      return out;
    }
    case 'images': {
      const images = (Array.isArray(x.images) ? x.images : []).slice(0, 40).map((/** @type {unknown} */ p, /** @type {number} */ i) => media(p, `images.${i}`)).filter(Boolean);
      if (!images.length) bad('images', 'required');
      return { ...common, title: clip(x.title, 160), description: clip(x.description, 1000), images, button_label: clip(x.button_label, 60), button_url: safeUrl(x.button_url, 'button_url') };
    }
    case 'pdf':
      return { ...common, title: clip(x.title, 160), file: safeUrl(x.file, 'file', { required: true }) };
    case 'video':
      return {
        ...common,
        title: clip(x.title, 160),
        description: clip(x.description, 1000),
        url: safeUrl(x.url, 'url', { required: true }),
        mode: x.mode === 'page' ? 'page' : 'redirect',
        button_label: clip(x.button_label, 60),
        button_url: safeUrl(x.button_url, 'button_url'),
      };
    case 'location': {
      const out = {
        ...common,
        name: clip(x.name, 160),
        address: clip(x.address, 300),
        lat: coord(x.lat, 90, 'lat'),
        lng: coord(x.lng, 180, 'lng'),
        maps_url: safeUrl(x.maps_url, 'maps_url'),
        note: clip(x.note, 500),
        format: x.format === 'geo' ? 'geo' : 'maps',
      };
      if (out.lat === '' !== (out.lng === '')) bad(out.lat === '' ? 'lat' : 'lng', 'required');
      if (out.lat === '' && !out.address && !out.maps_url) bad('address', 'required');
      return out;
    }
    case 'links': {
      const links = (Array.isArray(x.links) ? x.links : []).slice(0, 30).flatMap((/** @type {Record<string, any>} */ l, /** @type {number} */ i) => {
        const kind = LINK_KINDS[str(l?.kind)] ? str(l.kind) : 'other';
        const raw = clip(l?.url, 1000);
        if (!raw) return [];
        let url = raw;
        if (kind === 'email' && !/^mailto:/i.test(raw)) url = email(raw, `links.${i}.url`);
        else if ((kind === 'phone' || kind === 'whatsapp') && !/^(https?:|tel:)/i.test(raw)) url = phone(raw, `links.${i}.url`);
        else url = safeUrl(raw, `links.${i}.url`, { schemes: true });
        return [{ kind, url, label: clip(l?.label, 80) }];
      });
      if (!links.length) bad('links', 'required');
      return { ...common, title: clip(x.title, 160), description: clip(x.description, 600), logo: media(x.logo, 'logo'), cover: media(x.cover, 'cover'), links };
    }
    case 'event': {
      const out = {
        ...common,
        title: clip(x.title, 160),
        subtitle: clip(x.subtitle, 200),
        organizer: clip(x.organizer, 120),
        start: dateTime(x.start, 'start'),
        end: dateTime(x.end, 'end'),
        all_day: x.all_day === true,
        tz: validTz(x.tz) ? str(x.tz) : 'Africa/Casablanca',
        venue: clip(x.venue, 160),
        address: clip(x.address, 300),
        lat: coord(x.lat, 90, 'lat'),
        lng: coord(x.lng, 180, 'lng'),
        description: clip(x.description, 3000),
        cover: media(x.cover, 'cover'),
        ticket_url: safeUrl(x.ticket_url, 'ticket_url'),
        ticket_label: clip(x.ticket_label, 60),
        website: safeUrl(x.website, 'website'),
      };
      if (!out.title) bad('title', 'required');
      if (!out.start) bad('start', 'required');
      if (out.end && out.end < out.start) bad('end', 'before_start');
      return out;
    }
    case 'app': {
      const out = {
        ...common,
        name: clip(x.name, 120),
        description: clip(x.description, 600),
        logo: media(x.logo, 'logo'),
        ios_url: safeUrl(x.ios_url, 'ios_url'),
        android_url: safeUrl(x.android_url, 'android_url'),
        fallback_url: safeUrl(x.fallback_url, 'fallback_url'),
      };
      if (!out.ios_url && !out.android_url && !out.fallback_url) bad('ios_url', 'required');
      return out;
    }
    case 'whatsapp':
      return { ...common, phone: phone(x.phone, 'phone', true), message: clip(x.message, 1000) };
    case 'email':
      return { ...common, to: email(x.to, 'to', true), subject: clip(x.subject, 200), body: clip(x.body, 1500) };
    case 'phone':
      return { ...common, phone: phone(x.phone, 'phone', true), title: clip(x.title, 120) };
    case 'sms':
      return { ...common, phone: phone(x.phone, 'phone', true), message: clip(x.message, 600) };
    case 'wifi': {
      const enc = ['WPA', 'WEP', 'nopass'].includes(x.encryption) ? x.encryption : 'WPA';
      const out = { ssid: clip(x.ssid, 64), password: enc === 'nopass' ? '' : str(x.password).slice(0, 128), encryption: enc, hidden: x.hidden === true };
      if (!out.ssid) bad('ssid', 'required');
      if (enc !== 'nopass' && !out.password) bad('password', 'required');
      return out;
    }
    case 'text': {
      const text = str(x.text).slice(0, 2500);
      if (!text.trim()) bad('text', 'required');
      return { text };
    }
    default:
      return bad('type');
  }
}

/** Style: a flat object of short values (the admin renderer normalises it again). @param {unknown} s */
function cleanStyle(s) {
  /** @type {Record<string, string | number | boolean>} */
  const out = {};
  if (!s || typeof s !== 'object') return out;
  for (const [k, v] of Object.entries(s).slice(0, 60)) {
    if (!/^[a-zA-Z0-9_]{1,40}$/.test(k)) continue;
    if (typeof v === 'number' && Number.isFinite(v)) out[k] = v;
    else if (typeof v === 'boolean') out[k] = v;
    else if (typeof v === 'string') {
      if (k === 'logo') {
        const u = v.trim();
        if (!u || (u.startsWith('/') && !u.startsWith('//') && !/[<>"'`\\]/.test(u)) || /^https:\/\/[^\s<>"'`]+$/i.test(u)) out[k] = u.slice(0, 1000);
      } else out[k] = v.slice(0, 80);
    }
  }
  return out;
}

/* ------------------------------------------------------------ codes */

// No 0/O, 1/l/I: easy to read aloud or type.
const ALPHABET = '23456789abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ';
const newCode = (len = 7) => Array.from({ length: len }, () => ALPHABET[crypto.randomInt(ALPHABET.length)]).join('');

/** Scan times are stored in UTC: send them as ISO strings ("…Z") so the browser shows local time. */
const utcIso = (/** @type {unknown} */ v) => (v ? `${String(v).slice(0, 19).replace(' ', 'T')}Z` : null);

/** Row => API item. @param {Record<string, any>} r */
function item(r) {
  return {
    id: r.id,
    code: r.code,
    name: r.name,
    type: r.type,
    dynamic: !!r.dynamic,
    content: r.content || {},
    style: r.style || {},
    folder: r.folder,
    client: r.client,
    ref: r.ref,
    active: !!r.active,
    expires_at: r.expires_at,
    created_by: r.created_by,
    created_by_name: r.created_by_name ?? undefined,
    created_at: r.created_at,
    updated_at: r.updated_at,
    ...(r.scans !== undefined ? { scans: Number(r.scans || 0), unique: Number(r.uniq || 0), last_scan_at: utcIso(r.last_scan_at) } : {}),
  };
}

/** Read and validate the editable fields of a code. @param {Record<string, any>} input @param {Record<string, any> | null} existing */
function readInput(input, existing) {
  const type = str(input.type ?? existing?.type);
  if (!TYPES[type]) bad('type');
  const mode = TYPES[type];
  let dynamic = input.dynamic === undefined ? (existing ? !!existing.dynamic : mode !== 'never') : input.dynamic === true;
  if (mode === 'only') dynamic = true;
  if (mode === 'never') dynamic = false;
  // A printed static code cannot become dynamic (its payload is the content itself) and vice versa.
  if (existing && !!existing.dynamic !== dynamic) bad('dynamic', 'locked');
  const name = clip(input.name ?? existing?.name, 190);
  if (!name) bad('name', 'required');
  let expires = input.expires_at === undefined ? existing?.expires_at ?? null : str(input.expires_at).trim() || null;
  if (expires && !/^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}(:\d{2})?)?$/.test(String(expires))) bad('expires_at');
  if (expires && String(expires).length === 10) expires = `${expires} 23:59:59`;
  return {
    type,
    dynamic,
    name,
    content: cleanContent(type, input.content ?? existing?.content ?? {}),
    style: input.style === undefined ? existing?.style ?? {} : cleanStyle(input.style),
    folder: clip(input.folder ?? existing?.folder, 120),
    client: clip(input.client ?? existing?.client, 190),
    active: input.active === undefined ? existing?.active ?? true : input.active !== false,
    expires_at: expires ? String(expires).replace('T', ' ').slice(0, 19) : null,
  };
}

/** Insert with a fresh unique code (retries on the rare collision). */
export async function insertCode(/** @type {ReturnType<typeof readInput>} */ f, /** @type {{ id: number }} */ me, ref = '') {
  for (let attempt = 0; attempt < 6; attempt++) {
    try {
      return await one(
        `INSERT INTO qr_codes (code, name, type, dynamic, content, style, folder, client, ref, active, expires_at, created_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *`,
        [newCode(), f.name, f.type, f.dynamic, JSON.stringify(f.content), JSON.stringify(f.style), f.folder, f.client, ref, f.active, f.expires_at, me.id],
      );
    } catch (e) {
      if (/** @type {any} */ (e)?.code !== '23505' || attempt === 5) throw e;
    }
  }
  return null;
}

/* ------------------------------------------------------------ scans */

const BOT_RE =
  /bot\b|bot\/|crawl|spider|slurp|facebookexternalhit|facebot|facebookcatalog|whatsapp\/|telegrambot|slackbot|slack-imgproxy|twitterbot|linkedinbot|discordbot|skypeuripreview|redditbot|embedly|iframely|vkshare|pinterest|preview|google-inspectiontool|apis-google|googleother|bingbot|bingpreview|applebot|yandex|baidu|duckduck|headless|lighthouse|pagespeed|curl\/|wget|python-|axios|node-fetch|undici|go-http|okhttp|java\/|httpclient|libwww|scrapy|semrush|ahrefs|mj12|dotbot|petalbot|bytespider|amazonbot|gptbot|claudebot|ccbot/i;

/** Link-preview fetchers, crawlers, scripts and prefetches are not scans. */
export function isBotRequest(/** @type {import('node:http').IncomingMessage} */ req) {
  const ua = header(req, 'user-agent');
  if (!ua || ua.length < 12 || BOT_RE.test(ua)) return true;
  const purpose = `${header(req, 'purpose')} ${header(req, 'sec-purpose')} ${header(req, 'x-purpose')} ${header(req, 'x-moz')}`.toLowerCase();
  return /prefetch|preview|prerender/.test(purpose);
}

/** Device, operating system (+ major version), browser and phone brand from the user agent. @param {string} ua @param {import('node:http').IncomingMessage} [req] */
export function parseScanUa(ua, req) {
  const s = ua || '';
  let device = 'desktop';
  if (/iPad|Tablet|PlayBook|Silk|Kindle|(Android(?!.*Mobile))/i.test(s)) device = 'tablet';
  else if (/Mobi|iPhone|iPod|Android|Windows Phone|Opera Mini|KAIOS/i.test(s)) device = 'mobile';
  if (req && header(req, 'sec-ch-ua-mobile') === '?1' && device === 'desktop') device = 'mobile';
  // iPadOS 13+ reports itself as a Mac: a "Macintosh" with touch support cannot be detected from the UA alone.

  let os = 'Other';
  let osVersion = '';
  let m;
  if ((m = s.match(/(?:iPhone|iPad|iPod).*?OS (\d+)[_.]?(\d+)?/))) {
    os = 'iOS';
    osVersion = m[1];
  } else if ((m = s.match(/HarmonyOS[ /]?(\d+)?/i))) {
    os = 'HarmonyOS';
    osVersion = m[1] || '';
  } else if ((m = s.match(/Android[ /]?(\d+)?/))) {
    os = 'Android';
    osVersion = m[1] || '';
  } else if ((m = s.match(/Windows NT (\d+\.\d+)/))) {
    os = 'Windows';
    osVersion = { '10.0': '10/11', '6.3': '8.1', '6.2': '8', '6.1': '7' }[m[1]] || '';
  } else if (/CrOS/.test(s)) os = 'ChromeOS';
  else if ((m = s.match(/Mac OS X (\d+)[_.](\d+)/))) {
    os = 'macOS';
    osVersion = m[1] === '10' ? `10.${m[2]}` : m[1];
  } else if (/KAIOS/i.test(s)) os = 'KaiOS';
  else if (/Linux/.test(s)) os = 'Linux';
  if (req && os === 'Other') {
    const p = header(req, 'sec-ch-ua-platform').replace(/"/g, '');
    if (p) os = p.slice(0, 20);
  }

  let browser = 'Other';
  if (/Instagram/.test(s)) browser = 'Instagram';
  else if (/FBAN|FBAV|FB_IAB|FB4A/.test(s)) browser = 'Facebook';
  else if (/musical_ly|BytedanceWebview|TikTok/i.test(s)) browser = 'TikTok';
  else if (/Snapchat/.test(s)) browser = 'Snapchat';
  else if (/LinkedInApp/.test(s)) browser = 'LinkedIn';
  else if (/Line\//.test(s)) browser = 'LINE';
  else if (/GSA\//.test(s)) browser = 'Google app';
  else if (/SamsungBrowser/.test(s)) browser = 'Samsung Internet';
  else if (/HuaweiBrowser|HBPC/.test(s)) browser = 'Huawei Browser';
  else if (/MiuiBrowser|XiaoMi\/MiuiBrowser/.test(s)) browser = 'Xiaomi Browser';
  else if (/Edg(e|A|iOS)?\//.test(s)) browser = 'Edge';
  else if (/OPR\/|Opera|OPT\//.test(s)) browser = 'Opera';
  else if (/YaBrowser/.test(s)) browser = 'Yandex';
  else if (/Firefox|FxiOS/.test(s)) browser = 'Firefox';
  else if (/CriOS/.test(s)) browser = 'Chrome';
  else if (/Chrome|Chromium/.test(s)) browser = /; wv\)/.test(s) ? 'Android WebView' : 'Chrome';
  else if (/Safari/.test(s)) browser = 'Safari';
  else if (/iPhone|iPad/.test(s)) browser = 'iOS app';

  let brand = '';
  if (device !== 'desktop') {
    const model = req ? header(req, 'sec-ch-ua-model').replace(/"/g, '') : '';
    const t = `${s} ${model}`;
    if (/iPhone|iPad|iPod/.test(t)) brand = 'Apple';
    else if (/Samsung|SM-[A-Z0-9]|GT-|SamsungBrowser/i.test(t)) brand = 'Samsung';
    else if (/Redmi|POCO|Xiaomi|MIUI|\bMi \d|M2\d{3}|2\d{3}[A-Z0-9]{4,}/i.test(t)) brand = 'Xiaomi';
    else if (/HONOR|HNR-|\b(ANY|LGE|VNE|RMO|CRT)-/i.test(t)) brand = 'Honor';
    else if (/HUAWEI|HarmonyOS|\b[A-Z]{3}-(L|AL|TL|LX|NX)\d/i.test(t)) brand = 'Huawei';
    else if (/OPPO|CPH\d{4}/i.test(t)) brand = 'Oppo';
    else if (/realme|RMX\d{4}/i.test(t)) brand = 'Realme';
    else if (/OnePlus|\b(KB|LE|IN|NE|CPH)2\d{3}/i.test(t)) brand = 'OnePlus';
    else if (/vivo|\bV2\d{3}/i.test(t)) brand = 'Vivo';
    else if (/Infinix/i.test(t)) brand = 'Infinix';
    else if (/TECNO/i.test(t)) brand = 'Tecno';
    else if (/itel/i.test(t)) brand = 'itel';
    else if (/Pixel/i.test(t)) brand = 'Google';
    else if (/moto|Motorola|XT\d{4}/i.test(t)) brand = 'Motorola';
    else if (/Nokia|\bTA-\d{4}/i.test(t)) brand = 'Nokia';
    else if (/Sony|Xperia|\b(SO|SOV|XQ)-/i.test(t)) brand = 'Sony';
    else if (/\bLG[-_ ]|LM-[A-Z]/i.test(t)) brand = 'LG';
    else if (/ZTE|Blade/i.test(t)) brand = 'ZTE';
    else if (/Lenovo/i.test(t)) brand = 'Lenovo';
    else if (/Android/.test(t)) brand = 'Android';
  }
  return { device, os, osVersion, browser, brand };
}

/** @type {{ day: string, salt: string } | null} */
let saltCache = null;

async function scannerHash(/** @type {import('node:http').IncomingMessage} */ req) {
  const day = new Date().toISOString().slice(0, 10);
  if (!saltCache || saltCache.day !== day) {
    saltCache = { day, salt: crypto.createHash('sha256').update(`psi-qr|${await getSessionSecret()}|${day}`).digest('hex') };
  }
  return crypto.createHash('sha256').update(`${saltCache.salt}|${clientIp(req)}|${header(req, 'user-agent')}`).digest('hex').slice(0, 32);
}

/** Geo headers set by Vercel (empty in local development). */
function geo(/** @type {import('node:http').IncomingMessage} */ req) {
  const dec = (/** @type {string} */ v) => {
    try {
      return decodeURIComponent(v);
    } catch {
      return v;
    }
  };
  const country = header(req, 'x-vercel-ip-country').toUpperCase();
  return {
    country: /^[A-Z]{2}$/.test(country) && country !== 'XX' ? country : '',
    region: clip(dec(header(req, 'x-vercel-ip-country-region')), 80),
    city: clip(dec(header(req, 'x-vercel-ip-city')), 100),
  };
}

/** One scan. Reloads by the same scanner within 10 seconds are ignored; `unique_day` marks the first scan of the day. */
async function recordScan(/** @type {import('node:http').IncomingMessage} */ req, /** @type {number} */ qrId) {
  const ua = header(req, 'user-agent');
  const { device, os, osVersion, browser, brand } = parseScanUa(ua, req);
  const g = geo(req);
  const lang = (header(req, 'accept-language').split(',')[0] || '').trim().slice(0, 2).toLowerCase().replace(/[^a-z]/g, '');
  const hash = await scannerHash(req);
  await query(
    `INSERT INTO qr_scans (qr_id, country, region, city, device, os, os_version, browser, brand, lang, ip_hash, unique_day)
     SELECT $1::int, $2::varchar, $3::varchar, $4::varchar, $5::varchar, $6::varchar, $7::varchar, $8::varchar, $9::varchar, $10::varchar, $11::varchar,
            NOT EXISTS (SELECT 1 FROM qr_scans WHERE qr_id = $1::int AND ip_hash = $11::varchar)
      WHERE NOT EXISTS (SELECT 1 FROM qr_scans WHERE qr_id = $1::int AND ip_hash = $11::varchar AND created_at > (now() AT TIME ZONE 'utc') - INTERVAL '10 seconds')`,
    [qrId, g.country, g.region, g.city, device, os, osVersion, browser, brand, lang, hash],
  );
}

/* ------------------------------------------------------------ public /q/<code> */

/** Language of the landing pages: the code's own setting, then the site cookie, then Accept-Language. */
function pageLang(/** @type {import('node:http').IncomingMessage} */ req, /** @type {Record<string, any>} */ content) {
  if (['fr', 'en', 'ar'].includes(content?.lang)) return /** @type {'fr' | 'en' | 'ar'} */ (content.lang);
  const c = cookies(req).psi_lang;
  if (c === 'fr' || c === 'en' || c === 'ar') return c;
  for (const part of header(req, 'accept-language').toLowerCase().split(',')) {
    const tag = part.trim().slice(0, 2);
    if (tag === 'fr' || tag === 'en' || tag === 'ar') return tag;
  }
  return 'fr';
}

function sendHtml(/** @type {import('node:http').ServerResponse} */ res, /** @type {number} */ status, /** @type {string} */ html, /** @type {string} */ nonce) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader(
    'Content-Security-Policy',
    `default-src 'none'; img-src * data: blob:; media-src * blob:; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'; frame-src https://www.youtube-nocookie.com https://player.vimeo.com https://www.openstreetmap.org; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
  );
  res.end(html);
}

function redirect(/** @type {import('node:http').ServerResponse} */ res, /** @type {string} */ url) {
  res.statusCode = 302;
  res.setHeader('Location', url);
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.setHeader('Referrer-Policy', 'no-referrer-when-downgrade');
  res.end();
}

/** Only http(s) (and the few app schemes of the types) ever leave as a redirect. */
const redirectable = (/** @type {string} */ u) => /^https?:\/\//i.test(u);

/**
 * Public scan endpoint: /q/<code>[/vcf|/ics]. Returns true when it answered the request.
 * @param {import('node:http').IncomingMessage} req
 * @param {import('node:http').ServerResponse} res
 * @param {string[]} segments path segments after "q"
 */
export async function qrPublicPage(req, res, segments) {
  const method = req.method || 'GET';
  const origin = originOf(req);
  const nonce = crypto.randomBytes(12).toString('base64');
  const code = segments[0] || '';
  const sub = segments[1] || '';
  const fallbackLang = pageLang(req, {});
  if (method !== 'GET' && method !== 'HEAD') {
    res.statusCode = 405;
    res.setHeader('Allow', 'GET, HEAD');
    res.end();
    return true;
  }
  if (!/^[A-Za-z0-9]{4,16}$/.test(code) || segments.length > 2 || (sub && sub !== 'vcf' && sub !== 'ics')) {
    sendHtml(res, 404, statePage(fallbackLang, 'notFound', origin, nonce), nonce);
    return true;
  }
  const row = await one(
    'SELECT id, code, name, type, dynamic, content, active, ref, (expires_at IS NOT NULL AND expires_at < LOCALTIMESTAMP) AS expired FROM qr_codes WHERE code = $1',
    [code],
  );
  if (!row || !row.dynamic) {
    sendHtml(res, 404, statePage(fallbackLang, 'notFound', origin, nonce), nonce);
    return true;
  }
  /** @type {Record<string, any>} */
  const c = row.content || {};
  // Card of a team member (team-card.js): always the current photo of the Team page or the account.
  if (/^user:\d+$/.test(row.ref)) {
    const who = await one(`SELECT COALESCE(NULLIF(t.photo, ''), u.avatar, '') AS photo FROM users u LEFT JOIN team t ON t.id = u.team_id WHERE u.id = $1`, [Number(row.ref.slice(5))]);
    c.photo = who?.photo || '';
  }
  const lang = pageLang(req, c);
  if (!row.active) {
    sendHtml(res, 410, statePage(lang, 'disabled', origin, nonce), nonce);
    return true;
  }
  if (row.expired) {
    sendHtml(res, 410, statePage(lang, 'expired', origin, nonce), nonce);
    return true;
  }

  // Downloads linked from the landing pages (not counted as scans).
  if (sub === 'vcf') {
    if (row.type !== 'vcard') {
      sendHtml(res, 404, statePage(lang, 'notFound', origin, nonce), nonce);
      return true;
    }
    const fileName = ([c.first_name, c.last_name].filter(Boolean).join('-') || c.org || 'contact').normalize('NFKD').replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '') || 'contact';
    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/vcard; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}.vcf"`);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Robots-Tag', 'noindex');
    res.end(method === 'HEAD' ? undefined : buildVcard(c, origin));
    return true;
  }
  if (sub === 'ics') {
    const ics = row.type === 'event' ? buildIcs(c, { code: row.code, origin, name: row.name }) : '';
    if (!ics) {
      sendHtml(res, 404, statePage(lang, 'notFound', origin, nonce), nonce);
      return true;
    }
    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="event-${row.code}.ics"`);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Robots-Tag', 'noindex');
    res.end(method === 'HEAD' ? undefined : ics);
    return true;
  }

  // Count the scan without holding the response (the platform keeps the function alive for it).
  if (method === 'GET' && !isBotRequest(req)) {
    waitUntil(recordScan(req, row.id).catch((err) => console.error('PSIPROD qr scan:', /** @type {Error} */ (err)?.message)));
  }

  const ctx = { lang, origin, code: row.code, nonce, name: row.name };
  const ua = header(req, 'user-agent');
  switch (row.type) {
    case 'url':
      if (redirectable(abs(origin, c.url))) return redirect(res, abs(origin, c.url)), true;
      break;
    case 'pdf':
      if (redirectable(abs(origin, c.file))) return redirect(res, abs(origin, c.file)), true;
      break;
    case 'video':
      if (c.mode !== 'page' && redirectable(abs(origin, c.url))) return redirect(res, abs(origin, c.url)), true;
      sendHtml(res, 200, videoPage(ctx, c), nonce);
      return true;
    case 'whatsapp': {
      const n = String(c.phone || '').replace(/\D/g, '');
      return redirect(res, `https://wa.me/${n}${c.message ? `?text=${encodeURIComponent(c.message)}` : ''}`), true;
    }
    case 'app': {
      const target = /iPhone|iPad|iPod/.test(ua) ? c.ios_url : /Android/.test(ua) ? c.android_url : '';
      if (target && redirectable(target)) return redirect(res, target), true;
      sendHtml(res, 200, appPage(ctx, c), nonce);
      return true;
    }
    case 'vcard':
      sendHtml(res, 200, vcardPage(ctx, c), nonce);
      return true;
    case 'event':
      sendHtml(res, 200, eventPage(ctx, c), nonce);
      return true;
    case 'location':
      sendHtml(res, 200, locationPage(ctx, c), nonce);
      return true;
    case 'links':
      sendHtml(res, 200, linksPage(ctx, c), nonce);
      return true;
    case 'images':
      sendHtml(res, 200, imagesPage(ctx, c), nonce);
      return true;
    case 'email':
    case 'phone':
    case 'sms':
      sendHtml(res, 200, actionPage(ctx, row.type, c), nonce);
      return true;
    default:
      break;
  }
  sendHtml(res, 404, statePage(lang, 'notFound', origin, nonce), nonce);
  return true;
}

/* ------------------------------------------------------------ analytics */

const DEFAULT_TZ = 'Africa/Casablanca';
const ymd = (/** @type {Date} */ d) => d.toISOString().slice(0, 10);
const isDay = (/** @type {string} */ s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));

/** Today's date (YYYY-MM-DD) in a time zone. */
function todayIn(/** @type {string} */ tz) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

/** UTC "YYYY-MM-DD HH:MM:SS" of local midnight of a day in `tz`. */
async function utcMidnight(/** @type {string} */ day, /** @type {string} */ tz) {
  const d = localToUtc(`${day}T00:00`, tz);
  return (d || new Date(`${day}T00:00:00Z`)).toISOString().slice(0, 19).replace('T', ' ');
}

const addDays = (/** @type {string} */ day, /** @type {number} */ n) => {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return ymd(d);
};

/** Filters of the analytics endpoints. @param {Record<string, any>} q */
async function reportFilter(q) {
  const tz = validTz(str(q.tz)) ? str(q.tz) : DEFAULT_TZ;
  const today = todayIn(tz);
  let to = isDay(str(q.to)) ? str(q.to) : today;
  let from = isDay(str(q.from)) ? str(q.from) : addDays(to, -29);
  if (from > to) [from, to] = [to, from];
  // At most ~5 years in one report.
  if (Date.parse(to) - Date.parse(from) > 1830 * 86_400_000) from = addDays(to, -1830);
  const qrId = /^\d+$/.test(str(q.qr)) ? Number(str(q.qr)) : null;
  const folder = clip(q.folder, 120);
  const a = await utcMidnight(from, tz);
  const z = await utcMidnight(addDays(to, 1), tz);
  /** @type {unknown[]} */
  const params = [a, z];
  const where = ['s.created_at >= $1', 's.created_at < $2'];
  if (qrId) {
    params.push(qrId);
    where.push(`s.qr_id = $${params.length}`);
  } else if (folder) {
    params.push(folder);
    where.push(`s.qr_id IN (SELECT id FROM qr_codes WHERE folder = $${params.length})`);
  }
  params.push(tz);
  const tzP = `$${params.length}`;
  // Every query of the report gets the same parameters: reference the time zone in the filter too.
  where.push(`${tzP}::text <> ''`);
  return { tz, from, to, today, qrId, folder, params, where: where.join(' AND '), local: `((s.created_at AT TIME ZONE 'UTC') AT TIME ZONE ${tzP})` };
}

/** Buckets of the series between two days. */
function buckets(/** @type {string} */ from, /** @type {string} */ to, /** @type {'day' | 'week' | 'month'} */ unit) {
  const out = [];
  if (unit === 'month') {
    let d = new Date(`${from.slice(0, 7)}-01T12:00:00Z`);
    while (ymd(d).slice(0, 7) <= to.slice(0, 7) && out.length < 120) {
      out.push(ymd(d).slice(0, 7) + '-01');
      d = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1, 12));
    }
    return out;
  }
  if (unit === 'week') {
    const d = new Date(`${from}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); // Monday
    while (ymd(d) <= to && out.length < 300) {
      out.push(ymd(d));
      d.setUTCDate(d.getUTCDate() + 7);
    }
    return out;
  }
  for (let d = from; d <= to && out.length < 1900; d = addDays(d, 1)) out.push(d);
  return out;
}

/** Full report for the analytics page and the printable report. @param {Record<string, any>} q */
async function report(q) {
  const f = await reportFilter(q);
  const days = Math.round((Date.parse(f.to) - Date.parse(f.from)) / 86_400_000) + 1;
  /** @type {'day' | 'week' | 'month'} */
  const unit = q.unit === 'week' || q.unit === 'month' ? q.unit : days > 120 ? 'week' : 'day';
  const base = `FROM qr_scans s WHERE ${f.where}`;
  const P = f.params;
  const trunc = unit === 'day' ? 'day' : unit;

  const breakdown = async (/** @type {string} */ col, limit = 12) =>
    (
      await rows(
        `SELECT ${col} AS label, COUNT(*) AS scans, COUNT(*) FILTER (WHERE s.unique_day) AS uniq ${base} AND ${col} <> '' GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT ${limit}`,
        P,
      )
    ).map((r) => ({ label: String(r.label), scans: Number(r.scans), unique: Number(r.uniq) }));

  // Previous period of the same length (for the deltas).
  const prevFrom = addDays(f.from, -days);
  const prevA = await utcMidnight(prevFrom, f.tz);
  const scopeWhere = f.qrId ? 'AND s.qr_id = $3' : f.folder ? 'AND s.qr_id IN (SELECT id FROM qr_codes WHERE folder = $3)' : '';
  const scopeParams = f.qrId ? [f.qrId] : f.folder ? [f.folder] : [];

  const [totals, prev, series, countries, cities, devices, os, browsers, brands, langs, heat, codes, types, nowTotals, regions] = await Promise.all([
    one(`SELECT COUNT(*) AS scans, COUNT(*) FILTER (WHERE s.unique_day) AS uniq, MIN(s.created_at) AS first, MAX(s.created_at) AS last ${base}`, P),
    one(`SELECT COUNT(*) AS scans, COUNT(*) FILTER (WHERE s.unique_day) AS uniq FROM qr_scans s WHERE s.created_at >= $1 AND s.created_at < $2 ${scopeWhere}`, [prevA, P[0], ...scopeParams]),
    rows(`SELECT to_char(date_trunc('${trunc}', ${f.local}), 'YYYY-MM-DD') AS b, COUNT(*) AS scans, COUNT(*) FILTER (WHERE s.unique_day) AS uniq ${base} GROUP BY 1`, P),
    breakdown('s.country', 250),
    rows(`SELECT s.city AS label, s.country, COUNT(*) AS scans, COUNT(*) FILTER (WHERE s.unique_day) AS uniq ${base} AND s.city <> '' GROUP BY 1, 2 ORDER BY 3 DESC, 1 LIMIT 50`, P),
    breakdown('s.device'),
    breakdown('s.os'),
    breakdown('s.browser', 15),
    breakdown('s.brand', 15),
    breakdown('s.lang', 15),
    rows(`SELECT EXTRACT(ISODOW FROM ${f.local})::int AS dow, EXTRACT(HOUR FROM ${f.local})::int AS h, COUNT(*) AS n ${base} GROUP BY 1, 2`, P),
    f.qrId
      ? Promise.resolve([])
      : rows(
          `SELECT q.id, q.name, q.type, q.code, q.folder, COUNT(*) AS scans, COUNT(*) FILTER (WHERE s.unique_day) AS uniq ${base.replace('FROM qr_scans s', 'FROM qr_scans s JOIN qr_codes q ON q.id = s.qr_id')} GROUP BY 1 ORDER BY 6 DESC LIMIT 25`,
          P,
        ),
    f.qrId
      ? Promise.resolve([])
      : rows(`SELECT q.type AS label, COUNT(*) AS scans ${base.replace('FROM qr_scans s', 'FROM qr_scans s JOIN qr_codes q ON q.id = s.qr_id')} GROUP BY 1 ORDER BY 2 DESC`, P),
    (async () => {
      const t0 = await utcMidnight(f.today, f.tz);
      const t7 = await utcMidnight(addDays(f.today, -6), f.tz);
      const t30 = await utcMidnight(addDays(f.today, -29), f.tz);
      const sp = scopeParams.length ? [t0, t7, t30, ...scopeParams] : [t0, t7, t30];
      const sw = f.qrId ? 'WHERE s.qr_id = $4' : f.folder ? 'WHERE s.qr_id IN (SELECT id FROM qr_codes WHERE folder = $4)' : '';
      return one(
        `SELECT COUNT(*) AS total, COUNT(*) FILTER (WHERE s.created_at >= $1) AS today, COUNT(*) FILTER (WHERE s.created_at >= $2) AS d7,
                COUNT(*) FILTER (WHERE s.created_at >= $3) AS d30, MAX(s.created_at) AS last FROM qr_scans s ${sw}`,
        sp,
      );
    })(),
    rows(`SELECT s.region AS label, s.country, COUNT(*) AS scans ${base} AND s.region <> '' GROUP BY 1, 2 ORDER BY 3 DESC LIMIT 20`, P),
  ]);

  /** @type {Record<string, any>} */
  const by = Object.fromEntries(series.map((r) => [r.b, r]));
  const heatGrid = Array.from({ length: 7 }, () => new Array(24).fill(0));
  for (const r of heat) heatGrid[Number(r.dow) - 1][Number(r.h)] = Number(r.n);
  const scans = Number(totals?.scans || 0);
  const toLocal = utcIso;
  const osFamilies = os;
  const osVersions = await rows(
    `SELECT s.os || CASE WHEN s.os_version <> '' THEN ' ' || s.os_version ELSE '' END AS label, COUNT(*) AS scans ${base} AND s.os <> 'Other' GROUP BY 1 ORDER BY 2 DESC LIMIT 12`,
    P,
  );
  let qr = null;
  if (f.qrId) {
    const r = await one('SELECT * FROM qr_codes WHERE id = $1', [f.qrId]);
    if (!r) fail(404, 'not_found');
    qr = item(r);
  }
  return {
    from: f.from,
    to: f.to,
    tz: f.tz,
    unit,
    days,
    qr,
    folder: f.folder,
    totals: { scans, unique: Number(totals?.uniq || 0), first_scan_at: toLocal(totals?.first), last_scan_at: toLocal(totals?.last) },
    previous: { from: prevFrom, to: addDays(f.from, -1), scans: Number(prev?.scans || 0), unique: Number(prev?.uniq || 0) },
    now: { total: Number(nowTotals?.total || 0), today: Number(nowTotals?.today || 0), d7: Number(nowTotals?.d7 || 0), d30: Number(nowTotals?.d30 || 0), last_scan_at: toLocal(nowTotals?.last) },
    series: buckets(f.from, f.to, unit).map((b) => ({ date: b, scans: Number(by[b]?.scans || 0), unique: Number(by[b]?.uniq || 0) })),
    countries,
    regions: regions.map((r) => ({ label: String(r.label), country: String(r.country), scans: Number(r.scans) })),
    cities: cities.map((r) => ({ label: String(r.label), country: String(r.country), scans: Number(r.scans), unique: Number(r.uniq) })),
    devices,
    os: osFamilies,
    os_versions: osVersions.map((r) => ({ label: String(r.label), scans: Number(r.scans) })),
    browsers,
    brands,
    languages: langs,
    heat: heatGrid,
    codes: codes.map((r) => ({ id: r.id, name: r.name, type: r.type, code: r.code, folder: r.folder, scans: Number(r.scans), unique: Number(r.uniq) })),
    types: types.map((r) => ({ label: String(r.label), scans: Number(r.scans) })),
  };
}

/** CSV cell: quoted, and neutralised against spreadsheet formula injection. */
const csvCell = (/** @type {unknown} */ v) => {
  let s = v == null ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
};

/* ------------------------------------------------------------ admin router */

/**
 * @param {import('node:http').IncomingMessage & { body?: unknown }} req
 * @param {import('node:http').ServerResponse} res
 * @param {{ id: number, role: string, name?: string }} me
 * @param {string[]} seg
 * @param {string} method
 */
export async function qrAdminRoute(req, res, me, seg, method) {
  const sub = seg[2] || '';
  const id = /^\d+$/.test(sub) ? Number(sub) : null;
  const action = seg[3] || '';

  // ---- list
  if (!sub && method === 'GET') {
    const tz = DEFAULT_TZ;
    const since = await utcMidnight(addDays(todayIn(tz), -6), tz);
    const [list, spark] = await Promise.all([
      rows(
        `SELECT q.*, u.name AS created_by_name, COALESCE(s.scans, 0) AS scans, COALESCE(s.uniq, 0) AS uniq, s.last_scan_at
           FROM qr_codes q
           LEFT JOIN users u ON u.id = q.created_by
           LEFT JOIN (SELECT qr_id, COUNT(*) AS scans, COUNT(*) FILTER (WHERE unique_day) AS uniq, MAX(created_at) AS last_scan_at FROM qr_scans GROUP BY qr_id) s ON s.qr_id = q.id
          ORDER BY q.updated_at DESC, q.id DESC`,
      ),
      rows(
        `SELECT qr_id, to_char((created_at AT TIME ZONE 'UTC') AT TIME ZONE $2, 'YYYY-MM-DD') AS d, COUNT(*) AS n FROM qr_scans WHERE created_at >= $1 GROUP BY 1, 2`,
        [since, tz],
      ),
    ]);
    const days = buckets(addDays(todayIn(tz), -6), todayIn(tz), 'day');
    /** @type {Map<number, number[]>} */
    const sp = new Map();
    for (const r of spark) {
      const arr = sp.get(r.qr_id) || new Array(7).fill(0);
      const i = days.indexOf(r.d);
      if (i >= 0) arr[i] = Number(r.n);
      sp.set(r.qr_id, arr);
    }
    const items = list.map((r) => ({ ...item(r), last7: sp.get(r.id) || new Array(7).fill(0) }));
    const folders = [...new Set(items.map((i) => i.folder).filter(Boolean))].sort((a, b) => a.localeCompare(b));
    return sendJson(res, 200, { items, folders, days });
  }

  // ---- create
  if (!sub && method === 'POST') {
    const f = readInput(await jsonBody(req), null);
    const r = await insertCode(f, me);
    if (!r) fail(500, 'server_error');
    await logActivity(me, 'created', 'qr', r.id, `${r.name} — /q/${r.code}`);
    return sendJson(res, 201, { item: item(r) });
  }

  // ---- analytics
  if (sub === 'analytics' && method === 'GET' && !action) return sendJson(res, 200, await report(queryOf(req)));
  if (sub === 'analytics' && action === 'export' && method === 'GET') {
    const f = await reportFilter(queryOf(req));
    const list = await rows(
      `SELECT s.id, to_char(${f.local}, 'YYYY-MM-DD HH24:MI:SS') AS at, q.code, q.name, q.type, s.country, s.region, s.city, s.device, s.os, s.os_version, s.browser, s.brand, s.lang, s.unique_day
         FROM qr_scans s JOIN qr_codes q ON q.id = s.qr_id WHERE ${f.where} ORDER BY s.created_at DESC, s.id DESC LIMIT 200000`,
      f.params,
    );
    const head = ['scan_id', `date_time (${f.tz})`, 'qr_code', 'qr_name', 'type', 'country', 'region', 'city', 'device', 'os', 'os_version', 'browser', 'brand', 'language', 'first_scan_of_day'];
    const lines = [head.map(csvCell).join(','), ...list.map((r) => [r.id, r.at, r.code, r.name, r.type, r.country, r.region, r.city, r.device, r.os, r.os_version, r.browser, r.brand, r.lang, r.unique_day ? 'yes' : 'no'].map(csvCell).join(','))];
    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="psiprod-qr-scans-${f.from}_${f.to}.csv"`);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.end(`\uFEFF${lines.join('\r\n')}\r\n`);
    return;
  }

  // ---- badge sources
  if (sub === 'people' && method === 'GET') {
    const team = can(me.role, 'content')
      ? (await rows(`SELECT id, name, role_fr, role_en, role_ar, department, photo FROM team WHERE active = true ORDER BY sort ASC, id ASC`)).map((r) => ({
          id: r.id,
          name: r.name,
          role: { fr: r.role_fr, en: r.role_en, ar: r.role_ar },
          department: r.department,
          photo: r.photo,
        }))
      : [];
    let staff = null;
    if (can(me.role, 'staff')) {
      staff = (
        await rows(`SELECT id, name, role, department, photo, phone, email, matricule, status FROM biz_staff WHERE status <> 'left' ORDER BY name ASC`).catch(() => [])
      ).map((r) => ({ id: r.id, name: r.name, role: r.role, department: r.department, photo: r.photo, phone: r.phone, email: r.email, matricule: r.matricule, status: r.status }));
    }
    const codes = await rows(`SELECT id, code, ref, name FROM qr_codes WHERE ref <> ''`);
    return sendJson(res, 200, { team, staff, codes: codes.map((r) => ({ id: r.id, code: r.code, ref: r.ref })) });
  }

  // ---- badge vCard code (create or update by person)
  if (sub === 'badge' && method === 'POST') {
    const input = await jsonBody(req);
    const ref = str(input.ref);
    if (!/^(staff|team|custom):[A-Za-z0-9_-]{1,40}$/.test(ref)) bad('ref');
    if (ref.startsWith('staff:') && !can(me.role, 'staff')) fail(403, 'forbidden');
    const existing = await one('SELECT * FROM qr_codes WHERE ref = $1 ORDER BY id LIMIT 1', [ref]);
    if (existing) {
      const f = readInput({ ...input, type: 'vcard', dynamic: true, folder: existing.folder, style: existing.style }, existing);
      const r = await one(`UPDATE qr_codes SET name = $1, content = $2, updated_at = LOCALTIMESTAMP(0) WHERE id = $3 RETURNING *`, [f.name, JSON.stringify(f.content), existing.id]);
      return sendJson(res, 200, { item: item(r) });
    }
    const f = readInput({ ...input, type: 'vcard', dynamic: true, folder: clip(input.folder, 120) || 'Badges' }, null);
    const r = await insertCode(f, me, ref);
    if (!r) fail(500, 'server_error');
    await logActivity(me, 'created', 'qr', r.id, `${r.name} — /q/${r.code} (badge)`);
    return sendJson(res, 201, { item: item(r) });
  }

  if (!id) return fail(404, 'not_found');
  const existing = await one('SELECT * FROM qr_codes WHERE id = $1', [id]);
  if (!existing) return fail(404, 'not_found');

  if (!action && method === 'GET') return sendJson(res, 200, { item: item(existing) });

  if (!action && method === 'PUT') {
    const f = readInput(await jsonBody(req), existing);
    const r = await one(
      `UPDATE qr_codes SET name = $1, type = $2, content = $3, style = $4, folder = $5, client = $6, active = $7, expires_at = $8, updated_at = LOCALTIMESTAMP(0)
        WHERE id = $9 RETURNING *`,
      [f.name, f.type, JSON.stringify(f.content), JSON.stringify(f.style), f.folder, f.client, f.active, f.expires_at, id],
    );
    await logActivity(me, 'updated', 'qr', id, `${f.name} — /q/${existing.code}`);
    return sendJson(res, 200, { item: item(r) });
  }

  if (!action && method === 'PATCH') {
    const input = await jsonBody(req);
    const active = input.active === undefined ? existing.active : input.active !== false;
    const folder = input.folder === undefined ? existing.folder : clip(input.folder, 120);
    const name = input.name === undefined ? existing.name : clip(input.name, 190) || existing.name;
    const r = await one(`UPDATE qr_codes SET active = $1, folder = $2, name = $3, updated_at = LOCALTIMESTAMP(0) WHERE id = $4 RETURNING *`, [active, folder, name, id]);
    if (active !== existing.active) await logActivity(me, active ? 'enabled' : 'disabled', 'qr', id, `${name} — /q/${existing.code}`);
    return sendJson(res, 200, { item: item(r) });
  }

  if (!action && method === 'DELETE') {
    await query('DELETE FROM qr_codes WHERE id = $1', [id]);
    await logActivity(me, 'deleted', 'qr', id, `${existing.name} — /q/${existing.code}`);
    return sendJson(res, 200, { ok: true });
  }

  if (action === 'duplicate' && method === 'POST') {
    const f = readInput({ name: `${existing.name} (copie)`.slice(0, 190) }, existing);
    const r = await insertCode(f, me);
    if (!r) fail(500, 'server_error');
    await logActivity(me, 'created', 'qr', r.id, `${r.name} — /q/${r.code}`);
    return sendJson(res, 201, { item: item(r) });
  }

  return fail(404, 'not_found');
}
