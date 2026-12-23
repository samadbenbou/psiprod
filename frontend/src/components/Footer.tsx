import { motion, useTransform } from "motion/react";
import { useRef } from "react";
import { Link } from "react-router";
import { useI18n } from "../lib/i18n";
import { useSiteData } from "../lib/site";
import { Logo, Wordmark } from "./Logo";
import { SOCIAL_ORDER, SocialIcon, socialLabel, ArrowUpRight } from "./Icons";
import { useLenis, scrollToTop } from "./SmoothScroll";
import { NewsletterBand } from "./marketing/Newsletter";
import { openCookieSettings } from "./marketing/CookieBanner";
import { openReferral } from "./marketing/offers";
import { useSectionProgress } from "./useSectionProgress";

const FOOTER_NAV = [
  { key: "home", to: "" },
  { key: "works", to: "/works" },
  { key: "productions", to: "/productions" },
  { key: "artists", to: "/artists" },
  { key: "blog", to: "/blog" },
];
const FOOTER_COMPANY: { key: string; to: string; page?: string }[] = [
  { key: "about", to: "/about" },
  { key: "team", to: "/team" },
  { key: "partners", to: "/clients" },
  { key: "careers", to: "/careers" },
  { key: "contact", to: "/contact" },
  { key: "support", to: "/support" },
];
const LEGAL = [
  { key: "privacy", to: "/privacy-policy", page: "privacy-policy" },
  { key: "terms", to: "/terms-and-use", page: "terms-and-use" },
];

export function Footer() {
  const { t, tf, path, lang } = useI18n();
  const { settings, services, pages } = useSiteData();
  const lenis = useLenis();
  const ref = useRef<HTMLElement>(null);
  const scrollYProgress = useSectionProgress(ref, ["start end", "end end"], 1);
  const y = useTransform(scrollYProgress, [0.3, 1], ["60%", "0%"]);
  const socials = settings.socials || {};
  const landing = pages.filter((p) => p.cover);
  const year = new Date().getFullYear();

  return (
    <footer ref={ref} className="relative overflow-hidden bg-ink pt-20 sm:pt-28">
      <div className="container-x mb-16 sm:mb-20">
        <NewsletterBand />
      </div>
      <div className="container-x grid gap-12 border-b border-white/10 pb-16 sm:grid-cols-2 lg:grid-cols-[1.3fr_0.8fr_1fr_0.8fr_1.2fr]">
        <div>
          <Logo className="h-11 w-auto text-white" />
          <p className="mt-6 max-w-xs text-white/55">{t("footer.tagline")}</p>
          <div className="mt-8 flex flex-wrap gap-2">
            {SOCIAL_ORDER.filter((s) => socials[s]).map((s) => (
              <a
                key={s}
                href={socials[s]}
                target="_blank"
                rel="noreferrer"
                aria-label={socialLabel(s)}
                className="grid h-10 w-10 place-items-center rounded-full border border-white/15 text-white/80 transition-colors hover:border-brand hover:bg-brand hover:text-white"
              >
                <SocialIcon name={s} className="h-4 w-4" />
              </a>
            ))}
          </div>
          {settings.social_handle && <p className="mt-4 text-sm italic text-white/40" dir="ltr">{settings.social_handle}</p>}
        </div>

        <div>
          <h3 className="text-sm font-semibold uppercase tracking-[0.18em] text-white/40">{t("footer.navigation")}</h3>
          <ul className="mt-6 space-y-3">
            {FOOTER_NAV.map((n) => (
              <li key={n.key}>
                <Link to={path(n.to)} className="link-underline text-white/80 hover:text-white">
                  {t(`nav.${n.key}`)}
                </Link>
              </li>
            ))}
          </ul>
        </div>

        <div>
          <h3 className="text-sm font-semibold uppercase tracking-[0.18em] text-white/40">{t("nav.services")}</h3>
          <ul className="mt-6 space-y-3">
            {services.map((s) => (
              <li key={s.id}>
                <Link to={path(`/services/${s.slug}`)} className="link-underline text-white/80 hover:text-white">
                  {tf(s, "title")}
                </Link>
              </li>
            ))}
          </ul>
        </div>

        <div>
          <h3 className="text-sm font-semibold uppercase tracking-[0.18em] text-white/40">{t("footer.company")}</h3>
          <ul className="mt-6 space-y-3">
            {FOOTER_COMPANY.filter((n) => !n.page || pages.some((pg) => pg.slug === n.page)).map((n) => (
              <li key={n.key}>
                <Link to={path(n.to)} className="link-underline text-white/80 hover:text-white">
                  {t(`nav.${n.key}`)}
                </Link>
              </li>
            ))}
          </ul>
        </div>

        <div>
          <h3 className="text-sm font-semibold uppercase tracking-[0.18em] text-white/40">{t("footer.contact")}</h3>
          <div className="mt-6 space-y-4 text-white/80">
            {settings.address?.[lang] && <p className="leading-relaxed">{settings.address[lang]}</p>}
            <div className="space-y-1" dir="ltr">
              {(settings.phones || []).map((p) => (
                <a key={p} href={`tel:${p.replace(/[^+\d]/g, "")}`} className="block hover:text-brand rtl:text-right">
                  {p}
                </a>
              ))}
            </div>
            {settings.contact_email && (
              <a href={`mailto:${settings.contact_email}`} className="group inline-flex items-center gap-2 text-lg font-semibold text-white">
                {settings.contact_email}
                <ArrowUpRight className="h-4 w-4 text-brand transition-transform group-hover:rotate-45" />
              </a>
            )}
          </div>
        </div>
      </div>

      {landing.length > 0 && (
        <ul className="container-x flex flex-wrap gap-x-6 gap-y-2 border-b border-white/10 py-6 text-sm text-white/60">
          {landing.map((p) => (
            <li key={p.id}>
              <Link to={path(`/${p.slug}`)} className="hover:text-white">
                {tf(p, "title")}
              </Link>
            </li>
          ))}
        </ul>
      )}

      <div className="container-x flex flex-col items-start justify-between gap-4 py-6 text-sm text-white/45 sm:flex-row sm:items-center">
        <p>
          © {year} PSIPROD. {t("footer.rights")}
        </p>
        <nav className="flex flex-wrap gap-x-6 gap-y-2" aria-label="Legal">
          {LEGAL.filter((n) => pages.some((pg) => pg.slug === n.page)).map((n) => (
            <Link key={n.key} to={path(n.to)} className="hover:text-white">
              {t(`nav.${n.key}`)}
            </Link>
          ))}
          {settings.promo?.referral && (
            <button type="button" onClick={openReferral} className="hover:text-white">
              {t("referral.link")}
            </button>
          )}
          {settings.promo?.cookies.enabled && (
            <button type="button" onClick={openCookieSettings} className="hover:text-white">
              {t("cookies.settings")}
            </button>
          )}
        </nav>
        <button type="button" onClick={() => scrollToTop(lenis.current, false)} className="group inline-flex items-center gap-2 text-white/70 hover:text-white">
          {t("common.back_to_top")}
          <span className="grid h-8 w-8 place-items-center rounded-full border border-white/20 transition-colors group-hover:border-brand group-hover:bg-brand">
            <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none"><path d="M12 20V4M6 10l6-6 6 6" stroke="currentColor" strokeWidth="2" /></svg>
          </span>
        </button>
      </div>

      <div className="overflow-hidden px-3 pb-3 sm:px-6" aria-hidden="true">
        <motion.div style={{ y }}>
          <Wordmark className="w-full text-white/[0.06]" />
        </motion.div>
      </div>
    </footer>
  );
}
