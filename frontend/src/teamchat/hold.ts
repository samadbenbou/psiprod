import { useRef, type MouseEvent, type PointerEvent } from "react";
import type { Spot } from "./Menu";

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

/** A finger held on something, or the right button of the mouse, opens what can be done with it. `except`: what keeps its own press. */
export function useHold(run: (at: Spot) => void, except = "textarea, input, video") {
  const timer = useRef(0);
  const from = useRef({ x: 0, y: 0 });
  const held = useRef(false);
  const stop = () => window.clearTimeout(timer.current);
  return {
    onPointerDown: (e: PointerEvent) => {
      held.current = e.pointerType !== "mouse";
      if (e.pointerType === "mouse" || (e.target as Element).closest(except)) return;
      const at = (from.current = { x: e.clientX, y: e.clientY });
      stop();
      timer.current = window.setTimeout(() => {
        navigator.vibrate?.(10);
        skipClick();
        run(at);
      }, 380);
    },
    onPointerMove: (e: PointerEvent) => Math.hypot(e.clientX - from.current.x, e.clientY - from.current.y) > 10 && stop(),
    onPointerUp: stop,
    onPointerCancel: stop,
    onPointerLeave: stop,
    onContextMenu: (e: MouseEvent) => {
      if ((e.target as Element).closest(except)) return;
      // The browser's own menu stays on links and on chosen words.
      if (!held.current && ((e.target as Element).closest("a") || !(window.getSelection()?.isCollapsed ?? true))) return;
      e.preventDefault();
      if (!held.current) run({ x: e.clientX, y: e.clientY });
    },
  };
}
