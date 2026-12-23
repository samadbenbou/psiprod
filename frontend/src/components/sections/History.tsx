import { useInView } from "motion/react";
import { useRef, type CSSProperties } from "react";
import { useI18n } from "../../lib/i18n";
import { useSiteData } from "../../lib/site";
import type { Milestone } from "../../lib/types";
import { cn } from "../../lib/utils";
import { SectionLabel } from "../Common";
import { RevealText } from "../Reveal";
import { HistoryIcon } from "./StoryIcons";

const PER_ROW = 3;

/**
 * The years on one continuous red road: straight down on phones; on large screens it winds, one row in reading
 * order and the next one back. Each stretch is drawn once, when it enters the screen (CSS transitions).
 */
export function History() {
  const { t } = useI18n();
  const { milestones } = useSiteData();
  if (!milestones.length) return null;
  return (
    <section id="history" className="overflow-hidden bg-paper py-24 text-ink sm:py-32">
      <div className="container-x">
        <SectionLabel dark>{t("history.label")}</SectionLabel>
        <RevealText as="h2" text={t("history.title")} className="display mt-6 max-w-[18ch] text-[clamp(2.4rem,6.4vw,7rem)]" />
        <ol className="mt-16 lg:mt-24 lg:grid lg:auto-rows-fr lg:grid-cols-3 lg:px-20">
          {milestones.map((m, i) => (
            <Year key={m.id} item={m} index={i} last={i === milestones.length - 1} />
          ))}
        </ol>
      </div>
    </section>
  );
}

function Year({ item, index, last }: { item: Milestone; index: number; last: boolean }) {
  const { tf } = useI18n();
  const ref = useRef<HTMLLIElement>(null);
  const shown = useInView(ref, { once: true, amount: 0.25 });
  const row = Math.floor(index / PER_ROW);
  const step = index % PER_ROW;
  const back = row % 2 === 1;
  const turn = step === PER_ROW - 1 && !last;
  const place = { "--col": back ? PER_ROW - step : step + 1, "--row": row + 1, "--wait": `${step * 260}ms` } as CSSProperties;
  // The road starts at the first icon and stops at the last one.
  const stretch = index === 0 ? "start-14 end-0" : last ? (back ? "start-14 end-0" : "start-0 w-14") : "inset-x-0";

  return (
    <li ref={ref} style={place} className={cn("relative flex gap-6 pb-14 last:pb-0 sm:gap-8 lg:col-start-(--col) lg:row-start-(--row) lg:block lg:pb-20 lg:last:pb-0", shown && "is-shown")}>
      {!last && <span aria-hidden="true" className={cn("road absolute start-8 top-9 h-full w-2 origin-top bg-brand lg:hidden", !shown && "scale-y-0")} />}
      {(index > 0 || !last) && (
        <span
          aria-hidden="true"
          className={cn("road absolute top-[50px] hidden h-3 bg-brand lg:block", stretch, back ? "origin-right rtl:origin-left" : "origin-left rtl:origin-right", !shown && "scale-x-0")}
        />
      )}
      {turn && (
        <span
          aria-hidden="true"
          className={cn(
            "road-turn absolute top-[50px] hidden h-[calc(100%+12px)] w-20 border-[12px] border-brand lg:block",
            back ? "end-full rounded-s-[72px] border-e-0" : "start-full rounded-e-[72px] border-s-0",
          )}
        />
      )}
      <span className={cn("road-stop relative z-1 grid h-[72px] w-[72px] shrink-0 place-items-center rounded-full bg-ink text-white ring-8 ring-paper lg:h-28 lg:w-28 lg:ring-[10px]", !shown && "scale-0")}>
        <HistoryIcon name={item.icon} className="h-10 w-10 lg:h-16 lg:w-16" />
      </span>
      <div className={cn("road-text min-w-0 pt-1 lg:pe-10 lg:pt-8", !shown && "translate-y-6 opacity-0")}>
        <h3 dir="ltr" className="text-[clamp(3.2rem,5.4vw,5.6rem)] font-bold leading-none tracking-[-0.05em] tabular-nums rtl:text-right">
          {item.year}
        </h3>
        {tf(item, "place") && <p className="mt-3 font-semibold text-brand-600">{tf(item, "place")}</p>}
        <p className="mt-2 max-w-[32ch] text-lg leading-snug text-ink/75 rtl:leading-relaxed">{tf(item, "text")}</p>
      </div>
    </li>
  );
}
