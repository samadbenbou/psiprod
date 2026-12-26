import { SlideTabs } from "../components/SlideTabs";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { ClearSearch } from "../components/ClearSearch";
import { inApp } from "../lib/app-mode";
import { useRefresh } from "../lib/refresh";
import { cn, menuLine } from "../lib/utils";
import { I } from "../suite/icons";
import { LOCALES, useLang } from "../suite/lang";
import { SuiteGate, useSuite } from "../suite/session";
import { QuickLink, QuickRow, SuiteHeader, SuiteShell, SuiteSidebar, useWide } from "../suite/SuiteShell";
import { Button, IconButton, Modal, Notice, Spinner, cardCls, useDismiss } from "../suite/ui";
import { AGENDA_DAYS, AgendaView } from "./AgendaView";
import { BookingLinksModal } from "./BookingLinks";
import { HolidaysModal, LayerModal, RoomsModal, SyncModal } from "./dialogs";
import { EventDetails, ScopeDialog } from "./EventDetails";
import EventModal, { type Scope } from "./EventModal";
import { Check, errorText } from "./form";
import { place, type Placed } from "./layout";
import { MiniMonth } from "./MiniMonth";
import { MonthView } from "./MonthView";
import { readRule, shiftRule, writeRule } from "./recurrence";
import { SidebarContent, SyncCard } from "./Sidebar";
import { useT } from "./strings";
import TaskModal from "./TaskModal";
import { TasksView } from "./TasksView";
import type { YearSteps } from "./YearView";
import { taskPrefs } from "./task-prefs";
import { TimeGrid, eventTitle, type Move } from "./TimeGrid";
import { DAY, MINUTE, addMonths, dateText, fmt, fromWall, hm, parseWall, startOfDay, startOfMonth, startOfWeek, toWall, wallText } from "./time";
import type { CalItem, CalSettings, Calendar, EventKind, MailResult, Me, Prefill, View } from "./types";
import { useReminders } from "./useReminders";

/** The calendar is a month. The other views have no button any more: on computers, these keys still open them. */
const KEYS: Record<string, View> = { d: "day", w: "week", m: "month", a: "agenda" };

/** Same margins as the messages of Mail, so that nothing moves between the two apps. */
const MAIN = "flex min-h-0 flex-1 flex-col px-4 lg:px-10";
const CARD = "relative min-h-0 flex-1 overflow-hidden";

export type Dialog =
  | { type: "new"; prefill: Prefill }
  | { type: "open"; e: Placed }
  | { type: "scope"; e: Placed }
  | { type: "edit"; e: Placed; scope: Scope }
  | { type: "move"; m: Move }
  | { type: "layer"; calendar?: Calendar }
  | { type: "holidays" | "sync" | "booking" | "rooms" }
  | null;

export default function CalendarApp() {
  return (
    <SuiteGate app="calendar">
      <Loader />
    </SuiteGate>
  );
}

/** Last answer of the server, so that coming back from Mail shows the calendar at once. */
let kept: Me | null = null;

function Loader() {
  const t = useT();
  const { call, user } = useSuite();
  const [me, setMeState] = useState<Me | null>(() => (kept?.user.id === user.id ? kept : null));
  const setMe = useCallback((f: Me | ((m: Me | null) => Me | null)) => setMeState((m) => (kept = typeof f === "function" ? f(m) : f)), []);
  const [failed, setFailed] = useState(false);
  const load = useCallback(() => {
    setFailed(false);
    call<Me>("calendar/me").then(setMe, () => setFailed(true));
  }, [call, setMe]);
  useEffect(load, [load]);
  if (me) return <Workspace me={me} setMe={setMe} />;
  return (
    <SuiteShell
      sidebar={() => <SuiteSidebar view="calendar" />}
      header={(openMenu) => <SuiteHeader onMenu={openMenu} cta={{ label: t("Create"), icon: "plus", menu: [] }} title={t("Calendar")} settings={{ onAllSettings: () => {}, onConnect: () => {} }} />}
    >
      <main className={cn(MAIN, "pb-4 lg:pb-8")}>
      <section className={cn(cardCls, CARD, "grid place-items-center")}>
      {failed ? (
        <div className="text-center">
          <p className="mb-3">{t("The calendar could not be loaded.")}</p>
          <Button onClick={load}>{t("Try again")}</Button>
        </div>
      ) : (
        <Spinner />
      )}
      </section>
      </main>
    </SuiteShell>
  );
}

function periodOf(view: View, anchor: number, first: number): [number, number] {
  if (view === "day") return [startOfDay(anchor), 1];
  if (view === "week") return [startOfWeek(anchor, first), 7];
  if (view === "agenda") return [startOfDay(anchor), AGENDA_DAYS];
  // A week more on each side: the line of days of phones goes on past the month.
  return [startOfWeek(startOfMonth(anchor), first) - 7 * DAY, 56];
}

function Workspace({ me, setMe }: { me: Me; setMe: (f: (m: Me | null) => Me | null) => void }) {
  const t = useT();
  const lang = useLang();
  const locale = LOCALES[lang];
  const { call, toast } = useSuite();
  const s = me.settings;
  const tz = s.timezone;
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [now, setNow] = useState(() => toWall(Date.now(), tz));
  const asked = params.get("view");
  const viewOf = (v: string | null): View => (v === "tasks" ? "tasks" : "month");
  const [view, setViewState] = useState<View>(() => viewOf(asked));
  // The Calendar and Tasks buttons of the mobile app change the address while this page stays open.
  const [seen, setSeen] = useState(asked);
  if (asked !== seen) {
    setSeen(asked);
    if (asked !== view && (asked || view === "tasks")) setViewState(viewOf(asked));
  }
  const [anchor, setAnchor] = useState(() => parseWall(params.get("date") || "") || startOfDay(toWall(Date.now(), tz)));
  const [items, setItems] = useState<CalItem[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [dialog, setDialog] = useState<Dialog>(null);
  const [version, setVersion] = useState(0);
  const refresh = useCallback(() => setVersion((v) => v + 1), []);
  const close = useCallback(() => setDialog(null), []);

  useEffect(() => {
    setNow(toWall(Date.now(), tz));
    const id = window.setInterval(() => setNow(toWall(Date.now(), tz)), 30_000);
    return () => window.clearInterval(id);
  }, [tz]);

  // The address keeps the view and the date, so a reload or a shared link opens the same period.
  useEffect(() => {
    setParams((p) => {
      const n = new URLSearchParams(p);
      n.set("view", view);
      n.set("date", dateText(anchor));
      n.delete("day");
      return n;
    }, { replace: true });
  }, [view, anchor, setParams]);

  const [from, days] = periodOf(view, anchor, s.week_start);
  const loaded = useRef("");
  useEffect(() => {
    // The tasks page has its own list.
    if (view === "tasks") return setState("ready");
    let alive = true;
    const key = `${from}/${days}/${tz}`;
    if (loaded.current !== key) setState("loading");
    const q = new URLSearchParams({ from: new Date(fromWall(from, tz)).toISOString(), to: new Date(fromWall(from + days * DAY, tz)).toISOString() });
    call<{ items: CalItem[] }>(`calendar/events?${q}`)
      .then((r) => {
        if (!alive) return;
        loaded.current = key;
        setItems(r.items);
        setState("ready");
      })
      .catch(() => alive && setState((x) => (x === "ready" ? x : "error")));
    return () => {
      alive = false;
    };
  }, [view, from, days, tz, version, lang, call]);

  // Changes made on another device or by a colleague appear without reloading the page.
  useEffect(() => {
    const again = () => document.visibilityState === "visible" && refresh();
    const id = window.setInterval(again, 60_000);
    document.addEventListener("visibilitychange", again);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", again);
    };
  }, [refresh]);

  useRefresh(() => {
    refresh();
    return call<Me>("calendar/me").then((m) => setMe(() => m), () => toast(t("The events could not be loaded."), "err"));
  });

  const placed = useMemo(() => place(items, me.calendars, tz), [items, me.calendars, tz]);
  const reminder = useReminders(me, version);

  // /calendar?event=12 (from the mail app or a notification) opens that event.
  const wanted = params.get("event");
  useEffect(() => {
    if (!wanted) return;
    setParams((p) => {
      p.delete("event");
      return p;
    }, { replace: true });
    call<{ item: CalItem }>(`calendar/events/${Number(wanted)}`)
      .then(({ item }) => {
        const e = place([item], me.calendars.map((c) => ({ ...c, visible: true })), tz)[0];
        if (!e) return;
        setAnchor(startOfDay(e.from));
        setDialog({ type: "open", e });
      })
      .catch(() => toast(t("This event no longer exists."), "err"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wanted]);

  // /calendar?day=2026-12-24 (a colleague's event that this account cannot open) shows that day.
  const day = parseWall(params.get("day") || "");
  useEffect(() => {
    if (!day) return;
    setParams((p) => {
      p.delete("day");
      return p;
    }, { replace: true });
    setViewState("month");
    setAnchor(startOfDay(day));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [day]);

  // Back from Google's consent page.
  const google = params.get("google");
  useEffect(() => {
    if (!google) return;
    setParams((p) => {
      p.delete("google");
      return p;
    }, { replace: true });
    const said: Record<string, string> = {
      ok: "Google account connected.",
      refused: "Google was not connected: the access was refused.",
      permissions: "Google was not connected: tick every permission on Google's page, then try again.",
      expired: "Google was not connected: the request expired. Try again.",
    };
    toast(t(said[google] ?? "Google could not be connected. Try again."), google === "ok" ? undefined : "err");
    setDialog({ type: "sync" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [google]);

  // The years, opened from the title of the month.
  const [years, setYears] = useState(false);
  const yearSteps = useRef<YearSteps>(null);
  const inYears = years && view === "month";
  const setView = (v: View) => {
    setYears(false);
    setViewState(v);
  };
  const wide = useWide();
  const period = <Period view={view} from={from} anchor={anchor} now={now} first={s.week_start} years={inYears} onYears={() => setYears(!years)} onPick={setAnchor} onToday={() => today()} />;
  // The mobile app has its own Tasks button: that page is only about tasks, and the red button adds one at once.
  const simple = inApp && view === "tasks";
  // On the web, the tasks are a page of the calendar.
  const pages = [["month", t("Calendar")], ["tasks", t("Tasks")]] as const;
  const boss = !!me.user.boss;
  // The others only receive their own tasks: there is nothing to choose.
  const [mine, setMine] = useState(() => boss && taskPrefs().mine);
  // Another month opens on its first day, the current one on today.
  const monthDay = (m: number) => (m === startOfMonth(now) ? startOfDay(now) : m);
  const step = (n: number) => (inYears ? yearSteps.current?.(n) : setAnchor((a) => (view === "month" ? monthDay(addMonths(startOfMonth(a), n)) : a + n * DAY * (view === "day" ? 1 : view === "week" ? 7 : AGENDA_DAYS))));
  const today = () => {
    setYears(false);
    setAnchor(startOfDay(toWall(Date.now(), tz)));
  };
  const openDay = (d: number) => {
    setAnchor(d);
    setView("day");
  };

  const newEvent = (a?: number, b?: number, allDay = false, kind: EventKind = view === "tasks" ? "task" : "event", team = false) => {
    let start = a;
    if (start === undefined) {
      // Next half hour today, or the start of the working day of the period shown.
      const next = Math.ceil(now / (30 * MINUTE)) * 30 * MINUTE;
      const inPeriod = view === "tasks" || (view === "month" ? anchor === startOfDay(now) : now >= from && now < from + days * DAY);
      start = inPeriod ? next : parseWall(`${dateText(view === "month" ? anchor : from)}T${s.work_start}`);
    }
    const end = b === undefined || b === start ? start + s.default_duration * MINUTE : b;
    // A task lasts a day unless a time was picked on the grid.
    if (kind === "task" && a === undefined) allDay = true;
    // For whole days the form shows the last day included.
    setDialog({ type: "new", prefill: { kind, team, video_url: kind === "meeting" ? s.video_link || "auto" : "", start: wallText(start), end: wallText(!allDay ? end : a === undefined ? start : end - DAY), all_day: allDay } });
  };

  const saved = (r?: { mail?: MailResult; text?: string }) => {
    setDialog(null);
    refresh();
    const m = r?.mail;
    if (m?.failed) toast(t("Saved, but {n} email(s) could not be sent.", { n: m.failed }), "err");
    else if (m?.sent) toast(t("Saved. {n} email(s) sent.", { n: m.sent }));
    else if (r?.text) toast(r.text);
  };

  /** The open task after a tick; a colleague's task keeps the calendar it is shown in. */
  const updated = (item: CalItem) => {
    setDialog((d) => {
      if (d?.type !== "open" || d.e.id !== item.id) return d;
      const [e] = place([{ ...item, calendar_id: d.e.calendar_id }], me.calendars.map((c) => ({ ...c, visible: true })), tz);
      return e ? { type: "open", e } : d;
    });
    refresh();
  };

  const applyMove = async (m: Move, scope: Scope, notify: boolean) => {
    const { e } = m;
    // Shown in the display time zone, saved in the event's own one.
    const a = toWall(fromWall(m.from, tz), e.timezone);
    const b = toWall(fromWall(m.to, tz), e.timezone);
    const before = items;
    setItems((list) => list.map((x) => (x.key === e.key ? { ...x, start: new Date(fromWall(m.from, tz)).toISOString(), end: new Date(fromWall(m.to, tz)).toISOString() } : x)));
    setDialog(null);
    const wall = parseWall(e.start_wall);
    const rule = scope !== "this" && e.rrule ? readRule(e.rrule, wall) : null;
    try {
      const r = await call<{ mail: MailResult }>(`calendar/events/${e.id}`, {
        method: "PATCH",
        json: { start_time: wallText(a), end_time: wallText(b), timezone: e.timezone, scope: e.recurring ? scope : "all", original_start: e.original_start, notify, ...(rule ? { rrule: writeRule(shiftRule(rule, wall, a), a) } : {}) },
      });
      saved({ mail: r.mail, text: t("Moved to {when}", { when: `${fmt(m.from, locale, { weekday: "short", day: "numeric", month: "short" })}, ${hm(m.from)}` }) });
    } catch (x) {
      setItems(before);
      toast(errorText(x, t), "err");
    }
  };

  const edit = (e: Placed) => setDialog(e.rrule ? { type: "scope", e } : { type: "edit", e, scope: "this" });

  const saveSettings = async (patch: Partial<CalSettings>) => {
    try {
      const r = await call<{ settings: CalSettings }>("calendar/settings", { method: "PATCH", json: patch });
      setMe((m) => m && { ...m, settings: r.settings });
      return true;
    } catch (x) {
      toast(errorText(x, t), "err");
      return false;
    }
  };
  const setCalendars = useCallback(
    (calendars: Calendar[]) => {
      setMe((m) => m && { ...m, calendars });
      refresh();
    },
    [setMe, refresh],
  );

  // Keyboard: the usual letters of web calendars.
  const keys = useRef<(k: string) => void>(() => {});
  keys.current = (k) => {
    if (KEYS[k]) wide && setView(KEYS[k]);
    else if (k === "t") today();
    else if (k === "n" || k === "c") newEvent();
    else if (k === "j" || k === "ArrowRight") step(lang === "ar" && k !== "j" ? -1 : 1);
    else if (k === "k" || k === "ArrowLeft") step(lang === "ar" && k !== "k" ? 1 : -1);
  };
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (!"dwmatnjck".includes(e.key) && !e.key.startsWith("Arrow")) return;
      if (e.metaKey || e.ctrlKey || e.altKey || /^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName) || document.querySelector('[role="dialog"]')) return;
      // The letter must not be typed in the form it opens.
      if (e.key.length === 1) e.preventDefault();
      keys.current(e.key);
    };
    document.addEventListener("keydown", on);
    return () => document.removeEventListener("keydown", on);
  }, []);

  return (
    <>
      <SuiteShell
        sidebar={(shut) => (
          <SuiteSidebar
            view="calendar"
            footer={<SyncCard onClick={() => (shut(), setDialog({ type: "sync" }))} />}
          >
            <SidebarContent me={me} setCalendars={setCalendars} open={(d) => (shut(), setDialog(d))} />
          </SuiteSidebar>
        )}
        header={(openMenu) => (
          <SuiteHeader
            onMenu={openMenu}
            bare={inApp}
            reading={inYears}
            cta={view === "tasks" ? {
              label: t("New task"),
              icon: "plus",
              ...(boss
                ? {
                    menu: [
                      { label: t("Task for me"), hint: t("Only you see it"), icon: "user", onClick: () => newEvent() },
                      { label: t("Task for the team"), hint: t("For everyone or for the people you choose"), icon: "users", onClick: () => newEvent(undefined, undefined, false, "task", true) },
                    ],
                  }
                : { onClick: () => newEvent() }),
            } : {
              label: t("Create"),
              icon: "plus",
              menu: [
                { label: t("Event"), hint: t("On your calendar"), icon: "calendar", onClick: () => newEvent(undefined, undefined, false, "event") },
                { label: t("Meeting"), hint: t(me.google.connected ? "With guests and a Google Meet link" : "With guests and a video link"), icon: "users", onClick: () => newEvent(undefined, undefined, false, "meeting") },
                { label: t("Task"), hint: t(boss ? "For you or for the team, with a checklist" : "To do, with a checklist"), icon: "check", onClick: () => newEvent(undefined, undefined, false, "task") },
              ],
            }}
            title={<h1 className="truncate">{view === "tasks" ? t("Tasks") : wide ? period : t("Calendar")}</h1>}
            actions={
              !wide ? view === "month" && (
                <>
                  {!inYears && <span className="text-[15px] font-medium uppercase text-fg/60 max-[359px]:hidden" aria-live="polite">{fmt(anchor, locale, { month: "short", year: "numeric" })}</span>}
                  <button type="button" aria-expanded={inYears} aria-label={t("Choose a month")} title={t("Choose a month")} onClick={() => setYears(!years)} className={cn("ms-1 grid h-11 w-11 place-items-center rounded-full", inYears ? "bg-brand text-white" : "bg-fg/[0.08] text-fg active:bg-fg/[0.14]")}>
                    <I n="calendar" className="h-5 w-5" />
                  </button>
                  {/* The app has no bar above the title: the calendars and the settings are behind this one. */}
                  {inApp && (
                    <button type="button" aria-label={t("Menu")} title={t("Menu")} onClick={openMenu} className="ms-1 grid h-11 w-11 place-items-center rounded-full bg-fg/[0.08] text-fg active:bg-fg/[0.14]">
                      <I n="menu" className="h-5 w-5" />
                    </button>
                  )}
                </>
              ) : (
                <>
                  {view !== "tasks" && <Steps onStep={step} onToday={today} />}
                  {!inApp && <ViewTabs views={pages} view={view} onChange={setView} />}
                </>
              )
            }
            tabs={
              simple ? boss && (
                <SlideTabs className="h-12 w-full text-[15px]" label={t("Tasks")} tabs={[["all", t("All tasks")], ["mine", t("For me")]] as const} value={mine ? "mine" : "all"} onChange={(v) => setMine(v === "mine")} />
              ) : !inApp && (
                <SlideTabs className="h-12 w-full text-[15px]" label={t("View")} tabs={pages} value={view === "tasks" ? view : "month"} onChange={setView} />
              )
            }
            settings={{
              onAllSettings: () => void navigate("/mail/settings/calendar"),
              onConnect: () => setDialog({ type: "sync" }),
              children: (
                <>
                  <QuickLink icon="language" label={t("Language, theme and notifications")} onClick={() => void navigate("/mail/settings")} />
                  <QuickRow icon="calendar" label={t("Week starts on")}>
                    <select aria-label={t("Week starts on")} value={s.week_start} onChange={(e) => void saveSettings({ week_start: Number(e.target.value) as 0 | 1 | 6 })} className="h-8 cursor-pointer rounded-lg bg-raised px-1 text-sm font-medium text-brand-600 outline-none">
                      {[1, 0, 6].map((d) => (
                        <option key={d} value={d}>
                          {fmt(Date.UTC(2023, 0, 1 + d), locale, { weekday: "long" })}
                        </option>
                      ))}
                    </select>
                  </QuickRow>
                </>
              ),
            }}
          >
            <Search
              onPick={(it) => {
                const e = place([it], me.calendars.map((c) => ({ ...c, visible: true })), tz)[0];
                if (!e) return;
                setAnchor(startOfDay(e.from));
                setDialog({ type: "open", e });
              }}
              tz={tz}
            />
          </SuiteHeader>
        )}
      >
        <main className={cn(MAIN, view === "tasks" ? "under-tabs" : view === "month" ? "under-tabs lg:pb-8" : "pb-4 lg:pb-8")} aria-busy={state === "loading"}>
          <section className={cn(view !== "month" && view !== "tasks" && cardCls, CARD, "flex flex-col")}>
          {state === "error" && (
            <div className="p-3">
              <Notice>
                {t("The events could not be loaded.")}{" "}
                <button type="button" onClick={refresh} className="font-semibold underline">
                  {t("Try again")}
                </button>
              </Notice>
            </div>
          )}
          {view === "tasks" ? (
            <TasksView mine={mine} boss={boss} people={me.people} onMine={!boss || (simple && !wide) ? undefined : setMine} calendars={me.calendars} tz={tz} now={now} version={version} onOpen={(e) => setDialog({ type: "open", e })} onEdit={edit} onChanged={refresh} />
          ) : view === "month" ? (
            <MonthView year={inYears} onYear={setYears} steps={yearSteps} onMonth={(m) => (setYears(false), setAnchor(monthDay(m)))} people={me.people} day={anchor} weekStart={s.week_start} items={placed} calendars={me.calendars} now={now} loading={state === "loading"} onCreate={(d) => (d === startOfDay(now) ? newEvent() : newEvent(parseWall(`${dateText(d)}T${s.work_start}`)))} onOpen={(e) => setDialog({ type: "open", e })} onDay={setAnchor} onToday={today} onChanged={refresh} />
          ) : view === "agenda" ? (
            state === "loading" && !placed.length ? <div className="grid flex-1 place-items-center"><Spinner /></div> : <AgendaView from={from} items={placed} now={now} onOpen={(e) => setDialog({ type: "open", e })} onCreate={() => newEvent()} />
          ) : (
            <TimeGrid
              key={view}
              from={from}
              days={days}
              items={placed}
              now={now}
              workStart={s.work_start}
              onCreate={newEvent}
              onOpen={(e) => setDialog({ type: "open", e })}
              onMove={(m) => (m.e.rrule || (m.e.attendees.length && me.mail) ? setDialog({ type: "move", m }) : void applyMove(m, "this", false))}
              onDay={openDay}
            />
          )}
          </section>
        </main>
      </SuiteShell>

      {dialog?.type === "new" && dialog.prefill.kind === "task" && <TaskModal me={me} prefill={dialog.prefill} onClose={close} onSaved={(r) => saved({ ...r, text: t("Task saved") })} />}
      {dialog?.type === "new" && dialog.prefill.kind !== "task" && <EventModal me={me} prefill={dialog.prefill} onClose={close} onTask={(prefill) => setDialog({ type: "new", prefill })} onSaved={(r) => saved({ ...r, text: t("Event saved") })} />}
      {dialog?.type === "open" && <EventDetails e={dialog.e} people={me.people} calendar={me.calendars.find((c) => c.id === dialog.e.calendar_id)} mail={me.mail} onClose={close} onEdit={() => edit(dialog.e)} onChanged={saved} onUpdate={updated} />}
      {dialog?.type === "scope" && <ScopeDialog title={t("Which events do you want to edit?")} onClose={close} onPick={(scope) => setDialog({ type: "edit", e: dialog.e, scope })} />}
      {dialog?.type === "edit" && dialog.e.kind === "task" && <TaskModal me={me} event={dialog.e} scope={dialog.scope} onClose={close} onSaved={(r) => saved({ ...r, text: t("Task saved") })} />}
      {dialog?.type === "edit" && dialog.e.kind !== "task" && <EventModal me={me} event={dialog.e} scope={dialog.scope} onClose={close} onSaved={(r) => saved({ ...r, text: t("Event saved") })} />}
      {dialog?.type === "move" && <MoveDialog m={dialog.m} mail={me.mail} onClose={close} onMove={(scope, notify) => void applyMove(dialog.m, scope, notify)} />}
      {dialog?.type === "layer" && <LayerModal me={me} calendar={dialog.calendar} onClose={close} setCalendars={setCalendars} />}
      {dialog?.type === "holidays" && <HolidaysModal me={me} onClose={close} setCalendars={setCalendars} />}
      {dialog?.type === "sync" && <SyncModal me={me} onClose={close} setCalendars={setCalendars} setGoogle={(google) => setMe((m) => m && { ...m, google })} />}
      {dialog?.type === "rooms" && <RoomsModal onClose={close} onChange={(resources) => setMe((m) => m && { ...m, resources })} />}
      {dialog?.type === "booking" && <BookingLinksModal me={me} onClose={close} />}
      {reminder}
    </>
  );
}

/** Day, week, month, agenda: all visible at once, like the tabs of the admin. */
function ViewTabs({ views, view, onChange }: { views: readonly (readonly [View, string])[]; view: View; onChange: (v: View) => void }) {
  const t = useT();
  return (
    <div role="group" aria-label={t("View")} className="flex h-10 items-center gap-0.5 rounded-full border border-fg/10 bg-surface p-1">
      {views.map(([v, label]) => (
        <button key={v} type="button" aria-pressed={view === v} onClick={() => onChange(v)} className={cn("h-full whitespace-nowrap px-3 text-[13px] font-medium max-xl:px-2.5", menuLine(view === v))}>
          {label}
        </button>
      ))}
    </div>
  );
}

function Steps({ onStep, onToday }: { onStep: (n: number) => void; onToday: () => void }) {
  const t = useT();
  return (
    <div className="flex h-10 items-center rounded-lg border border-fg/10 bg-surface">
      <IconButton icon="chevronLeft" label={t("Previous")} onClick={() => onStep(-1)} className="rtl:rotate-180" />
      <button type="button" onClick={onToday} className="h-full border-x border-fg/10 px-3 text-sm font-medium hover:bg-fg/[0.03]">
        {t("Today")}
      </button>
      <IconButton icon="chevronRight" label={t("Next")} onClick={() => onStep(1)} className="rtl:rotate-180" />
    </div>
  );
}

/** "December 2026 ▾": opens a small month to pick a date. */
function Period({ view, from, anchor, now, first, years, onYears, onPick, onToday }: { view: View; from: number; anchor: number; now: number; first: number; years: boolean; onYears: () => void; onPick: (d: number) => void; onToday: () => void }) {
  const t = useT();
  const locale = LOCALES[useLang()];
  const wide = useWide();
  const [open, setOpen] = useState(false);
  // The header clips what is longer than a line, so the month is placed on the window.
  const [at, setAt] = useState<{ top: number; insetInlineStart: number }>();
  const ref = useDismiss<HTMLDivElement>(open, () => setOpen(false));
  // A week belongs to the month of its fourth day.
  const shown = view === "week" ? from + 3 * DAY : anchor;
  const label = view === "day" ? fmt(anchor, locale, { day: "numeric", month: "long", year: "numeric" }) : fmt(shown, locale, { month: "long", year: "numeric" });
  return (
    <div ref={ref}>
      <button
        type="button"
        onClick={(e) => {
          if (view === "month") return onYears();
          const r = e.currentTarget.getBoundingClientRect();
          setAt({ top: r.bottom + 8, insetInlineStart: document.documentElement.dir === "rtl" ? window.innerWidth - r.right : r.left });
          setOpen(!open);
        }}
        aria-expanded={open || years}
        className="flex max-w-full items-center gap-2 rounded-lg hover:text-fg/80"
      >
        {view === "day" && !wide ? (
          <span className="flex min-w-0 items-center gap-1.5">
            <span className="first-letter:uppercase">{fmt(anchor, locale, { weekday: "short" })}</span>
            <span className={cn("grid h-7 min-w-7 place-items-center rounded-md px-1 tabular-nums", anchor === startOfDay(now) && "bg-brand text-white")}>{new Date(anchor).getUTCDate()}</span>
            <span className="truncate max-[359px]:hidden">{fmt(anchor, locale, { month: "short" })}</span>
          </span>
        ) : (
          <>
            <span className="truncate first-letter:uppercase max-xl:hidden">{label}</span>
            <span className="truncate first-letter:uppercase xl:hidden">{fmt(shown, locale, view === "day" ? { day: "numeric", month: "short" } : { month: "short", year: "numeric" })}</span>
          </>
        )}
        <I n="chevronDown" className={cn("h-4 w-4 shrink-0 text-fg/45 transition-transform", years && "rotate-180")} />
      </button>
      {open && (
        <div style={at} className="fixed z-40 w-72 rounded-xl border border-fg/10 bg-surface p-3 text-sm font-normal tracking-normal shadow-xl">
          <MiniMonth
            value={anchor}
            now={now}
            first={first}
            onPick={(d) => {
              onPick(d);
              setOpen(false);
            }}
          />
          <button
            type="button"
            onClick={() => {
              onToday();
              setOpen(false);
            }}
            className="mt-2 h-9 w-full rounded-lg font-semibold text-brand-600 hover:bg-fg/[0.05]"
          >
            {t("Today")}
          </button>
        </div>
      )}
    </div>
  );
}

function Search({ onPick, tz }: { onPick: (e: CalItem) => void; tz: string }) {
  const t = useT();
  const lang = useLang();
  const locale = LOCALES[lang];
  const { call } = useSuite();
  const [q, setQ] = useState("");
  const [found, setFound] = useState<CalItem[] | null>(null);
  const ref = useDismiss<HTMLDivElement>(found !== null, () => setFound(null));
  useEffect(() => {
    if (q.trim().length < 2) return setFound(null);
    let alive = true;
    const id = window.setTimeout(() => {
      call<{ items: CalItem[] }>(`calendar/search?q=${encodeURIComponent(q.trim())}`)
        .then((r) => alive && setFound(r.items))
        .catch(() => {});
    }, 250);
    return () => {
      alive = false;
      window.clearTimeout(id);
    };
  }, [q, call]);
  return (
    <div ref={ref} className="relative min-w-0 flex-1 md:max-w-md">
      <I n="search" className="pointer-events-none absolute start-3.5 top-3 h-4 w-4 text-fg/45" />
      <input value={q} onChange={(e) => setQ(e.target.value)} type="search" placeholder={t("Search events, people, places")} aria-label={t("Search events, people, places")} className="h-10 w-full rounded-xl border border-fg/10 bg-surface pe-10 ps-10 text-sm outline-none transition-colors placeholder:text-fg/45 hover:border-fg/20 focus:border-brand focus:ring-2 focus:ring-brand/25" />
      <ClearSearch value={q} onClear={() => setQ("")} lang={lang} className="absolute end-0 top-0 h-10 w-10" />
      {found && (
        <ul className="absolute inset-x-0 top-12 z-40 max-h-96 overflow-y-auto rounded-xl border border-fg/10 bg-surface p-1.5 shadow-xl">
          {!found.length && <li className="px-3 py-3 text-sm text-fg/65">{t("Nothing found")}</li>}
          {found.map((e) => {
            const w = e.all_day ? parseWall(e.start) : toWall(Date.parse(e.start), tz);
            return (
              <li key={e.key}>
                <button
                  type="button"
                  onClick={() => {
                    setFound(null);
                    setQ("");
                    onPick(e);
                  }}
                  className="block w-full rounded-lg px-3 py-2 text-start text-sm hover:bg-fg/[0.06]"
                >
                  <span className="block truncate font-medium">{e.title}</span>
                  <span className="text-xs text-fg/60">
                    {fmt(w, locale, { weekday: "short", day: "numeric", month: "short", year: "numeric" })}
                    {!e.all_day && `, ${hm(w)}`}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function MoveDialog({ m, mail, onClose, onMove }: { m: Move; mail: boolean; onClose: () => void; onMove: (s: Scope, notify: boolean) => void }) {
  const t = useT();
  const locale = LOCALES[useLang()];
  const [notify, setNotify] = useState(true);
  const guests = m.e.attendees.length > 0 && mail;
  return (
    <Modal title={t("Move this event?")} onClose={onClose}>
      <p className="mb-4 text-sm">
        <span className="font-semibold">{eventTitle(m.e, t)}</span>
        <br />
        {fmt(m.from, locale, { weekday: "long", day: "numeric", month: "long" })}, {hm(m.from)} – {hm(m.to)}
      </p>
      {guests && (
        <div className="mb-4">
          <Check checked={notify} onChange={setNotify}>
            {t("Email the change to guests")}
          </Check>
        </div>
      )}
      {m.e.rrule ? (
        <div className="space-y-2">
          {(
            [
              ["this", "Only this one"],
              ["following", "This one and the following"],
              ["all", "All of them"],
            ] as const
          ).map(([s, label]) => (
            <Button key={s} className="w-full" onClick={() => onMove(s, guests && notify)}>
              {t(label)}
            </Button>
          ))}
        </div>
      ) : (
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            {t("Cancel")}
          </Button>
          <Button variant="primary" onClick={() => onMove("this", guests && notify)}>
            {t("Move")}
          </Button>
        </div>
      )}
    </Modal>
  );
}
