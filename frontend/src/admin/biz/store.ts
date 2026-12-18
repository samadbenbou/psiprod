import { useCallback, useEffect, useState } from "react";
import { api } from "../../lib/api";
import type { BizMeta, BizSettings } from "./types";

/**
 * Commercial settings (Paramètres & Modèles), loaded once and shared by every page of the module.
 * Saving from the settings page refreshes all subscribers.
 */
type State = { settings: BizSettings; defaults: BizSettings; meta: BizMeta };
let cache: State | null = null;
let inflight: Promise<State> | null = null;
const subs = new Set<(s: State) => void>();

async function fetchBiz(force = false): Promise<State> {
  if (cache && !force) return cache;
  if (inflight && !force) return inflight;
  inflight = api<State>("admin/biz/settings").then((s) => {
    cache = s;
    inflight = null;
    subs.forEach((f) => f(s));
    return s;
  });
  inflight.catch(() => (inflight = null));
  return inflight;
}

export function setBizSettings(settings: BizSettings) {
  if (!cache) return;
  cache = { ...cache, settings };
  subs.forEach((f) => f(cache as State));
}

export function useBiz() {
  const [state, setState] = useState<State | null>(cache);
  const [error, setError] = useState<unknown>(null);
  useEffect(() => {
    subs.add(setState);
    if (!cache) fetchBiz().catch(setError);
    return () => {
      subs.delete(setState);
    };
  }, []);
  const reload = useCallback(() => fetchBiz(true).catch(setError), []);
  return { biz: state?.settings ?? null, defaults: state?.defaults ?? null, meta: state?.meta ?? null, error, reload };
}
