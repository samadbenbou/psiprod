import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { useI18n } from "../../lib/i18n";
import { useLenis } from "../SmoothScroll";

export type LightboxImage = { src: string; alt: string; caption?: string };

/** Full-screen gallery viewer: keyboard (Esc, arrows — mirrored in Arabic), swipe, counter and caption. */
export function Lightbox({ images, index, onClose, onIndex }: { images: LightboxImage[]; index: number | null; onClose: () => void; onIndex: (i: number) => void }) {
  const { t, dir } = useI18n();
  const lenis = useLenis();
  const dialog = useRef<HTMLDivElement>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const swiped = useRef(false);
  const open = index !== null && images.length > 0;
  const n = images.length;
  const go = (delta: number) => index !== null && onIndex((index + delta + n) % n);

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    lenis.current?.stop();
    const overflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    dialog.current?.focus();
    return () => {
      lenis.current?.start();
      document.documentElement.style.overflow = overflow;
      previous?.focus?.();
    };
  }, [open, lenis]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowRight") go(dir === "rtl" ? -1 : 1);
      else if (e.key === "ArrowLeft") go(dir === "rtl" ? 1 : -1);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // Preload the neighbours.
  useEffect(() => {
    if (index === null) return;
    for (const d of [1, -1]) {
      const img = new Image();
      img.src = images[(index + d + n) % n]?.src || "";
    }
  }, [index, images, n]);

  if (typeof document === "undefined") return null;
  const current = index !== null ? images[index] : null;
  const arrow = (side: "prev" | "next") => (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        go(side === "next" ? 1 : -1);
      }}
      aria-label={t(side === "next" ? "work.next" : "work.prev")}
      className="grid h-12 w-12 shrink-0 place-items-center rounded-full border border-white/20 bg-black/40 text-white backdrop-blur transition-colors hover:border-brand hover:bg-brand"
    >
      <svg viewBox="0 0 24 24" className="h-5 w-5 rtl:-scale-x-100" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <path d={side === "next" ? "M9 5l7 7-7 7" : "M15 5l-7 7 7 7"} />
      </svg>
    </button>
  );

  return createPortal(
    <AnimatePresence>
      {open && current && (
        <motion.div
          ref={dialog}
          role="dialog"
          aria-modal="true"
          aria-label={current.alt}
          tabIndex={-1}
          dir={dir}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.25 }}
          className="fixed inset-0 z-[120] flex flex-col bg-[#060607]/95 text-white outline-none backdrop-blur-md"
          onClick={() => {
            if (swiped.current) swiped.current = false;
            else onClose();
          }}
          onPointerDown={(e) => (start.current = { x: e.clientX, y: e.clientY })}
          onPointerUp={(e) => {
            const s = start.current;
            start.current = null;
            if (!s || n < 2) return;
            const dx = e.clientX - s.x;
            if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(e.clientY - s.y)) {
              swiped.current = true;
              window.setTimeout(() => (swiped.current = false), 400);
              go((dx < 0 ? 1 : -1) * (dir === "rtl" ? -1 : 1));
            }
          }}
        >
          <div className="flex items-center justify-between gap-4 px-5 py-4 sm:px-8">
            <span className="text-sm tabular-nums text-white/60" aria-live="polite">
              {index! + 1} / {n}
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label={t("work.close")}
              className="grid h-11 w-11 place-items-center rounded-full border border-white/20 transition-colors hover:border-brand hover:bg-brand"
            >
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <path d="M6 6l12 12M18 6 6 18" />
              </svg>
            </button>
          </div>
          <div className="relative flex min-h-0 flex-1 items-center justify-center gap-4 px-3 sm:px-8">
            {n > 1 && <div className="absolute start-3 z-10 hidden sm:block">{arrow("prev")}</div>}
            <AnimatePresence mode="wait" initial={false}>
              <motion.figure
                key={current.src}
                initial={{ opacity: 0, scale: 0.97 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.97 }}
                transition={{ duration: 0.25 }}
                className="flex h-full max-h-full w-full flex-col items-center justify-center"
                onClick={(e) => {
                  e.stopPropagation();
                  swiped.current = false;
                }}
              >
                <img src={current.src} alt={current.alt} className="max-h-[calc(100svh-180px)] max-w-full select-none rounded-xl object-contain" draggable={false} />
                {current.caption && <figcaption className="mt-4 max-w-2xl px-4 text-center text-sm leading-relaxed text-white/70 sm:text-base">{current.caption}</figcaption>}
              </motion.figure>
            </AnimatePresence>
            {n > 1 && <div className="absolute end-3 z-10 hidden sm:block">{arrow("next")}</div>}
          </div>
          {n > 1 && (
            <div className="flex justify-center gap-3 py-4 sm:hidden" onClick={(e) => e.stopPropagation()}>
              {arrow("prev")}
              {arrow("next")}
            </div>
          )}
          <div className="h-4 sm:h-8" />
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
