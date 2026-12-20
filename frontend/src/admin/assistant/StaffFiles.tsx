/**
 * Private files of a staff member (CIN recto / verso, RIB, other documents), stored in the database through
 * /api/admin/staff-files — never in the public media library. Thumbnails are fetched with the session cookie and
 * shown as blob: URLs. New files stay "pending" until the staff form is saved.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { api } from "../../lib/api";
import { cn } from "../../lib/utils";
import { tr } from "../i18n";
import { Button, Icon, IconButton, Spinner, formatBytes, formatDate, useFeedback } from "../ui";
import { AIcon } from "./icons";
import { blobToBase64, downscale } from "./image";

export type FileKind = "cin_front" | "cin_back" | "rib" | "other";
export type StaffFile = { id: number; staff_id: number; kind: FileKind; name: string; mime: string; size: number; created_at: string; uploaded_by_name: string | null };
/** A file chosen in the form, uploaded when the staff file is saved. `auto`: named by the server ("CIN recto - Name.jpg"). */
export type PendingFile = { key: string; kind: FileKind; blob: Blob; name: string; url: string; auto?: boolean };

export const KIND_LABEL: Record<FileKind, string> = { cin_front: "CIN recto", cin_back: "CIN verso", rib: "RIB", other: "Document" };
const MAX = 3 * 1024 * 1024;

/** File list of one staff member + cached blob URLs of the images. */
export function useStaffFiles(staffId: number | null | undefined) {
  const [items, setItems] = useState<StaffFile[]>([]);
  const [loading, setLoading] = useState(false);
  const urls = useRef(new Map<number, string>());
  const [, force] = useState(0);

  const load = useCallback(async () => {
    if (!staffId) return setItems([]);
    setLoading(true);
    try {
      setItems((await api<{ items: StaffFile[] }>(`admin/staff-files?staff_id=${staffId}`)).items);
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [staffId]);
  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const map = urls.current;
    return () => {
      map.forEach((u) => URL.revokeObjectURL(u));
      map.clear();
    };
  }, []);

  /** blob: URL of a stored file (fetched once, with the session cookie, never cached by the browser). */
  const blobUrl = useCallback(async (id: number) => {
    const hit = urls.current.get(id);
    if (hit) return hit;
    const res = await fetch(`/api/admin/staff-files/${id}`, { credentials: "same-origin", cache: "no-store" });
    if (!res.ok) throw new Error(tr("Fichier introuvable."));
    const url = URL.createObjectURL(await res.blob());
    urls.current.set(id, url);
    force((n) => n + 1);
    return url;
  }, []);

  const cached = (id: number) => urls.current.get(id) ?? null;

  const remove = useCallback(async (id: number) => {
    await api(`admin/staff-files/${id}`, { method: "DELETE" });
    setItems((l) => l.filter((f) => f.id !== id));
  }, []);

  return { items, loading, load, blobUrl, cached, remove };
}

/** Upload pending files after the staff file is saved. Returns how many failed. */
export async function uploadPending(staffId: number, pending: PendingFile[]) {
  let failed = 0;
  for (const p of pending) {
    try {
      await api("admin/staff-files", { method: "POST", json: { staff_id: staffId, kind: p.kind, name: p.auto ? "" : p.name, mime: p.blob.type || "image/jpeg", data: await blobToBase64(p.blob) } });
    } catch {
      failed++;
    }
  }
  return failed;
}

const newKey = () => Math.random().toString(36).slice(2, 10);

/** Already downscaled photo (ID card scan) → pending file. */
export const pendingFromBlob = (kind: FileKind, blob: Blob): PendingFile => ({ key: newKey(), kind, blob, name: `${tr(KIND_LABEL[kind])}.jpg`, url: URL.createObjectURL(blob), auto: true });

/** Picked file → pending file (images downscaled to JPEG ≤ 1600 px; PDF as is, ≤ 3 MB). Throws a readable error. */
export async function toPending(kind: FileKind, file: Blob, name = ""): Promise<PendingFile> {
  const key = newKey();
  if (file.type === "application/pdf") {
    if (file.size > MAX) throw new Error(tr("Fichier trop lourd (3 Mo maximum)."));
    return { key, kind, blob: file, name: name || `${tr(KIND_LABEL[kind])}.pdf`, url: URL.createObjectURL(file), auto: !name };
  }
  if (!file.type.startsWith("image/")) throw new Error(tr("Format non accepté : photo (JPG, PNG, WebP) ou PDF."));
  const shot = await downscale(file).catch(() => {
    throw new Error(tr("Impossible de lire cette image. Essayez une autre photo."));
  });
  if (shot.blob.size > MAX) throw new Error(tr("Fichier trop lourd (3 Mo maximum)."));
  const base = name.replace(/\.[a-z0-9]+$/i, "");
  return { key, kind, blob: shot.blob, name: `${base || tr(KIND_LABEL[kind])}.jpg`, url: shot.url, auto: !base };
}

/* ------------------------------------------------------------------ lightbox */

export function Lightbox({ src, title, onClose, download }: { src: string; title: string; onClose: () => void; download?: string }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    closeRef.current?.focus();
    // Capture phase: Escape closes the photo only, not the form behind it.
    const h = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", h, true);
    return () => window.removeEventListener("keydown", h, true);
  }, [onClose]);
  // Portal: above the dialog that opened it (and the assistant button).
  return createPortal(
    <div className="fixed inset-0 z-[130] flex flex-col bg-ink/90 p-3 backdrop-blur-sm sm:p-6" role="dialog" aria-modal="true" aria-label={title} onClick={onClose}>
      <div className="mb-3 flex items-center justify-between gap-3 text-white" onClick={(e) => e.stopPropagation()}>
        <p className="min-w-0 truncate text-sm font-semibold">{title}</p>
        <div className="flex items-center gap-1">
          {download && (
            <a href={src} download={download} className="grid h-9 w-9 place-items-center rounded-lg hover:bg-white/10" aria-label={tr("Télécharger")} title={tr("Télécharger")}>
              <Icon name="download" className="h-[18px] w-[18px]" />
            </a>
          )}
          <button ref={closeRef} type="button" onClick={onClose} className="grid h-9 w-9 place-items-center rounded-lg hover:bg-white/10" aria-label={tr("Fermer")}>
            <Icon name="x" className="h-5 w-5" />
          </button>
        </div>
      </div>
      <div className="grid min-h-0 flex-1 place-items-center">
        <img src={src} alt={title} className="max-h-full max-w-full rounded-lg object-contain shadow-2xl" onClick={(e) => e.stopPropagation()} />
      </div>
    </div>,
    document.body,
  );
}

/* ------------------------------------------------------------------ CIN recto / verso slots */

type Files = ReturnType<typeof useStaffFiles>;

function Thumb({ files, file, pending, onOpen }: { files: Files; file?: StaffFile; pending?: PendingFile; onOpen: (src: string, title: string, name: string) => void }) {
  const [src, setSrc] = useState<string | null>(pending?.url ?? (file ? files.cached(file.id) : null));
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (pending) return setSrc(pending.url);
    if (!file) return setSrc(null);
    if (file.mime === "application/pdf") return setSrc(null);
    let alive = true;
    files
      .blobUrl(file.id)
      .then((u) => alive && setSrc(u))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [file, pending, files]);
  const name = pending?.name ?? file?.name ?? "";
  const isPdf = (pending?.blob.type ?? file?.mime) === "application/pdf";
  const open = async () => {
    if (isPdf) {
      const url = pending?.url ?? (file ? await files.blobUrl(file.id) : "");
      if (url) window.open(url, "_blank", "noopener");
      return;
    }
    if (src) onOpen(src, name, name);
  };
  return (
    <button type="button" onClick={() => void open()} className="group absolute inset-0 block h-full w-full" aria-label={tr("Agrandir {name}", { name })}>
      {src ? (
        <img src={src} alt="" className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]" />
      ) : (
        <span className="grid h-full w-full place-items-center text-fg/40">{failed ? <Icon name="alert" /> : isPdf ? <Icon name="file" className="h-7 w-7" /> : <Spinner />}</span>
      )}
      <span className="absolute inset-0 grid place-items-center bg-ink/0 opacity-0 transition group-hover:bg-ink/35 group-hover:opacity-100">
        <Icon name="eye" className="h-5 w-5 text-white" />
      </span>
    </button>
  );
}

/** CIN recto + verso: thumbnail, replace, delete, lightbox. */
export function CinSlots({ files, pending, onPending, onRemovePending }: { files: Files; pending: PendingFile[]; onPending: (p: PendingFile) => void; onRemovePending: (key: string) => void }) {
  const fb = useFeedback();
  const [box, setBox] = useState<{ src: string; title: string; name: string } | null>(null);
  return (
    <div className="grid grid-cols-2 gap-3">
      {(["cin_front", "cin_back"] as const).map((kind) => (
        <CinSlot
          key={kind}
          kind={kind}
          files={files}
          file={files.items.find((f) => f.kind === kind)}
          pending={pending.find((p) => p.kind === kind)}
          onPending={onPending}
          onRemovePending={onRemovePending}
          onOpen={(src, title, name) => setBox({ src, title, name })}
          onDelete={async (f) => {
            if (!(await fb.confirm({ title: tr("Supprimer « {name} » ?", { name: tr(KIND_LABEL[f.kind]) }), text: tr("Le fichier est supprimé définitivement du dossier privé."), confirmLabel: tr("Supprimer"), danger: true }))) return;
            try {
              await files.remove(f.id);
              fb.success(tr("Fichier supprimé."));
            } catch (e) {
              fb.error(e);
            }
          }}
        />
      ))}
      {box && <Lightbox src={box.src} title={box.title} download={box.name} onClose={() => setBox(null)} />}
    </div>
  );
}

function CinSlot({
  kind,
  files,
  file,
  pending,
  onPending,
  onRemovePending,
  onOpen,
  onDelete,
}: {
  kind: FileKind;
  files: Files;
  file?: StaffFile;
  pending?: PendingFile;
  onPending: (p: PendingFile) => void;
  onRemovePending: (key: string) => void;
  onOpen: (src: string, title: string, name: string) => void;
  onDelete: (f: StaffFile) => void;
}) {
  const fb = useFeedback();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const pick = async (f: File) => {
    setBusy(true);
    try {
      onPending(await toPending(kind, f, ""));
    } catch (e) {
      fb.error(e);
    } finally {
      setBusy(false);
    }
  };
  const has = !!(pending || file);
  return (
    <div className="min-w-0">
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <span className="text-[13px] font-medium text-fg/75">{tr(KIND_LABEL[kind])}</span>
        {pending ? (
          <span className="rounded-full bg-amber-400/20 px-2 py-0.5 text-[10.5px] font-semibold text-amber-800 dark:text-amber-300">{tr("À enregistrer")}</span>
        ) : file ? (
          <span className="inline-flex items-center gap-1 text-[10.5px] font-medium text-fg/45">
            <Icon name="lock" className="h-3 w-3" /> {tr("Privé")}
          </span>
        ) : null}
      </div>
      <div className={cn("relative aspect-[1.586] overflow-hidden rounded-xl border", has ? "border-fg/10 bg-fg/[0.03]" : "border-dashed border-fg/20 bg-fg/[0.015]")}>
        {has ? (
          <Thumb files={files} file={file} pending={pending} onOpen={onOpen} />
        ) : (
          <button type="button" onClick={() => input.current?.click()} disabled={busy} className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 text-fg/45 hover:bg-fg/[0.03] hover:text-fg/70">
            {busy ? <Spinner /> : <AIcon name="camera" className="h-6 w-6" />}
            <span className="text-xs font-medium">{tr("Ajouter")}</span>
          </button>
        )}
      </div>
      {has && (
        <div className="mt-1.5 flex items-center gap-1">
          <Button size="sm" variant="ghost" icon="upload" onClick={() => input.current?.click()} loading={busy} className="h-7 px-2 text-xs">
            {tr("Remplacer")}
          </Button>
          <IconButton icon="trash" label="Supprimer" onClick={() => (pending ? onRemovePending(pending.key) : file && onDelete(file))} className="ms-auto h-7 w-7" />
        </div>
      )}
      <input ref={input} type="file" accept="image/*,application/pdf" hidden onChange={(e) => (e.target.files?.[0] && void pick(e.target.files[0]), (e.target.value = ""))} />
    </div>
  );
}

/* ------------------------------------------------------------------ documents tab */

/** Every private file of the staff member + pending ones, with view / download / delete and an "add" button. */
export function StaffDocuments({ files, pending, onPending, onRemovePending }: { files: Files; pending: PendingFile[]; onPending: (p: PendingFile) => void; onRemovePending: (key: string) => void }) {
  const fb = useFeedback();
  const input = useRef<HTMLInputElement>(null);
  const [kind, setKind] = useState<FileKind>("rib");
  const [busy, setBusy] = useState(false);
  const [box, setBox] = useState<{ src: string; title: string; name: string } | null>(null);

  const add = async (f: File) => {
    setBusy(true);
    try {
      onPending(await toPending(kind, f, f.name));
    } catch (e) {
      fb.error(e);
    } finally {
      setBusy(false);
    }
  };
  const view = async (f: StaffFile) => {
    try {
      const url = await files.blobUrl(f.id);
      if (f.mime === "application/pdf") window.open(url, "_blank", "noopener");
      else setBox({ src: url, title: `${tr(KIND_LABEL[f.kind])} — ${f.name}`, name: f.name });
    } catch (e) {
      fb.error(e);
    }
  };
  const del = async (f: StaffFile) => {
    if (!(await fb.confirm({ title: tr("Supprimer « {name} » ?", { name: f.name }), text: tr("Le fichier est supprimé définitivement du dossier privé."), confirmLabel: tr("Supprimer"), danger: true }))) return;
    try {
      await files.remove(f.id);
      fb.success(tr("Fichier supprimé."));
    } catch (e) {
      fb.error(e);
    }
  };

  const rows = [
    ...pending.map((p) => ({ key: p.key, kind: p.kind, name: p.name, meta: tr("À enregistrer"), pendingKey: p.key, file: null as StaffFile | null, size: p.blob.size, url: p.url, pdf: p.blob.type === "application/pdf" })),
    ...files.items.map((f) => ({ key: `f${f.id}`, kind: f.kind, name: f.name, meta: `${formatDate(f.created_at, false)}${f.uploaded_by_name ? ` · ${f.uploaded_by_name}` : ""}`, pendingKey: "", file: f, size: f.size, url: "", pdf: f.mime === "application/pdf" })),
  ];

  return (
    <div>
      <div className="flex gap-3 rounded-xl bg-fg/[0.03] p-3 text-[12.5px] text-fg/60">
        <Icon name="lock" className="mt-0.5 h-4 w-4 shrink-0 text-fg/45" />
        <p>{tr("Documents personnels (CIN, RIB, attestations…) : stockés dans la base de données, visibles uniquement par les rôles ayant accès au personnel. Ils ne sont jamais publiés dans la médiathèque.")}</p>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <select value={kind} onChange={(e) => setKind(e.target.value as FileKind)} className="h-9 rounded-lg border border-fg/[0.12] bg-surface px-2.5 text-sm" aria-label={tr("Type de document")}>
          {(Object.keys(KIND_LABEL) as FileKind[]).map((k) => (
            <option key={k} value={k}>
              {tr(KIND_LABEL[k])}
            </option>
          ))}
        </select>
        <Button size="sm" icon="upload" loading={busy} onClick={() => input.current?.click()}>
          {tr("Ajouter un fichier")}
        </Button>
        <span className="text-xs text-fg/40">{tr("Photo ou PDF, 3 Mo maximum")}</span>
        <input ref={input} type="file" accept="image/*,application/pdf" hidden onChange={(e) => (e.target.files?.[0] && void add(e.target.files[0]), (e.target.value = ""))} />
      </div>
      {files.loading && !rows.length ? (
        <div className="py-8 text-center text-fg/40">
          <Spinner className="mx-auto h-5 w-5" />
        </div>
      ) : !rows.length ? (
        <p className="mt-4 rounded-xl border border-dashed border-fg/15 px-4 py-8 text-center text-sm text-fg/45">{tr("Aucun document pour le moment.")}</p>
      ) : (
        <ul className="mt-4 divide-y divide-fg/[0.06] rounded-xl border border-fg/[0.08]">
          {rows.map((r) => (
            <li key={r.key} className="flex items-center gap-3 px-3 py-2.5">
              <span className={cn("grid h-9 w-9 shrink-0 place-items-center rounded-lg", r.pdf ? "bg-brand/10 text-brand-600 dark:text-red-400" : "bg-sky-500/10 text-sky-700 dark:text-sky-300")}>
                {r.pdf ? <Icon name="file" className="h-4 w-4" /> : <AIcon name="image" className="h-4 w-4" />}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">
                  <span className="text-fg/50">{tr(KIND_LABEL[r.kind])} · </span>
                  {r.name}
                </p>
                <p className="truncate text-xs text-fg/45">
                  <span dir="ltr">{formatBytes(r.size)}</span> · {r.meta}
                </p>
              </div>
              {r.file ? (
                <>
                  <IconButton icon="eye" label="Voir" onClick={() => void view(r.file!)} />
                  <IconButton icon="trash" label="Supprimer" onClick={() => void del(r.file!)} />
                </>
              ) : (
                <>
                  <IconButton icon="eye" label="Voir" onClick={() => (r.pdf ? window.open(r.url, "_blank", "noopener") : setBox({ src: r.url, title: r.name, name: r.name }))} />
                  <IconButton icon="x" label="Retirer" onClick={() => onRemovePending(r.pendingKey)} />
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      {box && <Lightbox src={box.src} title={box.title} download={box.name} onClose={() => setBox(null)} />}
    </div>
  );
}
