import { useEffect, useRef } from "react";

type Handler = () => void | Promise<unknown>;
const handlers = new Set<Handler>();

/** Loads the open page again when it is pulled down in the mobile app (mobile/PullToRefresh.tsx). */
export function useRefresh(run: Handler) {
  const latest = useRef(run);
  latest.current = run;
  useEffect(() => {
    const h = () => latest.current();
    handlers.add(h);
    return () => void handlers.delete(h);
  }, []);
}

export const canRefresh = () => handlers.size > 0;
export const refreshAll = () => Promise.allSettled([...handlers].map(async (h) => h()));
