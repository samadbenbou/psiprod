import { useEffect, useMemo, useState, type FormEvent } from "react";
import { I } from "../suite/icons";
import { LOCALES, useLang } from "../suite/lang";
import { useSuite } from "../suite/session";
import { Button, Field, Input, Modal, Notice } from "../suite/ui";
import { cn } from "../lib/utils";
import { Check, GuestInput, Group, ReminderList, Select, Swatches, Textarea, errorText } from "./form";
import { RepeatFields, RepeatSelect, useRepeat } from "./Repeat";
import { useT } from "./strings";
import { CalIcon } from "./icons";
import { DAY, HOUR, MINUTE, fmt, hm, parseWall, toWall, wallText, zoneList, zoneName } from "./time";
import type { CalItem, Conflict, EventKind, MailResult, Me, Prefill } from "./types";

export type Scope = "this" | "following" | "all";
const KINDS: [EventKind, string][] = [
  ["event", "Event"],
  ["meeting", "Meeting"],
  ["focus", "Focus time"],
];

const NEW: Partial<Record<EventKind, string>> = { meeting: "New meeting", focus: "Focus time" };

/** New event (from `prefill`) or changes to an existing one (`event`, with the occurrences to change in `scope`). Tasks have their own window, TaskModal. */
export default function EventModal({ me, prefill, event, scope = "all", onClose, onSaved, onTask }: { me: Me; prefill?: Prefill; event?: CalItem; scope?: Scope; onClose: () => void; onSaved: (r: { mail: MailResult }) => void; /** Opens the task window with what is already filled in. */ onTask?: (p: Prefill) => void }) {
  const t = useT();
  const lang = useLang();
  const { call } = useSuite();
  const s = me.settings;
  const initial = useMemo(() => {
    const allDay = event?.all_day ?? !!prefill?.all_day;
    const start = event ? event.start_wall.slice(0, 16) : prefill!.start.slice(0, 16);
    let end = event ? event.end_wall.slice(0, 16) : prefill!.end.slice(0, 16);
    // The form shows the last day included.
    if (allDay && event) end = wallText(parseWall(end) - DAY);
    return { allDay, start, end };
  }, [event, prefill]);

  const [title, setTitle] = useState(event?.title ?? prefill?.title ?? "");
  const [allDay, setAllDay] = useState(initial.allDay);
  const [start, setStart] = useState(initial.start.length === 10 ? `${initial.start}T09:00` : initial.start);
  const [end, setEnd] = useState(initial.end.length === 10 ? `${initial.end}T10:00` : initial.end);
  const [tz, setTz] = useState(event?.timezone ?? prefill?.timezone ?? s.timezone);
  const [kind, setKind] = useState<EventKind>(event?.kind ?? prefill?.kind ?? "event");
  const [guests, setGuests] = useState<string[]>(event ? event.attendees.map((a) => a.email) : prefill?.attendees ?? []);
  const [rooms, setRooms] = useState<number[]>(event?.resources.map((r) => r.id) ?? []);
  const [location, setLocation] = useState(event?.location ?? prefill?.location ?? "");
  const [video, setVideo] = useState(event?.video_url ?? prefill?.video_url ?? "");
  const [description, setDescription] = useState(event?.description ?? prefill?.description ?? "");
  const [calendar, setCalendar] = useState(event?.calendar_id ?? prefill?.calendar_id ?? me.calendars.find((c) => c.is_default)?.id ?? 0);
  const [color, setColor] = useState(event?.color ?? "");
  const [reminders, setReminders] = useState(event?.reminders ?? s.reminders);
  const [busy, setBusy] = useState<boolean | null>(event ? event.busy : null);
  const [secret, setSecret] = useState(!!event?.is_private);
  const [notify, setNotify] = useState(true);
  const startMs = parseWall(start);
  const repeat = useRepeat(event?.rrule ?? prefill?.rrule ?? "", startMs);
  const [more, setMore] = useState(!!event && !!(event.color || event.is_private || event.description));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [conflicts, setConflicts] = useState<Conflict[]>([]);
  const [slots, setSlots] = useState<string[] | null>(null);

  const writable = me.calendars.filter((c) => c.editable || c.id === event?.calendar_id);
  // Focus time has no guests, also after a change of type.
  const invited = kind === "focus" ? [] : guests;
  const effectiveBusy = busy ?? !allDay;
  const repeats = scope !== "this";
  const rrule = repeats ? repeat.text : "";
  const times = { start_time: allDay ? start.slice(0, 10) : start, end_time: allDay ? end.slice(0, 10) : end, timezone: tz, all_day: allDay };
  const validTimes = Number.isFinite(startMs) && Number.isFinite(parseWall(end)) && (allDay ? end.slice(0, 10) >= start.slice(0, 10) : end >= start);

  const changeStart = (v: string) => {
    if (!v) return;
    const next = v.length === 10 ? `${v}T${start.slice(11) || "09:00"}` : v;
    setEnd(wallText(parseWall(next) + Math.max(0, parseWall(end) - startMs)));
    repeat.shift(parseWall(next));
    setStart(next);
  };

  // Conflicts are checked while the form is filled in, never blocking except for rooms.
  const probe = JSON.stringify({ ...times, rrule, attendees: invited, resources: rooms });
  useEffect(() => {
    if (!validTimes || !effectiveBusy) return setConflicts([]);
    let alive = true;
    const id = window.setTimeout(() => {
      call<{ conflicts: Conflict[] }>("calendar/conflicts", { method: "POST", json: { ...JSON.parse(probe), exclude_id: event?.id ?? undefined } })
        .then((r) => alive && setConflicts(r.conflicts))
        .catch(() => {});
    }, 400);
    return () => {
      alive = false;
      window.clearTimeout(id);
    };
  }, [probe, validTimes, effectiveBusy, call, event?.id]);

  const findTime = async () => {
    try {
      const r = await call<{ slots: string[] }>("calendar/suggest", { method: "POST", json: { attendees: guests, resources: rooms, timezone: tz, duration: allDay ? 60 : (parseWall(end) - startMs) / MINUTE || 60, exclude_id: event?.id } });
      setSlots(r.slots);
    } catch (e) {
      setError(errorText(e, t));
    }
  };

  const submit = async (ev: FormEvent) => {
    ev.preventDefault();
    // An address left half typed must not be dropped silently.
    if ((ev.target as HTMLElement).querySelector('[aria-invalid="true"]')) return setError(t("One of the guest addresses is not valid."));
    if (!title.trim()) return setError(t("Add a title."));
    if (!validTimes) return setError(t("The end must be after the start."));
    setSaving(true);
    setError("");
    const json = {
      title, ...times, kind, location, video_url: video, description, color, reminders, is_private: secret, busy: effectiveBusy, attendees: invited, resources: rooms, calendar_id: calendar,
      ...(repeats ? { rrule } : {}), notify: notify && (invited.length > 0 || !!event?.attendees.length),
      ...(event ? { scope: event.recurring ? scope : "all", original_start: event.original_start } : {}),
    };
    try {
      const r = await call<{ mail: MailResult }>(event ? `calendar/events/${event.id}` : "calendar/events", { method: event ? "PATCH" : "POST", json });
      onSaved(r);
    } catch (e) {
      setError(errorText(e, t));
      setSaving(false);
    }
  };

  const pickKind = (k: EventKind) => {
    setKind(k);
    if (!event && k === "meeting" && !video) setVideo(s.video_link || "auto");
  };

  const day = (wall: string) => fmt(parseWall(wall), LOCALES[lang], { weekday: "short", day: "numeric", month: "short" });

  return (
    <Modal
      wide
      title={event ? t("Edit event") : t(NEW[kind] ?? "New event")}
      onClose={() => !saving && onClose()}
      footer={
        <>
          {(invited.length > 0 || !!event?.attendees.length) && (
            <div className="me-auto">
              <Check checked={notify && me.mail} disabled={!me.mail} onChange={setNotify}>
                {me.mail ? (event ? t("Email the change to guests") : t("Email the invitations")) : t("Emails are not set up yet")}
              </Check>
            </div>
          )}
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            {t("Cancel")}
          </Button>
          <Button variant="primary" type="submit" form="cal-event" disabled={saving}>
            {saving ? t("Saving…") : t("Save")}
          </Button>
        </>
      }
    >
      <form id="cal-event" onSubmit={submit} className="space-y-5" noValidate>
        {error && <Notice>{error}</Notice>}
        <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t("Add a title")} aria-label={t("Title")} maxLength={255} autoFocus className="!h-12 !text-base font-semibold" />
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t("Type")}>
          {KINDS.map(([k, label]) => (
            <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => pickKind(k)} className={cn("h-8 rounded-lg border px-3 text-[13px] font-medium", kind === k ? "border-brand bg-brand text-white" : "border-fg/10 text-fg/60 hover:bg-fg/[0.03] hover:text-fg")}>
              {t(label)}
            </button>
          ))}
          {!event && onTask && (
            <button type="button" onClick={() => onTask({ kind: "task", title, description, start: allDay ? start.slice(0, 10) : start, end: allDay ? end.slice(0, 10) : end, all_day: allDay })} className="flex h-8 items-center gap-1.5 rounded-lg border border-fg/10 px-3 text-[13px] font-medium text-fg/60 hover:bg-fg/[0.03] hover:text-fg">
              <CalIcon n="tasks" className="h-3.5 w-3.5" />
              {t("Task")}
            </button>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("Start")}>
            <Input type={allDay ? "date" : "datetime-local"} value={allDay ? start.slice(0, 10) : start} onChange={(e) => changeStart(e.target.value)} required />
          </Field>
          <Field label={allDay ? t("Last day") : t("End")} error={validTimes ? undefined : t("The end must be after the start.")}>
            <Input type={allDay ? "date" : "datetime-local"} value={allDay ? end.slice(0, 10) : end} min={allDay ? start.slice(0, 10) : start} onChange={(e) => e.target.value && setEnd(allDay ? `${e.target.value}T${end.slice(11)}` : e.target.value)} required />
          </Field>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-1 sm:col-span-2">
            <Check
              checked={allDay}
              onChange={(v) => {
                setAllDay(v);
                if (!v && start === end) setEnd(wallText(startMs + HOUR));
                if (!v && start.endsWith("T00:00")) {
                  setStart(`${start.slice(0, 10)}T${s.work_start}`);
                  setEnd(wallText(parseWall(`${start.slice(0, 10)}T${s.work_start}`) + s.default_duration * MINUTE));
                }
              }}
            >
              {t("All day")}
            </Check>
            {!allDay && (
              <button type="button" onClick={() => void findTime()} className="flex h-8 items-center gap-1.5 text-sm font-semibold text-brand-600 hover:underline">
                <I n="clock" className="h-4 w-4" />
                {t("Find a time")}
              </button>
            )}
          </div>
          {slots && (
            <div className="flex flex-wrap gap-2 sm:col-span-2">
              {slots.length === 0 && <p className="text-sm text-fg/65">{t("Nobody is free at the same time in the next two weeks.")}</p>}
              {slots.map((x) => (
                <button
                  key={x}
                  type="button"
                  onClick={() => {
                    changeStart(x.slice(0, 16));
                    setSlots(null);
                  }}
                  className="h-9 rounded-lg border border-fg/10 px-3 text-sm hover:border-brand hover:bg-brand/10"
                >
                  {day(x)}, {x.slice(11, 16)}
                </button>
              ))}
            </div>
          )}
          {!allDay && (
            <Field label={t("Time zone")}>
              <Select value={tz} onChange={(e) => setTz(e.target.value)}>
                {zoneList(tz).map((z) => (
                  <option key={z} value={z}>
                    {z === "Africa/Casablanca" ? "Casablanca" : z.replace(/_/g, " ")}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          {repeats && (
            <Field label={t("Repeat")}>
              <RepeatSelect repeat={repeat} />
            </Field>
          )}
        </div>
        {repeats && repeat.rule && <RepeatFields rule={repeat.rule} start={startMs} onChange={repeat.setRule} />}

        {conflicts.length > 0 && (
          <div className="rounded-xl bg-amber-500/10 px-3 py-2.5 text-sm" role="status">
            <p className="flex items-center gap-2 font-semibold">
              <I n="alert" className="h-4 w-4" />
              {t("Already taken at this time")}
            </p>
            <ul className="mt-1 space-y-0.5 ps-6 text-fg/80">
              {conflicts.slice(0, 5).map((c, i) => (
                <li key={i}>
                  {c.who}
                  {c.title && ` · ${c.title}`} · {fmt(toWall(Date.parse(c.start), tz), LOCALES[lang], { day: "numeric", month: "short" })} {hm(toWall(Date.parse(c.start), tz))} – {hm(toWall(Date.parse(c.end), tz))}
                </li>
              ))}
            </ul>
          </div>
        )}

        {kind !== "focus" && (
          <Group label={t("Guests")}>
            <GuestInput value={guests} onChange={setGuests} people={me.people.filter((p) => p.id !== me.user.id)} />
          </Group>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("Location")}>
            <Input value={location} onChange={(e) => setLocation(e.target.value)} maxLength={500} />
          </Field>
          <Group label={t("Video call")}>
            <div className="flex gap-2">
              <Input value={video === "auto" ? t("A PSIPROD Meet link is created when you save") : video === "meet" ? t("A Google Meet link is created when you save") : video} readOnly={video === "auto" || video === "meet"} onChange={(e) => setVideo(e.target.value)} placeholder="https://" aria-label={t("Video call link")} dir={video === "auto" || video === "meet" ? undefined : "ltr"} />
              <Button onClick={() => setVideo(video ? "" : s.video_link || "auto")}>{video ? t("Remove") : t("Add link")}</Button>
            </div>
            {me.google.connected && (video === "auto" || video === "meet") && (
              <button type="button" onClick={() => setVideo(video === "auto" ? "meet" : "auto")} className="mt-1.5 text-xs font-medium text-brand-600 hover:underline">
                {t(video === "auto" ? "Use Google Meet instead" : "Use PSIPROD Meet instead")}
              </button>
            )}
          </Group>
        </div>
        {me.resources.length > 0 && (
          <Group label={t("Rooms and equipment")}>
            <div className="flex flex-wrap gap-x-6">
              {me.resources.map((r) => (
                <Check key={r.id} checked={rooms.includes(r.id)} onChange={(v) => setRooms(v ? [...rooms, r.id] : rooms.filter((x) => x !== r.id))}>
                  {r.name}
                  {r.capacity > 0 && <span className="text-fg/60"> ({r.capacity})</span>}
                </Check>
              ))}
            </div>
          </Group>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("Calendar")}>
            <Select value={calendar} onChange={(e) => setCalendar(Number(e.target.value))} disabled={!!event && scope !== "all" && event.recurring}>
              {writable.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.kind === "team" || c.is_default ? t(c.name) : c.name}
                </option>
              ))}
            </Select>
          </Field>
          <Group label={t("Reminders")}>
            <ReminderList value={reminders} onChange={setReminders} />
          </Group>
        </div>
        {!more ? (
          <button type="button" onClick={() => setMore(true)} className="flex items-center gap-1.5 text-sm font-semibold text-brand-600">
            <I n="chevronDown" className="h-4 w-4" />
            {t("Notes, colour and privacy")}
          </button>
        ) : (
          <>
            <Field label={t("Notes")}>
              <Textarea value={description} onChange={(e) => setDescription(e.target.value)} maxLength={8000} rows={3} />
            </Field>
            <Group label={t("Colour")}>
              <Swatches value={color} onChange={setColor} allowNone />
            </Group>
            <div className="flex flex-wrap gap-x-6">
              <Check checked={effectiveBusy} onChange={setBusy}>
                {t("Show me as busy")}
              </Check>
              <Check checked={secret} onChange={setSecret}>
                {t("Private: others only see “Busy”")}
              </Check>
            </div>
          </>
        )}
        {!event && (kind === "event" || kind === "meeting") && <p className="text-xs text-fg/60">{secret ? t("Your team is not notified of private events.") : t("Your team will be notified.")}</p>}
        {event?.recurring && scope !== "all" && <p className="text-xs text-fg/60">{scope === "this" ? t("Only this occurrence changes.") : t("This and the following occurrences change.")}</p>}
        {!allDay && tz !== s.timezone && validTimes && <p className="text-xs text-fg/60">{t("Times are in {zone}.", { zone: zoneName(tz) })}</p>}
      </form>
    </Modal>
  );
}
