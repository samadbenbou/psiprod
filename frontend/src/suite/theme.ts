import { useEffect, useState, useSyncExternalStore } from "react";
import { inApp } from "../lib/app-mode";

export type Theme = "system" | "dark" | "light";

/** The mobile app has one theme for the admin, Mail and Calendar. */
const KEY = inApp ? "psi_admin_theme" : "psi_webmail_theme";

function stored(): Theme {
  try {
    const v = localStorage.getItem(KEY);
    if (v === "system" || v === "light" || v === "dark") return v;
  } catch {}
  return inApp ? "system" : "dark";
}

/** Theme of Mail and Calendar: dark by default, kept in this browser so that the sign-in screen matches. */
export function useSuiteTheme() {
  const [theme, setTheme] = useState<Theme>(stored);
  useEffect(() => {
    const html = document.documentElement;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => html.classList.toggle("admin-dark", theme === "dark" || (theme === "system" && media.matches));
    html.classList.add("webmail-mode");
    apply();
    try {
      localStorage.setItem(KEY, theme);
    } catch {}
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, [theme]);
  return { theme, setTheme };
}

const isDark = () => document.documentElement.classList.contains("admin-dark");
/** True while the page is dark; follows the theme button and the system. */
export const useDark = () =>
  useSyncExternalStore((changed) => {
    const watch = new MutationObserver(changed);
    watch.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    return () => watch.disconnect();
  }, isDark);
