import { useRef, useState, type ComponentType, type PointerEvent, type ReactNode } from "react";
import { api } from "../lib/api";
import { photoChanged } from "../lib/my-photo";
import { cn } from "../lib/utils";
import { Photo, initialsOf } from "./Photo";

type Lang = "fr" | "en" | "ar";
const TEXT = {
  change: { fr: "Changer la photo", en: "Change photo", ar: "تغيير الصورة" },
  add: { fr: "Ajouter une photo", en: "Add a photo", ar: "إضافة صورة" },
  remove: { fr: "Retirer", en: "Remove", ar: "إزالة" },
  place: { fr: "Placer la photo", en: "Position the photo", ar: "ضبط الصورة" },
  size: { fr: "Taille", en: "Size", ar: "الحجم" },
  hint: { fr: "Faites glisser la photo pour la placer.", en: "Drag the photo to position it.", ar: "اسحب الصورة لضبط مكانها." },
  everywhere: { fr: "La même photo partout : Mail, Calendrier, Tâches, Chat et admin.", en: "The same photo everywhere: Mail, Calendar, Tasks, Chat and admin.", ar: "نفس الصورة في كل مكان: البريد والتقويم والمهام والدردشة والإدارة." },
  save: { fr: "Enregistrer", en: "Save", ar: "حفظ" },
  saving: { fr: "Enregistrement…", en: "Saving…", ar: "جارٍ الحفظ…" },
  cancel: { fr: "Annuler", en: "Cancel", ar: "إلغاء" },
  saved: { fr: "Photo changée partout", en: "Photo changed everywhere", ar: "تم تغيير الصورة في كل مكان" },
  removed: { fr: "Photo retirée", en: "Photo removed", ar: "تمت إزالة الصورة" },
  unreadable: { fr: "Cette image n'a pas pu être lue.", en: "This picture could not be read.", ar: "تعذرت قراءة هذه الصورة." },
  failed: { fr: "La photo n'a pas été enregistrée. Réessayez.", en: "The photo was not saved. Try again.", ar: "لم تُحفظ الصورة. حاول مرة أخرى." },
} satisfies Record<string, Record<Lang, string>>;

const BOX = 260; // px on the screen
const OUT = 640; // px of the saved picture

type Shell = ComponentType<{ title: string; onClose: () => void; children: ReactNode; footer?: ReactNode }>;
type Props = { from: "auth" | "mail"; name: string; photo: string; lang: Lang; /** The window of the app it is shown in. */ shell: Shell; onNote: (text: string, tone: "ok" | "err") => void };

/** The profile picture: touched, chosen on the phone, placed in the circle and saved at once, for every app. */
export function MyPhoto({ from, name, photo, lang, shell, onNote }: Props) {
  const t = (key: keyof typeof TEXT) => TEXT[key][lang];
  const input = useRef<HTMLInputElement>(null);
  const [picked, setPicked] = useState<HTMLImageElement | null>(null);
  const [busy, setBusy] = useState(false);

  const choose = async (file?: File) => {
    if (!file) return;
    const img = new Image();
    img.src = URL.createObjectURL(file);
    try {
      await img.decode();
      setPicked(img);
    } catch {
      URL.revokeObjectURL(img.src);
      onNote(t("unreadable"), "err");
    }
  };
  const close = () => {
    if (picked) URL.revokeObjectURL(picked.src);
    setPicked(null);
  };
  const send = async (blob: Blob | null) => {
    setBusy(true);
    try {
      const r = await api<{ photo: string }>(`${from}/photo`, blob ? { method: "POST", body: blob, headers: { "Content-Type": blob.type, "X-File-Name": "profile.jpg" } } : { method: "DELETE" });
      photoChanged(r.photo);
      close();
      onNote(t(blob ? "saved" : "removed"), "ok");
    } catch {
      onNote(t("failed"), "err");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col items-center text-center">
      <button type="button" disabled={busy} onClick={() => input.current?.click()} aria-label={t(photo ? "change" : "add")} className="relative rounded-full">
        <Photo src={photo} className="h-24 w-24 rounded-full bg-fg/[0.06] object-cover" fallback={<span aria-hidden="true" className="grid h-24 w-24 place-items-center rounded-full bg-brand text-3xl font-semibold text-white">{initialsOf(name) || "?"}</span>} />
        <span className="absolute -end-0.5 bottom-0 grid h-8 w-8 place-items-center rounded-full border-2 border-canvas bg-brand text-white">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="h-4 w-4">
            <path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z" />
            <circle cx="12" cy="13.500" r="3.500" />
          </svg>
        </span>
      </button>
      <input ref={input} type="file" accept="image/*" hidden onChange={(e) => (void choose(e.target.files?.[0]), (e.target.value = ""))} />
      <div className="mt-2 flex text-sm font-semibold">
        <button type="button" disabled={busy} onClick={() => input.current?.click()} className="h-10 rounded-full px-3 text-brand-600 hover:bg-brand/10">{t(photo ? "change" : "add")}</button>
        {photo && <button type="button" disabled={busy} onClick={() => void send(null)} className="h-10 rounded-full px-3 text-fg/60 hover:bg-fg/[0.06]">{t("remove")}</button>}
      </div>
      <p className="max-w-xs text-xs text-fg/55">{t("everywhere")}</p>
      {picked && <Place img={picked} busy={busy} shell={shell} t={t} onClose={close} onDone={(b) => void send(b)} />}
    </div>
  );
}

function Place({ img, busy, shell: Window, t, onClose, onDone }: { img: HTMLImageElement; busy: boolean; shell: Shell; t: (key: keyof typeof TEXT) => string; onClose: () => void; onDone: (b: Blob) => void }) {
  const [w, h] = [img.naturalWidth, img.naturalHeight];
  // From the whole picture (a wide logo) to three times the size that fills the circle.
  const whole = BOX / Math.max(w, h);
  const full = BOX / Math.min(w, h);
  const [scale, setScale] = useState(full);
  const [at, setAt] = useState({ x: 0, y: 0 });
  const from = useRef<{ x: number; y: number } | null>(null);
  const keep = (p: { x: number; y: number }, s: number) => {
    const limit = (v: number, size: number) => {
      const room = Math.max(0, (size * s - BOX) / 2);
      return Math.min(room, Math.max(-room, v));
    };
    return { x: limit(p.x, w), y: limit(p.y, h) };
  };
  const resize = (s: number) => {
    setAt((p) => keep({ x: (p.x * s) / scale, y: (p.y * s) / scale }, s));
    setScale(s);
  };
  const save = () => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = OUT;
    const c = canvas.getContext("2d");
    if (!c) return;
    const k = OUT / BOX;
    c.fillStyle = "#fff"; // behind a logo without a background
    c.fillRect(0, 0, OUT, OUT);
    c.imageSmoothingQuality = "high";
    c.drawImage(img, (BOX / 2 + at.x - (w * scale) / 2) * k, (BOX / 2 + at.y - (h * scale) / 2) * k, w * scale * k, h * scale * k);
    canvas.toBlob((b) => b && onDone(b), "image/jpeg", 0.88);
  };
  const button = "h-11 rounded-full px-5 text-sm font-semibold disabled:opacity-50";
  return (
    <Window
      title={t("place")}
      onClose={onClose}
      footer={
        <>
          <button type="button" onClick={onClose} className={cn(button, "bg-fg/[0.07]")}>{t("cancel")}</button>
          <button type="button" disabled={busy} onClick={save} className={cn(button, "bg-brand text-white")}>{t(busy ? "saving" : "save")}</button>
        </>
      }
    >
      <div className="flex flex-col items-center gap-4 text-center" data-no-pull="">
        <div
          dir="ltr"
          className="relative cursor-grab touch-none select-none overflow-hidden rounded-full bg-white ring-1 ring-fg/15 active:cursor-grabbing"
          style={{ width: BOX, height: BOX }}
          onPointerDown={(e: PointerEvent<HTMLDivElement>) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            from.current = { x: e.clientX - at.x, y: e.clientY - at.y };
          }}
          onPointerMove={(e) => from.current && setAt(keep({ x: e.clientX - from.current.x, y: e.clientY - from.current.y }, scale))}
          onPointerUp={() => (from.current = null)}
          onPointerCancel={() => (from.current = null)}
        >
          <img src={img.src} alt="" draggable={false} className="pointer-events-none absolute left-1/2 top-1/2 max-w-none" style={{ width: w * scale, height: h * scale, transform: `translate(calc(-50% + ${at.x}px), calc(-50% + ${at.y}px))` }} />
        </div>
        <p className="text-sm text-fg/60">{t("hint")}</p>
        <input type="range" aria-label={t("size")} min={whole} max={full * 3} step="any" value={scale} onChange={(e) => resize(Number(e.target.value))} className="w-full max-w-[260px] accent-[var(--color-brand)]" />
      </div>
    </Window>
  );
}
