import { useEffect, useRef, useState, type MouseEvent, type PointerEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { edgeX } from "./edge";
import { inApp } from "./app-mode";
import { IS_TOUCH, cn } from "./utils";

/** The app on a phone or tablet: rows show no icons and open with a swipe. The website, and the app on a computer, keep theirs. */
export const TOUCH_APP = inApp && IS_TOUCH;

export type SwipeAction = { key: string; label: string; icon: ReactNode; tone: "red" | "grey" | "green"; run: () => void };
/** What a swipe uncovers: `left` when the finger goes left (frames on the right of the row), `right` for the other way. */
export type SwipeActions = { left?: SwipeAction[]; right?: SwipeAction[] };

const MOVE_PX = 10;
/** Starting closer than this to the side of the screen is the phone's own "back" gesture. */
const EDGE_PX = 20;
const SETTLE_MS = 220;
const TONES = { red: "bg-brand text-white", grey: "bg-[#5b606b] text-white", green: "bg-[#0f7a4f] text-white" };

type Shown = { el: HTMLElement; side: "left" | "right"; actions: SwipeAction[] };
type Gesture = { el: HTMLElement; x: number; y: number; from: number; can: SwipeActions; on: boolean };

/** Closes the row that is open: there is one at a time in the whole app. */
let closeOpen: (() => void) | null = null;

/**
 * Rows that a finger moves aside by the width of a few small frames (edit, delete, archive); nothing happens until one
 * is touched. Spread `row(...)` on the element that moves and render `frames` once, next to the rows.
 */
export function useSwipeFrames() {
  const [shown, setShown] = useState<Shown | null>(null);
  const tray = useRef<HTMLDivElement>(null);
  const gesture = useRef<Gesture | null>(null);
  /** The row that is aside and how far, also while it opens. */
  const at = useRef<{ el: HTMLElement; x: number } | null>(null);
  const timer = useRef(0);
  const swallow = useRef(false);
  const unlisten = useRef<(() => void) | null>(null);

  const move = (el: HTMLElement, x: number, animate: boolean) => {
    window.clearTimeout(timer.current);
    at.current = { el, x };
    el.style.transition = animate ? `translate ${SETTLE_MS}ms ease-out` : "none";
    el.style.translate = `${x}px`;
  };
  const forget = () => {
    unlisten.current?.();
    unlisten.current = null;
    if (closeOpen === close.current) closeOpen = null;
  };
  /** Take the row back to its place at once. */
  const reset = () => {
    window.clearTimeout(timer.current);
    forget();
    if (at.current) {
      at.current.el.style.transition = at.current.el.style.translate = "";
      delete at.current.el.dataset.swiping;
    }
    at.current = null;
  };
  const close = useRef(() => {
    forget();
    if (!at.current) return;
    move(at.current.el, 0, true);
    timer.current = window.setTimeout(() => {
      reset();
      setShown(null);
    }, SETTLE_MS + 20);
  });
  useEffect(() => reset, []);

  const open = (el: HTMLElement, x: number) => {
    move(el, x, true);
    forget();
    closeOpen = close.current;
    const away = (e: Event) => {
      if (el.contains(e.target as Node)) return;
      close.current();
      // Touching another row of the list only closes this one.
      if (e.type === "pointerdown" && el.parentElement?.contains(e.target as Node)) dropClick();
    };
    document.addEventListener("pointerdown", away, true);
    document.addEventListener("scroll", close.current, true);
    unlisten.current = () => {
      document.removeEventListener("pointerdown", away, true);
      document.removeEventListener("scroll", close.current, true);
    };
  };

  const slide = (e: PointerEvent) => {
    const g = gesture.current;
    if (!g) return;
    const dx = e.clientX - g.x;
    if (!g.on) {
      const dy = Math.abs(e.clientY - g.y);
      if (Math.max(Math.abs(dx), dy) < MOVE_PX) return;
      // Up and down is the scrolling of the page.
      if (Math.abs(dx) < dy * 1.3) return void (gesture.current = null);
      g.on = true;
      swallow.current = true;
      if (closeOpen !== close.current) closeOpen?.();
      if (at.current && at.current.el !== g.el) reset();
      g.el.dataset.swiping = "";
    }
    const x = g.from + dx;
    const side = x < 0 ? "left" : "right";
    const actions = g.can[side];
    if (!actions?.length) return move(g.el, Math.max(-14, Math.min(14, x / 6)), false);
    if (shown?.el !== g.el || shown.side !== side) setShown({ el: g.el, side, actions });
    // Past the frames the row barely follows.
    const width = tray.current?.offsetWidth || actions.length * 80;
    move(g.el, Math.abs(x) <= width ? x : Math.sign(x) * (width + (Math.abs(x) - width) / 6), false);
  };
  const drop = (cancelled: boolean) => {
    const g = gesture.current;
    gesture.current = null;
    if (!g?.on || !at.current) return;
    const { x } = at.current;
    const width = g.can[x < 0 ? "left" : "right"]?.length ? tray.current?.offsetWidth || 0 : 0;
    const stay = width && !cancelled && Math.sign(g.from) !== -Math.sign(x) && Math.abs(x) > width * (g.from ? 0.75 : 0.3);
    if (stay) open(g.el, Math.sign(x) * width);
    else close.current();
  };

  const row = (can: SwipeActions, off = false) => ({
    "data-swipe": "" as const,
    onPointerDown: (e: PointerEvent) => {
      swallow.current = false;
      const el = e.currentTarget as HTMLElement;
      const aside = at.current?.el === el ? at.current.x : 0;
      gesture.current = null;
      if (off || e.pointerType === "mouse" || !e.isPrimary || (e.target as Element).closest("input, select, textarea, [contenteditable], .touch-none")) return;
      if (!aside && (edgeX(e.clientX) || e.clientX <= EDGE_PX || e.clientX >= window.innerWidth - EDGE_PX)) return;
      gesture.current = { el, x: e.clientX, y: e.clientY, from: aside, can, on: false };
    },
    onPointerMove: slide,
    onPointerUp: () => drop(false),
    onPointerCancel: () => drop(true),
    onClickCapture: (e: MouseEvent) => {
      // The click that ends a swipe, or a touch on the open row, which closes it.
      const aside = !!at.current && at.current.el === e.currentTarget;
      if (!swallow.current && !aside) return;
      if (!swallow.current) close.current();
      swallow.current = false;
      e.preventDefault();
      e.stopPropagation();
    },
  });

  const frames =
    shown &&
    createPortal(
      <div ref={tray} dir="ltr" className={cn("absolute inset-y-0 z-[1] flex w-max items-center gap-1.5 px-1.5 py-1", shown.side === "left" ? "left-full" : "right-full")}>
        {shown.actions.map((a) => (
          <button
            key={a.key}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              close.current();
              a.run();
            }}
            className={cn("flex h-full max-h-[72px] min-h-11 min-w-[70px] flex-col items-center justify-center gap-1 rounded-xl px-2 text-xs font-semibold", TONES[a.tone])}
          >
            {a.icon}
            <span dir="auto">{a.label}</span>
          </button>
        ))}
      </div>,
      shown.el,
    );

  return { row, frames, /** A long press took over the touch. */ cancel: () => void (gesture.current = null) };
}

type Handlers = Record<string, unknown>;
/** The handlers of a swipe with those the element already has; a click that the swipe used up stops there. */
export function both(swipe: Handlers, own: Handlers): Handlers {
  const all: Handlers = { ...own, ...swipe };
  for (const k of Object.keys(own)) {
    const [a, b] = [swipe[k], own[k]] as ((e: PointerEvent) => void)[];
    if (a && b) {
      all[k] = (e: PointerEvent) => {
        a(e);
        if (!e.isPropagationStopped()) b(e);
      };
    }
  }
  return all;
}

/** Ignore the click that ends the present touch. */
function dropClick() {
  const stop = (e: Event) => {
    e.preventDefault();
    e.stopPropagation();
    end();
  };
  const end = () => {
    window.clearTimeout(timer);
    document.removeEventListener("click", stop, true);
  };
  const timer = window.setTimeout(end, 500);
  document.addEventListener("click", stop, true);
}
