import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router";
import { useI18n } from "../../lib/i18n";
import { useSiteData } from "../../lib/site";
import { hasTags, loadTags, readConsent, saveConsent, tagsPageView, trackConversion, type Consent } from "./tags";

/** Opens the cookie banner again (footer "Cookie settings" link). */
export const openCookieSettings = () => window.dispatchEvent(new Event("psi:consent-open"));

const UTM_KEY = "psi_utm";

/** Campaign parameters of the landing page, kept for the rest of the visit. */
function campaign(search: string) {
  const q = new URLSearchParams(search);
  const fresh = { source: q.get("utm_source") || q.get("ref") || "", medium: q.get("utm_medium") || "", campaign: q.get("utm_campaign") || "" };
  if (!fresh.source && (q.get("gclid") || q.get("gbraid"))) Object.assign(fresh, { source: "google", medium: "cpc" });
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
  const marketing = settings.marketing;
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

  return marketing && hasTags(marketing) ? <ConsentManager /> : null;
}

function ConsentManager() {
  const { t, path } = useI18n();
  const { settings, pages } = useSiteData();
  const marketing = settings.marketing;
  const bannerOn = marketing?.consent_banner !== false;
  const [consent, setConsent] = useState<Consent>(() => (bannerOn ? readConsent() : "granted"));
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (consent === "granted") loadTags(marketing);
  }, [consent, marketing]);

  // Show the banner after the intro animation, or when the visitor asks for it.
  useEffect(() => {
    if (!bannerOn) return;
    const show = () => setOpen(true);
    const timer = consent === null ? window.setTimeout(show, 2600) : undefined;
    window.addEventListener("psi:consent-open", show);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("psi:consent-open", show);
    };
  }, [bannerOn, consent]);

  const choose = (v: "granted" | "denied") => {
    const was = consent;
    saveConsent(v);
    setConsent(v);
    setOpen(false);
    // Tags already loaded cannot be unloaded: reload so they are gone.
    if (was === "granted" && v === "denied") window.location.reload();
  };

  const privacy = pages.some((p) => p.slug === "privacy-policy");

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          role="dialog"
          aria-live="polite"
          aria-label={t("cookies.title")}
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0, transition: { duration: 0.5, ease: [0.16, 1, 0.3, 1] } }}
          exit={{ opacity: 0, y: 24, transition: { duration: 0.25 } }}
          className="fixed bottom-4 start-4 end-4 z-[80] max-w-[420px] rounded-[22px] border border-white/12 bg-[#141416]/95 p-5 text-white shadow-[0_24px_60px_rgba(0,0,0,0.45)] backdrop-blur-xl sm:end-auto sm:p-6"
        >
          <p className="flex items-center gap-2 font-semibold">
            <svg viewBox="0 0 24 24" className="h-5 w-5 text-brand" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
              <path d="M12 3a9 9 0 1 0 9 9 4 4 0 0 1-5-4 4 4 0 0 1-4-5Z" />
              <circle cx="8.5" cy="11.5" r="1" fill="currentColor" />
              <circle cx="12" cy="16" r="1" fill="currentColor" />
              <circle cx="15.5" cy="13" r="1" fill="currentColor" />
            </svg>
            {t("cookies.title")}
          </p>
          <p className="mt-2 text-sm leading-relaxed text-white/65">
            {t("cookies.text")}{" "}
            {privacy && (
              <Link to={path("/privacy-policy")} className="text-white underline decoration-white/30 underline-offset-2 hover:decoration-white">
                {t("cookies.policy")}
              </Link>
            )}
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" onClick={() => choose("granted")} className="h-10 rounded-full bg-brand px-5 text-sm font-semibold text-white transition-colors hover:bg-brand-600">
              {t("cookies.accept")}
            </button>
            <button type="button" onClick={() => choose("denied")} className="h-10 rounded-full border border-white/20 px-5 text-sm font-semibold text-white/85 transition-colors hover:border-white/50 hover:text-white">
              {t("cookies.decline")}
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
