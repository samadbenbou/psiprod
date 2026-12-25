import { motion, useTransform } from "motion/react";
import { useEffect, useRef, type ReactNode } from "react";
import { Link } from "react-router";
import { useI18n } from "../lib/i18n";
import { useSiteData } from "../lib/site";
import type { Project } from "../lib/types";
import { cn } from "../lib/utils";
import { TopGlow } from "./Glow";
import { ArrowUpRight, Star } from "./Icons";
import { RevealText, FadeUp } from "./Reveal";
import { Magnetic } from "./Magnetic";
import { RollText } from "./Header";
import { useSectionProgress } from "./useSectionProgress";

/** Browser tab title. seoTitle (the page's own Google title, set in /admin) is used as it is: Google reads the title after the app has started. */
export function useTitle(title?: string, seoTitle?: string | null) {
  const { t } = useI18n();
  const own = title && seoTitle ? seoTitle.trim() : "";
  useEffect(() => {
    document.title = own || (title ? `${title} — PSIPROD` : t("meta.home.title") || "PSIPROD");
  }, [own, title, t]);
}

export function SectionLabel({ children, className = "", dark = false, as: Tag = "span" }: { children: ReactNode; className?: string; dark?: boolean; as?: "span" | "h2" }) {
  return (
    <Tag className={cn("eyebrow", dark && "text-ink/60", className)}>
      <Star className="h-3.5 w-3.5 text-brand" />
      {children}
    </Tag>
  );
}

/** `place`: smaller second line of the main heading, such as "in Casablanca and worldwide". */
export function PageHero({ label, title, place, text, children }: { label: string; title: string; place?: string; text?: string; children?: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  const scrollYProgress = useSectionProgress(ref, ["start start", "end start"], 0);
  const y = useTransform(scrollYProgress, [0, 1], [0, 120]);
  const opacity = useTransform(scrollYProgress, [0, 0.8], [1, 0]);
  return (
    <section ref={ref} className="relative overflow-hidden pt-40 pb-16 sm:pt-48 lg:pt-56 lg:pb-24">
      <TopGlow />
      <motion.div style={{ y, opacity }} className="container-x relative">
        <FadeUp>
          <SectionLabel>{label}</SectionLabel>
        </FadeUp>
        {place ? (
          <h1 className="display mt-6 text-[clamp(2.6rem,7.5vw,8rem)]">
            <RevealText text={title} className="block max-w-[16ch]" stagger={0.06} />{" "}
            <RevealText text={place} className="mt-4 block text-[clamp(1.2rem,2.6vw,2.6rem)] font-light tracking-normal text-white/70" stagger={0.04} delay={0.2} />
          </h1>
        ) : (
          <RevealText as="h1" text={title} className="display mt-6 max-w-[16ch] text-[clamp(2.6rem,7.5vw,8rem)]" stagger={0.06} />
        )}
        {text && (
          <FadeUp delay={0.3} className="mt-8 max-w-2xl text-lg leading-relaxed text-white/65 sm:text-xl">
            <p>{text}</p>
          </FadeUp>
        )}
        {children}
      </motion.div>
    </section>
  );
}

export function ProjectCard({ project, className = "", aspect = "aspect-[4/5]", index, heading: Heading = "h3" }: { project: Project; className?: string; aspect?: string; index?: number; heading?: "h2" | "h3" }) {
  const { tf, t, path } = useI18n();
  const { services } = useSiteData();
  const service = services.find((s) => s.id === project.service_id);
  return (
    <Link to={path(`/works/${project.slug}`)} className={cn("group block", className)} data-cursor={t("common.view")}>
      <div className={cn("relative overflow-hidden rounded-[22px] bg-ink-3", aspect)}>
        <img
          src={project.cover}
          alt={tf(project, "title")}
          loading="lazy"
          decoding="async"
          className="absolute inset-0 h-full w-full object-cover transition-transform duration-[1.2s] ease-[var(--ease-expo)] group-hover:scale-[1.06]"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-ink/70 via-transparent to-transparent opacity-80 transition-opacity duration-500 group-hover:opacity-100" />
        {service && (
          <span className="absolute start-4 top-4 rounded-full bg-ink/60 px-3.5 py-1.5 text-[12px] font-medium text-white backdrop-blur-md touch:backdrop-blur-none">
            {tf(service, "title")}
          </span>
        )}
        {typeof index === "number" && (
          <span className="absolute end-5 top-4 text-sm font-semibold tabular-nums text-white/80" dir="ltr">
            {String(index + 1).padStart(2, "0")}
          </span>
        )}
        <span className="absolute bottom-4 end-4 grid h-12 w-12 scale-50 place-items-center rounded-full bg-brand text-white opacity-0 transition-all duration-500 group-hover:scale-100 group-hover:opacity-100">
          <ArrowUpRight className="h-5 w-5" />
        </span>
      </div>
      <div className="mt-5 flex items-start justify-between gap-4">
        <div>
          <Heading className="text-xl font-semibold leading-snug sm:text-2xl">{tf(project, "title")}</Heading>
          <p className="mt-1 text-sm text-white/50">{[project.client, tf(project, "location")].filter(Boolean).join(" · ")}</p>
        </div>
        {project.year && <span className="shrink-0 text-sm text-white/40 tabular-nums">{project.year}</span>}
      </div>
    </Link>
  );
}

export function CTASection() {
  const { t, path } = useI18n();
  const { settings } = useSiteData();
  const ref = useRef<HTMLElement>(null);
  const scrollYProgress = useSectionProgress(ref, ["start end", "end end"], 1);
  const draw = useTransform(scrollYProgress, [0.15, 0.85], [0, 1]);
  const rotate = useTransform(scrollYProgress, [0, 1], [-25, 0]);
  return (
    <section ref={ref} className="relative overflow-hidden bg-brand text-ink">
      <div className="container-x relative grid gap-12 py-24 sm:py-32 lg:grid-cols-[1.4fr_1fr] lg:items-center lg:py-40">
        <div>
          <h2 className="display text-[clamp(3rem,10vw,10.5rem)]">
            <RevealText text={t("cta.line1")} className="block font-light" />{" "}
            <RevealText text={t("cta.line2")} className="block" delay={0.1} />{" "}
            <RevealText text={t("cta.line3")} className="block text-white" delay={0.2} />
          </h2>
          <FadeUp delay={0.2} className="mt-10 flex flex-col gap-8 sm:flex-row sm:items-center">
            <Magnetic>
              <Link to={path("/contact")} className="btn btn-dark group !px-8 !py-5 text-base">
                <RollText>{t("common.start_project")}</RollText>
                <ArrowUpRight className="h-5 w-5 transition-transform duration-500 group-hover:rotate-45" />
              </Link>
            </Magnetic>
            <div>
              <p className="max-w-sm text-ink/75">{t("cta.text")}</p>
              {settings.contact_email && (
                <a href={`mailto:${settings.contact_email}`} className="link-underline mt-2 inline-block text-lg font-semibold">
                  {settings.contact_email}
                </a>
              )}
            </div>
          </FadeUp>
        </div>
        <motion.svg viewBox="0 0 340 340" className="mx-auto hidden w-full max-w-[420px] text-ink lg:block rtl:-scale-x-100" style={{ rotate }} aria-hidden="true">
          <motion.path d="M4 336 336 4" stroke="currentColor" strokeWidth="14" fill="none" style={{ pathLength: draw }} />
          <motion.path d="M4 4h332v332" stroke="currentColor" strokeWidth="14" fill="none" style={{ pathLength: draw }} />
        </motion.svg>
      </div>
    </section>
  );
}

export function ButtonLink({ to, children, variant = "primary", className = "" }: { to: string; children: string; variant?: "primary" | "ghost" | "dark" | "light"; className?: string }) {
  return (
    <Magnetic>
      <Link to={to} className={cn("btn group", `btn-${variant}`, className)}>
        <RollText>{children}</RollText>
        <ArrowUpRight className="h-4 w-4 transition-transform duration-500 group-hover:rotate-45" />
      </Link>
    </Magnetic>
  );
}
