import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { tr, useUiLang } from "../admin/i18n";
import { Icon } from "../admin/icons";
import { Avatar } from "../admin/security-ui";
import { api, ApiError } from "../lib/api";
import { useMove } from "../lib/motion";
import { answerRing, endRing, refuseRing, type Ring } from "../lib/ring";
import { cn } from "../lib/utils";
import { startRingtone } from "./ringtone";

/** A colleague is calling: the whole screen on phones, a card on computers, over any page of PSIPROD. */
export default function Ringing({ ring }: { ring: Ring }) {
  useUiLang();
  const root = useMove<HTMLDivElement>();
  const [state, setState] = useState<"" | "busy" | "over">("");
  const over = state === "over";

  const pressed = useRef(false);
  const accept = () => {
    if (pressed.current) return;
    pressed.current = true;
    setState("busy");
    answerRing(ring).catch(() => setState("over"));
  };
  const press = useRef(accept);
  press.current = accept;

  useEffect(() => (over ? undefined : startRingtone()), [over]);
  useEffect(() => {
    // Answered on another device, or the caller has given up.
    const ask = () => {
      // "Answer" was touched on the notification itself (public/mail-sw.js).
      if (new URLSearchParams(window.location.search).get("answer") === String(ring.id)) return press.current();
      if (Date.now() > ring.until + 5000) return endRing(ring.id);
      api<{ ringing: boolean }>(`team-chat/calls/${ring.id}`).then((r) => r.ringing || endRing(ring.id), (e) => e instanceof ApiError && e.status === 404 && endRing(ring.id));
    };
    ask();
    const timer = window.setInterval(ask, 2500);
    return () => window.clearInterval(timer);
  }, [ring]);
  useEffect(() => {
    if (!over) return;
    const timer = window.setTimeout(() => endRing(ring.id), 2500);
    return () => window.clearTimeout(timer);
  }, [over, ring.id]);


  const round = "grid h-[68px] w-[68px] place-items-center rounded-full text-white transition-transform active:scale-95 disabled:opacity-60 lg:h-12 lg:w-12";
  return createPortal(
    <div ref={root} role="alertdialog" aria-modal="true" aria-label={tr("{name} vous appelle", { name: ring.name })} className="fixed inset-0 z-[300] text-white lg:inset-auto lg:end-6 lg:top-6 lg:w-[380px]">
      <div data-move="fade" className="flex h-full flex-col items-center justify-between bg-[#0e0f11] px-6 pb-[calc(3.5rem+env(safe-area-inset-bottom))] pt-[calc(5rem+env(safe-area-inset-top))] text-center lg:flex-row lg:gap-3.5 lg:rounded-3xl lg:p-4 lg:text-start lg:shadow-2xl lg:ring-1 lg:ring-white/10">
        <div className="flex min-w-0 max-w-full flex-col items-center lg:flex-1 lg:flex-row lg:gap-3.5">
          <span className="relative grid shrink-0 place-items-center">
            {!over && <span className="absolute inset-0 animate-ping rounded-full bg-brand/40 [animation-duration:1.8s] motion-reduce:hidden" />}
            <span className="relative lg:hidden"><Avatar name={ring.name} src={ring.photo} size={132} /></span>
            <span className="relative hidden lg:block"><Avatar name={ring.name} src={ring.photo} size={52} /></span>
          </span>
          <span className="mt-8 block min-w-0 max-w-full lg:mt-0">
            <bdi className="block truncate text-[28px] font-bold leading-9 lg:text-base lg:leading-6">{ring.name}</bdi>
            <span role="status" className="mt-1 block truncate text-base text-white/70 lg:mt-0 lg:text-[13px]">
              {over ? tr("L'appel est terminé") : tr(ring.video ? "Appel vidéo entrant" : "Appel audio entrant")}
              {!over && ring.channel && <bdi> · #{ring.channel === "general" ? tr("Général") : ring.channel}</bdi>}
            </span>
          </span>
        </div>
        {!over && (
          <div className="flex w-full max-w-72 justify-between lg:w-auto lg:shrink-0 lg:gap-2.5">
            <Action label={tr("Refuser")}>
              <button type="button" onClick={() => void refuseRing(ring)} disabled={state === "busy"} aria-label={tr("Refuser")} title={tr("Refuser")} className={cn(round, "bg-brand")}>
                <Icon name="hangup" className="h-7 w-7 lg:h-5 lg:w-5" />
              </button>
            </Action>
            <Action label={tr("Décrocher")}>
              <button type="button" onClick={accept} disabled={state === "busy"} aria-label={tr("Décrocher")} title={tr("Décrocher")} className={cn(round, "bg-[#12803c]")}>
                <Icon name={ring.video ? "video" : "phone"} className="h-7 w-7 lg:h-5 lg:w-5" />
              </button>
            </Action>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}

const Action = ({ label, children }: { label: string; children: ReactNode }) => (
  <span className="flex flex-col items-center gap-2.5">
    {children}
    <span aria-hidden="true" className="text-sm text-white/80 lg:hidden">{label}</span>
  </span>
);
