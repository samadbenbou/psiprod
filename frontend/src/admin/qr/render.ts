/**
 * Styled QR code renderer (SVG markup string). One renderer for the live preview, the exports
 * (SVG / PNG / PDF / print) and the team badges, so what is previewed is exactly what is printed.
 *
 * Geometry is expressed in module units: the code occupies [margin, margin + n] in both axes,
 * the frame (caption) adds space around it. Finder patterns ("eyes") are drawn separately so they
 * can have their own shape and colour; every other dark module uses the dot style.
 */
import { QR_ROLE, alignmentPositions, isFinderModule, qrDamage, qrEncode, type QrCode, type QrEcc } from "../qr";

export type DotStyle = "square" | "rounded" | "dots" | "classy" | "diamond" | "vbars" | "hbars" | "fluid";
export type EyeFrameStyle = "square" | "rounded" | "circle" | "leaf";
export type EyeBallStyle = "square" | "rounded" | "circle" | "leaf" | "diamond";
export type FrameStyle = "none" | "box" | "bottom" | "top" | "pill" | "bubble";
export type GradientKind = "none" | "linear" | "radial";

export type QrStyle = {
  ecc: QrEcc;
  dots: DotStyle;
  /** Corner radius of "rounded" dots, 0–50 (% of a module). */
  dotRadius: number;
  /** Size of "dots" / "diamond" / bars, 60–100 (% of a module). */
  dotScale: number;
  eyeFrame: EyeFrameStyle;
  /** Corner radius of "rounded" eye frames, 0–50 (% of the eye). */
  eyeRadius: number;
  eyeBall: EyeBallStyle;
  fg: string;
  bg: string;
  transparent: boolean;
  gradient: GradientKind;
  fg2: string;
  angle: number;
  /** "" = same colour as the dots */
  eyeFrameColor: string;
  eyeBallColor: string;
  logo: string;
  /** Logo width, % of the code width (8–30). */
  logoSize: number;
  /** Modules cleared around the logo (0–3). */
  logoMargin: number;
  /** Background plate behind the logo. */
  logoPlate: boolean;
  /** Quiet zone, in modules (0–10). */
  margin: number;
  frame: FrameStyle;
  frameText: string;
  frameColor: string;
  frameTextColor: string;
  /** Export width in pixels. */
  size: number;
};

export const DEFAULT_STYLE: QrStyle = {
  ecc: "M",
  dots: "square",
  dotRadius: 50,
  dotScale: 90,
  eyeFrame: "square",
  eyeRadius: 30,
  eyeBall: "square",
  fg: "#0b0b0c",
  bg: "#ffffff",
  transparent: false,
  gradient: "none",
  fg2: "#ed2123",
  angle: 45,
  eyeFrameColor: "",
  eyeBallColor: "",
  logo: "",
  logoSize: 22,
  logoMargin: 1,
  logoPlate: true,
  margin: 4,
  frame: "none",
  frameText: "Scannez-moi",
  frameColor: "#0b0b0c",
  frameTextColor: "#ffffff",
  size: 1024,
};

/** Largest logo (% of the width) that keeps the code readable at each level. */
export const LOGO_MAX: Record<QrEcc, number> = { L: 12, M: 18, Q: 24, H: 30 };

/** Fill missing / invalid fields of a stored style with the defaults. */
export function normalizeStyle(s: unknown): QrStyle {
  const o = (s && typeof s === "object" ? s : {}) as Record<string, unknown>;
  const out: QrStyle = { ...DEFAULT_STYLE };
  for (const k of Object.keys(DEFAULT_STYLE) as (keyof QrStyle)[]) {
    const v = o[k];
    const d = DEFAULT_STYLE[k];
    if (typeof v === typeof d) (out as Record<string, unknown>)[k] = v;
  }
  const clamp = (v: number, a: number, b: number) => (Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : a);
  out.dotRadius = clamp(out.dotRadius, 0, 50);
  out.dotScale = clamp(out.dotScale, 60, 100);
  out.eyeRadius = clamp(out.eyeRadius, 0, 50);
  out.logoSize = clamp(out.logoSize, 8, 30);
  out.logoMargin = clamp(Math.round(out.logoMargin), 0, 3);
  out.margin = clamp(Math.round(out.margin), 0, 10);
  out.angle = clamp(out.angle, 0, 360);
  out.size = clamp(Math.round(out.size), 64, 4096);
  if (!["L", "M", "Q", "H"].includes(out.ecc)) out.ecc = "M";
  for (const k of ["fg", "bg", "fg2", "frameColor", "frameTextColor"] as const) if (!isHex(out[k])) out[k] = DEFAULT_STYLE[k];
  for (const k of ["eyeFrameColor", "eyeBallColor"] as const) if (out[k] && !isHex(out[k])) out[k] = "";
  out.frameText = out.frameText.slice(0, 40);
  return out;
}

export const isHex = (s: string) => /^#[0-9a-f]{6}$/i.test(s);

/* ------------------------------------------------------------ colour helpers */

function luminance(hex: string) {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}

export function contrastRatio(a: string, b: string) {
  if (!isHex(a) || !isHex(b)) return 21;
  const [l1, l2] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
}

/** Readability warnings for the colours: low contrast, light code on dark background (inverted). */
export function colorWarnings(s: QrStyle): { level: "error" | "warn"; code: "contrast" | "inverted" | "low" }[] {
  const bg = s.transparent ? "#ffffff" : s.bg;
  const colors = [s.fg, ...(s.gradient !== "none" ? [s.fg2] : []), ...(s.eyeFrameColor ? [s.eyeFrameColor] : []), ...(s.eyeBallColor ? [s.eyeBallColor] : [])];
  const worst = Math.min(...colors.map((c) => contrastRatio(c, bg)));
  const out: { level: "error" | "warn"; code: "contrast" | "inverted" | "low" }[] = [];
  if (worst < 2.5) out.push({ level: "error", code: "contrast" });
  else if (worst < 4) out.push({ level: "warn", code: "low" });
  if (!s.transparent && colors.some((c) => isHex(c) && luminance(c) > luminance(bg))) out.push({ level: "warn", code: "inverted" });
  return out;
}

/* ------------------------------------------------------------ geometry helpers */

const f = (n: number) => String(Math.round(n * 1000) / 1000);
export const xmlEscape = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c] || c);

/** Rounded rectangle path with a radius per corner (tl, tr, br, bl). */
function roundRect(x: number, y: number, w: number, h: number, r: [number, number, number, number]) {
  const [tl, tr, br, bl] = r.map((v) => Math.max(0, Math.min(v, w / 2, h / 2)));
  let d = `M${f(x + tl)} ${f(y)}H${f(x + w - tr)}`;
  if (tr) d += `A${f(tr)} ${f(tr)} 0 0 1 ${f(x + w)} ${f(y + tr)}`;
  d += `V${f(y + h - br)}`;
  if (br) d += `A${f(br)} ${f(br)} 0 0 1 ${f(x + w - br)} ${f(y + h)}`;
  d += `H${f(x + bl)}`;
  if (bl) d += `A${f(bl)} ${f(bl)} 0 0 1 ${f(x)} ${f(y + h - bl)}`;
  d += `V${f(y + tl)}`;
  if (tl) d += `A${f(tl)} ${f(tl)} 0 0 1 ${f(x + tl)} ${f(y)}`;
  return d + "Z";
}

/** Same rectangle drawn counter-clockwise (used as a hole with the nonzero rule). */
function roundRectCcw(x: number, y: number, w: number, h: number, r: [number, number, number, number]) {
  const [tl, tr, br, bl] = r.map((v) => Math.max(0, Math.min(v, w / 2, h / 2)));
  let d = `M${f(x + tl)} ${f(y)}`;
  if (tl) d += `A${f(tl)} ${f(tl)} 0 0 0 ${f(x)} ${f(y + tl)}`;
  d += `V${f(y + h - bl)}`;
  if (bl) d += `A${f(bl)} ${f(bl)} 0 0 0 ${f(x + bl)} ${f(y + h)}`;
  d += `H${f(x + w - br)}`;
  if (br) d += `A${f(br)} ${f(br)} 0 0 0 ${f(x + w)} ${f(y + h - br)}`;
  d += `V${f(y + tr)}`;
  if (tr) d += `A${f(tr)} ${f(tr)} 0 0 0 ${f(x + w - tr)} ${f(y)}`;
  return d + "Z";
}

const circle = (cx: number, cy: number, r: number, ccw = false) =>
  `M${f(cx - r)} ${f(cy)}A${f(r)} ${f(r)} 0 1 ${ccw ? 0 : 1} ${f(cx + r)} ${f(cy)}A${f(r)} ${f(r)} 0 1 ${ccw ? 0 : 1} ${f(cx - r)} ${f(cy)}Z`;

const diamond = (cx: number, cy: number, h: number) => `M${f(cx)} ${f(cy - h)}L${f(cx + h)} ${f(cy)}L${f(cx)} ${f(cy + h)}L${f(cx - h)} ${f(cy)}Z`;

/* ------------------------------------------------------------ logo area */

/** Modules hidden by a centred logo of `size` % of the width, plus `margin` modules around it. */
export function logoArea(n: number, size: number, margin: number) {
  const L = (n * size) / 100;
  const l0 = (n - L) / 2;
  return (x: number, y: number) => x + 1 > l0 - margin && x < l0 + L + margin && y + 1 > l0 - margin && y < l0 + L + margin;
}

/** Largest logo size (% of the width, 8–30) that keeps the damage under `limit` of the error-correction budget. */
export function maxLogoSize(code: QrCode, margin: number, limit = 0.8) {
  let best = 0;
  for (let size = 8; size <= 30; size++) if (qrDamage(code, logoArea(code.size, size, margin)) <= limit) best = size;
  return best;
}

/* ------------------------------------------------------------ main renderer */

export type RenderOptions = {
  /** Unique prefix for gradient / clip ids when several codes share a page. */
  idPrefix?: string;
  /** Logo URL to embed instead of style.logo (data: URL for exports). */
  logoHref?: string;
  /** Width / height attributes of the <svg> (default: none, scales to its container). */
  width?: number | string;
  height?: number | string;
  /** Accessible title. */
  title?: string;
  /** Pre-computed code (badges render many codes with the same text). */
  code?: QrCode;
};

export type RenderResult = {
  svg: string;
  width: number;
  height: number;
  code: QrCode;
  /** Dark modules hidden by the logo. */
  cleared: number;
  /** Share of the error-correction budget used by the logo area (0 = none, >= 1 = unreadable). */
  damage: number;
};

/** Encode `text` and draw it with `style`. Throws "QR: text too long" when the text does not fit. */
export function renderQrSvg(text: string, style: QrStyle, opts: RenderOptions = {}): RenderResult {
  const s = style;
  const code = opts.code ?? qrEncode(text, { ecc: s.ecc });
  const n = code.size;
  const m = s.margin;
  const total = n + m * 2;
  const id = (opts.idPrefix || "q") + "-";

  // ---- frame layout (module units)
  const hasFrame = s.frame !== "none";
  const cap = hasFrame ? Math.max(4, total * 0.17) : 0;
  const border = s.frame === "box" ? Math.max(1.2, total * 0.04) : 0;
  const gap = s.frame === "bubble" ? total * 0.07 : s.frame === "none" || s.frame === "box" ? 0 : total * 0.035;
  let W = total + border * 2;
  let H = total + border * 2;
  let qx = border; // top-left of the quiet-zone square
  let qy = border;
  if (s.frame === "box") H += cap - border;
  else if (s.frame === "bottom" || s.frame === "pill" || s.frame === "bubble") H += gap + cap;
  else if (s.frame === "top") {
    H += gap + cap;
    qy = cap + gap;
  }
  W = Math.max(W, total);
  const ox = qx + m; // origin of module (0,0)
  const oy = qy + m;

  // ---- logo area (cleared modules)
  const logoHref = opts.logoHref ?? s.logo;
  const L = logoHref ? (n * s.logoSize) / 100 : 0;
  const l0 = (n - L) / 2;
  const cleared = logoHref ? logoArea(n, s.logoSize, s.logoMargin) : () => false;
  let clearedCount = 0;
  if (logoHref) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (code.modules[y][x] && !isFinderModule(n, x, y) && cleared(x, y)) clearedCount++;
  const damage = logoHref ? qrDamage(code, cleared) : 0;

  // Alignment patterns are drawn as solid rings (like small eyes): dots or bars would break the
  // 1:1:1 ratio that scanners look for. Patterns partly under the logo are left out.
  const align = alignmentPositions(code.version, n);
  const alignCentres: [number, number][] = [];
  for (const ay of align)
    for (const ax of align) {
      if (code.role[ay][ax] !== QR_ROLE.alignment) continue;
      let hidden = false;
      for (let dy = -2; dy <= 2 && !hidden; dy++) for (let dx = -2; dx <= 2 && !hidden; dx++) hidden = cleared(ax + dx, ay + dy);
      if (!hidden) alignCentres.push([ax, ay]);
    }
  const solidAlign = s.dots !== "square";
  const alignMask = new Uint8Array(n * n);
  if (solidAlign) for (const [ax, ay] of alignCentres) for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) alignMask[(ay + dy) * n + ax + dx] = 1;
  const isAlign = (x: number, y: number) => alignMask[y * n + x] === 1;
  const on = (x: number, y: number) => x >= 0 && y >= 0 && x < n && y < n && code.modules[y][x] && !isFinderModule(n, x, y) && !cleared(x, y) && !isAlign(x, y);

  // ---- dots
  let d = "";
  const X = (x: number) => ox + x;
  const Y = (y: number) => oy + y;
  if (s.dots === "square") {
    for (let y = 0; y < n; y++) {
      let x = 0;
      while (x < n) {
        if (!on(x, y)) {
          x++;
          continue;
        }
        let e = x;
        while (e < n && on(e, y)) e++;
        d += `M${f(X(x))} ${f(Y(y))}h${e - x}v1h${x - e}z`;
        x = e;
      }
    }
  } else if (s.dots === "vbars" || s.dots === "hbars") {
    const w = s.dotScale / 100;
    const vertical = s.dots === "vbars";
    for (let a = 0; a < n; a++) {
      let b = 0;
      while (b < n) {
        const isOn = (k: number) => (vertical ? on(a, k) : on(k, a));
        if (!isOn(b)) {
          b++;
          continue;
        }
        let e = b;
        while (e < n && isOn(e)) e++;
        const r = w / 2;
        d += vertical ? roundRect(X(a) + (1 - w) / 2, Y(b) + (1 - w) / 2, w, e - b - (1 - w), [r, r, r, r]) : roundRect(X(b) + (1 - w) / 2, Y(a) + (1 - w) / 2, e - b - (1 - w), w, [r, r, r, r]);
        b = e;
      }
    }
  } else {
    const r = s.dots === "rounded" ? s.dotRadius / 100 : 0.5;
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        if (!on(x, y)) {
          // concave fillets of the "fluid" style
          if (s.dots === "fluid" && x >= 0 && !isFinderModule(n, x, y) && !cleared(x, y)) {
            const k = 0.5;
            const fx = X(x);
            const fy = Y(y);
            if (on(x - 1, y) && on(x, y - 1) && on(x - 1, y - 1)) d += `M${f(fx)} ${f(fy)}h${k}A${k} ${k} 0 0 0 ${f(fx)} ${f(fy + k)}z`;
            if (on(x + 1, y) && on(x, y - 1) && on(x + 1, y - 1)) d += `M${f(fx + 1)} ${f(fy)}v${k}A${k} ${k} 0 0 0 ${f(fx + 1 - k)} ${f(fy)}z`;
            if (on(x + 1, y) && on(x, y + 1) && on(x + 1, y + 1)) d += `M${f(fx + 1)} ${f(fy + 1)}h${-k}A${k} ${k} 0 0 0 ${f(fx + 1)} ${f(fy + 1 - k)}z`;
            if (on(x - 1, y) && on(x, y + 1) && on(x - 1, y + 1)) d += `M${f(fx)} ${f(fy + 1)}v${-k}A${k} ${k} 0 0 0 ${f(fx + k)} ${f(fy + 1)}z`;
          }
          continue;
        }
        const cx = X(x) + 0.5;
        const cy = Y(y) + 0.5;
        if (s.dots === "dots") {
          d += circle(cx, cy, (0.5 * s.dotScale) / 100);
          continue;
        }
        if (s.dots === "diamond") {
          d += diamond(cx, cy, (0.62 * s.dotScale) / 100);
          continue;
        }
        const L_ = on(x - 1, y);
        const R_ = on(x + 1, y);
        const T_ = on(x, y - 1);
        const B_ = on(x, y + 1);
        let corners: [number, number, number, number] = [!L_ && !T_ ? r : 0, !R_ && !T_ ? r : 0, !R_ && !B_ ? r : 0, !L_ && !B_ ? r : 0];
        if (s.dots === "classy") corners = [corners[0], 0, corners[2], 0];
        d += roundRect(X(x), Y(y), 1, 1, corners);
      }
  }

  // ---- alignment patterns
  const eyeR = (s.eyeRadius / 100) * 3.5;
  if (solidAlign)
    for (const [ax, ay] of alignCentres) {
      const x = X(ax - 2);
      const y = Y(ay - 2);
      if (s.eyeFrame === "circle") d += circle(x + 2.5, y + 2.5, 2.5) + circle(x + 2.5, y + 2.5, 1.5, true);
      else {
        const r = s.eyeFrame === "square" ? 0 : s.eyeFrame === "leaf" ? 1.4 : (eyeR * 5) / 7;
        const ri = Math.max(0, r - 1);
        d += roundRect(x, y, 5, 5, [r, r, r, r]) + roundRectCcw(x + 1, y + 1, 3, 3, [ri, ri, ri, ri]);
      }
      d += s.eyeBall === "square" || s.eyeBall === "diamond" ? roundRect(x + 2, y + 2, 1, 1, [0, 0, 0, 0]) : circle(x + 2.5, y + 2.5, 0.5);
    }

  // ---- eyes
  let eyeFrames = "";
  let eyeBalls = "";
  const eyes: [number, number, "tl" | "tr" | "bl"][] = [
    [0, 0, "tl"],
    [n - 7, 0, "tr"],
    [0, n - 7, "bl"],
  ];
  for (const [ex, ey, pos] of eyes) {
    const x = X(ex);
    const y = Y(ey);
    // leaf corners: the outer corner and the one facing the centre
    const leaf = (big: number): [number, number, number, number] => (pos === "tl" ? [big, 0, big, 0] : pos === "tr" ? [0, big, 0, big] : [0, big, 0, big]);
    switch (s.eyeFrame) {
      case "circle":
        eyeFrames += circle(x + 3.5, y + 3.5, 3.5) + circle(x + 3.5, y + 3.5, 2.5, true);
        break;
      case "rounded":
        eyeFrames += roundRect(x, y, 7, 7, [eyeR, eyeR, eyeR, eyeR]) + roundRectCcw(x + 1, y + 1, 5, 5, [Math.max(0, eyeR - 1), Math.max(0, eyeR - 1), Math.max(0, eyeR - 1), Math.max(0, eyeR - 1)]);
        break;
      case "leaf":
        eyeFrames += roundRect(x, y, 7, 7, leaf(3)) + roundRectCcw(x + 1, y + 1, 5, 5, leaf(2));
        break;
      default:
        eyeFrames += roundRect(x, y, 7, 7, [0, 0, 0, 0]) + roundRectCcw(x + 1, y + 1, 5, 5, [0, 0, 0, 0]);
    }
    const bx = x + 2;
    const by = y + 2;
    switch (s.eyeBall) {
      case "circle":
        eyeBalls += circle(bx + 1.5, by + 1.5, 1.5);
        break;
      case "rounded":
        eyeBalls += roundRect(bx, by, 3, 3, [0.9, 0.9, 0.9, 0.9]);
        break;
      case "leaf":
        eyeBalls += roundRect(bx, by, 3, 3, leaf(1.4));
        break;
      case "diamond":
        eyeBalls += diamond(bx + 1.5, by + 1.5, 1.75);
        break;
      default:
        eyeBalls += roundRect(bx, by, 3, 3, [0, 0, 0, 0]);
    }
  }

  // ---- paints
  const defs: string[] = [];
  let dotFill = xmlEscape(s.fg);
  if (s.gradient !== "none" && isHex(s.fg2)) {
    if (s.gradient === "linear") {
      const a = (s.angle * Math.PI) / 180;
      const cx = ox + n / 2;
      const cy = oy + n / 2;
      const dx = (Math.cos(a) * n) / 2;
      const dy = (Math.sin(a) * n) / 2;
      defs.push(
        `<linearGradient id="${id}g" gradientUnits="userSpaceOnUse" x1="${f(cx - dx)}" y1="${f(cy - dy)}" x2="${f(cx + dx)}" y2="${f(cy + dy)}"><stop offset="0" stop-color="${xmlEscape(s.fg)}"/><stop offset="1" stop-color="${xmlEscape(s.fg2)}"/></linearGradient>`,
      );
    } else {
      defs.push(
        `<radialGradient id="${id}g" gradientUnits="userSpaceOnUse" cx="${f(ox + n / 2)}" cy="${f(oy + n / 2)}" r="${f(n * 0.72)}"><stop offset="0" stop-color="${xmlEscape(s.fg)}"/><stop offset="1" stop-color="${xmlEscape(s.fg2)}"/></radialGradient>`,
      );
    }
    dotFill = `url(#${id}g)`;
  }
  const frameFill = s.eyeFrameColor ? xmlEscape(s.eyeFrameColor) : dotFill;
  const ballFill = s.eyeBallColor ? xmlEscape(s.eyeBallColor) : s.eyeFrameColor ? xmlEscape(s.eyeFrameColor) : dotFill;
  const bg = xmlEscape(s.bg);

  // ---- assemble
  const parts: string[] = [];
  const radius = total * 0.06;
  if (!s.transparent) {
    if (s.frame === "box") parts.push(`<path d="${roundRect(0, 0, W, H, [radius, radius, radius, radius])}" fill="${xmlEscape(s.frameColor)}"/>`);
    else parts.push(`<rect width="${f(W)}" height="${f(H)}" fill="${bg}"${hasFrame ? ` rx="${f(radius)}"` : ""}/>`);
  } else if (s.frame === "box") parts.push(`<path d="${roundRect(0, 0, W, H, [radius, radius, radius, radius])}" fill="${xmlEscape(s.frameColor)}"/>`);
  if (s.frame === "box") {
    const ir = Math.max(0, radius - border);
    parts.push(`<path d="${roundRect(qx, qy, total, total, [ir, ir, ir, ir])}" fill="${s.transparent ? "#ffffff" : bg}"/>`);
  }
  if (d) parts.push(`<path d="${d}" fill="${dotFill}"${s.dots === "square" ? ' shape-rendering="crispEdges"' : ""}/>`);
  parts.push(`<path d="${eyeFrames}" fill="${frameFill}"/>`);
  parts.push(`<path d="${eyeBalls}" fill="${ballFill}"/>`);

  if (logoHref) {
    const pad = s.logoMargin > 0 ? Math.min(0.6, s.logoMargin * 0.35) : 0;
    if (s.logoPlate) {
      const pr = (L + pad * 2) * 0.18;
      parts.push(`<path d="${roundRect(X(l0) - pad, Y(l0) - pad, L + pad * 2, L + pad * 2, [pr, pr, pr, pr])}" fill="${s.transparent ? "#ffffff" : bg}"/>`);
    }
    parts.push(`<image href="${xmlEscape(logoHref)}" x="${f(X(l0))}" y="${f(Y(l0))}" width="${f(L)}" height="${f(L)}" preserveAspectRatio="xMidYMid meet"/>`);
  }

  if (hasFrame) {
    const text = xmlEscape(s.frameText.trim());
    const fc = xmlEscape(s.frameColor);
    const tc = xmlEscape(s.frameTextColor);
    let bx = 0;
    let by = 0;
    let bw = W;
    const bh = cap;
    if (s.frame === "box") by = qy + total;
    else if (s.frame !== "top") by = qy + total + gap;
    if (s.frame === "pill" || s.frame === "bubble") {
      bw = total * 0.82;
      bx = (W - bw) / 2;
    }
    const br = s.frame === "pill" ? bh / 2 : s.frame === "box" ? 0 : bh * 0.28;
    if (s.frame === "bubble") {
      const tx = W / 2;
      const tip = gap * 0.85;
      parts.push(`<path d="M${f(tx - tip)} ${f(by + 0.01)}L${f(tx)} ${f(by - tip)}L${f(tx + tip)} ${f(by + 0.01)}Z" fill="${fc}"/>`);
    }
    if (s.frame !== "box") parts.push(`<path d="${roundRect(bx, by, bw, bh, [br, br, br, br])}" fill="${fc}"/>`);
    if (text) {
      const chars = [...s.frameText.trim()].length;
      const avail = bw * 0.86;
      const fs = Math.min(bh * 0.5, avail / Math.max(1, chars * 0.6));
      const rtl = /[\u0590-\u08ff]/.test(s.frameText);
      parts.push(
        `<text x="${f(bx + bw / 2)}" y="${f(by + bh / 2)}" dy="0.35em" text-anchor="middle" font-family="'IBM Plex Sans','IBM Plex Sans Arabic','Segoe UI',Arial,sans-serif" font-weight="700" font-size="${f(fs)}" fill="${tc}"${rtl ? ' direction="rtl" unicode-bidi="plaintext"' : ""}${text.length > 0 && !rtl ? ' letter-spacing="0.02em"' : ""}>${text}</text>`,
      );
    }
  }

  const size = [opts.width !== undefined ? ` width="${opts.width}"` : "", opts.height !== undefined ? ` height="${opts.height}"` : ""].join("");
  const title = opts.title ? `<title>${xmlEscape(opts.title)}</title>` : "";
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${f(W)} ${f(H)}"${size} role="img">${title}${defs.length ? `<defs>${defs.join("")}</defs>` : ""}${parts.join("")}</svg>`;
  return { svg, width: W, height: H, code, cleared: clearedCount, damage };
}

/** Pixel size of an export: `px` is the width; the height follows the frame. */
export function exportSize(r: { width: number; height: number }, px: number) {
  return { w: Math.round(px), h: Math.round((px * r.height) / r.width) };
}
