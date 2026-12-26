import { useRef, useState, type PointerEvent } from "react";
import { tr, trn, uiLocale } from "../admin/i18n";
import { Icon } from "../admin/icons";
import { Button, IconButton, Modal, formatBytes } from "../admin/ui";
import { VoicePlayer } from "../lib/voice";
import { cn } from "../lib/utils";
import { Face, Rich, isMe, nameOf, personOf, plainText, withMentions } from "./people";
import type { Message, Team } from "./types";

const QUICK = ["👍", "❤️", "😂", "🎉", "✅"];
const MORE = ["👏", "🙏", "🔥", "💯", "👀", "😍", "😮", "😢", "😅", "🤔", "👌", "💪", "🤝", "🚀", "⭐", "💡", "📌", "⏰", "☕", "🎬", "📸", "🎨", "👎", "❌", "😎"];

export const timeOf = (at: number) => new Date(at).toLocaleTimeString(uiLocale(), { hour: "2-digit", minute: "2-digit" });

export type RowActions = {
  onReact: (m: Message, emoji: string) => void;
  onThread?: (m: Message) => void;
  onEdit: (m: Message, body: string) => Promise<void>;
  onDelete: (m: Message) => void;
  onImage: (m: Message) => void;
  onLoaded: () => void;
};

/** Lifting the finger must not touch what has just opened under it. */
function skipClick() {
  const stop = (e: Event) => {
    e.stopPropagation();
    e.preventDefault();
  };
  const lifted = () => window.setTimeout(() => window.removeEventListener("click", stop, true), 350);
  window.addEventListener("click", stop, true);
  for (const end of ["pointerup", "pointercancel"]) window.addEventListener(end, lifted, { once: true });
}

/** A finger held on a message opens what can be done with it. */
function useHold(run: () => void) {
  const timer = useRef(0);
  const from = useRef({ x: 0, y: 0 });
  const stop = () => window.clearTimeout(timer.current);
  return {
    onPointerDown: (e: PointerEvent) => {
      if (e.pointerType === "mouse" || (e.target as Element).closest("a, button, textarea")) return;
      from.current = { x: e.clientX, y: e.clientY };
      stop();
      timer.current = window.setTimeout(() => {
        navigator.vibrate?.(10);
        skipClick();
        run();
      }, 380);
    },
    onPointerMove: (e: PointerEvent) => Math.hypot(e.clientX - from.current.x, e.clientY - from.current.y) > 10 && stop(),
    onPointerUp: stop,
    onPointerCancel: stop,
    onPointerLeave: stop,
  };
}

/** Color of a name in a channel: always the same one for a person. */
const colorOf = (key: string) => `var(--color-series-${([...key].reduce((n, c) => n * 31 + c.charCodeAt(0), 7) % 997) % 6 + 1})`;

export const bubbleCls = (mine: boolean) => cn("rounded-[18px] px-3 py-1.5 shadow-sm", mine ? "bg-[color-mix(in_oklab,var(--color-brand)_20%,var(--color-surface))]" : "bg-surface");

/** Two ticks: read. One: sent. */
function Ticks({ seen }: { seen: boolean }) {
  return (
    <svg viewBox="0 0 18 12" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" role="img" aria-label={tr(seen ? "Vu" : "Envoyé")} className={cn("h-3 w-[18px]", seen && "text-brand-600")}>
      <path d={seen ? "M1 6.500l3.200 3.200L11 2.500" : "M4 6.500l3.200 3.200L14 2.500"} />
      {seen && <path d="M8 9l.8.7L16 2.500" />}
    </svg>
  );
}

/** One message, in its bubble: mine at the end of the line, the others at the start. `joined`: the same person goes on, so the photo and the name are not shown again. */
export function MessageRow({ team, m, joined, threaded, direct, seen, actions }: { team: Team; m: Message; joined?: boolean; /** Between two people: nobody has to be named. */ direct?: boolean; /** Everybody has read it. */ seen?: boolean; /** Shown in its thread: no link to the answers. */ threaded?: boolean; actions: RowActions }) {
  const [menu, setMenu] = useState(false);
  const [editing, setEditing] = useState(false);
  const hold = useHold(() => !m.deleted && setMenu(true));
  const author = personOf(team, m.person);
  const mine = isMe(team, m.person);
  const name = nameOf(team, m.person);
  const f = m.file;

  const counts = new Map<string, string[]>();
  for (const [e, p] of m.reactions) counts.set(e, [...(counts.get(e) ?? []), p]);
  const answered = [...new Set(m.answers)];

  const media = f && /^(image|audio)\//.test(f.mime);
  const foot = (
    <span className="ms-auto flex shrink-0 items-center gap-1 text-[11px] leading-4 tabular-nums text-fg/60">
      {m.edited && !m.deleted && tr("(modifié)")}
      <time>{timeOf(m.at)}</time>
      {mine && !m.deleted && <Ticks seen={!!seen} />}
    </span>
  );

  return (
    <div {...hold} className={cn("group relative flex gap-2 px-3 max-lg:select-none max-lg:[-webkit-touch-callout:none] lg:px-8", joined ? "mt-0.5" : "mt-3", mine && "justify-end")}>
      {!mine && !direct && (joined ? <span className="w-8 shrink-0" /> : <Face name={name} photo={author?.photo} online={author?.online} size={32} className="h-8" />)}
      <div className={cn("flex min-w-0 max-w-[82%] flex-col lg:max-w-[65%]", mine ? "items-end" : "items-start", editing && "w-full")}>
        <div className={cn(bubbleCls(mine), "min-w-0 max-w-full", !joined && (mine ? "rounded-se-md" : "rounded-ss-md"), editing && "w-full")}>
        {!joined && !mine && !direct && (
          <bdi className="block truncate text-[13px] font-semibold leading-5" style={{ color: colorOf(author?.key ?? m.person) }}>{name}</bdi>
        )}
        {m.deleted ? (
          <div className="flex flex-wrap items-end gap-x-2">
            <p className="text-[15px] italic text-fg/60">{tr("Message supprimé")}</p>
            {foot}
          </div>
        ) : editing ? (
          <EditField team={team} m={m} onDone={() => setEditing(false)} onEdit={actions.onEdit} />
        ) : (
          <>
            {f &&
              (f.mime.startsWith("image/") ? (
                <button type="button" onClick={() => actions.onImage(m)} aria-label={tr("Ouvrir la photo")} className="-mx-1.5 mt-0.5 block max-w-[calc(100%+0.75rem)] overflow-hidden rounded-[14px] border border-fg/10 bg-fg/[0.05]">
                  <img src={`/api/team-chat/files/${f.id}`} alt={f.name} onLoad={actions.onLoaded} className="max-h-72 min-h-16 max-w-full object-contain sm:max-w-md" />
                </button>
              ) : f.mime.startsWith("audio/") ? (
                <span className="inline-flex py-1 text-brand-600">
                  <VoicePlayer path={`team-chat/files/${f.id}`} seconds={f.seconds} play={tr("Écouter")} pause={tr("Pause")} />
                </span>
              ) : (
                <a href={`/api/team-chat/files/${f.id}?download=1`} download={f.name} className="mt-1 inline-flex max-w-full items-center gap-3 rounded-2xl border border-fg/10 bg-fg/[0.05] px-3 py-2.5 hover:border-fg/25">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand/10 text-brand-600">
                    <Icon name="file" className="h-5 w-5" />
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium" dir="auto">{f.name}</span>
                    <span className="block text-xs text-fg/55">{formatBytes(f.size)}</span>
                  </span>
                  <Icon name="download" className="h-4 w-4 shrink-0 text-fg/55" />
                </a>
              ))}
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
                  {emoji} <span className="text-xs font-semibold tabular-nums">{who.length}</span>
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

      {/* Computers: over the message, when the mouse is on it. */}
      {!m.deleted && !editing && (
        <div className="absolute -top-4 end-6 hidden items-center rounded-xl border border-fg/10 bg-surface p-0.5 opacity-0 shadow-md focus-within:opacity-100 group-hover:opacity-100 lg:flex">
          {QUICK.slice(0, 3).map((e) => (
            <button key={e} type="button" onClick={() => actions.onReact(m, e)} aria-label={tr("Réagir avec {e}", { e })} className="grid h-8 w-8 place-items-center rounded-lg text-base hover:bg-fg/[0.07]">
              {e}
            </button>
          ))}
          {!threaded && actions.onThread && <IconButton icon="reply" label={tr("Répondre dans un fil")} onClick={() => actions.onThread?.(m)} />}
          <IconButton icon="more" label={tr("Plus")} onClick={() => setMenu(true)} />
        </div>
      )}
      <Modal open={menu} onClose={() => setMenu(false)} title={name} size="sm">
        <div className="grid grid-cols-6 gap-1">
          {[...QUICK, ...MORE].map((e) => (
            <button key={e} type="button" onClick={() => (setMenu(false), actions.onReact(m, e))} aria-label={tr("Réagir avec {e}", { e })} className="grid h-11 place-items-center rounded-xl text-2xl hover:bg-fg/[0.07] active:bg-fg/[0.1]">
              {e}
            </button>
          ))}
        </div>
        <div className="mt-4 space-y-0.5 border-t border-fg/[0.07] pt-3">
          {!threaded && actions.onThread && <Line icon="reply" label={tr("Répondre dans un fil")} onClick={() => (setMenu(false), actions.onThread?.(m))} />}
          {m.body && <Line icon="copy" label={tr("Copier le texte")} onClick={() => (setMenu(false), void navigator.clipboard?.writeText(plainText(team, m.body)))} />}
          {mine && m.body && <Line icon="edit" label={tr("Modifier")} onClick={() => (setMenu(false), setEditing(true))} />}
          {(mine || team.admin) && <Line icon="trash" red label={tr("Supprimer")} onClick={() => (setMenu(false), actions.onDelete(m))} />}
        </div>
      </Modal>
    </div>
  );
}

function Line({ icon, label, red, onClick }: { icon: string; label: string; red?: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className={cn("flex h-12 w-full items-center gap-3 rounded-xl px-3 text-start text-[15px] font-medium hover:bg-fg/[0.06]", red && "text-brand-600")}>
      <Icon name={icon} className="h-5 w-5" /> {label}
    </button>
  );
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
