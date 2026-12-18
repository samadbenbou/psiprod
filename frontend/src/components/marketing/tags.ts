/**
 * Third-party marketing tags (GA4, Google Tag Manager, Meta Pixel, LinkedIn Insight, TikTok Pixel,
 * Microsoft Clarity, Hotjar). Each one loads only when its ID is set in Admin → Marketing tools and,
 * when the cookie banner is on, only after the visitor accepted cookies.
 * IDs are re-validated here (they are also validated by the API) and only ever used in URLs.
 */
import type { MarketingSettings } from "../../lib/types";

type Fn = (...args: unknown[]) => void;
type W = Window & {
  dataLayer?: unknown[];
  gtag?: Fn;
  fbq?: Fn & { callMethod?: Fn; queue?: unknown[]; loaded?: boolean; version?: string; push?: Fn };
  _fbq?: unknown;
  _linkedin_partner_id?: string;
  _linkedin_data_partner_ids?: string[];
  lintrk?: Fn & { q?: unknown[] };
  ttq?: TikTokQueue;
  TiktokAnalyticsObject?: string;
  clarity?: Fn & { q?: unknown[] };
  hj?: Fn & { q?: unknown[] };
  _hjSettings?: { hjid: number; hjsv: number };
};
type TikTokQueue = unknown[] & Record<string, unknown> & { page?: Fn; track?: Fn; load?: (id: string) => void };

declare global {
  interface Window {
    /** Conversion event for the loaded marketing tags: psiTrack("contact" | "apply" | "newsletter"). */
    psiTrack?: (event: string, data?: Record<string, unknown>) => void;
  }
}

const RE = {
  ga4_id: /^(G|AW)-[A-Z0-9]{4,20}$/i,
  gtm_id: /^GTM-[A-Z0-9]{4,12}$/i,
  meta_pixel_id: /^\d{6,20}$/,
  linkedin_partner_id: /^\d{3,12}$/,
  tiktok_pixel_id: /^[A-Z0-9]{8,30}$/i,
  clarity_id: /^[a-z0-9]{6,20}$/i,
  hotjar_id: /^\d{4,12}$/,
} as const;

type TagKey = keyof typeof RE;
export const TAG_KEYS = Object.keys(RE) as TagKey[];

/** Valid tag IDs from the settings (empty / malformed ones are dropped). */
export function tagIds(m: MarketingSettings | undefined): Partial<Record<TagKey, string>> {
  const out: Partial<Record<TagKey, string>> = {};
  for (const k of TAG_KEYS) {
    const v = String(m?.[k] ?? "").trim();
    if (v && RE[k].test(v)) out[k] = v;
  }
  return out;
}

export const hasTags = (m: MarketingSettings | undefined) => Object.keys(tagIds(m)).length > 0;

function script(src: string, attrs: Record<string, string> = {}) {
  if (document.querySelector(`script[src="${CSS.escape(src)}"]`)) return;
  const s = document.createElement("script");
  s.async = true;
  s.src = src;
  for (const [k, v] of Object.entries(attrs)) s.setAttribute(k, v);
  document.head.appendChild(s);
}

let loaded = false;

/** Load every configured tag once (after consent). */
export function loadTags(m: MarketingSettings | undefined) {
  if (loaded || typeof window === "undefined") return;
  const ids = tagIds(m);
  if (!Object.keys(ids).length) return;
  loaded = true;
  const w = window as W;

  // Google: Consent Mode v2 — defaults denied, then granted (the visitor accepted).
  if (ids.ga4_id || ids.gtm_id) {
    w.dataLayer = w.dataLayer || [];
    // gtag must push the `arguments` object itself.
    // eslint-disable-next-line prefer-rest-params
    w.gtag = w.gtag || function gtag() { (w.dataLayer as unknown[]).push(arguments); };
    w.gtag("consent", "default", { ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied", analytics_storage: "denied", wait_for_update: 500 });
    w.gtag("consent", "update", { ad_storage: "granted", ad_user_data: "granted", ad_personalization: "granted", analytics_storage: "granted" });
    if (ids.ga4_id) {
      w.gtag("js", new Date());
      w.gtag("config", ids.ga4_id, { anonymize_ip: true });
      script(`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(ids.ga4_id)}`);
    }
    if (ids.gtm_id) {
      w.dataLayer.push({ "gtm.start": Date.now(), event: "gtm.js" });
      script(`https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(ids.gtm_id)}`);
    }
  }

  if (ids.meta_pixel_id && !w.fbq) {
    const fbq = function (...args: unknown[]) {
      if (fbq.callMethod) fbq.callMethod(...args);
      else fbq.queue!.push(args);
    } as NonNullable<W["fbq"]>;
    fbq.push = fbq;
    fbq.loaded = true;
    fbq.version = "2.0";
    fbq.queue = [];
    w.fbq = fbq;
    w._fbq = fbq;
    script("https://connect.facebook.net/en_US/fbevents.js");
    w.fbq("init", ids.meta_pixel_id);
    w.fbq("track", "PageView");
  }

  if (ids.linkedin_partner_id) {
    w._linkedin_partner_id = ids.linkedin_partner_id;
    w._linkedin_data_partner_ids = [...(w._linkedin_data_partner_ids || []), ids.linkedin_partner_id];
    if (!w.lintrk) {
      const l = function (a: unknown, b: unknown) { l.q!.push([a, b]); } as NonNullable<W["lintrk"]>;
      l.q = [];
      w.lintrk = l;
    }
    script("https://snap.licdn.com/li.lms-analytics/insight.min.js");
  }

  if (ids.tiktok_pixel_id && !w.ttq) {
    const methods = ["page", "track", "identify", "instances", "debug", "on", "off", "once", "ready", "alias", "group", "enableCookie", "disableCookie", "holdConsent", "revokeConsent", "grantConsent"];
    const ttq = [] as unknown as TikTokQueue;
    const defer = (target: TikTokQueue, name: string) => {
      target[name] = (...args: unknown[]) => target.push([name, ...args]);
    };
    methods.forEach((name) => defer(ttq, name));
    w.TiktokAnalyticsObject = "ttq";
    w.ttq = ttq;
    const id = ids.tiktok_pixel_id;
    const src = "https://analytics.tiktok.com/i18n/pixel/events.js";
    ttq._i = { [id]: Object.assign([], { _u: src }) };
    ttq._t = { [id]: Date.now() };
    ttq._o = { [id]: {} };
    script(`${src}?sdkid=${encodeURIComponent(id)}&lib=ttq`);
    ttq.page?.();
  }

  if (ids.clarity_id && !w.clarity) {
    const c = function (...args: unknown[]) { (c.q = c.q || []).push(args); } as NonNullable<W["clarity"]>;
    w.clarity = c;
    script(`https://www.clarity.ms/tag/${encodeURIComponent(ids.clarity_id)}`);
  }

  if (ids.hotjar_id && !w.hj) {
    const h = function (...args: unknown[]) { (h.q = h.q || []).push(args); } as NonNullable<W["hj"]>;
    w.hj = h;
    w._hjSettings = { hjid: Number(ids.hotjar_id), hjsv: 6 };
    script(`https://static.hotjar.com/c/hotjar-${encodeURIComponent(ids.hotjar_id)}.js?sv=6`);
  }
}

/** Single-page navigation: Meta and TikTok need an explicit page view (GA4 tracks history changes itself). */
export function tagsPageView() {
  if (!loaded) return;
  const w = window as W;
  w.fbq?.("track", "PageView");
  w.ttq?.page?.();
}

/** Conversion names for each platform. */
const META_EVENTS: Record<string, string> = { contact: "Contact", apply: "SubmitApplication", newsletter: "Lead" };
const TIKTOK_EVENTS: Record<string, string> = { contact: "Contact", apply: "SubmitForm", newsletter: "Subscribe" };
const GA_EVENTS: Record<string, string> = { contact: "generate_lead", apply: "job_application", newsletter: "sign_up" };

export function trackConversion(event: string, data: Record<string, unknown> = {}) {
  if (!loaded) return;
  const w = window as W;
  try {
    w.gtag?.("event", GA_EVENTS[event] || event, { event_category: "conversion", psi_event: event, ...data });
    w.dataLayer?.push({ event: `psi_${event}`, ...data });
    if (META_EVENTS[event]) w.fbq?.("track", META_EVENTS[event]);
    else w.fbq?.("trackCustom", event);
    w.ttq?.track?.(TIKTOK_EVENTS[event] || event);
  } catch {
    /* never break the page for a tag */
  }
}

/* ------------------------------------------------------------ consent */

const CONSENT_KEY = "psi_consent";
export type Consent = "granted" | "denied" | null;

export function readConsent(): Consent {
  try {
    const raw = localStorage.getItem(CONSENT_KEY);
    if (!raw) return null;
    const { v, t } = JSON.parse(raw) as { v: Consent; t: number };
    // Ask again after 6 months.
    if (!t || Date.now() - t > 182 * 86_400_000) return null;
    return v === "granted" || v === "denied" ? v : null;
  } catch {
    return null;
  }
}

export function saveConsent(v: "granted" | "denied") {
  try {
    localStorage.setItem(CONSENT_KEY, JSON.stringify({ v, t: Date.now() }));
  } catch {
    /* private mode */
  }
}
