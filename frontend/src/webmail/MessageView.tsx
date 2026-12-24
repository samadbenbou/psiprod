import { useMemo, useState } from "react";
import { cn } from "../lib/utils";
import { I } from "../suite/icons";
import { LOCALES, useLang } from "../suite/lang";
import { Avatar, Button, IconButton } from "../suite/ui";
import { detectDates, type FoundDate } from "./dates";
import { EventModal } from "./EventModal";
import { formatBytes, formatFull, utcDate } from "./format";
import { HtmlBody, TextBody } from "./MessageBody";
import { ActionButtons, MoveSelect, actionsFor } from "./MessageList";
import { useT } from "./strings";
import { TranslateBar, type Translation } from "./TranslateBar";
import type { Category, EmailFull, Folder, MailAction, Place } from "./types";

export function MessageView({
  email, thread, place, folders, showBack, onBack, onReply, onAction, onStar, onUnsubscribe, onCancelSchedule, onReschedule,
}: {
  email: EmailFull;
  thread: EmailFull[];
  place: Place;
  folders: Folder[];
  showBack: boolean;
  onBack: () => void;
  onReply: (m: EmailFull, all: boolean) => void;
  onAction: (a: MailAction, folderId?: number) => void;
  onStar: (m: EmailFull) => void;
  onUnsubscribe: (m: EmailFull) => void;
  onCancelSchedule: () => void;
  onReschedule: () => void;
}) {
  const t = useT();
  const locale = LOCALES[useLang()];
  const [event, setEvent] = useState<{ email: EmailFull; found: FoundDate } | null>(null);
  const [opened, setOpened] = useState<Set<number>>(new Set());
  const last = thread[thread.length - 1];
  const lastIn = [...thread].reverse().find((m) => m.direction === "inbound") ?? last;
  const movable = !["trash", "spam", "scheduled", "drafts"].includes(place.folder);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 flex-wrap items-center border-b border-fg/[0.06] px-2 py-1.5 md:px-4">
        <IconButton icon="back" label={t("Back to messages")} onClick={onBack} className={showBack ? undefined : "md:hidden"} />
        <ActionButtons actions={actionsFor(place).filter(([a]) => a !== "read")} onAction={onAction} />
        {movable && <MoveSelect folders={folders.filter((f) => f.id !== place.id)} category={place.folder === "inbox" && email.direction === "inbound" ? ((email.category || "primary") as Category) : undefined} onMove={(id) => onAction("move", id)} onCategory={onAction} />}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-5 pt-5 md:px-6 lg:pb-24">
        <div className="mx-auto max-w-4xl">
          <h1 className="text-xl font-bold tracking-tight" dir="auto">{email.subject || t("(no subject)")}</h1>
          {email.folder === "scheduled" && email.scheduled_send_at && (
            <div className="mt-4 flex flex-wrap items-center gap-2 rounded-xl border border-brand/50 bg-brand/10 px-4 py-3 text-sm">
              <I n="clock" className="h-4 w-4 shrink-0" />
              <span className="flex-1">{t("This message will be sent on {date}.", { date: formatFull(email.scheduled_send_at, locale) })}</span>
              <Button onClick={onReschedule}>{t("Change time")}</Button>
              <Button onClick={onCancelSchedule}>{t("Cancel sending")}</Button>
            </div>
          )}
          {thread.map((m) =>
            m.id === email.id || m.id === last.id || opened.has(m.id) ? (
              <Message key={m.id} m={m} onStar={() => onStar(m)} onUnsubscribe={() => onUnsubscribe(m)} onDate={(found) => setEvent({ email: m, found })} />
            ) : (
              <button key={m.id} type="button" onClick={() => setOpened(new Set(opened).add(m.id))} className="mt-3 flex w-full items-center gap-3 rounded-xl border border-fg/[0.1] px-4 py-3 text-start text-sm hover:bg-fg/[0.04]">
                <Avatar email={m.from_address} plain={m.folder === "spam"} className="h-7 w-7 text-xs" />
                <span className="shrink-0 font-semibold">{m.from_name || m.from_address}</span>
                <span className="min-w-0 flex-1 truncate text-fg/60">{(m.body_text || "").slice(0, 160)}</span>
                <span className="shrink-0 text-xs text-fg/60">{formatFull(m.created_at, locale)}</span>
              </button>
            ),
          )}
          {!["scheduled", "drafts"].includes(email.folder) && (
            <div className="mt-6 flex flex-wrap gap-2">
              <Button onClick={() => onReply(lastIn, false)}><I n="reply" className="h-4 w-4" />{t("Reply")}</Button>
              {lastIn.cc_addresses || lastIn.to_addresses.includes(",") ? <Button onClick={() => onReply(lastIn, true)}><I n="users" className="h-4 w-4" />{t("Reply to all")}</Button> : null}
            </div>
          )}
        </div>
      </div>
      {event && <EventModal email={event.email} found={event.found} onClose={() => setEvent(null)} />}
    </div>
  );
}

function Message({ m, onStar, onDate, onUnsubscribe }: { m: EmailFull; onStar: () => void; onUnsubscribe: () => void; onDate: (d: FoundDate) => void }) {
  const t = useT();
  const locale = LOCALES[useLang()];
  const base = useMemo(() => utcDate(m.created_at), [m.created_at]);
  const incoming = m.direction === "inbound";
  const dates = useMemo(() => (incoming ? detectDates(`${m.subject || ""}\n${m.body_text || ""}`, base, 5) : []), [m, base, incoming]);
  const [translation, setTranslation] = useState<Translation | null>(null);
  const label = (d: FoundDate) => new Date(`${d.date}T${d.time || "12:00"}`).toLocaleString(locale, { weekday: "short", day: "numeric", month: "short", ...(d.time ? { hour: "2-digit", minute: "2-digit" } : {}) });

  return (
    <article className="mt-5">
      <header className="flex items-start gap-3">
        <Avatar email={m.from_address} plain={m.folder === "spam"} className="h-10 w-10 text-sm" />
        <div className="min-w-0 flex-1 text-xs text-fg/60">
          <p className="truncate text-sm text-fg">
            <span className="font-semibold">{m.from_name || m.from_address}</span>
            {m.from_name && <span className="ms-2 text-xs text-fg/60" dir="ltr">{m.from_address}</span>}
          </p>
          {m.can_unsubscribe && incoming && <button type="button" onClick={onUnsubscribe} className="mt-0.5 font-medium text-brand-600 hover:underline">{t("Unsubscribe")}</button>}
          <p className="mt-0.5 break-words">{t("To: {name}", { name: m.to_addresses })}</p>
          {m.cc_addresses && <p className="break-words">{t("Cc")}: {m.cc_addresses}</p>}
          {m.bcc_addresses && <p className="break-words">{t("Bcc")}: {m.bcc_addresses}</p>}
        </div>
        <span className="shrink-0 pt-1 text-xs text-fg/60">{formatFull(m.created_at, locale)}</span>
        <button type="button" onClick={onStar} aria-label={t(m.is_starred ? "Remove star" : "Add star")} aria-pressed={m.is_starred} className={m.is_starred ? "text-amber-400" : "text-fg/45 hover:text-fg"}>
          <I n="star" className="mt-1 h-4 w-4" fill={m.is_starred ? "currentColor" : "none"} />
        </button>
      </header>

      {dates.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {dates.map((d) => (
            <button key={d.index} type="button" onClick={() => onDate(d)} title={t("Add to calendar")} className="inline-flex items-center gap-2 rounded-lg border border-brand/50 bg-brand/10 px-3 py-1.5 text-[13px] hover:bg-brand/20">
              <I n="calendarPlus" className="h-4 w-4 text-brand-600" />
              <span className="font-semibold">{label(d)}</span>
              <span className="text-fg/70">{t("Add to calendar")}</span>
            </button>
          ))}
        </div>
      )}

      {(m.body_text || m.subject) && !["drafts", "scheduled"].includes(m.folder) && <TranslateBar id={m.id} shown={translation} onShow={setTranslation} />}

      <div className="mt-4">
        {translation ? (
          <div dir={translation.lang === "ar" ? "rtl" : "ltr"} lang={translation.lang} className="whitespace-pre-wrap break-words text-start text-sm leading-relaxed">
            {translation.subject && <p className="mb-3 font-semibold">{translation.subject}</p>}
            {translation.text}
          </div>
        ) : m.body_html ? <HtmlBody html={m.body_html} base={base} title={t("Message")} onDate={onDate} /> : <TextBody text={m.body_text || t("(empty message)")} base={base} label={t("Add to calendar")} onDate={onDate} />}
      </div>

      {m.attachments.length > 0 && (
        <ul className="mt-4 flex flex-wrap gap-2" aria-label={t("Attachments")}>
          {m.attachments.map((a) => (
            <li key={a.id} className="max-w-full">
              <a
                href={a.available ? `/api/mail/attachments/${a.id}` : undefined}
                target="_blank"
                rel="noreferrer"
                className={cn("inline-flex max-w-full items-center gap-2 rounded-lg border border-fg/[0.12] px-3 py-1.5 text-xs", a.available && "hover:bg-fg/[0.05]")}
              >
                <I n="paperclip" className="h-3.5 w-3.5 shrink-0 text-fg/55" />
                <span className="truncate">{a.filename}</span>
                <span className="shrink-0 text-fg/55">{formatBytes(a.size_bytes)}</span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </article>
  );
}
