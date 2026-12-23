import { useInView } from "motion/react";
import { useRef, type PointerEvent, type ReactNode } from "react";
import { useI18n } from "../../lib/i18n";
import { cn, IS_TOUCH, lines } from "../../lib/utils";
import { FadeUp, RevealText } from "../Reveal";
import { MissionIcon, PromiseIcon, VisionIcon } from "./StoryIcons";

/** Two color blocks with a large drawn icon each, and the promises of the mission below. */
export function VisionMission() {
  const { t } = useI18n();
  const points = lines(t("about.mission.points"));
  return (
    <section className="bg-ink px-2.5 pb-2.5 sm:px-4 sm:pb-4">
      <div className="grid gap-2.5 sm:gap-4 lg:grid-cols-2">
        <Panel className="bg-paper text-ink" title={t("about.vision.title")} text={t("about.vision.text")} icon={(shown) => <VisionIcon shown={shown} className="h-full w-auto max-w-full" />} />
        <Panel className="bg-brand text-ink" title={t("about.mission.title")} text={t("about.mission.text")} icon={(shown) => <MissionIcon shown={shown} className="h-full w-auto max-w-full" />} />
      </div>
      {points.length > 0 && (
        <ul className="mt-2.5 grid gap-2.5 sm:mt-4 sm:grid-cols-3 sm:gap-4">
          {points.map((p, i) => (
            <li key={p} className="rounded-[24px] bg-ink-3 sm:rounded-[32px]">
              <FadeUp delay={i * 0.08} className="flex items-center gap-5 p-6 sm:flex-col sm:items-start sm:gap-8 sm:p-8 xl:flex-row xl:items-center xl:p-10">
                <PromiseIcon index={i} className="h-14 w-14 shrink-0 xl:h-16 xl:w-16" />
                <p className="text-xl font-semibold leading-snug xl:text-2xl">{p}</p>
              </FadeUp>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Panel({ title, text, icon, className }: { title: string; text: string; icon: (shown: boolean) => ReactNode; className: string }) {
  const ref = useRef<HTMLElement>(null);
  const shown = useInView(ref, { once: true, amount: 0.3 });
  /** With a mouse, the eye looks at the pointer. */
  const look = (e: PointerEvent<HTMLElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty("--look-x", `${((e.clientX - box.left) / box.width - 0.5) * 90}px`);
    e.currentTarget.style.setProperty("--look-y", `${((e.clientY - box.top) / box.height - 0.35) * 40}px`);
  };
  return (
    <article ref={ref} onPointerMove={IS_TOUCH ? undefined : look} className={cn("flex flex-col justify-between gap-14 rounded-[28px] p-7 sm:rounded-[40px] sm:p-12 lg:min-h-[min(86vh,820px)] xl:p-16", className)}>
      <div className="h-40 sm:h-56 xl:h-64">{icon(shown)}</div>
      <div>
        <RevealText as="h2" text={title} className="display block text-[clamp(3.6rem,8.4vw,9rem)]" />
        <FadeUp delay={0.1}>
          <p className="mt-6 max-w-[34ch] lg:min-h-[4lh] text-[clamp(1.15rem,1.55vw,1.6rem)] font-medium leading-snug rtl:leading-relaxed">{text}</p>
        </FadeUp>
      </div>
    </article>
  );
}
