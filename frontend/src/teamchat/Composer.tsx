import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { blobToBase64, downscale } from "../admin/assistant/image";
import { tr } from "../admin/i18n";
import { Icon } from "../admin/icons";
import { IconButton, useFeedback } from "../admin/ui";
import { I } from "../suite/icons";
import { canRecord, useRecorder, voiceTime } from "../lib/voice";
import { cn } from "../lib/utils";
import { Face, isMe, withMentions } from "./people";
import type { Outgoing, Room, Team } from "./types";

/** Same limit as api/_lib/team-chat.js. */
const MAX_FILE = 2_900_000;
/** What was being written, kept while another conversation is read. */
const drafts = new Map<string, string>();

type Picked = { name: string; mime: string; data: string; url?: string };

/** Field of a conversation or of its thread. `onSend` answers false when the message did not leave: it comes back in the field. */
export function Composer({ team, room, slot, placeholder, onSend }: { team: Team; room: Room; slot: string; placeholder: string; onSend: (m: Outgoing) => Promise<boolean> }) {
  const fb = useFeedback();
  const [text, setText] = useState(() => drafts.get(slot) ?? "");
  const [file, setFile] = useState<Picked | null>(null);
  /** Name being typed after an "@": where it starts, and its letters. */
  const [call, setCall] = useState<{ at: number; q: string } | null>(null);
  const [pick, setPick] = useState(0);
  const field = useRef<HTMLTextAreaElement>(null);
  const input = useRef<HTMLInputElement>(null);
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

  const inRoom = team.people.filter((p) => !isMe(team, p.key) && (room.kind === "public" || p.keys.some((k) => room.members.includes(k))));
  const choices = call ? [...(room.kind === "direct" ? [] : [{ key: "all", name: tr("équipe"), photo: "" }]), ...inRoom].filter((p) => p.name.toLowerCase().includes(call.q.toLowerCase())).slice(0, 6) : [];

  const typed = (value: string, caret: number) => {
    setText(value);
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

  const attach = async (f: File | undefined) => {
    if (!f) return;
    try {
      if (/^image\/(jpeg|png|webp|heic|heif)$/.test(f.type)) {
        const shot = await downscale(f);
        return setFile({ name: f.name.replace(/\.\w+$/, "") + ".jpg", mime: shot.mime, data: shot.base64, url: shot.url });
      }
      if (f.size > MAX_FILE) return fb.error(new Error("Ce fichier est trop lourd (2,9 Mo au plus)."));
      if (!f.size) return;
      setFile({ name: f.name, mime: f.type, data: await blobToBase64(f), url: f.type === "image/gif" ? URL.createObjectURL(f) : undefined });
    } catch {
      fb.error(new Error("Ce fichier n'a pas pu être lu."));
    }
  };

  const send = async () => {
    const body = text.trim();
    if (!body && !file) return;
    const kept = file;
    setText("");
    setFile(null);
    setCall(null);
    if (await onSend({ body: withMentions(team, body), file: kept ? { name: kept.name, mime: kept.mime, data: kept.data } : undefined })) return;
    setText((now) => (now ? `${body}\n${now}` : body));
    setFile((now) => now ?? kept);
  };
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
        {file && (
          <div className="mb-2 flex items-center gap-3 rounded-xl bg-fg/[0.05] p-2">
            {file.url ? <img src={file.url} alt="" className="h-12 w-12 rounded-lg object-cover" /> : <span className="grid h-12 w-12 place-items-center rounded-lg bg-brand/10 text-brand-600"><Icon name="file" /></span>}
            <span className="min-w-0 flex-1 truncate text-sm" dir="auto">{file.name}</span>
            <IconButton icon="x" label={tr("Retirer le fichier")} onClick={() => setFile(null)} />
          </div>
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
            <button type="button" onClick={() => input.current?.click()} aria-label={tr("Joindre un fichier")} title={tr("Joindre un fichier")} className={cn(small, "grid place-items-center text-fg/65 hover:bg-fg/[0.06]")}>
              <I n="paperclip" className="h-5 w-5" />
            </button>
            <input ref={input} type="file" hidden onChange={(e) => (void attach(e.target.files?.[0]), (e.target.value = ""))} />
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
                const f = [...e.clipboardData.files][0];
                if (!f) return;
                e.preventDefault();
                void attach(f);
              }}
              className="min-h-10 min-w-0 flex-1 resize-none rounded-[20px] bg-fg/[0.06] px-4 py-2 text-base leading-6 outline-none placeholder:text-fg/50 lg:rounded-none lg:bg-transparent lg:px-1 lg:text-[15px]"
            />
            {text.trim() || file || !canRecord() ? (
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => void send()} disabled={!text.trim() && !file} aria-label={tr("Envoyer")} title={tr("Envoyer")} className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-brand text-white disabled:opacity-40">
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
