/** Photos remade in the browser, so that Instagram accepts them. */
import { ApiError } from "../lib/api";

/** A picture whole, in the middle of a frame of another shape, on a blurred copy of itself. */
function framed(g: CanvasRenderingContext2D, pic: ImageBitmap) {
  const { width: w, height: h } = g.canvas;
  // Shrunk to a few pixels then enlarged: canvas filters do not exist on Safari.
  const small = document.createElement("canvas");
  small.width = 32;
  small.height = Math.max(1, Math.round((32 * h) / w));
  const cover = Math.max(small.width / pic.width, small.height / pic.height);
  small.getContext("2d")!.drawImage(pic, (small.width - pic.width * cover) / 2, (small.height - pic.height * cover) / 2, pic.width * cover, pic.height * cover);
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = "high";
  g.drawImage(small, 0, 0, w, h);
  g.fillStyle = "rgba(0,0,0,.25)";
  g.fillRect(0, 0, w, h);
  const fit = Math.min(w / pic.width, h / pic.height);
  g.drawImage(pic, (w - pic.width * fit) / 2, (h - pic.height * fit) / 2, pic.width * fit, pic.height * fit);
}

const canvasOf = (width: number, height: number) => {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
};
const pictureOf = async (path: string) => {
  const res = await fetch(path);
  if (!res.ok) throw new Error("Network error during upload.");
  return createImageBitmap(await res.blob());
};
export type Made = { file: File; width: number; height: number };

/** The photo in the nearest shape between `min` and `max` (width / height), nothing cut off. */
export async function photoInFrame(path: string, [min, max]: [number, number]): Promise<Made> {
  const pic = await pictureOf(path);
  const shape = pic.width / pic.height;
  const width = shape < min ? Math.ceil(pic.height * min) : pic.width;
  const height = shape > max ? Math.ceil(pic.width / max) : pic.height;
  const scale = Math.min(1, 1440 / width);
  const canvas = canvasOf(Math.round(width * scale), Math.round(height * scale));
  framed(canvas.getContext("2d")!, pic);
  pic.close();
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.9));
  if (!blob) throw new ApiError(415, { error: "file_type_not_allowed" });
  return { file: new File([blob], "photo-instagram.jpg", { type: "image/jpeg" }), width: canvas.width, height: canvas.height };
}
