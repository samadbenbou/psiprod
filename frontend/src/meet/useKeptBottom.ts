import { useLayoutEffect, useRef } from "react";

/** A list that stays at its end when something is added, unless the person has gone up to read. */
export function useKeptBottom<T extends HTMLElement>(n: number) {
  const ref = useRef<T>(null);
  const before = useRef(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (!before.current || before.current - el.scrollTop - el.clientHeight < 120) el.scrollTop = el.scrollHeight;
    before.current = el.scrollHeight;
  }, [n]);
  return ref;
}
