import { useEffect, useRef, type RefObject } from "react";

/** Finger movement before the sheet follows. */
const SLACK = 8;
/** Pulled this far, or this fast (px/ms) once it has left its place, the sheet closes; otherwise it goes back up. */
const CLOSE_PX = 110;
const FLICK = 0.35;
const FLICK_PX = 30;
const BACK_MS = 260;

/** Moved from its header only: pulling a form by its middle would lose what is typed. */
const FIELDS = 'input:not([type="checkbox"], [type="radio"]), textarea, select, [contenteditable="true"]';
const OWN_MOVES = 'input[type="range"], textarea, select, [contenteditable="true"], [data-no-pull]';

/**
 * On phones, a window that opens from the bottom follows the finger down and closes. Its content scrolls first: the window
 * moves once the content is at its top. The way out goes on from where the finger left it (useMove).
 */
export function useDragDown(panel: RefObject<HTMLElement | null>, onClose: () => void, on = true) {
  const cb = useRef(onClose);
  cb.current = onClose;
  useEffect(() => {
    const el = panel.current;
    if (!el || !on) return;
    const behind = el.parentElement?.querySelector<HTMLElement>(':scope > [data-move="fade"]');
    let from: { x: number; y: number } | null = null;
    let pulling = false;
    let shown = 0;
    let speed = 0;
    let last = { y: 0, at: 0 };
    let scrollers: Element[] = [];

    const show = (y: number, animate = false) => {
      shown = y;
      for (const part of [el, behind]) if (part) part.style.transition = animate ? `transform ${BACK_MS}ms cubic-bezier(0.32, 0.72, 0, 1), opacity ${BACK_MS}ms` : "none";
      el.style.transform = y ? `translateY(${y}px)` : "";
      if (behind) behind.style.opacity = y ? String(Math.max(0.2, 1 - y / el.offsetHeight)) : "";
    };
    const start = (e: TouchEvent) => {
      from = null;
      const target = e.target;
      if (e.touches.length > 1 || !(target instanceof Element) || !window.matchMedia("(max-width: 639px)").matches) return;
      if (target.closest('[role="dialog"]') !== el || target.closest(OWN_MOVES)) return;
      if (el.querySelector(FIELDS) && !target.closest("header")) return;
      scrollers = [];
      for (let at: Element | null = target; at && at !== el; at = at.parentElement) {
        const css = getComputedStyle(at);
        if (css.touchAction === "none") return;
        if (/auto|scroll/.test(css.overflowY)) scrollers.push(at);
      }
      from = { x: e.touches[0].clientX, y: e.touches[0].clientY };
      speed = 0;
    };
    const move = (e: TouchEvent) => {
      if (!from) return;
      if (e.touches.length > 1) return end(true);
      const { clientX, clientY } = e.touches[0];
      if (!pulling) {
        if (scrollers.some((s) => s.scrollTop > 0) || clientY < from.y) {
          from = { x: clientX, y: clientY };
          return;
        }
        const x = Math.abs(clientX - from.x);
        if (x > SLACK && x > clientY - from.y) return end(true);
        // Not cancelable: the browser is already scrolling with this finger.
        if (clientY - from.y <= SLACK || !e.cancelable) return;
        pulling = true;
        last = { y: clientY, at: e.timeStamp };
      }
      if (e.cancelable) e.preventDefault();
      if (e.timeStamp > last.at) speed = (clientY - last.y) / (e.timeStamp - last.at);
      last = { y: clientY, at: e.timeStamp };
      show(Math.max(0, clientY - from.y - SLACK));
    };
    const end = (cancel: boolean) => {
      const close = pulling && !cancel && (shown > Math.min(CLOSE_PX, el.offsetHeight / 3) || (shown > FLICK_PX && speed > FLICK));
      from = null;
      pulling = false;
      if (!shown) return;
      if (!close) return show(0, true);
      cb.current();
      // Still there: the window refused to close (something is being saved), or closes a little later.
      window.setTimeout(() => el.isConnected && !from && show(0, true), 400);
    };
    const up = (e: TouchEvent) => {
      // A finger that stopped before leaving is not a flick.
      if (e.timeStamp - last.at > 80) speed = 0;
      if (from) end(false);
    };
    const lost = () => from && end(true);
    el.addEventListener("touchstart", start, { passive: true });
    el.addEventListener("touchmove", move, { passive: false });
    el.addEventListener("touchend", up);
    el.addEventListener("touchcancel", lost);
    return () => {
      el.removeEventListener("touchstart", start);
      el.removeEventListener("touchmove", move);
      el.removeEventListener("touchend", up);
      el.removeEventListener("touchcancel", lost);
    };
  }, [panel, on]);
}

/** On the header of the window: a small bar that shows that it can be pulled down. */
export const GRIP = "relative max-sm:before:absolute max-sm:before:left-1/2 max-sm:before:top-1.5 max-sm:before:h-1 max-sm:before:w-10 max-sm:before:-translate-x-1/2 max-sm:before:rounded-full max-sm:before:bg-fg/20 max-sm:before:content-['']";
