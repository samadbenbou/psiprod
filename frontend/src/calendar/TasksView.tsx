import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { TOUCH_APP, both, useSwipeFrames } from "../lib/swipe";
import { cn, menuLine } from "../lib/utils";
import { I } from "../suite/icons";
import { LOCALES, useLang } from "../suite/lang";
import { useSuite } from "../suite/session";
import { Button, Modal, Notice, Spinner } from "../suite/ui";
import { ChecklistView } from "./Checklist";
import { errorText } from "./form";
import { CalIcon } from "./icons";
import { PeopleLine, PersonFilter, nameOf } from "./People";
import { place, type Placed } from "./layout";
import { useT } from "./strings";
import { eventTitle } from "./TimeGrid";
import { DAY, fmt, hm, startOfDay } from "./time";
import { taskPrefs } from "./task-prefs";
import type { CalItem, Calendar, Person, Step } from "./types";

/** A task of this person: given to them, to the whole team, or added for themselves. The same ones as on their own page. */
const isOf = (e: Placed, id: number) => (e.team ? !e.people?.length || e.people.includes(id) : e.organizer?.id === id);

const dueDay = (e: Placed) => (e.all_day ? e.to - DAY : startOfDay(e.from));

/** Every task on one page, like the Tasks page of Google Calendar: late, today, later, done, with the checklists to tick. */
export function TasksView({ mine, onMine, people, calendars, tz, now, version, boss, onOpen, onEdit, onChanged }: { mine: boolean; /** Without it the choice between all tasks and mine is shown elsewhere. */ onMine?: (mine: boolean) => void; people: Person[]; calendars: Calendar[]; tz: string; now: number; version: number; boss: boolean; onOpen: (e: Placed) => void; onEdit: (e: Placed) => void; onChanged: () => void }) {
  const t = useT();
  const { call, toast, user } = useSuite();
  const [items, setItems] = useState<CalItem[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [showDone, setShowDone] = useState(() => taskPrefs().done);
  /** Administrators: only the tasks of this person. */
  const [who, setWho] = useState<number | null>(null);
  const [busy, setBusy] = useState<{ task: number; step: number } | null>(null);
  /** Ids ticked for deletion; null when nothing is being selected. */
  const [picked, setPicked] = useState<Set<number> | null>(null);
  /** Tasks of the open confirmation. */
  const [asked, setAsked] = useState<Placed[] | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(() => {
    setFailed(false);
    return call<{ items: CalItem[] }>("calendar/tasks").then((r) => r.items);
  }, [call]);
  useEffect(() => {
    let alive = true;
    load().then(
      (l) => alive && setItems(l),
      () => alive && setFailed(true),
    );
    return () => {
      alive = false;
    };
  }, [load, version]);

  const check = async (e: Placed, step: Step | null, done: boolean) => {
    if (busy) return;
    setBusy({ task: e.id!, step: step?.id ?? 0 });
    try {
      const { item } = await call<{ item: CalItem }>(`calendar/events/${e.id}/check`, { method: "POST", json: { item: step?.id, done } });
      setItems((l) => l && l.map((x) => (x.id === item.id ? { ...item, calendar_id: x.calendar_id } : x)));
      if (item.done && !e.done) toast(t("Task done"));
      onChanged();
    } catch (x) {
      toast(errorText(x, t), "err");
    }
    setBusy(null);
  };

  // A hidden calendar hides its events, not what is left to do.
  const placed = useMemo(() => place(items ?? [], calendars.map((c) => ({ ...c, visible: true })), tz), [items, calendars, tz]);
  const others = useMemo(() => (boss ? people.filter((p) => p.id !== user.id) : []), [boss, people, user.id]);
  const person = mine ? undefined : others.find((p) => p.id === who);
  const left = useMemo(() => placed.filter((e) => !e.done), [placed]);
  const counts = useMemo(() => new Map(others.map((p) => [p.id, left.filter((e) => isOf(e, p.id)).length])), [others, left]);

  const groups = useMemo(() => {
    const all = placed.filter((e) => (person ? isOf(e, person.id) : !mine || (e.team ? e.people?.includes(user.id) || e.checklist?.some((s) => s.assignee_id === user.id) : e.organizer?.id === user.id)));
    const today = startOfDay(now);
    const open = all.filter((e) => !e.done).sort((a, b) => dueDay(a) - dueDay(b) || a.from - b.from);
    const late = (e: Placed) => !e.recurring && (e.all_day ? dueDay(e) < today : e.to < now);
    return {
      late: open.filter(late),
      today: open.filter((e) => !late(e) && dueDay(e) <= today),
      later: open.filter((e) => !late(e) && dueDay(e) > today),
      done: all.filter((e) => e.done).sort((a, b) => dueDay(b) - dueDay(a)),
    };
  }, [placed, mine, person, user.id, now]);

  const pick = (e: Placed) => {
    // Dimmed while selecting; said in words when it is the first one pressed.
    if (!e.can_edit) return picked ? undefined : toast(t("You cannot delete a colleague’s task."), "err");
    setPicked((p) => {
      const n = new Set(p);
      if (!n.delete(e.id!)) n.add(e.id!);
      return n;
    });
  };
  useEffect(() => {
    if (!picked || asked) return;
    const key = (e: KeyboardEvent) => e.key === "Escape" && !document.querySelector('[role="dialog"]') && setPicked(null);
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [picked, asked]);

  const removePicked = async (list: Placed[]) => {
    setDeleting(true);
    const gone = await Promise.all(
      list.map((e) => {
        // A series goes as a whole; an occurrence changed on its own goes alone.
        const q = new URLSearchParams(e.recurring && !e.rrule && e.original_start ? { scope: "this", original_start: e.original_start } : { scope: "all" });
        return call(`calendar/events/${e.id}?${q}`, { method: "DELETE" }).then(() => e.id!, () => 0);
      }),
    );
    const failures = gone.filter((id) => !id).length;
    setItems((l) => l && l.filter((x) => !gone.includes(x.id!)));
    setDeleting(false);
    setAsked(null);
    setPicked(null);
    if (failures) toast(t("{n} task(s) could not be deleted.", { n: failures }), "err");
    else toast(t(list.length === 1 ? "Task deleted" : "{n} tasks deleted", { n: list.length }));
    onChanged();
  };

  if (!items) {
    return (
      <div className="grid flex-1 place-items-center p-8 text-center">
        {failed ? (
          <div>
            <p className="mb-3">{t("The tasks could not be loaded.")}</p>
            <Button onClick={() => void load().then(setItems, () => setFailed(true))}>{t("Try again")}</Button>
          </div>
        ) : (
          <Spinner />
        )}
      </div>
    );
  }

  const none = !groups.late.length && !groups.today.length && !groups.later.length;
  const card = (e: Placed, late = false) => <TaskCard key={e.key} e={e} people={people} now={now} late={late} me={user.id} busy={busy?.task === e.id ? busy.step : null} onOpen={() => onOpen(e)} onCheck={(s, done) => void check(e, s, done)} picked={picked ? picked.has(e.id!) : null} onPick={() => pick(e)} onDelete={() => setAsked([e])} onEdit={() => onEdit(e)} />;
  const shown = [...groups.late, ...groups.today, ...groups.later, ...(showDone ? groups.done : [])];
  const mayDelete = shown.filter((e) => e.can_edit);
  // A task finished or removed meanwhile by a colleague is no longer part of the choice.
  const chosen = shown.filter((e) => picked?.has(e.id!));
  const group = (label: string, list: Placed[], late = false) =>
    list.length > 0 && (
      <section className="mt-6 first:mt-0">
        <h2 className={cn("mb-2.5 text-sm font-semibold", late ? "text-brand-600" : "text-fg/75")}>
          {t(label)} <span className="font-normal tabular-nums text-fg/50">{list.length}</span>
        </h2>
        <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-2">{list.map((e) => card(e, late))}</div>
      </section>
    );

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className={cn("flex shrink-0 flex-wrap items-center gap-2 border-b border-fg/[0.07] p-3 md:px-6", !onMine && (mayDelete.length > 0 && !picked ? "max-sm:hidden" : "hidden"))}>
        {onMine && (
          <div role="group" aria-label={t("Tasks")} className="flex h-10 items-center gap-0.5 rounded-full border border-fg/10 p-1">
            {[false, true].map((m) => (
              <button key={String(m)} type="button" aria-pressed={mine === m} onClick={() => onMine(m)} className={cn("h-full px-3 text-[13px] font-medium", menuLine(mine === m))}>
                {t(m ? "For me" : "All tasks")}
              </button>
            ))}
          </div>
        )}
        {mayDelete.length > 0 && !picked && (
          <Button variant="ghost" onClick={() => setPicked(new Set())} className="ms-auto max-sm:hidden">
            {t("Select")}
          </Button>
        )}
      </div>
      {!mine && others.length > 0 && (
        <div className="shrink-0 border-b border-fg/[0.07] px-3 py-2.5 md:px-6">
          <PersonFilter people={others} value={person?.id ?? null} counts={counts} total={left.length} onChange={(v) => (setPicked(null), setWho(v))} />
        </div>
      )}
      {picked && (
        <div role="toolbar" aria-label={t("Select")} className="fixed inset-x-3 bottom-[calc(var(--app-tabs,env(safe-area-inset-bottom,0px))+12px)] z-[60] mx-auto flex max-w-xl items-center gap-1 rounded-2xl bg-ink p-2 text-white shadow-2xl ring-1 ring-white/10">
          <button type="button" onClick={() => setPicked(null)} aria-label={t("Cancel")} title={t("Cancel")} className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-white/70 hover:bg-white/10 hover:text-white">
            <I n="x" className="h-5 w-5" />
          </button>
          <p className="min-w-0 flex-1 truncate text-sm" role="status">
            <b className="tabular-nums sm:hidden" aria-hidden="true">{chosen.length}</b>
            <span className="max-sm:sr-only">{t("{n} selected", { n: chosen.length })}</span>
          </p>
          <button type="button" onClick={() => setPicked(new Set(chosen.length === mayDelete.length ? [] : mayDelete.map((e) => e.id!)))} className="h-11 shrink-0 rounded-xl px-3 text-sm font-medium text-white/80 hover:bg-white/10 hover:text-white">
            {t(chosen.length === mayDelete.length ? "Select none" : "Select all")}
          </button>
          <button type="button" disabled={!chosen.length} onClick={() => setAsked(chosen)} className="inline-flex h-11 shrink-0 items-center gap-2 rounded-xl bg-brand px-4 text-sm font-semibold text-white hover:bg-brand-600 disabled:opacity-50">
            <I n="trash" className="h-4 w-4" />
            {t("Delete")}
          </button>
        </div>
      )}
      {asked && (
        <Modal center title={t(asked.length === 1 ? "Delete this task?" : "Delete {n} tasks?", { n: asked.length })} onClose={() => !deleting && setAsked(null)}>
          <ul className="mb-3 max-h-48 space-y-1 overflow-y-auto text-sm">
            {asked.map((e) => (
              <li key={e.key} className="flex gap-2">
                <span className="min-w-0 truncate font-medium">{e.title || t("(no title)")}</span>
                {e.rrule && <span className="shrink-0 text-fg/60">{t("all its dates")}</span>}
              </li>
            ))}
          </ul>
          <p className="mb-5 text-sm text-fg/70">{t(asked.some((e) => e.team) ? "They are deleted for the whole team, with their checklists. This cannot be undone." : "This cannot be undone.")}</p>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" disabled={deleting} onClick={() => setAsked(null)}>{t("Cancel")}</Button>
            <Button variant="danger" disabled={deleting} onClick={() => void removePicked(asked)}>{t("Delete")}</Button>
          </div>
        </Modal>
      )}
      <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden p-3 pb-24 md:p-6 md:pb-24">
        {failed && (
          <div className="mb-4">
            <Notice>{t("The tasks could not be loaded.")}</Notice>
          </div>
        )}
        {none && (
          <div className="py-12 text-center">
            <CalIcon n="tasks" className="mx-auto h-8 w-8 text-fg/40" />
            <p className="mt-3 font-semibold">{t("Nothing left to do")}</p>
            <p className="mt-1 text-sm text-fg/60">{person ? t("{name} has no task to do.", { name: nameOf(person) }) : t(boss ? "Add a task with its checklist: the team is notified and ticks the steps." : "The tasks given to you and your own are shown here.")}</p>
          </div>
        )}
        <div>
          {group("Late", groups.late, true)}
          {group("Today", groups.today)}
          {group("Coming up", groups.later)}
        </div>
        {groups.done.length > 0 && (
          <section className="mt-6">
            <button type="button" aria-expanded={showDone} onClick={() => setShowDone(!showDone)} className="flex h-9 items-center gap-1.5 text-sm font-semibold text-fg/75 hover:text-fg">
              <I n="chevronDown" className={cn("h-4 w-4 transition-transform", !showDone && "-rotate-90 rtl:rotate-90")} />
              {t("Done")} <span className="font-normal tabular-nums text-fg/50">{groups.done.length}</span>
            </button>
            {showDone && <div className="mt-2 grid grid-cols-1 items-start gap-3 lg:grid-cols-2">{groups.done.map((e) => card(e))}</div>}
          </section>
        )}
      </div>
    </div>
  );
}

/** Distance after which letting go does the action. */
const SWIPE = 84;

/**
 * Finger gestures of a card: held half a second without moving it is selected; swiped left it is deleted (after a
 * confirmation), swiped right it is finished. Same directions as the lists of the admin. The mouse does neither.
 */
function useTouch({ off, onHold, onLeft, onRight, onSwipe }: { /** The app moves the card itself (lib/swipe.tsx). */ onSwipe?: { cancel: () => void }; off: boolean; onHold: () => void; onLeft?: () => void; onRight?: () => void }) {
  const card = useRef<HTMLElement>(null);
  const timer = useRef(0);
  const from = useRef<{ x: number; y: number } | null>(null);
  /** The click that ends a gesture is dropped. */
  const used = useRef(false);
  const dx = useRef(0);
  const [side, setSide] = useState<"left" | "right" | null>(null);
  const stop = () => window.clearTimeout(timer.current);
  useEffect(() => stop, []);
  const back = () => {
    stop();
    from.current = null;
    dx.current = 0;
    if (card.current) {
      card.current.style.transition = "transform 200ms";
      card.current.style.transform = "";
    }
    setSide(null);
  };
  return {
    card,
    side,
    on: {
      onPointerDown: (e: React.PointerEvent) => {
        used.current = false;
        stop();
        if (off || e.pointerType === "mouse" || !e.isPrimary) return;
        from.current = { x: e.clientX, y: e.clientY };
        timer.current = window.setTimeout(() => {
          used.current = true;
          from.current = null;
          onSwipe?.cancel();
          navigator.vibrate?.(15);
          onHold();
        }, 500);
      },
      onPointerMove: (e: React.PointerEvent) => {
        if (!from.current || !card.current) return;
        const x = e.clientX - from.current.x;
        if (!dx.current) {
          if (Math.hypot(x, e.clientY - from.current.y) <= 10) return;
          stop();
          if (onSwipe || Math.abs(x) < Math.abs(e.clientY - from.current.y) * 1.3) return void (from.current = null);
          used.current = true;
          card.current.setPointerCapture(e.pointerId);
          card.current.style.transition = "none";
        }
        // A side with nothing to do barely moves.
        const free = x < 0 ? onLeft : onRight;
        dx.current = (free ? x : x / 6) || 1;
        card.current.style.transform = `translateX(${dx.current}px)`;
        setSide(!free ? null : x < 0 ? "left" : "right");
      },
      onPointerUp: () => {
        const x = dx.current;
        back();
        if (x <= -SWIPE) onLeft?.();
        else if (x >= SWIPE) onRight?.();
      },
      onPointerCancel: back,
      onContextMenu: (e: React.MouseEvent) => (e.nativeEvent as PointerEvent).pointerType === "touch" && e.preventDefault(),
      onClickCapture: (e: React.MouseEvent) => {
        if (!used.current) return;
        used.current = false;
        e.preventDefault();
        e.stopPropagation();
      },
    },
  };
}

function TaskCard({ e, people, now, late, me, busy, picked, onPick, onDelete, onEdit, onOpen, onCheck }: { e: Placed; people: Person[]; now: number; late: boolean; me: number; busy: number | null; /** null outside of the selection. */ picked: boolean | null; onPick: () => void; onDelete: () => void; onEdit: () => void; onOpen: () => void; onCheck: (s: Step | null, done: boolean) => void }) {
  const t = useT();
  const locale = LOCALES[useLang()];
  const steps = e.checklist ?? [];
  // The task a colleague added alone shows whose it is.
  const chosen = people.filter((p) => (e.team ? e.people?.includes(p.id) : p.id === e.organizer?.id && p.id !== me));
  const [open, setOpen] = useState(false);
  const ticked = steps.filter((s) => s.done).length;
  const note = [e.client_name, e.location].filter(Boolean).join(" · ") || e.description?.trim();
  const day = dueDay(e);
  const today = startOfDay(now);
  const when = day === today ? t("Today") : day === today + DAY ? t("Tomorrow") : fmt(day, locale, { weekday: "short", day: "numeric", month: "short", ...(new Date(day).getUTCFullYear() !== new Date(now).getUTCFullYear() ? { year: "numeric" } : {}) });
  // Steps finish their task; a task without steps, or one of a series, has its own rules.
  const canFinish = !!e.can_check && !e.recurring && !steps.length;
  const off = picked !== null || busy !== null;
  const frames = useSwipeFrames();
  const aside = TOUCH_APP
    ? frames.row(
        {
          left: e.can_edit
            ? [
                { key: "edit", label: t("Edit"), icon: <I n="edit" className="h-5 w-5" />, tone: "grey", run: onEdit },
                { key: "delete", label: t("Delete"), icon: <I n="trash" className="h-5 w-5" />, tone: "red", run: onDelete },
              ]
            : [],
          right: canFinish && !e.done ? [{ key: "finish", label: t("Finish"), icon: <I n="check" className="h-5 w-5" />, tone: "green", run: () => onCheck(null, true) }] : [],
        },
        off,
      )
    : null;
  const touch = useTouch({ off, onHold: onPick, onSwipe: aside ? frames : undefined, onLeft: e.can_edit ? onDelete : undefined, onRight: canFinish && !e.done ? () => onCheck(null, true) : undefined });
  const name = eventTitle({ ...e, checklist: [] }, t);
  return (
    <div className={cn("relative rounded-2xl", touch.side === "left" && "bg-brand", touch.side === "right" && "bg-emerald-600")}>
      {touch.side && (
        <span className={cn("absolute inset-y-0 flex items-center gap-2 px-5 text-sm font-semibold text-white", touch.side === "left" ? "right-0" : "left-0")} aria-hidden="true">
          <I n={touch.side === "left" ? "trash" : "check"} />
          {t(touch.side === "left" ? "Delete" : "Finish")}
        </span>
      )}
      <article ref={touch.card} {...(aside ? both(aside, touch.on) : touch.on)} className={cn("relative touch-pan-y rounded-2xl border border-fg/10 bg-surface px-5 py-3.5 [-webkit-touch-callout:none] max-sm:select-none", picked && "ring-2 ring-brand", picked === false && !e.can_edit && "opacity-50")}>
        {/* While selecting, the whole card is one tick box. */}
        {picked !== null && <button type="button" role="checkbox" aria-checked={picked} aria-label={t("Select “{name}”", { name })} onClick={onPick} className="absolute inset-0 z-10 rounded-2xl" />}
        <span className={cn("absolute inset-y-3 start-2 w-1 rounded-full", e.done ? "bg-[#0f7a4f]" : late ? "bg-brand" : day <= today ? "bg-[#f08c00]" : "bg-fg/25")} aria-hidden="true" />
        <div className="flex items-start gap-3">
          {picked !== null ? (
            <span className={cn("grid h-7 w-7 shrink-0 place-items-center rounded-full border-2", picked ? "border-brand bg-brand text-white" : "border-fg/35")} aria-hidden="true">
              {picked && <I n="check" className="h-4 w-4" />}
            </span>
          ) : canFinish ? (
            <button type="button" role="checkbox" aria-checked={e.done} aria-label={t("Mark “{name}” as done", { name })} disabled={busy !== null} onClick={() => onCheck(null, !e.done)} className="group -m-2 grid h-11 w-11 shrink-0 place-items-center">
              <span className={cn("grid h-7 w-7 place-items-center rounded-full", e.done ? "bg-[#0f7a4f] text-white" : "border-2 border-fg/35 text-transparent group-hover:border-[#0f7a4f] group-hover:text-fg")}>
                <I n="check" className="h-4 w-4" />
              </span>
            </button>
          ) : (
            <span className={cn("grid h-7 w-7 shrink-0 place-items-center rounded-full", e.done ? "bg-[#0f7a4f] text-white" : "bg-fg/[0.08] text-fg/70")} aria-hidden="true">
              {e.done ? <I n="check" className="h-4 w-4" /> : <CalIcon n="tasks" className="h-4 w-4" />}
            </span>
          )}
          <div className="min-w-0 flex-1">
            <button type="button" onClick={onOpen} className="block w-full text-start">
              <span className={cn("block break-words text-base font-semibold leading-6 hover:underline", e.done && "text-fg/55 line-through")}>{name}</span>
              {note && <span className="block truncate text-sm text-fg/60">{note}</span>}
              <span className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[13px] text-fg/65">
                {chosen.length > 0 ? (
                  <PeopleLine people={chosen} />
                ) : (
                  <span className="inline-flex min-w-0 items-center gap-1.5 rounded-full bg-fg/[0.07] px-2.5 py-0.5 font-medium text-fg/80">
                    <I n={e.team ? "users" : "user"} className="h-3.5 w-3.5" />
                    <span className="truncate">{t(e.team ? "Team" : "Personal")}</span>
                  </span>
                )}
                <span className={cn("inline-flex items-center gap-1.5", late && "font-semibold text-brand-600")}>
                  <I n="clock" className="h-3.5 w-3.5" />
                  <span className="first-letter:uppercase">
                    {when}
                    {!e.all_day && `, ${hm(e.from)}`}
                  </span>
                </span>
                {e.recurring && <span>{t("repeats")}</span>}
              </span>
            </button>
          </div>
          {steps.length > 0 && (
            <button type="button" aria-expanded={open} aria-label={`${t("Checklist")} ${ticked}/${steps.length}`} onClick={() => setOpen(!open)} className="-m-1.5 inline-flex h-10 shrink-0 items-center gap-1 rounded-lg px-2 text-[13px] font-medium tabular-nums text-fg/70 hover:bg-fg/5 hover:text-fg">
              <span dir="ltr">
                {ticked}/{steps.length}
              </span>
              <I n="chevronDown" className={cn("h-4 w-4 transition-transform", open && "rotate-180")} />
            </button>
          )}
        </div>
        {steps.length > 0 && (
          <div className="mt-3 h-1 overflow-hidden rounded-full bg-fg/10" aria-hidden="true">
            <div className={cn("h-full rounded-full transition-[width]", e.done ? "bg-[#0f7a4f]" : "bg-brand")} style={{ width: `${(ticked / steps.length) * 100}%` }} />
          </div>
        )}
        {steps.length > 0 && open && (
          <div className="mt-3 text-sm">
            <ChecklistView people={people} steps={steps} canCheck={!!e.can_check} busy={busy} me={me} onCheck={(s) => onCheck(s, !s.done)} />
          </div>
        )}
      </article>
      {frames.frames}
    </div>
  );
}
