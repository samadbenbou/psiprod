import { useState, type FormEvent } from "react";
import { cn } from "../lib/utils";
import { I } from "../suite/icons";
import { useSuite } from "../suite/session";
import { Button, Field, Input, Modal, Notice } from "../suite/ui";
import { ChecklistInput, newStep } from "./Checklist";
import type { Scope } from "./EventModal";
import { Check, Group, ReminderList, Select, Swatches, Textarea, errorText } from "./form";
import { PeoplePicker } from "./People";
import { RepeatFields, RepeatSelect, useRepeat } from "./Repeat";
import { useT } from "./strings";
import { DAY, MINUTE, dateText, parseWall, startOfDay, toWall, wallText, zoneName } from "./time";
import type { CalItem, MailResult, Me, Prefill } from "./types";

/** Window of a task: what to do, when, the checklist and who is told. New (from `prefill`) or changed (`event`). */
export default function TaskModal({ me, prefill, event, scope = "all", onClose, onSaved }: { me: Me; prefill?: Prefill; event?: CalItem; scope?: Scope; onClose: () => void; onSaved: (r: { mail: MailResult }) => void }) {
  const t = useT();
  const { call } = useSuite();
  const s = me.settings;
  const tz = event?.timezone ?? prefill?.timezone ?? s.timezone;
  const [initial] = useState(() => {
    const allDay = event?.all_day ?? !!prefill?.all_day;
    const from = parseWall(event ? event.start_wall : prefill!.start);
    const to = parseWall(event ? event.end_wall : prefill!.end);
    // The last day of an event is saved excluded; the prefill has it included.
    return { allDay, begin: dateText(from), due: dateText(allDay ? (event ? to - DAY : to) : from), time: allDay ? "" : wallText(from).slice(11), length: allDay ? 30 * MINUTE : Math.max(0, to - from) };
  });
  const [title, setTitle] = useState(event?.title ?? prefill?.title ?? "");
  const [due, setDue] = useState(initial.due);
  const [begin, setBegin] = useState(initial.begin);
  const [time, setTime] = useState(initial.time);
  const [steps, setSteps] = useState(() => (event?.checklist?.length ? event.checklist.map(newStep) : [newStep()]));
  const [team, setTeam] = useState(event ? !!event.team : !!prefill?.team && !!me.user.boss);
  const [people, setPeople] = useState(() => (event?.people ?? []).filter((id) => me.people.some((p) => p.id === id)));
  const [description, setDescription] = useState(event?.description ?? prefill?.description ?? "");
  const [calendar, setCalendar] = useState(event?.calendar_id ?? prefill?.calendar_id ?? me.calendars.find((c) => c.is_default)?.id ?? 0);
  const [color, setColor] = useState(event?.color ?? "");
  const [reminders, setReminders] = useState(event?.reminders ?? s.reminders);
  const [secret, setSecret] = useState(!!event?.is_private);
  const [more, setMore] = useState(!!event && (!!event.color || !!event.is_private || !!event.rrule || initial.begin !== initial.due));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const first = time ? parseWall(`${due}T${time}`) : parseWall(begin);
  const repeat = useRepeat(event?.rrule ?? prefill?.rrule ?? "", first);
  const listed = steps.filter((x) => x.text.trim());
  // A checklist is ticked once: such a task does not repeat.
  const repeats = scope !== "this" && !listed.length;
  const shared = team && !secret;
  // A step can only be given to someone who sees the task.
  const doers = people.length ? me.people.filter((p) => people.includes(p.id)) : me.people;
  const today = startOfDay(toWall(Date.now(), s.timezone));

  const changeDue = (v: string) => {
    if (!v) return;
    // The first day follows, unless the task was spread over several days and still fits.
    const next = begin === due || begin > v ? v : begin;
    repeat.shift(time ? parseWall(`${v}T${time}`) : parseWall(next));
    setBegin(next);
    setDue(v);
  };

  const submit = async (ev: FormEvent) => {
    ev.preventDefault();
    if (!title.trim()) return setError(t("Add a title."));
    setSaving(true);
    setError("");
    const json = {
      title, kind: "task", timezone: tz, all_day: !time, description, color, reminders, is_private: secret, calendar_id: calendar, team: shared, people: shared ? people : [],
      start_time: time ? `${due}T${time}` : begin, end_time: time ? wallText(first + initial.length) : due,
      checklist: listed.map(({ id, text, assignee_id }) => ({ id, text, assignee_id: shared && doers.some((p) => p.id === assignee_id) ? assignee_id : null })),
      // What an event that became a task may still have.
      ...(event && event.kind !== "task" ? { location: "", video_url: "", attendees: [], resources: [] } : {}),
      ...(event ? { scope: event.recurring ? scope : "all", original_start: event.original_start } : { busy: false, ...(prefill?.source_message_id ? { source: "mail", source_message_id: prefill.source_message_id } : {}) }),
      ...(scope !== "this" ? { rrule: repeats ? repeat.text : "" } : {}),
    };
    try {
      onSaved(await call<{ mail: MailResult }>(event ? `calendar/events/${event.id}` : "calendar/events", { method: event ? "PATCH" : "POST", json }));
    } catch (e) {
      setError(errorText(e, t));
      setSaving(false);
    }
  };

  const days: [string, number][] = [
    ["Today", today],
    ["Tomorrow", today + DAY],
    ["In a week", today + 7 * DAY],
  ];

  return (
    <Modal
      title={event ? t("Edit task") : t("New task")}
      onClose={() => !saving && onClose()}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            {t("Cancel")}
          </Button>
          <Button variant="primary" type="submit" form="cal-task" disabled={saving}>
            {saving ? t("Saving…") : t(event ? "Save" : "Add task")}
          </Button>
        </>
      }
    >
      <form id="cal-task" onSubmit={submit} className="space-y-5" noValidate>
        {error && <Notice>{error}</Notice>}
        <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t("Add a title")} aria-label={t("Title")} maxLength={255} autoFocus className="!h-12 !text-base font-semibold" />

        {me.user.boss && (
          <Group label={t("Who is it for?")}>
            <div role="group" aria-label={t("Who is it for?")} className="grid grid-cols-2 gap-1 rounded-xl bg-fg/[0.06] p-1">
              {[false, true].map((v) => (
                <button key={String(v)} type="button" aria-pressed={shared === v} onClick={() => (setTeam(v), v && setSecret(false))} className={cn("flex h-10 items-center justify-center gap-2 rounded-lg text-sm font-semibold", shared === v ? "bg-surface text-fg shadow-sm dark:bg-fg/[0.14]" : "text-fg/65 hover:text-fg")}>
                  <I n={v ? "users" : "user"} className={cn("h-4 w-4", shared === v && "text-brand-600")} />
                  {t(v ? "For the team" : "Just for me")}
                </button>
              ))}
            </div>
            {shared && (
              <div className="mt-3">
                <PeoplePicker people={me.people} value={people} onChange={setPeople} />
              </div>
            )}
            <p className="mt-2 text-xs text-fg/60">{t(!shared ? "Just for you: the team is not notified." : people.length ? "Only the chosen people see it. They are notified." : "Everyone sees it, is notified and can tick the steps.")}</p>
          </Group>
        )}

        {!me.user.boss && !secret && <p className="text-xs text-fg/60">{t("Administrators see your tasks too.")}</p>}

        <Group label={t("Due date")}>
          <div className="flex gap-2">
            <Input type="date" value={due} onChange={(e) => changeDue(e.target.value)} aria-label={t("Due date")} required className="!w-auto min-w-0 flex-1" />
            <Input type="time" value={time} onChange={(e) => setTime(e.target.value)} aria-label={t("Time (optional)")} title={t("Time (optional)")} className={cn("!w-32", !time && "text-fg/55")} />
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            {days.map(([label, d]) => (
              <button key={label} type="button" aria-pressed={due === dateText(d)} onClick={() => changeDue(dateText(d))} className={cn("h-8 rounded-lg border px-3 text-[13px] font-medium", due === dateText(d) ? "border-brand bg-brand/10 text-brand-600" : "border-fg/10 text-fg/60 hover:bg-fg/[0.03] hover:text-fg")}>
                {t(label)}
              </button>
            ))}
          </div>
          {time && tz !== s.timezone && <p className="mt-1.5 text-xs text-fg/60">{t("Times are in {zone}.", { zone: zoneName(tz) })}</p>}
        </Group>

        <Group label={listed.length ? `${t("Checklist")} (${listed.length})` : t("Checklist")}>
          <ChecklistInput value={steps} onChange={setSteps} people={shared && doers.length > 1 ? doers : null} />
        </Group>

        <Field label={t("Notes")}>
          <Textarea value={description} onChange={(e) => setDescription(e.target.value)} maxLength={8000} rows={2} />
        </Field>

        {!more ? (
          <button type="button" onClick={() => setMore(true)} className="flex items-center gap-1.5 text-sm font-semibold text-brand-600">
            <I n="chevronDown" className="h-4 w-4" />
            {t("Reminders, repetition and more")}
          </button>
        ) : (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              {!time && (
                <Field label={t("Start")}>
                  <Input
                    type="date"
                    value={begin}
                    max={due}
                    onChange={(e) => {
                      const v = e.target.value;
                      if (!v) return;
                      repeat.shift(parseWall(v));
                      setBegin(v);
                      if (v > due) setDue(v);
                    }}
                  />
                </Field>
              )}
              {scope !== "this" && (
                <Field label={t("Repeat")} hint={repeats ? undefined : t("A task with a checklist does not repeat.")}>
                  {repeats ? <RepeatSelect repeat={repeat} /> : <Input disabled value={t("Does not repeat")} />}
                </Field>
              )}
              <Field label={t("Calendar")}>
                <Select value={calendar} onChange={(e) => setCalendar(Number(e.target.value))} disabled={!!event && scope !== "all" && event.recurring}>
                  {me.calendars
                    .filter((c) => c.editable || c.id === event?.calendar_id)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.kind === "team" || c.is_default ? t(c.name) : c.name}
                      </option>
                    ))}
                </Select>
              </Field>
            </div>
            {repeats && repeat.rule && <RepeatFields rule={repeat.rule} start={first} onChange={repeat.setRule} />}
            <Group label={t("Reminders")}>
              <ReminderList value={reminders} onChange={setReminders} />
            </Group>
            <Group label={t("Colour")}>
              <Swatches value={color} onChange={setColor} allowNone />
            </Group>
            {!shared && (
              <Check checked={secret} onChange={setSecret}>
                {t("Private: others only see “Busy”")}
              </Check>
            )}
          </>
        )}
        {event?.recurring && scope !== "all" && <p className="text-xs text-fg/60">{scope === "this" ? t("Only this occurrence changes.") : t("This and the following occurrences change.")}</p>}
      </form>
    </Modal>
  );
}
