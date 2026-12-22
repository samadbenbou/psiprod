import { useEffect, useState } from "react";
import { cn } from "../lib/utils";
import { LOCALES, useLang } from "../suite/lang";
import { IconButton } from "../suite/ui";
import { useT } from "./strings";
import { DAY, addMonths, fmt, startOfDay, startOfMonth, startOfWeek } from "./time";

/** Small month used to pick a date. `enabled` limits the days that can be chosen (booking page). */
export function MiniMonth({ value, now, first, onPick, onMonth, enabled, big }: { value: number | null; now: number; first: number; onPick: (d: number) => void; onMonth?: (m: number) => void; enabled?: (d: number) => boolean; big?: boolean }) {
  const t = useT();
  const locale = LOCALES[useLang()];
  const [month, setMonth] = useState(startOfMonth(value ?? now));
  useEffect(() => {
    if (value !== null) setMonth(startOfMonth(value));
  }, [value]);
  const go = (n: number) => {
    const m = addMonths(month, n);
    setMonth(m);
    onMonth?.(m);
  };
  const start = startOfWeek(month, first);
  const today = startOfDay(now);
  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <IconButton icon="chevronLeft" label={t("Previous month")} disabled={!!enabled && month <= startOfMonth(now)} onClick={() => go(-1)} className="rtl:rotate-180" />
        <span className="font-semibold first-letter:uppercase" aria-live="polite">{fmt(month, locale, { month: "long", year: "numeric" })}</span>
        <IconButton icon="chevronRight" label={t("Next month")} onClick={() => go(1)} className="rtl:rotate-180" />
      </div>
      <div className="grid grid-cols-7 text-center">
        {Array.from({ length: 7 }, (_, i) => (
          <span key={i} className="pb-1 text-[11px] text-fg/60">
            {fmt(start + i * DAY, locale, { weekday: "short" })}
          </span>
        ))}
        {Array.from({ length: 42 }, (_, i) => {
          const d = start + i * DAY;
          const outside = startOfMonth(d) !== month;
          if (outside && (enabled || i >= 35)) return <span key={d} />;
          const on = value !== null && startOfDay(value) === d;
          const can = !enabled || enabled(d);
          return (
            <button
              key={d}
              type="button"
              disabled={!can}
              onClick={() => onPick(d)}
              aria-label={fmt(d, locale, { dateStyle: "full" })}
              aria-pressed={on}
              className={cn(
                "mx-auto my-0.5 grid place-items-center rounded-lg tabular-nums",
                big ? "h-10 w-10 text-sm" : "h-8 w-8 text-xs",
                on ? "bg-brand font-semibold text-white" : enabled ? (can ? "bg-brand/12 font-semibold text-brand-600 hover:bg-brand/25" : "text-fg/35") : outside ? "text-fg/40 hover:bg-fg/[0.06]" : "hover:bg-fg/[0.08]",
                d === today && !on && "ring-1 ring-inset ring-brand",
              )}
            >
              {new Date(d).getUTCDate()}
            </button>
          );
        })}
      </div>
    </div>
  );
}
