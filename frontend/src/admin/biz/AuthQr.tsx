/**
 * Authenticity QR printed on issued documents (quotes, invoices, credit notes, delivery notes, contracts, HR documents).
 * The QR encodes the absolute URL of /v/<token>: a page served by our server from our database (api/_lib/verify.js)
 * that confirms the document and shows its key data and fingerprint, so a reader can spot a forged or altered copy.
 * Colours are fixed (printed paper is always white) and the caption follows the paper language, never the admin UI.
 */
import { useMemo, type CSSProperties } from "react";
import { qrSvgPath } from "../qr";
import type { BizSettings, DocVerify, VerifyDocKind } from "./types";

type PaperLang = "fr" | "en" | "ar";

const CAPTION: Record<PaperLang, { title: string; scan: string; fp: string }> = {
  fr: { title: "Vérifiez l’authenticité de ce document", scan: "Scannez ce QR code ou rendez-vous sur", fp: "Empreinte" },
  en: { title: "Check that this document is authentic", scan: "Scan this QR code or go to", fp: "Fingerprint" },
  ar: { title: "تحقق من صحة هذه الوثيقة", scan: "امسح رمز QR أو تفضل بزيارة", fp: "البصمة" },
};

export const VERIFY_DEFAULT_TYPES: VerifyDocKind[] = ["quote", "invoice", "credit", "delivery", "contract", "hr"];

/** Absolute verification URL: the site origin (admin and /doc/<token> pages are served by the site itself) + /v/<token>. */
export function verifyUrl(path: string) {
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  return `${origin}${path}`;
}

/** Is the QR printed on this kind of document (settings) and does the document have an active token? */
export function showsAuthQr(print: Partial<BizSettings["print"]> | undefined, kind: VerifyDocKind, verify: DocVerify | null | undefined): verify is DocVerify & { path: string } {
  if (!verify || verify.state !== "active" || !verify.path) return false;
  if (print?.verify_qr === false) return false;
  return (print?.verify_types ?? VERIFY_DEFAULT_TYPES).includes(kind);
}

/**
 * The QR alone, as crisp vector squares (prints sharp). `module` sets the size from the module count instead of `size`:
 * 2.5 CSS px per module = exactly 5 px in the PDF (html2canvas renders at scale 2), so every module keeps the same width.
 */
export function QrSvg({ text, size, module, quiet = 1, color = "#000", className, style }: { text: string; size?: string | number; module?: number; quiet?: number; color?: string; className?: string; style?: CSSProperties }) {
  const qr = useMemo(() => {
    try {
      return qrSvgPath(text, quiet);
    } catch {
      return null;
    }
  }, [text, quiet]);
  if (!qr) return null;
  const px = module ? qr.size * module : size;
  return (
    <svg
      viewBox={`0 0 ${qr.size} ${qr.size}`}
      width={px}
      height={px}
      shapeRendering="crispEdges"
      role="img"
      aria-label={text}
      className={className}
      style={{ display: "block", flexShrink: 0, ...style }}
    >
      <rect width={qr.size} height={qr.size} fill="#fff" />
      <path d={qr.d} fill={color} />
    </svg>
  );
}

/**
 * Block printed at the bottom of the A4 paper: QR (≈ 23 mm) + "check this document" caption, the URL to type and the
 * fingerprint also shown on the verification page. `position` is the physical side of the page (settings).
 */
export function PaperAuthQr({ verify, lang = "fr", position = "left", style }: { verify: DocVerify & { path: string }; lang?: PaperLang; position?: "left" | "right"; style?: CSSProperties }) {
  const url = verifyUrl(verify.path);
  const c = CAPTION[lang] || CAPTION.fr;
  const right = position === "right";
  const rtl = lang === "ar";
  const text = (
    <div dir={rtl ? "rtl" : "ltr"} style={{ minWidth: 0, maxWidth: "88mm", textAlign: right ? "right" : "left", fontSize: rtl ? "8pt" : "7.4pt", lineHeight: 1.45, color: "#55555c" }}>
      <div style={{ color: "#111114", fontWeight: 700, fontSize: rtl ? "8.6pt" : "8pt", marginBottom: 1 }}>{c.title}</div>
      <div>{c.scan}</div>
      <div dir="ltr" style={{ fontFamily: 'ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace', fontSize: "7.4pt", color: "#111114", fontWeight: 600, wordBreak: "break-all", textAlign: right ? "right" : "left" }}>
        {url.replace(/^https?:\/\//, "")}
      </div>
      {verify.fingerprint && (
        <div style={{ marginTop: 2 }}>
          {c.fp}
          {lang === "fr" ? " : " : ": "}
          <span dir="ltr" style={{ fontFamily: 'ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace', fontWeight: 700, color: "#111114", letterSpacing: "0.04em", unicodeBidi: "isolate" }}>
            {verify.fingerprint}
          </span>
        </div>
      )}
    </div>
  );
  return (
    <div className="doc-row doc-auth-qr" dir="ltr" style={{ position: "relative", display: "flex", justifyContent: right ? "flex-end" : "flex-start", ...style }}>
      <div style={{ display: "flex", alignItems: "center", gap: "3.5mm", padding: "2mm 3mm 2mm 2mm", border: "1px solid #e6e6ea", borderRadius: 8, background: "#fff", ...(right ? { padding: "2mm 2mm 2mm 3mm" } : {}) }}>
        {right && text}
        <QrSvg text={url} module={2.5} />
        {!right && text}
      </div>
    </div>
  );
}

/** Compact version for the 80 mm ticket. */
export function TicketAuthQr({ verify }: { verify: DocVerify & { path: string } }) {
  const url = verifyUrl(verify.path);
  return (
    <div style={{ textAlign: "center", marginTop: 6 }}>
      <QrSvg text={url} module={2.5} style={{ margin: "0 auto" }} />
      <div style={{ marginTop: 3, fontSize: "7.4pt" }}>{CAPTION.fr.title}</div>
      <div style={{ fontSize: "7pt", wordBreak: "break-all" }}>{url.replace(/^https?:\/\//, "")}</div>
      {verify.fingerprint && <div style={{ fontSize: "7.4pt", fontWeight: 700 }}>{verify.fingerprint}</div>}
    </div>
  );
}
