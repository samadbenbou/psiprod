import { useEffect, useState } from "react";

export type Theme = "system" | "dark" | "light";
const KEY = "psi_webmail_theme";

function stored(): Theme {
  try {
    const v = localStorage.getItem(KEY);
    if (v === "system" || v === "light" || v === "dark") return v;
  } catch {}
  return "dark";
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
