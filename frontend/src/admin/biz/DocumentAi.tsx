/** Lines of a document written by the free AI from a short title in Darija, English or French (api/_lib/designations.js). */
import { useState } from "react";
import { api } from "../../lib/api";
import { cn } from "../../lib/utils";
import { tr } from "../i18n";
import { useStoredState } from "../theme";
import { Button, Icon, Input } from "../ui";

export type AiLine = { name: string; description: string; qty: number; unit: string; price: number };
type DocLang = "fr" | "en";

/** Language the designations are written in, kept on this device. */
export function useDocLang(): [DocLang, (l: DocLang) => void] {
  const [lang, setLang] = useStoredState("psi_admin_doc_ai_lang", "fr");
  return [lang === "en" ? "en" : "fr", setLang];
}

export const writeLines = (text: string, mode: "line" | "document", lang: DocLang) => api<{ subject: string; lines: AiLine[] }>("admin/biz/designations", { method: "POST", json: { text, mode, lang } });

/** One title in, every line of the document out. `onFill` tells whether it worked: the title is kept when it did not. */
export function AiLinesBox({ lang, onLang, onFill }: { lang: DocLang; onLang: (l: DocLang) => void; onFill: (text: string) => Promise<boolean> }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const fill = async () => {
    if (busy || !text.trim()) return;
    setBusy(true);
    if (await onFill(text)) setText("");
    setBusy(false);
  };
  return (
    <div className="border-t border-fg/[0.06] bg-brand/[0.04] px-4 py-3.5">
      <div className="mb-2 flex items-center justify-between gap-3">
        <p className="flex min-w-0 items-center gap-2 text-sm font-semibold">
          <Icon name="sparkles" className="h-4 w-4 shrink-0 text-brand" /> {tr("Écrire les lignes avec l’IA")}
        </p>
        <div className="grid shrink-0 grid-cols-2 gap-1 rounded-lg bg-fg/[0.05] p-1 text-[13px]" role="group" aria-label={tr("Langue des désignations")}>
          {(["fr", "en"] as const).map((l) => (
            <button key={l} type="button" aria-pressed={lang === l} onClick={() => onLang(l)} className={cn("h-7 rounded-md px-2.5 font-medium", lang === l ? "bg-surface shadow-sm" : "text-fg/55 hover:text-fg")}>
              {l.toUpperCase()}
            </button>
          ))}
        </div>
      </div>
      <div className="flex gap-2">
        <Input
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
            e.preventDefault();
            void fill();
          }}
          dir="auto"
          maxLength={1500}
          disabled={busy}
          placeholder={tr("Ex. tswira w montage dyal video l restaurant")}
          aria-label={tr("Écrire les lignes avec l’IA")}
          className="min-w-0 flex-1"
        />
        <Button variant="primary" loading={busy} disabled={!text.trim()} onClick={() => void fill()} className="shrink-0">
          {tr("Remplir")}
        </Button>
      </div>
      <p className="mt-1.5 text-xs text-fg/50">{tr("Un titre en darija, en anglais ou en français suffit.")}</p>
    </div>
  );
}
