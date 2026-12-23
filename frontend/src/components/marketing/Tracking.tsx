import { useEffect, useRef } from "react";
import { useLocation } from "react-router";
import { useI18n } from "../../lib/i18n";
import { useSiteData } from "../../lib/site";
import { CookieBanner } from "./CookieBanner";
import { tagsPageView, trackConversion } from "./tags";

const UTM_KEY = "psi_utm";

/** Campaign parameters of the landing page, kept for the rest of the visit. */
function campaign(search: string) {
  const q = new URLSearchParams(search);
  const fresh = { source: q.get("utm_source") || q.get("ref") || "", medium: q.get("utm_medium") || "", campaign: q.get("utm_campaign") || "" };
  if (!fresh.source && (q.get("gclid") || q.get("gbraid"))) Object.assign(fresh, { source: "google", medium: "cpc" });
  if (!fresh.source && q.get("invite")) Object.assign(fresh, { source: "invitation", medium: "referral" });
  if (!fresh.source && q.get("fbclid")) Object.assign(fresh, { source: "facebook", medium: fresh.medium || "social" });
  try {
    if (fresh.source || fresh.campaign) sessionStorage.setItem(UTM_KEY, JSON.stringify(fresh));
    else return JSON.parse(sessionStorage.getItem(UTM_KEY) || "null") || undefined;
  } catch {
    /* storage blocked */
  }
  return fresh.source || fresh.campaign ? fresh : undefined;
}

/**
 * First-party analytics (cookie-less page views sent to /api/track) + consent-gated marketing tags.
 * Mounted once in the site layout.
 */
export function SiteTracking() {
  const location = useLocation();
  const { lang } = useI18n();
  const { settings } = useSiteData();
  const last = useRef("");
  const first = useRef(true);

  // Page view on every route change (once per path; React strict mode mounts twice in dev).
  useEffect(() => {
    const p = location.pathname;
    if (last.current === p) return;
    last.current = p;
    const body = {
      p,
      r: first.current ? document.referrer : "",
      l: lang,
      w: window.innerWidth,
      u: campaign(location.search),
    };
    if (!first.current) tagsPageView();
    first.current = false;
    try {
      void fetch("/api/track", { method: "POST", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => {});
    } catch {
      /* ignore */
    }
  }, [location.pathname, location.search, lang]);

  // Conversions for the marketing tags (no-op until they are loaded).
  useEffect(() => {
    window.psiTrack = trackConversion;
    return () => {
      if (window.psiTrack === trackConversion) delete window.psiTrack;
    };
  }, []);

  return settings.promo ? <CookieBanner settings={settings.promo.cookies} marketing={settings.marketing} /> : null;
}
