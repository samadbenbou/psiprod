import { motion, useTransform } from "motion/react";
import { useRef } from "react";
import { useI18n } from "../../lib/i18n";
import { RevealText, FadeUp } from "../Reveal";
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
