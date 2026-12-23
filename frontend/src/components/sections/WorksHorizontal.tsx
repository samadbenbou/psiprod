import { motion, useScroll, useSpring, useTransform } from "motion/react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useI18n } from "../../lib/i18n";
import { useSiteData } from "../../lib/site";
import type { Project } from "../../lib/types";
import { ButtonLink, ProjectCard, SectionLabel } from "../Common";
import { RevealText, FadeUp } from "../Reveal";

/** Featured projects: a pinned horizontal track on large screens, a plain list on phones (nothing there follows the scroll). */
export function WorksHorizontal() {
  const { projects } = useSiteData();
  const featured = (projects.filter((p) => p.featured).length ? projects.filter((p) => p.featured) : projects).slice(0, 8);
  const [desktop, setDesktop] = useState(() => window.matchMedia("(min-width: 1024px)").matches);

  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const on = () => setDesktop(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);

  return desktop ? <PinnedWorks featured={featured} /> : <WorksList featured={featured} />;
}

/** Vertical scroll drives the horizontal track. */
function PinnedWorks({ featured }: { featured: Project[] }) {
  const { dir } = useI18n();
  const section = useRef<HTMLElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const [distance, setDistance] = useState(0);

  useLayoutEffect(() => {
    if (!track.current) return;
    const el = track.current;
    const measure = () => setDistance(Math.max(0, el.scrollWidth - window.innerWidth));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    Array.from(el.children).forEach((c) => ro.observe(c));
    window.addEventListener("resize", measure);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [featured.length]);

  const { scrollYProgress } = useScroll({ target: section, offset: ["start start", "end end"] });
  const smooth = useSpring(scrollYProgress, { stiffness: 120, damping: 30, mass: 0.4 });
  const x = useTransform(smooth, [0, 1], [0, dir === "rtl" ? distance : -distance]);
  const bar = useTransform(smooth, [0, 1], ["0%", "100%"]);

  return (
    <section ref={section} className="relative" style={{ height: `calc(100vh + ${distance}px)` }}>
      <div className="sticky top-0 flex h-screen items-center overflow-hidden">
        <motion.div ref={track} style={{ x }} className="flex h-[74vh] w-max items-stretch gap-10 ps-12 pe-12 will-change-transform">
          <Heading />
          {featured.map((p, i) => (
            <div key={p.id} className="flex w-[min(34vw,560px)] shrink-0 flex-col justify-center">
              <ProjectCard project={p} index={i} aspect="aspect-[4/5] max-h-[58vh]" />
            </div>
          ))}
        </motion.div>
        <div className="absolute inset-x-12 bottom-8 h-px bg-white/10">
          <motion.div className="h-full origin-left bg-brand rtl:origin-right" style={{ width: bar }} />
        </div>
      </div>
    </section>
  );
}

function WorksList({ featured }: { featured: Project[] }) {
  return (
    <section className="py-28">
      <div className="container-x">
        <Heading />
        <div className="mt-16 grid gap-14 sm:grid-cols-2">
          {featured.map((p, i) => (
            <FadeUp key={p.id} delay={(i % 2) * 0.1}>
              <ProjectCard project={p} index={i} />
            </FadeUp>
          ))}
        </div>
      </div>
    </section>
  );
}

function Heading() {
  const { t, path } = useI18n();
  return (
    <div className="flex shrink-0 flex-col justify-between lg:w-[32vw] lg:pe-8">
      <div>
        <SectionLabel>{t("home.works.label")}</SectionLabel>
        <RevealText as="h2" text={t("home.works.title")} className="display mt-6 text-[clamp(2.4rem,5vw,5.5rem)]" />
      </div>
      <FadeUp className="mt-10">
        <ButtonLink to={path("/works")}>{t("common.view_all_works")}</ButtonLink>
      </FadeUp>
    </div>
  );
}
