import { useImperativeHandle, useLayoutEffect, useRef, useState, type Ref } from "react";
import { cn } from "../lib/utils";
import { LOCALES, useLang } from "../suite/lang";
import { DAY, fmt, startOfDay, startOfMonth, startOfWeek } from "./time";

const yearOf = (wall: number) => new Date(wall).getUTCFullYear();
/** Years that can be reached by scrolling, around the one that is opened. */
const BEFORE = 10;
const AFTER = 20;

/** Goes `n` years further, for the arrows of the page. */
export type YearSteps = (n: number) => void;

/**
 * The years one under the other, each with its twelve small months; touching a month opens it. Every year has the same
 * height (six weeks a month), so only the ones near the screen are drawn.
 */
export function YearView({ value, now, first, steps, onPick }: { value: number; now: number; first: number; steps: Ref<YearSteps>; onPick: (month: number) => void }) {
  const locale = LOCALES[useLang()];
  const [from] = useState(() => yearOf(value) - BEFORE);
  const [near, setNear] = useState(BEFORE);
  const [height, setHeight] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const drawn = useRef<HTMLElement>(null);
  const placed = useRef(0);
  /** The year on the way, while the page still moves to it: two quick touches go two years further. */
  const going = useRef<{ year: number; until: number } | null>(null);

  useLayoutEffect(() => {
    const el = drawn.current;
    if (!el) return;
    const size = new ResizeObserver(() => setHeight(el.getBoundingClientRect().height));
    setHeight(el.getBoundingClientRect().height);
    size.observe(el);
    return () => size.disconnect();
  }, [near]);
  // At the opening, and in the same place when the size of the window changes.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || !height || height === placed.current) return;
    el.scrollTop = placed.current ? (el.scrollTop / placed.current) * height : BEFORE * height;
    placed.current = height;
  }, [height]);
  useImperativeHandle(steps, () => (n) => {
    const el = box.current;
    if (!el || !height) return;
    const at = going.current && going.current.until > Date.now() ? going.current.year : Math.round(el.scrollTop / height);
    const year = Math.max(0, Math.min(BEFORE + AFTER, at + n));
    going.current = { year, until: Date.now() + 500 };
    el.scrollTo({ top: year * height, behavior: "smooth" });
  }, [height]);

  return (
    // The months reach 6 px past their column when pressed: without this room an iPhone lets the page slide sideways.
    <div ref={box} onScroll={(e) => height && setNear(Math.round(e.currentTarget.scrollTop / height))} className="under-tabs-scroll relative -mx-1.5 min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain px-1.5">
      {Array.from({ length: BEFORE + AFTER + 1 }, (_, i) => {
        const year = from + i;
        const close = Math.abs(i - near) < 2;
        return (
          <section key={year} ref={i === near ? drawn : undefined} aria-label={String(year)} style={close ? undefined : { height }} className="pb-5">
            {close && (
              <>
                <h3 className={cn("border-b border-fg/[0.08] pb-2 pt-1 text-3xl font-bold tabular-nums", year === yearOf(now) && "text-brand-600")}>{year}</h3>
                <div className="mt-3 grid grid-cols-3 gap-x-4 gap-y-4 lg:grid-cols-4 lg:gap-x-8 lg:gap-y-6">
                  {Array.from({ length: 12 }, (_, m) => (
                    <SmallMonth key={m} month={Date.UTC(year, m, 1)} open={Date.UTC(year, m, 1) === startOfMonth(value)} now={now} first={first} locale={locale} onPick={onPick} />
                  ))}
                </div>
              </>
            )}
          </section>
        );
      })}
    </div>
  );
}

function SmallMonth({ month, open, now, first, locale, onPick }: { month: number; open: boolean; now: number; first: number; locale: string; onPick: (month: number) => void }) {
  const start = startOfWeek(month, first);
  const today = startOfDay(now);
  return (
    <button type="button" onClick={() => onPick(month)} aria-label={fmt(month, locale, { month: "long", year: "numeric" })} aria-current={open ? "date" : undefined} className="-m-1.5 rounded-2xl p-1.5 text-start hover:bg-fg/[0.04] active:bg-fg/[0.08]">
      <span className={cn("block truncate text-[17px] font-semibold max-[374px]:text-[15px] first-letter:uppercase", month === startOfMonth(now) && "text-brand-600")}>{fmt(month, locale, { month: "long" })}</span>
      <span className="mt-1 grid grid-cols-7 text-center text-[10px] leading-4 max-[374px]:text-[8.5px] tabular-nums lg:text-xs lg:leading-6" aria-hidden="true">
        {Array.from({ length: 42 }, (_, i) => {
          const d = start + i * DAY;
          return (
            <span key={i} className={cn("h-4 lg:h-6", d === today && startOfMonth(d) === month && "-mx-0.5 rounded-full bg-brand font-bold text-white lg:mx-auto lg:w-6")}>
              {startOfMonth(d) === month ? new Date(d).getUTCDate() : ""}
            </span>
          );
        })}
      </span>
    </button>
  );
}
