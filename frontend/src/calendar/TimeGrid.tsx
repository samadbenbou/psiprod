import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import { cn } from "../lib/utils";
import { LOCALES, useLang } from "../suite/lang";
import { progress } from "./Checklist";
import { dayBars, dayBoxes, inkOn, isLong, type Placed } from "./layout";
import { useT } from "./strings";
import { DAY, HOUR, MINUTE, fmt, hm, startOfDay, zoneName } from "./time";

const ROW = 56; // pixels per hour
const SNAP = 15;

export type Move = { e: Placed; from: number; to: number };

/** Look of an event: solid when it is confirmed, outlined while an invitation is not accepted. */
export function eventStyle(e: Placed) {
  if (e.ghost) return { className: cn("border bg-surface text-fg", e.my_status === "declined" && "line-through opacity-60"), style: { borderColor: e.tint } };
  return { className: cn("border border-transparent", e.done && "line-through opacity-55"), style: { background: e.tint, color: inkOn(e.tint) } };
}

export function eventTitle(e: Placed, t: (s: string) => string) {
  const title = e.title || (e.private ? t("Busy") : t("(no title)"));
  const n = progress(e.checklist);
  return n ? `${title} (${n})` : title;
}

/** Day and week views: hours down, days across. Drag on an empty zone to create, drag an event to move or resize it. */
export function TimeGrid({
  from,
  days,
  items,
  now,
  tz,
  workStart,
  onCreate,
  onOpen,
  onMove,
  onDay,
}: {
  from: number;
  days: number;
  items: Placed[];
  now: number;
  tz: string;
  workStart: string;
  onCreate: (from: number, to: number, allDay: boolean) => void;
  onOpen: (e: Placed) => void;
  onMove: (m: Move) => void;
  onDay: (day: number) => void;
}) {
  const t = useT();
  const locale = LOCALES[useLang()];
  const scroller = useRef<HTMLDivElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const list = Array.from({ length: days }, (_, i) => from + i * DAY);
  const today = startOfDay(now);
  const bars = useMemo(() => dayBars(items.filter(isLong), from, days), [items, from, days]);
  const lanes = Math.max(1, ...bars.map((b) => b.lane + 1));
  const [allLanes, setAllLanes] = useState(false);
  const shown = allLanes ? lanes : Math.min(lanes, 3);

  /** What the pointer is drawing: a new event, or an event at its new place. */
  const [draft, setDraft] = useState<{ from: number; to: number; e?: Placed } | null>(null);
  const drag = useRef<{ mode: "new" | "move" | "size"; e?: Placed; start: number; x: number; y: number; moved: boolean; id: number } | null>(null);
  /** The click that follows a drag must not open the event. */
  const dragged = useRef(false);

  useEffect(() => {
    const [h] = workStart.split(":").map(Number);
    if (scroller.current) scroller.current.scrollTop = Math.max(0, (h - 1) * ROW);
  }, [workStart]);

  const at = (x: number, y: number) => {
    const r = grid.current!.getBoundingClientRect();
    const rtl = document.documentElement.dir === "rtl";
    const col = Math.floor(((rtl ? r.right - x : x - r.left) / r.width) * days);
    const min = Math.round(((y - r.top) / ROW) * 60);
    return from + Math.min(days - 1, Math.max(0, col)) * DAY + Math.min(1440, Math.max(0, min)) * MINUTE;
  };
  const snap = (v: number, f = Math.round) => f(v / (SNAP * MINUTE)) * SNAP * MINUTE;

  const down = (ev: RPointerEvent, mode: "new" | "move" | "size", e?: Placed) => {
    if (ev.button !== 0 || ev.pointerType === "touch" || (e && !e.can_edit)) return;
    if (e) ev.stopPropagation();
    dragged.current = false;
    drag.current = { mode, e, start: at(ev.clientX, ev.clientY), x: ev.clientX, y: ev.clientY, moved: false, id: ev.pointerId };
  };
  const move = (ev: RPointerEvent) => {
    const d = drag.current;
    if (!d) return;
    if (!d.moved) {
      if (Math.abs(ev.clientX - d.x) + Math.abs(ev.clientY - d.y) < 5) return;
      d.moved = true;
      grid.current?.setPointerCapture(d.id);
    }
    const p = at(ev.clientX, ev.clientY);
    if (d.mode === "new") {
      const day = startOfDay(d.start);
      const a = snap(Math.min(d.start, Math.max(day, p)), Math.floor);
      const b = snap(Math.max(d.start, Math.min(day + DAY, p)), Math.ceil);
      setDraft({ from: a, to: Math.max(b, a + SNAP * MINUTE) });
    } else if (d.mode === "move" && d.e) {
      const start = snap(d.e.from + (p - d.start));
      setDraft({ from: start, to: start + (d.e.to - d.e.from), e: d.e });
    } else if (d.e) {
      setDraft({ from: d.e.from, to: Math.max(snap(p), d.e.from + SNAP * MINUTE), e: d.e });
    }
  };
  const up = () => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    if (d.moved && draft) {
      dragged.current = true;
      window.setTimeout(() => (dragged.current = false), 0);
      if (d.e) {
        if (draft.from !== d.e.from || draft.to !== d.e.to) onMove({ e: d.e, from: draft.from, to: draft.to });
      } else onCreate(draft.from, draft.to, false);
    }
    setDraft(null);
  };
  const cancel = () => {
    drag.current = null;
    setDraft(null);
  };

  const cols = { gridTemplateColumns: `repeat(${days}, minmax(0, 1fr))` };
  const weekend = (d: number) => [0, 6].includes(new Date(d).getUTCDay());

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto overscroll-contain" tabIndex={-1}>
        <div className="sticky top-0 z-20 bg-surface">
          <div className="flex border-b border-fg/[0.1]">
            <div className="flex w-14 shrink-0 items-center justify-end pe-1 text-[10px] text-fg/60 sm:pe-2 sm:w-20 sm:text-xs">
              <span className="truncate" title={tz}>{zoneName(tz)}</span>
            </div>
            <div className="grid flex-1" style={cols}>
              {list.map((d) => (
                <button key={d} type="button" onClick={() => onDay(d)} className="flex h-11 min-w-0 items-center justify-center gap-1 text-xs text-fg/75 hover:text-fg sm:gap-1.5 sm:text-sm" aria-current={d === today ? "date" : undefined}>
                  <span className={cn("truncate", days > 1 && "max-sm:hidden")}>{fmt(d, locale, { weekday: "short" })}</span>
                  <span className={cn("sm:hidden", days === 1 && "hidden")}>{fmt(d, locale, { weekday: "narrow" })}</span>
                  <span className={cn("grid h-6 min-w-6 place-items-center rounded-md px-1 tabular-nums", d === today && "bg-brand font-semibold text-white")}>{new Date(d).getUTCDate()}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="flex border-b border-fg/[0.14]">
            <div className="flex w-14 shrink-0 flex-col items-end justify-between py-1 pe-2 text-[11px] text-fg/60 sm:w-20 sm:text-xs">
              <span>{t("all day")}</span>
              {lanes > 3 && (
                <button type="button" onClick={() => setAllLanes(!allLanes)} className="font-semibold text-brand-600">
                  {allLanes ? t("Less") : `+${lanes - 3}`}
                </button>
              )}
            </div>
            <div className="relative grid flex-1" style={{ ...cols, height: shown * 24 + 6 }}>
              {list.map((d) => (
                <button key={d} type="button" aria-label={t("Add an all-day event on {date}", { date: fmt(d, locale, { dateStyle: "long" }) })} onClick={() => onCreate(d, d + DAY, true)} className={cn("border-s border-fg/[0.07]", weekend(d) && "bg-fg/[0.035]")} />
              ))}
              {bars
                .filter((b) => b.lane < shown)
                .map((b) => (
                  <EventBar key={b.e.key} e={b.e} onOpen={onOpen} style={{ insetInlineStart: `calc(${(b.first / days) * 100}% + 3px)`, width: `calc(${(b.span / days) * 100}% - 6px)`, top: b.lane * 24 + 3 }} className="absolute h-[21px]" />
                ))}
            </div>
          </div>
        </div>

        <div className="flex">
          <div className="relative w-14 shrink-0 sm:w-20" style={{ height: 24 * ROW }} aria-hidden="true">
            {Array.from({ length: 23 }, (_, i) => (
              <span key={i} className="absolute end-2 -translate-y-1/2 text-[11px] tabular-nums text-fg/60 sm:text-xs" style={{ top: (i + 1) * ROW }}>
                {String(i + 1).padStart(2, "0")}:00
              </span>
            ))}
          </div>
          <div
            ref={grid}
            className="relative grid flex-1 select-none"
            style={{ ...cols, height: 24 * ROW }}
            onPointerDown={(ev) => down(ev, "new")}
            onPointerMove={move}
            onPointerUp={up}
            onPointerCancel={cancel}
            onClick={(ev) => {
              if (dragged.current) return;
              const a = snap(at(ev.clientX, ev.clientY), Math.floor);
              const half = Math.floor(a / (30 * MINUTE)) * 30 * MINUTE;
              onCreate(half, half, false);
            }}
          >
            {list.map((d) => (
              <div key={d} className={cn("relative border-s border-fg/[0.07]", weekend(d) && "bg-fg/[0.035]")} style={{ backgroundImage: "linear-gradient(to bottom, color-mix(in oklab, var(--color-fg) 8%, transparent) 1px, transparent 1px)", backgroundSize: `100% ${ROW}px` }}>
                {dayBoxes(items, d).map(({ e, top, bottom, col, cols: n }) => {
                  const look = eventStyle(e);
                  const height = ((bottom - top) / 60) * ROW - 2;
                  return (
                    <button
                      key={e.key}
                      type="button"
                      onPointerDown={(ev) => down(ev, "move", e)}
                      onClick={(ev) => {
                        ev.stopPropagation();
                        if (!dragged.current) onOpen(e);
                      }}
                      className={cn("absolute flex flex-col justify-start overflow-hidden rounded-md px-1.5 py-1 text-start text-xs leading-tight shadow-sm focus-visible:z-10", look.className, e.can_edit && "sm:cursor-grab", draft?.e?.key === e.key && "opacity-40")}
                      style={{ ...look.style, top: (top / 60) * ROW + 1, height, insetInlineStart: `calc(${(col / n) * 100}% + 2px)`, width: `calc(${100 / n}% - 5px)` }}
                      title={`${eventTitle(e, t)} · ${hm(e.from)} – ${hm(e.to)}`}
                    >
                      <span className={cn("block shrink-0 font-semibold", height < 56 ? "truncate" : "line-clamp-2 break-words")}>
                        {e.kind === "focus" && <span aria-hidden="true">◆ </span>}
                        {eventTitle(e, t)}
                        {height < 34 && <span className="font-normal opacity-85">, {hm(e.from)}</span>}
                      </span>
                      {height >= 34 && <span className="block truncate opacity-85">{hm(e.from)} – {hm(e.to)}</span>}
                      {height >= 62 && e.location && <span className="block truncate opacity-85">{e.location}</span>}
                      {e.can_edit && e.to <= d + DAY && <span onPointerDown={(ev) => down(ev, "size", e)} className="absolute inset-x-0 bottom-0 hidden h-1.5 cursor-ns-resize sm:block" />}
                    </button>
                  );
                })}
                {draft && draft.from < d + DAY && draft.to > d && (
                  <div className="pointer-events-none absolute inset-x-0.5 z-10 rounded-md border-2 border-brand bg-brand/25 px-1.5 text-xs font-semibold" style={{ top: (Math.max(0, draft.from - d) / HOUR) * ROW, height: ((Math.min(d + DAY, draft.to) - Math.max(d, draft.from)) / HOUR) * ROW }}>
                    {draft.from >= d && `${hm(draft.from)} – ${hm(draft.to)}`}
                  </div>
                )}
                {d === today && (
                  <div className="pointer-events-none absolute inset-x-0 z-10 h-0.5 bg-fg" style={{ top: ((now - d) / HOUR) * ROW }}>
                    <span className="absolute -start-1 -top-[3px] h-2 w-2 rounded-full bg-fg" />
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/** One-line event (all-day row and month view). */
export function EventBar({ e, onOpen, className, style, time }: { e: Placed; onOpen: (e: Placed) => void; className?: string; style?: React.CSSProperties; time?: boolean }) {
  const t = useT();
  const look = time && !e.ghost ? { className: cn("text-fg hover:bg-fg/[0.07]", e.done && "line-through opacity-55"), style: {} } : eventStyle(e);
  return (
    <button
      type="button"
      onClick={(ev) => {
        ev.stopPropagation();
        onOpen(e);
      }}
      title={eventTitle(e, t)}
      className={cn("flex min-w-0 items-center gap-1 overflow-hidden rounded-md px-1 text-start text-[11px] sm:gap-1.5 sm:px-1.5 sm:text-xs", look.className, className)}
      style={{ ...look.style, ...style }}
    >
      {time && !e.ghost && <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: e.tint }} />}
      {time && <span className="shrink-0 tabular-nums opacity-75 max-sm:hidden">{hm(e.from)}</span>}
      <span className="truncate font-medium">{eventTitle(e, t)}</span>
    </button>
  );
}
