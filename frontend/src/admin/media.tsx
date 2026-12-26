import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import { api, ApiError } from "../lib/api";
import { cn } from "../lib/utils";
import { youtubeThumb } from "../lib/video";
import { Button, Empty, Field, Icon, IconButton, Input, Loading, Modal, SearchInput, errorMessage, formatBytes, useFeedback } from "./ui";
import { tr } from "./i18n";
import { photoInFrame } from "./convert";
import { useRowSelect } from "./select";

export type MediaItem = {
  id: number | null;
  path: string;
  name: string;
  mime: string;
  size: number;
  width: number;
  height: number;
  created_at: string | null;
  bundled: boolean;
};

export type MediaKind = "image" | "video" | "visual" | "any";

const isImage = (m: { mime?: string; path: string }) => (m.mime ? m.mime.startsWith("image/") : /\.(webp|png|jpe?g|gif|svg|avif)$/i.test(m.path));
const isVideo = (m: { mime?: string; path: string }) => (m.mime ? m.mime.startsWith("video/") : /\.(mp4|webm)$/i.test(m.path));

const ACCEPT: Record<MediaKind, string> = {
  image: "image/jpeg,image/png,image/webp,image/gif,image/avif,image/svg+xml,.svg",
  video: "video/mp4,video/webm",
  visual: "image/jpeg,image/png,image/webp,image/avif,video/mp4",
  any: "image/jpeg,image/png,image/webp,image/gif,image/avif,image/svg+xml,.svg,video/mp4,video/webm,application/pdf",
};

/**
 * How files are uploaded, as reported by the API with the media list:
 *  - "server": multipart upload to the PHP API (Hostinger), which converts images itself
 *  - "blob":   straight from the browser to Vercel Blob, then recorded by the API (Vercel)
 *  - "local":  raw upload to the local development server (npm run dev)
 *  - "s3":     S3-compatible storage (Neon storage, R2…): browser PUT to a signed URL, API fallback for small files
 *  - "none":   no file storage connected (Vercel project without a Blob store)
 */
type UploadMode = "server" | "blob" | "s3" | "local" | "none";
let uploadMode: UploadMode = "server";
function setUploadMode(mode: unknown) {
  if (mode === "blob" || mode === "s3" || mode === "local" || mode === "none") uploadMode = mode;
}

/** Raw PUT of a file to a signed storage URL (S3 mode), with progress. Rejects with status 0 on network/CORS errors. */
function xhrPut(url: string, body: Blob, headers: Record<string, string>, onProgress: (p: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    for (const [k, v] of Object.entries(headers)) xhr.setRequestHeader(k, v);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new ApiError(xhr.status, { error: "storage_upload_failed" })));
    xhr.onerror = () => reject(new ApiError(0, { error: "storage_cors" }));
    xhr.send(body);
  });
}

/** XHR upload so we get progress events. */
function xhrUpload(url: string, body: XMLHttpRequestBodyInit, headers: Record<string, string>, onProgress: (p: number) => void): Promise<MediaItem> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", url);
    xhr.setRequestHeader("X-Requested-With", "psiprod");
    xhr.setRequestHeader("Accept", "application/json");
    for (const [k, v] of Object.entries(headers)) xhr.setRequestHeader(k, v);
    xhr.withCredentials = true;
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    xhr.onload = () => {
      let data: Record<string, unknown> = {};
      try {
        data = JSON.parse(xhr.responseText || "{}");
      } catch {
        data = { error: xhr.status === 413 ? "upload_failed" : "invalid_response" };
      }
      if (xhr.status >= 200 && xhr.status < 300) resolve(data.item as MediaItem);
      else reject(new ApiError(xhr.status, data));
    };
    xhr.onerror = () => reject(new Error("Network error during upload."));
    xhr.send(body);
  });
}

/** JPG/PNG -> WebP, at most 2400 px wide, in the browser (the PHP server does this itself). */
/**
 * Strip active content from an SVG before it is stored (scripts, foreignObject, event handlers,
 * javascript: links). Logos are shown through <img>, where scripts never run, but a clean file is
 * also safe to open on its own. The server repeats this for uploads that pass through it.
 */
async function prepareSvg(file: File): Promise<{ file: File; width: number; height: number }> {
  const text = await file.text();
  const doc = new DOMParser().parseFromString(text, "image/svg+xml");
  const root = doc.documentElement;
  if (!root || root.nodeName.toLowerCase() !== "svg" || doc.querySelector("parsererror")) throw new ApiError(415, { error: "file_type_not_allowed" });
  doc.querySelectorAll("script,foreignObject,iframe,object,embed").forEach((n) => n.remove());
  doc.querySelectorAll("*").forEach((el) => {
    for (const a of Array.from(el.attributes)) {
      const v = a.value.trim().toLowerCase();
      if (/^on/i.test(a.name) || ((a.name === "href" || a.name === "xlink:href") && (v.startsWith("javascript:") || v.startsWith("data:text/html")))) el.removeAttribute(a.name);
    }
  });
  const vb = (root.getAttribute("viewBox") || "").split(/[\s,]+/).map(Number);
  const width = Math.round(parseFloat(root.getAttribute("width") || "") || vb[2] || 0);
  const height = Math.round(parseFloat(root.getAttribute("height") || "") || vb[3] || 0);
  const clean = new XMLSerializer().serializeToString(doc);
  const name = file.name.replace(/\.[^.]+$/, "") + ".svg";
  return { file: new File([clean], name, { type: "image/svg+xml" }), width, height };
}

async function prepareImage(file: File): Promise<{ file: File; width: number; height: number }> {
  if (file.type === "image/svg+xml" || /\.svg$/i.test(file.name)) return prepareSvg(file);
  if (!/^image\/(jpeg|png|webp|avif)$/.test(file.type)) return { file, width: 0, height: 0 };
  try {
    const bmp = await createImageBitmap(file);
    let { width, height } = bmp;
    if (file.type !== "image/jpeg" && file.type !== "image/png") {
      bmp.close();
      return { file, width, height };
    }
    const max = 2400;
    if (width > max) {
      height = Math.round((height * max) / width);
      width = max;
    }
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    canvas.getContext("2d")?.drawImage(bmp, 0, 0, width, height);
    bmp.close();
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/webp", 0.82));
    if (!blob || blob.type !== "image/webp") return { file, width, height }; // browser cannot encode WebP
    return { file: new File([blob], file.name.replace(/\.[^.]+$/, "") + ".webp", { type: "image/webp" }), width, height };
  } catch {
    return { file, width: 0, height: 0 };
  }
}

const fileSlug = (name: string) =>
  name
    .replace(/\.[^.]+$/, "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60) || "file";

/** The photo in a shape Instagram accepts, added to the library. */
export async function uploadInFrame(path: string, shape: [number, number]): Promise<MediaItem> {
  // How files are uploaded is known once the library has been opened: asked for here when it was not.
  if (uploadMode === "server") setUploadMode((await api<{ upload?: { mode?: string } }>("admin/media")).upload?.mode);
  const { file, width, height } = await photoInFrame(path, shape);
  return uploadFile(file, () => {}, { width, height });
}

/** Upload one file with progress reporting. `ready`: a picture already prepared, kept as it is. */
async function uploadFile(file: File, onProgress: (p: number) => void, ready?: { width: number; height: number }): Promise<MediaItem> {
  if (uploadMode === "server") {
    const fd = new FormData();
    fd.append("file", file);
    return xhrUpload("/api/admin/media", fd, {}, onProgress);
  }
  if (uploadMode === "none") throw new ApiError(503, { error: "storage_not_configured" });
  const p = ready ? { file, ...ready } : await prepareImage(file);
  if (uploadMode === "local") {
    return xhrUpload("/api/admin/media/local", p.file, {
      "Content-Type": p.file.type || "application/octet-stream",
      "X-File-Name": encodeURIComponent(file.name),
      "X-Width": String(p.width),
      "X-Height": String(p.height),
    }, onProgress);
  }
  if (uploadMode === "s3") {
    const slot = await api<{ key: string; url: string; headers: Record<string, string>; proxyMax: number }>("admin/media/s3", {
      method: "POST",
      json: { name: file.name, mime: p.file.type, size: p.file.size },
    });
    try {
      await xhrPut(slot.url, p.file, slot.headers, onProgress);
    } catch (e) {
      // The storage may refuse uploads from the browser (no CORS rule): small files can go through the API instead.
      if (!(e instanceof ApiError) || e.status !== 0 || p.file.size > slot.proxyMax) throw e;
      onProgress(0);
      await new Promise<void>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open("POST", `/api/admin/media/s3-proxy?key=${encodeURIComponent(slot.key)}`);
        xhr.setRequestHeader("X-Requested-With", "psiprod");
        xhr.setRequestHeader("Content-Type", p.file.type);
        xhr.withCredentials = true;
        xhr.upload.onprogress = (ev) => ev.lengthComputable && onProgress(ev.loaded / ev.total);
        xhr.onload = () => {
          let data: Record<string, unknown> = {};
          try {
            data = JSON.parse(xhr.responseText || "{}");
          } catch {
            data = { error: "upload_failed" };
          }
          if (xhr.status >= 200 && xhr.status < 300) resolve();
          else reject(new ApiError(xhr.status, data));
        };
        xhr.onerror = () => reject(new Error("Network error during upload."));
        xhr.send(p.file);
      });
    }
    const r = await api<{ item: MediaItem }>("admin/media", {
      method: "POST",
      json: { key: slot.key, name: file.name, mime: p.file.type, size: p.file.size, width: p.width, height: p.height },
    });
    return r.item;
  }
  const { upload } = await import("@vercel/blob/client");
  const d = new Date();
  const ext = (p.file.name.split(".").pop() || "bin").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 5) || "bin";
  const blob = await upload(`uploads/${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, "0")}/${fileSlug(file.name)}.${ext}`, p.file, {
    access: "public",
    handleUploadUrl: "/api/admin/media/blob",
    headers: { "X-Requested-With": "psiprod" },
    contentType: p.file.type,
    multipart: p.file.size > 20 * 1024 * 1024,
    onUploadProgress: ({ percentage }) => onProgress(percentage / 100),
  });
  const r = await api<{ item: MediaItem }>("admin/media", {
    method: "POST",
    json: { url: blob.url, name: file.name, mime: p.file.type, size: p.file.size, width: p.width, height: p.height },
  });
  return r.item;
}

/**
 * A JPEG copy of a picture of the library, at most 1080 px on its short side and 1920 on the other (TikTok refuses larger ones),
 * on white where it was transparent: social networks do not take WebP. The library has been opened just before, so the kind of storage is known.
 */
export async function jpegCopy(path: string): Promise<MediaItem> {
  const res = await fetch(path);
  if (!res.ok) throw new Error("Network error during upload.");
  const bmp = await createImageBitmap(await res.blob());
  const scale = Math.min(1, 1080 / Math.min(bmp.width, bmp.height), 1920 / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  const g = canvas.getContext("2d")!;
  g.fillStyle = "#fff";
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close();
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.9));
  if (!blob) throw new ApiError(415, { error: "file_type_not_allowed" });
  const name = `${(path.split("/").pop() || "photo").replace(/\.[^.]+$/, "")}-social.jpg`;
  return uploadFile(new File([blob], name, { type: "image/jpeg" }), () => {}, { width: canvas.width, height: canvas.height });
}

type Upload = { key: string; name: string; progress: number; error?: string };

export function MediaThumb({ path, mime, className }: { path: string; mime?: string; className?: string }) {
  if (!path) return <div className={cn("grid place-items-center bg-fg/[0.04] text-fg/25", className)}><Icon name="media" className="h-6 w-6" /></div>;
  if (isImage({ path, mime })) return <img src={path} alt="" loading="lazy" className={cn("bg-[repeating-conic-gradient(#eee_0_25%,#fff_0_50%)] bg-[length:14px_14px]", className?.includes("object-contain") ? "" : "object-cover", className)} />;
  if (isVideo({ path, mime })) return <video src={path} muted preload="metadata" className={cn("bg-ink object-cover", className)} />;
  const yt = youtubeThumb(path);
  if (yt)
    return (
      <div className={cn("grid place-items-center overflow-hidden bg-ink text-white/50", className)}>
        <Icon name="video" className="col-start-1 row-start-1 h-7 w-7" />
        <img src={yt} alt="" loading="lazy" onError={(e) => (e.currentTarget.style.display = "none")} className="col-start-1 row-start-1 h-full w-full object-cover" />
      </div>
    );
  return (
    <div className={cn("grid place-items-center bg-fg/[0.04] text-fg/40", className)}>
      <Icon name="file" className="h-7 w-7" />
    </div>
  );
}

/**
 * Media library grid. Used for the Media page (manage mode) and inside the picker (select mode).
 */
export function MediaLibrary({
  kind = "any",
  selectMode,
  multiple,
  selected = [],
  onToggle,
}: {
  kind?: MediaKind;
  selectMode?: boolean;
  multiple?: boolean;
  selected?: string[];
  onToggle?: (item: MediaItem) => void;
}) {
  const fb = useFeedback();
  const [items, setItems] = useState<MediaItem[] | null>(null);
  const [tab, setTab] = useState<"uploads" | "site">("uploads");
  const [q, setQ] = useState("");
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [drag, setDrag] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    try {
      const r = await api<{ items: MediaItem[]; upload?: { mode?: string } }>("admin/media");
      setUploadMode(r.upload?.mode);
      setItems(r.items);
    } catch (e) {
      fb.error(e);
      setItems([]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const uploaded = items?.filter((i) => !i.bundled) ?? [];
  useEffect(() => {
    // Open on bundled assets when nothing has been uploaded yet.
    if (items && uploaded.length === 0) setTab("site");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items === null]);

  const visible = useMemo(() => {
    const list = (items ?? []).filter((i) => (tab === "uploads" ? !i.bundled : i.bundled));
    return list.filter((i) => {
      if (kind === "image" && !isImage(i)) return false;
      if (kind === "video" && !isVideo(i)) return false;
      if (kind === "visual" && ((!isImage(i) && !isVideo(i)) || /\.(svg|gif)$/i.test(i.path))) return false;
      if (q && !`${i.name} ${i.path}`.toLowerCase().includes(q.toLowerCase())) return false;
      return true;
    });
  }, [items, tab, kind, q]);

  const handleFiles = async (files: FileList | File[]) => {
    const list = Array.from(files);
    if (!list.length) return;
    setTab("uploads");
    for (const file of list) {
      const key = `${file.name}-${file.size}-${Math.random()}`;
      setUploads((u) => [...u, { key, name: file.name, progress: 0 }]);
      try {
        const item = await uploadFile(file, (p) => setUploads((u) => u.map((x) => (x.key === key ? { ...x, progress: p } : x))));
        setItems((cur) => [item, ...(cur ?? [])]);
        setUploads((u) => u.filter((x) => x.key !== key));
        if (selectMode && onToggle && (!selected.length || multiple)) onToggle(item);
      } catch (e) {
        setUploads((u) => u.map((x) => (x.key === key ? { ...x, error: errorMessage(e) } : x)));
      }
    }
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDrag(false);
    if (e.dataTransfer.files?.length) void handleFiles(e.dataTransfer.files);
  };

  const remove = async (item: MediaItem) => {
    if (!item.id) return;
    const ok = await fb.confirm({ title: "Delete this file?", text: `“${item.name}” will be removed from the server. Pages that still use it will show a broken image.`, confirmLabel: "Delete", danger: true });
    if (!ok) return;
    try {
      await api(`admin/media/${item.id}`, { method: "DELETE" });
      setItems((cur) => (cur ?? []).filter((x) => x.path !== item.path));
      fb.success("File deleted");
    } catch (e) {
      fb.error(e);
    }
  };

  const sel = useRowSelect({
    rows: visible,
    path: (i) => `admin/media/${i.id}`,
    text: "Les pages qui utilisent encore ces fichiers afficheront une image cassée.",
    canPick: (i) => !selectMode && !i.bundled,
    onDeleted: (ids) => setItems((cur) => (cur ?? []).filter((x) => !ids.has(x.id))),
  });

  const copy = async (item: MediaItem) => {
    try {
      await navigator.clipboard.writeText(new URL(item.path, window.location.origin).href);
      fb.success("Link copied");
    } catch {
      fb.success(item.path);
    }
  };

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setDrag(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDrag(false);
      }}
      onDrop={onDrop}
      className="relative"
    >
      {sel.bar}
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="inline-flex rounded-xl bg-fg/[0.05] p-1">
          {(
            [
              ["uploads", "Uploads", uploaded.length],
              ["site", "Site assets", (items?.length ?? 0) - uploaded.length],
            ] as const
          ).map(([k, label, n]) => (
            <button
              key={k}
              type="button"
              onClick={() => setTab(k)}
              className={cn("rounded-lg px-3.5 py-1.5 text-[13px] font-medium transition-colors", tab === k ? "bg-surface shadow-sm" : "text-fg/55 hover:text-fg")}
            >
              {label} <span className="text-fg/40">{items ? n : ""}</span>
            </button>
          ))}
        </div>
        <SearchInput value={q} onChange={setQ} placeholder={tr("Search files…")} className="min-w-[180px] flex-1" />
        <Button variant="dark" icon="upload" onClick={() => inputRef.current?.click()}>
          {tr("Upload")}
        </Button>
        <input
          ref={inputRef}
          type="file"
          multiple
          accept={ACCEPT[kind]}
          className="hidden"
          onChange={(e) => {
            if (e.target.files) void handleFiles(e.target.files);
            e.target.value = "";
          }}
        />
      </div>

      {uploads.length > 0 && (
        <div className="mb-4 space-y-2">
          {uploads.map((u) => (
            <div key={u.key} className={cn("rounded-xl border px-4 py-3 text-sm", u.error ? "border-brand/30 bg-brand/5" : "border-fg/10 bg-surface")}>
              <div className="flex items-center justify-between gap-3">
                <span className="truncate font-medium">{u.name}</span>
                {u.error ? (
                  <IconButton icon="x" label={tr("Dismiss")} onClick={() => setUploads((list) => list.filter((x) => x.key !== u.key))} />
                ) : (
                  <span className="text-xs text-fg/50">{Math.round(u.progress * 100)}%</span>
                )}
              </div>
              {u.error ? (
                <p className="mt-1 text-xs text-brand-600">{u.error}</p>
              ) : (
                <div className="mt-2 h-1 overflow-hidden rounded-full bg-fg/10">
                  <div className="h-full rounded-full bg-brand transition-[width]" style={{ width: `${u.progress * 100}%` }} />
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {items === null ? (
        <Loading />
      ) : visible.length === 0 ? (
        <Empty
          icon="upload"
          title={tab === "uploads" ? tr("No uploaded files yet") : tr("No files found")}
          text={tab === "uploads" ? tr("Drag & drop images or videos here, or use the Upload button. JPG and PNG images are converted to optimised WEBP automatically.") : undefined}
          action={tab === "uploads" ? <Button icon="upload" onClick={() => inputRef.current?.click()}>{tr("Choose files")}</Button> : undefined}
        />
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5">
          {visible.map((item) => {
            const isSel = selected.includes(item.path);
            return (
              <div
                key={item.path}
                {...sel.row(item)}
                className={cn(
                  "group relative overflow-hidden rounded-xl border bg-surface transition-shadow",
                  isSel ? "border-brand ring-2 ring-brand/30" : "border-fg/[0.08] hover:shadow-md",
                  selectMode && "cursor-pointer",
                )}
                onClick={selectMode ? () => onToggle?.(item) : undefined}
              >
                <MediaThumb path={item.path} mime={item.mime} className="aspect-[4/3] w-full" />
                {selectMode && (
                  <span className={cn("absolute end-2 top-2 grid h-6 w-6 place-items-center rounded-full border-2 transition-colors", isSel ? "border-brand bg-brand text-white" : "border-white bg-fg/20 text-transparent")}>
                    <Icon name="check" className="h-3.5 w-3.5" />
                  </span>
                )}
                <div className="flex items-center justify-between gap-2 px-3 py-2">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-medium" title={item.path}>
                      {item.name}
                    </p>
                    <p className="text-[11px] text-fg/40">
                      {formatBytes(item.size)}
                      {item.width ? ` · ${item.width}×${item.height}` : ""}
                    </p>
                  </div>
                  {!selectMode && (
                    <div className="flex shrink-0 opacity-100 transition-opacity sm:opacity-0 sm:group-hover:opacity-100">
                      <IconButton icon="copy" label={tr("Copy link")} onClick={() => void copy(item)} />
                      <a href={item.path} target="_blank" rel="noreferrer" title={tr("Open")} className="grid h-8 w-8 place-items-center rounded-lg text-fg/55 hover:bg-fg/5 hover:text-fg">
                        <Icon name="external" className="h-4 w-4" />
                      </a>
                      {!item.bundled && <IconButton icon="trash" label={tr("Delete")} onClick={() => void remove(item)} className="hover:text-brand" />}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {drag && (
        <div className="pointer-events-none absolute inset-0 z-10 grid place-items-center rounded-2xl border-2 border-dashed border-brand bg-brand/5 text-sm font-semibold text-brand-600">
          {tr("Drop files to upload")}
        </div>
      )}
    </div>
  );
}

/** Modal that lets the user pick one or several files from the library. */
export function MediaPicker({
  open,
  onClose,
  onPick,
  kind = "image",
  multiple = false,
  initial = [],
}: {
  open: boolean;
  onClose: () => void;
  onPick: (paths: string[]) => void;
  kind?: MediaKind;
  multiple?: boolean;
  initial?: string[];
}) {
  const [sel, setSel] = useState<string[]>(initial);
  useEffect(() => {
    if (open) setSel(multiple ? [] : initial);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const toggle = (item: MediaItem) => {
    if (!multiple) {
      setSel([item.path]);
      return;
    }
    setSel((s) => (s.includes(item.path) ? s.filter((p) => p !== item.path) : [...s, item.path]));
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="xl"
      title={multiple ? tr("Add files") : kind === "video" ? tr("Choose a video") : tr("Choose an image")}
      footer={
        <>
          <span className="me-auto self-center text-sm text-fg/50">{sel.length ? `${sel.length} selected` : tr("Nothing selected")}</span>
          <Button onClick={onClose}>{tr("Cancel")}</Button>
          <Button
            variant="primary"
            disabled={!sel.length}
            onClick={() => {
              onPick(sel);
              onClose();
            }}
          >
            {multiple ? tr("Add selected") : tr("Use this file")}
          </Button>
        </>
      }
    >
      {open && <MediaLibrary kind={kind} selectMode multiple={multiple} selected={sel} onToggle={toggle} />}
    </Modal>
  );
}

/** Single file field: preview + choose / replace / remove + manual URL. */
export function MediaField({ label, value, onChange, kind = "image", hint, aspect = "aspect-[16/10]", fit = "cover" }: { label: string; value: string; onChange: (v: string) => void; kind?: MediaKind; hint?: string; aspect?: string; /** "contain" for logos, stamps and documents. */ fit?: "cover" | "contain" }) {
  const [open, setOpen] = useState(false);
  return (
    <Field label={label} hint={hint}>
      <div className="@container">
      <div className="flex flex-col gap-3 @md:flex-row @md:items-start">
        <button type="button" onClick={() => setOpen(true)} className={cn("group relative w-full shrink-0 overflow-hidden rounded-xl border border-fg/10 @md:w-56", aspect)}>
          <MediaThumb path={value} className={cn("absolute inset-0 h-full w-full", fit === "contain" && "object-contain p-2")} />
          <span className="absolute inset-0 grid place-items-center bg-ink/0 text-xs font-semibold text-white opacity-0 transition group-hover:bg-ink/45 group-hover:opacity-100">
            {value ? tr("Replace") : tr("Choose")}
          </span>
        </button>
        <div className="min-w-0 flex-1 space-y-2">
          <Input value={value} onChange={(e) => onChange(e.target.value)} placeholder={kind === "video" ? "/uploads/… or https://…" : "/uploads/…"} />
          <div className="flex flex-wrap gap-2">
            <Button size="sm" icon="media" onClick={() => setOpen(true)}>
              {value ? tr("Replace") : tr("Choose from library")}
            </Button>
            {value && (
              <Button size="sm" variant="ghost" icon="x" onClick={() => onChange("")}>
                {tr("Remove")}
              </Button>
            )}
          </div>
        </div>
      </div>
      </div>
      <MediaPicker open={open} onClose={() => setOpen(false)} kind={kind} initial={value ? [value] : []} onPick={(p) => onChange(p[0] || "")} />
    </Field>
  );
}

/** Ordered list of images (project galleries). */
export function GalleryField({ label, value, onChange, hint }: { label: string; value: string[]; onChange: (v: string[]) => void; hint?: string }) {
  const [open, setOpen] = useState(false);
  const move = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= value.length) return;
    const next = [...value];
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  };
  return (
    <Field label={label} hint={hint}>
      {value.length === 0 ? (
        <button type="button" onClick={() => setOpen(true)} className="flex w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-fg/15 py-10 text-sm text-fg/50 hover:border-brand hover:text-brand">
          <Icon name="plus" className="h-5 w-5" /> {tr("Add gallery images")}
        </button>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {value.map((p, i) => (
            <div key={`${p}-${i}`} className="group relative overflow-hidden rounded-xl border border-fg/10 bg-surface">
              <MediaThumb path={p} className="aspect-[4/3] w-full" />
              <span className="absolute start-2 top-2 rounded-md bg-ink/70 px-1.5 py-0.5 text-[11px] font-semibold text-white">{i + 1}</span>
              <div className="flex items-center justify-between px-1 py-1">
                <div className="flex">
                  <IconButton icon="back" label={tr("Move left")} onClick={() => move(i, -1)} disabled={i === 0} />
                  <IconButton icon="back" label={tr("Move right")} onClick={() => move(i, 1)} disabled={i === value.length - 1} className="[&_svg]:rotate-180" />
                </div>
                <IconButton icon="trash" label={tr("Remove from gallery")} onClick={() => onChange(value.filter((_, k) => k !== i))} className="hover:text-brand" />
              </div>
            </div>
          ))}
          <button type="button" onClick={() => setOpen(true)} className="flex aspect-[4/3] flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-fg/15 text-xs text-fg/50 hover:border-brand hover:text-brand">
            <Icon name="plus" className="h-5 w-5" /> {tr("Add images")}
          </button>
        </div>
      )}
      <MediaPicker open={open} onClose={() => setOpen(false)} multiple kind="image" onPick={(paths) => onChange([...value, ...paths.filter((p) => !value.includes(p))])} />
    </Field>
  );
}


type StorageReport = {
  mode: string;
  ok: boolean;
  env: Record<string, boolean>;
  info: Record<string, string>;
  checks: { id: string; ok: boolean; detail?: string }[];
};

const STORAGE_MODE: Record<string, string> = {
  blob: "Vercel Blob",
  s3: "Stockage S3 compatible (Neon, R2, S3…)",
  local: "Dossier local (développement)",
  none: "Aucun stockage connecté",
};
const STORAGE_CHECK: Record<string, string> = {
  bucket: "Bucket de stockage",
  cors: "Envoi direct depuis le navigateur (CORS)",
  write: "Écriture d'un fichier test",
  read: "Lecture du fichier test",
  delete: "Suppression du fichier test",
  blob_token: "Jeton Vercel Blob",
};

/** "Tester le stockage": which file storage the site uses on Vercel and whether it works (administrators). */
export function StorageCheck() {
  const fb = useFeedback();
  const [open, setOpen] = useState(false);
  const [report, setReport] = useState<StorageReport | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setOpen(true);
    setBusy(true);
    setReport(null);
    try {
      setReport(await api<StorageReport>("admin/media/diagnostics"));
    } catch (e) {
      fb.error(e);
      setOpen(false);
    } finally {
      setBusy(false);
    }
  };
  const envSet = report ? Object.entries(report.env).filter(([, v]) => v).map(([k]) => k) : [];
  return (
    <>
      <Button variant="secondary" icon="shield" onClick={() => void run()}>
        {tr("Tester le stockage")}
      </Button>
      <Modal open={open} onClose={() => setOpen(false)} title="Stockage des fichiers" size="md">
        {busy || !report ? (
          <Loading />
        ) : (
          <div className="space-y-5 text-sm">
            <div className={cn("flex items-start gap-3 rounded-xl border p-4", report.ok ? "border-emerald-500/30 bg-emerald-500/[0.07]" : "border-brand/30 bg-brand/[0.06]")}>
              <Icon name={report.ok ? "check" : "alert"} className={cn("mt-0.5 h-5 w-5 shrink-0", report.ok ? "text-emerald-600" : "text-brand")} />
              <div className="min-w-0">
                <div className="font-semibold">{report.ok ? tr("Le stockage fonctionne") : tr("Le stockage ne fonctionne pas encore")}</div>
                <div className="mt-0.5 text-fg/60">{tr(STORAGE_MODE[report.mode] ?? report.mode)}</div>
                {Object.keys(report.info).length > 0 && (
                  <div className="mt-1 break-all text-xs text-fg/45" dir="ltr">
                    {Object.entries(report.info).map(([k, v]) => `${k}: ${v}`).join(" · ")}
                  </div>
                )}
              </div>
            </div>
            {report.checks.length > 0 && (
              <ul className="divide-y divide-fg/[0.07] rounded-xl border border-fg/[0.08]">
                {report.checks.map((c) => (
                  <li key={c.id} className="flex items-start gap-3 px-4 py-3">
                    <Icon name={c.ok ? "check" : "x"} className={cn("mt-0.5 h-4 w-4 shrink-0", c.ok ? "text-emerald-600" : "text-brand")} />
                    <div className="min-w-0">
                      <div>{tr(STORAGE_CHECK[c.id] ?? c.id)}</div>
                      {c.detail && !c.ok && (
                        <div className="mt-0.5 break-all font-mono text-xs text-fg/50" dir="ltr">
                          {c.detail}
                        </div>
                      )}
                      {c.id === "cors" && !c.ok && (
                        <div className="mt-1 text-xs text-fg/55">{tr("Les fichiers de 4 Mo maximum passent quand même par le serveur. Pour les vidéos plus lourdes, autorisez votre domaine dans la règle CORS du bucket.")}</div>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {report.mode === "none" && (
              <div className="rounded-xl bg-fg/[0.04] p-4 leading-relaxed text-fg/70">
                {tr("Sur Vercel, ouvrez le projet → Storage et connectez un Blob store (variable BLOB_READ_WRITE_TOKEN) ou un stockage S3 compatible (AWS_ENDPOINT_URL_S3, AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY), puis redéployez.")}
              </div>
            )}
            <div>
              <div className="mb-1.5 text-xs font-medium uppercase tracking-wide text-fg/45">{tr("Variables détectées (noms uniquement)")}</div>
              <div className="flex flex-wrap gap-1.5" dir="ltr">
                {envSet.length ? (
                  envSet.map((k) => (
                    <span key={k} className="rounded-md bg-fg/[0.06] px-2 py-0.5 font-mono text-[11px]">
                      {k}
                    </span>
                  ))
                ) : (
                  <span className="text-fg/50">—</span>
                )}
              </div>
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}
