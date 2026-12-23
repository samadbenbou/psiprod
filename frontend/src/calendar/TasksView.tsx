import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { cn } from "../lib/utils";
import { I } from "../suite/icons";
import { LOCALES, useLang } from "../suite/lang";
import { useSuite } from "../suite/session";
import { Button, IconButton, Modal, Notice, Spinner } from "../suite/ui";
import { ChecklistView } from "./Checklist";
import { errorText } from "./form";
import { CalIcon } from "./icons";
import { place, type Placed } from "./layout";
import { useT } from "./strings";
import { eventTitle } from "./TimeGrid";
import { DAY, fmt, hm, startOfDay } from "./time";
import type { CalItem, Calendar, Step } from "./types";

const dueDay = (e: Placed) => (e.all_day ? e.to - DAY : startOfDay(e.from));

/** Every task on one page, like the Tasks page of Google Calendar: late, today, later, done, with the checklists to tick. */
export function TasksView({ calendars, tz, now, version, onOpen, onCreate, onChanged }: { calendars: Calendar[]; tz: string; now: number; version: number; onOpen: (e: Placed) => void; onCreate: () => void; onChanged: () => void }) {
  const t = useT();
  const { call, toast, user } = useSuite();
  const [items, setItems] = useState<CalItem[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [mine, setMine] = useState(false);
  const [showDone, setShowDone] = useState(false);
  const [busy, setBusy] = useState<{ task: number; step: number } | null>(null);
  /** Ids ticked for deletion; null when nothing is being selected. */
  const [picked, setPicked] = useState<Set<number> | null>(null);
  const [deleting, setDeleting] = useState<"ask" | "busy" | null>(null);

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

  const groups = useMemo(() => {
    // A hidden calendar hides its events, not what is left to do.
    const all = place(items ?? [], calendars.map((c) => ({ ...c, visible: true })), tz).filter((e) => !mine || (e.team ? e.checklist?.some((s) => s.assignee_id === user.id) : e.organizer?.id === user.id));
    const today = startOfDay(now);
    const open = all.filter((e) => !e.done).sort((a, b) => dueDay(a) - dueDay(b) || a.from - b.from);
    const late = (e: Placed) => !e.recurring && (e.all_day ? dueDay(e) < today : e.to < now);
    return {
      late: open.filter(late),
      today: open.filter((e) => !late(e) && dueDay(e) <= today),
      later: open.filter((e) => !late(e) && dueDay(e) > today),
      done: all.filter((e) => e.done).sort((a, b) => dueDay(b) - dueDay(a)),
    };
  }, [items, calendars, tz, mine, user.id, now]);

  const pick = (e: Placed) => {
    if (!e.can_edit) return toast(t("You cannot delete a colleague’s task."), "err");
    setPicked((p) => {
      const n = new Set(p);
      if (!n.delete(e.id!)) n.add(e.id!);
      return n;
    });
  };
  useEffect(() => {
    if (!picked || deleting) return;
    const key = (e: KeyboardEvent) => e.key === "Escape" && !document.querySelector('[role="dialog"]') && setPicked(null);
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [picked, deleting]);

  const removePicked = async (list: Placed[]) => {
    setDeleting("busy");
    const gone = await Promise.all(
      list.map((e) => {
        // A series goes as a whole; an occurrence changed on its own goes alone.
        const q = new URLSearchParams(e.recurring && !e.rrule && e.original_start ? { scope: "this", original_start: e.original_start } : { scope: "all" });
        return call(`calendar/events/${e.id}?${q}`, { method: "DELETE" }).then(() => e.id!, () => 0);
      }),
    );
    const failures = gone.filter((id) => !id).length;
    setItems((l) => l && l.filter((x) => !gone.includes(x.id!)));
    setDeleting(null);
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
  const card = (e: Placed, late = false) => <TaskCard key={e.key} e={e} now={now} late={late} me={user.id} busy={busy?.task === e.id ? busy.step : null} onOpen={() => onOpen(e)} onCheck={(s, done) => void check(e, s, done)} picked={picked ? picked.has(e.id!) : null} onPick={() => pick(e)} />;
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
        <div className="grid items-start gap-3 lg:grid-cols-2">{list.map((e) => card(e, late))}</div>
      </section>
    );

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {picked ? (
        <div className="flex shrink-0 items-center gap-2 border-b border-fg/[0.07] bg-brand/[0.06] p-3 md:px-6">
          <IconButton icon="x" label={t("Cancel")} onClick={() => setPicked(null)} className="h-10 w-10" />
          <p className="min-w-0 flex-1 truncate text-sm font-semibold" role="status"><span className="tabular-nums sm:hidden" aria-hidden="true">{chosen.length}</span><span className="max-sm:sr-only">{t("{n} selected", { n: chosen.length })}</span></p>
          <Button variant="ghost" onClick={() => setPicked(new Set(chosen.length === mayDelete.length ? [] : mayDelete.map((e) => e.id!)))}>{t(chosen.length === mayDelete.length ? "Select none" : "Select all")}</Button>
          <Button variant="danger" disabled={!chosen.length} onClick={() => setDeleting("ask")}>
            <I n="trash" />
            <span className="max-sm:sr-only">{t("Delete")}</span>
          </Button>
        </div>
      ) : (
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-fg/[0.07] p-3 md:px-6">
        <div role="group" aria-label={t("Tasks")} className="flex h-10 items-center rounded-lg border border-fg/10 p-1">
          {[false, true].map((m) => (
            <button key={String(m)} type="button" aria-pressed={mine === m} onClick={() => setMine(m)} className={cn("h-full rounded-md px-3 text-[13px] font-medium", mine === m ? "bg-fg/[0.09] text-fg" : "text-fg/60 hover:text-fg")}>
              {t(m ? "For me" : "All tasks")}
            </button>
          ))}
        </div>
        {mayDelete.length > 0 && (
          <Button variant="ghost" onClick={() => setPicked(new Set())} className="ms-auto max-sm:hidden">
            {t("Select")}
          </Button>
        )}
        <Button onClick={onCreate} className={cn(mayDelete.length > 0 ? "max-sm:ms-auto" : "ms-auto")}>
          <I n="plus" />
          {t("New task")}
        </Button>
      </div>
      )}
      {deleting && (
        <Modal title={t(chosen.length === 1 ? "Delete this task?" : "Delete {n} tasks?", { n: chosen.length })} onClose={() => deleting !== "busy" && setDeleting(null)}>
          <ul className="mb-3 max-h-48 space-y-1 overflow-y-auto text-sm">
            {chosen.map((e) => (
              <li key={e.key} className="flex gap-2">
                <span className="min-w-0 truncate font-medium">{e.title || t("(no title)")}</span>
                {e.rrule && <span className="shrink-0 text-fg/60">{t("all its dates")}</span>}
              </li>
            ))}
          </ul>
          <p className="mb-5 text-sm text-fg/70">{t(chosen.some((e) => e.team) ? "They are deleted for the whole team, with their checklists. This cannot be undone." : "This cannot be undone.")}</p>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" disabled={deleting === "busy"} onClick={() => setDeleting(null)}>{t("Cancel")}</Button>
            <Button variant="danger" disabled={deleting === "busy" || !chosen.length} onClick={() => void removePicked(chosen)}>{t("Delete")}</Button>
          </div>
        </Modal>
      )}
      <div className="min-h-0 flex-1 overflow-y-auto p-3 pb-8 md:p-6">
        {failed && (
          <div className="mb-4">
            <Notice>{t("The tasks could not be loaded.")}</Notice>
          </div>
        )}
        {none && (
          <div className="py-12 text-center">
            <CalIcon n="tasks" className="mx-auto h-8 w-8 text-fg/40" />
            <p className="mt-3 font-semibold">{t("Nothing left to do")}</p>
            <p className="mt-1 text-sm text-fg/60">{t("Add a task with its checklist: the team is notified and ticks the steps.")}</p>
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
            {showDone && <div className="mt-2 grid items-start gap-3 lg:grid-cols-2">{groups.done.map((e) => card(e))}</div>}
          </section>
        )}
      </div>
    </div>
  );
}

/** Holding a finger half a second on a row, without scrolling. The click that follows is dropped. */
function useHold(onHold: () => void) {
  const timer = useRef(0);
  const at = useRef({ x: 0, y: 0 });
  const held = useRef(false);
  const stop = () => window.clearTimeout(timer.current);
  useEffect(() => stop, []);
  return {
    onPointerDown: (e: React.PointerEvent) => {
      held.current = false;
      if (e.pointerType === "mouse") return;
      at.current = { x: e.clientX, y: e.clientY };
      stop();
      timer.current = window.setTimeout(() => {
        held.current = true;
        navigator.vibrate?.(15);
        onHold();
      }, 500);
    },
    onPointerMove: (e: React.PointerEvent) => Math.hypot(e.clientX - at.current.x, e.clientY - at.current.y) > 10 && stop(),
    onPointerUp: stop,
    onPointerCancel: stop,
    onContextMenu: (e: React.MouseEvent) => (e.nativeEvent as PointerEvent).pointerType === "touch" && e.preventDefault(),
    onClickCapture: (e: React.MouseEvent) => {
      if (!held.current) return;
      held.current = false;
      e.preventDefault();
      e.stopPropagation();
    },
  };
}

function TaskCard({ e, now, late, me, busy, picked, onPick, onOpen, onCheck }: { e: Placed; now: number; late: boolean; me: number; busy: number | null; /** null outside of the selection. */ picked: boolean | null; onPick: () => void; onOpen: () => void; onCheck: (s: Step | null, done: boolean) => void }) {
  const t = useT();
  const locale = LOCALES[useLang()];
  const steps = e.checklist ?? [];
  const [open, setOpen] = useState(!e.done);
  const day = dueDay(e);
  const today = startOfDay(now);
  const when = day === today ? t("Today") : day === today + DAY ? t("Tomorrow") : fmt(day, locale, { weekday: "short", day: "numeric", month: "short", ...(new Date(day).getUTCFullYear() !== new Date(now).getUTCFullYear() ? { year: "numeric" } : {}) });
  // Steps finish their task; a task without steps, or one of a series, has its own rules.
  const canFinish = !!e.can_check && !e.recurring && !steps.length;
  const hold = useHold(() => picked === null && onPick());
  const name = eventTitle({ ...e, checklist: [] }, t);
  return (
    <article {...hold} className={cn("relative rounded-xl border border-fg/10 bg-surface p-3.5 [-webkit-touch-callout:none] max-sm:select-none", picked && "ring-2 ring-brand", picked === false && !e.can_edit && "opacity-50")} style={{ borderInlineStart: `3px solid ${e.tint}` }}>
      {/* While selecting, the whole card is one tick box. */}
      {picked !== null && <button type="button" role="checkbox" aria-checked={picked} aria-label={t("Select “{name}”", { name })} onClick={onPick} className="absolute inset-0 z-10 rounded-xl" />}
      <div className="flex items-start gap-2.5">
        {picked !== null ? (
          <span className={cn("grid h-5 w-5 shrink-0 place-items-center rounded-md border-2", picked ? "border-brand bg-brand text-white" : "border-fg/35")} aria-hidden="true">
            {picked && <I n="check" className="h-3 w-3" />}
          </span>
        ) : canFinish ? (
          <button type="button" role="checkbox" aria-checked={e.done} aria-label={t("Mark “{name}” as done", { name })} disabled={busy !== null} onClick={() => onCheck(null, !e.done)} className="group -m-2 grid h-9 w-9 shrink-0 place-items-center">
            <span className={cn("grid h-5 w-5 place-items-center rounded-full border-2", e.done ? "border-brand bg-brand text-white" : "border-fg/35 text-transparent group-hover:border-brand group-hover:text-brand")}>
              <I n="check" className="h-3 w-3" />
            </span>
          </button>
        ) : (
          <CalIcon n="tasks" className="mt-0.5 h-4 w-4 shrink-0 text-fg/50" />
        )}
        <button type="button" onClick={onOpen} className="min-w-0 flex-1 text-start">
          <span className={cn("block break-words text-sm font-semibold hover:underline", e.done && "text-fg/55 line-through")}>{name}</span>
          <span className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-fg/60">
            <span className={cn("flex items-center gap-1 first-letter:uppercase", late && "font-semibold text-brand-600")}>
              <I n="calendar" className="h-3 w-3" />
              {when}
              {!e.all_day && `, ${hm(e.from)}`}
            </span>
            {e.recurring && <span>{t("repeats")}</span>}
            <span className="flex min-w-0 items-center gap-1">
              <I n={e.team ? "users" : "user"} className="h-3 w-3" />
              <span className="truncate">{e.team ? (e.organizer && e.organizer.id !== me ? e.organizer.name : t("Team")) : t("Personal")}</span>
            </span>
          </span>
        </button>
        {steps.length > 0 && (
          <button type="button" aria-expanded={open} aria-label={t("Checklist")} onClick={() => setOpen(!open)} className="-m-1.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg text-fg/50 hover:bg-fg/5 hover:text-fg">
            <I n="chevronDown" className={cn("h-4 w-4 transition-transform", open && "rotate-180")} />
          </button>
        )}
      </div>
      {steps.length > 0 && open && (
        <div className="mt-3 text-sm">
          <ChecklistView steps={steps} canCheck={!!e.can_check} busy={busy} me={me} onCheck={(s) => onCheck(s, !s.done)} />
        </div>
      )}
    </article>
  );
}
