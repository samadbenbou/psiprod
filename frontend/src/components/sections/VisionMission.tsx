import { useInView } from "motion/react";
import { useRef } from "react";
import { useI18n } from "../../lib/i18n";
import { cn, lines } from "../../lib/utils";
import { BigArrow, Star } from "../Icons";
import { FadeUp, RevealText } from "../Reveal";

const CARD =
  "relative flex min-h-[88svh] flex-col justify-between gap-16 overflow-hidden rounded-[28px] p-6 pt-24 sm:rounded-[40px] sm:p-10 sm:pt-28 lg:min-h-[92svh] lg:p-14 lg:pt-32";
const TITLE = "block text-[clamp(4rem,17.5vw,19rem)] font-bold uppercase leading-[0.8] tracking-[-0.05em] rtl:leading-[1.25]";
const STATEMENT = "max-w-[24ch] text-[clamp(1.6rem,3.5vw,3.6rem)] font-medium leading-[1.12] tracking-tight rtl:leading-[1.45]";

/**
 * Two full-screen cards: Mission slides over Vision while scrolling. It is plain sticky positioning, so it costs
 * nothing on phones. On screens too low to hold a card, they simply follow each other.
 */
export function VisionMission() {
  const { t } = useI18n();
  const points = lines(t("about.mission.points"));
  return (
    <section className="relative bg-ink px-2.5 pb-2.5 sm:px-4 sm:pb-4">
      <article className={cn(CARD, "bg-ink-2 pb-14 text-white sm:pb-24 lg:pb-24 [@media(min-height:640px)]:sticky [@media(min-height:640px)]:top-2.5")}>
        <Viewfinder />
        <FadeUp className="relative lg:ps-[42%]">
          <p className={STATEMENT}>{t("about.vision.text")}</p>
        </FadeUp>
        <RevealText as="h2" text={t("about.vision.title")} className={cn(TITLE, "relative")} />
      </article>

      <article className={cn(CARD, "mt-2.5 bg-brand text-ink sm:mt-4")}>
        <BigArrow className="pointer-events-none absolute bottom-6 end-6 h-10 w-auto text-brand-600 sm:bottom-10 sm:end-10 sm:h-24 lg:bottom-14 lg:end-14 lg:h-[25%]" />
        <div className="relative grid gap-12 lg:gap-14 lg:ps-[42%]">
          <FadeUp>
            <p className={cn(STATEMENT, "text-white")}>{t("about.mission.text")}</p>
          </FadeUp>
          {points.length > 0 && (
            <ul className="lg:grid lg:grid-cols-3 lg:gap-8">
              {points.map((p, i) => (
                <FadeUp as="li" key={p} delay={i * 0.08} className="flex items-center gap-4 border-t border-ink/30 py-4 text-lg font-semibold lg:items-start lg:text-xl">
                  <Star className="h-4 w-4 shrink-0 lg:mt-1.5" />
                  {p}
                </FadeUp>
              ))}
            </ul>
          )}
        </div>
        <RevealText as="h2" text={t("about.mission.title")} className={cn(TITLE, "relative")} />
      </article>
    </section>
  );
}

/** Photo behind Vision, seen through a camera viewfinder that settles when the card appears. */
function Viewfinder() {
  const ref = useRef<HTMLDivElement>(null);
  const shown = useInView(ref, { once: true, amount: 0.35 });
  return (
    <div ref={ref} aria-hidden="true" className="absolute inset-0">
      <img
        src="/media/works/events-audience.webp"
        alt=""
        loading="lazy"
        decoding="async"
        className={cn("h-full w-full object-cover object-[60%_50%] transition-transform duration-[1.6s] ease-[var(--ease-expo)]", !shown && "scale-[1.08]")}
      />
      <div className="absolute inset-0 bg-gradient-to-b from-ink/75 via-ink/35 to-ink/85" />
      <div className={cn("absolute inset-4 transition-transform duration-[1.2s] ease-[var(--ease-expo)] sm:inset-8", !shown && "scale-[1.12]")}>
        {["start-0 top-0 border-s-2 border-t-2", "end-0 top-0 border-e-2 border-t-2", "start-0 bottom-0 border-s-2 border-b-2", "end-0 bottom-0 border-e-2 border-b-2"].map((c) => (
          <span key={c} className={cn("absolute h-8 w-8 border-white sm:h-12 sm:w-12", c)} />
        ))}
      </div>
    </div>
  );
}
