import { useState } from "react";
import { ApiError } from "../lib/api";
import { useSuite } from "../suite/session";
import { Button, Field, Input, Modal, Notice, Toggle } from "../suite/ui";
import type { FoundDate } from "./dates";
import { EMAIL_RE, splitList } from "./format";
import { useT } from "./strings";
import type { EmailFull } from "./types";

const plusHour = (date: string, time: string) => {
  const [h, m] = time.split(":").map(Number);
  // Stays on the same day: an event found in a message never needs to cross midnight by itself.
  return h >= 23 ? { date, time: "23:59" } : { date, time: `${String(h + 1).padStart(2, "0")}:${String(m).padStart(2, "0")}` };
};

/** "Add to calendar" for a date found in a message, filled in from the message. Nobody is e-mailed from here. */
export function EventModal({ email, found, onClose }: { email: EmailFull; found: FoundDate; onClose: () => void }) {
  const t = useT();
  const { call, toast, user } = useSuite();
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || "Africa/Casablanca";
  const end = found.time ? (found.endTime ? { date: found.date, time: found.endTime } : plusHour(found.date, found.time)) : { date: found.date, time: "10:00" };
  const [title, setTitle] = useState((email.subject || "").replace(/^(\s*(re|fwd?|tr|rép)\s*:\s*)+/i, ""));
  const [allDay, setAllDay] = useState(!found.time);
  const [from, setFrom] = useState({ date: found.date, time: found.time || "09:00" });
  const [to, setTo] = useState(end);
  const [people, setPeople] = useState(
    [...new Set([email.from_address, ...splitList(email.to_addresses), ...splitList(email.cc_addresses)].map((a) => a.toLowerCase()))].filter((a) => EMAIL_RE.test(a) && a !== user.email).join(", "),
  );
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const starts = `${from.date}T${allDay ? "00:00" : from.time}:00`;
  const ends = `${to.date}T${allDay ? "23:59" : to.time}:00`;
  const attendees = splitList(people);
  const valid = title.trim() && from.date && to.date && (allDay || (from.time && to.time)) && ends > starts && attendees.every((a) => EMAIL_RE.test(a));

  const save = async () => {
    setBusy(true);
    setError("");
    const event = { title: title.trim(), description: notes.trim(), start_time: starts, end_time: ends, timezone: zone, all_day: allDay };
    try {
      try {
        await call("calendar/events", { method: "POST", json: { ...event, attendees, source: "mail", source_message_id: email.id } });
      } catch (e) {
        // Before the calendar app is deployed, the event is kept in the webmail's own calendar table.
        if (!(e instanceof ApiError && e.status === 404)) throw e;
        await call("mail/calendar", { method: "POST", json: { ...event, description: [notes.trim(), attendees.length ? `${t("Participants")}: ${attendees.join(", ")}` : ""].filter(Boolean).join("\n\n") } });
      }
      toast(t("Added to your calendar"));
      onClose();
    } catch {
      setError(t("The event could not be saved. Please try again."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title={t("Add to calendar")}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>{t("Cancel")}</Button>
          <Button variant="primary" disabled={!valid || busy} onClick={() => void save()}>{t(busy ? "Saving…" : "Add to calendar")}</Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label={t("Title")}>
          <Input value={title} onChange={(e) => setTitle(e.target.value)} autoFocus maxLength={255} />
        </Field>
        <div className="flex items-center justify-between text-sm font-semibold">
          {t("All day")}
          <Toggle checked={allDay} onChange={setAllDay} label={t("All day")} />
        </div>
        {([["Starts", from, setFrom], ["Ends", to, setTo]] as const).map(([label, v, set]) => (
          <Field key={label} label={t(label)}>
            <div className={allDay ? "grid" : "grid grid-cols-2 gap-2"}>
              <Input type="date" value={v.date} onChange={(e) => (set({ ...v, date: e.target.value }), label === "Starts" && to.date < e.target.value && setTo({ ...to, date: e.target.value }))} />
              {!allDay && <Input type="time" aria-label={t("{label}, time", { label: t(label) })} value={v.time} onChange={(e) => set({ ...v, time: e.target.value })} />}
            </div>
          </Field>
        ))}
        <p className="text-xs text-fg/55">{t("Time zone: {zone}", { zone: zone.replace(/_/g, " ") })}</p>
        <Field label={t("Participants")} hint={t("Saved with the event. No invitation is sent.")}>
          <Input value={people} onChange={(e) => setPeople(e.target.value)} dir="ltr" />
        </Field>
        <Field label={t("Notes")}>
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} maxLength={2000} className="w-full rounded-xl border border-fg/[0.14] bg-transparent p-3 text-sm outline-none focus:border-brand" />
        </Field>
        {error && <Notice>{error}</Notice>}
      </div>
    </Modal>
  );
}
