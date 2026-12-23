import { useRef, useState } from "react";
import { cn } from "../lib/utils";
import { I } from "../suite/icons";
import { useSuite } from "../suite/session";
import { Spinner } from "../suite/ui";
import { errorText } from "./errors";
import { useT } from "./strings";

type Lang = "ar" | "fr" | "en";
export type Translation = { lang: Lang; subject: string; text: string; cut: boolean };

const LANGS: [Lang, string][] = [["ar", "العربية"], ["fr", "Français"], ["en", "English"]];

/** Shows a message in Arabic, French or English. Its text goes to the AI only when a language is pressed. */
export function TranslateBar({ id, shown, onShow }: { id: number; shown: Translation | null; onShow: (v: Translation | null) => void }) {
  const t = useT();
  const { call } = useSuite();
  const done = useRef<Partial<Record<Lang, Translation>>>({});
  const [busy, setBusy] = useState<Lang | null>(null);
  const [error, setError] = useState("");

  const pick = async (lang: Lang) => {
    setError("");
    const known = done.current[lang];
    if (known) return onShow(known);
    setBusy(lang);
    try {
      const r = await call<Omit<Translation, "lang">>("mail/ai", { method: "POST", json: { action: "translate", message_id: id, to: lang } });
      done.current[lang] = { lang, ...r };
      onShow(done.current[lang]!);
    } catch (e) {
      setError(errorText(e, t));
    } finally {
      setBusy(null);
    }
  };
  const chip = (on: boolean) => cn("inline-flex h-7 items-center gap-1.5 rounded-lg px-3 text-[13px] font-medium transition-colors disabled:cursor-wait", on ? "bg-surface text-fg shadow-sm" : "text-fg/60 hover:text-fg");

  return (
    <div className="mt-4 text-xs text-fg/60">
      <div className="flex flex-wrap items-center gap-2" title={t("The text of the message is sent to Cloudflare's AI when you choose a language.")}>
        <span className="inline-flex items-center gap-1.5 text-[13px]"><I n="languages" className="h-4 w-4" />{t("Translate")}</span>
        <div role="group" aria-label={t("Translate")} className="inline-flex rounded-xl bg-fg/[0.05] p-1">
          {shown && <button type="button" className={chip(false)} onClick={() => onShow(null)}>{t("Original")}</button>}
          {LANGS.map(([lang, name]) => (
            <button key={lang} type="button" lang={lang} disabled={!!busy} aria-pressed={shown?.lang === lang} className={chip(shown?.lang === lang)} onClick={() => void pick(lang)}>
              {busy === lang && <Spinner className="h-3.5 w-3.5" />}
              {name}
            </button>
          ))}
        </div>
      </div>
      {error && <p role="alert" className="mt-2 text-brand-600">{error}</p>}
      {shown && <p className="mt-2">{t("Automatic translation by Cloudflare's AI. Check names, dates and amounts in the original.")}{shown.cut && ` ${t("Only the beginning of this long message is translated.")}`}</p>}
    </div>
  );
}
