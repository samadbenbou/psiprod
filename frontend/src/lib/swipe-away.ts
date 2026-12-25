import type { CSSProperties, MouseEvent, PointerEvent } from "react";

const MOVE_PX = 6;
/** Pushed this far, or faster than this (px/ms), the message leaves; otherwise it goes back to its place. */
const AWAY_PX = 28;
const FLICK = 0.35;
const LEAVE_MS = 160;

type Gesture = { el: HTMLElement; id: number; y: number; at: number; far: number; on: boolean };
/** One finger moves one message at a time, also when the list is drawn again meanwhile. */
let gesture: Gesture | null = null;
let swallow = false;

/**
 * Spread on a small message shown over the page: a finger or the mouse pushes it off the screen, without waiting for it
 * to go by itself. `down` for the messages at the bottom of the screen, `tap` when touching the message closes it too.
 * It moves `translate`, so that `transform` stays free for the animations of the message.
 */
export function swipeAway(onClose: () => void, { down = false, tap = false } = {}) {
  const sign = down ? 1 : -1;
  const end = (e: PointerEvent<HTMLElement>, cancelled: boolean) => {
    const g = gesture;
    if (!g || g.id !== e.pointerId) return;
    gesture = null;
    if (!g.on) return;
    const away = !cancelled && (g.far > AWAY_PX || (g.far > MOVE_PX && g.far / Math.max(1, e.timeStamp - g.at) > FLICK));
    g.el.style.transition = `translate ${LEAVE_MS}ms ease-out, opacity ${LEAVE_MS}ms ease-out`;
    g.el.style.translate = away ? `0 ${sign * (g.el.offsetHeight + 40)}px` : "";
    if (!away) return;
    g.el.style.opacity = "0";
    window.setTimeout(onClose, LEAVE_MS);
  };
  return {
    style: { touchAction: "none", userSelect: "none", WebkitUserSelect: "none" } as CSSProperties,
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      if (e.button || gesture) return;
      swallow = false;
      gesture = { el: e.currentTarget, id: e.pointerId, y: e.clientY, at: e.timeStamp, far: 0, on: false };
    },
    onPointerMove: (e: PointerEvent<HTMLElement>) => {
      const g = gesture;
      if (!g || g.id !== e.pointerId) return;
      const far = (e.clientY - g.y) * sign;
      if (!g.on) {
        if (Math.abs(far) < MOVE_PX) return;
        g.on = swallow = true;
        g.el.setPointerCapture(e.pointerId);
        g.el.style.transition = "none";
      }
      g.far = far;
      // The other way, it barely follows.
      g.el.style.translate = `0 ${sign * (far > 0 ? far : far / 6)}px`;
    },
    onPointerUp: (e: PointerEvent<HTMLElement>) => end(e, false),
    onPointerCancel: (e: PointerEvent<HTMLElement>) => end(e, true),
    // Letting go at the end of a push is not a touch on the message or its buttons.
    onClickCapture: (e: MouseEvent<HTMLElement>) => {
      if (swallow) {
        swallow = false;
        e.preventDefault();
        e.stopPropagation();
      } else if (tap) onClose();
    },
  };
}
