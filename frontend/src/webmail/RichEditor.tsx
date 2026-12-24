import { useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "../lib/utils";
import { I } from "../suite/icons";
import { useSuite } from "../suite/session";
import { escapeHtml, formatBytes } from "./format";
import { sanitizeHtml } from "./sanitize";
import { useT } from "./strings";

const FONTS = [
  ["Sans Serif", "Arial, Helvetica, sans-serif"],
  ["Serif", "Georgia, Times New Roman, serif"],
  ["Monospace", "Courier New, monospace"],
  ["Verdana", "Verdana, sans-serif"],
  ["Tahoma", "Tahoma, sans-serif"],
  ["Trebuchet", "Trebuchet MS, sans-serif"],
];
const SIZES = ["8pt", "9pt", "10pt", "11pt", "12pt", "14pt", "18pt", "24pt"];
const MAX_FILE = 4 * 1024 * 1024;

/**
 * Rich-text editor for messages and signatures, with an HTML source view.
 * Uncontrolled: `initial` is read once (remount with a key to replace the content).
 */
export function RichEditor({ initial, onChange, placeholder, label, className, attachments, editorRef }: { initial: string; onChange: (html: string) => void; placeholder: string; label: string; className?: string; attachments?: boolean; editorRef?: React.RefObject<HTMLDivElement | null> }) {
  const t = useT();
  const { toast } = useSuite();
  const own = useRef<HTMLDivElement>(null);
  const box = editorRef ?? own;
  const [start] = useState(() => sanitizeHtml(initial));
  const [source, setSource] = useState<string | null>(null);
  const [empty, setEmpty] = useState(!start);
  const [ask, setAsk] = useState<"link" | "image" | null>(null);
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const range = useRef<Range | null>(null);
  const files = useRef<HTMLInputElement>(null);
  const kind = useRef<"image" | "file">("image");
  const latest = useRef(start);

  useEffect(() => {
    if (source === null && box.current) box.current.innerHTML = latest.current;
  }, [source, box]);

  const changed = () => {
    const el = box.current;
    if (!el) return;
    latest.current = el.innerHTML;
    setEmpty(!el.textContent?.trim() && !el.querySelector("img,li,hr,table"));
    onChange(latest.current);
  };
  const remember = () => {
    const s = window.getSelection();
    if (s?.rangeCount && box.current?.contains(s.anchorNode)) range.current = s.getRangeAt(0).cloneRange();
  };
  const run = (command: string, value?: string, css = true) => {
    const el = box.current;
    if (!el) return;
    el.focus();
    if (range.current) {
      const s = window.getSelection();
      s?.removeAllRanges();
      s?.addRange(range.current);
    }
    document.execCommand("styleWithCSS", false, String(css));
    document.execCommand(command, false, value);
    remember();
    changed();
  };
  const setSize = (size: string) => {
    // execCommand only knows sizes 1 to 7: mark the text with 7, then write the real size.
    run("fontSize", "7", false);
    box.current?.querySelectorAll('font[size="7"]').forEach((f) => {
      const span = document.createElement("span");
      span.style.fontSize = size;
      span.append(...f.childNodes);
      f.replaceWith(span);
    });
    changed();
  };
  const insertUrl = () => {
    let u = url.trim();
    if (!u) return;
    if (!/^(https?:|mailto:|tel:)/i.test(u)) u = u.includes("@") && !u.includes("/") ? `mailto:${u}` : `https://${u}`;
    if (ask === "image") run("insertHTML", `<img src="${escapeHtml(u)}" alt="" style="max-width:320px">`);
    else if (range.current && !range.current.collapsed) run("createLink", u);
    else run("insertHTML", `<a href="${escapeHtml(u)}">${escapeHtml(u.replace(/^(https?:\/\/|mailto:|tel:)/i, ""))}</a>&nbsp;`);
    setAsk(null);
    setUrl("");
  };
  const upload = async (file: File) => {
    if (file.size > MAX_FILE) return toast(t("The file is larger than {size}.", { size: formatBytes(MAX_FILE) }), "err");
    setBusy(true);
    try {
      const r = await fetch("/api/mail/uploads", { method: "POST", credentials: "same-origin", headers: { "Content-Type": file.type || "application/octet-stream", "X-Requested-With": "psiprod", "X-File-Name": encodeURIComponent(file.name) }, body: file });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) {
        const why: Record<string, string> = { file_type_not_allowed: "Use a JPG, PNG, WebP or GIF image, or a PDF.", storage_not_configured: "File storage is not connected. Use the web address of an image instead." };
        return toast(t(why[data.error] || "The file could not be uploaded."), "err");
      }
      if (kind.current === "image" && file.type.startsWith("image/")) run("insertHTML", `<img src="${escapeHtml(data.url)}" alt="" style="max-width:320px">`);
      else run("insertHTML", `<a href="${escapeHtml(data.url)}">${escapeHtml(file.name)}</a>&nbsp;`);
      setAsk(null);
    } catch {
      toast(t("The file could not be uploaded."), "err");
    } finally {
      setBusy(false);
    }
  };
  const pick = (k: "image" | "file") => {
    kind.current = k;
    if (files.current) {
      files.current.accept = k === "image" ? "image/jpeg,image/png,image/webp,image/gif" : "application/pdf,image/jpeg,image/png,image/webp,image/gif";
      files.current.click();
    }
  };

  const off = source !== null;
  const tool = (icon: string, name: string, onClick: () => void, pressed?: boolean) => (
    <Tool key={name} icon={icon} label={t(name)} onClick={onClick} disabled={(off && icon !== "code") || busy} pressed={pressed} />
  );

  return (
    <div className={cn("flex min-h-0 flex-col overflow-hidden rounded-xl border border-fg/[0.14] bg-surface text-fg focus-within:border-brand", className)}>
      {off ? (
        <textarea
          aria-label={t("HTML code")}
          value={source}
          spellCheck={false}
          dir="ltr"
          onChange={(e) => {
            setSource(e.target.value);
            latest.current = sanitizeHtml(e.target.value);
            onChange(latest.current);
          }}
          className="editor-text min-h-40 flex-1 resize-none bg-surface p-4 font-mono text-xs leading-relaxed outline-none"
        />
      ) : (
        <div className="editor-text relative min-h-40 flex-1 overflow-y-auto">
          {empty && <p className="pointer-events-none absolute inset-x-4 top-4 text-sm text-fg/60">{placeholder}</p>}
          <div
            ref={box}
            contentEditable
            role="textbox"
            aria-multiline="true"
            aria-label={label}
            dir="auto"
            onInput={changed}
            onBlur={remember}
            onKeyUp={remember}
            onMouseUp={remember}
            onPaste={(e) => {
              const html = e.clipboardData.getData("text/html");
              if (!html) return;
              e.preventDefault();
              document.execCommand("insertHTML", false, sanitizeHtml(html));
            }}
            onDrop={(e) => {
              e.preventDefault();
              const file = e.dataTransfer.files[0];
              if (file) {
                kind.current = "image";
                void upload(file);
              }
            }}
            className="rich-editor min-h-full p-4 text-sm leading-relaxed text-[#17171a] outline-none"
            style={{ fontFamily: FONTS[0][1] }}
          />
        </div>
      )}
      {ask && (
        <div className="flex items-center gap-2 border-t border-fg/10 p-2">
          <input
            autoFocus
            value={url}
            dir="ltr"
            onChange={(e) => setUrl(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") (e.preventDefault(), insertUrl());
              if (e.key === "Escape") (e.stopPropagation(), e.nativeEvent.stopImmediatePropagation(), setAsk(null));
            }}
            aria-label={t(ask === "link" ? "Link address" : "Image address")}
            placeholder={ask === "link" ? "https://www.psiprod.com" : "https://…/logo.png"}
            className="h-9 min-w-0 flex-1 rounded-lg border border-fg/15 bg-surface px-3 text-sm outline-none focus:border-brand"
          />
          <button type="button" onClick={insertUrl} className="h-9 rounded-lg bg-brand px-3 text-sm font-semibold text-white">
            {t("Insert")}
          </button>
          {ask === "image" && (
            <button type="button" disabled={busy} onClick={() => pick("image")} className="h-9 rounded-lg border border-fg/15 px-3 text-sm font-semibold disabled:opacity-50">
              {t(busy ? "Uploading…" : "Upload")}
            </button>
          )}
        </div>
      )}
      <div className="editor-tools flex flex-wrap items-center gap-0.5 border-t border-fg/10 px-2 py-1.5" role="toolbar" data-assistant-avoid aria-label={t("Formatting")}>
        <select aria-label={t("Font")} disabled={off} defaultValue={FONTS[0][1]} onChange={(e) => run("fontName", e.target.value)} className={selectCls}>
          {FONTS.map(([n, v]) => <option key={n} value={v}>{n}</option>)}
        </select>
        <select aria-label={t("Text size")} disabled={off} defaultValue="10pt" onChange={(e) => setSize(e.target.value)} className={selectCls}>
          {SIZES.map((s) => <option key={s}>{s}</option>)}
        </select>
        {tool("bold", "Bold", () => run("bold"))}
        {tool("italic", "Italic", () => run("italic"))}
        {tool("underline", "Underline", () => run("underline"))}
        <label title={t("Text color")} className={cn(toolCls, "relative cursor-pointer", off && "pointer-events-none opacity-35")}>
          <I n="drop" className="h-4 w-4" />
          <input type="color" disabled={off} aria-label={t("Text color")} onChange={(e) => run("foreColor", e.target.value)} className="absolute inset-0 cursor-pointer opacity-0" />
        </label>
        {tool("alignLeft", "Align left", () => run("justifyLeft"))}
        {tool("alignCenter", "Center", () => run("justifyCenter"))}
        {tool("alignRight", "Align right", () => run("justifyRight"))}
        {tool("listOrdered", "Numbered list", () => run("insertOrderedList"))}
        {tool("list", "Bulleted list", () => run("insertUnorderedList"))}
        {tool("link", "Insert link", () => (setUrl(""), setAsk(ask === "link" ? null : "link")), ask === "link")}
        {tool("image", "Insert image", () => (setUrl(""), setAsk(ask === "image" ? null : "image")), ask === "image")}
        {attachments && tool("paperclip", "Add a file as a link", () => pick("file"))}
        {tool("code", "HTML code", () => setSource(off ? null : latest.current), off)}
        {tool("eraser", "Clear formatting", () => run("removeFormat"))}
      </div>
      <input ref={files} type="file" hidden onChange={(e) => (e.target.files?.[0] && void upload(e.target.files[0]), (e.target.value = ""))} />
    </div>
  );
}

const toolCls = "grid h-8 w-8 place-items-center rounded-md text-fg/80 hover:bg-fg/[0.07] disabled:opacity-35";
const selectCls = "h-8 rounded-md bg-surface px-1 text-sm text-fg/80 outline-none hover:bg-fg/[0.05] disabled:opacity-35";

function Tool({ icon, label, onClick, disabled, pressed }: { icon: string; label: ReactNode & string; onClick: () => void; disabled?: boolean; pressed?: boolean }) {
  return (
    <button type="button" title={label} aria-label={label} aria-pressed={pressed} disabled={disabled} onMouseDown={(e) => e.preventDefault()} onClick={onClick} className={cn(toolCls, pressed && "bg-brand/15 text-brand-600")}>
      <I n={icon} className="h-4 w-4" />
    </button>
  );
}
