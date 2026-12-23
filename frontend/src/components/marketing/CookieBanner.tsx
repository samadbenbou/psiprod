import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState, type CSSProperties } from "react";
import { Link } from "react-router";
import { useI18n } from "../../lib/i18n";
import { useSiteData } from "../../lib/site";
import type { CookieCategory, MarketingSettings, PromoSettings } from "../../lib/types";
import { cn } from "../../lib/utils";
import { copyOf } from "./offers";
import { ALL_CONSENT, NO_CONSENT, loadTags, readConsent, saveConsent, type Consent } from "./tags";

/** Opens the cookie banner again, on the preferences (footer link). */
export const openCookieSettings = () => window.dispatchEvent(new Event("psi:consent-open"));

/** Black or white, whichever reads best on this colour. */
export function inkOn(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return (r * 299 + g * 587 + b * 114) / 1000 > 150 ? "#0b0b0c" : "#ffffff";
}

/**
 * Cookie consent: nothing optional loads before the visitor accepts its category. With the banner turned off in the
 * admin, tags load without asking, except for somebody who already refused them.
 */
export function CookieBanner({ settings, marketing }: { settings: PromoSettings["cookies"]; marketing?: MarketingSettings }) {
  const [consent, setConsent] = useState<Consent | null>(readConsent);
  const [open, setOpen] = useState<"" | "banner" | "preferences">("");
  const applied = consent ?? (settings.enabled ? NO_CONSENT : ALL_CONSENT);

  useEffect(() => loadTags(marketing, applied, settings.categories), [applied, marketing, settings.categories]);

  // Shown on the first visit, after the intro animation, or when the visitor asks for it.
  useEffect(() => {
    if (!settings.enabled) return;
    const reopen = () => setOpen("preferences");
    const timer = consent === null ? window.setTimeout(() => setOpen((o) => o || "banner"), 2600) : undefined;
    window.addEventListener("psi:consent-open", reopen);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("psi:consent-open", reopen);
    };
  }, [settings.enabled, consent]);

  const choose = (v: Consent) => {
    saveConsent(v);
    // Tags already loaded cannot be unloaded: reload the page so they are gone.
    if ((applied.analytics && !v.analytics) || (applied.marketing && !v.marketing)) return window.location.reload();
    setConsent(v);
    setOpen("");
    window.dispatchEvent(new Event("psi:consent-done"));
  };

  return <AnimatePresence>{open && <BannerCard key="cookies" settings={settings} preferences={open === "preferences"} onPreferences={() => setOpen("preferences")} initial={applied} onChoose={choose} />}</AnimatePresence>;
}

function BannerCard({ settings, preferences, onPreferences, initial, onChoose }: { settings: PromoSettings["cookies"]; preferences: boolean; onPreferences: () => void; initial: Consent; onChoose: (c: Consent) => void }) {
  const { t, path, lang } = useI18n();
  const { pages } = useSiteData();
  const [draft, setDraft] = useState(initial);
  const bar = settings.position === "bar";
  const text = (key: string, fallback: string) => copyOf(settings.copy, lang, key, t(fallback));
  const solid: CSSProperties = { background: settings.color_button, color: inkOn(settings.color_button) };
  const button = "min-h-11 rounded-full px-5 py-2 text-sm font-semibold transition-opacity hover:opacity-80";
  const row = (id: "necessary" | CookieCategory) => {
    const on = id === "necessary" || draft[id];
    return (
      <div key={id} className="flex items-start justify-between gap-4 border-t border-current/15 py-3">
        <span id={`cookies-${id}`}>
          <span className="block text-sm font-semibold">{t(`cookies.${id}`)}</span>
          <span className="block text-xs leading-relaxed opacity-65">{t(`cookies.${id}_text`)}</span>
        </span>
        {id === "necessary" ? (
          <span className="shrink-0 pt-0.5 text-xs font-medium opacity-65">{t("cookies.always_on")}</span>
        ) : (
          <button
            type="button"
            role="switch"
            aria-checked={on}
            aria-labelledby={`cookies-${id}`}
            onClick={() => setDraft({ ...draft, [id]: !on })}
            className="relative h-7 w-12 shrink-0 rounded-full border border-current/25 transition-colors"
            style={on ? { background: settings.color_button } : undefined}
          >
            <span className={cn("absolute top-[3px] h-5 w-5 rounded-full transition-[inset-inline-start]", on ? "start-[24px]" : "start-[3px] bg-current opacity-50")} style={on ? { background: inkOn(settings.color_button) } : undefined} />
          </button>
        )}
      </div>
    );
  };

  return (
    <motion.div
      role="dialog"
      aria-label={text("title", "cookies.title")}
      initial={{ opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0, transition: { duration: 0.5, ease: [0.16, 1, 0.3, 1] } }}
      exit={{ opacity: 0, y: 24, transition: { duration: 0.25 } }}
      data-lenis-prevent
      className={cn(
        "fixed z-[84] max-h-[calc(100svh-32px)] overflow-y-auto shadow-[0_24px_60px_rgba(0,0,0,0.45)]",
        bar ? "inset-x-0 bottom-0 border-t border-white/12" : "bottom-4 start-4 end-4 max-w-[440px] rounded-[22px] border border-white/12 sm:end-auto",
      )}
      style={{ background: settings.color_bg, color: settings.color_text }}
    >
      <div className={cn("p-5 sm:p-6", bar && "container-x", bar && !preferences && "lg:flex lg:items-center lg:gap-10")}>
        <div className={cn(bar && "lg:flex-1")}>
          <p className="font-semibold">{text("title", "cookies.title")}</p>
          <p className="mt-2 text-sm leading-relaxed opacity-75">
            {text("text", "cookies.text")}{" "}
            {pages.some((p) => p.slug === "privacy-policy") && (
              <Link to={path("/privacy-policy")} className="underline underline-offset-2">
                {t("cookies.policy")}
              </Link>
            )}
          </p>
        </div>
        {preferences && (
          <div className="mt-4">
            {row("necessary")}
            {row("analytics")}
            {row("marketing")}
          </div>
        )}
        <div className={cn("mt-4 flex flex-wrap gap-2", bar && !preferences && "lg:mt-0 lg:shrink-0 lg:flex-nowrap")}>
          <button type="button" onClick={() => onChoose(ALL_CONSENT)} className={button} style={solid}>
            {text("accept", "cookies.accept_all")}
          </button>
          <button type="button" onClick={() => onChoose(NO_CONSENT)} className={button} style={solid}>
            {text("reject", "cookies.reject")}
          </button>
          <button type="button" onClick={preferences ? () => onChoose(draft) : onPreferences} className={cn(button, "border border-current/30")}>
            {preferences ? t("cookies.save") : text("manage", "cookies.manage")}
          </button>
        </div>
      </div>
    </motion.div>
  );
}
