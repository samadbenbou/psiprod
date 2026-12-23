import { useEffect, useRef, useState, type FormEvent } from "react";
import { ApiError } from "../lib/api";
import { I } from "../suite/icons";
import { LOCALES, useLang } from "../suite/lang";
import { useSuite } from "../suite/session";
import { Button, Field, IconButton, Input, Modal, Notice, Spinner, Toggle } from "../suite/ui";
import { isNative } from "../lib/app-mode";
import { enablePush, pushEnabled, pushSupported } from "../lib/push";
import { Check, Group, ReminderList, Select, Swatches, errorText, PALETTE } from "./form";
import { GoogleAccount } from "./GoogleAccount";
import { calendarName } from "./Sidebar";
import { useT } from "./strings";
import { zoneList } from "./time";
import type { CalSettings, Calendar, Me, Resource, View } from "./types";

type Calendars = { calendars: Calendar[] };
type LayerProps = { me: Me; onClose: () => void; setCalendars: (c: Calendar[]) => void };

export function CopyField({ value, label }: { value: string; label: string }) {
  const t = useT();
  const { toast } = useSuite();
  return (
    <div className="flex gap-2">
      <Input readOnly value={value} aria-label={label} dir="ltr" onFocus={(e) => e.target.select()} className="min-w-0 text-xs" />
      <Button
        onClick={() =>
          navigator.clipboard.writeText(value).then(
            () => toast(t("Link copied")),
            () => toast(t("Select the link and copy it."), "err"),
          )
        }
      >
        <I n="copy" className="h-4 w-4" />
        {t("Copy")}
      </Button>
    </div>
  );
}

/** New calendar, or name, colour, sharing and private link of an existing one. */
export function LayerModal({ me, calendar, onClose, setCalendars }: LayerProps & { calendar?: Calendar }) {
  const t = useT();
  const { call, toast } = useSuite();
  // The list is refreshed by the actions below.
  const c = calendar && (me.calendars.find((x) => x.id === calendar.id) ?? calendar);
  const own = !c || c.access === "owner";
  const [name, setName] = useState(c?.name ?? "");
  const [color, setColor] = useState(c?.color ?? PALETTE[me.calendars.length % PALETTE.length]);
  const [blocks, setBlocks] = useState(c?.blocks_time ?? true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState(false);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const r = !c
        ? await call<Calendars>("calendar/calendars", { method: "POST", json: { name, color } })
        : own
          ? await call<Calendars>(`calendar/calendars/${c.id}`, { method: "PATCH", json: { name, color, blocks_time: blocks } })
          : await call<Calendars>(`calendar/calendars/${c.id}/prefs`, { method: "PUT", json: { color } });
      setCalendars(r.calendars);
      onClose();
    } catch (x) {
      setError(errorText(x, t));
      setBusy(false);
    }
  };
  const remove = async () => {
    try {
      setCalendars((await call<Calendars>(`calendar/calendars/${c!.id}`, { method: "DELETE" })).calendars);
      toast(t("Calendar removed"));
      onClose();
    } catch (x) {
      setError(errorText(x, t));
      setRemoving(false);
    }
  };
  const sync = async () => {
    setBusy(true);
    try {
      const r = await call<Calendars & { ok: boolean }>(`calendar/calendars/${c!.id}/sync`, { method: "POST" });
      setCalendars(r.calendars);
      if (r.ok) toast(t("Calendar updated"));
      else setError(t("This calendar could not be read. Check the link and that it is shared."));
    } catch (x) {
      setError(errorText(x, t));
    }
    setBusy(false);
  };

  return (
    <Modal
      title={c ? calendarName(c, t) : t("New calendar")}
      onClose={onClose}
      footer={
        <>
          {c && own && !c.is_default && (
            <Button variant="danger" className="me-auto" onClick={() => (removing ? void remove() : setRemoving(true))}>
              {removing ? t("Yes, remove it and its events") : t("Remove")}
            </Button>
          )}
          <Button variant="ghost" onClick={onClose}>
            {t("Cancel")}
          </Button>
          <Button variant="primary" type="submit" form="cal-layer" disabled={busy || (own && !name.trim())}>
            {t("Save")}
          </Button>
        </>
      }
    >
      <form id="cal-layer" onSubmit={save} className="space-y-5">
        {error && <Notice>{error}</Notice>}
        {own && (
          <Field label={t("Name")}>
            <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} autoFocus={!c} required />
          </Field>
        )}
        <Group label={t("Colour")}>
          <Swatches value={color} onChange={setColor} />
        </Group>
        {c && own && (
          <Check checked={blocks} onChange={setBlocks}>
            {t("Its events make me busy for bookings and conflict checks")}
          </Check>
        )}
        {(c?.kind === "ics" || c?.kind === "google") && own && (
          <div className="space-y-2">
            {c.ics_error && <Notice>{t("The last update failed. The previous copy is shown.")}</Notice>}
            {c.kind === "ics" && <CopyField value={c.ics_url || ""} label={t("Calendar link")} />}
            <Button onClick={() => void sync()} disabled={busy}>
              <I n="refresh" className="h-4 w-4" />
              {t("Update now")}
            </Button>
          </div>
        )}
      </form>
      {c && own && (c.kind === "personal" || c.kind === "google") && <Shares me={me} id={c.id} />}
      {c && c.editable && (own || me.user.role === "admin") && (
        <div className="mt-6 border-t border-fg/[0.08] pt-5">
          <FeedField c={c} setCalendars={setCalendars} />
        </div>
      )}
    </Modal>
  );
}

type Share = { account_id: number; permission: "freebusy" | "read" | "write"; email: string; display_name: string };

/** Who else sees this calendar. Each change is saved at once. */
function Shares({ me, id }: { me: Me; id: number }) {
  const t = useT();
  const { call, toast } = useSuite();
  const [shares, setShares] = useState<Share[] | null>(null);
  useEffect(() => {
    call<{ shares: Share[] }>(`calendar/calendars/${id}/shares`).then((r) => setShares(r.shares), () => setShares([]));
  }, [call, id]);
  const put = async (list: Pick<Share, "account_id" | "permission">[]) => {
    try {
      setShares((await call<{ shares: Share[] }>(`calendar/calendars/${id}/shares`, { method: "PUT", json: { shares: list } })).shares);
    } catch (e) {
      toast(errorText(e, t), "err");
    }
  };
  const free = me.people.filter((p) => p.id !== me.user.id && !shares?.some((x) => x.account_id === p.id));
  return (
    <section className="mt-6 border-t border-fg/[0.08] pt-5">
      <h3 className="mb-2 text-sm font-semibold">{t("Shared with")}</h3>
      {!shares ? (
        <Spinner />
      ) : (
        <div className="space-y-2">
          {!shares.length && <p className="text-sm text-fg/65">{t("Only you can see this calendar.")}</p>}
          {shares.map((x) => (
            <div key={x.account_id} className="flex items-center gap-2">
              <span className="min-w-0 flex-1 truncate text-sm">{x.display_name || x.email}</span>
              <Select aria-label={t("Permission of {name}", { name: x.email })} value={x.permission} onChange={(e) => void put(shares.map((y) => (y === x ? { ...y, permission: e.target.value as Share["permission"] } : y)))} className="!h-9 !w-44">
                <option value="freebusy">{t("Free or busy only")}</option>
                <option value="read">{t("Can view")}</option>
                <option value="write">{t("Can edit")}</option>
              </Select>
              <IconButton icon="x" label={t("Remove {name}", { name: x.email })} onClick={() => void put(shares.filter((y) => y !== x))} />
            </div>
          ))}
          {free.length > 0 && (
            <Select aria-label={t("Share with a colleague")} value="" onChange={(e) => void put([...shares, { account_id: Number(e.target.value), permission: "read" }])}>
              <option value="">{t("Share with a colleague")}</option>
              {free.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.display_name ? `${p.display_name} (${p.email})` : p.email}
                </option>
              ))}
            </Select>
          )}
        </div>
      )}
    </section>
  );
}

/** Private address of a calendar, for the calendar app of a phone or a computer. */
function FeedField({ c, setCalendars }: { c: Calendar; setCalendars: (c: Calendar[]) => void }) {
  const t = useT();
  const { call, toast } = useSuite();
  const set = async (enabled: boolean) => {
    try {
      setCalendars((await call<Calendars>(`calendar/calendars/${c.id}/feed`, { method: "PUT", json: { enabled } })).calendars);
    } catch (e) {
      toast(errorText(e, t), "err");
    }
  };
  const url = c.feed_token ? `${window.location.origin}/api/calendar/feed/${c.feed_token}.ics` : "";
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3">
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold">{t("Private link for other apps")}</span>
          <span className="text-xs text-fg/65">{t("Anyone with this link can read the calendar. Turn it off to cancel the link.")}</span>
        </span>
        <Toggle checked={!!url} onChange={(v) => void set(v)} label={t("Private link for other apps")} />
      </div>
      {url && (
        <>
          <CopyField value={url} label={t("Calendar link")} />
          <div className="flex flex-wrap gap-2">
            <a className="inline-flex h-9 items-center rounded-lg border border-fg/10 bg-surface px-3 text-sm font-medium hover:bg-fg/[0.03]" href={url.replace(/^https?:/, "webcal:")}>
              Apple
            </a>
            <a className="inline-flex h-9 items-center rounded-lg border border-fg/10 bg-surface px-3 text-sm font-medium hover:bg-fg/[0.03]" target="_blank" rel="noreferrer" href={`https://calendar.google.com/calendar/r?cid=${encodeURIComponent(url.replace(/^https?:/, "webcal:"))}`}>
              Google
            </a>
            <a className="inline-flex h-9 items-center rounded-lg border border-fg/10 bg-surface px-3 text-sm font-medium hover:bg-fg/[0.03]" target="_blank" rel="noreferrer" href={`https://outlook.office.com/calendar/0/addfromweb?url=${encodeURIComponent(url)}&name=${encodeURIComponent(`PSIPROD ${c.name}`)}`}>
              Outlook
            </a>
          </div>
        </>
      )}
    </div>
  );
}

export function HolidaysModal({ me, onClose, setCalendars }: LayerProps) {
  const t = useT();
  const { call, toast } = useSuite();
  const list = [
    ["MA", "Holidays in Morocco"],
    ["FR", "Holidays in France"],
  ] as const;
  const set = async (country: string, on: boolean) => {
    const now = me.calendars.find((c) => c.holiday_country === country && c.access === "owner");
    try {
      if (on) setCalendars((await call<Calendars>("calendar/calendars", { method: "POST", json: { kind: "holiday", country } })).calendars);
      else if (now) setCalendars((await call<Calendars>(`calendar/calendars/${now.id}`, { method: "DELETE" })).calendars);
    } catch (e) {
      toast(errorText(e, t), "err");
    }
  };
  return (
    <Modal title={t("Add holiday calendars")} onClose={onClose}>
      <div className="space-y-1">
        {list.map(([country, label]) => {
          const on = me.calendars.some((c) => c.holiday_country === country);
          return (
            <div key={country} className="flex h-12 items-center gap-3">
              <span className="flex-1 text-sm">{t(label)}</span>
              <Toggle checked={on} onChange={(v) => void set(country, v)} label={t(label)} />
            </div>
          );
        })}
      </div>
      <p className="mt-3 text-xs text-fg/60">{t("Dates of religious holidays are estimates: they depend on the moon sighting.")}</p>
    </Modal>
  );
}

export function SyncModal({ me, onClose, setCalendars, setGoogle }: LayerProps & { setGoogle: (g: Me["google"]) => void }) {
  const t = useT();
  const { call } = useSuite();
  const mine = me.calendars.filter((c) => c.access === "owner" && c.kind === "personal");
  const [id, setId] = useState(mine.find((c) => c.is_default)?.id ?? mine[0]?.id);
  const [url, setUrl] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ tone: "error" | "info"; text: string } | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const c = mine.find((x) => x.id === id);

  const run = async (fn: () => Promise<string>) => {
    setBusy(true);
    setNote(null);
    try {
      setNote({ tone: "info", text: await fn() });
    } catch (e) {
      setNote({ tone: "error", text: errorText(e, t) });
    }
    setBusy(false);
  };
  const subscribe = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      setCalendars((await call<Calendars>("calendar/calendars", { method: "POST", json: { kind: "ics", url, name } })).calendars);
      setUrl("");
      setName("");
      return t("Calendar added. It is updated automatically.");
    });
  };
  const importFile = (f?: File) => {
    if (!f) return;
    if (f.size > 3_000_000) return setNote({ tone: "error", text: t("This file is too large (3 MB at most).") });
    void run(async () => {
      const r = await call<{ added: number; skipped: number }>(`calendar/calendars/${id}/import`, { method: "POST", json: { ics: await f.text() } });
      setCalendars(me.calendars);
      return t("{n} event(s) imported, {m} skipped.", { n: r.added, m: r.skipped });
    });
    if (file.current) file.current.value = "";
  };

  return (
    <Modal title={t("Sync your calendar")} onClose={onClose} wide>
      <div className="space-y-7">
        {note && <Notice tone={note.tone}>{note.text}</Notice>}
        {me.user.role === "admin" && (
          <GoogleAccount
            me={me}
            onChange={(p) => {
              if (p.google) setGoogle(p.google);
              if (p.calendars) setCalendars(p.calendars);
            }}
          />
        )}
        <section className={me.user.role === "admin" ? "space-y-3 border-t border-fg/[0.08] pt-6" : "space-y-3"}>
          <h3 className="font-semibold">{t("See PSIPROD events on your phone or computer")}</h3>
          <p className="text-sm text-fg/70">{t("Google, Apple and Outlook read the private link and update by themselves, usually within a few hours. Changes are made here.")}</p>
          {mine.length > 1 && (
            <Select aria-label={t("Calendar")} value={id} onChange={(e) => setId(Number(e.target.value))}>
              {mine.map((x) => (
                <option key={x.id} value={x.id}>
                  {calendarName(x, t)}
                </option>
              ))}
            </Select>
          )}
          {c && <FeedField c={c} setCalendars={setCalendars} />}
        </section>
        <form onSubmit={subscribe} className="space-y-3 border-t border-fg/[0.08] pt-6">
          <h3 className="font-semibold">{t("Show another calendar here")}</h3>
          <p className="text-sm text-fg/70">{t("Paste the iCal (.ics) link of a Google, Apple or Outlook calendar. Its events are shown here and block your booking times.")}</p>
          <div className="grid gap-3 sm:grid-cols-[2fr_1fr_auto]">
            <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…/basic.ics" aria-label={t("Calendar link")} dir="ltr" required />
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={t("Name (optional)")} aria-label={t("Name (optional)")} maxLength={120} />
            <Button type="submit" variant="primary" disabled={busy || !url.trim()}>
              {t("Add")}
            </Button>
          </div>
        </form>
        <section className="space-y-3 border-t border-fg/[0.08] pt-6">
          <h3 className="font-semibold">{t("Import a file")}</h3>
          <p className="text-sm text-fg/70">{t("Copies the events of an .ics file into “{name}”.", { name: c ? calendarName(c, t) : "" })}</p>
          <input ref={file} type="file" accept=".ics,text/calendar" className="hidden" onChange={(e) => importFile(e.target.files?.[0])} />
          <Button disabled={busy || !c} onClick={() => file.current?.click()}>
            <I n="file" className="h-4 w-4" />
            {t("Choose an .ics file")}
          </Button>
        </section>
      </div>
    </Modal>
  );
}

export function CalendarSettingsModal({ me, onClose, save, onRooms }: { me: Me; onClose: () => void; save: (p: Partial<CalSettings>) => Promise<boolean>; onRooms: () => void }) {
  const t = useT();
  const lang = useLang();
  const { toast } = useSuite();
  const [v, setV] = useState<CalSettings>(me.settings);
  const [busy, setBusy] = useState(false);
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
    if (await save(v)) {
      toast(t("Settings saved"));
      onClose();
    } else setBusy(false);
  };
  return (
    <Modal
      wide
      title={t("Calendar settings")}
      onClose={onClose}
      footer={
        <>
          <a href="/mail/settings" className="me-auto text-sm font-semibold text-brand-600 hover:underline">
            {t("Account and security")}
          </a>
          <Button variant="ghost" onClick={onClose}>
            {t("Cancel")}
          </Button>
          <Button variant="primary" type="submit" form="cal-settings" disabled={busy || bad}>
            {t("Save")}
          </Button>
        </>
      }
    >
      <form id="cal-settings" onSubmit={submit} className="grid gap-5 sm:grid-cols-2">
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
          {/* In the installed app: on its home page. */}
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
          {me.user.role === "admin" && <Button onClick={onRooms}>{t("Rooms and equipment")}</Button>}
        </div>
      </form>
    </Modal>
  );
}

/** Rooms and equipment that events can reserve (mailbox administrators only). */
export function RoomsModal({ onClose, onChange }: { onClose: () => void; onChange: (r: Resource[]) => void }) {
  const t = useT();
  const { call } = useSuite();
  const [items, setItems] = useState<Resource[] | null>(null);
  const [edit, setEdit] = useState<Partial<Resource> | null>(null);
  const [error, setError] = useState("");
  const cb = useRef(onChange);
  cb.current = onChange;
  const got = (r: { items: Resource[] }) => {
    setItems(r.items);
    cb.current(r.items);
    setEdit(null);
    setError("");
  };
  useEffect(() => {
    call<{ items: Resource[] }>("calendar/resources").then(
      (r) => setItems(r.items),
      (e: ApiError) => {
        setItems([]);
        setError(errorText(e, t));
      },
    );
  }, [call, t]);
  const send = (path: string, method: string, json?: unknown) => call<{ items: Resource[] }>(path, { method, json }).then(got, (e) => setError(errorText(e, t)));
  return (
    <Modal title={t("Rooms and equipment")} onClose={onClose}>
      <div className="space-y-3">
        <p className="text-sm text-fg/70">{t("A room or a device can only be reserved once at a time.")}</p>
        {error && <Notice>{error}</Notice>}
        {!items ? (
          <Spinner />
        ) : (
          items.map((r) => (
            <div key={r.id} className="flex items-center gap-2 rounded-xl border border-fg/[0.07] py-2 pe-2 ps-3 text-sm">
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{r.name}</span>
                <span className="text-xs text-fg/60">{[r.kind === "room" ? t("Room") : t("Equipment"), r.capacity > 0 && t("{n} seats", { n: r.capacity }), r.location].filter(Boolean).join(" · ")}</span>
              </span>
              <IconButton icon="pencil" label={t("Edit")} onClick={() => setEdit(r)} />
              <IconButton icon="trash" label={t("Remove {name}", { name: r.name })} onClick={() => void send(`calendar/resources/${r.id}`, "DELETE")} />
            </div>
          ))
        )}
        {edit ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void send(edit.id ? `calendar/resources/${edit.id}` : "calendar/resources", edit.id ? "PATCH" : "POST", edit);
            }}
            className="grid gap-3 rounded-xl border border-fg/[0.07] p-4 sm:grid-cols-2"
          >
            <Field label={t("Name")}>
              <Input value={edit.name ?? ""} onChange={(e) => setEdit({ ...edit, name: e.target.value })} required autoFocus maxLength={120} />
            </Field>
            <Field label={t("Type")}>
              <Select value={edit.kind ?? "room"} onChange={(e) => setEdit({ ...edit, kind: e.target.value as Resource["kind"] })}>
                <option value="room">{t("Room")}</option>
                <option value="equipment">{t("Equipment")}</option>
              </Select>
            </Field>
            <Field label={t("Seats")}>
              <Input type="number" min={0} value={edit.capacity ?? 0} onChange={(e) => setEdit({ ...edit, capacity: Number(e.target.value) })} />
            </Field>
            <Field label={t("Location")}>
              <Input value={edit.location ?? ""} onChange={(e) => setEdit({ ...edit, location: e.target.value })} maxLength={255} />
            </Field>
            <div className="flex justify-end gap-2 sm:col-span-2">
              <Button variant="ghost" onClick={() => setEdit(null)}>
                {t("Cancel")}
              </Button>
              <Button variant="primary" type="submit">
                {t("Save")}
              </Button>
            </div>
          </form>
        ) : (
          <Button onClick={() => setEdit({ kind: "room", capacity: 0 })}>
            <I n="plus" className="h-4 w-4" />
            {t("Add a room or equipment")}
          </Button>
        )}
      </div>
    </Modal>
  );
}
