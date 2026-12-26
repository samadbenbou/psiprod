import { useEffect } from "react";

/** Way of the finger before the bars leave, or come back. */
const LEAVE_PX = 24;
const RETURN_PX = 36;
/** While the bars move, the list changes height and can scroll by itself. */
const SETTLE_MS = 320;
const AWAY = "app-away";

/** The list of the page: the other things that scroll (menus, dialogs, an open message) leave the bars alone. */
function listOf(target: EventTarget | null) {
  if (!(target instanceof Element)) return null;
  if (target.matches("ion-content")) return target.shadowRoot?.querySelector(".inner-scroll") ?? null;
  return target.matches(".under-tabs-scroll, .app-scroll") ? target : null;
}

/**
 * Scrolling down gives the whole screen to the list, as in Gmail: the top bar with the title and the tab bar leave, and
 * "Create" becomes a round icon (mobile.css). They come back when scrolling up, at the top, and on another `page`.
 * The settings keep their way back (app-full).
 */
export function useScrollAway(page: string) {
  useEffect(() => {
    const root = document.documentElement;
    let list: Element | null = null;
    let last = 0;
    let way = 0;
    let still = 0;
    const set = (away: boolean) => {
      way = 0;
      if (root.classList.contains(AWAY) === away) return;
      still = performance.now() + SETTLE_MS;
      if (away) root.style.setProperty("--app-head", `${document.querySelector<HTMLElement>(".app-head")?.offsetHeight ?? 0}px`);
      root.classList.toggle(AWAY, away);
    };
    const scroll = (e: Event) => {
      const el = listOf(e.target);
      if (!el || root.classList.contains("app-full") || !window.matchMedia("(max-width: 1023px)").matches) return;
      const top = el.scrollTop;
      const end = el.scrollHeight - el.clientHeight;
      if (el !== list) {
        list = el;
        last = top;
        way = 0;
      }
      const step = top - last;
      last = top;
      if (top <= 8) return set(false);
      // At the end, iPhones bounce back: that is not a scroll up.
      if (performance.now() < still || top >= end - 2) return;
      way = Math.sign(step) === Math.sign(way) ? way + step : step;
      if (way < -RETURN_PX) set(false);
      // A list that is hardly longer than the screen would no longer scroll. A search in the top bar stays.
      else if (way > LEAVE_PX && end > window.innerHeight * 0.4 && !document.querySelector(".app-bar :is([role=search], input)")) set(true);
    };
    // Another filter or a deleted line can leave a list too short to scroll back.
    let timer = 0;
    const check = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => (!list?.isConnected || list.scrollTop <= 8 || getComputedStyle(list).visibility === "hidden") && set(false), 700);
    };
    document.addEventListener("scroll", scroll, { capture: true, passive: true });
    document.addEventListener("ionScroll", scroll);
    document.addEventListener("click", check);
    document.addEventListener("touchend", check, { passive: true });
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("scroll", scroll, { capture: true });
      document.removeEventListener("ionScroll", scroll);
      document.removeEventListener("click", check);
      document.removeEventListener("touchend", check);
      root.classList.remove(AWAY);
    };
  }, [page]);
}
