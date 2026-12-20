/**
 * Exports of a styled QR code: SVG (vector), PNG (canvas at the chosen size) and PDF (exact print size, 600 dpi).
 * The logo is embedded as a data: URL so the files are self-contained (an SVG drawn on a canvas cannot load
 * external images).
 */
import { downloadBlob } from "../biz/pdf";
import { renderQrSvg, type QrStyle } from "./render";

const logoCache = new Map<string, string>();

function blobToDataUrl(b: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(b);
  });
}

/** Logo as a data: URL (fetched once). Falls back to drawing the image on a canvas; "" when it cannot be read. */
export async function inlineLogo(href: string): Promise<string> {
  if (!href || href.startsWith("data:")) return href;
  const cached = logoCache.get(href);
  if (cached) return cached;
  let out = "";
  try {
    const res = await fetch(href, { mode: "cors", credentials: "same-origin" });
    if (res.ok) {
      const blob = await res.blob();
      if (/^image\//.test(blob.type) || /\.svg(\?|$)/i.test(href)) out = await blobToDataUrl(blob.type ? blob : new Blob([blob], { type: "image/svg+xml" }));
    }
  } catch {
    /* try the canvas route */
  }
  if (!out) {
    out = await new Promise<string>((resolve) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => {
        try {
          const c = document.createElement("canvas");
          c.width = img.naturalWidth || 512;
          c.height = img.naturalHeight || 512;
          c.getContext("2d")?.drawImage(img, 0, 0);
          resolve(c.toDataURL("image/png"));
        } catch {
          resolve("");
        }
      };
      img.onerror = () => resolve("");
      img.src = href;
    });
  }
  if (out) logoCache.set(href, out);
  return out;
}

/** Self-contained SVG markup with pixel width / height. Throws "logo" when the logo cannot be embedded. */
export async function exportSvg(text: string, style: QrStyle, px = style.size) {
  const logo = style.logo ? await inlineLogo(style.logo) : "";
  if (style.logo && !logo) throw new Error("logo");
  const r = renderQrSvg(text, style, { idPrefix: "x", logoHref: logo || undefined });
  const h = Math.round((px * r.height) / r.width);
  const svg = renderQrSvg(text, style, { idPrefix: "x", logoHref: logo || undefined, width: px, height: h }).svg;
  return { svg, width: px, height: h };
}

/** PNG (or JPEG) blob of the code at `px` pixels wide. */
export async function exportPng(text: string, style: QrStyle, px = style.size, type: "image/png" | "image/jpeg" = "image/png"): Promise<Blob> {
  const { svg, width, height } = await exportSvg(text, style, px);
  const img = new Image();
  img.decoding = "async";
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await img.decode();
  const c = document.createElement("canvas");
  c.width = width;
  c.height = height;
  const ctx = c.getContext("2d");
  if (!ctx) throw new Error("canvas");
  if (type === "image/jpeg") {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
  }
  ctx.imageSmoothingEnabled = style.dots !== "square";
  ctx.drawImage(img, 0, 0, width, height);
  return new Promise((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error("png"))), type, 0.95));
}

export const fileBase = (name: string) => (name || "qr-code").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 60).toLowerCase() || "qr-code";

export async function downloadSvg(name: string, text: string, style: QrStyle) {
  const { svg } = await exportSvg(text, style);
  downloadBlob(new Blob([`<?xml version="1.0" encoding="UTF-8"?>\n${svg}`], { type: "image/svg+xml" }), `${fileBase(name)}.svg`);
}

export async function downloadPng(name: string, text: string, style: QrStyle, px = style.size) {
  downloadBlob(await exportPng(text, style, px), `${fileBase(name)}-${px}px.png`);
}

/** Print-ready PDF: one page of exactly `widthCm` (height follows the frame), the code drawn at 600 dpi. */
export async function downloadPdf(name: string, text: string, style: QrStyle, widthCm: number) {
  const r = renderQrSvg(text, style);
  const wMm = widthCm * 10;
  const hMm = (wMm * r.height) / r.width;
  const px = Math.min(4096, Math.max(600, Math.round((widthCm / 2.54) * 600)));
  const png = await exportPng(text, style, px);
  const { jsPDF } = await import("jspdf");
  const pdf = new jsPDF({ unit: "mm", format: [wMm, hMm], orientation: wMm > hMm ? "landscape" : "portrait", compress: true });
  const url = await blobToDataUrl(png);
  pdf.addImage(url, "PNG", 0, 0, wMm, hMm, undefined, "FAST");
  pdf.setProperties({ title: name, creator: "PSIPROD QR studio" });
  downloadBlob(pdf.output("blob"), `${fileBase(name)}-${String(widthCm).replace(".", ",")}cm.pdf`);
}

/** Centimetres of a pixel width printed at `dpi`. */
export const pxToCm = (px: number, dpi = 300) => Math.round(((px / dpi) * 2.54) * 10) / 10;
export const cmToPx = (cm: number, dpi = 300) => Math.round((cm / 2.54) * dpi);

/** Smallest recommended print width (cm): modules of at least 0.5 mm, never below 2 cm. */
export const minPrintCm = (modulesWithMargin: number) => Math.max(2, Math.ceil(modulesWithMargin * 0.05 * 10) / 10);
