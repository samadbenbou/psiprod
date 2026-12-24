import { motion, useTransform } from "motion/react";
import { useRef } from "react";
import { useI18n } from "../../lib/i18n";
import { useSiteData } from "../../lib/site";
import { SectionLabel } from "../Common";
import { Glow } from "../Glow";
import { RevealText, FadeUp } from "../Reveal";
import { Star } from "../Icons";
import { HistoryIcon } from "./HistoryIcons";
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

/** The years on one vertical line, an icon for each; on computers the title stays beside them. */
export function Timeline() {
  const { t, tf } = useI18n();
  const { milestones } = useSiteData();
  if (!milestones.length) return null;
  return (
    <section id="history" className="relative bg-ink py-28 sm:py-36">
      {/* Clipped here and not on the section, where it would stop the title from staying in place. Both lights end inside it. */}
      <div className="absolute inset-0 overflow-hidden" aria-hidden="true">
        <Glow className="-end-[350px] top-0 h-[900px] w-[900px] [--glow:0.42] lg:-end-[300px] lg:h-[1200px] lg:w-[1200px]" />
        <Glow className="-start-[450px] bottom-0 h-[900px] w-[900px] [--glow:0.32] lg:-start-[400px] lg:h-[1100px] lg:w-[1100px]" />
      </div>
      <div className="container-x relative">
        <div className="grid gap-14 lg:grid-cols-2 lg:gap-20">
          <div className="self-start lg:sticky lg:top-32">
            <SectionLabel>{t("history.label")}</SectionLabel>
            <RevealText as="h2" text={t("history.title")} className="display mt-6 max-w-[14ch] text-[clamp(2.2rem,4vw,4rem)]" />
          </div>
          <ol>
            {milestones.map((m) => (
              <FadeUp as="li" key={m.id} className="group relative flex gap-6 pb-12 last:pb-0 sm:gap-8">
                <span className="absolute bottom-0 start-6 top-12 w-px bg-white/20 group-last:hidden" aria-hidden="true" />
                <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full border border-white/20">
                  <HistoryIcon name={m.icon} className="h-6 w-6" />
                </span>
                <div>
                  <p className="text-4xl font-semibold leading-12 tabular-nums">{m.year}</p>
                  <p className="mt-1 text-sm font-semibold text-brand-300">{tf(m, "place")}</p>
                  <p className="mt-2 max-w-md text-base leading-relaxed text-white/70 sm:text-lg">{tf(m, "text")}</p>
                </div>
              </FadeUp>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}
