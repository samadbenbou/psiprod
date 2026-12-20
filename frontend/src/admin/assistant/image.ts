/**
 * Photos are downscaled in the browser before they are sent: at most 1600 px on the longest side, JPEG quality 0.85
 * (an ID card photo from a phone goes from several MB to a few hundred KB). The orientation of phone photos is applied.
 */

export type Shot = { blob: Blob; mime: "image/jpeg"; base64: string; url: string; width: number; height: number };

const MAX_SIDE = 1600;

async function decode(file: Blob): Promise<{ img: CanvasImageSource; w: number; h: number; close?: () => void }> {
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
    return { img: bmp, w: bmp.width, h: bmp.height, close: () => bmp.close() };
  } catch {
    // Older Safari: fall back to an <img>.
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      return { img, w: img.naturalWidth, h: img.naturalHeight };
    } finally {
      URL.revokeObjectURL(url);
    }
  }
}

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).replace(/^data:[^,]*,/, ""));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

/** Downscale an image file to a JPEG (≤ 1600 px, q 0.85). Throws "not_an_image" when the file cannot be read. */
export async function downscale(file: Blob, maxSide = MAX_SIDE, quality = 0.85): Promise<Shot> {
  let src;
  try {
    src = await decode(file);
  } catch {
    throw new Error("not_an_image");
  }
  const scale = Math.min(1, maxSide / Math.max(src.w, src.h));
  const width = Math.max(1, Math.round(src.w * scale));
  const height = Math.max(1, Math.round(src.h * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("not_an_image");
  ctx.fillStyle = "#fff"; // transparent PNGs → white, not black
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(src.img, 0, 0, width, height);
  src.close?.();
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", quality));
  if (!blob) throw new Error("not_an_image");
  return { blob, mime: "image/jpeg", base64: await blobToBase64(blob), url: URL.createObjectURL(blob), width, height };
}
