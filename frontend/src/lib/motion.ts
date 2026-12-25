import { useLayoutEffect, useRef } from "react";

/**
 * How what opens over the page comes in and goes away: "up" (from the bottom, back down), "side" (menu, from its edge),
 * "fade" and "pop" (small menu, from its button). On computers, "up" is a short move for a dialog;
 * a question (data-dialog="center") grows in the middle of the screen.
 */
export type Move = "up" | "side" | "fade" | "pop";

const EASE = "cubic-bezier(0.32, 0.72, 0, 1)";
const TIME = { up: 340, side: 300, fade: 240, pop: 180 };

function away(move: Move, el: HTMLElement): Keyframe {
  if (move === "fade") return { opacity: 0 };
  if (move === "pop") return { opacity: 0, transform: "scale(0.86) translateY(10px)" };
  if (move === "side") return { transform: `translateX(${document.documentElement.dir === "rtl" ? "100%" : "-100%"})` };
  if (el.dataset.dialog === "center") return { opacity: 0, transform: "scale(0.94)" };
  if (el.dataset.dialog !== undefined && window.matchMedia("(min-width: 640px)").matches) return { opacity: 0, transform: "translateY(24px) scale(0.98)" };
  return { transform: `translateY(${Math.min(el.offsetHeight, window.innerHeight)}px)` };
}

const moving = (root: HTMLElement) => [root, ...root.querySelectorAll<HTMLElement>("[data-move]")].filter((el) => el.dataset.move);
const still = () => !Element.prototype.animate || window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Moves the element that gets the returned ref, and those inside it, when they have a `data-move`. The way out needs nothing
 * from the parent: once React has removed the element, whatever closed it, a lifeless copy leaves the screen.
 */
export function useMove<T extends HTMLElement>(on = true) {
  const ref = useRef<T>(null);
  useLayoutEffect(() => {
    const root = ref.current;
    if (!on || !root || still()) return;
    // Started here and not in CSS: a field with autoFocus is focused at its final place, so iPhones do not scroll to it.
    for (const el of moving(root)) {
      const move = el.dataset.move as Move;
      el.animate([away(move, el), {}], { duration: TIME[move], easing: EASE });
    }
    return () => {
      if (!root.isConnected || !moving(root).length) return;
      const box = root.getBoundingClientRect();
      const copy = root.cloneNode(true) as T;
      const kept = [...root.querySelectorAll<HTMLElement>("*")];
      const parts = [...copy.querySelectorAll<HTMLElement>("*")];
      const scrolled = kept.map((el) => el.scrollTop);
      for (const el of [copy, ...parts]) for (const a of ["id", "name", "role", "autofocus", "data-assistant-avoid"]) el.removeAttribute(a);
      parts.forEach((el, i) => {
        const field = kept[i];
        if (el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement) el.value = (field as HTMLInputElement).type === "file" ? "" : (field as HTMLInputElement).value;
        if (el instanceof HTMLIFrameElement || el instanceof HTMLVideoElement) el.removeAttribute("src");
      });
      copy.inert = true;
      copy.setAttribute("aria-hidden", "true");
      Object.assign(copy.style, { position: "fixed", inset: "auto", top: `${box.top}px`, left: `${box.left}px`, width: `${box.width}px`, height: `${box.height}px`, maxWidth: "none", maxHeight: "none", margin: "0", pointerEvents: "none" });
      document.body.append(copy);
      parts.forEach((el, i) => scrolled[i] && (el.scrollTop = scrolled[i]));
      const all = moving(copy).map((el) => {
        const move = el.dataset.move as Move;
        return el.animate([{}, away(move, el)], { duration: TIME[move] * 0.8, easing: EASE, fill: "forwards" }).finished;
      });
      void Promise.allSettled(all).then(() => copy.remove());
    };
  }, [on]);
  return ref;
}
