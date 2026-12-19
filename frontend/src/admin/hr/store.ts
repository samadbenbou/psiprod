import { useCallback, useEffect, useState } from "react";
import { api } from "../../lib/api";
import type { HrContext, HrSettings } from "./types";

/** Letterhead, payroll scale and staff list for the HR documents (readable by the hr, finance and admin roles). */
let cache: HrContext | null = null;
let inflight: Promise<HrContext> | null = null;
const subs = new Set<(c: HrContext) => void>();

function fetchCtx(force = false) {
  if (cache && !force) return Promise.resolve(cache);
  if (inflight && !force) return inflight;
  inflight = api<HrContext>("admin/biz/hr-documents/context").then((c) => {
    cache = c;
    inflight = null;
    subs.forEach((f) => f(c));
    return c;
  });
  inflight.catch(() => (inflight = null));
  return inflight;
}

export function setHrSettings(settings: HrSettings) {
  if (!cache) return;
  cache = { ...cache, settings };
  subs.forEach((f) => f(cache as HrContext));
}

export function useHrContext() {
  const [ctx, setCtx] = useState<HrContext | null>(cache);
  const [error, setError] = useState<unknown>(null);
  useEffect(() => {
    subs.add(setCtx);
    // staff files change often: refresh on each mount, show the cached copy meanwhile
    fetchCtx(!!cache).catch(setError);
    return () => {
      subs.delete(setCtx);
    };
  }, []);
  const reload = useCallback(() => fetchCtx(true).catch(setError), []);
  return { ctx, error, reload };
}
