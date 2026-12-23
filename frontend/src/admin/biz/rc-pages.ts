/** RC documents to JPEG pages for the AI: photos are downscaled, PDF pages are drawn with PDF.js (loaded on demand). */
import { downscale, type Shot } from "../assistant/image";

/** Same limit as api/_lib/client-cards.js. */
export const MAX_PAGES = 3;
/** An A4 page has smaller print than an ID card. */
const SIDE = 1800;
const QUALITY = 0.8;

/** Pages of one file, at most `room`. `more` = the PDF has other pages, which are left out. */
export async function pagesOf(file: File, room: number): Promise<{ shots: Shot[]; more: boolean }> {
  if (file.type !== "application/pdf" && !/\.pdf$/i.test(file.name)) return { shots: [await downscale(file, SIDE, QUALITY)], more: false };
  const [pdfjs, worker] = await Promise.all([import("pdfjs-dist/legacy/build/pdf.mjs"), import("pdfjs-dist/legacy/build/pdf.worker.min.mjs?url")]);
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false });
  try {
    const pdf = await task.promise;
    const shots: Shot[] = [];
    for (let i = 1; i <= Math.min(pdf.numPages, room); i++) {
      const page = await pdf.getPage(i);
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: SIDE / Math.max(base.width, base.height) });
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      const canvasContext = canvas.getContext("2d");
      if (!canvasContext) throw new Error("not_an_image");
      await page.render({ canvasContext, viewport, background: "#fff" }).promise;
      const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.9));
      if (!blob) throw new Error("not_an_image");
      shots.push(await downscale(blob, SIDE, QUALITY));
    }
    return { shots, more: pdf.numPages > room };
  } finally {
    void task.destroy();
  }
}
