import { useRef, useState, type PointerEvent } from "react";
import { tr, trn, uiLocale } from "../admin/i18n";
import { Icon } from "../admin/icons";
import { Button, IconButton, formatBytes } from "../admin/ui";
import { VoicePlayer } from "../lib/voice";
import { cn } from "../lib/utils";
import { under, type MenuItem, type Spot } from "./Menu";
import { MessageMenu } from "./MessageMenu";
import { useHold } from "./hold";
import { Face, Rich, callWord, fileWord, glance, isMe, nameOf, personOf, plainText, withMentions } from "./people";
import type { Call, ChatFile, Message, Team } from "./types";

export const timeOf = (at: number) => new Date(at).toLocaleTimeString(uiLocale(), { hour: "2-digit", minute: "2-digit" });

export type RowActions = {
  onReact: (m: Message, emoji: string) => void;
  onThread?: (m: Message) => void;
  onQuote?: (m: Message) => void;
  onForward: (m: Message) => void;
  onStar: (m: Message) => void;
  onPin?: (m: Message) => void;
  onInfo: (m: Message) => void;
  onSelect?: (m: Message) => void;
  onEdit: (m: Message, body: string) => Promise<void>;
  onDelete: (m: Message) => void;
  onOpen: (m: Message) => void;
  onPerson: (key: string) => void;
  onCall: (video: boolean) => void;
  onGo: (id: number) => void;
  onLoaded: () => void;
};

/** Pushed this far, the message is answered. */
const REPLY_PX = 56;

/** A finger that pushes the message towards the end of the line answers it, as in WhatsApp. The borders of the screen are kept for "back". */
function useReplySwipe(run: (() => void) | undefined) {
  const from = useRef<{ x: number; y: number; el: HTMLElement; on: boolean; far: number } | null>(null);
  const mark = useRef<HTMLSpanElement>(null);
  const show = (el: HTMLElement, far: number, sign: number, back = false) => {
    el.style.transition = back ? "translate 200ms ease-out" : "none";
    el.style.translate = far ? `${far * sign}px 0` : "";
    if (mark.current) mark.current.style.opacity = String(Math.min(1, far / REPLY_PX));
  };
  const sign = document.documentElement.dir === "rtl" ? -1 : 1;
  const end = (done: boolean) => {
    const f = from.current;
    from.current = null;
    if (!f?.on) return;
    show(f.el, 0, sign, true);
    if (done && f.far >= REPLY_PX) run?.();
  };
  return {
    mark,
    on: {
      onPointerDown: (e: PointerEvent<HTMLElement>) => {
        if (!run || e.pointerType === "mouse" || e.clientX < 24 || e.clientX > window.innerWidth - 24 || (e.target as Element).closest("textarea, input")) return;
        from.current = { x: e.clientX, y: e.clientY, el: e.currentTarget, on: false, far: 0 };
      },
      onPointerMove: (e: PointerEvent<HTMLElement>) => {
        const f = from.current;
        if (!f) return;
        const far = (e.clientX - f.x) * sign;
        if (!f.on) {
          if (Math.abs(e.clientY - f.y) > 12 || far < -12) return void (from.current = null);
          if (far < 14) return;
          f.on = true;
          f.el.setPointerCapture(e.pointerId);
        }
        const now = Math.max(0, Math.min(84, (far - 14) * 0.8));
        if (now >= REPLY_PX && f.far < REPLY_PX) navigator.vibrate?.(8);
        f.far = now;
        show(f.el, now, sign);
      },
      onPointerUp: () => end(true),
      onPointerCancel: () => end(false),
    },
  };
}

/** Color of a name in a channel: always the same one for a person. */
const colorOf = (key: string) => `var(--color-series-${([...key].reduce((n, c) => n * 31 + c.charCodeAt(0), 7) % 997) % 6 + 1})`;

export const bubbleCls = (mine: boolean) => cn("rounded-[18px] px-3 py-1.5 shadow-sm", mine ? "bg-[color-mix(in_oklab,var(--color-brand)_20%,var(--color-surface))]" : "bg-surface");

/** How far my message has come: to the server, to their devices, read. */
export type Way = "sent" | "there" | "read";
const WAY = { sent: "Envoyé", there: "Distribué", read: "Vu" };

/** One tick: sent. Two: received. Two in red: read. */
export function Ticks({ way }: { way: Way }) {
  const two = way !== "sent";
  return (
    <svg viewBox="0 0 18 12" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" role="img" aria-label={tr(WAY[way])} className={cn("h-3 w-[18px] shrink-0", way === "read" && "text-brand-600")}>
      <path d={two ? "M1 6.5l3.2 3.2L11 2.5" : "M4 6.5l3.2 3.2L14 2.5"} />
      {two && <path d="M8 9l.8.7L16 2.5" />}
    </svg>
  );
}

/** The message that is answered, in a small frame over the answer. */
export function Quote({ team, quote, className, onClick }: { team: Team; quote: NonNullable<Message["quote"]>; className?: string; onClick?: () => void }) {
  const p = personOf(team, quote.person);
  const text = quote.deleted ? tr("Message supprimé") : glance(team, quote.body) || (quote.file ? fileWord(quote.file) : "");
  const Tag = onClick ? "button" : "div";
  return (
    <Tag type={onClick ? "button" : undefined} onClick={onClick} className={cn("flex min-w-0 items-stretch gap-2 overflow-hidden rounded-xl bg-fg/[0.06] text-start", className)}>
      <span className="w-1 shrink-0" style={{ background: colorOf(p?.key ?? quote.person) }} />
      <span className="min-w-0 flex-1 py-1.5 pe-2">
        <bdi className="block truncate text-[13px] font-semibold leading-5" style={{ color: colorOf(p?.key ?? quote.person) }}>{isMe(team, quote.person) ? tr("Vous") : nameOf(team, quote.person)}</bdi>
        <span dir="auto" className={cn("line-clamp-2 text-[13px] leading-[1.35] text-fg/70 [overflow-wrap:anywhere]", quote.deleted && "italic")}>{text}</span>
      </span>
      {quote.file?.mime.startsWith("image/") && !quote.deleted && <img src={`/api/team-chat/files/${quote.file.id}`} alt="" className="h-14 w-14 shrink-0 self-center object-cover" />}
    </Tag>
  );
}
export const asQuote = (m: Message): NonNullable<Message["quote"]> => ({ id: m.id, person: m.person, body: m.body, deleted: m.deleted, file: m.file });

type RowProps = {
  team: Team;
  m: Message;
  /** The same person goes on, so the photo and the name are not shown again. */
  joined?: boolean;
  /** Between two people: nobody has to be named. */
  direct?: boolean;
  way: Way;
  /** Shown in its thread: no link to the answers. */
  threaded?: boolean;
  /** Several messages are being chosen: whether this one is. */
  chosen?: boolean;
  actions: RowActions;
};

/** One message, in its bubble: mine at the end of the line, the others at the start. */
export function MessageRow({ team, m, joined, threaded, direct, way, chosen, actions }: RowProps) {
  const [menu, setMenu] = useState<Spot | null>(null);
  const [editing, setEditing] = useState(false);
  const bubble = useRef<HTMLDivElement>(null);
  const choosing = chosen !== undefined;
  const hold = useHold((at) => !choosing && !editing && setMenu(at));
  const swipe = useReplySwipe(!m.deleted && !m.call && !choosing && !editing && actions.onQuote ? () => actions.onQuote?.(m) : undefined);
  const author = personOf(team, m.person);
  const mine = isMe(team, m.person);
  const name = nameOf(team, m.person);
  const f = m.file;

  const counts = new Map<string, string[]>();
  for (const [e, p] of m.reactions) counts.set(e, [...(counts.get(e) ?? []), p]);
  const answered = [...new Set(m.answers)];

  const items: MenuItem[] = [];
  const can = (on: unknown, icon: string, label: string, run: () => void, red?: boolean) => void (on && items.push({ icon, label: tr(label), run, red }));
  /** A call is only a line: it can be deleted, not answered nor sent on. */
  const live = !m.deleted && !m.call;
  can(live && actions.onQuote, "reply", "Répondre", () => actions.onQuote?.(m));
  can(live && !direct && !threaded && actions.onThread, "chat", "Répondre dans un fil", () => actions.onThread?.(m));
  can(live, "forward", "Transférer", () => actions.onForward(m));
  can(live && m.body, "copy", "Copier le texte", () => void navigator.clipboard?.writeText(plainText(team, m.body)));
  can(live && f, "download", "Enregistrer", () => f && saveFile(f));
  can(live, "star", m.starred ? "Retirer des importants" : "Marquer comme important", () => actions.onStar(m));
  can(live && actions.onPin, "pushpin", m.pinned ? "Désépingler" : "Épingler", () => actions.onPin?.(m));
  can(live && mine, "info", "Qui l'a lu", () => actions.onInfo(m));
  can(live && mine && m.body, "edit", "Modifier", () => setEditing(true));
  can(actions.onSelect, "checkCircle", "Sélectionner", () => actions.onSelect?.(m));
  can(true, "trash", "Supprimer", () => actions.onDelete(m), true);

  const media = f && /^(image|audio|video)\//.test(f.mime);
  const foot = (
    <span className="ms-auto flex shrink-0 items-center gap-1 text-[11px] leading-4 tabular-nums text-fg/60">
      {m.pinned > 0 && <Icon name="pushpin" className="h-3 w-3" />}
      {m.starred && <Icon name="star" className="h-3 w-3" />}
      {m.edited && !m.deleted && tr("(modifié)")}
      <time>{timeOf(m.at)}</time>
      {mine && !m.deleted && <Ticks way={way} />}
    </span>
  );

  return (
    <div
      {...hold}
      id={threaded ? undefined : `m-${m.id}`}
      onClickCapture={(e) => {
        if (!choosing) return;
        e.preventDefault();
        e.stopPropagation();
        actions.onSelect?.(m);
      }}
      className={cn("group relative flex gap-2 px-3 [touch-action:pan-y] max-lg:select-none max-lg:[-webkit-touch-callout:none] lg:px-8", joined ? "mt-0.5" : "mt-3", chosen && "bg-brand/10", choosing && "cursor-pointer")}
    >
      {choosing && (
        <span role="checkbox" aria-checked={chosen} aria-label={plainText(team, m.body) || name} tabIndex={0} onKeyDown={(e) => e.key === " " && (e.preventDefault(), actions.onSelect?.(m))} className={cn("mt-1.5 grid h-6 w-6 shrink-0 place-items-center rounded-full", chosen ? "bg-brand text-white" : "border-2 border-fg/25")}>
          {chosen && <Icon name="check" className="h-3.5 w-3.5" />}
        </span>
      )}
      {actions.onQuote && (
        <span ref={swipe.mark} aria-hidden="true" className="pointer-events-none absolute start-3 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-full bg-fg/10 opacity-0">
          <Icon name="reply" className="h-4 w-4" />
        </span>
      )}
      <div {...swipe.on} className={cn("relative flex min-w-0 flex-1 gap-2", mine && "justify-end")}>
        {!mine &&
          !direct &&
          (joined ? (
            <span className="w-8 shrink-0" />
          ) : (
            <button type="button" onClick={() => actions.onPerson(m.person)} aria-label={tr("Profil de {name}", { name })} className="h-8 shrink-0 rounded-full">
              <Face name={name} photo={author?.photo} online={author?.online} size={32} />
            </button>
          ))}
        <div className={cn("relative flex min-w-0 max-w-[82%] flex-col lg:max-w-[65%]", mine ? "items-end" : "items-start", editing && "w-full")}>
          {/* Computers: beside the message, when the mouse is on it. */}
          {!editing && !choosing && (
            <div className={cn("absolute top-0 hidden items-center opacity-0 focus-within:opacity-100 group-hover:opacity-100 lg:flex", mine ? "end-full me-1.5" : "start-full ms-1.5")}>
              {live && <IconButton icon="smile" label={tr("Réagir")} onClick={(e) => setMenu(under(e.currentTarget))} />}
              {live && actions.onQuote && <IconButton icon="reply" label={tr("Répondre")} onClick={() => actions.onQuote?.(m)} />}
              <IconButton icon="more" label={tr("Plus")} onClick={(e) => setMenu(under(e.currentTarget))} />
            </div>
          )}
          <div ref={bubble} className={cn(bubbleCls(mine), "min-w-0 max-w-full", !joined && (mine ? "rounded-se-md" : "rounded-ss-md"), editing && "w-full")}>
            {!joined && !mine && !direct && (
              <bdi className="block truncate text-[13px] font-semibold leading-5" style={{ color: colorOf(author?.key ?? m.person) }}>{name}</bdi>
            )}
            {m.deleted ? (
              <div className="flex flex-wrap items-end gap-x-2">
                <p className="text-[15px] italic text-fg/60">{tr(mine ? "Vous avez supprimé ce message" : "Message supprimé")}</p>
                {foot}
              </div>
            ) : editing ? (
              <EditField team={team} m={m} onDone={() => setEditing(false)} onEdit={actions.onEdit} />
            ) : (
              <>
                {m.forwarded && (
                  <span className="flex items-center gap-1 text-xs italic leading-5 text-fg/60">
                    <Icon name="forward" className="h-3.5 w-3.5" /> {tr("Transféré")}
                  </span>
                )}
                {m.quote && <Quote team={team} quote={m.quote} onClick={() => m.quote && actions.onGo(m.quote.id)} className="-mx-1.5 mb-1 mt-0.5 w-[calc(100%+0.75rem)] min-w-44" />}
                {f && <FileView m={m} f={f} actions={actions} />}
                {m.call && <CallView c={m.call} mine={mine} onCall={actions.onCall} />}
                {/* The time goes on the last line when it fits, else under it. */}
                <div className={cn("flex flex-wrap items-end gap-x-2.5", media && "mt-1")}>
                  {m.body && (
                    <p dir="auto" className="min-w-0 whitespace-pre-wrap break-words text-[15px] leading-[1.45] [overflow-wrap:anywhere]">
                      <Rich team={team} body={m.body} />
                    </p>
                  )}
                  {foot}
                </div>
              </>
            )}
          </div>
          {counts.size > 0 && (
            <div className={cn("relative -mt-1 flex flex-wrap gap-1 px-1.5", mine && "justify-end")}>
              {[...counts].map(([emoji, who]) => {
                const on = who.some((k) => isMe(team, k));
                return (
                  <button key={emoji} type="button" aria-pressed={on} title={who.map((k) => nameOf(team, k)).join(", ")} onClick={() => actions.onReact(m, emoji)} className={cn("flex h-7 items-center gap-1.5 rounded-full border bg-raised px-2 text-sm", on ? "border-brand" : "border-fg/10 hover:border-fg/25")}>
                    {emoji} {who.length > 1 && <span className="text-xs font-semibold tabular-nums">{who.length}</span>}
                  </button>
                );
              })}
            </div>
          )}
          {!threaded && m.answers.length > 0 && actions.onThread && (
            <button type="button" onClick={() => actions.onThread?.(m)} className="mt-1 flex items-center gap-2 rounded-full px-1.5 py-0.5 text-[13px] font-semibold text-brand-600 hover:bg-brand/10">
              <span className="flex -space-x-1.5 rtl:space-x-reverse">
                {answered.slice(0, 4).map((k) => (
                  <Face key={k} name={nameOf(team, k)} photo={personOf(team, k)?.photo} size={22} className="rounded-full ring-2 ring-canvas" />
                ))}
              </span>
              {trn(m.answers.length, "{n} réponse", "{n} réponses")}
            </button>
          )}
        </div>
      </div>

      {menu && <MessageMenu at={menu} bubble={bubble.current} items={items} reactions={m.reactions.filter(([, p]) => isMe(team, p)).map(([e]) => e)} onReact={live ? (e) => actions.onReact(m, e) : undefined} onClose={() => setMenu(null)} />}
    </div>
  );
}

/** A call: what became of it, and the way back into it, or to call again. */
function CallView({ c, mine, onCall }: { c: Call; mine: boolean; onCall: (video: boolean) => void }) {
  const w = callWord(c, mine);
  return (
    <button type="button" onClick={() => onCall(c.video)} aria-label={`${w.title}, ${w.note}`} className="-mx-1.5 mt-0.5 flex min-w-52 max-w-[calc(100%+0.75rem)] items-center gap-3 rounded-[14px] bg-fg/[0.06] px-2.5 py-2 text-start hover:bg-fg/[0.09]">
      <span className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-full", w.lost ? "bg-brand text-white" : w.join ? "bg-[#12803c] text-white" : "bg-fg/10")}>
        <Icon name={c.video ? "video" : "phone"} className="h-[18px] w-[18px]" />
      </span>
      <span className="min-w-0 flex-1">
        <span className={cn("block truncate text-[15px] font-semibold leading-5", w.lost && "text-brand-600")}>{w.title}</span>
        <span className="block truncate text-[13px] tabular-nums text-fg/65">{w.note}</span>
      </span>
      {w.join && <span className="shrink-0 rounded-full bg-[#12803c] px-3 py-1.5 text-[13px] font-semibold text-white">{tr("Rejoindre")}</span>}
    </button>
  );
}

/** Picture, video, voice message or document of a message. */
function FileView({ m, f, actions }: { m: Message; f: ChatFile; actions: RowActions }) {
  const src = `/api/team-chat/files/${f.id}`;
  const frame = "relative -mx-1.5 mt-0.5 block max-w-[calc(100%+0.75rem)] overflow-hidden rounded-[14px] border border-fg/10 bg-fg/[0.05]";
  if (f.mime.startsWith("image/"))
    return (
      <button type="button" onClick={() => actions.onOpen(m)} aria-label={tr("Ouvrir la photo")} className={frame}>
        <img src={src} alt={f.name} onLoad={actions.onLoaded} draggable={false} className="max-h-72 min-h-16 max-w-full object-contain sm:max-w-md" />
      </button>
    );
  if (f.mime.startsWith("video/"))
    return (
      <button type="button" onClick={() => actions.onOpen(m)} aria-label={tr("Ouvrir la vidéo")} className={frame}>
        <video src={`${src}#t=0.1`} preload="metadata" muted playsInline onLoadedMetadata={actions.onLoaded} className="pointer-events-none max-h-72 min-h-36 w-64 max-w-full bg-ink object-cover" />
        <span className="absolute inset-0 grid place-items-center">
          <span className="grid h-14 w-14 place-items-center rounded-full bg-ink/60 text-white">
            <svg viewBox="0 0 24 24" className="h-6 w-6" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z" /></svg>
          </span>
        </span>
        <span className="absolute bottom-2 start-2 rounded-full bg-ink/60 px-2 py-0.5 text-[11px] text-white">{formatBytes(f.size)}</span>
      </button>
    );
  if (f.mime.startsWith("audio/") && f.seconds > 0)
    return (
      <span className="inline-flex py-1 text-brand-600">
        <VoicePlayer path={`team-chat/files/${f.id}`} seconds={f.seconds} play={tr("Écouter")} pause={tr("Pause")} />
      </span>
    );
  return (
    <a href={`${src}?download=1`} download={f.name} className="-mx-1.5 mt-0.5 flex max-w-[calc(100%+0.75rem)] items-center gap-3 rounded-[14px] bg-fg/[0.06] px-3 py-2.5 hover:bg-fg/[0.09]">
      <FileBadge name={f.name} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium" dir="auto">{f.name}</span>
        <span className="block text-xs text-fg/60">{formatBytes(f.size)}</span>
      </span>
      <Icon name="download" className="h-4 w-4 shrink-0 text-fg/60" />
    </a>
  );
}

/** A document with the letters of its kind: PDF, DOCX… */
export function FileBadge({ name }: { name: string }) {
  const ext = /\.([a-z0-9]{1,4})$/i.exec(name)?.[1];
  return (
    <span className="grid h-11 w-10 shrink-0 place-items-center rounded-lg bg-brand/12 text-brand-600">
      {ext ? <span className="text-[10px] font-bold uppercase" dir="ltr">{ext}</span> : <Icon name="file" className="h-5 w-5" />}
    </span>
  );
}

/** Asks the browser for a file as a download. */
export function saveFile(f: ChatFile) {
  const a = document.createElement("a");
  a.href = `/api/team-chat/files/${f.id}?download=1`;
  a.download = f.name;
  document.body.append(a);
  a.click();
  a.remove();
}

function EditField({ team, m, onEdit, onDone }: { team: Team; m: Message; onEdit: RowActions["onEdit"]; onDone: () => void }) {
  const [text, setText] = useState(() => plainText(team, m.body));
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (!text.trim()) return;
    setBusy(true);
    await onEdit(m, withMentions(team, text.trim())).then(onDone, () => setBusy(false));
  };
  return (
    <div className="py-1">
      <textarea
        autoFocus
        value={text}
        dir="auto"
        rows={Math.min(6, text.split("\n").length + 1)}
        maxLength={6000}
        aria-label={tr("Modifier le message")}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") onDone();
          if (e.key === "Enter" && !e.shiftKey && window.matchMedia("(pointer: fine)").matches) {
            e.preventDefault();
            void save();
          }
        }}
        className="w-full resize-none rounded-xl border border-brand bg-surface px-3 py-2 text-base outline-none lg:text-[15px]"
      />
      <div className="mt-1.5 flex gap-2">
        <Button size="sm" variant="primary" loading={busy} onClick={() => void save()}>{tr("Enregistrer")}</Button>
        <Button size="sm" onClick={onDone}>{tr("Annuler")}</Button>
      </div>
    </div>
  );
}
