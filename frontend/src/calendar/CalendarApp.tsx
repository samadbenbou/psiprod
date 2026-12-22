import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useSearchParams } from "react-router";
import { cn } from "../lib/utils";
import { I } from "../suite/icons";
import { LOCALES, useLang } from "../suite/lang";
import { SuiteGate, useSuite } from "../suite/session";
import { QuickRow, SuiteHeader, SuiteShell, SuiteSidebar } from "../suite/SuiteShell";
import { Button, IconButton, Modal, Notice, Spinner, useDismiss } from "../suite/ui";
import { AGENDA_DAYS, AgendaView } from "./AgendaView";
import { BookingLinksModal } from "./BookingLinks";
import { CalendarSettingsModal, HolidaysModal, LayerModal, RoomsModal, SyncModal } from "./dialogs";
import { EventDetails, ScopeDialog } from "./EventDetails";
import EventModal, { type Scope } from "./EventModal";
import { Check, Textarea, errorText } from "./form";
import { place, type Placed } from "./layout";
import { MiniMonth } from "./MiniMonth";
import { MonthView } from "./MonthView";
import { readRule, shiftRule, writeRule } from "./recurrence";
import { SidebarContent, SyncCard } from "./Sidebar";
import { useT } from "./strings";
import { TimeGrid, eventTitle, type Move } from "./TimeGrid";
import { DAY, MINUTE, addMonths, dateText, fmt, fromWall, hm, parseWall, startOfDay, startOfMonth, startOfWeek, toWall, wallText } from "./time";
import type { CalItem, CalSettings, Calendar, MailResult, Me, Prefill, View } from "./types";
import { useReminders } from "./useReminders";

const VIEWS: [View, string, string][] = [
  ["day", "Day", "d"],
  ["week", "Week", "w"],
  ["month", "Month", "m"],
  ["agenda", "Agenda", "a"],
];

export type Dialog =
  | { type: "new"; prefill: Prefill }
  | { type: "open"; e: Placed }
  | { type: "scope"; e: Placed }
  | { type: "edit"; e: Placed; scope: Scope }
  | { type: "move"; m: Move }
  | { type: "layer"; calendar?: Calendar }
  | { type: "holidays" | "sync" | "booking" | "rooms" | "settings" | "ai" }
  | null;

export default function CalendarApp() {
  return (
    <SuiteGate app="calendar">
      <Loader />
    </SuiteGate>
  );
}

function Loader() {
  const t = useT();
  const { call } = useSuite();
  const [me, setMe] = useState<Me | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(() => {
    setFailed(false);
    call<Me>("calendar/me").then(setMe, () => setFailed(true));
  }, [call]);
  useEffect(load, [load]);
  if (me) return <Workspace me={me} setMe={setMe} />;
  return (
    <div className="grid min-h-dvh place-items-center bg-canvas text-fg">
      {failed ? (
        <div className="text-center">
          <p className="mb-3">{t("The calendar could not be loaded.")}</p>
          <Button onClick={load}>{t("Try again")}</Button>
        </div>
      ) : (
        <Spinner />
      )}
    </div>
  );
}

function periodOf(view: View, anchor: number, first: number): [number, number] {
  if (view === "day") return [startOfDay(anchor), 1];
  if (view === "week") return [startOfWeek(anchor, first), 7];
  if (view === "agenda") return [startOfDay(anchor), AGENDA_DAYS];
  return [startOfWeek(startOfMonth(anchor), first), 42];
}

function Workspace({ me, setMe }: { me: Me; setMe: (f: (m: Me | null) => Me | null) => void }) {
  const t = useT();
  const lang = useLang();
  const locale = LOCALES[lang];
  const { call, toast, user } = useSuite();
  const s = me.settings;
  const tz = s.timezone;
  const [params, setParams] = useSearchParams();
  const [now, setNow] = useState(() => toWall(Date.now(), tz));
  const [view, setViewState] = useState<View>(() => {
    const v = params.get("view") as View;
    return VIEWS.some(([x]) => x === v) ? v : window.innerWidth < 640 && s.default_view === "week" ? "day" : s.default_view;
  });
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
      return n;
    }, { replace: true });
  }, [view, anchor, setParams]);

  const [from, days] = periodOf(view, anchor, s.week_start);
  const loaded = useRef("");
  useEffect(() => {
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
  }, [from, days, tz, version, lang, call]);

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

  const setView = (v: View) => setViewState(v);
  const step = (n: number) => setAnchor((a) => (view === "month" ? addMonths(startOfMonth(a), n) : a + n * DAY * (view === "day" ? 1 : view === "week" ? 7 : AGENDA_DAYS)));
  const today = () => setAnchor(startOfDay(toWall(Date.now(), tz)));
  const openDay = (d: number) => {
    setAnchor(d);
    setView("day");
  };

  const newEvent = (a?: number, b?: number, allDay = false) => {
    let start = a;
    if (start === undefined) {
      // Next half hour today, or the start of the working day of the period shown.
      const next = Math.ceil(now / (30 * MINUTE)) * 30 * MINUTE;
      const inPeriod = now >= from && now < from + days * DAY;
      start = inPeriod ? next : parseWall(`${dateText(view === "month" ? startOfMonth(anchor) : from)}T${s.work_start}`);
    }
    const end = b === undefined || b === start ? start + s.default_duration * MINUTE : b;
    // For whole days the form shows the last day included.
    setDialog({ type: "new", prefill: { start: wallText(start), end: wallText(allDay ? end - DAY : end), all_day: allDay } });
  };

  const saved = (r?: { mail?: MailResult; text?: string }) => {
    setDialog(null);
    refresh();
    const m = r?.mail;
    if (m?.failed) toast(t("Saved, but {n} email(s) could not be sent.", { n: m.failed }), "err");
    else if (m?.sent) toast(t("Saved. {n} email(s) sent.", { n: m.sent }));
    else if (r?.text) toast(r.text);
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
    const v = VIEWS.find((x) => x[2] === k);
    if (v) setView(v[0]);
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

  const viewSelect = (cls: string) => (
    <select aria-label={t("View")} value={view} onChange={(e) => setView(e.target.value as View)} className={cn("h-9 cursor-pointer rounded-full border border-fg/[0.12] bg-canvas px-3 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-brand", cls)}>
      {VIEWS.map(([v, label]) => (
        <option key={v} value={v}>
          {t(label)}
        </option>
      ))}
    </select>
  );

  return (
    <>
      <SuiteShell
        sidebar={(shut) => (
          <SuiteSidebar
            view="calendar"
            cta={{
              label: t("Add event"),
              icon: "plus",
              onClick: () => {
                shut();
                newEvent();
              },
            }}
            footer={<SyncCard onClick={() => (shut(), setDialog({ type: "sync" }))} />}
          >
            <SidebarContent me={me} email={user.email} setCalendars={setCalendars} open={(d) => (shut(), setDialog(d))} />
          </SuiteSidebar>
        )}
        header={(openMenu) => (
          <SuiteHeader
            onMenu={openMenu}
            title={<Period view={view} from={from} anchor={anchor} now={now} first={s.week_start} onPick={setAnchor} onStep={step} onToday={today} />}
            actions={viewSelect("hidden md:block")}
            onAskAi={me.ai ? () => setDialog({ type: "ai" }) : undefined}
            settings={{
              onAllSettings: () => setDialog({ type: "settings" }),
              onConnect: () => setDialog({ type: "sync" }),
              onAi: () => window.location.assign("/mail/settings/ai"),
              children: (
                <QuickRow icon="calendar" label={t("Week starts on")}>
                  <select aria-label={t("Week starts on")} value={s.week_start} onChange={(e) => void saveSettings({ week_start: Number(e.target.value) as 0 | 1 | 6 })} className="h-8 cursor-pointer rounded-lg bg-raised px-1 text-sm font-medium text-brand-600 outline-none">
                    {[1, 0, 6].map((d) => (
                      <option key={d} value={d}>
                        {fmt(Date.UTC(2023, 0, 1 + d), locale, { weekday: "long" })}
                      </option>
                    ))}
                  </select>
                </QuickRow>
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
            {viewSelect("ms-2 md:hidden")}
          </SuiteHeader>
        )}
      >
        <main className="relative flex min-h-0 flex-1 flex-col border-t border-fg/[0.08] overflow-hidden bg-surface md:me-3 md:mb-3 md:rounded-2xl md:border" aria-busy={state === "loading"}>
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
          {state === "loading" && <span className="absolute inset-x-0 top-0 z-20 h-0.5 animate-pulse bg-brand" />}
          {view === "month" ? (
            <MonthView anchor={anchor} weekStart={s.week_start} items={placed} now={now} onCreate={(d) => newEvent(parseWall(`${dateText(d)}T${s.work_start}`))} onOpen={(e) => setDialog({ type: "open", e })} onDay={openDay} />
          ) : view === "agenda" ? (
            state === "loading" && !placed.length ? null : <AgendaView from={from} items={placed} now={now} onOpen={(e) => setDialog({ type: "open", e })} onCreate={() => newEvent()} />
          ) : (
            <TimeGrid
              key={view}
              from={from}
              days={days}
              items={placed}
              now={now}
              tz={tz}
              workStart={s.work_start}
              onCreate={newEvent}
              onOpen={(e) => setDialog({ type: "open", e })}
              onMove={(m) => (m.e.rrule || (m.e.attendees.length && me.mail) ? setDialog({ type: "move", m }) : void applyMove(m, "this", false))}
              onDay={openDay}
            />
          )}
        </main>
      </SuiteShell>

      {dialog?.type === "new" && <EventModal me={me} prefill={dialog.prefill} onClose={close} onSaved={(r) => saved({ ...r, text: t("Event saved") })} />}
      {dialog?.type === "open" && <EventDetails e={dialog.e} calendar={me.calendars.find((c) => c.id === dialog.e.calendar_id)} mail={me.mail} onClose={close} onEdit={() => edit(dialog.e)} onChanged={saved} />}
      {dialog?.type === "scope" && <ScopeDialog title={t("Which events do you want to edit?")} onClose={close} onPick={(scope) => setDialog({ type: "edit", e: dialog.e, scope })} />}
      {dialog?.type === "edit" && <EventModal me={me} event={dialog.e} scope={dialog.scope} onClose={close} onSaved={(r) => saved({ ...r, text: t("Event saved") })} />}
      {dialog?.type === "move" && <MoveDialog m={dialog.m} mail={me.mail} onClose={close} onMove={(scope, notify) => void applyMove(dialog.m, scope, notify)} />}
      {dialog?.type === "ai" && <AiModal onClose={close} onDone={(prefill) => setDialog({ type: "new", prefill })} />}
      {dialog?.type === "layer" && <LayerModal me={me} calendar={dialog.calendar} onClose={close} setCalendars={setCalendars} />}
      {dialog?.type === "holidays" && <HolidaysModal me={me} onClose={close} setCalendars={setCalendars} />}
      {dialog?.type === "sync" && <SyncModal me={me} onClose={close} setCalendars={setCalendars} />}
      {dialog?.type === "settings" && <CalendarSettingsModal me={me} onClose={close} save={saveSettings} onRooms={() => setDialog({ type: "rooms" })} />}
      {dialog?.type === "rooms" && <RoomsModal onClose={close} onChange={(resources) => setMe((m) => m && { ...m, resources })} />}
      {dialog?.type === "booking" && <BookingLinksModal me={me} onClose={close} />}
      {reminder}
    </>
  );
}

/** "December 2026 ▾ ‹ › Today" */
function Period({ view, from, anchor, now, first, onPick, onStep, onToday }: { view: View; from: number; anchor: number; now: number; first: number; onPick: (d: number) => void; onStep: (n: number) => void; onToday: () => void }) {
  const t = useT();
  const locale = LOCALES[useLang()];
  const [open, setOpen] = useState(false);
  const ref = useDismiss<HTMLDivElement>(open, () => setOpen(false));
  // A week belongs to the month of its fourth day.
  const shown = view === "week" ? from + 3 * DAY : anchor;
  const label = view === "day" ? fmt(anchor, locale, { day: "numeric", month: "long", year: "numeric" }) : fmt(shown, locale, { month: "long", year: "numeric" });
  return (
    <div className="flex items-center gap-0.5" ref={ref}>
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex h-9 min-w-0 items-center gap-1.5 rounded-lg px-1.5 text-base font-semibold hover:bg-fg/[0.06] sm:text-lg">
        <span className="truncate first-letter:uppercase max-sm:hidden">{label}</span>
        <span className="truncate first-letter:uppercase sm:hidden">{fmt(shown, locale, view === "day" ? { day: "numeric", month: "short" } : { month: "short", year: "2-digit" })}</span>
        <I n="chevronDown" className="h-4 w-4 shrink-0" />
      </button>
      <IconButton icon="chevronLeft" label={t("Previous")} onClick={() => onStep(-1)} className="rtl:rotate-180" />
      <IconButton icon="chevronRight" label={t("Next")} onClick={() => onStep(1)} className="rtl:rotate-180" />
      <button type="button" onClick={onToday} className="ms-1 h-8 rounded-lg border border-fg/[0.14] px-3 text-sm font-medium hover:bg-fg/[0.06] max-sm:hidden">
        {t("Today")}
      </button>
      {open && (
        <div className="fixed start-3 top-[60px] z-40 w-72 rounded-2xl border border-fg/[0.12] bg-raised p-3 text-sm font-normal shadow-2xl md:start-[17rem]">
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
  const locale = LOCALES[useLang()];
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
      <I n="search" className="pointer-events-none absolute start-3 top-2.5 h-4 w-4 text-fg/60" />
      <input value={q} onChange={(e) => setQ(e.target.value)} type="search" placeholder={t("Search events, people, places")} aria-label={t("Search events, people, places")} className="h-9 w-full rounded-full border border-fg/[0.12] bg-surface pe-3 ps-9 text-sm outline-none placeholder:text-fg/55 focus:border-brand focus:ring-2 focus:ring-brand/25" />
      {found && (
        <ul className="absolute inset-x-0 top-11 z-40 max-h-96 overflow-y-auto rounded-2xl border border-fg/[0.12] bg-raised p-1.5 shadow-2xl">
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

function AiModal({ onClose, onDone }: { onClose: () => void; onDone: (p: Prefill) => void }) {
  const t = useT();
  const { call } = useSuite();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const go = async (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    setBusy(true);
    setError("");
    try {
      onDone((await call<{ event: Prefill }>("calendar/ai", { method: "POST", json: { text } })).event);
    } catch (x) {
      setError(errorText(x, t));
      setBusy(false);
    }
  };
  return (
    <Modal title={t("Ask AI")} onClose={onClose}>
      <form onSubmit={go} className="space-y-4">
        <p className="text-sm text-fg/75">{t("Describe the event in your own words. You check it before it is saved.")}</p>
        {error && <Notice>{error}</Notice>}
        <Textarea autoFocus value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} rows={3} aria-label={t("Describe the event")} placeholder={t("Lunch with Sara tomorrow at 1 pm at Rick's Café")} />
        <div className="flex justify-end">
          <Button type="submit" variant="primary" disabled={busy || !text.trim()}>
            <I n="sparkles" />
            {busy ? t("One moment…") : t("Prepare the event")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
