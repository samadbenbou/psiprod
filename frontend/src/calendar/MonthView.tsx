import { useMemo, useRef, useState, type CSSProperties, type MouseEvent, type PointerEvent, type Ref } from "react";
import { edgeX } from "../lib/edge";
import { cn } from "../lib/utils";
import { I } from "../suite/icons";
import { LOCALES, useLang } from "../suite/lang";
import { useSuite } from "../suite/session";
import { useWide } from "../suite/SuiteShell";
import { errorText } from "./form";
import { CalIcon } from "./icons";
import { isLong, touches, type Placed } from "./layout";
import { useT } from "./strings";
import { eventTitle } from "./TimeGrid";
import { DAY, dateText, fmt, hm, startOfDay, startOfMonth, startOfWeek } from "./time";
import { Faces, whoOf } from "./People";
import { DayStrip } from "./DayStrip";
import { StepsRing } from "./TaskParts";
import type { Calendar, Person } from "./types";
import { YearView, type YearSteps } from "./YearView";

/** A finger that goes this far sideways changes the day, or closes the months. */
const SWIPE_PX = 50;
/** Names inside a day. */
const NAMES = 2;

/** Phones: the days on one line that slides, and what is planned on the chosen one. Computers: the month, and the day beside it. */
export function MonthView({ day, weekStart, items, calendars, people, now, loading, year, onYear, steps, onMonth, onDay, onToday, onCreate, onOpen, onChanged }: { day: number; weekStart: number; items: Placed[]; calendars: Calendar[]; people: Person[]; now: number; loading: boolean; /** The years are shown in place of the month. */ year: boolean; onYear: (open: boolean) => void; steps: Ref<YearSteps>; onMonth: (month: number) => void; onDay: (day: number) => void; onToday: () => void; onCreate: (day: number) => void; onOpen: (e: Placed) => void; onChanged: () => void }) {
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

  const wide = useWide();
  const forward = lang === "ar" ? -1 : 1;
  const months = useSideSwipe(() => onYear(false));
  const cards = useSideSwipe((way) => onDay(chosen + way * forward * DAY));

  const card = (e: Placed) => (
    <li key={e.key}>
      <DayCard e={e} people={people} day={chosen} calendar={calendars.find((c) => c.id === e.calendar_id)} onOpen={() => onOpen(e)} onChanged={onChanged} />
    </li>
  );
  const none = <li className="py-8 text-center text-sm text-fg/60">{loading ? <span className="mx-auto block h-20 animate-pulse rounded-2xl bg-fg/[0.05]" /> : t("Nothing planned on this day")}</li>;

  if (year)
    return (
      <div {...(wide ? {} : months)} className={cn("flex min-h-0 flex-1 touch-pan-y flex-col lg:p-5", WIDE_CARD)}>
        <YearView value={month} now={now} first={weekStart} steps={steps} onPick={onMonth} />
      </div>
    );

  if (!wide)
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <DayStrip day={chosen} today={today} busy={(d) => items.some((e) => touches(e, d))} onDay={onDay} />
        <div {...cards} className="under-tabs-scroll min-h-0 flex-1 touch-pan-y overflow-y-auto overflow-x-hidden pb-24">
          <div className="flex h-12 items-center justify-between gap-3">
            <h2 className="text-[15px] font-medium text-fg/60" aria-live="polite">{list.length > 0 && t("{n} planned", { n: list.length })}</h2>
            {chosen !== today && <button type="button" onClick={onToday} className="h-9 rounded-full bg-brand/10 px-4 text-sm font-semibold text-brand-600">{t("Today")}</button>}
          </div>
          <ul className="space-y-3">{list.length ? list.map(card) : none}</ul>
        </div>
      </div>
    );

  return (
    <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_minmax(19rem,24rem)] gap-6">
      <section className={cn("flex min-h-0 flex-col p-5", WIDE_CARD)}>
        <div className="grid grid-cols-7">
          {days.slice(0, 7).map(({ d }) => (
            <div key={d} className="py-1.5 text-center text-xs font-medium text-fg/60">
              {fmt(d, locale, { weekday: "short" })}
            </div>
          ))}
        </div>
        <div
          className="grid min-h-0 flex-1 auto-rows-[minmax(6rem,1fr)] grid-cols-7 overflow-y-auto"
        >
          {days.map(({ d, list: l }) => {
            if (startOfMonth(d) !== month) return <span key={d} aria-hidden="true" className="border-t border-fg/[0.07]" />;
            const on = d === chosen;
            return (
              <button
                key={d}
                type="button"
                onClick={() => onDay(d)}
                aria-label={[fmt(d, locale, { dateStyle: "full" }), l.length ? t("{n} planned", { n: l.length }) : ""].filter(Boolean).join(", ")}
                aria-pressed={on}
                aria-current={d === today ? "date" : undefined}
                className={cn("group flex min-w-0 flex-col items-stretch gap-0.5 border-t border-fg/[0.07] p-1.5 outline-none", on ? "bg-brand/[0.07]" : "hover:bg-fg/[0.03]")}
              >
                <span className={cn("grid h-8 w-8 shrink-0 place-items-center rounded-full text-sm tabular-nums ring-inset group-focus-visible:ring-2 group-focus-visible:ring-brand", on ? "bg-brand font-semibold text-white" : d === today ? "bg-fg font-semibold text-surface" : l.length ? "bg-[color-mix(in_srgb,var(--day)_26%,transparent)] font-semibold" : "group-active:bg-fg/[0.08]")} style={l.length ? ({ "--day": l[0].tint } as CSSProperties) : undefined}>{new Date(d).getUTCDate()}</span>
                {l.slice(0, l.length > NAMES + 1 ? NAMES : NAMES + 1).map((e) => (
                  <span key={e.key} className={cn("flex min-w-0 items-center gap-1.5 text-start text-xs leading-[18px]", e.done && "text-fg/50 line-through")} aria-hidden="true">
                    <span className="h-3 w-[3px] shrink-0 rounded-full" style={{ background: e.tint }} />
                    <span className="truncate">{eventTitle(e, t)}</span>
                  </span>
                ))}
                {l.length > NAMES + 1 && <span className="text-start text-[11px] font-semibold text-fg/60" aria-hidden="true">{t("+{n} more", { n: l.length - NAMES })}</span>}
              </button>
            );
          })}
        </div>
      </section>

      <section className={cn("flex min-h-0 flex-col p-5", WIDE_CARD)}>
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="min-w-0 text-[15px] font-medium text-fg/70 first-letter:uppercase">{fmt(chosen, locale, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</h2>
          <button type="button" onClick={() => onCreate(chosen)} aria-label={t("Add event")} title={t("Add event")} className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-brand text-white hover:bg-brand-600">
            <I n="plus" className="h-5 w-5" />
          </button>
        </div>
        <ul className="-mx-1 min-h-0 flex-1 space-y-3 overflow-y-auto px-1 pb-20">
          {list.length ? list.map(card) : none}
        </ul>
      </section>
    </div>
  );
}

/** Computers show the month and the day as two cards. */
const WIDE_CARD = "lg:rounded-2xl lg:border lg:border-fg/[0.07] lg:bg-surface";

/** A finger that goes sideways over a page that scrolls up and down: 1 to the left, -1 to the right. */
function useSideSwipe(run: (way: 1 | -1) => void) {
  const finger = useRef<{ x: number; y: number } | null>(null);
  const swiped = useRef(false);
  return {
    onPointerDown: (e: PointerEvent) => {
      swiped.current = false;
      // The side of the screen opens the menu.
      finger.current = e.pointerType === "mouse" || !e.isPrimary || edgeX(e.clientX) ? null : { x: e.clientX, y: e.clientY };
    },
    onPointerUp: (e: PointerEvent) => {
      const f = finger.current;
      finger.current = null;
      if (!f) return;
      const dx = e.clientX - f.x;
      if (Math.abs(dx) < SWIPE_PX || Math.abs(dx) < Math.abs(e.clientY - f.y) * 1.3) return;
      swiped.current = true;
      run(dx < 0 ? 1 : -1);
    },
    onPointerCancel: () => void (finger.current = null),
    onClickCapture: (e: MouseEvent) => {
      if (swiped.current) e.stopPropagation();
      swiped.current = false;
    },
  };
}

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
  const starts = e.from >= day;
  const ends = e.to <= day + DAY;
  const whole = isLong(e) && (e.all_day || (!starts && !ends));
  const other = (at: number) => dateText(at).slice(5).split("-").reverse().join("/");
  const left = starts ? hm(e.from) : other(e.from);
  const right = ends ? hm(e.to) : other(e.to);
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
    <article onClick={onOpen} style={{ "--tint": e.tint } as CSSProperties} className={cn("relative flex cursor-pointer items-center gap-3 rounded-3xl border border-fg/[0.07] bg-surface px-4 py-3.5 lg:bg-raised", e.ghost && "border-dashed border-fg/25")}>
      <div className="min-w-0 flex-1">
        <p className="flex min-w-0 items-center gap-2 text-sm text-fg/60">
          <span className="h-2 w-2 shrink-0 rounded-full bg-(--tint)" aria-hidden="true" />
          <span className="shrink-0 tabular-nums">{whole ? t("All day") : <bdi dir="ltr">{left} – {right}</bdi>}</span>
          {calendar && <span className="truncate">· {calendar.name}</span>}
        </p>
        {/* The whole card opens the event; this button is for the keyboard. */}
        <button type="button" className="mt-1 block w-full text-start">
          <span className={cn("block break-words text-[17px] font-semibold leading-6", (e.done || e.my_status === "declined") && "text-fg/55 line-through")}>{name}</span>
        </button>
        {(note || who.length > 0) && (
          <div className="mt-1.5 flex min-h-7 items-center gap-3">
            <p className="flex min-w-0 flex-1 items-center gap-2 text-sm text-fg/60">
              {e.location && <CalIcon n="pin" className="h-4 w-4 shrink-0" />}
              <span className="truncate">{note}</span>
            </p>
            {who.length > 0 && <Faces people={who} className="shrink-0" />}
          </div>
        )}
      </div>
      {steps.length > 0 ? (
        <StepsRing done={ticked} total={steps.length} />
      ) : canFinish ? (
        <button type="button" role="checkbox" aria-checked={e.done} aria-label={t("Mark “{name}” as done", { name })} disabled={busy} onClick={(ev) => (ev.stopPropagation(), void check())} className="grid h-11 w-11 shrink-0 place-items-center disabled:opacity-50">
          <span className={cn(round, e.done ? "bg-[#0f7a4f] text-white" : "border-2 border-fg/35 text-transparent")}>
            <I n="check" className="h-4 w-4" />
          </span>
        </button>
      ) : e.done ? (
        <span className={cn(round, "mx-2 shrink-0 bg-[#0f7a4f] text-white")} aria-hidden="true">
          <I n="check" className="h-4 w-4" />
        </span>
      ) : null}
    </article>
  );
}
