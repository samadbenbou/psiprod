import { createContext, useCallback, useContext, useEffect, useMemo, type ReactNode } from "react";
import defaultTexts from "../content/texts.json";
import { useSiteData } from "./site";
import { LANGS, type Lang } from "./types";

const DEFAULTS: Record<string, Record<Lang, string>> = Object.fromEntries(
  (defaultTexts as Array<{ key: string } & Record<Lang, string>>).map((t) => [t.key, { en: t.en, fr: t.fr, ar: t.ar }]),
);

type I18n = {
  lang: Lang;
  dir: "ltr" | "rtl";
  t: (key: string) => string;
  tf: <T extends object>(obj: T | null | undefined, field: string) => string;
  path: (p?: string) => string;
  switchPath: (pathname: string, to: Lang) => string;
};

const I18nContext = createContext<I18n | null>(null);

export function isLang(v: string | undefined): v is Lang {
  return !!v && (LANGS as string[]).includes(v);
}

export function preferredLang(fallback: Lang = "en"): Lang {
  const m = document.cookie.match(/(?:^|; )psi_lang=(en|fr|ar)/);
  if (m) return m[1] as Lang;
  for (const l of navigator.languages || [navigator.language]) {
    const code = l.slice(0, 2).toLowerCase();
    if (isLang(code)) return code;
  }
  return fallback;
}

export function I18nProvider({ lang, children }: { lang: Lang; children: ReactNode }) {
  const { texts } = useSiteData();
  const t = useCallback(
    (key: string) => texts[key]?.[lang] || DEFAULTS[key]?.[lang] || texts[key]?.en || DEFAULTS[key]?.en || "",
    [texts, lang],
  );
  const tf = useCallback(
    <T extends object>(obj: T | null | undefined, field: string) => {
      if (!obj) return "";
      const o = obj as Record<string, unknown>;
      return String(o[`${field}_${lang}`] || o[`${field}_en`] || "");
    },
    [lang],
  );
  const value = useMemo<I18n>(
    () => ({
      lang,
      dir: lang === "ar" ? "rtl" : "ltr",
      t,
      tf,
      path: (p = "") => `/${lang}${p ? (p.startsWith("/") ? p : `/${p}`) : ""}`,
      switchPath: (pathname: string, to: Lang) => {
        const parts = pathname.split("/");
        if (isLang(parts[1])) parts[1] = to;
        else parts.splice(1, 0, to);
        return parts.join("/") || `/${to}`;
      },
    }),
    [lang, t, tf],
  );
  useEffect(() => {
    // Remembered for the language redirect of "/" and other un-prefixed URLs.
    document.cookie = `psi_lang=${lang};path=/;max-age=31536000;samesite=lax`;
  }, [lang]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error("useI18n outside provider");
  return ctx;
}
