import { createContext, useCallback, useContext } from "react";

export type Lang = "en" | "fr" | "ar";
export const LANG_LABELS: Record<Lang, string> = { en: "English", fr: "Français", ar: "العربية" };
export const LOCALES: Record<Lang, string> = { en: "en-GB", fr: "fr-FR", ar: "ar-MA" };

/** English text → [French, Arabic]. The English text is the key, so a missing translation still reads well. */
export type Dict = Record<string, [string, string]>;

const LangContext = createContext<Lang>("en");
export const LangProvider = LangContext.Provider;
export const useLang = () => useContext(LangContext);

export type Translate = (text: string, vars?: Record<string, string | number>) => string;

/** Hook factory: `const useT = translator(dict)`, then `t("Hello {name}", { name })`. */
export function translator(dict: Dict) {
  return function useT(): Translate {
    const lang = useLang();
    return useCallback(
      (text, vars) => {
        const entry = lang === "en" ? undefined : dict[text];
        let out = entry ? entry[lang === "fr" ? 0 : 1] : text;
        if (vars) for (const [k, v] of Object.entries(vars)) out = out.replaceAll(`{${k}}`, String(v));
        return out;
      },
      [lang],
    );
  };
}
