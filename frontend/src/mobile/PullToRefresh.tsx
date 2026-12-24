import { useEffect, useRef, useState } from "react";
import { Icon } from "../admin/icons";
import { tr } from "../admin/i18n";
import { canRefresh, refreshAll } from "../lib/refresh";

/** Distance of the circle that starts the refresh, and the furthest it goes. */
const TRIGGER = 64;
const MAX = 96;
/** Shortest time the circle turns, so that a fast answer is still seen. */
const MIN_MS = 700;

/** Only a page scrolled to its top can be pulled, never a dialog, a drawer or something being dragged. */
function pullable(target: EventTarget | null) {
  if (!(target instanceof Element) || !canRefresh() || window.scrollY > 0) return false;
  // The home page has the refresher of Ionic.
  if (target.closest("ion-content, input[type=range], [data-no-pull]") || document.querySelector('[aria-modal="true"]')) return false;
  for (let el: Element | null = target; el && el !== document.body; el = el.parentElement) {
    const css = getComputedStyle(el);
    if (css.position === "fixed" || css.touchAction === "none" || el.scrollTop > 0) return false;
  }
  return true;
}

/** Pull the page down to load it again, in Mail, Calendar, Tasks and the admin. The header and the tab bar do not move. */
export function PullToRefresh() {
  const circle = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let from: { x: number; y: number } | null = null;
    let pulling = false;
    let running = false;
    let shown = 0;
    /** What slides down under the header. */
    let page: HTMLElement | null = null;

    const show = (y: number, animate: boolean) => {
      const el = circle.current;
      shown = y;
      if (!el) return;
      el.style.transition = animate ? "transform 0.25s, opacity 0.25s" : "none";
      el.style.transform = `translate(-50%, ${y}px) rotate(${Math.round(y * 3)}deg)`;
      el.style.opacity = String(Math.min(1, Math.max(0, y - 24) / 30));
      if (!page) return;
      page.style.transition = animate ? "transform 0.25s" : "none";
      page.style.transform = y ? `translateY(${y}px)` : "";
    };
    const move = (e: TouchEvent) => {
      if (!from || e.touches.length > 1) return end(true);
      const x = e.touches[0].clientX - from.x;
      const y = e.touches[0].clientY - from.y;
      if (!pulling) {
        if (y <= 0 || Math.abs(x) >= y) {
          // Scrolling down the page, or a swipe to the side.
          if (Math.hypot(x, y) > 4) end(true);
          return;
        }
        if (y > 10) pulling = true;
      }
      // Once the browser scrolls by itself, the gesture is no longer ours.
      if (!e.cancelable) return end(true);
      e.preventDefault();
      if (pulling) show(Math.min(MAX, Math.max(0, y - 10) * 0.5), false);
    };
    const end = (cancel: boolean) => {
      document.removeEventListener("touchmove", move);
      const go = pulling && !cancel && shown >= TRIGGER;
      from = null;
      pulling = false;
      if (go) void run();
      else if (shown) show(0, true);
    };
    const run = async () => {
      running = true;
      setBusy(true);
      show(TRIGGER, true);
      navigator.vibrate?.(10);
      await Promise.all([refreshAll(), new Promise((r) => window.setTimeout(r, MIN_MS))]);
      running = false;
      setBusy(false);
      show(0, true);
    };
    const start = (e: TouchEvent) => {
      if (running || e.touches.length > 1 || !pullable(e.target)) return;
      page = document.querySelector("main");
      // The circle comes down into the space opened above the page: 12 px from its top while it turns.
      if (page && circle.current) circle.current.style.top = `${page.getBoundingClientRect().top + 12 - TRIGGER}px`;
      from = { x: e.touches[0].clientX, y: e.touches[0].clientY };
      document.addEventListener("touchmove", move, { passive: false });
    };
    const up = () => from && end(false);
    const lost = () => from && end(true);
    document.addEventListener("touchstart", start, { passive: true });
    document.addEventListener("touchend", up);
    document.addEventListener("touchcancel", lost);
    return () => {
      document.removeEventListener("touchstart", start);
      document.removeEventListener("touchmove", move);
      document.removeEventListener("touchend", up);
      document.removeEventListener("touchcancel", lost);
    };
  }, []);

  return (
    <>
      <div ref={circle} className="app-pull grid place-items-center rounded-full border border-fg/10 bg-surface text-brand-600 shadow-lg" aria-hidden="true">
        <Icon name="refresh" className={busy ? "h-5 w-5 animate-spin" : "h-5 w-5"} />
      </div>
      <span role="status" className="sr-only">
        {busy && tr("Actualisation…")}
      </span>
    </>
  );
}
