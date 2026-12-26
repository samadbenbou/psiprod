import { useEffect, useRef, type ReactNode, type RefObject } from "react";
import { flushSync } from "react-dom";
import { useMove } from "../lib/motion";
import { edgeX } from "../lib/edge";

/** Finger movement before the menu follows. */
const SLACK = 8;
/** Moved by this part of its width, or this fast (px/ms), the menu goes on to the end; otherwise it goes back. */
const PART = 0.35;
const FLICK = 0.3;
const SETTLE_MS = 240;

const isRtl = () => document.documentElement.dir === "rtl";

/**
 * The side menu of phones, over the page. A swipe from the side of the screen where it lives opens it, a swipe back
 * closes it, and it follows the finger. `page` is the element that listens; `on` is false where there is no menu.
 */
export function SideDrawer({ open, onOpen, page, on = true, closeLabel, children }: { open: boolean; onOpen: (open: boolean) => void; page: RefObject<HTMLElement | null>; on?: boolean; closeLabel: string; children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  const live = useRef({ open, onOpen });
  live.current = { open, onOpen };

  useEffect(() => {
    const el = page.current;
    if (!el || !on) return;
    let from: { x: number; y: number; opening: boolean } | null = null;
    let moving = false;
    let shown = 0; // 0: closed, 1: open
    let speed = 0;
    let last = { x: 0, at: 0 };
    const parts = () => ({ menu: root.current?.querySelector<HTMLElement>('[data-move="side"]'), behind: root.current?.querySelector<HTMLElement>('[data-move="fade"]') });
    const show = (part: number, animate = false) => {
      shown = part;
      const { menu, behind } = parts();
      if (menu) {
        menu.style.transition = animate ? `transform ${SETTLE_MS}ms cubic-bezier(0.32, 0.72, 0, 1)` : "none";
        menu.style.transform = part === 1 ? "" : `translateX(${(part - 1) * 100 * (isRtl() ? -1 : 1)}%)`;
      }
      if (behind) {
        behind.style.transition = animate ? `opacity ${SETTLE_MS}ms` : "none";
        behind.style.opacity = part === 1 ? "" : String(part);
      }
    };

    const start = (e: TouchEvent) => {
      if (moving) return;
      from = null;
      const target = e.target;
      if (e.touches.length > 1 || !(target instanceof Element) || !window.matchMedia("(max-width: 1023px)").matches) return;
      const { clientX: x, clientY: y } = e.touches[0];
      const opening = !live.current.open;
      if (opening) {
        if (edgeX(x) === null || target.closest('[role="dialog"], [aria-modal="true"], [data-swipe-back]')) return;
        // A line that is already scrolled sideways goes back first.
        for (let at: Element | null = target; at && at !== el; at = at.parentElement) if (at.scrollLeft) return;
        // iPhones take a swipe from the very edge as "previous page", unless the touch is refused at once.
        if (edgeX(x) === "border" && e.cancelable) e.preventDefault();
      } else if (!root.current?.contains(target)) return;
      from = { x, y, opening };
      speed = 0;
    };
    const move = (e: TouchEvent) => {
      if (!from) return;
      if (e.touches.length > 1) return end(true);
      const way = isRtl() ? -1 : 1;
      const { clientX, clientY } = e.touches[0];
      const dx = (clientX - from.x) * way;
      if (!moving) {
        const along = from.opening ? dx : -dx;
        const dy = Math.abs(clientY - from.y);
        if (Math.max(Math.abs(dx), dy) <= SLACK) return;
        // Up and down is the scrolling. Not cancelable: the browser is already scrolling with this finger.
        if (along < dy * 1.2 || !e.cancelable) return void (from = null);
        moving = true;
        last = { x: clientX, at: e.timeStamp };
        if (from.opening) {
          flushSync(() => live.current.onOpen(true));
          // It follows the finger, and does not come in by itself.
          for (const part of Object.values(parts())) part?.getAnimations().forEach((a) => a.cancel());
        }
      }
      if (e.cancelable) e.preventDefault();
      if (e.timeStamp > last.at) speed = ((clientX - last.x) * way) / (e.timeStamp - last.at);
      last = { x: clientX, at: e.timeStamp };
      const width = parts().menu?.offsetWidth || 288;
      show(Math.min(1, Math.max(0, (from.opening ? 0 : 1) + (dx + (from.opening ? -SLACK : SLACK)) / width)));
    };
    const end = (cancel: boolean) => {
      const was = from;
      from = null;
      if (!moving || !was) return;
      moving = false;
      const gone = was.opening ? shown : 1 - shown;
      const forward = !cancel && (gone > PART || (was.opening ? speed : -speed) > FLICK) && (was.opening ? speed : -speed) > -FLICK;
      if (forward === was.opening) show(1, true);
      else live.current.onOpen(false);
    };
    const up = (e: TouchEvent) => {
      // A finger that stopped before leaving is not a flick.
      if (e.timeStamp - last.at > 80) speed = 0;
      end(false);
    };
    const lost = () => end(true);
    el.addEventListener("touchstart", start, { passive: false });
    el.addEventListener("touchmove", move, { passive: false });
    el.addEventListener("touchend", up);
    el.addEventListener("touchcancel", lost);
    return () => {
      el.removeEventListener("touchstart", start);
      el.removeEventListener("touchmove", move);
      el.removeEventListener("touchend", up);
      el.removeEventListener("touchcancel", lost);
    };
  }, [page, on]);

  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => e.key === "Escape" && live.current.onOpen(false);
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [open]);

  return <div ref={root}>{open && <Panel closeLabel={closeLabel} onClose={() => onOpen(false)}>{children}</Panel>}</div>;
}

function Panel({ onClose, closeLabel, children }: { onClose: () => void; closeLabel: string; children: ReactNode }) {
  return (
    <div ref={useMove<HTMLDivElement>()} className="fixed inset-0 z-50 lg:hidden">
      <button type="button" data-move="fade" aria-label={closeLabel} className="absolute inset-0 bg-ink/50" onClick={onClose} />
      <aside data-move="side" className="absolute inset-y-0 start-0 w-72 max-w-[85vw]">
        {children}
      </aside>
    </div>
  );
}
