import { AnimatePresence, motion, useMotionValueEvent, useScroll } from "motion/react";
import { useEffect, useState } from "react";
import { Link, NavLink, useLocation } from "react-router";
import { useI18n } from "../lib/i18n";
import { LANGS, LANG_LABELS, LANG_NAMES } from "../lib/types";
import { useSiteData } from "../lib/site";
import { Logo } from "./Logo";
import { Magnetic } from "./Magnetic";
import { ArrowUpRight, SOCIAL_ORDER, SocialIcon, socialLabel } from "./Icons";
import { cn } from "../lib/utils";

export const NAV = [
  { key: "about", to: "/about" },
  { key: "services", to: "/services" },
  { key: "works", to: "/works" },
  { key: "clients", to: "/clients" },
  { key: "contact", to: "/contact" },
];

/** Text that rolls up to a duplicate on hover. */
export function RollText({ children, className = "" }: { children: string; className?: string }) {
  return (
    <span className={cn("relative inline-flex overflow-hidden", className)}>
      <span className="transition-transform duration-500 ease-[var(--ease-expo)] group-hover:-translate-y-full">{children}</span>
      <span className="absolute inset-0 translate-y-full transition-transform duration-500 ease-[var(--ease-expo)] group-hover:translate-y-0" aria-hidden="true">
        {children}
      </span>
    </span>
  );
}

export function LangSwitch({ className = "", onPick }: { className?: string; onPick?: () => void }) {
  const { lang, switchPath } = useI18n();
  const { pathname, search } = useLocation();
  return (
    <div className={cn("flex items-center gap-1 rounded-full border border-white/15 p-1", className)} dir="ltr">
      {LANGS.map((l) => (
        <Link
          key={l}
          to={switchPath(pathname, l) + search}
          onClick={() => {
            document.cookie = `psi_lang=${l};path=/;max-age=31536000;samesite=lax`;
            onPick?.();
          }}
          hrefLang={l}
          lang={l}
          aria-label={LANG_NAMES[l]}
          aria-current={l === lang ? "true" : undefined}
          className={cn(
            "grid h-8 min-w-8 place-items-center rounded-full px-2 text-[12px] font-semibold transition-colors",
            l === lang ? "bg-white text-ink" : "text-white/70 hover:text-white",
          )}
        >
          {LANG_LABELS[l]}
        </Link>
      ))}
    </div>
  );
}

export function Header() {
  const { t, path } = useI18n();
  const { pathname } = useLocation();
  const { scrollY } = useScroll();
  const [hidden, setHidden] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);

  useMotionValueEvent(scrollY, "change", (y) => {
    const prev = scrollY.getPrevious() ?? 0;
    setScrolled(y > 40);
    setHidden(y > prev && y > 300 && !open);
  });

  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    document.documentElement.style.overflow = open ? "hidden" : "";
  }, [open]);

  return (
    <>
      <motion.header
        className="fixed inset-x-0 top-0 z-[80]"
        animate={{ y: hidden ? "-110%" : "0%" }}
        transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
      >
        <div
          className={cn(
            "transition-[background-color,backdrop-filter,border-color] duration-500",
            scrolled && !open ? "border-b border-white/10 bg-ink/75 backdrop-blur-xl" : "border-b border-transparent",
          )}
        >
          <div className="container-x flex h-[76px] items-center justify-between gap-6 lg:h-[88px]">
            <Link to={path()} className="relative z-10 block text-white" aria-label="PSIPROD">
              <Logo className="h-9 w-auto lg:h-10" />
            </Link>

            <nav className="hidden items-center gap-9 lg:flex" aria-label="Main">
              {NAV.map((n) => (
                <NavLink
                  key={n.key}
                  to={path(n.to)}
                  className={({ isActive }) =>
                    cn("group relative py-2 text-[15px] font-medium transition-colors", isActive ? "text-white" : "text-white/70 hover:text-white")
                  }
                >
                  {({ isActive }) => (
                    <>
                      <RollText>{t(`nav.${n.key}`)}</RollText>
                      <span className={cn("absolute -bottom-0.5 start-1/2 h-1 w-1 -translate-x-1/2 rounded-full bg-brand transition-opacity rtl:translate-x-1/2", isActive ? "opacity-100" : "opacity-0")} />
                    </>
                  )}
                </NavLink>
              ))}
            </nav>

            <div className="flex items-center gap-3">
              <LangSwitch className="hidden sm:flex" />
              <Magnetic className="hidden lg:inline-block">
                <Link to={path("/contact")} className="btn btn-primary group !px-6 !py-3">
                  <RollText>{t("nav.cta")}</RollText>
                  <ArrowUpRight className="h-4 w-4 transition-transform duration-500 group-hover:rotate-45" />
                </Link>
              </Magnetic>
              <button
                type="button"
                onClick={() => setOpen((o) => !o)}
                className="relative z-10 flex h-12 items-center gap-3 rounded-full bg-white/10 ps-5 pe-4 text-sm font-medium backdrop-blur lg:hidden"
                aria-expanded={open}
                aria-controls="mobile-menu"
              >
                {open ? t("nav.close") : t("nav.menu")}
                <span className="relative block h-3 w-5">
                  <span className={cn("absolute inset-x-0 top-0 h-0.5 bg-current transition-transform duration-300", open && "translate-y-[5px] rotate-45")} />
                  <span className={cn("absolute inset-x-0 bottom-0 h-0.5 bg-current transition-transform duration-300", open && "-translate-y-[5px] -rotate-45")} />
                </span>
              </button>
            </div>
          </div>
        </div>
      </motion.header>
      <MobileMenu open={open} onClose={() => setOpen(false)} />
    </>
  );
}

function MobileMenu({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t, path, lang } = useI18n();
  const { settings } = useSiteData();
  const socials = settings.socials || {};
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          id="mobile-menu"
          className="fixed inset-0 z-[75] flex flex-col bg-ink pt-[100px] lg:hidden"
          initial={{ clipPath: "circle(0% at 100% 0%)" }}
          animate={{ clipPath: "circle(150% at 100% 0%)" }}
          exit={{ clipPath: "circle(0% at 100% 0%)" }}
          transition={{ duration: 0.8, ease: [0.76, 0, 0.24, 1] }}
        >
          <div className="pointer-events-none absolute -bottom-40 -end-40 h-[420px] w-[420px] rounded-full bg-brand/30 blur-[120px]" />
          <nav className="container-x flex flex-1 flex-col justify-center gap-1" aria-label="Mobile">
            {[{ key: "home", to: "" }, ...NAV].map((n, i) => (
              <div key={n.key} className="overflow-hidden">
                <motion.div initial={{ y: "100%" }} animate={{ y: 0 }} transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1], delay: 0.2 + i * 0.06 }}>
                  <NavLink
                    to={path(n.to)}
                    end={n.to === ""}
                    onClick={onClose}
                    className={({ isActive }) => cn("display flex items-baseline gap-4 py-1 text-[13vw] sm:text-7xl", isActive ? "text-brand" : "text-white")}
                  >
                    <span className="text-sm font-medium text-white/40 tabular-nums">0{i + 1}</span>
                    {t(`nav.${n.key}`)}
                  </NavLink>
                </motion.div>
              </div>
            ))}
          </nav>
          <motion.div
            className="container-x flex flex-wrap items-end justify-between gap-6 border-t border-white/10 py-8"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.6 }}
          >
            <div className="space-y-1 text-sm text-white/60">
              <a href={`mailto:${settings.contact_email}`} className="block text-white">{settings.contact_email}</a>
              {(settings.phones || []).slice(0, 1).map((p) => (
                <a key={p} href={`tel:${p.replace(/[^+\d]/g, "")}`} className="block" dir="ltr">{p}</a>
              ))}
              <div className="flex gap-3 pt-3">
                {SOCIAL_ORDER.filter((s) => socials[s]).slice(0, 5).map((s) => (
                  <a key={s} href={socials[s]} target="_blank" rel="noreferrer" aria-label={socialLabel(s)} className="grid h-9 w-9 place-items-center rounded-full border border-white/15">
                    <SocialIcon name={s} className="h-4 w-4" />
                  </a>
                ))}
              </div>
            </div>
            <LangSwitch onPick={onClose} key={lang} />
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
