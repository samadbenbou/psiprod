import { useEffect, useState, type FormEvent } from "react";
import { I } from "../suite/icons";
import { useLang } from "../suite/lang";
import { useSuite } from "../suite/session";
import { Button, Field, IconButton, Input, Modal, Notice, Spinner, Toggle } from "../suite/ui";
import { CopyField } from "./dialogs";
import { Check, Group, Select, Textarea, errorText } from "./form";
import { WEEKDAYS, weekdayName } from "./recurrence";
import { calendarName } from "./Sidebar";
import { useT } from "./strings";
import { zoneList } from "./time";
import type { BookingPageConfig, Me } from "./types";

const WEEK = Object.fromEntries([1, 2, 3, 4, 5].map((d) => [d, [["09:00", "12:30"], ["14:00", "18:00"]]])) as BookingPageConfig["availability"];
const bookingUrl = (slug: string) => `${window.location.origin}/book/${slug}`;

/** Links that let clients choose a free time by themselves. */
export function BookingLinksModal({ me, onClose }: { me: Me; onClose: () => void }) {
  const t = useT();
  const { call, toast } = useSuite();
  const [items, setItems] = useState<BookingPageConfig[] | null>(null);
  const [edit, setEdit] = useState<Partial<BookingPageConfig> | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    call<{ items: BookingPageConfig[] }>("calendar/booking-pages").then(
      (r) => setItems(r.items),
      (e) => {
        setItems([]);
        setError(errorText(e, t));
      },
    );
  }, [call, t]);
  const saved = (p: BookingPageConfig) => {
    setItems((l) => (l?.some((x) => x.id === p.id) ? l.map((x) => (x.id === p.id ? p : x)) : [...(l || []), p]));
    setEdit(null);
  };
  const toggle = async (p: BookingPageConfig) => {
    try {
      saved((await call<{ item: BookingPageConfig }>(`calendar/booking-pages/${p.id}`, { method: "PATCH", json: { active: !p.active } })).item);
    } catch (e) {
      toast(errorText(e, t), "err");
    }
  };
  if (edit) {
    return (
      <PageForm
        me={me}
        page={edit}
        onBack={() => setEdit(null)}
        onSaved={saved}
        onDeleted={() => {
          setItems((l) => l!.filter((x) => x.id !== edit.id));
          setEdit(null);
        }}
      />
    );
  }
  return (
    <Modal title={t("Booking links")} onClose={onClose} wide>
      <div className="space-y-4">
        <p className="text-sm text-fg/70">{t("Send a link and let clients choose one of your free times. Each booking appears in your calendar and in the meetings of the admin.")}</p>
        {error && <Notice>{error}</Notice>}
        {!items ? (
          <Spinner />
        ) : (
          items.map((p) => (
            <article key={p.id} className="space-y-3 rounded-xl border border-fg/[0.07] p-4">
              <div className="flex items-center gap-2">
                <div className="min-w-0 flex-1">
                  <h3 className="truncate font-semibold">{p.title}</h3>
                  <p className="text-xs text-fg/60">
                    {t("{n} min", { n: p.duration })} · {t({ video: "Video call", phone: "Phone call", place: "In person" }[p.location_type])}
                    {!p.active && ` · ${t("Closed")}`}
                  </p>
                </div>
                <Toggle checked={p.active} onChange={() => void toggle(p)} label={t("Accept bookings")} />
                <IconButton icon="pencil" label={t("Edit")} onClick={() => setEdit(p)} />
              </div>
              {p.active && (
                <>
                  <CopyField value={bookingUrl(p.slug)} label={t("Booking link")} />
                  <a href={bookingUrl(p.slug)} target="_blank" rel="noreferrer" className="inline-block text-sm font-semibold text-brand-600 hover:underline">
                    {t("Open the page")}
                  </a>
                </>
              )}
            </article>
          ))
        )}
        <Button variant={items?.length ? "outline" : "primary"} onClick={() => setEdit({ duration: 30, location_type: "video", timezone: me.settings.timezone, availability: WEEK, min_notice: 240, max_days: 60, skip_holidays: "MA", active: true })}>
          <I n="plus" className="h-4 w-4" />
          {t("New booking link")}
        </Button>
      </div>
    </Modal>
  );
}

function PageForm({ me, page, onBack, onSaved, onDeleted }: { me: Me; page: Partial<BookingPageConfig>; onBack: () => void; onSaved: (p: BookingPageConfig) => void; onDeleted: () => void }) {
  const t = useT();
  const lang = useLang();
  const { call } = useSuite();
  const [v, setV] = useState(page);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState(false);
  const set = (p: Partial<BookingPageConfig>) => setV((x) => ({ ...x, ...p }));
  const hours = v.availability || {};
  const setDay = (d: number, ranges: [string, string][]) => set({ availability: { ...hours, [d]: ranges } });
  const calendars = me.calendars.filter((c) => c.kind === "team" || (c.kind === "personal" && c.access === "owner"));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      onSaved((await call<{ item: BookingPageConfig }>(v.id ? `calendar/booking-pages/${v.id}` : "calendar/booking-pages", { method: v.id ? "PATCH" : "POST", json: v })).item);
    } catch (x) {
      setError(errorText(x, t));
      setBusy(false);
    }
  };
  const remove = async () => {
    if (!removing) return setRemoving(true);
    try {
      await call(`calendar/booking-pages/${v.id}`, { method: "DELETE" });
      onDeleted();
    } catch (x) {
      setError(errorText(x, t));
    }
  };
  const number = (key: "buffer_before" | "buffer_after" | "max_days" | "daily_limit", label: string, max: number, hint?: string) => (
    <Field label={label} hint={hint}>
      <Input type="number" min={key === "max_days" ? 1 : 0} max={max} value={v[key] ?? 0} onChange={(e) => set({ [key]: Number(e.target.value) })} />
    </Field>
  );
  return (
    <Modal
      wide
      title={v.id ? t("Edit booking link") : t("New booking link")}
      onClose={onBack}
      footer={
        <>
          {v.id && (
            <Button variant="danger" className="me-auto" onClick={() => void remove()}>
              {removing ? t("Yes, delete the link") : t("Delete")}
            </Button>
          )}
          <Button variant="ghost" onClick={onBack}>
            {t("Cancel")}
          </Button>
          <Button variant="primary" type="submit" form="cal-page" disabled={busy}>
            {t("Save")}
          </Button>
        </>
      }
    >
      <form id="cal-page" onSubmit={submit} className="space-y-6">
        {error && <Notice>{error}</Notice>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("Title")}>
            <Input value={v.title ?? ""} onChange={(e) => set({ title: e.target.value })} placeholder={t("Project call")} maxLength={160} required autoFocus={!v.id} />
          </Field>
          <Field label={t("Length")}>
            <Select value={v.duration} onChange={(e) => set({ duration: Number(e.target.value) })}>
              {[...new Set([15, 20, 30, 45, 60, 90, 120, v.duration || 30])].sort((a, b) => a - b).map((n) => (
                <option key={n} value={n}>
                  {t("{n} min", { n })}
                </option>
              ))}
            </Select>
          </Field>
          <div className="sm:col-span-2">
            <Field label={t("Address of the page")} hint={<span dir="ltr">{bookingUrl(v.slug || "…")}</span>}>
              <Input value={v.slug ?? ""} onChange={(e) => set({ slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]+/g, "-") })} placeholder={t("Created from the title")} dir="ltr" maxLength={80} />
            </Field>
          </div>
          <div className="sm:col-span-2">
            <Field label={t("Description")}>
              <Textarea value={v.description ?? ""} onChange={(e) => set({ description: e.target.value })} maxLength={2000} rows={2} />
            </Field>
          </div>
          <Field label={t("Where")}>
            <Select value={v.location_type} onChange={(e) => set({ location_type: e.target.value as BookingPageConfig["location_type"], location: "" })}>
              <option value="video">{t("Video call")}</option>
              <option value="phone">{t("Phone call")}</option>
              <option value="place">{t("In person")}</option>
            </Select>
          </Field>
          {v.location_type === "video" && (
            <Field label={t("Video call link")} hint={t("Empty: a new link is created for each booking.")}>
              <Input value={v.location ?? ""} onChange={(e) => set({ location: e.target.value })} placeholder="https://" dir="ltr" />
            </Field>
          )}
          {v.location_type === "place" && (
            <Field label={t("Address")}>
              <Input value={v.location ?? ""} onChange={(e) => set({ location: e.target.value })} required />
            </Field>
          )}
        </div>
        <Group label={t("Weekly hours")}>
          <div className="divide-y divide-fg/[0.08] rounded-xl border border-fg/[0.07]">
            {WEEKDAYS.map((code, i) => {
              const ranges = hours[i + 1] || [];
              const name = weekdayName(code, lang, "long");
              return (
                <div key={code} className="flex flex-wrap items-start gap-x-4 gap-y-2 px-3 py-2.5">
                  <div className="w-32 pt-1">
                    <Check checked={ranges.length > 0} onChange={(on) => setDay(i + 1, on ? [["09:00", "18:00"]] : [])}>
                      <span className="first-letter:uppercase">{name}</span>
                    </Check>
                  </div>
                  <div className="space-y-2">
                    {ranges.map((r, j) => (
                      <div key={j} className="flex items-center gap-2" dir="ltr">
                        <Input type="time" aria-label={`${name}, ${t("from")}`} value={r[0]} onChange={(e) => setDay(i + 1, ranges.map((x, k) => (k === j ? [e.target.value, x[1]] : x)))} className="!h-9 !w-28 !px-2" />
                        <span>–</span>
                        <Input type="time" aria-label={`${name}, ${t("to")}`} value={r[1]} onChange={(e) => setDay(i + 1, ranges.map((x, k) => (k === j ? [x[0], e.target.value] : x)))} className="!h-9 !w-28 !px-2" />
                        <IconButton icon="x" label={t("Remove these hours")} onClick={() => setDay(i + 1, ranges.filter((_, k) => k !== j))} />
                        {j === ranges.length - 1 && ranges.length < 6 && <IconButton icon="plus" label={t("Add hours")} onClick={() => setDay(i + 1, [...ranges, ["19:00", "20:00"]])} />}
                      </div>
                    ))}
                    {!ranges.length && <p className="pt-2 text-sm text-fg/55">{t("Not available")}</p>}
                  </div>
                </div>
              );
            })}
          </div>
        </Group>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("Time zone")}>
            <Select value={v.timezone} onChange={(e) => set({ timezone: e.target.value })}>
              {zoneList(v.timezone).map((z) => (
                <option key={z} value={z}>
                  {z === "Africa/Casablanca" ? "Casablanca" : z.replace(/_/g, " ")}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t("Book at least")}>
            <Select value={v.min_notice} onChange={(e) => set({ min_notice: Number(e.target.value) })}>
              {[...new Set([0, 60, 240, 720, 1440, 2880, 10080, v.min_notice ?? 240])].sort((a, b) => a - b).map((n) => (
                <option key={n} value={n}>
                  {n === 0 ? t("No minimum notice") : n % 1440 === 0 ? t("{n} day(s) before", { n: n / 1440 }) : n % 60 === 0 ? t("{n} h before", { n: n / 60 }) : t("{n} min before", { n })}
                </option>
              ))}
            </Select>
          </Field>
          {number("buffer_before", t("Free minutes before"), 240)}
          {number("buffer_after", t("Free minutes after"), 240)}
          {number("max_days", t("Days open in advance"), 365)}
          {number("daily_limit", t("Bookings per day"), 50, t("0 means no limit."))}
          <Field label={t("Closed on public holidays")}>
            <Select value={v.skip_holidays ?? ""} onChange={(e) => set({ skip_holidays: e.target.value })}>
              <option value="">{t("No")}</option>
              <option value="MA">{t("Holidays in Morocco")}</option>
              <option value="FR">{t("Holidays in France")}</option>
            </Select>
          </Field>
          <Field label={t("Save bookings in")}>
            <Select value={v.calendar_id ?? calendars.find((c) => c.kind === "team")?.id ?? ""} onChange={(e) => set({ calendar_id: Number(e.target.value) })}>
              {calendars.map((c) => (
                <option key={c.id} value={c.id}>
                  {calendarName(c, t)}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      </form>
    </Modal>
  );
}
