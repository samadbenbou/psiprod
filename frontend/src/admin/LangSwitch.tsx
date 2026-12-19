import { cn } from "../lib/utils";
import { setUiLang, tr, UI_LANGS, useUiLang } from "./i18n";
import { Icon } from "./ui";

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

/** Menu entries for the language dropdown of the top bar. */
export function LangMenu({ onPick }: { onPick?: () => void }) {
  const lang = useUiLang();
  return (
    <div className="p-1">
      <p className="px-2 pb-1.5 pt-1 text-[11px] font-semibold uppercase tracking-wider text-fg/40">{tr("Langue de l'interface")}</p>
      {UI_LANGS.map((l) => (
        <button
          key={l.code}
          type="button"
          lang={l.code}
          onClick={() => {
            onPick?.();
            setUiLang(l.code);
          }}
          className={cn("flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm", lang === l.code ? "bg-brand/10 font-medium text-fg" : "text-fg/70 hover:bg-fg/[0.05]")}
        >
          <span className="grid h-6 w-7 place-items-center rounded-md bg-fg/[0.06] text-[11px] font-bold">{l.short}</span>
          <span className={cn("flex-1 text-start", l.code === "ar" && "font-arabic")}>{l.label}</span>
          {lang === l.code && <Icon name="check" className="h-4 w-4 text-brand" />}
        </button>
      ))}
    </div>
  );
}
