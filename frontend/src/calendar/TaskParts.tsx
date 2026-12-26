import type { ReactNode } from "react";
import { cn } from "../lib/utils";
import { I } from "../suite/icons";
import { fmt, hm } from "./time";

export type Tone = "late" | "today" | "later" | "done";

const TILE: Record<Tone, string> = {
  late: "[--tint:var(--color-brand)]",
  today: "[--tint:#f08c00]",
  later: "[--tint:var(--color-fg)]",
  done: "[--tint:#0f7a4f]",
};
const TILE_BASE = "flex w-14 shrink-0 flex-col items-stretch self-start overflow-hidden rounded-2xl bg-[color-mix(in_srgb,var(--tint)_13%,transparent)] text-center text-fg";
const TILE_FOOT = "bg-[color-mix(in_srgb,var(--tint)_24%,transparent)] py-[3px] text-xs font-semibold leading-4 tabular-nums";

/** Square at the start of a task: its day, and under it its time, or the day of the week for a whole day. */
export function DateTile({ day, at, locale, tone }: { day: number; /** null: the whole day. */ at: number | null; locale: string; tone: Tone }) {
  return (
    <span className={cn(TILE_BASE, TILE[tone])} aria-hidden="true">
      <span className="truncate px-1 pt-1.5 text-[11px] font-medium leading-[14px]">{fmt(day, locale, { month: "short" })}</span>
      <span className="pb-1 text-xl font-bold leading-6 tabular-nums">{new Date(day).getUTCDate()}</span>
      <span className={cn(TILE_FOOT, "truncate px-1")} dir={at === null ? undefined : "ltr"}>{at === null ? fmt(day, locale, { weekday: "short" }) : hm(at)}</span>
    </span>
  );
}

/** Same square for the list of one day, in the color of the event (--tint): from, and until. */
export function TimeTile({ from, to }: { from: ReactNode; to?: ReactNode }) {
  return (
    <span className={TILE_BASE} aria-hidden="true">
      <span className={cn("grid flex-1 place-items-center px-1 font-bold tabular-nums", to ? "py-2.5 text-[15px] leading-5" : "min-h-14 py-2 text-xs leading-4")} dir={to ? "ltr" : undefined}>{from}</span>
      {to && <span className={TILE_FOOT} dir="ltr">{to}</span>}
    </span>
  );
}

const R = 19;
const AROUND = 2 * Math.PI * R;

/** Steps of a task as a circle that fills, with their number inside; a tick once they are all done. */
export function StepsRing({ done, total, className }: { done: number; total: number; className?: string }) {
  const all = done >= total;
  return (
    <span className={cn("relative grid h-11 w-11 shrink-0 place-items-center", all ? "text-[#0f7a4f]" : "text-brand", className)}>
      <svg viewBox="0 0 44 44" className="absolute inset-0 -rotate-90" fill="none" strokeWidth="4" aria-hidden="true">
        <circle cx="22" cy="22" r={R} className="stroke-fg/10" />
        {done > 0 && <circle cx="22" cy="22" r={R} stroke="currentColor" strokeLinecap="round" strokeDasharray={AROUND} strokeDashoffset={AROUND * (1 - done / total)} className="transition-[stroke-dashoffset] duration-300" />}
      </svg>
      {all ? <I n="check" className="h-5 w-5" /> : <span className="text-xs font-semibold tabular-nums text-fg" dir="ltr">{done}/{total}</span>}
    </span>
  );
}
