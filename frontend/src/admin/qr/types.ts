/**
 * QR code studio: the types of codes, what each one encodes, and the defaults of their content.
 * Dynamic codes encode the short link https://<site>/q/<code> (editable later, scans counted);
 * static codes encode the content itself (Wi-Fi, text, vCard…), cannot be changed once printed and are not tracked.
 */
import { DEFAULT_STYLE, normalizeStyle, type QrStyle } from "./render";

export type QrType = "url" | "vcard" | "images" | "pdf" | "video" | "location" | "links" | "event" | "app" | "whatsapp" | "email" | "phone" | "sms" | "wifi" | "text";

export type QrContent = Record<string, any>;

export type QrItem = {
  id: number;
  code: string;
  name: string;
  type: QrType;
  dynamic: boolean;
  content: QrContent;
  style: Partial<QrStyle>;
  folder: string;
  client: string;
  ref: string;
  active: boolean;
  expires_at: string | null;
  created_by_name?: string;
  created_at: string;
  updated_at: string;
  scans?: number;
  unique?: number;
  last_scan_at?: string | null;
  last7?: number[];
};

export type TypeDef = {
  id: QrType;
  label: string;
  hint: string;
  icon: string;
  /** both = dynamic or static; only = always dynamic; never = static only */
  mode: "both" | "only" | "never";
};

/** Order of the "choose a type" grid. Labels are French source strings (translated with tr()). */
export const QR_TYPES: TypeDef[] = [
  { id: "url", label: "Lien / site web", hint: "Redirige vers une page web", icon: "link", mode: "both" },
  { id: "vcard", label: "Carte de visite", hint: "Contact à enregistrer (vCard)", icon: "vcard", mode: "both" },
  { id: "event", label: "Événement", hint: "Festival, concert, salon, conférence", icon: "event", mode: "only" },
  { id: "links", label: "Réseaux sociaux", hint: "Page de liens (link in bio)", icon: "links", mode: "only" },
  { id: "images", label: "Galerie d'images", hint: "Photos affichées une par une", icon: "images", mode: "only" },
  { id: "pdf", label: "PDF / fichier", hint: "Brochure, menu, catalogue", icon: "pdf", mode: "both" },
  { id: "video", label: "Vidéo", hint: "YouTube, Vimeo ou fichier vidéo", icon: "video", mode: "both" },
  { id: "location", label: "Localisation", hint: "Google Maps, Waze, Plans", icon: "pin", mode: "both" },
  { id: "app", label: "Application", hint: "App Store et Google Play", icon: "app", mode: "only" },
  { id: "whatsapp", label: "WhatsApp", hint: "Ouvre une discussion", icon: "whatsapp", mode: "both" },
  { id: "email", label: "E-mail", hint: "Message pré-rempli", icon: "mail", mode: "both" },
  { id: "phone", label: "Téléphone", hint: "Lance un appel", icon: "phone", mode: "both" },
  { id: "sms", label: "SMS", hint: "Message pré-rempli", icon: "sms", mode: "both" },
  { id: "wifi", label: "Wi-Fi", hint: "Connexion au réseau en un scan", icon: "wifi", mode: "never" },
  { id: "text", label: "Texte", hint: "Texte brut affiché par le téléphone", icon: "text", mode: "never" },
];

export const typeDef = (t: string) => QR_TYPES.find((x) => x.id === t) ?? QR_TYPES[0];

/** Starting content of a new code of each type. */
export function defaultContent(type: QrType): QrContent {
  switch (type) {
    case "url":
      return { url: "" };
    case "vcard":
      return { first_name: "", last_name: "", org: "PSIPROD", title: "", mobile: "", phone: "", whatsapp: "", email: "", website: "https://www.psiprod.com", linkedin: "", address: "", zip: "", city: "Casablanca", country: "Maroc", note: "", photo: "" };
    case "images":
      return { title: "", description: "", images: [], button_label: "", button_url: "" };
    case "pdf":
      return { title: "", file: "" };
    case "video":
      return { title: "", description: "", url: "", mode: "redirect", button_label: "", button_url: "" };
    case "location":
      return { name: "", address: "", lat: "", lng: "", maps_url: "", note: "", format: "maps" };
    case "links":
      return { title: "", description: "", logo: "", cover: "", links: [{ kind: "instagram", url: "", label: "" }] };
    case "event":
      return { title: "", subtitle: "", organizer: "PSIPROD", start: "", end: "", all_day: false, tz: "Africa/Casablanca", venue: "", address: "", lat: "", lng: "", description: "", cover: "", ticket_url: "", ticket_label: "", website: "" };
    case "app":
      return { name: "", description: "", logo: "", ios_url: "", android_url: "", fallback_url: "" };
    case "whatsapp":
      return { phone: "", message: "" };
    case "email":
      return { to: "", subject: "", body: "" };
    case "phone":
      return { phone: "", title: "" };
    case "sms":
      return { phone: "", message: "" };
    case "wifi":
      return { ssid: "", password: "", encryption: "WPA", hidden: false };
    case "text":
      return { text: "" };
  }
}

/* ------------------------------------------------------------ payloads */

const abs = (origin: string, p: unknown) => {
  const s = String(p ?? "").trim();
  return s.startsWith("/") && !s.startsWith("//") ? origin + s : s;
};
const digits = (s: unknown) => String(s ?? "").replace(/[^\d+]/g, "");

const vEsc = (s: unknown) => String(s ?? "").replace(/\\/g, "\\\\").replace(/\r?\n/g, "\\n").replace(/;/g, "\\;").replace(/,/g, "\\,");

/** vCard 3.0 (same as the server's .vcf, without the photo: it would not fit in a code). */
export function vcardText(c: QrContent, origin: string) {
  const l = ["BEGIN:VCARD", "VERSION:3.0", `N:${vEsc(c.last_name)};${vEsc(c.first_name)};;;`, `FN:${vEsc([c.first_name, c.last_name].filter(Boolean).join(" ") || c.org || "Contact")}`];
  if (c.org) l.push(`ORG:${vEsc(c.org)}${c.department ? `;${vEsc(c.department)}` : ""}`);
  if (c.title) l.push(`TITLE:${vEsc(c.title)}`);
  if (c.mobile) l.push(`TEL;TYPE=CELL:${vEsc(c.mobile)}`);
  if (c.phone) l.push(`TEL;TYPE=WORK:${vEsc(c.phone)}`);
  if (c.email) l.push(`EMAIL:${vEsc(c.email)}`);
  if (c.website) l.push(`URL:${vEsc(abs(origin, c.website))}`);
  if (c.address || c.city || c.country) l.push(`ADR;TYPE=WORK:;;${vEsc(c.address)};${vEsc(c.city)};;${vEsc(c.zip)};${vEsc(c.country)}`);
  if (c.note) l.push(`NOTE:${vEsc(c.note)}`);
  l.push("END:VCARD");
  return l.join("\n");
}

/** Wi-Fi network string (ZXing format): special characters escaped with a backslash. */
export function wifiText(c: QrContent) {
  const esc = (s: unknown) => String(s ?? "").replace(/([\\;,:"])/g, "\\$1");
  const enc = c.encryption === "nopass" ? "nopass" : c.encryption === "WEP" ? "WEP" : "WPA";
  return `WIFI:T:${enc};S:${esc(c.ssid)};${enc === "nopass" ? "" : `P:${esc(c.password)};`}${c.hidden ? "H:true;" : ""};`;
}

/** What a static code encodes. */
export function staticPayload(type: QrType, c: QrContent, origin: string): string {
  switch (type) {
    case "url":
      return abs(origin, c.url);
    case "vcard":
      return vcardText(c, origin);
    case "pdf":
      return abs(origin, c.file);
    case "video":
      return abs(origin, c.url);
    case "location": {
      const hasXY = c.lat !== "" && c.lat != null && c.lng !== "" && c.lng != null;
      if (c.format === "geo") return hasXY ? `geo:${c.lat},${c.lng}${c.name ? `?q=${c.lat},${c.lng}(${encodeURIComponent(c.name)})` : ""}` : `geo:0,0?q=${encodeURIComponent(c.address || "")}`;
      if (c.maps_url) return String(c.maps_url);
      return `https://www.google.com/maps/search/?api=1&query=${hasXY ? `${c.lat},${c.lng}` : encodeURIComponent(c.address || c.name || "")}`;
    }
    case "whatsapp":
      return `https://wa.me/${digits(c.phone).replace(/^\+/, "")}${c.message ? `?text=${encodeURIComponent(c.message)}` : ""}`;
    case "email": {
      const q = [c.subject ? `subject=${encodeURIComponent(c.subject)}` : "", c.body ? `body=${encodeURIComponent(c.body)}` : ""].filter(Boolean).join("&");
      return `mailto:${c.to || ""}${q ? `?${q}` : ""}`;
    }
    case "phone":
      return `tel:${digits(c.phone)}`;
    case "sms":
      return `SMSTO:${digits(c.phone)}:${c.message || ""}`;
    case "wifi":
      return wifiText(c);
    case "text":
      return String(c.text ?? "");
    default:
      return "";
  }
}

/** Public origin of the short links (the admin's own origin; production is https://www.psiprod.com). */
export const siteOrigin = () => window.location.origin;

/** Short link of a dynamic code. Before the first save the code is unknown: a placeholder of the same length keeps the preview density exact. */
export const shortLink = (code: string | undefined, origin = siteOrigin()) => `${origin}/q/${code || "xxxxxxx"}`;

/** The exact text encoded in the code. */
export const qrText = (item: Pick<QrItem, "type" | "dynamic" | "content"> & { code?: string }, origin = siteOrigin()) =>
  item.dynamic ? shortLink(item.code, origin) : staticPayload(item.type, item.content, origin);

export const styleOf = (item: { style?: Partial<QrStyle> | null }) => normalizeStyle({ ...DEFAULT_STYLE, ...(item.style || {}) });

/* ------------------------------------------------------------ client-side checks (the API checks again) */

const URL_RE = /^(https?:\/\/[^\s]+\.[^\s]+|\/(?!\/)[^\s<>"']*)$/i;
const isUrl = (s: unknown) => URL_RE.test(String(s ?? "").trim());
const isEmail = (s: unknown) => /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[a-z0-9-]{2,}$/i.test(String(s ?? "").trim());
const isPhone = (s: unknown) => /^\+?[\d\s().-]{4,30}$/.test(String(s ?? "").trim()) && String(s).replace(/\D/g, "").length >= 4;
const filled = (s: unknown) => String(s ?? "").trim() !== "";

/** Field => French error message (source string), for the fields that would be refused. */
export function contentErrors(type: QrType, c: QrContent): Record<string, string> {
  const e: Record<string, string> = {};
  const url = (k: string, required = false) => {
    if (!filled(c[k])) {
      if (required) e[k] = "Champ obligatoire";
    } else if (!isUrl(c[k]) && !/^[a-z0-9-]+(\.[a-z0-9-]+)+([/?#].*)?$/i.test(String(c[k]).trim())) e[k] = "Lien invalide (https://… ou /uploads/…)";
  };
  const phone = (k: string, required = false) => {
    if (!filled(c[k])) {
      if (required) e[k] = "Champ obligatoire";
    } else if (!isPhone(c[k])) e[k] = "Numéro invalide";
  };
  const mail = (k: string, required = false) => {
    if (!filled(c[k])) {
      if (required) e[k] = "Champ obligatoire";
    } else if (!isEmail(c[k])) e[k] = "Adresse e-mail invalide";
  };
  switch (type) {
    case "url":
      url("url", true);
      break;
    case "vcard":
      if (!filled(c.first_name) && !filled(c.last_name) && !filled(c.org)) e.first_name = "Indiquez au moins un nom ou une société";
      phone("mobile");
      phone("phone");
      phone("whatsapp");
      mail("email");
      url("website");
      url("linkedin");
      break;
    case "images":
      if (!Array.isArray(c.images) || !c.images.length) e.images = "Ajoutez au moins une image";
      url("button_url");
      break;
    case "pdf":
      url("file", true);
      break;
    case "video":
      url("url", true);
      break;
    case "location":
      if (filled(c.lat) !== filled(c.lng)) e[filled(c.lat) ? "lng" : "lat"] = "Indiquez la latitude et la longitude";
      if (filled(c.lat) && !(Math.abs(Number(String(c.lat).replace(",", "."))) <= 90)) e.lat = "Latitude invalide";
      if (filled(c.lng) && !(Math.abs(Number(String(c.lng).replace(",", "."))) <= 180)) e.lng = "Longitude invalide";
      if (!filled(c.lat) && !filled(c.address) && !filled(c.maps_url)) e.address = "Indiquez une adresse ou des coordonnées";
      url("maps_url");
      break;
    case "links":
      if (!(c.links || []).some((l: { url?: string }) => filled(l.url))) e.links = "Ajoutez au moins un lien";
      break;
    case "event":
      if (!filled(c.title)) e.title = "Champ obligatoire";
      if (!filled(c.start)) e.start = "Champ obligatoire";
      if (filled(c.end) && filled(c.start) && String(c.end) < String(c.start)) e.end = "La fin doit être après le début";
      url("ticket_url");
      url("website");
      break;
    case "app":
      url("ios_url");
      url("android_url");
      url("fallback_url");
      if (!filled(c.ios_url) && !filled(c.android_url) && !filled(c.fallback_url)) e.ios_url = "Indiquez au moins un lien de téléchargement";
      break;
    case "whatsapp":
    case "sms":
      phone("phone", true);
      break;
    case "phone":
      phone("phone", true);
      break;
    case "email":
      mail("to", true);
      break;
    case "wifi":
      if (!filled(c.ssid)) e.ssid = "Champ obligatoire";
      if (c.encryption !== "nopass" && !filled(c.password)) e.password = "Champ obligatoire";
      break;
    case "text":
      if (!filled(c.text)) e.text = "Champ obligatoire";
      break;
  }
  return e;
}

/** Coordinates found in a pasted Google Maps / Apple Maps / geo: link, or null. */
export function coordsFromLink(link: string): { lat: number; lng: number } | null {
  const s = decodeURIComponent(link || "");
  const m = s.match(/@(-?\d{1,2}\.\d+),(-?\d{1,3}\.\d+)/) || s.match(/[?&](?:q|query|ll|destination|daddr)=(-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)/) || s.match(/!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/) || s.match(/^geo:(-?\d{1,2}\.\d+),(-?\d{1,3}\.\d+)/) || s.match(/^\s*(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)\s*$/);
  if (!m) return null;
  const lat = Number(m[1]);
  const lng = Number(m[2]);
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
}

/** Kinds of buttons of a "links" page. */
export const SOCIAL_KINDS: { value: string; label: string }[] = [
  { value: "instagram", label: "Instagram" },
  { value: "facebook", label: "Facebook" },
  { value: "tiktok", label: "TikTok" },
  { value: "youtube", label: "YouTube" },
  { value: "linkedin", label: "LinkedIn" },
  { value: "behance", label: "Behance" },
  { value: "x", label: "X (Twitter)" },
  { value: "whatsapp", label: "WhatsApp" },
  { value: "spotify", label: "Spotify" },
  { value: "soundcloud", label: "SoundCloud" },
  { value: "vimeo", label: "Vimeo" },
  { value: "pinterest", label: "Pinterest" },
  { value: "snapchat", label: "Snapchat" },
  { value: "telegram", label: "Telegram" },
  { value: "dribbble", label: "Dribbble" },
  { value: "website", label: "Site web" },
  { value: "email", label: "E-mail" },
  { value: "phone", label: "Téléphone" },
  { value: "other", label: "Autre lien" },
];
