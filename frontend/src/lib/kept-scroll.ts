import { useLayoutEffect, useRef } from "react";

const kept: Record<string, number> = {};

/** Ref for a list that opens again where it was left, such as a side menu. While `on` is false, its position is not kept. */
export function useKeptScroll<T extends HTMLElement>(key: string, on = true) {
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
  return ref;
}
