import { AnimatePresence, motion, useMotionValue, useSpring } from "motion/react";
import { useRef, useState } from "react";
import { Link } from "react-router";
import { useI18n } from "../../lib/i18n";
import { useSiteData } from "../../lib/site";
import { ButtonLink, SectionLabel } from "../Common";
import { RevealText, FadeUp } from "../Reveal";
import { ArrowUpRight } from "../Icons";
import { pad2 } from "../../lib/utils";

/** Big service rows with an image preview that follows the cursor. */
export function ServicesList({ showHeading = true }: { showHeading?: boolean }) {
  const { t, tf, path } = useI18n();
  const { services } = useSiteData();
  const [active, setActive] = useState<number | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const sx = useSpring(x, { stiffness: 150, damping: 20, mass: 0.5 });
  const sy = useSpring(y, { stiffness: 150, damping: 20, mass: 0.5 });
  const current = active !== null ? services[active] : null;

  return (
    <section className="relative bg-ink-2 py-28 sm:py-36">
      <div className="container-x">
        {showHeading && (
          <div className="mb-16 flex flex-col gap-8 lg:mb-24 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <SectionLabel>{t("home.services.label")}</SectionLabel>
              <RevealText as="h2" text={t("home.services.title")} className="display mt-6 max-w-[14ch] text-[clamp(2.4rem,6vw,6.5rem)]" />
            </div>
            <FadeUp>
              <ButtonLink to={path("/services")} variant="ghost">{t("nav.services")}</ButtonLink>
            </FadeUp>
          </div>
        )}
        <div
          ref={ref}
          className="relative"
          onPointerMove={(e) => {
            const r = ref.current?.getBoundingClientRect();
            if (!r) return;
            x.set(e.clientX - r.left);
            y.set(e.clientY - r.top);
          }}
          onPointerLeave={() => setActive(null)}
        >
          {services.map((s, i) => (
            <FadeUp key={s.id} delay={i * 0.04}>
              <Link
                to={path(`/services/${s.slug}`)}
                onPointerEnter={() => setActive(i)}
                className="group relative grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-4 border-t border-white/12 py-7 sm:gap-10 sm:py-9 lg:grid-cols-[80px_minmax(0,1.2fr)_minmax(0,1fr)_auto]"
              >
                <span className="text-sm font-medium tabular-nums text-white/40 transition-colors group-hover:text-brand">{pad2(i + 1)}</span>
                <span className="display min-w-0 hyphens-auto break-words text-[clamp(1.7rem,4.6vw,4.5rem)] transition-transform duration-700 ease-[var(--ease-expo)] group-hover:translate-x-4 rtl:group-hover:-translate-x-4">
                  {tf(s, "title")}
                </span>
                <span className="hidden max-w-md text-[15px] leading-relaxed text-white/50 transition-colors group-hover:text-white/80 lg:block">{tf(s, "summary")}</span>
                <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full border border-white/20 transition-all duration-500 group-hover:rotate-45 group-hover:border-brand group-hover:bg-brand sm:h-16 sm:w-16">
                  <ArrowUpRight className="h-5 w-5" />
                </span>
                <span className="absolute inset-x-0 bottom-0 h-px origin-left scale-x-0 bg-brand transition-transform duration-700 ease-[var(--ease-expo)] group-hover:scale-x-100 rtl:origin-right" />
              </Link>
            </FadeUp>
          ))}
          <div className="border-t border-white/12" />

          <motion.div
            className="pointer-events-none absolute left-0 top-0 z-10 hidden lg:block"
            style={{ x: sx, y: sy }}
            aria-hidden="true"
          >
            <AnimatePresence>
              {current && (
                <motion.div
                  key={current.id}
                  className="absolute -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-2xl shadow-2xl"
                  initial={{ opacity: 0, scale: 0.6, rotate: -8 }}
                  animate={{ opacity: 1, scale: 1, rotate: 0 }}
                  exit={{ opacity: 0, scale: 0.6, rotate: 8 }}
                  transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
                >
                  <img src={current.image} alt="" className="h-[260px] w-[360px] object-cover" />
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        </div>
      </div>
    </section>
  );
}
