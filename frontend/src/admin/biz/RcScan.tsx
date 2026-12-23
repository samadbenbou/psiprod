/**
 * Reads a company's RC (registre de commerce) for the client form: photo or PDF → POST /api/admin/biz/clients/scan-rc.
 * The free AI reads the pages; nothing is stored, and the user checks the fields before saving.
 */
import { useEffect, useRef, useState } from "react";
import { cn } from "../../lib/utils";
import { patiently } from "../ai-correct";
import { AIcon } from "../assistant/icons";
import type { Shot } from "../assistant/image";
import { tr, uiLang } from "../i18n";
import { Button, Icon, errorMessage } from "../ui";
import { MAX_PAGES, pagesOf } from "./rc-pages";
import type { Party } from "./types";

/** country: code or name of the country of the company, as the AI read it; "" when unknown. */
export type RcResult = { document: "company" | "other"; country: string; fields: Partial<Party>; existing: { id: number; name: string } | null };

export function RcScanBox({ onDone, onCancel }: { onDone: (r: RcResult) => void; onCancel: () => void }) {
  const [shots, setShots] = useState<Shot[]>([]);
  const [busy, setBusy] = useState<"" | "open" | "read">("");
  const [err, setErr] = useState("");
  const [waiting, setWaiting] = useState(0);
  const [over, setOver] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const cam = useRef<HTMLInputElement>(null);
  const work = useRef<AbortController | null>(null);
  useEffect(() => () => work.current?.abort(), []);
  const mobile = window.matchMedia("(pointer: coarse)").matches;
  const full = shots.length >= MAX_PAGES;

  const add = async (files: File[]) => {
    if (!files.length || busy) return;
    setErr("");
    setBusy("open");
    const next = [...shots];
    try {
      let more = false;
      for (const f of files) {
        if (next.length >= MAX_PAGES) {
          more = true;
          break;
        }
        const r = await pagesOf(f, MAX_PAGES - next.length);
        next.push(...r.shots);
        more ||= r.more;
      }
      if (more) setErr(tr("Seules les {n} premières pages sont lues.", { n: MAX_PAGES }));
    } catch {
      setErr(tr("Impossible d’ouvrir ce fichier. Essayez une photo ou un autre PDF."));
    } finally {
      setShots(next);
      setBusy("");
    }
  };

  const read = async () => {
    setBusy("read");
    setErr("");
    const ctrl = new AbortController();
    work.current = ctrl;
    try {
      const r = await patiently<RcResult>("admin/biz/clients/scan-rc", { pages: shots.map((s) => s.base64), lang: uiLang() }, { signal: ctrl.signal, onWait: (s) => !ctrl.signal.aborted && setWaiting(s) });
      if (ctrl.signal.aborted) return;
      if (r.document === "other" || !Object.keys(r.fields).length) setErr(tr("Ce document ne ressemble pas à un document d’entreprise lisible. Reprenez la photo, bien à plat et nette."));
      else onDone(r);
    } catch (e) {
      if (!ctrl.signal.aborted) setErr(errorMessage(e));
    } finally {
      if (!ctrl.signal.aborted) setBusy("");
    }
  };

  const pick = (e: React.ChangeEvent<HTMLInputElement>) => {
    void add(Array.from(e.target.files || []));
    e.target.value = "";
  };

  return (
    <div className="rounded-xl border border-fg/[0.08] bg-fg/[0.015] p-4 sm:col-span-2">
      <div
        onDragOver={(e) => (e.preventDefault(), setOver(true))}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          void add(Array.from(e.dataTransfer.files));
        }}
        className={cn("flex flex-wrap items-center justify-center gap-3 rounded-xl border border-dashed p-4", over ? "border-brand bg-brand/[0.04]" : "border-fg/20")}
      >
        {shots.map((s, i) => (
          <div key={s.url} className="relative h-36 w-[102px] overflow-hidden rounded-lg border border-fg/10 bg-white">
            <img src={s.url} alt={tr("Page {n}", { n: i + 1 })} className="h-full w-full object-cover object-top" />
            <button type="button" disabled={!!busy} onClick={() => setShots((l) => l.filter((x) => x !== s))} className="absolute end-1 top-1 grid h-7 w-7 place-items-center rounded-full bg-ink/70 text-white hover:bg-ink" aria-label={tr("Retirer cette page")}>
              <Icon name="x" className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
        {!full && (
          <div className="flex min-h-28 flex-col items-center justify-center gap-2 text-center">
            {!shots.length && <AIcon name="scan" className="h-7 w-7 text-fg/30" />}
            <div className="flex flex-wrap justify-center gap-2">
              {mobile && (
                <Button size="sm" onClick={() => cam.current?.click()} disabled={!!busy}>
                  <AIcon name="camera" className="h-4 w-4" /> {tr("Photo")}
                </Button>
              )}
              <Button size="sm" icon="upload" onClick={() => file.current?.click()} loading={busy === "open"} disabled={!!busy}>
                {shots.length ? tr("Ajouter une page") : tr("PDF ou image")}
              </Button>
            </div>
            {!shots.length && <p className="max-w-xs text-xs text-fg/50">{tr("RC, Kbis, extrait RCS, certificate… de n’importe quel pays : {n} pages au plus.", { n: MAX_PAGES })}</p>}
          </div>
        )}
      </div>
      <input ref={cam} type="file" accept="image/*" capture="environment" hidden onChange={pick} />
      <input ref={file} type="file" accept="image/*,application/pdf,.pdf" multiple hidden onChange={pick} />
      <p className="mt-3 flex gap-2 text-xs leading-relaxed text-fg/50">
        <Icon name="lock" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        {tr("Le document est envoyé à l’IA gratuite de Cloudflare, à l’étranger, pour être lu. PSIPROD ne le garde pas.")}
      </p>
      {err && (
        <p role="alert" className="mt-3 rounded-lg bg-brand/[0.07] px-3 py-2 text-[13px] text-brand-600">
          {err}
        </p>
      )}
      <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
        {waiting > 0 && <p className="text-xs text-fg/50">{tr("Limite gratuite par minute atteinte, reprise dans {n} s…", { n: waiting })}</p>}
        <Button size="sm" variant="ghost" onClick={onCancel}>
          {tr("Annuler")}
        </Button>
        <Button size="sm" variant="primary" icon="sparkles" disabled={!shots.length || !!busy} loading={busy === "read"} onClick={read}>
          {busy === "read" ? tr("Lecture du document…") : tr("Remplir la fiche")}
        </Button>
      </div>
    </div>
  );
}
