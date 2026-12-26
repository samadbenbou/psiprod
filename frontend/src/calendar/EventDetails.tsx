import { useState, type ReactNode } from "react";
import { cn } from "../lib/utils";
import { I } from "../suite/icons";
import { LOCALES, useLang } from "../suite/lang";
import { useSuite } from "../suite/session";
import { Button, Modal } from "../suite/ui";
import type { Scope } from "./EventModal";
import { ChecklistView } from "./Checklist";
import { StepsRing } from "./TaskParts";
import { Check, errorText, leadText } from "./form";
import { PeopleLine } from "./People";
import { CalIcon } from "./icons";
import { isLong, type Placed } from "./layout";
import { ruleText } from "./recurrence";
import { useT } from "./strings";
import { eventTitle } from "./TimeGrid";
import { DAY, fmt, hm, parseWall, zoneName } from "./time";
import type { CalItem, Calendar, GuestStatus, MailResult, Person, Step } from "./types";

export const STATUS: Record<GuestStatus, string> = { accepted: "Going", declined: "Not going", tentative: "Maybe", pending: "No answer yet" };
const STATUS_ICON: Record<GuestStatus, string> = { accepted: "check", declined: "x", tentative: "clock", pending: "clock" };

export function EventDetails({ e, people, calendar, mail, onClose, onEdit, onChanged, onUpdate }: { e: Placed; people: Person[]; calendar?: Calendar; mail: boolean; onClose: () => void; onEdit: () => void; /** New state of the task; the window stays open. */ onUpdate: (item: CalItem) => void; onChanged: (r?: { mail?: MailResult; text?: string }) => void }) {
  const t = useT();
  const lang = useLang();
  const { call, toast, user } = useSuite();
  const [deleting, setDeleting] = useState(false);
  const locale = LOCALES[lang];
  const day = (w: number) => fmt(w, locale, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const last = e.all_day ? e.to - DAY : e.to;
  const when = e.all_day ? (last > e.from ? `${day(e.from)} – ${day(last)}` : day(e.from)) : isLong(e) || hm(e.to) < hm(e.from) ? `${day(e.from)}, ${hm(e.from)} – ${day(e.to)}, ${hm(e.to)}` : `${day(e.from)}, ${hm(e.from)} – ${hm(e.to)}`;

  const run = async (fn: () => Promise<unknown>, text?: string) => {
    try {
      await fn();
      onChanged({ text });
    } catch (x) {
      toast(errorText(x, t), "err");
    }
  };
  const [ticking, setTicking] = useState<number | null>(null);
  const check = async (step: Step | null, done: boolean) => {
    setTicking(step?.id ?? 0);
    try {
      const { item } = await call<{ item: CalItem }>(`calendar/events/${e.id}/check`, { method: "POST", json: { item: step?.id, done } });
      onUpdate(item);
      if (item.done && !e.done) toast(t("Task done"));
    } catch (x) {
      toast(errorText(x, t), "err");
    }
    setTicking(null);
  };
  const steps = e.checklist ?? [];
  const chosen = people.filter((p) => e.people?.includes(p.id));
  const canFinish = !!e.can_check && !e.recurring && !(e.done && steps.length > 0);
  const host = e.organizer && (e.organizer.shared || e.organizer.email !== user.email) ? e.organizer : null;

  if (deleting) return <DeleteDialog e={e} mail={mail} onClose={() => setDeleting(false)} onDone={(r) => onChanged({ mail: r, text: t(e.kind === "task" ? "Task deleted" : "Event deleted") })} />;

  return (
    <Modal
      title={eventTitle(e, t)}
      onClose={onClose}
      footer={
        e.can_edit || canFinish ? (
          <div className="grid w-full auto-cols-fr grid-flow-col gap-2 sm:w-auto">
            {canFinish && <Action tone="green" icon={e.done ? "refresh" : "check"} label={e.done ? t("Not done yet") : t("Finish")} disabled={ticking !== null} onClick={() => void check(null, !e.done)} />}
            {e.can_edit && <Action tone="grey" icon="pencil" label={t("Edit")} onClick={onEdit} />}
            {e.can_edit && <Action tone="red" icon="trash" label={t("Delete")} onClick={() => setDeleting(true)} />}
          </div>
        ) : undefined
      }
    >
      <div className="space-y-4 text-sm">
        <Line icon="clock">
          <p className="font-medium first-letter:uppercase">{when}</p>
          {e.rrule && <p className="text-fg/65">{ruleText(e.rrule, parseWall(e.start_wall), lang, t)}</p>}
          {!e.all_day && e.timezone && e.start_wall.slice(11, 16) !== hm(e.from) && <p className="text-fg/65">{t("{time} in {zone}", { time: `${e.start_wall.slice(11, 16)} – ${e.end_wall.slice(11, 16)}`, zone: zoneName(e.timezone) })}</p>}
          {e.estimated && <p className="text-fg/65">{t("Estimated date: it depends on the moon sighting.")}</p>}
        </Line>
        {steps.length > 0 && (
          <Line icon="tasks">
            <p className="mb-1 flex items-center justify-between gap-3 font-medium">
              {t("Checklist")}
              <StepsRing done={steps.filter((s) => s.done).length} total={steps.length} />
            </p>
            <ChecklistView people={people} steps={steps} canCheck={!!e.can_check} busy={ticking} me={user.id} onCheck={(s) => void check(s, !s.done)} />
          </Line>
        )}
        {e.team && <Line icon="users">{chosen.length ? <PeopleLine people={chosen} size="h-7 w-7 text-xs" /> : t("Team task")}</Line>}
        {e.video_url && (
          <Line icon="video">
            <a href={e.video_url} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center rounded-lg bg-brand px-4 font-medium text-white hover:bg-brand-600">
              {t("Join the call")}
            </a>
            <p className="mt-1.5 break-all text-xs text-fg/60" dir="ltr">{e.video_url}</p>
          </Line>
        )}
        {e.link && (
          <Line icon="external">
            <a href={e.link} target="_blank" rel="noreferrer" className="font-medium text-brand-600 hover:underline">
              {t("Open in Google Calendar")}
            </a>
          </Line>
        )}
        {e.location && (
          <Line icon="pin">
            {/^https?:\/\//.test(e.location) ? (
              <a href={e.location} target="_blank" rel="noreferrer" className="break-all text-brand-600 hover:underline">{e.location}</a>
            ) : (
              <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(e.location)}`} target="_blank" rel="noreferrer" className="hover:underline">{e.location}</a>
            )}
          </Line>
        )}
        {e.resources.length > 0 && <Line icon="door">{e.resources.map((r) => r.name).join(", ")}</Line>}
        {e.client_name && <Line icon="user">{t("Client: {name}", { name: e.client_name })}</Line>}
        {e.description && (
          <Line icon="alignLeft">
            <p className="whitespace-pre-line break-words">{e.description}</p>
          </Line>
        )}
        {(e.attendees.length > 0 || host) && (
          <Line icon="users">
            <ul className="space-y-1.5">
              {host && (
                <li>
                  {host.name} <span className="text-fg/60">({t("organiser")})</span>
                </li>
              )}
              {e.attendees.map((a) => (
                <li key={a.email}>
                  <span className="flex items-baseline gap-2">
                    <span className="min-w-0 truncate">{a.name || a.email}</span>
                    <span className={cn("flex shrink-0 items-center gap-1 text-xs", a.status === "accepted" ? "text-emerald-700" : a.status === "declined" ? "text-danger" : "text-fg/60")}>
                      <I n={STATUS_ICON[a.status]} className="h-3 w-3 self-center" />
                      {t(STATUS[a.status])}
                    </span>
                  </span>
                  {a.comment && <span className="block text-xs text-fg/65">“{a.comment}”</span>}
                </li>
              ))}
            </ul>
          </Line>
        )}
        {e.reminders.length > 0 && <Line icon="bell">{e.reminders.map((r) => `${leadText(r.minutes, t)}${r.method === "email" ? ` (${t("Email")})` : ""}`).join(", ")}</Line>}
        {calendar && (
          <Line icon="calendar">
            {calendar.kind === "personal" && !calendar.is_default ? calendar.name : t(calendar.name)}
            {e.is_private && <span className="text-fg/60"> · {t("Private")}</span>}
          </Line>
        )}
        {e.my_status && e.id && (
          <div className="rounded-xl border border-fg/[0.07] p-3">
            <p className="mb-2 font-semibold">{t("Will you attend?")}</p>
            <div className="flex flex-wrap gap-2">
              {(["accepted", "tentative", "declined"] as const).map((x) => (
                <Button key={x} variant={e.my_status === x ? "primary" : "outline"} className="!h-9" onClick={() => void run(() => call(`calendar/events/${e.id}/rsvp`, { method: "POST", json: { status: x } }), t("Answer saved"))}>
                  {t({ accepted: "Yes", tentative: "Maybe", declined: "No" }[x])}
                </Button>
              ))}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}

const TONES = {
  green: "bg-emerald-500/15 text-emerald-700 hover:bg-emerald-500/25 dark:bg-emerald-500/20 dark:text-emerald-400",
  grey: "bg-fg/[0.08] text-fg hover:bg-fg/[0.14]",
  red: "bg-brand/15 text-brand-600 hover:bg-brand/25 dark:bg-brand/25 dark:text-[#ff8a8b]",
};

/** Buttons of the same width, side by side: icon above the word on phones, before it on computers. */
function Action({ tone, icon, label, ...p }: { tone: keyof typeof TONES; icon: string; label: string; disabled?: boolean; onClick: () => void }) {
  return (
    <button type="button" {...p} className={cn("flex min-h-14 min-w-0 flex-col items-center justify-center gap-1 rounded-xl px-2 py-2 text-center text-[13px] font-semibold leading-tight disabled:opacity-50 sm:min-h-10 sm:flex-row sm:gap-2 sm:px-5 sm:text-sm", TONES[tone])}>
      <I n={icon} className="h-5 w-5 shrink-0 sm:h-4 sm:w-4" />
      {label}
    </button>
  );
}

function Line({ icon, children }: { icon: string; children: ReactNode }) {
  return (
    <div className="flex gap-3">
      {["pin", "video", "door", "external", "tasks"].includes(icon) ? <CalIcon n={icon} className="mt-0.5 h-4 w-4 shrink-0 text-fg/60" /> : <I n={icon} className="mt-0.5 h-4 w-4 shrink-0 text-fg/60" />}
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

export function ScopeDialog({ title, onPick, onClose }: { title: string; onPick: (s: Scope) => void; onClose: () => void }) {
  const t = useT();
  return (
    <Modal title={title} onClose={onClose}>
      <div className="space-y-2">
        {(
          [
            ["this", "Only this one"],
            ["following", "This one and the following"],
            ["all", "All of them"],
          ] as const
        ).map(([s, label]) => (
          <Button key={s} onClick={() => onPick(s)} className="w-full">
            {t(label)}
          </Button>
        ))}
      </div>
    </Modal>
  );
}

function DeleteDialog({ e, mail, onClose, onDone }: { e: Placed; mail: boolean; onClose: () => void; onDone: (r: MailResult) => void }) {
  const t = useT();
  const { call, toast } = useSuite();
  const [notify, setNotify] = useState(true);
  const [busy, setBusy] = useState(false);
  const go = async (scope: Scope) => {
    setBusy(true);
    const q = new URLSearchParams({ scope, ...(e.recurring && e.original_start ? { original_start: e.original_start } : {}), ...(notify && mail && e.attendees.length ? { notify: "1" } : {}) });
    try {
      onDone((await call<{ mail: MailResult }>(`calendar/events/${e.id}?${q}`, { method: "DELETE" })).mail);
    } catch (x) {
      toast(errorText(x, t), "err");
      setBusy(false);
    }
  };
  return (
    <Modal center title={t(e.kind === "task" ? "Delete this task?" : "Delete this event?")} onClose={onClose}>
      <p className="mb-4 text-sm text-fg/75">{eventTitle(e, t)}</p>
      {e.attendees.length > 0 && mail && (
        <div className="mb-4">
          <Check checked={notify} onChange={setNotify}>
            {t("Email the cancellation to guests")}
          </Check>
        </div>
      )}
      <div className="space-y-2">
        {e.recurring ? (
          <>
            <Button disabled={busy} className="w-full" onClick={() => void go("this")}>{t("Only this one")}</Button>
            {e.rrule && <Button disabled={busy} className="w-full" onClick={() => void go("following")}>{t("This one and the following")}</Button>}
            <Button disabled={busy} variant="danger" className="w-full border border-danger/40" onClick={() => void go("all")}>{t("All of them")}</Button>
          </>
        ) : (
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={onClose}>{t("Cancel")}</Button>
            <Button disabled={busy} variant="danger" className="border border-danger/40" onClick={() => void go("all")}>{t("Delete")}</Button>
          </div>
        )}
      </div>
    </Modal>
  );
}
