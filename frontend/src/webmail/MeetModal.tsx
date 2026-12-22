import { useEffect, useState } from "react";
import { ApiError } from "../lib/api";
import { LOCALES, useLang } from "../suite/lang";
import { useSuite } from "../suite/session";
import { Button, Field, Input, Modal, Notice, Spinner, fieldCls } from "../suite/ui";
import { errorText } from "./errors";
import { localInput } from "./format";
import { useT } from "./strings";

export type Meeting = { id: number; url: string; title: string; when: string };

const DURATIONS = [15, 30, 45, 60, 90, 120];
const nextHour = () => {
  const d = new Date();
  d.setHours(d.getHours() + 1, 0, 0, 0);
  return d;
};

/** Plans a Google Meet call in the sender's calendar, and gives its link for the message. */
export function MeetModal({ subject, onDone, onClose }: { subject: string; onDone: (m: Meeting) => void; onClose: () => void }) {
  const t = useT();
  const locale = LOCALES[useLang()];
  const { call } = useSuite();
  const [ready, setReady] = useState<boolean | null>(null);
  const [title, setTitle] = useState(subject);
  const [value, setValue] = useState(localInput(nextHour()));
  const [minutes, setMinutes] = useState(30);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    call<{ connected: boolean }>("calendar/google").then((r) => setReady(r.connected), () => setReady(false));
  }, [call]);

  const start = new Date(value);
  const ok = !!title.trim() && start.getTime() > Date.now();
  const create = async () => {
    setBusy(true);
    setError("");
    try {
      const { item } = await call<{ item: { id: number; video_url: string } }>("calendar/events", {
        method: "POST",
        json: {
          title: title.trim(), kind: "meeting", source: "mail", video_url: "meet",
          start_time: value, end_time: localInput(new Date(start.getTime() + minutes * 60_000)), timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        },
      });
      const when = start.toLocaleString(locale, { weekday: "long", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", timeZoneName: "short" });
      onDone({ id: item.id, url: item.video_url, title: title.trim(), when });
    } catch (e) {
      const code = e instanceof ApiError ? e.data?.error : "";
      if (code === "google_not_connected") setReady(false);
      else setError(code === "google_failed" ? t("Google did not give a link. Please try again.") : errorText(e, t));
      setBusy(false);
    }
  };

  return (
    <Modal
      title={t("Add a Google Meet link")}
      onClose={onClose}
      footer={ready && <Button variant="primary" disabled={!ok || busy} onClick={() => void create()}>{t(busy ? "Creating…" : "Create and insert")}</Button>}
    >
      {ready === null && <Spinner />}
      {ready === false && <Notice tone="info">{t("Google Meet is not connected yet. An administrator connects it in Settings, under \"Connect apps & devices\".")}</Notice>}
      {ready && (
        <div className="space-y-4">
          <Field label={t("Meeting title")}>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} dir="auto" />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t("Date and time")}>
              <Input type="datetime-local" value={value} min={localInput(new Date())} onChange={(e) => setValue(e.target.value)} />
            </Field>
            <Field label={t("Duration")}>
              <select value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} className={fieldCls}>
                {DURATIONS.map((n) => <option key={n} value={n}>{t("{n} minutes", { n })}</option>)}
              </select>
            </Field>
          </div>
          <p className="text-[13px] text-fg/60">{t("The meeting is also added to your calendar. The link goes in your message.")}</p>
          {error && <Notice>{error}</Notice>}
        </div>
      )}
    </Modal>
  );
}
