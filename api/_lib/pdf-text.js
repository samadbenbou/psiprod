// @ts-check
/** Text of the PDFs made on the server with pdfkit: the fonts, and French, English and Arabic in the same line. */
import fs from 'node:fs';
import { str } from './http.js';

export const INK = '#111114';
const ARABIC = /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFEFF]/;

// One literal URL per file: Vercel's bundler finds the assets by reading these lines.
export const ASSETS = {
  regular: () => fs.readFileSync(new URL('./assets/ibm-plex-sans-latin-400-normal.woff', import.meta.url)),
  bold: () => fs.readFileSync(new URL('./assets/ibm-plex-sans-latin-700-normal.woff', import.meta.url)),
  arRegular: () => fs.readFileSync(new URL('./assets/ibm-plex-sans-arabic-arabic-400-normal.woff', import.meta.url)),
  arBold: () => fs.readFileSync(new URL('./assets/ibm-plex-sans-arabic-arabic-700-normal.woff', import.meta.url)),
  logo: () => fs.readFileSync(new URL('./assets/logo.png', import.meta.url)),
};

/** `dir`: R for Arabic, L for the other letters and figures, empty for what takes the direction of its neighbours. @typedef {{ s: string, dir: 'R' | 'L' | '', width: number }} Piece */
const AR = '\\u0600-\\u06FF\\u0750-\\u077F\\uFB50-\\uFEFF';
const LETTER = `(?![${AR}])[\\p{L}\\p{N}\\p{M}]`;
const PIECES = new RegExp(`[${AR}]+|(?:[+-](?=\\p{N}))?(?:${LETTER})+(?:[^\\s${AR}\\p{L}\\p{N}]+(?:${LETTER})+)*[%°€$]?|\\s+|[^\\s${AR}\\p{L}\\p{N}]`, 'gu');
/** @type {Record<string, string>} */
const MIRROR = { '(': ')', ')': '(', '[': ']', ']': '[', '«': '»', '»': '«', '<': '>', '>': '<' };

/** @param {string} word */
const piecesOf = (word) => (word.match(PIECES) || []).map((s) => ({ s, dir: /** @type {Piece['dir']} */ (ARABIC.test(s) ? 'R' : /[\p{L}\p{N}]/u.test(s) ? 'L' : '') }));

/** The pieces of a line, from left to right on the paper. @param {Piece[]} line @param {'R' | 'L'} base @returns {Piece[]} */
function inPlace(line, base) {
  /** @type {{ dir: string, pieces: Piece[] }[]} */
  const runs = [];
  line.forEach((p, i) => {
    const before = line.slice(0, i).findLast((q) => q.dir)?.dir || base;
    const after = line.slice(i).find((q) => q.dir)?.dir || base;
    const dir = p.dir || (before === after ? before : base);
    const piece = !p.dir && dir === 'R' ? { ...p, s: MIRROR[p.s] || p.s } : p;
    const last = runs[runs.length - 1];
    if (last?.dir === dir) last.pieces.push(piece);
    else runs.push({ dir, pieces: [piece] });
  });
  return (base === 'R' ? runs.reverse() : runs).flatMap((r) => (r.dir === 'R' ? r.pieces.reverse() : r.pieces));
}

/** Writes blocks of text in a document. `rtl`: the page is in Arabic, even where a line starts with a French word. @param {any} pdf @param {number} inner usual width */
export function textWriter(pdf, inner) {
  for (const name of /** @type {const} */ (['regular', 'bold', 'arRegular', 'arBold'])) pdf.registerFont(name, /** @type {any} */ (ASSETS[name]()));

  /**
   * Text with Arabic in it. pdfkit places everything from left to right with one font, so each line is laid out here,
   * from the right when it starts in Arabic: words, figures and punctuation each go to their place, in the font that has them.
   * @param {string} s @param {number} x @param {number} y @param {{ w?: number, size?: number, bold?: boolean, color?: string, align?: string, gap?: number, dry?: boolean, rtl?: boolean }} o
   */
  const arabicText = (s, x, y, o) => {
    const size = o.size || 8.6;
    const width = o.w ?? inner;
    const setFont = (/** @type {string} */ w) => pdf.font(ARABIC.test(w) ? (o.bold ? 'arBold' : 'arRegular') : o.bold ? 'bold' : 'regular').fontSize(size);
    const space = size * 0.26;
    const step = size * 1.5 + (o.gap ?? 1.2);
    let height = 0;
    for (const paragraph of s.split('\n')) {
      /** @type {Piece[][]} */
      const lines = [[]];
      let used = 0;
      // Only an ordinary space can end a line.
      for (const word of paragraph.split(/ +/).filter(Boolean)) {
        const pieces = piecesOf(word).map((p) => ({ ...p, width: /^\s+$/.test(p.s) ? space : setFont(p.s).widthOfString(p.s) }));
        const n = pieces.reduce((sum, p) => sum + p.width, 0);
        if (used && used + space + n > width) {
          lines.push([]);
          used = 0;
        }
        const line = lines[lines.length - 1];
        if (used) line.push({ s: ' ', dir: '', width: space });
        used += (used ? space : 0) + n;
        line.push(...pieces);
      }
      const rtl = o.rtl ?? lines[0][0]?.dir === 'R';
      for (const line of lines) {
        const total = line.reduce((sum, p) => sum + p.width, 0);
        let at = x + (o.align === 'right' ? width - total : o.align === 'center' ? (width - total) / 2 : 0);
        for (const p of inPlace(line, rtl ? 'R' : 'L')) {
          if (!o.dry && p.s.trim()) setFont(p.s).fillColor(o.color || INK).text(p.s, at, y + height, { lineBreak: false });
          at += p.width;
        }
        height += step;
      }
    }
    return height;
  };
  /**
   * Text block; returns its height.
   * @param {unknown} value @param {number} x @param {number} y @param {{ w?: number, size?: number, bold?: boolean, color?: string, align?: 'left' | 'right' | 'center', gap?: number, dry?: boolean, spacing?: number, rtl?: boolean }} [o]
   */
  const text = (value, x, y, o = {}) => {
    const s = str(value).replace(/\u202f/g, '\u00a0').trim();
    if (!s) return 0;
    if (o.rtl || ARABIC.test(s)) return arabicText(s, x, y, o);
    pdf.font(o.bold ? 'bold' : 'regular').fontSize(o.size || 8.6).fillColor(o.color || INK);
    const opts = { width: o.w ?? inner, align: o.align || 'left', lineGap: o.gap ?? 1.2, characterSpacing: o.spacing || 0 };
    const h = pdf.heightOfString(s, opts);
    if (!o.dry) pdf.text(s, x, y, opts);
    return h;
  };
  return text;
}
