import { useState } from "react";
import { LOCALES, useLang } from "../suite/lang";
import { Button, Field, Input, Modal } from "../suite/ui";
import { localInput } from "./format";
import { useT } from "./strings";

const at = (days: number, hour: number) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  d.setHours(hour, 0, 0, 0);
  return d;
};

/** Choose when a message leaves, up to 30 days ahead, or with `snooze` when it comes back to the inbox, up to a year ahead. */
export function ScheduleModal({ initial, snooze, onPick, onClose }: { initial?: Date; snooze?: boolean; onPick: (d: Date) => void; onClose: () => void }) {
  const t = useT();
  const locale = LOCALES[useLang()];
  const [value, setValue] = useState(localInput(initial ?? at(1, 8)));
  const chosen = new Date(value);
  const ok = chosen.getTime() > Date.now() + 90_000 && chosen.getTime() < Date.now() + (snooze ? 365 : 30) * 86400_000;
  const presets: [string, Date][] = [
    ...(snooze && new Date().getHours() < 17 ? [["This evening", at(0, 18)] as [string, Date]] : []),
    ["Tomorrow morning", at(1, 8)],
    ["Tomorrow afternoon", at(1, 14)],
    ["Monday morning", at((8 - new Date().getDay()) % 7 || 7, 8)],
  ];
  return (
    <Modal title={t(snooze ? "Snooze until" : "Schedule send")} onClose={onClose} footer={<Button variant="primary" disabled={!ok} onClick={() => onPick(chosen)}>{t(snooze ? "Snooze" : "Schedule")}</Button>}>
      <div className="space-y-2">
        {presets.map(([label, d]) => (
          <button key={label} type="button" onClick={() => onPick(d)} className="flex h-12 w-full items-center justify-between rounded-xl border border-fg/[0.12] px-4 text-sm hover:bg-fg/[0.05]">
            <span className="font-semibold">{t(label)}</span>
            <span className="text-fg/60">{d.toLocaleString(locale, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span>
          </button>
        ))}
      </div>
      <div className="mt-5">
        <Field label={t("Date and time")} hint={t(snooze ? "The message comes back to the inbox then, in the time zone of this device." : "Up to 30 days ahead, in the time zone of this device.")}>
          <Input type="datetime-local" value={value} min={localInput(new Date())} max={localInput(at(snooze ? 364 : 29, 23))} onChange={(e) => setValue(e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}
