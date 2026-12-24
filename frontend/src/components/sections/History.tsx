import { useMotionValueEvent, useScroll } from "motion/react";
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { useI18n } from "../../lib/i18n";
import { useSiteData } from "../../lib/site";
import type { Milestone } from "../../lib/types";
import { cn, IS_TOUCH } from "../../lib/utils";
import { SectionLabel } from "../Common";
import { TopGlow } from "../Glow";
import { ArrowRight } from "../Icons";
import { useLenis } from "../SmoothScroll";
import { HistoryIcon } from "./HistoryIcons";

/** Angle between two years on the wheel, in degrees. */
const STEP = 24;
/** Scroll distance of one year on large screens, in % of the screen height. */
const SCROLL_PER_YEAR = 55;

const PINNABLE = "(min-width: 1024px) and (min-height: 700px)";

/**
 * The years on a large wheel, like the ring of a camera lens. On computers the section stays in place and
 * scrolling turns the wheel from year to year; elsewhere it turns with a swipe, the arrows or a tap on a year.
 * The wheel only moves when the year changes (CSS transitions), never on each frame of the scroll.
 */
export function History() {
  const { milestones } = useSiteData();
  const [pinned, setPinned] = useState(() => !IS_TOUCH && window.matchMedia(PINNABLE).matches);
  useEffect(() => {
    if (IS_TOUCH) return;
    const mq = window.matchMedia(PINNABLE);
    const on = () => setPinned(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  if (!milestones.length) return null;
  return pinned ? <PinnedWheel items={milestones} /> : <SwipeWheel items={milestones} />;
}

function PinnedWheel({ items }: { items: Milestone[] }) {
  const ref = useRef<HTMLElement>(null);
  const lenis = useLenis();
  const [active, setActive] = useState(0);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end end"] });
  useMotionValueEvent(scrollYProgress, "change", (v) => setActive(Math.min(items.length - 1, Math.floor(v * items.length))));
  const go = (i: number) => {
    const el = ref.current;
    if (!el) return;
    const travel = el.offsetHeight - window.innerHeight;
    const top = el.getBoundingClientRect().top + window.scrollY + (travel * (i + 0.5)) / items.length;
    if (lenis.current) lenis.current.scrollTo(top);
    else window.scrollTo({ top });
  };
  return (
    <section ref={ref} id="history" className="relative bg-ink" style={{ height: `calc(100vh + ${items.length * SCROLL_PER_YEAR}vh)` }}>
      <Wheel items={items} active={active} go={go} className="sticky top-0 h-screen" />
    </section>
  );
}

function SwipeWheel({ items }: { items: Milestone[] }) {
  const { dir } = useI18n();
  const [active, setActive] = useState(0);
  const from = useRef<number | null>(null);
  const go = (i: number) => setActive(Math.max(0, Math.min(items.length - 1, i)));
  const down = (e: PointerEvent) => {
    from.current = e.clientX;
  };
  const up = (e: PointerEvent) => {
    const moved = from.current === null ? 0 : e.clientX - from.current;
    from.current = null;
    if (Math.abs(moved) > 40) go(active + (moved < 0 ? 1 : -1) * (dir === "rtl" ? -1 : 1));
  };
  return (
    <section id="history" className="relative touch-pan-y bg-ink select-none" onPointerDown={down} onPointerUp={up} onPointerCancel={() => (from.current = null)}>
      <Wheel items={items} active={active} go={go} className="relative h-[780px]" />
    </section>
  );
}

function Wheel({ items, active, go, className }: { items: Milestone[]; active: number; go: (i: number) => void; className: string }) {
  const { t, tf, dir } = useI18n();
  const sign = dir === "rtl" ? -1 : 1;
  const item = items[Math.min(active, items.length - 1)];
  const turn = (deg: number) => ({ transform: `rotate(${deg * sign}deg)` }) as CSSProperties;
  return (
    <div className={cn("overflow-hidden [--node:64px] [--r:300px] [--top:230px] sm:[--r:380px] lg:[--node:88px] lg:[--r:min(43vw,88vh)] lg:[--top:max(31vh,240px)]", className)}>
      <TopGlow />
      <div className="container-x relative pt-14 lg:pt-[9vh]">
        <h2>
          <SectionLabel>{t("history.label")}</SectionLabel>
          <span className="sr-only">{t("history.title")}</span>
        </h2>
      </div>
      <ol className="sr-only">
        {items.map((m) => (
          <li key={m.id}>
            {m.year}, {tf(m, "place")}: {tf(m, "text")}
          </li>
        ))}
      </ol>

      {/* The wheel: its center is --r below the current icon. */}
      <div className="absolute start-1/2 top-[calc(var(--top)+var(--r))] h-0 w-0">
        <div className="wheel absolute" style={turn(-active * STEP)}>
          <svg viewBox="-100 -100 200 200" className="absolute -left-(--r) -top-(--r) h-[calc(var(--r)*2)] w-[calc(var(--r)*2)] max-w-none overflow-visible" fill="none" aria-hidden="true">
            <circle r="100" stroke="#fff" strokeOpacity="0.16" strokeWidth="0.25" />
            {/* 120 marks, as on a focus ring */}
            <circle r="90.5" stroke="#fff" strokeOpacity="0.3" strokeWidth="2.2" pathLength={1200} strokeDasharray="0.6 9.4" />
          </svg>
          {items.map((m, i) => {
            const on = i === active;
            const far = Math.abs(i - active) > 3; // would show at the bottom of the wheel
            return (
              <div key={m.id} className="absolute" style={{ transform: `rotate(${i * STEP * sign}deg) translateY(calc(var(--r) * -1))` }}>
                <button
                  type="button"
                  onClick={() => go(i)}
                  aria-label={m.year}
                  aria-current={on ? "step" : undefined}
                  className={cn("wheel absolute -left-[calc(var(--node)/2)] -top-[calc(var(--node)/2)] h-(--node) w-(--node)", far && "wheel-far")}
                  style={turn((active - i) * STEP)}
                >
                  <span className={cn("wheel-stop grid h-full w-full place-items-center rounded-full text-white", on ? "scale-[1.7] bg-brand [--accent:var(--color-ink)]" : "bg-ink-3 hover:bg-ink-4")}>
                    <HistoryIcon name={m.icon} className="h-[54%] w-[54%]" />
                  </span>
                  <span dir="ltr" className={cn("absolute inset-x-0 bottom-full pb-2.5 text-center text-sm font-semibold text-white/70 tabular-nums transition-opacity duration-300 lg:text-base", on && "opacity-0")}>
                    {m.year}
                  </span>
                </button>
              </div>
            );
          })}
        </div>
      </div>

      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-[calc(var(--top)+var(--node)+20px)] px-6 text-center lg:top-[calc(var(--top)+var(--node)+2vh)]">
        <Digits year={item.year} />
        <div key={item.id} className="wheel-text mx-auto mt-4 max-w-[19rem] sm:max-w-md lg:mt-[2.5vh] lg:max-w-xl">
          <p className="text-base font-semibold text-brand-300 lg:text-xl">{tf(item, "place")}</p>
          <p className="mt-2 text-lg leading-snug text-white/85 lg:mt-3 lg:text-[clamp(1.25rem,1.7vw,1.75rem)] rtl:leading-relaxed">{tf(item, "text")}</p>
        </div>
      </div>

      <div className="absolute inset-x-0 bottom-7 flex items-center justify-center gap-4 lg:bottom-[5vh]">
        {([-1, 1] as const).map((by) => (
          <button
            key={by}
            type="button"
            onClick={() => go(active + by)}
            disabled={by < 0 ? active === 0 : active === items.length - 1}
            aria-label={t(by < 0 ? "history.previous" : "history.next")}
            className="grid h-13 w-13 place-items-center rounded-full border border-white/30 text-white transition-colors duration-300 enabled:hover:border-white enabled:hover:bg-white enabled:hover:text-ink disabled:opacity-25"
          >
            <ArrowRight className={cn("h-5 w-5", by < 0 && "rotate-180")} />
          </button>
        ))}
      </div>
    </div>
  );
}

const DIGITS = "0123456789";

/** The year in very large type; each digit rolls to its next value. */
function Digits({ year }: { year: string }) {
  return (
    <p dir="ltr" className={cn("flex justify-center font-bold leading-none text-white tabular-nums", year.length > 4 ? "text-[clamp(3rem,7vw,7rem)]" : "text-[clamp(7rem,min(14.5vw,26vh),15rem)]")}>
      {[...year].map((char, i) =>
        DIGITS.includes(char) ? (
          <span key={i} className="-ms-[0.08em] block h-[0.86em] overflow-hidden px-[0.03em] first:ms-0">
            <span className="wheel -mt-[0.07em] block" style={{ transform: `translateY(-${Number(char) * 10}%)` }}>
              {[...DIGITS].map((d) => (
                <span key={d} className="block h-[1em]">
                  {d}
                </span>
              ))}
            </span>
          </span>
        ) : (
          <span key={i}>{char}</span>
        ),
      )}
    </p>
  );
}
