import { motion, useTransform } from "motion/react";
import { useRef } from "react";
import { useI18n } from "../../lib/i18n";
import { useSiteData } from "../../lib/site";
import { SectionLabel } from "../Common";
import { RevealText, FadeUp, DrawLine } from "../Reveal";
import { Star } from "../Icons";
import { useSectionProgress } from "../useSectionProgress";

export function VisionMission() {
  const { t } = useI18n();
  const ref = useRef<HTMLElement>(null);
  const scrollYProgress = useSectionProgress(ref, ["start end", "end start"], 0);
  const rotate = useTransform(scrollYProgress, [0, 1], [0, 180]);
  const items = [
    { title: t("about.vision.title"), text: t("about.vision.text") },
    { title: t("about.mission.title"), text: t("about.mission.text") },
  ];
  return (
    <section ref={ref} className="relative bg-paper text-ink">
      <div className="container-x grid lg:grid-cols-2">
        {items.map((it, i) => (
          <div key={i} className={`relative border-ink/15 py-20 sm:py-28 lg:py-36 ${i === 0 ? "lg:border-e lg:pe-16" : "border-t lg:border-t-0 lg:ps-16 lg:pt-56"}`}>
            <motion.div style={{ rotate }} className="mb-8 inline-block">
              <Star className="h-16 w-16 text-brand sm:h-24 sm:w-24" />
            </motion.div>
            <RevealText as="h2" text={it.title} className="block text-[clamp(3.5rem,9vw,8.5rem)] font-normal uppercase leading-[0.95] tracking-tight rtl:leading-[1.3]" />
            <FadeUp delay={0.15}>
              <p className="mt-8 max-w-lg text-lg font-medium uppercase leading-relaxed tracking-wide text-ink/80 sm:text-xl rtl:normal-case">{it.text}</p>
            </FadeUp>
          </div>
        ))}
      </div>
    </section>
  );
}

export function Timeline({ dark = false }: { dark?: boolean }) {
  const { t, tf } = useI18n();
  const { milestones } = useSiteData();
  if (!milestones.length) return null;
  const muted = dark ? "text-white/55" : "text-ink/55";
  return (
    <section className={dark ? "bg-ink py-28 sm:py-36" : "bg-paper pb-28 text-ink sm:pb-36"}>
      <div className="container-x">
        <div className={`flex flex-col gap-6 pt-20 lg:flex-row lg:items-end lg:justify-between ${dark ? "" : "border-t border-ink/15"}`}>
          <div>
            <SectionLabel dark={!dark}>{t("history.label")}</SectionLabel>
            <RevealText as="h2" text={t("history.title")} className="display mt-6 max-w-[18ch] text-[clamp(2.2rem,5vw,5rem)]" />
          </div>
        </div>
        <DrawLine className={`mt-16 ${dark ? "text-white/20" : "text-ink"}`} />
        <ol className="mt-12 grid gap-x-8 gap-y-14 sm:grid-cols-2 lg:grid-cols-4">
          {milestones.map((m, i) => (
            <FadeUp as="li" key={m.id} delay={(i % 4) * 0.08} className="group">
              <div className="inline-flex flex-col items-start">
                <span className={`px-3 py-1 text-4xl font-semibold tabular-nums text-white sm:text-5xl ${i % 2 ? "bg-brand" : "bg-ink"} transition-transform duration-500 group-hover:-translate-y-1`}>
                  {m.year}
                </span>
                <span className={`border px-3 py-2 text-[12px] font-medium uppercase ${dark ? "border-white/30" : "border-ink"}`}>{tf(m, "place")}</span>
              </div>
              <p className={`mt-6 max-w-xs text-[15px] font-medium uppercase leading-relaxed rtl:normal-case ${muted}`}>{tf(m, "text")}</p>
            </FadeUp>
          ))}
        </ol>
      </div>
    </section>
  );
}
