import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { tr, uiLocale } from "../admin/i18n";
import { Icon } from "../admin/icons";
import { useMove } from "../lib/motion";
import { cn } from "../lib/utils";
import { Rich, isMe, nameOf } from "./people";
import { saveFile } from "./MessageRow";
import type { Message, Team } from "./types";

/** Further than this, the finger goes to the next picture, or closes. */
const FAR_PX = 60;

/** Pictures and videos of a conversation over the whole screen, one after the other. */
export function Viewer({ team, list, start, onClose, onForward, onShow }: { team: Team; list: Message[]; start: number; onClose: () => void; onForward: (m: Message) => void; /** To its place in the conversation. */ onShow?: (m: Message) => void }) {
  const root = useMove<HTMLDivElement>();
  const [id, setId] = useState(start);
  const at = Math.max(0, list.findIndex((m) => m.id === id));
  const m = list[at];
  const stage = useRef<HTMLDivElement>(null);
  const from = useRef<{ x: number; y: number } | null>(null);
  const rtl = document.documentElement.dir === "rtl";
  const step = (n: number) => list[at + n] && setId(list[at + n].id);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowRight") step(rtl ? -1 : 1);
      if (e.key === "ArrowLeft") step(rtl ? 1 : -1);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  if (!m?.file) return null;

  const move = (x: number, y: number, back = false) => {
    if (!stage.current) return;
    stage.current.style.transition = back ? "translate 200ms ease-out" : "none";
    stage.current.style.translate = `${x}px ${y}px`;
  };
  const up = (e: PointerEvent) => {
    const f = from.current;
    from.current = null;
    if (!f) return;
    const [dx, dy] = [e.clientX - f.x, e.clientY - f.y];
    move(0, 0, true);
    if (Math.abs(dx) > FAR_PX && Math.abs(dx) > Math.abs(dy)) step(dx < 0 !== rtl ? 1 : -1);
    else if (dy > FAR_PX * 1.5) onClose();
  };
  const src = `/api/team-chat/files/${m.file.id}`;
  const btn = "grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white/15 text-white hover:bg-white/25";
  const act = (icon: string, label: string, run: () => void): ReactNode => (
    <button type="button" onClick={run} aria-label={tr(label)} title={tr(label)} className={btn}>
      <Icon name={icon} className="h-5 w-5" />
    </button>
  );
  return createPortal(
    <div ref={root} data-move="fade" role="dialog" aria-modal="true" aria-label={m.file.name} className="fixed inset-0 z-[105] flex flex-col bg-black pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)] text-white">
      <div className="flex items-center gap-2 p-3">
        {act("back", "Retour", onClose)}
        <span className="min-w-0 flex-1 px-1">
          <bdi className="block truncate font-semibold">{isMe(team, m.person) ? tr("Vous") : nameOf(team, m.person)}</bdi>
          <span className="block truncate text-xs text-white/70">{new Date(m.at).toLocaleString(uiLocale(), { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })}</span>
        </span>
        {onShow && act("chat", "Voir dans la conversation", () => onShow(m))}
        {act("forward", "Transférer", () => onForward(m))}
        {act("download", "Enregistrer", () => m.file && saveFile(m.file))}
      </div>
      <div
        className="relative min-h-0 flex-1 touch-none overflow-hidden"
        onPointerDown={(e) => e.pointerType !== "mouse" && !(e.target as Element).closest("video, button") && (from.current = { x: e.clientX, y: e.clientY })}
        onPointerMove={(e) => {
          const f = from.current;
          if (!f) return;
          const [dx, dy] = [e.clientX - f.x, e.clientY - f.y];
          move(Math.abs(dx) > Math.abs(dy) ? dx : 0, Math.abs(dy) >= Math.abs(dx) ? Math.max(0, dy) : 0);
        }}
        onPointerUp={up}
        onPointerCancel={up}
      >
        <div ref={stage} className="grid h-full place-items-center p-2">
          {m.file.mime.startsWith("video/") ? (
            <video key={m.id} src={src} controls autoPlay playsInline className="max-h-full max-w-full" />
          ) : (
            <img key={m.id} src={src} alt={m.file.name} draggable={false} className="max-h-full max-w-full object-contain" />
          )}
        </div>
        {list.length > 1 &&
          [-1, 1].map((n) => (
            <button key={n} type="button" disabled={!list[at + n]} onClick={() => step(n)} aria-label={tr(n < 0 ? "Précédent" : "Suivant")} className={cn(btn, "absolute top-1/2 hidden -translate-y-1/2 disabled:opacity-0 lg:grid", n < 0 ? "start-4" : "end-4")}>
              <Icon name="chevronRight" className={cn("h-5 w-5", n < 0 && "rotate-180")} />
            </button>
          ))}
      </div>
      {m.body && (
        <p dir="auto" className="max-h-28 shrink-0 overflow-y-auto whitespace-pre-wrap px-5 py-3 text-center text-[15px] [&_a]:text-white">
          <Rich team={team} body={m.body} />
        </p>
      )}
    </div>,
    document.body,
  );
}
