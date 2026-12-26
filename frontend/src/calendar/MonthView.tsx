import { edgeX } from "../lib/edge";
import { useMemo, useRef, useState, type CSSProperties, type PointerEvent, type Ref } from "react";
import { cn } from "../lib/utils";
import { I } from "../suite/icons";
import { LOCALES, useLang } from "../suite/lang";
import { useSuite } from "../suite/session";
import { errorText } from "./form";
import { CalIcon } from "./icons";
import { isLong, touches, type Placed } from "./layout";
import { useT } from "./strings";
import { eventTitle } from "./TimeGrid";
import { DAY, dateText, fmt, hm, startOfDay, startOfMonth, startOfWeek } from "./time";
import { Faces, whoOf } from "./People";
import type { Calendar, Person } from "./types";
import { YearView, type YearSteps } from "./YearView";

/** A finger that goes this far sideways over the month changes it. */
const SWIPE_PX = 50;
/** Dots under a day on phones, names inside a day on computers. */
const DOTS = 3;
const NAMES = 2;

/** The month, and what is planned on the chosen day: under it on phones, beside it on computers. */
export function MonthView({ day, weekStart, items, calendars, people, now, loading, year, onYear, steps, onMonth, onDay, onStep, onCreate, onOpen, onChanged }: { day: number; weekStart: number; items: Placed[]; calendars: Calendar[]; people: Person[]; now: number; loading: boolean; /** The years are shown in place of the month. */ year: boolean; onYear: (open: boolean) => void; steps: Ref<YearSteps>; onMonth: (month: number) => void; onDay: (day: number) => void; onStep: (n: number) => void; onCreate: (day: number) => void; onOpen: (e: Placed) => void; onChanged: () => void }) {
  const t = useT();
  const lang = useLang();
  const locale = LOCALES[lang];
  const chosen = startOfDay(day);
  const today = startOfDay(now);
  const month = startOfMonth(chosen);
  const first = startOfWeek(month, weekStart);
  const days = useMemo(() => {
    const out: { d: number; list: Placed[] }[] = [];
    for (let d = first; out.length % 7 || startOfMonth(d) <= month; d += DAY) out.push({ d, list: startOfMonth(d) === month ? items.filter((e) => touches(e, d)) : [] });
    return out;
  }, [first, month, items]);
  const list = useMemo(() => items.filter((e) => touches(e, chosen)).sort((a, b) => Number(isLong(b)) - Number(isLong(a)) || a.from - b.from), [items, chosen]);

  const finger = useRef<{ x: number; y: number } | null>(null);
  const swiped = useRef(false);
  const drop = (e: PointerEvent) => {
    const f = finger.current;
    finger.current = null;
    if (!f) return;
    const dx = e.clientX - f.x;
    if (Math.abs(dx) < SWIPE_PX || Math.abs(dx) < Math.abs(e.clientY - f.y) * 1.3) return;
    swiped.current = true;
    onStep((dx < 0 ? 1 : -1) * (lang === "ar" ? -1 : 1));
  };

  const bar = (
    <div className="mb-3 flex shrink-0 items-center justify-between lg:hidden">
      <Round icon="chevronLeft" label={t(year ? "Previous year" : "Previous month")} onClick={() => onStep(-1)} />
      <h2 aria-live="polite">
        <button type="button" aria-expanded={year} onClick={() => onYear(!year)} className="flex h-11 items-center gap-1.5 rounded-full px-4 text-lg font-semibold active:bg-fg/[0.06]">
          <span className="inline-block first-letter:uppercase">{fmt(month, locale, { month: "long", year: "numeric" })}</span>
          <I n="chevronDown" className={cn("h-4 w-4 text-fg/55 transition-transform", year && "rotate-180")} />
        </button>
      </h2>
      <Round icon="chevronRight" label={t(year ? "Next year" : "Next month")} onClick={() => onStep(1)} />
    </div>
  );
  if (year)
    return (
      <div className={cn("flex min-h-0 flex-1 flex-col lg:p-5", WIDE_CARD)}>
        {bar}
        <YearView value={month} now={now} first={weekStart} steps={steps} onPick={onMonth} />
      </div>
    );

  return (
    <div className="under-tabs-scroll min-h-0 flex-1 overflow-y-auto overflow-x-hidden pb-24 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(19rem,24rem)] lg:gap-6 lg:overflow-visible lg:pb-0">
      <section className={cn("lg:flex lg:min-h-0 lg:flex-col lg:p-5", WIDE_CARD)}>
        {bar}
        <div className="grid grid-cols-7">
          {days.slice(0, 7).map(({ d }) => (
            <div key={d} className="py-1.5 text-center text-xs font-medium text-fg/60">
              {fmt(d, locale, { weekday: "short" })}
            </div>
          ))}
        </div>
        <div
          className="grid touch-pan-y grid-cols-7 lg:min-h-0 lg:flex-1 lg:auto-rows-[minmax(6rem,1fr)] lg:overflow-y-auto"
          onPointerDown={(e) => {
            swiped.current = false;
            // The side of the screen opens the menu.
            finger.current = e.pointerType === "mouse" || !e.isPrimary || (edgeX(e.clientX) && window.innerWidth < 1024) ? null : { x: e.clientX, y: e.clientY };
          }}
          onPointerUp={drop}
          onPointerCancel={() => (finger.current = null)}
          onClickCapture={(e) => {
            if (swiped.current) e.stopPropagation();
            swiped.current = false;
          }}
        >
          {days.map(({ d, list: l }) => {
            if (startOfMonth(d) !== month) return <span key={d} aria-hidden="true" className="flex justify-center pt-0.5 lg:block lg:border-t lg:border-fg/[0.07]"><span className="day-off h-10 w-10 rounded-full lg:hidden" /></span>;
            const on = d === chosen;
            return (
              <button
                key={d}
                type="button"
                onClick={() => onDay(d)}
                aria-label={[fmt(d, locale, { dateStyle: "full" }), l.length ? t("{n} planned", { n: l.length }) : ""].filter(Boolean).join(", ")}
                aria-pressed={on}
                aria-current={d === today ? "date" : undefined}
                className={cn("group flex min-w-0 flex-col items-center pb-1.5 pt-0.5 outline-none lg:items-stretch lg:gap-0.5 lg:border-t lg:border-fg/[0.07] lg:p-1.5", on ? "lg:bg-brand/[0.07]" : "lg:hover:bg-fg/[0.03]")}
              >
                <span className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-full text-base tabular-nums ring-inset group-focus-visible:ring-2 group-focus-visible:ring-brand lg:h-8 lg:w-8 lg:text-sm", on ? "bg-brand font-semibold text-white" : d === today ? "bg-fg font-semibold text-surface" : l.length ? "bg-[color-mix(in_srgb,var(--day)_26%,transparent)] font-semibold" : "max-lg:bg-fg/[0.045] group-active:bg-fg/[0.08]")} style={l.length ? ({ "--day": l[0].tint } as CSSProperties) : undefined}>{new Date(d).getUTCDate()}</span>
                <span className="mt-1 flex h-1.5 gap-1 lg:hidden" aria-hidden="true">
                  {l.slice(0, DOTS).map((e) => (
                    <span key={e.key} className={cn("h-1.5 w-1.5 rounded-full", e.done && "opacity-40")} style={{ background: e.tint }} />
                  ))}
                </span>
                {l.slice(0, l.length > NAMES + 1 ? NAMES : NAMES + 1).map((e) => (
                  <span key={e.key} className={cn("hidden min-w-0 items-center gap-1.5 text-start text-xs leading-[18px] lg:flex", e.done && "text-fg/50 line-through")} aria-hidden="true">
                    <span className="h-3 w-[3px] shrink-0 rounded-full" style={{ background: e.tint }} />
                    <span className="truncate">{eventTitle(e, t)}</span>
                  </span>
                ))}
                {l.length > NAMES + 1 && <span className="hidden text-start text-[11px] font-semibold text-fg/60 lg:block" aria-hidden="true">{t("+{n} more", { n: l.length - NAMES })}</span>}
              </button>
            );
          })}
        </div>
      </section>

      <section className={cn("mt-3 border-t border-fg/[0.08] pt-4 lg:mt-0 lg:flex lg:min-h-0 lg:flex-col lg:p-5", WIDE_CARD)}>
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="min-w-0 text-[15px] font-medium text-fg/70 first-letter:uppercase">{fmt(chosen, locale, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</h2>
          <button type="button" onClick={() => onCreate(chosen)} aria-label={t("Add event")} title={t("Add event")} className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-brand text-white hover:bg-brand-600">
            <I n="plus" className="h-5 w-5" />
          </button>
        </div>
        <ul className="space-y-3 lg:-mx-1 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:px-1 lg:pb-20">
          {list.map((e) => (
            <li key={e.key}>
              <DayCard e={e} people={people} day={chosen} calendar={calendars.find((c) => c.id === e.calendar_id)} onOpen={() => onOpen(e)} onChanged={onChanged} />
            </li>
          ))}
          {!list.length && <li className="py-8 text-center text-sm text-fg/60">{loading ? <span className="mx-auto block h-20 animate-pulse rounded-2xl bg-fg/[0.05]" /> : t("Nothing planned on this day")}</li>}
        </ul>
      </section>
    </div>
  );
}

/** Computers show the month and the day as two cards; phones show them straight on the page. */
const WIDE_CARD = "lg:rounded-2xl lg:border lg:border-fg/[0.07] lg:bg-surface";

function Round({ icon, label, onClick }: { icon: string; label: string; onClick: () => void }) {
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick} className="grid h-11 w-11 place-items-center rounded-full bg-brand/12 text-brand-600 active:bg-brand/25">
      <I n={icon} className="h-5 w-5 rtl:rotate-180" />
    </button>
  );
}

const KIND_ICON: Record<string, string> = { meeting: "users", focus: "clock" };

function DayCard({ e, people, day, calendar, onOpen, onChanged }: { e: Placed; people: Person[]; day: number; calendar?: Calendar; onOpen: () => void; onChanged: () => void }) {
  const t = useT();
  const { call, toast } = useSuite();
  const [busy, setBusy] = useState(false);
  const steps = e.checklist ?? [];
  const ticked = steps.filter((s) => s.done).length;
  // Same rule as on the Tasks page: the steps finish their task, and a series is not ticked as a whole.
  const canFinish = e.kind === "task" && !!e.can_check && !e.recurring && !steps.length;
  const name = eventTitle({ ...e, checklist: [] }, t);
  const note = [e.client_name, e.location].filter(Boolean).join(" · ") || e.description?.trim();
  const who = whoOf(e, people);
  const percent = steps.length ? Math.round((ticked / steps.length) * 100) : 0;
  const starts = e.from >= day;
  const ends = e.to <= day + DAY;
  const when = isLong(e) && (e.all_day || (!starts && !ends)) ? t("All day") : `${starts ? hm(e.from) : dateText(e.from).slice(5).split("-").reverse().join("/")} – ${ends ? hm(e.to) : dateText(e.to).slice(5).split("-").reverse().join("/")}`;
  const check = async () => {
    setBusy(true);
    try {
      await call(`calendar/events/${e.id}/check`, { method: "POST", json: { done: !e.done } });
      if (!e.done) toast(t("Task done"));
      onChanged();
    } catch (x) {
      toast(errorText(x, t), "err");
    }
    setBusy(false);
  };
  const round = "grid h-7 w-7 place-items-center rounded-full";
  return (
    <article onClick={onOpen} style={{ "--tint": e.tint } as CSSProperties} className={cn("relative flex cursor-pointer gap-3 rounded-2xl border border-fg/[0.07] bg-surface px-5 py-3.5 lg:bg-raised", e.ghost && "border-dashed border-fg/25")}>
      <span className="absolute inset-y-3 start-2 w-1 rounded-full bg-(--tint)" aria-hidden="true" />
      {canFinish ? (
        <button type="button" role="checkbox" aria-checked={e.done} aria-label={t("Mark “{name}” as done", { name })} disabled={busy} onClick={(ev) => (ev.stopPropagation(), void check())} className="-m-2 grid h-11 w-11 shrink-0 place-items-center disabled:opacity-50">
          <span className={cn(round, e.done ? "bg-[#0f7a4f] text-white" : "border-2 border-fg/35 text-transparent")}>
            <I n="check" className="h-4 w-4" />
          </span>
        </button>
      ) : (
        <span className={cn(round, "shrink-0", e.done ? "bg-[#0f7a4f] text-white" : "bg-[color-mix(in_srgb,var(--tint)_18%,transparent)] text-fg")} aria-hidden="true">
          {e.done ? <I n="check" className="h-4 w-4" /> : e.kind === "task" ? <CalIcon n="tasks" className="h-4 w-4" /> : <I n={KIND_ICON[e.kind] ?? "calendar"} className="h-4 w-4" />}
        </span>
      )}
      <div className="min-w-0 flex-1">
        {/* The whole card opens the event; this button is for the keyboard. */}
        <button type="button" className="block w-full text-start">
          <span className={cn("block break-words text-base font-semibold leading-6", (e.done || e.my_status === "declined") && "text-fg/55 line-through")}>{name}</span>
        </button>
        {note && <p className="truncate text-sm text-fg/60">{note}</p>}
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[13px] text-fg/65">
          {calendar && (
            <span className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-[color-mix(in_srgb,var(--tint)_16%,transparent)] px-2.5 py-0.5 font-medium text-fg">
              <span className="h-2 w-2 shrink-0 rounded-full bg-(--tint)" />
              <span className="truncate">{calendar.name}</span>
            </span>
          )}
          <span className="inline-flex items-center gap-1.5 tabular-nums">
            <I n="clock" className="h-3.5 w-3.5" /> <span dir={e.all_day ? undefined : "ltr"}>{when}</span>
          </span>
          {steps.length > 0 && (
            <span className="ms-auto inline-flex items-center gap-1.5 font-medium tabular-nums">
              <span dir="ltr">{ticked}/{steps.length}</span> <CalIcon n="tasks" className="h-3.5 w-3.5" />
            </span>
          )}
        </div>
        {who.length > 0 && <Faces people={who} className="mt-2.5" />}
        {steps.length > 0 && (
          <div className="mt-2.5 flex items-center gap-3">
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-fg/10" aria-hidden="true">
              <div className="h-full rounded-full bg-(--tint)" style={{ width: `${percent}%` }} />
            </div>
            <span className="text-xs font-medium tabular-nums text-fg/60" dir="ltr">{percent}%</span>
          </div>
        )}
      </div>
    </article>
  );
}
