/**
 * Pictures of an e-mail signature, drawn in the browser. The text is part of the pictures: mail programs change the
 * colours of real text in dark mode, and Outlook shows no background picture. Each piece keeps its own link.
 * The sizes match signatureHtml() in api/_lib/mail-signature.js; the icons and the website are the same for everyone.
 */
export type SignaturePieces = { photo: string; name: string; phone: string; email: string; address: string };
export type SignaturePerson = { name: string; title: string; phone: string; email: string; address: string; photo: string };

const ART = "/media/brand/signature";
const SCALE = 3;
const WIDTH = 300;
const HEIGHT = 105;
const PIECES: Record<keyof SignaturePieces, [number, number, number, number]> = {
  photo: [0, 0, 80, 105],
  name: [80, 0, 220, 44],
  phone: [80, 44, 86, 14],
  email: [166, 44, 134, 14],
  address: [80, 58, 220, 14],
};

async function picture(src: string) {
  if (!src) return null;
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.src = src;
  return img.decode().then(
    () => img,
    () => null,
  );
}

/** Writes on one line, smaller when the text is too long for the space. */
function line(g: CanvasRenderingContext2D, text: string, x: number, y: number, max: number, size: number, weight: number, spacing = 0) {
  for (let s = size; ; s -= 0.5) {
    g.font = `${weight} ${s}px "IBM Plex Sans", "IBM Plex Sans Arabic", Arial, sans-serif`;
    g.letterSpacing = `${spacing}px`;
    if (s <= 7 || g.measureText(text).width <= max) break;
  }
  g.fillText(text, x, y, max);
}

export async function signaturePieces(p: SignaturePerson): Promise<SignaturePieces> {
  const [art, photo] = await Promise.all([
    picture(`${ART}/banner.jpg`),
    picture(p.photo),
    // A font that does not load is replaced by Arial.
    ...[400, 500, 700].map((w) => document.fonts.load(`${w} 16px "IBM Plex Sans"`, p.name).catch(() => [])),
  ]) as [HTMLImageElement | null, HTMLImageElement | null];
  const face = photo ?? (await picture(`${ART}/mark.png`));

  const canvas = document.createElement("canvas");
  canvas.width = WIDTH * SCALE;
  canvas.height = HEIGHT * SCALE;
  const g = canvas.getContext("2d")!;
  g.scale(SCALE, SCALE);
  g.imageSmoothingQuality = "high";
  g.fillStyle = "#0a0a0b";
  g.fillRect(0, 0, WIDTH, HEIGHT);
  if (art) g.drawImage(art, 0, 0, WIDTH, HEIGHT);

  const [cx, cy, r] = [40, 39, 28];
  if (face) {
    g.save();
    g.beginPath();
    g.arc(cx, cy, r, 0, Math.PI * 2);
    g.clip();
    if (photo) {
      // The face is in the upper part of a portrait: a little closer.
      const side = Math.min(face.naturalWidth, face.naturalHeight) * (face.naturalHeight > face.naturalWidth * 1.2 ? 0.86 : 1);
      g.drawImage(face, (face.naturalWidth - side) / 2, (face.naturalHeight - side) * 0.12, side, side, cx - r, cy - r, r * 2, r * 2);
    } else {
      g.drawImage(face, cx - r, cy - r, r * 2, r * 2);
    }
    g.restore();
  }

  g.fillStyle = "#fff";
  line(g, p.name.toUpperCase(), 80, 22, 208, 14, 700, 0.3);
  line(g, p.title, 80, 34, 208, 9.5, 500, 0.1);
  // Like the line above the icons, which is part of their pictures.
  g.fillStyle = "rgba(255, 255, 255, 0.35)";
  g.fillRect(80, 41, 206, 0.75);
  g.fillStyle = "#fff";
  // Phone and e-mail on one line. Without a phone number, the e-mail starts at the left.
  const phone = p.phone.replace(/\(0\)\s*/, "");
  const left = phone ? 172 : 80;
  if (phone) line(g, phone, 80, 54.5, 84, 9.5, 500);
  line(g, p.email, left, 54.5, 288 - left, 9.5, 500);
  line(g, p.address, 80, 67.5, 208, 9, 400);

  const cut = ([left, top, w, h]: [number, number, number, number]) => {
    const c = document.createElement("canvas");
    c.width = w * SCALE;
    c.height = h * SCALE;
    c.getContext("2d")!.drawImage(canvas, left * SCALE, top * SCALE, c.width, c.height, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.92);
  };
  return { photo: cut(PIECES.photo), name: cut(PIECES.name), phone: cut(PIECES.phone), email: cut(PIECES.email), address: cut(PIECES.address) };
}
