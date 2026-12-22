import { useEffect, useMemo, useRef, useState } from "react";
import { cn } from "../lib/utils";
import { LOCALES, useLang } from "../suite/lang";
import { Modal } from "../suite/ui";
import { dayBars, isLong, touches, type Placed } from "./layout";
import { useT } from "./strings";
import { EventBar } from "./TimeGrid";
import { DAY, fmt, startOfDay, startOfMonth, startOfWeek } from "./time";

export function MonthView({ anchor, weekStart, items, now, onCreate, onOpen, onDay }: { anchor: number; weekStart: number; items: Placed[]; now: number; onCreate: (day: number) => void; onOpen: (e: Placed) => void; onDay: (day: number) => void }) {
  const t = useT();
  const locale = LOCALES[useLang()];
  const month = new Date(anchor).getUTCMonth();
  const first = startOfWeek(startOfMonth(anchor), weekStart);
  const weeks = useMemo(() => {
    const out: number[] = [];
    for (let w = first; out.length < 4 || (new Date(w).getUTCMonth() === month && out.length < 6); w += 7 * DAY) out.push(w);
    return out;
  }, [first, month]);
  const today = startOfDay(now);
  const box = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState(3);
  const [more, setMore] = useState<number | null>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const o = new ResizeObserver(() => setRoom(Math.max(1, Math.floor((el.clientHeight / weeks.length - 34) / 23))));
    o.observe(el);
    return () => o.disconnect();
  }, [weeks.length]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="grid grid-cols-7 border-b border-fg/[0.1]">
        {Array.from({ length: 7 }, (_, i) => (
          <div key={i} className="py-2.5 text-center text-xs font-medium text-fg/60">
            {fmt(first + i * DAY, locale, { weekday: "short" })}
          </div>
        ))}
      </div>
      <div ref={box} className="grid min-h-0 flex-1" style={{ gridTemplateRows: `repeat(${weeks.length}, minmax(0, 1fr))` }}>
        {weeks.map((w) => {
          // Bars first (several days), then the timed events of each day, in the free lanes.
          const bars = dayBars(items, w, 7);
          const full = (d: number) => bars.filter((b) => b.first <= d && b.first + b.span > d);
          return (
            <div key={w} className="relative grid min-h-0 grid-cols-7 border-b border-fg/[0.08]">
              {Array.from({ length: 7 }, (_, i) => {
                const d = w + i * DAY;
                const count = full(i).length;
                const limit = count > room ? room - 1 : room;
                const hidden = full(i).filter((b) => b.lane >= limit).length;
                const outside = new Date(d).getUTCMonth() !== month;
                return (
                  <div key={d} onClick={() => onCreate(d)} className={cn("relative min-w-0 cursor-pointer border-s border-fg/[0.07] hover:bg-fg/[0.02]", [0, 6].includes(new Date(d).getUTCDay()) && "bg-fg/[0.03]")}>
                    <button
                      type="button"
                      onClick={(ev) => {
                        ev.stopPropagation();
                        onDay(d);
                      }}
                      aria-label={fmt(d, locale, { dateStyle: "full" })}
                      aria-current={d === today ? "date" : undefined}
                      className={cn("m-1 grid h-6 min-w-6 place-items-center rounded-md px-1 text-xs tabular-nums hover:bg-fg/[0.08]", d === today ? "bg-brand font-semibold text-white" : outside ? "text-fg/40" : "text-fg/85")}
                    >
                      {new Date(d).getUTCDate()}
                    </button>
                    {hidden > 0 && (
                      <button
                        type="button"
                        onClick={(ev) => {
                          ev.stopPropagation();
                          setMore(d);
                        }}
                        className="absolute inset-x-1 truncate rounded text-start text-[11px] font-semibold text-fg/65 hover:text-fg"
                        style={{ top: 32 + limit * 23 }}
                      >
                        {t("+{n} more", { n: hidden })}
                      </button>
                    )}
                  </div>
                );
              })}
              {bars.map((b) => {
                const limit = Math.min(...Array.from({ length: b.span }, (_, k) => (full(b.first + k).length > room ? room - 1 : room)));
                if (b.lane >= limit) return null;
                return <EventBar key={b.e.key} e={b.e} onOpen={onOpen} time={!isLong(b.e)} className="absolute h-[21px]" style={{ insetInlineStart: `calc(${(b.first / 7) * 100}% + 3px)`, width: `calc(${(b.span / 7) * 100}% - 6px)`, top: 32 + b.lane * 23 }} />;
              })}
            </div>
          );
        })}
      </div>
      {more !== null && (
        <Modal title={fmt(more, locale, { weekday: "long", day: "numeric", month: "long" })} onClose={() => setMore(null)}>
          <div className="space-y-1">
            {items
              .filter((e) => touches(e, more))
              .map((e) => (
                <EventBar
                  key={e.key}
                  e={e}
                  time={!isLong(e)}
                  className="h-9 w-full text-sm"
                  onOpen={(x) => {
                    setMore(null);
                    onOpen(x);
                  }}
                />
              ))}
          </div>
        </Modal>
      )}
    </div>
  );
}
