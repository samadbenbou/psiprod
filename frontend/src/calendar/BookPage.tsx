import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useParams, useSearchParams } from "react-router";
import { ApiError, api } from "../lib/api";
import { isPhone } from "../lib/phone";
import { cn } from "../lib/utils";
import { I } from "../suite/icons";
import { LOCALES, useLang, type Lang } from "../suite/lang";
import { Button, Field, Input, Notice, PhoneField, Spinner } from "../suite/ui";
import { Select, Textarea } from "./form";
import { CalIcon } from "./icons";
import { MiniMonth } from "./MiniMonth";
import { PublicFrame, whenText } from "./PublicFrame";
import { useT } from "./strings";
import { DAY, addMonths, browserZone, fmt, hm, startOfDay, startOfMonth, toWall, zoneList, zoneName } from "./time";
import type { GuestStatus } from "./types";

type Page = { slug: string; title: string; description: string; duration: number; timezone: string; max_days: number; location_type: "video" | "phone" | "place"; location: string; host: string };
type Booking = { token: string; status: "confirmed" | "cancelled"; name: string; email: string; lang: Lang; timezone: string; title: string; host: string; slug: string | null; start: string; end: string; location: string; video_url: string };

const Card = ({ children, className }: { children: ReactNode; className?: string }) => <div className={cn("rounded-2xl border border-fg/[0.07] bg-surface p-5 shadow-[0_1px_2px_rgba(0,0,0,0.03)] sm:p-7", className)}>{children}</div>;
const linkButton = "inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-fg/10 bg-surface px-4 text-sm font-medium hover:bg-fg/[0.03]";

function Missing({ text }: { text: string }) {
  const t = useT();
  return (
    <Card className="mx-auto mt-8 max-w-md text-center">
      <I n="calendar" className="mx-auto h-8 w-8 text-fg/40" />
      <h1 className="mt-3 text-lg font-semibold">{text}</h1>
      <a href="https://psiprod.com" className="mt-3 inline-block text-sm font-semibold text-brand-600 hover:underline">
        {t("Go to psiprod.com")}
      </a>
    </Card>
  );
}
const Loading = () => (
  <div className="grid place-items-center py-24">
    <Spinner />
  </div>
);

/** Month, then the open times of the chosen day, in the visitor's own time zone. */
function SlotPicker({ page, booking, value, onChange, tz, onTz, version }: { page: Page; booking?: string; value: string | null; onChange: (v: string | null) => void; tz: string; onTz: (tz: string) => void; version: number }) {
  const t = useT();
  const lang = useLang();
  const locale = LOCALES[lang];
  const now = toWall(Date.now(), tz);
  const [month, setMonth] = useState(startOfMonth(now));
  const [slots, setSlots] = useState<Map<number, string[]>>(new Map());
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [day, setDay] = useState<number | null>(null);
  const browsed = useRef(false);

  useEffect(() => {
    let alive = true;
    setState("loading");
    const from = Math.max(month, startOfDay(now));
    const q = new URLSearchParams({ from: new Date(from).toISOString(), days: "31", ...(booking ? { booking } : {}) });
    api<{ slots: string[] }>(`calendar/public/book/${encodeURIComponent(page.slug)}/slots?${q}`)
      .then((r) => {
        if (!alive) return;
        const map = new Map<number, string[]>();
        for (const s of r.slots) {
          const w = toWall(Date.parse(s), tz);
          if (startOfMonth(w) !== month) continue;
          const d = startOfDay(w);
          map.set(d, [...(map.get(d) || []), s]);
        }
        // Nothing left this month: open on the first month that has a free time.
        if (!map.size && !browsed.current && month < now + page.max_days * DAY && addMonths(month, 1) < now + page.max_days * DAY) return setMonth(addMonths(month, 1));
        browsed.current = true;
        setSlots(map);
        setDay((d) => (d !== null && map.has(d) ? d : [...map.keys()][0] ?? null));
        setState("ready");
      })
      .catch(() => alive && setState("error"));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [month, tz, page.slug, booking, version]);

  const list = day === null ? [] : slots.get(day) || [];
  return (
    <div className="grid gap-6 md:grid-cols-[320px_1fr]">
      <div>
        <MiniMonth
          big
          value={day}
          now={now}
          first={1}
          enabled={(d) => slots.has(d)}
          onPick={(d) => {
            setDay(d);
            onChange(null);
          }}
          onMonth={(m) => {
            browsed.current = true;
            setSlots(new Map());
            setDay(null);
            onChange(null);
            setMonth(m);
          }}
        />
        <label className="mt-4 flex items-center gap-2 text-sm text-fg/70">
          <I n="clock" className="h-4 w-4 shrink-0" />
          <span className="sr-only">{t("Time zone")}</span>
          <Select value={tz} onChange={(e) => onTz(e.target.value)} className="!h-9">
            {zoneList(tz).map((z) => (
              <option key={z} value={z}>
                {z === "Africa/Casablanca" ? "Casablanca" : z.replace(/_/g, " ")}
              </option>
            ))}
          </Select>
        </label>
      </div>
      <div aria-live="polite" aria-busy={state === "loading"}>
        {state === "error" ? (
          <Notice>{t("Network error. Check your connection and try again.")}</Notice>
        ) : state === "loading" ? (
          <Spinner />
        ) : day === null ? (
          <p className="text-sm text-fg/70">{t("No free time this month. Try the next one.")}</p>
        ) : (
          <>
            <h2 className="mb-3 font-semibold first-letter:uppercase">{fmt(day, locale, { weekday: "long", day: "numeric", month: "long" })}</h2>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
              {list.map((s) => (
                <button key={s} type="button" aria-pressed={value === s} onClick={() => onChange(s)} className={cn("h-11 rounded-lg border text-sm font-semibold tabular-nums", value === s ? "border-brand bg-brand text-white" : "border-fg/[0.16] hover:border-brand hover:bg-brand/10")}>
                  {hm(toWall(Date.parse(s), tz))}
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

const PLACE = { video: "Video call", phone: "Phone call", place: "In person" };

function Head({ page }: { page: Page }) {
  const t = useT();
  return (
    <div className="mb-6">
      <p className="text-sm text-fg/65">{page.host}</p>
      <h1 className="mt-0.5 text-2xl font-semibold tracking-tight">{page.title}</h1>
      <p className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-fg/75">
        <span className="flex items-center gap-1.5">
          <I n="clock" className="h-4 w-4" />
          {t("{n} min", { n: page.duration })}
        </span>
        <span className="flex items-center gap-1.5">
          {page.location_type === "video" ? <CalIcon n="video" className="h-4 w-4" /> : page.location_type === "place" ? <CalIcon n="pin" className="h-4 w-4" /> : <I n="devices" className="h-4 w-4" />}
          {page.location || t(PLACE[page.location_type])}
        </span>
      </p>
      {page.description && <p className="mt-3 max-w-2xl whitespace-pre-line text-sm leading-relaxed text-fg/80">{page.description}</p>}
    </div>
  );
}

export function BookPage() {
  return (
    <PublicFrame>
      <Book />
    </PublicFrame>
  );
}

function Book() {
  const t = useT();
  const lang = useLang();
  const { slug = "" } = useParams();
  const [page, setPage] = useState<Page | null | undefined>(undefined);
  const [tz, setTz] = useState(browserZone);
  const [slot, setSlot] = useState<string | null>(null);
  const [details, setDetails] = useState(false);
  const [v, setV] = useState({ name: "", email: "", phone: "", company: "", notes: "", website: "" });
  const [bad, setBad] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);
  const [done, setDone] = useState<Booking | null>(null);

  useEffect(() => {
    api<{ page: Page }>(`calendar/public/book/${encodeURIComponent(slug)}`).then(
      (r) => {
        setPage(r.page);
        document.title = `${r.page.title} | PSIPROD`;
      },
      () => setPage(null),
    );
  }, [slug]);

  if (page === undefined) return <Loading />;
  if (page === null) return <Missing text={t("This booking page is closed or does not exist.")} />;
  if (done) return <Confirmed booking={done} />;

  const field = (k: keyof typeof v) => ({ value: v[k], onChange: (e: { target: { value: string } }) => setV({ ...v, [k]: e.target.value }) });
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!slot) return;
    setError("");
    if (v.phone && !isPhone(v.phone)) return setBad({ phone: "invalid" });
    setBusy(true);
    setBad({});
    try {
      const r = await api<{ booking: Booking }>(`calendar/public/book/${encodeURIComponent(slug)}`, { method: "POST", json: { ...v, start: slot, lang, timezone: tz } });
      window.scrollTo(0, 0);
      if (r.booking) setDone(r.booking);
    } catch (x) {
      const code = x instanceof ApiError ? String(x.data.error) : "";
      if (code === "slot_taken") {
        setError(t("This time has just been taken. Please choose another one."));
        setSlot(null);
        setDetails(false);
        setVersion((n) => n + 1);
      } else if (code === "validation") setBad(((x as ApiError).data.fields || {}) as Record<string, string>);
      else setError(code === "too_many_requests" ? t("Too many requests. Please try again later.") : code ? t("Something went wrong. Please try again.") : t("Network error. Check your connection and try again."));
      setBusy(false);
    }
  };

  return (
    <Card>
      <Head page={page} />
      {error && (
        <div className="mb-5">
          <Notice>{error}</Notice>
        </div>
      )}
      {!details ? (
        <>
          <SlotPicker page={page} value={slot} onChange={setSlot} tz={tz} onTz={setTz} version={version} />
          <div className="mt-6 flex justify-end border-t border-fg/[0.08] pt-5">
            <Button variant="primary" className="h-11 w-full sm:w-auto" disabled={!slot} onClick={() => (setDetails(true), setError(""))}>
              {t("Continue")}
            </Button>
          </div>
        </>
      ) : (
        <form onSubmit={submit} className="max-w-xl space-y-4" noValidate>
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-brand/10 px-4 py-3 text-sm">
            <span className="font-semibold first-letter:uppercase">{whenText({ start: slot!, end: new Date(Date.parse(slot!) + page.duration * 60000).toISOString() }, tz, lang)}</span>
            <button type="button" onClick={() => setDetails(false)} className="font-semibold text-brand-600 hover:underline">
              {t("Change")}
            </button>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t("Your name")} error={bad.name && t("Enter your name.")}>
              <Input {...field("name")} autoComplete="name" autoFocus required maxLength={190} />
            </Field>
            <Field label={t("Your email")} error={bad.email && t("Enter a valid email address.")}>
              <Input {...field("email")} type="email" autoComplete="email" dir="ltr" required maxLength={190} />
            </Field>
            <Field label={page.location_type === "phone" ? t("Phone number we should call") : t("Phone (optional)")} htmlFor="book-phone" error={bad.phone && t("Enter a valid phone number.")}>
              <PhoneField id="book-phone" country="auto" value={v.phone} onChange={(phone) => setV({ ...v, phone })} invalid={!!bad.phone} />
            </Field>
            <Field label={t("Company (optional)")}>
              <Input {...field("company")} autoComplete="organization" maxLength={190} />
            </Field>
          </div>
          <Field label={t("What would you like to talk about? (optional)")}>
            <Textarea {...field("notes")} maxLength={2000} rows={3} />
          </Field>
          <input {...field("website")} name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="absolute -start-[9999px] h-0 w-0 opacity-0" />
          <Button type="submit" variant="primary" className="h-11 w-full sm:w-auto" disabled={busy}>
            {busy ? t("One moment…") : t("Confirm the booking")}
          </Button>
        </form>
      )}
    </Card>
  );
}

function googleLink(b: { title: string; start: string; end: string; location?: string; video_url?: string }) {
  const z = (s: string) => new Date(s).toISOString().replace(/[-:]|\.\d+/g, "");
  return `https://calendar.google.com/calendar/render?${new URLSearchParams({ action: "TEMPLATE", text: b.title, dates: `${z(b.start)}/${z(b.end)}`, location: b.video_url || b.location || "" })}`;
}

function Details({ booking: b }: { booking: Booking }) {
  const t = useT();
  const lang = useLang();
  return (
    <dl className="space-y-3 text-sm">
      <div className="flex gap-3">
        <I n="calendar" className="mt-0.5 h-4 w-4 shrink-0 text-fg/60" />
        <dd className={cn("font-medium first-letter:uppercase", b.status === "cancelled" && "line-through")}>{whenText(b, b.timezone, lang)}</dd>
      </div>
      <div className="flex gap-3">
        <I n="user" className="mt-0.5 h-4 w-4 shrink-0 text-fg/60" />
        <dd>{b.host}</dd>
      </div>
      {b.video_url && b.status === "confirmed" && (
        <div className="flex gap-3">
          <CalIcon n="video" className="mt-0.5 h-4 w-4 shrink-0 text-fg/60" />
          <dd className="min-w-0">
            <a href={b.video_url} target="_blank" rel="noreferrer" className="break-all font-semibold text-brand-600 hover:underline">
              {t("Join the call")}
            </a>
          </dd>
        </div>
      )}
      {b.location && (
        <div className="flex gap-3">
          <CalIcon n="pin" className="mt-0.5 h-4 w-4 shrink-0 text-fg/60" />
          <dd dir="auto">{b.location}</dd>
        </div>
      )}
    </dl>
  );
}

const Calendars = ({ b }: { b: Booking }) => {
  const t = useT();
  return (
    <div className="flex flex-wrap gap-2">
      <a href={googleLink(b)} target="_blank" rel="noreferrer" className={linkButton}>
        <I n="calendarPlus" className="h-4 w-4" />
        Google
      </a>
      <a href={`/api/calendar/public/booking/${b.token}/event.ics`} className={linkButton}>
        <I n="calendarPlus" className="h-4 w-4" />
        {t("Apple or Outlook")}
      </a>
    </div>
  );
};

function Confirmed({ booking }: { booking: Booking }) {
  const t = useT();
  return (
    <Card className="mx-auto max-w-xl">
      <span className="grid h-11 w-11 place-items-center rounded-full bg-emerald-600 text-white">
        <I n="check" className="h-5 w-5" />
      </span>
      <h1 className="mt-4 text-2xl font-semibold tracking-tight">{t("Your meeting is booked")}</h1>
      <p className="mb-6 mt-1 text-sm text-fg/75">{t("A confirmation is on its way to {email}.", { email: booking.email })}</p>
      <h2 className="mb-3 font-semibold">{booking.title}</h2>
      <Details booking={booking} />
      <div className="mt-6 border-t border-fg/[0.08] pt-5">
        <p className="mb-2 text-sm font-semibold">{t("Add it to your calendar")}</p>
        <Calendars b={booking} />
        <a href={`/booking/${booking.token}`} className="mt-5 inline-block text-sm font-semibold text-brand-600 hover:underline">
          {t("Move or cancel this meeting")}
        </a>
      </div>
    </Card>
  );
}

/** /booking/<token>: the visitor's own booking, from the confirmation e-mail. */
export function ManageBooking() {
  const { token = "" } = useParams();
  const [booking, setBooking] = useState<Booking | null | undefined>(undefined);
  useEffect(() => {
    api<{ booking: Booking }>(`calendar/public/booking/${encodeURIComponent(token)}`).then(
      (r) => {
        setBooking(r.booking);
        document.title = `${r.booking.title} | PSIPROD`;
      },
      () => setBooking(null),
    );
  }, [token]);
  return <PublicFrame preferred={booking?.lang}>{booking === undefined ? <Loading /> : <Manage booking={booking} setBooking={setBooking} />}</PublicFrame>;
}

function Manage({ booking: b, setBooking }: { booking: Booking | null; setBooking: (b: Booking) => void }) {
  const t = useT();
  const [mode, setMode] = useState<"" | "cancel" | "move">("");
  const [page, setPage] = useState<Page | null>(null);
  const [slot, setSlot] = useState<string | null>(null);
  const [tz, setTz] = useState(b?.timezone || browserZone());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [moved, setMoved] = useState(false);
  const [version, setVersion] = useState(0);
  const slug = b?.slug;
  useEffect(() => {
    if (mode === "move" && slug) api<{ page: Page }>(`calendar/public/book/${encodeURIComponent(slug)}`).then((r) => setPage(r.page), () => setError(t("Something went wrong. Please try again.")));
  }, [mode, slug, t]);
  if (!b) return <Missing text={t("This booking was not found.")} />;
  const past = Date.parse(b.start) < Date.now();
  const act = async (json: Record<string, unknown>) => {
    setBusy(true);
    setError("");
    try {
      setBooking((await api<{ booking: Booking }>(`calendar/public/booking/${b.token}`, { method: "POST", json })).booking);
      setMode("");
      setMoved(json.action === "move");
      window.scrollTo(0, 0);
    } catch (x) {
      const code = x instanceof ApiError ? String(x.data.error) : "";
      setError(code === "slot_taken" ? t("This time has just been taken. Please choose another one.") : code === "already_started" ? t("This meeting has already started.") : t("Something went wrong. Please try again."));
      if (code === "slot_taken") {
        setSlot(null);
        setVersion((n) => n + 1);
      }
    }
    setBusy(false);
  };
  return (
    <Card className={cn("mx-auto", mode === "move" ? "max-w-4xl" : "max-w-xl")}>
      <h1 className="text-2xl font-semibold tracking-tight">{b.title}</h1>
      <p className={cn("mb-6 mt-1 text-sm font-medium", b.status === "cancelled" ? "text-danger" : "text-emerald-700")} role="status">
        {b.status === "cancelled" ? t("Cancelled") : moved ? t("Your meeting has been moved.") : t("Confirmed")}
      </p>
      {error && (
        <div className="mb-5">
          <Notice>{error}</Notice>
        </div>
      )}
      <Details booking={b} />
      {b.status === "cancelled"
        ? slug && (
            <a href={`/book/${slug}`} className={cn(linkButton, "mt-6")}>
              {t("Choose another time")}
            </a>
          )
        : !past && (
            <div className="mt-6 border-t border-fg/[0.08] pt-5">
              {mode === "" && (
                <div className="space-y-5">
                  <Calendars b={b} />
                  <div className="flex flex-wrap gap-2">
                    {slug && <Button onClick={() => setMode("move")}>{t("Choose another time")}</Button>}
                    <Button variant="danger" onClick={() => setMode("cancel")}>
                      {t("Cancel the meeting")}
                    </Button>
                  </div>
                </div>
              )}
              {mode === "cancel" && (
                <div>
                  <p className="mb-3 text-sm font-semibold">{t("Do you want to cancel this meeting?")}</p>
                  <div className="flex flex-wrap gap-2">
                    <Button variant="danger" className="border border-danger/40" disabled={busy} onClick={() => void act({ action: "cancel" })}>
                      {t("Yes, cancel it")}
                    </Button>
                    <Button onClick={() => setMode("")}>{t("Keep it")}</Button>
                  </div>
                </div>
              )}
              {mode === "move" &&
                (page ? (
                  <>
                    <SlotPicker page={page} booking={b.token} value={slot} onChange={setSlot} tz={tz} onTz={setTz} version={version} />
                    <div className="mt-6 flex justify-end gap-2">
                      <Button variant="ghost" onClick={() => setMode("")}>
                        {t("Keep it")}
                      </Button>
                      <Button variant="primary" disabled={!slot || busy} onClick={() => void act({ action: "move", start: slot })}>
                        {t("Move the meeting")}
                      </Button>
                    </div>
                  </>
                ) : (
                  <Spinner />
                ))}
            </div>
          )}
    </Card>
  );
}

type Rsvp = {
  event: { title: string; description: string; location: string; video_url: string; all_day: boolean; timezone: string; start: string; end: string; recurring: boolean; cancelled: boolean; host: string };
  guest: { email: string; name: string; status: GuestStatus; comment: string };
  lang: Lang;
};

/** /rsvp/<token>?r=accepted: the answer is only saved by a click, because mail scanners open links by themselves. */
export function RsvpPage() {
  const { token = "" } = useParams();
  const [data, setData] = useState<Rsvp | null | undefined>(undefined);
  const path = `calendar/public/rsvp/${encodeURIComponent(token)}`;
  useEffect(() => {
    api<Rsvp>(path).then(
      (r) => {
        setData(r);
        document.title = `${r.event.title} | PSIPROD`;
      },
      () => setData(null),
    );
  }, [path]);
  const answer = useCallback(async (status: string, comment: string) => setData(await api<Rsvp>(path, { method: "POST", json: { status, comment } })), [path]);
  return <PublicFrame preferred={data?.lang}>{data === undefined ? <Loading /> : <Answer data={data} token={token} send={answer} />}</PublicFrame>;
}

const ANSWERS = [
  ["accepted", "Yes"],
  ["tentative", "Maybe"],
  ["declined", "No"],
] as const;

function Answer({ data, token, send }: { data: Rsvp | null; token: string; send: (s: string, c: string) => Promise<void> }) {
  const t = useT();
  const lang = useLang();
  const [params] = useSearchParams();
  const asked = ANSWERS.find(([s]) => s === params.get("r"))?.[0];
  const [status, setStatus] = useState<string>(asked ?? (data && data.guest.status !== "pending" ? data.guest.status : ""));
  const [comment, setComment] = useState(data?.guest.comment ?? "");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  const tz = useMemo(browserZone, []);
  if (!data) return <Missing text={t("This invitation was not found.")} />;
  const { event: e, guest } = data;
  const submit = async (ev: FormEvent) => {
    ev.preventDefault();
    if (!status) return;
    setBusy(true);
    setError("");
    try {
      await send(status, comment);
      setSaved(true);
    } catch {
      setError(t("Something went wrong. Please try again."));
    }
    setBusy(false);
  };
  return (
    <Card className="mx-auto max-w-xl">
      <p className="text-sm text-fg/65">{t("{name} invites you", { name: e.host })}</p>
      <h1 className="mt-0.5 text-2xl font-semibold tracking-tight">{e.title}</h1>
      <div className="mt-4 space-y-2.5 text-sm">
        <p className={cn("flex gap-3 font-medium", e.cancelled && "line-through")}>
          <I n="calendar" className="mt-0.5 h-4 w-4 shrink-0 text-fg/60" />
          <span className="first-letter:uppercase">
            {whenText(e, tz, lang)}
            {e.recurring && ` · ${t("repeats")}`}
          </span>
        </p>
        {!e.all_day && zoneName(tz) !== zoneName(e.timezone) && <p className="ps-7 text-fg/65">{whenText(e, e.timezone, lang)}</p>}
        {e.location && (
          <p className="flex gap-3">
            <CalIcon n="pin" className="mt-0.5 h-4 w-4 shrink-0 text-fg/60" />
            {e.location}
          </p>
        )}
        {e.video_url && !e.cancelled && (
          <p className="flex gap-3">
            <CalIcon n="video" className="mt-0.5 h-4 w-4 shrink-0 text-fg/60" />
            <a href={e.video_url} target="_blank" rel="noreferrer" className="font-semibold text-brand-600 hover:underline">
              {t("Join the call")}
            </a>
          </p>
        )}
        {e.description && <p className="whitespace-pre-line break-words pt-1 text-fg/80">{e.description}</p>}
      </div>
      {e.cancelled ? (
        <p className="mt-6 font-semibold text-danger">{t("This event was cancelled.")}</p>
      ) : (
        <form onSubmit={submit} className="mt-6 space-y-4 border-t border-fg/[0.08] pt-5">
          {error && <Notice>{error}</Notice>}
          <fieldset>
            <legend className="mb-2 text-sm font-semibold">{t("Will you attend?")}</legend>
            <div className="grid grid-cols-3 gap-2">
              {ANSWERS.map(([s, label]) => (
                <button key={s} type="button" aria-pressed={status === s} onClick={() => (setStatus(s), setSaved(false))} className={cn("h-11 rounded-lg border text-sm font-semibold", status === s ? "border-brand bg-brand text-white" : "border-fg/[0.16] hover:bg-fg/[0.05]")}>
                  {t(label)}
                </button>
              ))}
            </div>
          </fieldset>
          <Field label={t("Message (optional)")}>
            <Input value={comment} maxLength={500} onChange={(x) => (setComment(x.target.value), setSaved(false))} />
          </Field>
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" variant="primary" className="h-11" disabled={!status || busy || saved}>
              {t("Send my answer")}
            </Button>
            {saved && (
              <span role="status" className="flex items-center gap-1.5 text-sm font-semibold text-emerald-700">
                <I n="check" className="h-4 w-4" />
                {t("Answer saved")}
              </span>
            )}
          </div>
          <p className="text-xs text-fg/60">
            {t("Answering as {email}", { email: guest.email })}
            {" · "}
            <a href={`/api/calendar/public/rsvp/${token}/event.ics`} className="underline">
              {t("Add it to your calendar")}
            </a>
          </p>
        </form>
      )}
    </Card>
  );
}
