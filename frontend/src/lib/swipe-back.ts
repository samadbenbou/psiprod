import { useEffect, useRef, type RefObject } from "react";
import { flushSync } from "react-dom";

/** Finger movement before the page follows. */
const SLACK = 10;
/** Moved by this part of its width, or this fast (px/ms), the page leaves; otherwise it comes back. */
const PART = 0.3;
const FLICK = 0.35;
const SETTLE_MS = 220;
/** Border of the screen that iPhones keep for "previous page", unless the touch is refused at once. */
const BORDER_PX = 16;

/** Sent by a frame inside the page when its content is there: a finger on it is not seen by the page. */
export const FRAME_READY = "swipe-frame";

/** What is under the finger can still scroll that way: the finger scrolls it. */
function scrolls(target: Element, dx: number) {
  for (let el: Element | null = target; el; el = el.parentElement) {
    if (el.scrollWidth <= el.clientWidth + 1) continue;
    const root = el === el.ownerDocument.documentElement;
    if (!root && !/auto|scroll/.test(getComputedStyle(el).overflowX)) continue;
    const at = Math.abs(el.scrollLeft);
    const rtl = getComputedStyle(el).direction === "rtl";
    if ((dx > 0) !== rtl ? at > 1 : at < el.scrollWidth - el.clientWidth - 1) return true;
  }
  return false;
}

/**
 * Phones: a sideways swipe, either way, leaves the page and calls `onBack`. The page follows the finger over what is
 * behind it (`behind`, hidden the rest of the time). The swipe can start anywhere in `area`, up to the sides of the
 * screen: mark it `data-swipe-back`, so that the side menu leaves them alone. `below`: screen width where it works.
 */
export function useSwipeBack({ area, page, behind, below, on, onBack }: { area: RefObject<HTMLElement | null>; page: RefObject<HTMLElement | null>; behind: RefObject<HTMLElement | null>; below: number; on: boolean; onBack: () => void }) {
  const back = useRef(onBack);
  back.current = onBack;

  useEffect(() => {
    const el = page.current;
    const surface = area.current;
    if (!el || !surface || !on) return;
    let from: { x: number; y: number; target: Element } | null = null;
    let moving = false;
    let x = 0;
    let speed = 0;
    let last = { x: 0, at: 0 };
    let timer = 0;

    const show = (to: number, animate = false) => {
      x = to;
      el.style.transition = animate ? `transform ${SETTLE_MS}ms cubic-bezier(0.32, 0.72, 0, 1)` : "none";
      el.style.transform = to ? `translateX(${to}px)` : "";
    };
    const uncover = (shown: boolean) => {
      if (behind.current) behind.current.style.visibility = shown ? "visible" : "";
    };
    const reset = () => {
      window.clearTimeout(timer);
      timer = 0;
      el.style.transition = el.style.transform = "";
      uncover(false);
    };

    const start = (e: TouchEvent) => {
      if (timer || moving) return;
      from = null;
      const target = e.target as Element;
      if (e.touches.length > 1 || window.innerWidth >= below || target.closest?.('input, textarea, select, [role="dialog"], [aria-modal="true"]')) return;
      // On the screen, not in the page: a frame moves with the page.
      const { screenX, screenY, clientX } = e.touches[0];
      if (target.ownerDocument === document && (clientX <= BORDER_PX || clientX >= window.innerWidth - BORDER_PX) && e.cancelable) e.preventDefault();
      from = { x: screenX, y: screenY, target };
      speed = 0;
    };
    const move = (e: TouchEvent) => {
      if (!from) return;
      if (e.touches.length > 1) return end(true);
      const { screenX, screenY } = e.touches[0];
      const dx = screenX - from.x;
      if (!moving) {
        const dy = Math.abs(screenY - from.y);
        if (Math.max(Math.abs(dx), dy) <= SLACK) return;
        // Up and down is the scrolling, and a finger that selects text is not a swipe.
        if (Math.abs(dx) < dy * 1.5 || !e.cancelable || !(from.target.ownerDocument.getSelection()?.isCollapsed ?? true) || scrolls(from.target, dx)) return void (from = null);
        moving = true;
        last = { x: screenX, at: e.timeStamp };
        uncover(true);
      }
      if (e.cancelable) e.preventDefault();
      if (e.timeStamp > last.at) speed = (screenX - last.x) / (e.timeStamp - last.at);
      last = { x: screenX, at: e.timeStamp };
      show(dx - Math.sign(dx) * SLACK);
    };
    const end = (cancel: boolean) => {
      from = null;
      if (!moving) return;
      moving = false;
      const way = Math.sign(x);
      const gone = !cancel && way !== 0 && (Math.abs(x) > el.offsetWidth * PART || speed * way > FLICK) && speed * way > -FLICK;
      show(gone ? way * window.innerWidth : 0, true);
      timer = window.setTimeout(() => {
        if (gone) flushSync(() => back.current());
        reset();
      }, SETTLE_MS);
    };
    const up = (e: TouchEvent) => {
      // A finger that stopped before leaving is not a flick.
      if (e.timeStamp - last.at > 80) speed = 0;
      end(false);
    };
    const lost = () => end(true);

    const listen = (to: HTMLElement | Document) => {
      to.addEventListener("touchstart", start as EventListener, { passive: false });
      to.addEventListener("touchmove", move as EventListener, { passive: false });
      to.addEventListener("touchend", up as EventListener);
      to.addEventListener("touchcancel", lost);
      return () => {
        to.removeEventListener("touchstart", start as EventListener);
        to.removeEventListener("touchmove", move as EventListener);
        to.removeEventListener("touchend", up as EventListener);
        to.removeEventListener("touchcancel", lost);
      };
    };
    const off = [listen(surface)];
    const frame = (e: Event) => {
      const doc = (e.target as HTMLIFrameElement).contentDocument;
      if (doc) off.push(listen(doc));
    };
    el.addEventListener(FRAME_READY, frame);
    return () => {
      off.forEach((stop) => stop());
      el.removeEventListener(FRAME_READY, frame);
      reset();
    };
  }, [area, page, behind, below, on]);
}
