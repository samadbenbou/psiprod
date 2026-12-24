import { cn } from "../lib/utils";
import { setUiLang, tr, UI_LANGS, useUiLang } from "./i18n";

/** FR · EN · ع segmented switch for the admin interface language (login screen, mobile menu, account page). */
export function LangSwitch({ className }: { className?: string }) {
  const lang = useUiLang();
  return (
    <div className={cn("inline-flex rounded-xl bg-fg/[0.05] p-1", className)} role="radiogroup" aria-label={tr("Langue de l'interface")}>
      {UI_LANGS.map((l) => (
        <button
          key={l.code}
          type="button"
          role="radio"
          aria-checked={lang === l.code}
          lang={l.code}
          title={l.label}
          onClick={() => setUiLang(l.code)}
          className={cn(
            "min-w-9 rounded-lg px-2.5 py-1 text-[13px] font-semibold transition-colors",
            lang === l.code ? "bg-surface text-fg shadow-sm" : "text-fg/50 hover:text-fg",
            l.code === "ar" && "font-arabic",
          )}
        >
          {l.short}
        </button>
      ))}
    </div>
  );
}
