import { useEffect, useRef, type ReactNode, type RefObject } from "react";
import { cn } from "../../lib/utils";
import { tr } from "../i18n";
import { AIcon } from "./icons";
import "./assistant.css";

export type OrbMode = "idle" | "listening" | "thinking";

/** The red sphere of the assistant. */
export function Orb({ mode = "idle", size, children }: { mode?: OrbMode; size: number; children?: ReactNode }) {
  return (
    <span className="psi-orb" data-mode={mode} style={{ width: size, height: size }} aria-hidden="true">
      <b className="psi-orb-halo" />
      <b className="psi-orb-halo" />
      <span className="psi-orb-body">
        <i />
        <i />
        <i />
      </span>
      {children && <span className="psi-orb-icon">{children}</span>}
    </span>
  );
}

/** Three stars that twinkle, for the round button. */
export function Sparkles({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path className="psi-star" d="M10 4.5c.6 4.2 2.3 5.9 6.5 6.5-4.2.6-5.9 2.3-6.5 6.5-.6-4.2-2.3-5.9-6.5-6.5 4.2-.6 5.9-2.3 6.5-6.5Z" />
      <path className="psi-star" d="M18.2 2.6c.3 2 1.2 2.9 3.2 3.2-2 .3-2.9 1.2-3.2 3.2-.3-2-1.2-2.9-3.2-3.2 2-.3 2.9-1.2 3.2-3.2Z" />
      <path className="psi-star" d="M18 15.2c.3 1.8 1 2.5 2.8 2.8-1.8.3-2.5 1-2.8 2.8-.3-1.8-1-2.5-2.8-2.8 1.8-.3 2.5-1 2.8-2.8Z" />
    </svg>
  );
}

/** While the voice is heard: --lv of the animated parts follows `level`, which falls back to silence by itself. */
function useLevel(root: RefObject<HTMLElement | null>, level: RefObject<number>, on: boolean) {
  useEffect(() => {
    const parts = root.current?.querySelectorAll<HTMLElement>(".psi-orb, .psi-aurora");
    if (!parts?.length) return;
    const set = (v: number) => parts.forEach((p) => p.style.setProperty("--lv", v.toFixed(3)));
    if (!on || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return set(0);
    let raf = 0;
    let shown = 0;
    const step = (t: number) => {
      level.current *= 0.94;
      // A little life in the silences too, so that it is clear the microphone is open.
      const goal = Math.max(level.current, 0.1 + 0.07 * Math.sin(t / 320));
      shown += (goal - shown) * 0.2;
      set(shown);
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [root, level, on]);
}

/**
 * Full voice screen over the conversation: what is heard is written large, and the light follows the voice.
 * It stays while the answer is prepared, then gives way to the cards.
 */
export function VoiceStage({ state, text, level, big, onDone, onCancel, onType }: { state: "listening" | "writing" | "thinking"; text: string; level: RefObject<number>; big: boolean; onDone: () => void; onCancel: () => void; onType: () => void }) {
  const root = useRef<HTMLDivElement>(null);
  const done = useRef<HTMLButtonElement>(null);
  const listening = state === "listening";
  useLevel(root, level, listening);
  useEffect(() => done.current?.focus(), []);
  return (
    <div ref={root} className="absolute inset-0 z-20 flex flex-col overflow-hidden bg-canvas" data-voice-stage={state}>
      <div className="psi-aurora" aria-hidden="true">
        <i />
        <i />
        <i />
      </div>
      <p className="relative mt-5 flex items-center justify-center gap-2.5 text-sm font-semibold text-brand-600 dark:text-red-400" role="status">
        {listening && (
          <span className="psi-bars" aria-hidden="true">
            <i />
            <i />
            <i />
            <i />
          </span>
        )}
        {listening ? tr("J’écoute…") : state === "writing" ? tr("J’écris ce que vous avez dit…") : tr("Je prépare la réponse…")}
      </p>
      <div className="relative flex min-h-0 flex-1 flex-col items-center justify-center gap-9 px-6">
        <Orb mode={listening ? "listening" : "thinking"} size={big ? 176 : 148} />
        <div className="max-h-[38%] w-full max-w-[640px] overflow-y-auto text-center">
          {text ? (
            <p dir="auto" className={cn("break-words font-semibold leading-snug", text.length > 90 ? "text-lg" : "text-2xl")}>
              {text}
            </p>
          ) : (
            listening && (
              <>
                <p className="text-xl font-semibold">{tr("Parlez maintenant…")}</p>
                <p className="mx-auto mt-2 max-w-xs text-[13px] leading-relaxed text-fg/55">{tr("La demande part toute seule quand vous vous taisez.")}</p>
              </>
            )
          )}
        </div>
      </div>
      <div className="relative flex shrink-0 items-center justify-center gap-7 pb-8 pt-4">
        <StageButton icon="x" label={tr("Annuler")} onClick={onCancel} />
        {listening ? (
          <button ref={done} type="button" onClick={onDone} aria-label={tr("Envoyer")} className="grid h-[68px] w-[68px] place-items-center rounded-full bg-brand text-white shadow-[0_14px_34px_-10px_rgba(237,33,35,0.7)] transition-transform hover:scale-105 active:scale-95">
            <AIcon name="send" className="h-6 w-6 rtl:-scale-x-100" />
          </button>
        ) : (
          <span className="h-[68px] w-[68px]" />
        )}
        <StageButton icon="keyboard" label={tr("Écrire")} onClick={onType} />
      </div>
    </div>
  );
}

function StageButton({ icon, label, onClick }: { icon: string; label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="group flex w-16 flex-col items-center gap-1.5 text-[11.5px] font-medium text-fg/65">
      <span className="grid h-12 w-12 place-items-center rounded-full border border-fg/10 bg-surface text-fg transition-transform group-hover:scale-105 group-active:scale-95">
        <AIcon name={icon} className="h-5 w-5" />
      </span>
      {label}
    </button>
  );
}
