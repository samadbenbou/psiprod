import { useEffect, useLayoutEffect, useRef, useState, type ChangeEvent, type KeyboardEvent, type RefObject } from "react";
import { blobToBase64, downscale } from "../admin/assistant/image";
import { tr } from "../admin/i18n";
import { Icon } from "../admin/icons";
import { IconButton, useFeedback } from "../admin/ui";
import { I } from "../suite/icons";
import { canRecord, useRecorder, voiceTime } from "../lib/voice";
import { cn } from "../lib/utils";
import { Menu, type MenuItem, type Spot } from "./Menu";
import { EMOJIS, QUICK } from "./MessageMenu";
import { Quote, asQuote } from "./MessageRow";
import { Face, isMe, withMentions } from "./people";
import type { Message, OutFile, Outgoing, Room, Team } from "./types";

/** Same limits as api/_lib/team-chat.js: in the message, or sent to the storage before it. */
const MAX_FILE = 2_900_000;
const MAX_STORED = 100 * 1024 * 1024;
const MAX_FILES = 10;
/** Between two "is writing". */
const TYPING_MS = 3500;
/** What was being written, kept while another conversation is read. */
const drafts = new Map<string, string>();

/** Over a button at the bottom of the screen: the menu goes up as far as it needs. */
const over = (el: Element): Spot => {
  const r = el.getBoundingClientRect();
  return { x: document.documentElement.dir === "rtl" ? r.right : r.left, y: r.top - 8, up: true };
};

type Props = {
  team: Team;
  room: Room;
  slot: string;
  placeholder: string;
  /** The message that is answered. */
  quote?: Message | null;
  onQuoteEnd?: () => void;
  onTyping?: () => void;
  onSend: (m: Outgoing) => Promise<boolean>;
  /** Gives the way to add files that were dropped on the conversation. */
  drop?: RefObject<((files: File[]) => void) | null>;
};

/** Field of a conversation or of its thread. `onSend` answers false when the message did not leave: it comes back in the field. */
export function Composer({ team, room, slot, placeholder, quote, onQuoteEnd, onTyping, onSend, drop }: Props) {
  const fb = useFeedback();
  const [text, setText] = useState(() => drafts.get(slot) ?? "");
  const [files, setFiles] = useState<OutFile[]>([]);
  const [menu, setMenu] = useState<{ of: "files" | "emoji"; at: Spot } | null>(null);
  const told = useRef(0);
  /** Name being typed after an "@": where it starts, and its letters. */
  const [call, setCall] = useState<{ at: number; q: string } | null>(null);
  const [pick, setPick] = useState(0);
  const field = useRef<HTMLTextAreaElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const media = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const recorder = useRecorder((denied) => fb.error(new Error(denied ? "Le micro est bloqué. Autorisez-le puis réessayez." : "Le micro n'a pas pu être utilisé.")));
  const keyboard = window.matchMedia("(pointer: fine)").matches;

  useEffect(() => void (text ? drafts.set(slot, text) : drafts.delete(slot)), [slot, text]);
  useLayoutEffect(() => {
    const el = field.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(160, el.scrollHeight)}px`;
  }, [text, recorder.status]);
  useEffect(() => {
    if (keyboard) field.current?.focus();
  }, [keyboard]);
  useEffect(() => {
    if (quote) field.current?.focus();
  }, [quote]);

  const inRoom = team.people.filter((p) => !isMe(team, p.key) && (room.kind === "public" || p.keys.some((k) => room.members.includes(k))));
  const choices = call ? [...(room.kind === "direct" ? [] : [{ key: "all", name: tr("équipe"), photo: "" }]), ...inRoom].filter((p) => p.name.toLowerCase().includes(call.q.toLowerCase())).slice(0, 6) : [];

  const typed = (value: string, caret: number) => {
    setText(value);
    if (value.trim() && Date.now() - told.current > TYPING_MS) {
      told.current = Date.now();
      onTyping?.();
    }
    const m = /(?:^|\s)@([^\s@]{0,30})$/.exec(value.slice(0, caret));
    setCall(m ? { at: caret - m[1].length - 1, q: m[1] } : null);
    setPick(0);
  };
  const mention = (name: string) => {
    if (!call) return;
    const before = `${text.slice(0, call.at)}@${name} `;
    setText(before + text.slice(call.at + 1 + call.q.length));
    setCall(null);
    requestAnimationFrame(() => {
      field.current?.focus();
      field.current?.setSelectionRange(before.length, before.length);
    });
  };

  const attach = async (list: File[]) => {
    const room = MAX_FILES - files.length;
    if (list.length > room) fb.error(new Error("10 fichiers au plus à la fois."));
    for (const f of list.slice(0, room)) {
      try {
        const add = (x: OutFile) => setFiles((l) => [...l, x]);
        if (/^image\/(jpeg|png|webp|heic|heif)$/.test(f.type)) {
          const shot = await downscale(f);
          add({ name: f.name.replace(/\.\w+$/, "") + ".jpg", mime: shot.mime, data: shot.base64, url: shot.url });
          continue;
        }
        if (f.size > MAX_STORED) {
          fb.error(new Error("Ce fichier est trop lourd (100 Mo au plus)."));
          continue;
        }
        if (!f.size) continue;
        const url = /^(image\/gif|video\/)/.test(f.type) ? URL.createObjectURL(f) : undefined;
        add(f.size > MAX_FILE ? { name: f.name, mime: f.type, blob: f, url } : { name: f.name, mime: f.type, data: await blobToBase64(f), url });
      } catch {
        fb.error(new Error("Ce fichier n'a pas pu être lu."));
      }
    }
    if (keyboard) field.current?.focus();
  };
  if (drop) drop.current = (list) => void attach(list);
  const chosen = (e: ChangeEvent<HTMLInputElement>) => {
    void attach([...(e.target.files ?? [])]);
    e.target.value = "";
  };

  const send = async () => {
    const body = text.trim();
    if (!body && !files.length) return;
    const kept = files;
    setText("");
    setFiles([]);
    setCall(null);
    told.current = 0;
    // One message for each file, in their order; the words go with the first one.
    for (const [i, file] of (kept.length ? kept : [undefined]).entries()) {
      if (await onSend({ body: i ? "" : withMentions(team, body), file })) continue;
      if (!i) setText((now) => (now ? `${body}\n${now}` : body));
      return setFiles((now) => [...kept.slice(i), ...now].slice(0, MAX_FILES));
    }
  };
  const emoji = (e: string) => {
    const el = field.current;
    const at = el?.selectionStart ?? text.length;
    setText(text.slice(0, at) + e + text.slice(el?.selectionEnd ?? at));
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(at + e.length, at + e.length);
    });
  };
  const ways: MenuItem[] = [
    { icon: "media", label: tr("Photos et vidéos"), run: () => media.current?.click() },
    ...(keyboard ? [] : [{ icon: "camera", label: tr("Appareil photo"), run: () => camera.current?.click() }]),
    { icon: "file", label: tr("Document"), run: () => input.current?.click() },
  ];
  const sendVoice = async () => {
    const v = await recorder.finish();
    if (v && (await onSend({ body: "", file: { name: "voice", ...v } }))) recorder.cancel();
  };

  const key = (e: KeyboardEvent) => {
    if (e.nativeEvent.isComposing) return;
    if (call && choices.length) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        return setPick((i) => (i + (e.key === "ArrowDown" ? 1 : choices.length - 1)) % choices.length);
      }
      if (e.key === "Enter" || e.key === "Tab") {
        e.preventDefault();
        return mention(choices[pick].name);
      }
      if (e.key === "Escape") return setCall(null);
    }
    if (e.key === "Escape" && quote) return onQuoteEnd?.();
    if (e.key === "Enter" && !e.shiftKey && keyboard) {
      e.preventDefault();
      void send();
    }
  };

  const small = "h-10 w-10 shrink-0 rounded-full";
  return (
    <div className="relative shrink-0 border-t border-fg/[0.07] bg-surface px-3 py-2.5 lg:border-0 lg:bg-transparent lg:px-6 lg:pb-5 lg:pt-1" data-assistant-avoid="">
      {call && choices.length > 0 && (
        <ul role="listbox" aria-label={tr("Mentionner")} className="absolute inset-x-3 bottom-full z-10 mb-1 overflow-hidden rounded-2xl border border-fg/10 bg-surface p-1.5 shadow-xl lg:inset-x-6 lg:max-w-sm">
          {choices.map((p, i) => (
            <li key={p.key} role="option" aria-selected={i === pick}>
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => mention(p.name)} className={cn("flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-start text-sm", i === pick && "bg-fg/[0.07]")}>
                {p.key === "all" ? <span className="grid h-7 w-7 place-items-center rounded-full bg-brand/10 text-brand-600"><Icon name="team" className="h-4 w-4" /></span> : <Face name={p.name} photo={p.photo} size={28} />}
                <span className="truncate">{p.key === "all" ? `@${p.name}` : p.name}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="lg:rounded-2xl lg:border lg:border-fg/10 lg:bg-surface lg:p-2 lg:focus-within:border-brand">
        {quote && (
          <div className="mb-2 flex items-center gap-1">
            <Quote team={team} quote={asQuote(quote)} className="flex-1" />
            <IconButton icon="x" label={tr("Ne plus répondre à ce message")} onClick={onQuoteEnd} className="h-10 w-10 shrink-0 rounded-full" />
          </div>
        )}
        {files.length > 0 && (
          <ul className="-mt-1 mb-2 flex gap-2 overflow-x-auto pt-2 [scrollbar-width:none]">
            {files.map((f, i) => (
              <li key={i} className="relative shrink-0">
                {f.url ? (
                  f.mime.startsWith("video/") ? <video src={`${f.url}#t=0.1`} muted playsInline preload="metadata" className="h-20 w-20 rounded-xl bg-ink object-cover" /> : <img src={f.url} alt={f.name} className="h-20 w-20 rounded-xl object-cover" />
                ) : (
                  <span className="flex h-20 w-32 flex-col items-center justify-center gap-1 rounded-xl bg-fg/[0.07] px-2 text-brand-600">
                    <Icon name="file" className="h-6 w-6" />
                    <span className="w-full truncate text-center text-xs text-fg" dir="auto">{f.name}</span>
                  </span>
                )}
                <button type="button" aria-label={tr("Retirer le fichier")} onClick={() => setFiles((l) => l.filter((_, k) => k !== i))} className="absolute -end-1.5 -top-1.5 grid h-7 w-7 place-items-center rounded-full border-2 border-surface bg-ink text-white">
                  <Icon name="x" className="h-3.5 w-3.5" />
                </button>
              </li>
            ))}
          </ul>
        )}
        {recorder.status !== "idle" ? (
          <div className="flex items-center gap-2">
            <IconButton icon="trash" label={tr("Annuler l'enregistrement")} onClick={recorder.cancel} className={small} />
            <span className="flex flex-1 items-center gap-2 text-sm">
              <span className={cn("h-2.5 w-2.5 rounded-full bg-brand", recorder.status === "recording" && "animate-pulse")} />
              <span className="tabular-nums" dir="ltr">{voiceTime(recorder.seconds)}</span>
            </span>
            <button type="button" onClick={() => void sendVoice()} aria-label={tr("Envoyer")} className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-brand text-white">
              <I n="send" className="h-[18px] w-[18px] rtl:-scale-x-100" />
            </button>
          </div>
        ) : (
          <div className="flex items-end gap-1.5">
            <button type="button" onClick={(e) => setMenu({ of: "files", at: over(e.currentTarget) })} aria-label={tr("Joindre un fichier")} title={tr("Joindre un fichier")} aria-haspopup="menu" className={cn(small, "grid place-items-center text-fg/65 hover:bg-fg/[0.06]")}>
              <Icon name="plus" className="h-6 w-6" />
            </button>
            {keyboard && (
              <button type="button" onClick={(e) => setMenu({ of: "emoji", at: over(e.currentTarget) })} aria-label={tr("Emoji")} title={tr("Emoji")} aria-haspopup="menu" className={cn(small, "grid place-items-center text-fg/65 hover:bg-fg/[0.06]")}>
                <Icon name="smile" className="h-5 w-5" />
              </button>
            )}
            <input ref={input} type="file" multiple hidden onChange={chosen} />
            <input ref={media} type="file" accept="image/*,video/*" multiple hidden onChange={chosen} />
            <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={chosen} />
            {menu?.of === "files" && <Menu at={menu.at} items={ways} onClose={() => setMenu(null)} />}
            {menu?.of === "emoji" && (
              <Menu
                at={menu.at}
                items={[]}
                onClose={() => setMenu(null)}
                head={
                  <div className="grid max-h-60 grid-cols-7 gap-0.5 overflow-y-auto">
                    {[...QUICK, ...EMOJIS].map((e) => (
                      <button key={e} type="button" onClick={() => emoji(e)} className="grid h-8 place-items-center rounded-lg text-xl hover:bg-fg/[0.07]">{e}</button>
                    ))}
                  </div>
                }
              />
            )}
            <textarea
              ref={field}
              value={text}
              rows={1}
              dir="auto"
              maxLength={6000}
              placeholder={placeholder}
              aria-label={placeholder}
              onChange={(e) => typed(e.target.value, e.target.selectionStart)}
              onKeyDown={key}
              onBlur={() => window.setTimeout(() => setCall(null), 150)}
              onPaste={(e) => {
                const list = [...e.clipboardData.files];
                if (!list.length) return;
                e.preventDefault();
                void attach(list);
              }}
              className="min-h-10 min-w-0 flex-1 resize-none rounded-[20px] bg-fg/[0.06] px-4 py-2 text-base leading-6 outline-none placeholder:text-fg/50 lg:rounded-none lg:bg-transparent lg:px-1 lg:text-[15px]"
            />
            {text.trim() || files.length > 0 || !canRecord() ? (
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => void send()} disabled={!text.trim() && !files.length} aria-label={tr("Envoyer")} title={tr("Envoyer")} className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-brand text-white disabled:opacity-40">
                <I n="send" className="h-[18px] w-[18px] rtl:-scale-x-100" />
              </button>
            ) : (
              <button type="button" onClick={() => void recorder.start()} aria-label={tr("Message vocal")} title={tr("Message vocal")} className={cn(small, "grid place-items-center text-fg/65 hover:bg-fg/[0.06]")}>
                <Icon name="mic" className="h-5 w-5" />
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
