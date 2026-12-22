/**
 * Moroccan ID card (CNIE) scan: recto and / or verso photo → POST /api/admin/assistant/scan-id → fields for the staff
 * file. The photos are downscaled here first; the server reads them with the AI and does not keep them. The caller
 * decides what to do with the result (fill the form for review, never saved automatically).
 */
import { useEffect, useRef, useState, type DragEvent } from "react";
import { cn } from "../../lib/utils";
import { patiently } from "../ai-correct";
import { tr, uiLang } from "../i18n";
import { Button, Icon, Spinner, errorMessage } from "../ui";
import { AIcon } from "./icons";
import { downscale, type Shot } from "./image";
import type { CinImages, Confidence, StaffFill } from "./store";

export type ScanResponse = {
  document: "cnie" | "old_cin" | "other";
  sides: string;
  fields: Record<string, string>;
  confidence: Record<string, "high" | "medium" | "low" | "none">;
  warnings: string[];
  expired: boolean;
};

export type ScanOutcome = { fields: StaffFill; confidence: Record<string, Confidence>; warnings: string[]; expired: boolean; document: ScanResponse["document"]; images: CinImages };

const title = (s: string) => s.toLowerCase().replace(/(^|[\s'-])(\p{L})/gu, (_m, a: string, b: string) => a + b.toUpperCase());

/** Scan result → staff fields (Latin names "Prénom NOM", Arabic full name, CIN, dates, sex, address). */
export function scanToStaff(r: ScanResponse): { fields: StaffFill; confidence: Record<string, Confidence> } {
  const f = r.fields;
  const fields: StaffFill = {};
  const confidence: Record<string, Confidence> = {};
  const put = (k: string, v: string, ...from: string[]) => {
    if (!v) return;
    fields[k] = v;
    const levels = from.map((x) => r.confidence[x]).filter((c) => c && c !== "none") as Confidence[];
    confidence[k] = levels.includes("low") ? "low" : levels.includes("medium") ? "medium" : "high";
  };
  const first = f.first_name ? title(f.first_name) : "";
  const last = f.last_name ? f.last_name.toUpperCase() : "";
  put("first_name", first, "first_name");
  put("last_name", last, "last_name");
  put("name", [first, last].filter(Boolean).join(" "), "first_name", "last_name");
  put("name_ar", [f.first_name_ar, f.last_name_ar].filter(Boolean).join(" "), "first_name_ar", "last_name_ar");
  put("cin", f.cin_number, "cin_number");
  put("birth_date", f.birth_date, "birth_date");
  put("birth_place", f.birth_place ? title(f.birth_place) : f.birth_place_ar, f.birth_place ? "birth_place" : "birth_place_ar");
  put("cin_expiry", f.expiry_date, "expiry_date");
  put("gender", f.gender === "M" ? "m" : f.gender === "F" ? "f" : "", "gender");
  put("address", f.address || f.address_ar, f.address ? "address" : "address_ar");
  if (r.document === "cnie" || r.document === "old_cin") {
    fields.nationality = "Marocaine";
    confidence.nationality = "high";
  }
  return { fields, confidence };
}

const touch = () => typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches;

function Slot({ label, shot, busy, onPick, onClear }: { label: string; shot: Shot | null; busy: boolean; onPick: (f: File) => void; onClear: () => void }) {
  const cam = useRef<HTMLInputElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const mobile = touch();
  const drop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    const f = e.dataTransfer.files?.[0];
    if (f) onPick(f);
  };
  return (
    <div className="min-w-0">
      <p className="mb-1.5 text-[13px] font-medium text-fg/75">{tr(label)}</p>
      <div
        onDragOver={(e) => (e.preventDefault(), setOver(true))}
        onDragLeave={() => setOver(false)}
        onDrop={drop}
        className={cn(
          "relative grid aspect-[1.586] place-items-center overflow-hidden rounded-xl border border-dashed text-center transition-colors",
          over ? "border-brand bg-brand/[0.04]" : "border-fg/20 bg-fg/[0.02]",
        )}
      >
        {shot ? (
          <>
            <img src={shot.url} alt={tr(label)} className="absolute inset-0 h-full w-full object-cover" />
            <button type="button" onClick={onClear} disabled={busy} className="absolute end-1.5 top-1.5 grid h-7 w-7 place-items-center rounded-full bg-ink/70 text-white hover:bg-ink" aria-label={tr("Retirer la photo")}>
              <Icon name="x" className="h-3.5 w-3.5" />
            </button>
          </>
        ) : (
          <div className="flex flex-col items-center gap-2 p-3">
            <AIcon name="scan" className="h-6 w-6 text-fg/30" />
            <div className="flex flex-wrap justify-center gap-1.5">
              {mobile && (
                <Button size="sm" variant="secondary" onClick={() => cam.current?.click()} disabled={busy}>
                  <AIcon name="camera" className="h-4 w-4" /> {tr("Photo")}
                </Button>
              )}
              <Button size="sm" variant="secondary" icon="upload" onClick={() => file.current?.click()} disabled={busy}>
                {tr(mobile ? "Galerie" : "Choisir")}
              </Button>
            </div>
            {!mobile && <p className="text-[11px] text-fg/40">{tr("ou glissez l’image ici")}</p>}
          </div>
        )}
      </div>
      <input ref={cam} type="file" accept="image/*" capture="environment" hidden onChange={(e) => (e.target.files?.[0] && onPick(e.target.files[0]), (e.target.value = ""))} />
      <input ref={file} type="file" accept="image/*" hidden onChange={(e) => (e.target.files?.[0] && onPick(e.target.files[0]), (e.target.value = ""))} />
    </div>
  );
}

/** Recto / verso pickers + "Lire la carte". `onDone` gets the fields to review and the downscaled photos. */
export function CinScanBox({ onDone, onCancel, className }: { onDone: (o: ScanOutcome) => void; onCancel?: () => void; className?: string }) {
  const [front, setFront] = useState<Shot | null>(null);
  const [back, setBack] = useState<Shot | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [waiting, setWaiting] = useState(0);
  const alive = useRef(true);
  const work = useRef<AbortController | null>(null);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      work.current?.abort();
    };
  }, []);

  const pick = async (f: File, set: (s: Shot | null) => void) => {
    setErr("");
    if (!f.type.startsWith("image/")) return setErr(tr("Choisissez une photo (JPG, PNG, WebP ou HEIC selon votre appareil)."));
    try {
      set(await downscale(f));
    } catch {
      setErr(tr("Impossible de lire cette image. Essayez une autre photo."));
    }
  };

  const run = async () => {
    if (!front && !back) return;
    setBusy(true);
    setErr("");
    try {
      work.current = new AbortController();
      const json = { ...(front ? { front: front.base64 } : {}), ...(back ? { back: back.base64 } : {}), mime: "image/jpeg", lang: uiLang() };
      // The free service reads about one card per minute: a second one waits its turn.
      const r = await patiently<ScanResponse>("admin/assistant/scan-id", json, { signal: work.current.signal, onWait: (s) => alive.current && setWaiting(s) });
      if (!alive.current) return;
      if (r.document === "other") {
        setErr(tr("Cette image ne ressemble pas à une carte d’identité marocaine. Reprenez la photo, carte bien à plat et sans reflet."));
        return;
      }
      const m = scanToStaff(r);
      onDone({ ...m, warnings: r.warnings, expired: r.expired, document: r.document, images: { front: front?.blob ?? null, back: back?.blob ?? null } });
    } catch (e) {
      if (alive.current) setErr(errorMessage(e));
    } finally {
      if (alive.current) setBusy(false);
    }
  };

  return (
    <div className={cn("rounded-xl border border-fg/[0.08] bg-fg/[0.015] p-4", className)}>
      <div className="grid grid-cols-2 gap-3">
        <Slot label="Recto" shot={front} busy={busy} onPick={(f) => pick(f, setFront)} onClear={() => setFront(null)} />
        <Slot label="Verso" shot={back} busy={busy} onPick={(f) => pick(f, setBack)} onClear={() => setBack(null)} />
      </div>
      <p className="mt-3 flex gap-2 text-[11.5px] leading-relaxed text-fg/50">
        <Icon name="lock" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        {tr("Demandez l’accord de l’employé : les photos sont envoyées à un service d’IA à l’étranger pour être lues. PSIPROD ne les conserve que si vous les enregistrez dans son dossier privé. Les noms des parents et le n° d’état civil ne sont jamais extraits.")}
      </p>
      {err && (
        <p role="alert" className="mt-3 rounded-lg bg-brand/[0.07] px-3 py-2 text-[13px] text-brand-600 dark:text-red-400">
          {err}
        </p>
      )}
      <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
        {onCancel && (
          <Button variant="ghost" size="sm" onClick={onCancel} disabled={busy}>
            {tr("Annuler")}
          </Button>
        )}
        <Button variant="primary" size="sm" onClick={run} disabled={!front && !back} loading={busy} icon={busy ? undefined : "sparkles"}>
          {busy ? tr("Lecture de la carte…") : tr("Lire la carte")}
        </Button>
      </div>
      {busy && waiting > 0 && <p className="mt-2 text-end text-xs text-fg/50">{tr("Limite gratuite par minute atteinte, reprise dans {n} s…", { n: waiting })}</p>}
      {busy && (
        <div className="sr-only" aria-live="polite">
          <Spinner /> {tr("Lecture de la carte…")}
        </div>
      )}
    </div>
  );
}
