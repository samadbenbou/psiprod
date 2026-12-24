/**
 * Pictures of an e-mail signature, drawn in the browser. The text is part of the pictures: mail programs change the
 * colours of real text in dark mode, and Outlook shows no background picture. Each piece keeps its own link.
 * The sizes match signatureHtml() in api/_lib/mail-signature.js; the icons and the website are the same for everyone.
 */
export type SignaturePieces = { photo: string; name: string; phone: string; email: string };
export type SignaturePerson = { name: string; title: string; phone: string; email: string; photo: string };

const ART = "/media/brand/signature";
const SCALE = 3;
const WIDTH = 320;
const HEIGHT = 140;
const PIECES: Record<keyof SignaturePieces, [number, number, number, number]> = {
  photo: [0, 0, 104, 96],
  name: [104, 0, 216, 68],
  phone: [0, 96, 140, 44],
  email: [140, 96, 180, 44],
};

const PHONE = "M6.6 10.8a15.2 15.2 0 0 0 6.6 6.6l2.2-2.2c.3-.3.7-.4 1-.2 1.1.4 2.3.6 3.6.6.6 0 1 .4 1 1V20c0 .6-.4 1-1 1A17 17 0 0 1 3 4c0-.6.4-1 1-1h3.5c.6 0 1 .4 1 1 0 1.3.2 2.5.6 3.6.1.3 0 .7-.2 1l-2.3 2.2Z";
const MAIL = "M4 4h16a2 2 0 0 1 2 2v.6l-10 6.2L2 6.6V6a2 2 0 0 1 2-2Zm18 4.9V18a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8.9l10 6.2 10-6.2Z";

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
    if (s <= 8 || g.measureText(text).width <= max) break;
  }
  g.fillText(text, x, y, max);
}

export async function signaturePieces(p: SignaturePerson): Promise<SignaturePieces> {
  const [art, photo] = await Promise.all([
    picture(`${ART}/banner.jpg`),
    picture(p.photo),
    // A font that does not load is replaced by Arial.
    ...[500, 700].map((w) => document.fonts.load(`${w} 16px "IBM Plex Sans"`, p.name).catch(() => [])),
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

  const [cx, cy, r] = [54, 54, 38];
  if (face) {
    g.save();
    g.beginPath();
    g.arc(cx, cy, r, 0, Math.PI * 2);
    g.clip();
    if (photo) {
      // The face is in the upper part of a portrait: a little closer.
      const side = Math.min(face.naturalWidth, face.naturalHeight) * (face.naturalHeight > face.naturalWidth * 1.2 ? 0.85 : 1);
      g.drawImage(face, (face.naturalWidth - side) / 2, (face.naturalHeight - side) * 0.12, side, side, cx - r, cy - r, r * 2, r * 2);
    } else {
      // The mark is red like the background: on a black disc.
      g.fillStyle = "#0a0a0b";
      g.fillRect(cx - r, cy - r, r * 2, r * 2);
      g.drawImage(face, cx - 33, cy - 33, 66, 66);
    }
    g.restore();
  }

  g.fillStyle = "#fff";
  line(g, p.name.toUpperCase(), 106, 38, 200, 20, 700, 0.3);
  line(g, p.title, 106, 56, 200, 12.5, 500, 0.2);

  // Phone and e-mail on one line. Without a phone number, the e-mail starts at the left.
  const symbol = (d: string, x: number) => {
    g.save();
    g.translate(x, 108.5);
    g.scale(0.55, 0.55);
    g.fill(new Path2D(d));
    g.restore();
  };
  const phone = p.phone.replace(/\(0\)\s*/, "");
  const left = phone ? 148 : 16;
  if (phone) {
    symbol(PHONE, 16);
    line(g, phone, 34, 119, 104, 12.5, 500);
  }
  symbol(MAIL, left);
  line(g, p.email, left + 18, 119, 304 - left - 18, 12.5, 500);

  const cut = ([left, top, w, h]: [number, number, number, number]) => {
    const c = document.createElement("canvas");
    c.width = w * SCALE;
    c.height = h * SCALE;
    c.getContext("2d")!.drawImage(canvas, left * SCALE, top * SCALE, c.width, c.height, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.92);
  };
  return { photo: cut(PIECES.photo), name: cut(PIECES.name), phone: cut(PIECES.phone), email: cut(PIECES.email) };
}
