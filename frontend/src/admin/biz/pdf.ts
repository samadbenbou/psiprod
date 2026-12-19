/**
 * PDF export (html2canvas-pro + jsPDF, loaded on demand) and browser printing of a DocumentView, a contract or an HR document.
 * Page breaks are placed between table rows / blocks marked .doc-row and between the lines of paragraphs marked .doc-flow,
 * never through a line of text; never inside a .doc-keep block, nor just after a .doc-keep-next heading.
 */
import type { DocVariant } from "./DocumentView";

/** Options for multi-page documents (contracts): page margins and a footer line on every page (Arabic-safe). */
export type PdfOptions = {
  /** Top margin of continuation pages and bottom margin of every page, in mm (default 10 / 0). */
  margins?: { top: number; bottom: number };
  /** Footer texts of page `page` (1-based) out of `pages`; drawn on a canvas so Arabic is shaped correctly. */
  footer?: (page: number, pages: number) => { start?: string; end?: string };
  rtl?: boolean;
};

const A4_W = 210;
const A4_H = 297;

/** Wait for every <img> in the node to be loaded (logo, watermark, stamp). */
async function imagesReady(el: HTMLElement) {
  const imgs = Array.from(el.querySelectorAll("img"));
  await Promise.all(
    imgs.map((img) =>
      img.complete && img.naturalWidth > 0
        ? Promise.resolve()
        : new Promise<void>((r) => {
            img.addEventListener("load", () => r(), { once: true });
            img.addEventListener("error", () => r(), { once: true });
            setTimeout(r, 4000);
          }),
    ),
  );
  if ("fonts" in document) await (document as Document & { fonts: FontFaceSet }).fonts.ready.catch(() => undefined);
}

/**
 * html2canvas draws an SVG <img> that has only a viewBox (no width/height) at the 300×150 default and crops it.
 * Rasterize every SVG image at its rendered size first; the PNGs are swapped in on html2canvas' cloned DOM.
 */
async function rasterizeSvgs(el: HTMLElement, scale: number) {
  const out = new Map<string, string>();
  const imgs = Array.from(el.querySelectorAll("img")).filter((i) => /\.svg(\?|#|$)|^data:image\/svg/i.test(i.currentSrc || i.src));
  let n = 0;
  for (const img of imgs) {
    const r = img.getBoundingClientRect();
    if (!r.width || !r.height) continue;
    const src = await new Promise<HTMLImageElement | null>((res) => {
      const im = new Image();
      im.crossOrigin = "anonymous";
      im.onload = () => res(im);
      im.onerror = () => res(null);
      im.src = img.currentSrc || img.src;
    });
    if (!src) continue;
    const c = document.createElement("canvas");
    c.width = Math.ceil(r.width * scale);
    c.height = Math.ceil(r.height * scale);
    const ctx = c.getContext("2d");
    if (!ctx) continue;
    // Honour object-fit: contain (stamp) when the intrinsic ratio is known.
    let [dx, dy, dw, dh] = [0, 0, c.width, c.height];
    if (getComputedStyle(img).objectFit === "contain" && src.naturalWidth && src.naturalHeight) {
      const f = Math.min(c.width / src.naturalWidth, c.height / src.naturalHeight);
      dw = src.naturalWidth * f;
      dh = src.naturalHeight * f;
      dx = (c.width - dw) / 2;
      dy = (c.height - dh) / 2;
    }
    try {
      ctx.drawImage(src, dx, dy, dw, dh);
      const key = `svg${n++}`;
      out.set(key, c.toDataURL("image/png"));
      img.dataset.pdfKey = key;
    } catch {
      /* tainted canvas (cross-origin without CORS): keep the original image */
    }
  }
  return out;
}

/** A line of text as a PNG (canvas text is shaped by the browser: Arabic stays connected, unlike jsPDF fonts). */
function textImage(text: string, rtl: boolean) {
  const px = 7 * 4; // 7 pt rendered at 4× for print quality
  const c = document.createElement("canvas");
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  const font = `${px}px "IBM Plex Sans", "IBM Plex Sans Arabic", Arial, sans-serif`;
  ctx.font = font;
  const w = Math.ceil(ctx.measureText(text).width) + 8;
  c.width = w;
  c.height = Math.ceil(px * 1.5);
  ctx.font = font;
  ctx.fillStyle = "#8c8c8c";
  ctx.textBaseline = "middle";
  ctx.direction = rtl ? "rtl" : "ltr";
  ctx.textAlign = rtl ? "right" : "left";
  ctx.fillText(text, rtl ? w - 4 : 4, c.height / 2);
  // 7 pt ≈ 2.47 mm: keep the canvas aspect ratio.
  const hMm = (c.height / px) * 2.47;
  return { url: c.toDataURL("image/png"), w: (w / c.height) * hMm, h: hMm };
}

/** Bottoms (px, relative to `top`) of every line of the .doc-flow paragraphs: safe break points inside long text. */
function lineBottoms(el: HTMLElement, top: number) {
  const out: number[] = [];
  el.querySelectorAll<HTMLElement>(".doc-flow").forEach((p) => {
    const range = document.createRange();
    range.selectNodeContents(p);
    const rects = Array.from(range.getClientRects()).filter((r) => r.height > 0);
    rects.sort((a, b) => a.top - b.top);
    for (let i = 0; i < rects.length; i++) {
      const next = rects.slice(i + 1).find((r) => r.top >= rects[i].bottom - 1);
      // halfway to the next line (or just under the last one)
      out.push(((next ? (rects[i].bottom + next.top) / 2 : rects[i].bottom + 1) - top));
    }
  });
  return out;
}

export async function renderPdf(el: HTMLElement, variant: DocVariant = "a4", opts: PdfOptions = {}): Promise<Blob> {
  await imagesReady(el);
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import("html2canvas-pro"), import("jspdf")]);
  const scale = 2;
  const svgs = await rasterizeSvgs(el, scale);
  const canvas = await html2canvas(el, {
    scale,
    backgroundColor: "#ffffff",
    useCORS: true,
    logging: false,
    scrollX: 0,
    scrollY: 0,
    windowWidth: el.scrollWidth + 40,
    onclone: (doc) => {
      doc.querySelectorAll<HTMLImageElement>("img[data-pdf-key]").forEach((img) => {
        const png = svgs.get(img.dataset.pdfKey || "");
        if (png) img.src = png;
      });
    },
  });
  el.querySelectorAll<HTMLImageElement>("img[data-pdf-key]").forEach((img) => delete img.dataset.pdfKey);
  const cssW = el.offsetWidth;
  const pxPerMm = canvas.width / (variant === "ticket" ? 80 : A4_W);

  if (variant === "ticket") {
    const hMm = canvas.height / pxPerMm;
    const pdf = new jsPDF({ unit: "mm", format: [80, Math.max(80, hMm)], orientation: "portrait", compress: true });
    pdf.addImage(canvas.toDataURL("image/jpeg", 0.92), "JPEG", 0, 0, 80, hMm);
    return pdf.output("blob");
  }

  const pdf = new jsPDF({ unit: "mm", format: "a4", orientation: "portrait", compress: true });
  const pageH = Math.floor(A4_H * pxPerMm);
  // Up to 10 % taller than A4 (a few extra total rows): shrink onto one page rather than spill the footer alone.
  if (canvas.height <= pageH * (opts.margins ? 1 : 1.1)) {
    const f = Math.min(1, pageH / canvas.height);
    const w = A4_W * f;
    pdf.addImage(canvas.toDataURL("image/jpeg", 0.92), "JPEG", (A4_W - w) / 2, 0, w, (canvas.height / pxPerMm) * f);
    return pdf.output("blob");
  }
  // Safe break points (canvas px): bottoms of rows/blocks and of the lines of long paragraphs.
  const top = el.getBoundingClientRect().top;
  const k = canvas.width / cssW;
  const rel = (n: Element) => n.getBoundingClientRect();
  // Never break inside a .doc-keep block (signatures…) nor right under a .doc-keep-next heading.
  const zones = [
    ...Array.from(el.querySelectorAll<HTMLElement>(".doc-keep")).map((n) => [rel(n).top - top, rel(n).bottom - top]),
    ...Array.from(el.querySelectorAll<HTMLElement>(".doc-keep-next")).map((n) => [rel(n).top - top, rel(n).bottom - top + parseFloat(getComputedStyle(n).fontSize) * 3]),
  ]
    .filter(([a, b]) => (b - a) * k < pageH * 0.6)
    .map(([a, b]) => [Math.round(a * k), Math.round(b * k)]);
  const breaks = [...Array.from(el.querySelectorAll<HTMLElement>(".doc-row, tr")).map((n) => rel(n).bottom - top), ...lineBottoms(el, top)]
    .map((v) => Math.round(v * k))
    .filter((v) => v > 0 && !zones.some(([a, b]) => v > a + 2 && v < b - 2))
    .sort((a, b) => a - b);
  const margin = Math.round((opts.margins?.top ?? 10) * pxPerMm); // continuation pages start 10 mm down
  const bottom = Math.round((opts.margins?.bottom ?? 0) * pxPerMm);
  let y = 0;
  let page = 0;
  while (y < canvas.height - 2) {
    const avail = (page === 0 ? pageH : pageH - margin) - bottom;
    // A full-height page is 297 mm: canvas rounding must not spill a sliver onto a blank extra page.
    const tolerance = Math.round(4 * pxPerMm);
    let end = canvas.height - y <= avail + tolerance ? canvas.height : Math.min(canvas.height, y + avail);
    if (end < canvas.height) {
      const candidates = breaks.filter((b) => b > y + avail * 0.4 && b <= end);
      if (candidates.length) end = candidates[candidates.length - 1];
    }
    const slice = document.createElement("canvas");
    slice.width = canvas.width;
    slice.height = end - y;
    const ctx = slice.getContext("2d");
    if (!ctx) break;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, slice.width, slice.height);
    ctx.drawImage(canvas, 0, y, canvas.width, end - y, 0, 0, canvas.width, end - y);
    if (page > 0) pdf.addPage();
    const offset = page === 0 ? 0 : opts.margins?.top ?? 10;
    pdf.addImage(slice.toDataURL("image/jpeg", 0.92), "JPEG", 0, offset, A4_W, Math.min((end - y) / pxPerMm, A4_H - offset));
    y = end;
    page++;
  }
  const n = pdf.getNumberOfPages();
  if (opts.footer) {
    for (let i = 1; i <= n; i++) {
      pdf.setPage(i);
      const f = opts.footer(i, n);
      const [left, right] = opts.rtl ? [f.end, f.start] : [f.start, f.end];
      const yMm = A4_H - 7;
      if (left) {
        const img = textImage(left, !!opts.rtl);
        if (img) pdf.addImage(img.url, "PNG", 13, yMm - img.h / 2, img.w, img.h);
      }
      if (right) {
        const img = textImage(right, !!opts.rtl);
        if (img) pdf.addImage(img.url, "PNG", A4_W - 13 - img.w, yMm - img.h / 2, img.w, img.h);
      }
    }
    return pdf.output("blob");
  }
  if (n > 1) {
    pdf.setFontSize(7);
    pdf.setTextColor(140);
    for (let i = 1; i <= n; i++) {
      pdf.setPage(i);
      pdf.text(`Page ${i} / ${n}`, A4_W - 12, A4_H - 5, { align: "right" });
    }
  }
  return pdf.output("blob");
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export async function blobToBase64(blob: Blob): Promise<string> {
  const buf = new Uint8Array(await blob.arrayBuffer());
  let s = "";
  for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return btoa(s);
}

/** Print the #psi-print stage only (vector, selectable text). `css` replaces the default @page rule (multi-page contracts). */
export async function printStage(variant: DocVariant = "a4", css?: string) {
  const stage = document.getElementById("psi-print");
  if (stage) await imagesReady(stage);
  const style = document.createElement("style");
  style.textContent = css || `@page { size: ${variant === "ticket" ? "80mm auto" : "A4"}; margin: 0; }`;
  document.head.appendChild(style);
  document.body.classList.add("psi-printing");
  const done = () => {
    document.body.classList.remove("psi-printing");
    style.remove();
    window.removeEventListener("afterprint", done);
  };
  window.addEventListener("afterprint", done);
  await new Promise((r) => setTimeout(r, 60));
  window.print();
  // Safari does not always fire afterprint.
  setTimeout(done, 1500);
}

export const pdfName = (number: string, party?: string | null) => `${number}${party ? `_${party}` : ""}`.replace(/[^\p{L}\p{N}._-]+/gu, "_").slice(0, 90) + ".pdf";
