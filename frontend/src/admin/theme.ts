import { useCallback, useEffect, useState } from "react";

export type ThemePref = "light" | "dark" | "system";
export const THEMES: { value: ThemePref; label: string; icon: string }[] = [
  { value: "light", label: "Clair", icon: "sun" },
  { value: "dark", label: "Sombre", icon: "moon" },
  { value: "system", label: "Système", icon: "monitor" },
];

const KEY = "psi_admin_theme";

/** Tells every part of the page that the theme changed. */
const CHANGED = "psi-admin-theme";

const systemDark = () => typeof window !== "undefined" && window.matchMedia("(prefers-color-scheme: dark)").matches;

export function readThemePref(): ThemePref {
  try {
    const v = localStorage.getItem(KEY);
    return v === "light" || v === "dark" ? v : "system";
  } catch {
    return "system";
  }
}

export function applyTheme(pref: ThemePref) {
  const dark = pref === "dark" || (pref === "system" && systemDark());
  document.documentElement.classList.toggle("admin-dark", dark);
  return dark;
}

/** Admin light / dark / system theme, remembered in this browser. */
export function useTheme() {
  const [pref, setPref] = useState<ThemePref>(readThemePref);
  const [dark, setDark] = useState(() => applyTheme(readThemePref()));

  useEffect(() => {
    setDark(applyTheme(pref));
    if (pref !== "system") return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const on = () => setDark(applyTheme("system"));
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [pref]);

  useEffect(() => {
    const on = (e: Event) => setPref((e as CustomEvent<ThemePref>).detail);
    window.addEventListener(CHANGED, on);
    return () => window.removeEventListener(CHANGED, on);
  }, []);

  const set = useCallback((p: ThemePref) => {
    try {
      localStorage.setItem(KEY, p);
    } catch {
      /* private mode */
    }
    window.dispatchEvent(new CustomEvent(CHANGED, { detail: p }));
  }, []);

  return { pref, dark, setPref: set };
}

/** Persisted boolean UI preference (sidebar collapsed, collapsed nav groups…). */
export function useStoredState<T>(key: string, initial: T) {
  const [v, setV] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(key);
      return raw === null ? initial : (JSON.parse(raw) as T);
    } catch {
      return initial;
    }
  });
  const set = useCallback(
    (next: T | ((prev: T) => T)) => {
      setV((prev) => {
        const value = typeof next === "function" ? (next as (p: T) => T)(prev) : next;
        try {
          localStorage.setItem(key, JSON.stringify(value));
        } catch {
          /* ignore */
        }
        return value;
      });
    },
    [key],
  );
  return [v, set] as const;
}
