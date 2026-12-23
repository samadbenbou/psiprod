import Lenis from "lenis";
import { createContext, useContext, useEffect, useRef, type ReactNode } from "react";
import { IS_TOUCH, prefersReducedMotion } from "../lib/utils";

/** The part of Lenis that the site uses. */
type Scroller = Pick<Lenis, "stop" | "start" | "scrollTo">;

/**
 * Phones and tablets scroll by themselves. Lenis would only add touch listeners that make Safari wait for
 * JavaScript before it scrolls, and a loop on every frame. This does the rest of its job: hold the page, go to a place.
 */
const nativeScroller: Scroller = {
  stop: () => document.documentElement.classList.add("lenis", "lenis-stopped"),
  start: () => document.documentElement.classList.remove("lenis", "lenis-stopped"),
  scrollTo: (target, { offset = 0, immediate = false } = {}) => {
    const el = typeof target === "string" ? document.querySelector(target) : target;
    const top = typeof el === "number" ? el : el instanceof Element ? el.getBoundingClientRect().top + window.scrollY : 0;
    window.scrollTo({ top: top + offset, behavior: immediate ? "instant" : "smooth" });
  },
};

const LenisContext = createContext<{ current: Scroller | null }>({ current: null });

export function SmoothScroll({ children }: { children: ReactNode }) {
  const ref = useRef<Scroller | null>(null);
  useEffect(() => {
    if (IS_TOUCH) {
      ref.current = nativeScroller;
      return () => {
        nativeScroller.start();
        ref.current = null;
      };
    }
    if (prefersReducedMotion()) return;
    const lenis = new Lenis({ autoRaf: true, lerp: 0.1, wheelMultiplier: 1, smoothWheel: true });
    ref.current = lenis;
    return () => {
      lenis.destroy();
      ref.current = null;
    };
  }, []);
  return <LenisContext.Provider value={ref}>{children}</LenisContext.Provider>;
}

export function useLenis() {
  return useContext(LenisContext);
}

export function scrollToTop(lenis: Scroller | null, immediate = true) {
  if (lenis) lenis.scrollTo(0, { immediate, force: true });
  else window.scrollTo({ top: 0, behavior: immediate ? "instant" : "smooth" });
}
