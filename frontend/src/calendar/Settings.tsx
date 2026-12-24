import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { isNative } from "../lib/app-mode";
import { enablePush, pushEnabled, pushSupported } from "../lib/push";
import { cn } from "../lib/utils";
import { LOCALES, useLang } from "../suite/lang";
import { useSuite } from "../suite/session";
import { Button, Field, Input, Notice, Spinner, Toggle, cardCls } from "../suite/ui";
import { RoomsModal } from "./dialogs";
import { Group, ReminderList, Select, errorText } from "./form";
import { useT } from "./strings";
import { saveTaskPrefs, taskPrefs } from "./task-prefs";
import { zoneList } from "./time";
import type { CalSettings, Me, View } from "./types";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className={cn(cardCls, "p-5 sm:p-6")}>
      <h2 className="mb-5 font-semibold">{title}</h2>
      {children}
    </section>
  );
}

/** "Calendar" in the settings of Mail, shared by Mail, Calendar and Tasks. */
export function CalendarSettings() {
  const t = useT();
  const { call } = useSuite();
  const [me, setMe] = useState<Me | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(() => {
    setFailed(false);
    call<Me>("calendar/me").then(setMe, () => setFailed(true));
  }, [call]);
  useEffect(load, [load]);
  return (
    <Section title={t("Calendar")}>
      {me ? (
        <Form me={me} />
      ) : failed ? (
        <Notice>
          {t("The calendar could not be loaded.")}{" "}
          <button type="button" onClick={load} className="font-semibold underline">
            {t("Try again")}
          </button>
        </Notice>
      ) : (
        <Spinner />
      )}
    </Section>
  );
}

function Form({ me }: { me: Me }) {
  const t = useT();
  const lang = useLang();
  const { call, toast } = useSuite();
  const [v, setV] = useState<CalSettings>(me.settings);
  const [busy, setBusy] = useState(false);
  const [rooms, setRooms] = useState(false);
  const [perm, setPerm] = useState(() => ("Notification" in window ? Notification.permission : "denied"));
  const [push, setPush] = useState(false);
  useEffect(() => void pushEnabled().then(setPush, () => {}), []);
  const allow = () =>
    (pushSupported() ? enablePush().then(() => setPush(true)) : Notification.requestPermission())
      .catch(() => {})
      .finally(() => setPerm(Notification.permission));
  const set = (p: Partial<CalSettings>) => setV((x) => ({ ...x, ...p }));
  const bad = v.work_end <= v.work_start;
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (bad) return;
    setBusy(true);
    try {
      setV((await call<{ settings: CalSettings }>("calendar/settings", { method: "PATCH", json: v })).settings);
      toast(t("Settings saved"));
    } catch (x) {
      toast(errorText(x, t), "err");
    }
    setBusy(false);
  };
  return (
    <>
      <form onSubmit={submit} className="grid gap-5 sm:grid-cols-2">
        <Field label={t("Time zone")}>
          <Select value={v.timezone} onChange={(e) => set({ timezone: e.target.value })}>
            {zoneList(v.timezone).map((z) => (
              <option key={z} value={z}>
                {z === "Africa/Casablanca" ? "Casablanca" : z.replace(/_/g, " ")}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t("Week starts on")}>
          <Select value={v.week_start} onChange={(e) => set({ week_start: Number(e.target.value) as 0 | 1 | 6 })}>
            {[1, 0, 6].map((d) => (
              <option key={d} value={d}>
                {new Intl.DateTimeFormat(LOCALES[lang], { weekday: "long", timeZone: "UTC" }).format(Date.UTC(2023, 0, 1 + d))}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t("Opening view")}>
          <Select value={v.default_view} onChange={(e) => set({ default_view: e.target.value as View })}>
            <option value="day">{t("Day")}</option>
            <option value="week">{t("Week")}</option>
            <option value="month">{t("Month")}</option>
            <option value="agenda">{t("Agenda")}</option>
          </Select>
        </Field>
        <Field label={t("Usual length of an event")}>
          <Select value={v.default_duration} onChange={(e) => set({ default_duration: Number(e.target.value) })}>
            {[...new Set([15, 30, 45, 60, 90, 120, v.default_duration])].sort((a, b) => a - b).map((n) => (
              <option key={n} value={n}>
                {t("{n} min", { n })}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t("Working day starts at")}>
          <Input type="time" value={v.work_start} onChange={(e) => set({ work_start: e.target.value })} required />
        </Field>
        <Field label={t("Working day ends at")} error={bad ? t("The end must be after the start.") : undefined}>
          <Input type="time" value={v.work_end} onChange={(e) => set({ work_end: e.target.value })} required />
        </Field>
        <div className="sm:col-span-2">
          <Field label={t("My video call link")} hint={t("Your permanent Zoom, Meet or Teams link. Without it, a new link is created for each call.")}>
            <Input value={v.video_link} onChange={(e) => set({ video_link: e.target.value })} placeholder="https://" dir="ltr" />
          </Field>
        </div>
        <Group label={t("Reminders of new events")}>
          <ReminderList value={v.reminders} onChange={(reminders) => set({ reminders })} />
        </Group>
        <div className="space-y-4">
          {/* In the installed app: in its own settings. */}
          {!isNative && <Group label={t("Notifications on this device")}>
            {perm === "granted" && (push || !pushSupported()) ? (
              <p className="text-sm text-fg/70">
                {push && t("On. You also hear about new events of the team when the app is closed.")} {t("Reminders appear while the calendar is open in a tab.")}
              </p>
            ) : perm === "denied" ? (
              <p className="text-sm text-fg/70">{t("Blocked in the settings of this browser.")}</p>
            ) : (
              <Button onClick={() => void allow()}>{t("Allow notifications")}</Button>
            )}
          </Group>}
          {me.user.role === "admin" && <Button onClick={() => setRooms(true)}>{t("Rooms and equipment")}</Button>}
        </div>
        <div className="flex justify-end sm:col-span-2">
          <Button variant="primary" type="submit" disabled={busy || bad}>
            {t("Save")}
          </Button>
        </div>
      </form>
      {rooms && <RoomsModal onClose={() => setRooms(false)} onChange={() => {}} />}
    </>
  );
}

/** "Tasks" in the same settings: what the Tasks page shows when it opens on this device. */
export function TaskSettings() {
  const t = useT();
  const [v, setV] = useState(taskPrefs);
  const set = (p: Partial<typeof v>) => {
    const next = { ...v, ...p };
    setV(next);
    saveTaskPrefs(next);
  };
  return (
    <Section title={t("Tasks")}>
      <div className="space-y-5">
        <Field label={t("Open the page on")}>
          <Select value={v.mine ? "mine" : "all"} onChange={(e) => set({ mine: e.target.value === "mine" })}>
            <option value="all">{t("All tasks")}</option>
            <option value="mine">{t("For me")}</option>
          </Select>
        </Field>
        <div className="flex items-center justify-between gap-4">
          <p className="text-sm font-semibold">{t("Show finished tasks")}</p>
          <Toggle checked={v.done} onChange={(done) => set({ done })} label={t("Show finished tasks")} />
        </div>
        <p className="text-xs text-fg/60">{t("These choices are kept on this device.")}</p>
      </div>
    </Section>
  );
}
