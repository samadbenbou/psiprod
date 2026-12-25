import { useLayoutEffect, useRef } from "react";

const kept: Record<string, number> = {};

/** Brings the open page's entry to the middle of the menu, unless it is already in view. */
function showCurrent(el: HTMLElement) {
  const item = el.querySelector('[aria-current="page"]')?.getBoundingClientRect();
  if (!item) return;
  const box = el.getBoundingClientRect();
  if (item.top >= box.top && item.bottom <= box.bottom) return;
  el.scrollTop += item.top + item.height / 2 - (box.top + box.height / 2);
}

/**
 * Ref for a side menu: it opens where it was left, with the open page always in view. While `on` is false, its
 * position is not kept. `page`: the address, for a menu that stays on the screen while the page changes.
 */
export function useKeptScroll<T extends HTMLElement>(key: string, on = true, page = "") {
  const ref = useRef<T>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !on) return;
    el.scrollTop = kept[key] ?? 0;
    const keep = () => {
      kept[key] = el.scrollTop;
    };
    el.addEventListener("scroll", keep, { passive: true });
    return () => el.removeEventListener("scroll", keep);
  }, [key, on]);
  useLayoutEffect(() => {
    if (ref.current && on) showCurrent(ref.current);
  }, [key, on, page]);
  return ref;
}
