import { DEFAULT_STYLE, type QrStyle } from "./render";

/** PSIPROD mark (served by the site): used as the default centre logo of the brand preset. */
export const PSIPROD_LOGO = "/favicon.svg";

export type Preset = { id: string; label: string; style: Partial<QrStyle> };

/** Design templates. They keep the current logo and export size unless they set their own. */
export const PRESETS: Preset[] = [
  { id: "classic", label: "Classique", style: { dots: "square", eyeFrame: "square", eyeBall: "square", fg: "#0b0b0c", bg: "#ffffff", gradient: "none", eyeFrameColor: "", eyeBallColor: "", frame: "none", transparent: false } },
  {
    id: "psiprod",
    label: "PSIPROD",
    style: {
      ecc: "H",
      dots: "rounded",
      dotRadius: 50,
      eyeFrame: "rounded",
      eyeRadius: 40,
      eyeBall: "rounded",
      fg: "#0b0b0c",
      bg: "#ffffff",
      gradient: "none",
      eyeFrameColor: "#ed2123",
      eyeBallColor: "#0b0b0c",
      logo: PSIPROD_LOGO,
      logoSize: 22,
      logoMargin: 1,
      logoPlate: true,
      frame: "box",
      frameText: "Scannez-moi",
      frameColor: "#0b0b0c",
      frameTextColor: "#ffffff",
      transparent: false,
    },
  },
  {
    id: "festival",
    label: "Festival",
    style: { dots: "dots", dotScale: 92, eyeFrame: "circle", eyeBall: "circle", fg: "#ed2123", fg2: "#4a2c6b", gradient: "linear", angle: 45, eyeFrameColor: "", eyeBallColor: "", bg: "#ffffff", frame: "bubble", frameText: "Scannez-moi", frameColor: "#4a2c6b", frameTextColor: "#ffffff", transparent: false },
  },
  { id: "fluid", label: "Fluide", style: { dots: "fluid", eyeFrame: "rounded", eyeRadius: 50, eyeBall: "rounded", fg: "#233c84", gradient: "none", eyeFrameColor: "", eyeBallColor: "#ed2123", bg: "#ffffff", frame: "none", transparent: false } },
  { id: "elegant", label: "Élégant", style: { dots: "classy", eyeFrame: "leaf", eyeBall: "leaf", fg: "#1c1d20", gradient: "none", eyeFrameColor: "", eyeBallColor: "", bg: "#f4f3ef", frame: "pill", frameText: "Scannez-moi", frameColor: "#1c1d20", frameTextColor: "#f4f3ef", transparent: false } },
  { id: "dots", label: "Points", style: { dots: "dots", dotScale: 88, eyeFrame: "circle", eyeBall: "circle", fg: "#0b0b0c", gradient: "none", eyeFrameColor: "", eyeBallColor: "", bg: "#ffffff", frame: "none", transparent: false } },
  { id: "bars", label: "Barres", style: { dots: "vbars", dotScale: 85, eyeFrame: "rounded", eyeRadius: 35, eyeBall: "rounded", fg: "#0b0b0c", fg2: "#233c84", gradient: "radial", eyeFrameColor: "", eyeBallColor: "", bg: "#ffffff", frame: "bottom", frameText: "Scannez-moi", frameColor: "#0b0b0c", frameTextColor: "#ffffff", transparent: false } },
];

export const applyPreset = (current: QrStyle, p: Preset): QrStyle => ({ ...DEFAULT_STYLE, logo: current.logo, logoSize: current.logoSize, size: current.size, margin: current.margin, ecc: current.logo ? current.ecc : "M", ...p.style, frameText: p.style.frame && p.style.frame !== "none" ? current.frameText || DEFAULT_STYLE.frameText : current.frameText });
