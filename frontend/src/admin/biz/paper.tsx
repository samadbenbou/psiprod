/**
 * Building blocks of the printed A4 paper shared by contracts and HR documents, with the same look as DocumentView
 * (logo, company block, legal footer, stamp). Colours are fixed: printed paper is always white, whatever the admin theme.
 * Arabic documents are laid out right to left (dir="rtl" on the paper, logical CSS properties everywhere).
 */
import { Fragment, useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { legalLine } from "./DocumentView";
import { isRtl, type DocLang } from "./doc-i18n";
import type { BizSettings } from "./types";

export const INK = "#111114";
export const MUTED = "#6b6b73";
export const LINE = "#e6e6ea";

export type PaperBiz = Pick<BizSettings, "company" | "legal" | "bank" | "branding" | "print" | "footer">;

export const paperFont = (lang: DocLang) =>
  lang === "ar" ? '"IBM Plex Sans Arabic", "IBM Plex Sans", ui-sans-serif, system-ui, sans-serif' : '"IBM Plex Sans", "IBM Plex Sans Arabic", ui-sans-serif, system-ui, sans-serif';

/** Root style of an A4 sheet. */
export function paperStyle(lang: DocLang, extra?: CSSProperties): CSSProperties {
  return {
    position: "relative",
    width: "210mm",
    minHeight: "297mm",
    padding: "13mm 13mm 10mm",
    background: "#fff",
    color: INK,
    fontFamily: paperFont(lang),
    fontSize: lang === "ar" ? "10pt" : "9.6pt",
    lineHeight: lang === "ar" ? 1.7 : 1.5,
    display: "flex",
    flexDirection: "column",
    boxSizing: "border-box",
    textAlign: "start",
    ...extra,
  };
}

/** Logo + company block on one side, `aside` (title, number, date…) on the other. */
export function Letterhead({ biz, aside, lang }: { biz: PaperBiz; aside?: ReactNode; lang: DocLang }) {
  const br = biz.branding;
  const c = biz.company;
  return (
    <div style={{ position: "relative", display: "flex", justifyContent: "space-between", gap: "10mm", alignItems: "flex-start" }}>
      <div style={{ minWidth: 0, flex: 1 }}>
        {br.logo ? (
          <img src={br.logo} alt={c.name} crossOrigin="anonymous" style={{ width: br.logo_width, maxWidth: "80mm", height: "auto", display: "block", marginBottom: 10 }} />
        ) : (
          <div style={{ fontSize: "16pt", fontWeight: 800, color: br.primary, marginBottom: 6 }}>{c.name}</div>
        )}
        <div dir="ltr" style={{ color: MUTED, fontSize: "8.4pt", lineHeight: 1.5, textAlign: isRtl(lang) ? "right" : "left", fontFamily: paperFont("fr") }}>
          <div style={{ color: INK, fontWeight: 700, fontSize: "9.4pt" }}>{c.name}</div>
          {c.tagline && <div>{c.tagline}</div>}
          <div>{[c.address, [c.zip, c.city].filter(Boolean).join(" "), c.country].filter(Boolean).join(", ")}</div>
          <div>{[c.phone, c.phone2].filter(Boolean).join("  ·  ")}</div>
          <div>{[c.email, c.website].filter(Boolean).join("  ·  ")}</div>
        </div>
      </div>
      {aside && <div style={{ textAlign: "end", flexShrink: 0 }}>{aside}</div>}
    </div>
  );
}

/** Footer text + legal identifiers, at the bottom of the (last) page. */
export function PaperFooter({ biz }: { biz: PaperBiz }) {
  const c = biz.company;
  return (
    <div className="doc-keep" style={{ position: "relative", marginTop: "auto", paddingTop: "6mm" }}>
      {biz.footer.text && <div style={{ textAlign: "center", fontSize: "8.2pt", color: "#3a3a40", marginBottom: 6, whiteSpace: "pre-line" }}>{biz.footer.text}</div>}
      <div dir="ltr" style={{ borderTop: `1px solid ${LINE}`, paddingTop: 6, textAlign: "center", fontSize: "7.4pt", color: MUTED, lineHeight: 1.55, fontFamily: paperFont("fr") }}>
        {biz.print.show_legal && <div>{legalLine(biz)}</div>}
        <div>{[c.address, c.city, c.phone, c.email, c.website].filter(Boolean).join("  ·  ")}</div>
      </div>
    </div>
  );
}

/** Small uppercase caption (section titles, box labels). */
export function Caption({ children, style, rtl }: { children: ReactNode; style?: CSSProperties; rtl?: boolean }) {
  // Arabic letters must stay connected: no tracking in RTL.
  return <div style={{ fontSize: rtl ? "8.4pt" : "7.6pt", fontWeight: 700, textTransform: "uppercase", letterSpacing: rtl ? 0 : "0.06em", color: MUTED, ...style }}>{children}</div>;
}

/** "Cachet et signature" box with the company stamp from the settings. */
export function StampBox({ biz, height = "30mm", showStamp = true }: { biz: PaperBiz; height?: string; showStamp?: boolean }) {
  const br = biz.branding;
  return (
    <div style={{ height, display: "flex", alignItems: "center", justifyContent: "center", marginTop: 4 }}>
      {showStamp && br.stamp && <img src={br.stamp} alt="" crossOrigin="anonymous" style={{ width: br.stamp_width, maxWidth: "100%", maxHeight: height, objectFit: "contain" }} />}
    </div>
  );
}

/**
 * Turns the FSI…PDI isolates added by iso() into <bdi> elements. Browsers lay out both the same way, but the PDF
 * renderer (html2canvas) draws text word by word with the direction of the parent element: control characters
 * left inside a text node mirror brackets, swap number groups and break Arabic letter joining in the PDF.
 */
function bidiNodes(text: string, key = "b"): ReactNode[] {
  const out: ReactNode[] = [];
  let buf = "";
  let i = 0;
  let n = 0;
  while (i < text.length) {
    const ch = text[i];
    if (ch === "\u2068") {
      let depth = 1;
      let j = i + 1;
      while (j < text.length && depth) {
        if (text[j] === "\u2068") depth++;
        else if (text[j] === "\u2069") depth--;
        j++;
      }
      if (buf) out.push(buf);
      buf = "";
      const k = `${key}${n++}`;
      out.push(<bdi key={k}>{bidiNodes(text.slice(i + 1, depth ? j : j - 1), `${k}-`)}</bdi>);
      i = j;
    } else {
      if (ch !== "\u2069") buf += ch;
      i++;
    }
  }
  if (buf) out.push(buf);
  return out;
}

/** Plain text with iso() isolates rendered as <bdi>. */
export function Bidi({ text }: { text: string }) {
  return <>{bidiNodes(text)}</>;
}

/** Text with **bold** segments and iso() isolates (HR templates). */
export function Rich({ text }: { text: string }) {
  const out: ReactNode[] = [];
  text.split(/(\*\*[^*]+\*\*)/g).forEach((p, i) => {
    if (!p) return;
    out.push(p.startsWith("**") && p.endsWith("**") ? <strong key={i}>{bidiNodes(p.slice(2, -2))}</strong> : <Fragment key={i}>{bidiNodes(p)}</Fragment>);
  });
  return <>{out}</>;
}

/**
 * Off-screen, unscaled copy of a paper used for PDF export and printing (like PrintStage in DocumentView):
 * put the ref on the paper itself. Lives in <body> as #psi-print; styles.css shows only this node while printing.
 */
export function PaperStage({ children }: { children: ReactNode }) {
  const [host, setHost] = useState<HTMLElement | null>(null);
  useEffect(() => {
    const el = document.createElement("div");
    el.id = "psi-print";
    el.setAttribute("aria-hidden", "true");
    document.body.appendChild(el);
    setHost(el);
    return () => el.remove();
  }, []);
  return host ? createPortal(children, host) : null;
}
