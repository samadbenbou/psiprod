import { AnimatePresence, motion, useMotionValueEvent, useScroll } from "motion/react";
import { useEffect, useState } from "react";
import { Link, NavLink, useLocation } from "react-router";
import { useI18n } from "../lib/i18n";
import { LANGS, LANG_LABELS, LANG_NAMES } from "../lib/types";
import { useSiteData } from "../lib/site";
import { Logo } from "./Logo";
import { Magnetic } from "./Magnetic";
import { EdgeFade, Glow } from "./Glow";
import { ArrowUpRight, SOCIAL_ORDER, ServiceIcon, SocialIcon, socialLabel } from "./Icons";
import { cn } from "../lib/utils";

/** Main navigation (desktop). Items with `menu` open a dropdown. */
export const NAV: { key: string; to: string; menu?: "services" | "productions" }[] = [
  { key: "services", to: "/services", menu: "services" },
  { key: "productions", to: "/productions", menu: "productions" },
  { key: "works", to: "/works" },
  { key: "artists", to: "/artists" },
  { key: "about", to: "/about" },
];

/** Full list used by the mobile menu. */
export const MOBILE_NAV = [
  { key: "home", to: "" },
  { key: "services", to: "/services" },
  { key: "productions", to: "/productions" },
  { key: "works", to: "/works" },
  { key: "artists", to: "/artists" },
  { key: "about", to: "/about" },
  { key: "team", to: "/team" },
  { key: "careers", to: "/careers" },
  { key: "blog", to: "/blog" },
  { key: "contact", to: "/contact" },
];

function Chevron({ open }: { open: boolean }) {
  return (
    <svg viewBox="0 0 12 12" className={cn("h-2.5 w-2.5 transition-transform duration-300", open && "rotate-180")} aria-hidden="true">
      <path d="M2 4l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

type MenuItem = { to: string; title: string; sub?: string; icon?: string };

function NavDropdown({ label, to, items, allLabel }: { label: string; to: string; items: MenuItem[]; allLabel: string }) {
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  useEffect(() => setOpen(false), [pathname]);
  const active = pathname === to || pathname.startsWith(`${to}/`);
  return (
    <div
      className="relative"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOpen(false);
      }}
      onKeyDown={(e) => e.key === "Escape" && setOpen(false)}
    >
      <Link
        to={to}
        aria-haspopup="true"
        aria-expanded={open}
        className={cn("group relative flex items-center gap-1.5 py-2 text-[15px] font-medium transition-colors", active || open ? "text-white" : "text-white/70 hover:text-white")}
      >
        <RollText>{label}</RollText>
        <Chevron open={open} />
        <span className={cn("absolute -bottom-0.5 start-1/2 h-1 w-1 -translate-x-1/2 rounded-full bg-brand transition-opacity rtl:translate-x-1/2", active ? "opacity-100" : "opacity-0")} />
      </Link>
      <AnimatePresence>
        {open && items.length > 0 && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 6 }}
            transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
            className="absolute start-1/2 top-full -translate-x-1/2 pt-4 rtl:translate-x-1/2"
          >
            <div className="w-[360px] rounded-2xl border border-white/10 bg-ink-2/95 p-2 shadow-[0_30px_80px_rgba(0,0,0,0.5)] backdrop-blur-xl">
              {items.map((it, i) => (
                <motion.div key={it.to} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.03 * i, duration: 0.3 }}>
                  <Link to={it.to} className="group/item flex items-center gap-3 rounded-xl px-3 py-2.5 transition-colors hover:bg-white/[0.06]">
                    {it.icon !== undefined && (
                      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-white/[0.06] text-white/70 transition-colors group-hover/item:bg-brand group-hover/item:text-white">
                        <ServiceIcon name={it.icon} className="h-[18px] w-[18px]" />
                      </span>
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[14px] font-medium text-white">{it.title}</span>
                      {it.sub && <span className="block truncate text-xs text-white/45">{it.sub}</span>}
                    </span>
                    <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-white/30 transition-all group-hover/item:rotate-45 group-hover/item:text-brand rtl:-scale-x-100" />
                  </Link>
                </motion.div>
              ))}
              <Link to={to} className="mt-1 flex items-center justify-between rounded-xl bg-white/[0.05] px-3 py-2.5 text-[13px] font-semibold text-white/80 hover:bg-brand hover:text-white">
                {allLabel}
                <ArrowUpRight className="h-3.5 w-3.5 rtl:-scale-x-100" />
              </Link>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** Text that rolls up to a duplicate on hover. */
export function RollText({ children, className = "" }: { children: string; className?: string }) {
  return (
    <span className={cn("relative -my-[0.3em] inline-flex overflow-hidden", className)}>
      <span className="py-[0.3em] transition-transform duration-500 ease-[var(--ease-expo)] group-hover:-translate-y-full">{children}</span>
      <span className="absolute inset-0 translate-y-full py-[0.3em] transition-transform duration-500 ease-[var(--ease-expo)] group-hover:translate-y-0" aria-hidden="true">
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
  const { t, tf, path } = useI18n();
  const { services, productions } = useSiteData();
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
      <header className={cn("fixed inset-x-0 top-0 z-[80] transition-transform duration-500 ease-[var(--ease-expo)]", hidden && "-translate-y-[110%]")}>
        <div
          className={cn(
            "transition-[background-color,backdrop-filter,border-color] duration-500",
            scrolled && !open ? "border-b border-white/10 bg-ink/75 backdrop-blur-xl touch:bg-ink/95 touch:backdrop-blur-none" : "border-b border-transparent",
          )}
        >
          <div className="container-x flex h-[76px] items-center justify-between gap-6 lg:h-[88px]">
            <Link to={path()} className="relative z-10 block text-white" aria-label="PSIPROD">
              <Logo className="h-9 w-auto lg:h-10" />
            </Link>

            <nav className="hidden items-center gap-8 lg:flex xl:gap-10" aria-label="Main">
              {NAV.map((n) =>
                n.menu ? (
                  <NavDropdown
                    key={n.key}
                    label={t(`nav.${n.key}`)}
                    to={path(n.to)}
                    allLabel={t(n.menu === "services" ? "nav.all_services" : "nav.all_productions")}
                    items={
                      n.menu === "services"
                        ? services.map((sv) => ({ to: path(`/services/${sv.slug}`), title: tf(sv, "title"), icon: sv.icon }))
                        : productions.map((pr) => ({ to: path(`/productions/${pr.slug}`), title: tf(pr, "title"), sub: tf(pr, "kind") }))
                    }
                  />
                ) : (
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
                ),
              )}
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
                className="relative z-10 flex h-12 items-center gap-3 rounded-full bg-white/10 ps-5 pe-4 text-sm font-medium backdrop-blur touch:backdrop-blur-none lg:hidden"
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
      </header>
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
          className="fixed inset-0 z-[75] flex flex-col bg-ink pt-[92px] lg:hidden"
          initial={{ clipPath: "circle(0% at 100% 0%)" }}
          animate={{ clipPath: "circle(150% at 100% 0%)" }}
          exit={{ clipPath: "circle(0% at 100% 0%)" }}
          transition={{ duration: 0.8, ease: [0.76, 0, 0.24, 1] }}
        >
          <div className="pointer-events-none absolute inset-0 overflow-hidden">
            <Glow className="-bottom-[420px] -end-[520px] h-[1140px] w-[1140px] [--glow:0.25]" />
            <EdgeFade side="bottom" />
          </div>
          <nav className="container-x relative flex flex-1 flex-col justify-center-safe overflow-y-auto py-1" aria-label="Mobile">
            {MOBILE_NAV.map((n, i) => (
              // The padding, cancelled by the negative margin, keeps Arabic descenders and French accents inside the mask.
              // The space between the links follows the screen height; the text size never changes.
              // In Arabic, "works" starts with a high hamza right under the low hamza of "productions": it gets a little more space.
              <div key={n.key} className="pointer-events-none -my-[0.35em] shrink-0 overflow-hidden text-[9.5vw] sm:text-6xl">
                <motion.div className="py-[0.35em]" initial={{ y: "100%" }} animate={{ y: 0 }} transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1], delay: 0.2 + i * 0.06 }}>
                  <NavLink
                    to={path(n.to)}
                    end={n.to === ""}
                    onClick={onClose}
                    className={({ isActive }) => cn("display pointer-events-auto flex items-baseline gap-4 leading-[clamp(1.14em,(100dvh-18.5rem)/10,1.45em)]", n.key === "works" && "rtl:pt-[0.24em]", isActive ? "text-brand" : "text-white")}
                  >
                    <span className="text-sm font-medium text-white/40 tabular-nums">{String(i + 1).padStart(2, "0")}</span>
                    {t(`nav.${n.key}`)}
                  </NavLink>
                </motion.div>
              </div>
            ))}
          </nav>
          <motion.div
            className="container-x relative flex flex-wrap items-end justify-between gap-x-2 gap-y-6 border-t border-white/10 py-5 sm:py-8"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.6 }}
          >
            <div className="space-y-1 text-sm text-white/60">
              <a href={`mailto:${settings.contact_email}`} className="block text-white">{settings.contact_email}</a>
              {(settings.phones || []).slice(0, 1).map((p) => (
                <a key={p} href={`tel:${p.replace(/[^+\d]/g, "")}`} className="block" dir="ltr">{p}</a>
              ))}
              <div className="flex gap-2 pt-3 min-[410px]:gap-3">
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
