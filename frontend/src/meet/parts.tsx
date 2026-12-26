import { Field, fieldCls } from "../suite/ui";
import type { Devices } from "./devices";
import type { Spoken } from "./notes";
import { useT } from "./strings";

/** Which microphone, camera and loudspeaker. */
export function DeviceSelects({ devices }: { devices: Devices }) {
  const t = useT();
  const rows = [
    { label: "Microphone", kind: "mic" as const, list: devices.mics },
    { label: "Camera", kind: "camera" as const, list: devices.cameras },
    { label: "Loudspeaker", kind: "speaker" as const, list: devices.speakers },
  ].filter((r) => r.list.length);
  return (
    <>
      {rows.map((r) => (
        <Field key={r.kind} label={t(r.label)}>
          <select className={fieldCls} value={r.list.some((d) => d.deviceId === devices.picked[r.kind]) ? devices.picked[r.kind] : ""} onChange={(e) => devices.pick(r.kind, e.target.value)}>
            {!r.list.some((d) => d.deviceId === "") && <option value="">{t("Automatic")}</option>}
            {r.list.map((d, i) => <option key={d.deviceId} value={d.deviceId}>{d.label || `${t(r.label)} ${i + 1}`}</option>)}
          </select>
        </Field>
      ))}
      {!rows.length && <p className="text-sm text-fg/60">{t("No microphone or camera was found.")}</p>}
    </>
  );
}

export function SpokenSelect({ value, onChange }: { value: Spoken; onChange: (v: Spoken) => void }) {
  const t = useT();
  return (
    <Field label={t("Language you will speak")} hint={t("So that the report writes down your words correctly.")}>
      <select className={fieldCls} value={value} onChange={(e) => onChange(e.target.value as Spoken)}>
        <option value="ar">الدارجة / العربية</option>
        <option value="fr">Français</option>
        <option value="en">English</option>
      </select>
    </Field>
  );
}
