import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { cn } from "../lib/utils";
import { LOCALES, useLang } from "../suite/lang";
import { useT } from "./strings";
import { DAY, fmt } from "./time";

/** Days on the screen: an odd number, the chosen one is in the middle. */
const SHOWN = 5;
/** Days that can be reached in one go on each side; the line starts again around the chosen day near its end. */
const REACH = 200;
const MARGIN = 40;
/** Days drawn around the middle. */
const DRAWN = 12;
const STILL_MS = 110;

/**
 * The days on one line that slides under the finger, over the months: the one that stops in the middle is chosen.
 */
export function DayStrip({ day, today, busy, onDay }: { day: number; today: number; busy: (day: number) => boolean; onDay: (day: number) => void }) {
  const t = useT();
  const lang = useLang();
  const locale = LOCALES[lang];
  const way = lang === "ar" ? -1 : 1; // the scroll of a right-to-left line is negative
  const box = useRef<HTMLDivElement>(null);
  const [cell, setCell] = useState(0);
  const [origin, setOrigin] = useState(day);
  const [middle, setMiddle] = useState(day);
  const touching = useRef(false);
  const timer = useRef(0);
  const settled = useRef({ cell: 0, origin: 0 });
  const index = Math.round((day - origin) / DAY) + REACH;
  if (index < MARGIN || index > 2 * REACH - MARGIN) setOrigin(day);

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const size = new ResizeObserver(() => setCell(el.clientWidth / SHOWN));
    setCell(el.clientWidth / SHOWN);
    size.observe(el);
    return () => size.disconnect();
  }, []);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || !cell) return;
    const moved = settled.current.cell !== cell || settled.current.origin !== origin;
    settled.current = { cell, origin };
    const left = index * cell * way;
    const far = Math.abs(el.scrollLeft - left) / cell;
    if (moved || far > DRAWN) {
      setMiddle(day);
      el.scrollTo({ left, behavior: "instant" });
    } else if (far > 0.02) el.scrollTo({ left, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  }, [index, cell, origin, way, day]);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const at = () => origin + (Math.round(((box.current?.scrollLeft ?? 0) * way) / cell) - REACH) * DAY;
  const wait = () => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      if (touching.current || !cell) return;
      const d = at();
      if (d !== day) onDay(d);
    }, STILL_MS);
  };
  const lifted = () => {
    touching.current = false;
    wait();
  };

  return (
    <div className="relative h-[104px] shrink-0 overflow-hidden">
      <span aria-hidden="true" className="absolute inset-y-1 left-1/2 -translate-x-1/2 rounded-3xl bg-brand" style={{ width: Math.min(cell - 6, 72) }} />
      <div
        ref={box}
        role="group"
        aria-label={t("Days")}
        onScroll={() => {
          if (!cell) return;
          setMiddle(at());
          wait();
        }}
        onTouchStart={() => (touching.current = true)}
        onTouchEnd={lifted}
        onTouchCancel={lifted}
        className="relative h-[124px] snap-x snap-mandatory overflow-x-auto overflow-y-hidden overscroll-x-contain [scrollbar-width:none]"
      >
        <div className="relative h-[104px]" style={{ width: cell * (2 * REACH + SHOWN) }}>
          {/* Every place where the line can stop, also those not drawn: a fast finger goes past them. */}
          {cell > 0 && Array.from({ length: 2 * REACH + 1 }, (_, i) => <i key={i} aria-hidden="true" className="absolute top-0 h-px snap-center" style={{ insetInlineStart: (i + 2) * cell, width: cell }} />)}
          {cell > 0 &&
            Array.from({ length: 2 * DRAWN + 1 }, (_, i) => {
              const d = middle + (i - DRAWN) * DAY;
              const place = Math.round((d - origin) / DAY) + REACH;
              if (place < 0 || place > 2 * REACH) return null;
              const on = d === middle;
              const has = busy(d);
              return (
                <button
                  key={d}
                  type="button"
                  onClick={() => onDay(d)}
                  aria-label={fmt(d, locale, { dateStyle: "full" })}
                  aria-pressed={d === day}
                  aria-current={d === today ? "date" : undefined}
                  className={cn("absolute top-1 flex h-24 flex-col items-center justify-center rounded-3xl", on ? "text-white" : "text-fg/60")}
                  style={{ insetInlineStart: (place + 2) * cell, width: cell }}
                >
                  <span className={cn("max-w-full truncate text-xs font-medium uppercase", !on && d === today && "text-brand-600")}>{fmt(d, locale, { weekday: "short" })}</span>
                  <span className={cn("mt-1 text-[22px] leading-7 tabular-nums", on || d === today ? "font-bold" : "font-medium", !on && d === today && "text-brand-600")}>{new Date(d).getUTCDate()}</span>
                  <span className={cn("mt-1.5 h-1.5 w-1.5 rounded-full", has ? (on ? "bg-white" : "bg-brand") : "opacity-0")} />
                </button>
              );
            })}
        </div>
      </div>
    </div>
  );
}
