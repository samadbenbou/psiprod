import { AnimatePresence, motion } from "motion/react";
import { useMemo } from "react";
import { useSearchParams } from "react-router";
import { useI18n } from "../lib/i18n";
import { useSiteData } from "../lib/site";
import { CTASection, PageHero, ProjectCard, useTitle } from "../components/Common";
import { cn } from "../lib/utils";

export default function Works() {
  const { t, tf } = useI18n();
  const { projects, services } = useSiteData();
  const [params, setParams] = useSearchParams();
  const filter = params.get("service") || "all";
  useTitle(t("meta.works.title"));

  const used = useMemo(() => services.filter((s) => projects.some((p) => p.service_id === s.id)), [services, projects]);
  const current = used.find((s) => s.slug === filter);
  const list = current ? projects.filter((p) => p.service_id === current.id) : projects;

  return (
    <>
      <PageHero label={t("works.hero.label")} title={t("works.hero.title")} text={t("works.hero.text")} />
      <section className="container-x pb-28 sm:pb-36">
        <div className="sticky top-[84px] z-20 mb-14 flex w-max max-w-full gap-2 overflow-x-auto rounded-full border border-white/10 bg-ink/80 p-1.5 backdrop-blur-xl touch:bg-ink/95 touch:backdrop-blur-none [scrollbar-width:none] lg:top-[96px]">
          {[{ slug: "all", label: t("common.all"), count: projects.length }, ...used.map((s) => ({ slug: s.slug, label: tf(s, "title"), count: projects.filter((p) => p.service_id === s.id).length }))].map(
            (f) => (
              <button
                key={f.slug}
                type="button"
                onClick={() => setParams(f.slug === "all" ? {} : { service: f.slug }, { replace: true, preventScrollReset: true })}
                className={cn(
                  "relative shrink-0 rounded-full px-5 py-3 text-sm font-medium backdrop-blur-xl touch:backdrop-blur-none transition-colors",
                  filter === f.slug || (f.slug === "all" && !current) ? "text-white" : "bg-ink/60 text-white/65 hover:text-white",
                )}
              >
                {(filter === f.slug || (f.slug === "all" && !current)) && (
                  <motion.span layoutId="filter-pill" className="absolute inset-0 rounded-full bg-brand" transition={{ type: "spring", stiffness: 400, damping: 35 }} />
                )}
                <span className="relative">
                  {f.label} <sup className="text-[10px] opacity-70">{f.count}</sup>
                </span>
              </button>
            ),
          )}
        </div>

        <motion.div layout className="grid gap-x-8 gap-y-16 sm:grid-cols-2">
          <AnimatePresence mode="popLayout">
            {list.map((p, i) => (
              <motion.div
                key={p.id}
                layout
                initial={{ opacity: 0, y: 60 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95 }}
                transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1], delay: Math.min(i, 6) * 0.05 }}
                className={i % 2 === 1 ? "sm:mt-28" : ""}
              >
                <ProjectCard heading="h2" project={p} aspect={i % 3 === 0 ? "aspect-[4/5]" : "aspect-[5/4]"} />
              </motion.div>
            ))}
          </AnimatePresence>
        </motion.div>
        {list.length === 0 && <p className="py-20 text-center text-white/50">{t("works.empty")}</p>}
      </section>
      <CTASection />
    </>
  );
}
