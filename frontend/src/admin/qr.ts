/**
 * Dependency-free QR code encoder (ISO/IEC 18004, model 2): versions 1–40, error correction L / M / Q / H,
 * numeric / alphanumeric / byte (UTF-8) modes chosen automatically, all 8 masks scored with the four
 * standard penalty rules. Used by the two-step login setup (the secret never leaves the browser), the
 * QR code studio (styled codes, badges) and the document authenticity codes.
 *
 * Defaults are unchanged: `qrMatrix(text)` = level M, smallest version that fits.
 */

export type QrEcc = "L" | "M" | "Q" | "H";

export type QrOptions = {
  /** Error-correction level (default "M"). */
  ecc?: QrEcc;
  /** Smallest / largest version allowed (default 1 / 40). */
  minVersion?: number;
  maxVersion?: number;
  /** Force a mask 0–7 (default: the one with the lowest penalty). */
  mask?: number;
  /** "auto" picks numeric / alphanumeric when the whole text allows it (denser); "byte" always uses UTF-8 bytes. */
  mode?: "auto" | "byte";
};

/** What a module belongs to: data (incl. error correction) or one of the fixed function patterns. */
export const QR_ROLE = { data: 0, finder: 1, separator: 2, timing: 3, alignment: 4, format: 5, version: 6, darkModule: 7 } as const;
export type QrRole = (typeof QR_ROLE)[keyof typeof QR_ROLE];

export type QrCode = {
  version: number;
  size: number;
  ecc: QrEcc;
  mask: number;
  mode: "numeric" | "alphanumeric" | "byte";
  /** modules[y][x] = dark */
  modules: boolean[][];
  /** role[y][x], see QR_ROLE */
  role: QrRole[][];
  /** Codeword (index in transmission order) carried by each module, y * size + x; -1 for function patterns and remainder bits. */
  codewordAt: Int16Array;
  /** Error-correction block of each codeword (same index as codewordAt). */
  blockOf: number[];
  /** Error-correction codewords per block: a block survives up to half this many damaged codewords. */
  eccPerBlock: number;
};

// Index = version. Rows: L, M, Q, H.
const ECC_CODEWORDS_PER_BLOCK: Record<QrEcc, number[]> = {
  L: [-1, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
  M: [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28],
  Q: [-1, 13, 22, 18, 26, 18, 24, 18, 22, 20, 24, 28, 26, 24, 20, 30, 24, 28, 28, 26, 30, 28, 30, 30, 30, 30, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
  H: [-1, 17, 28, 22, 16, 22, 28, 26, 26, 24, 28, 24, 28, 22, 24, 24, 30, 28, 28, 26, 28, 30, 24, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
};
const NUM_ERROR_CORRECTION_BLOCKS: Record<QrEcc, number[]> = {
  L: [-1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25],
  M: [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49],
  Q: [-1, 1, 1, 2, 2, 4, 4, 6, 6, 8, 8, 8, 10, 12, 16, 12, 17, 16, 18, 21, 20, 23, 23, 25, 27, 29, 34, 34, 35, 38, 40, 43, 45, 48, 51, 53, 56, 59, 62, 65, 68],
  H: [-1, 1, 1, 2, 4, 4, 4, 5, 6, 8, 8, 11, 11, 16, 16, 18, 16, 19, 21, 25, 25, 25, 34, 30, 32, 35, 37, 40, 42, 45, 48, 51, 54, 57, 60, 63, 66, 70, 74, 77, 81],
};
/** Format information: 2-bit level indicator. */
const ECC_FORMAT_BITS: Record<QrEcc, number> = { L: 1, M: 0, Q: 3, H: 2 };
const ALNUM = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:";

/** Number of data + error-correction modules of a version (everything but the function patterns). */
function rawDataModules(ver: number) {
  let result = (16 * ver + 128) * ver + 64;
  if (ver >= 2) {
    const numAlign = Math.floor(ver / 7) + 2;
    result -= (25 * numAlign - 10) * numAlign - 55;
    if (ver >= 7) result -= 36;
  }
  return result;
}

const dataCodewords = (ver: number, ecc: QrEcc) => Math.floor(rawDataModules(ver) / 8) - ECC_CODEWORDS_PER_BLOCK[ecc][ver] * NUM_ERROR_CORRECTION_BLOCKS[ecc][ver];

/** Positions of the alignment pattern centres (rows and columns) of a version. */
export function alignmentPositions(ver: number, size: number): number[] {
  if (ver === 1) return [];
  const numAlign = Math.floor(ver / 7) + 2;
  const step = Math.floor((ver * 8 + numAlign * 3 + 5) / (numAlign * 4 - 4)) * 2;
  const result = [6];
  for (let pos = size - 7; result.length < numAlign; pos -= step) result.splice(1, 0, pos);
  return result;
}

function gfMultiply(x: number, y: number) {
  let z = 0;
  for (let i = 7; i >= 0; i--) {
    z = (z << 1) ^ ((z >>> 7) * 0x11d);
    z ^= ((y >>> i) & 1) * x;
  }
  return z & 0xff;
}

function rsDivisor(degree: number) {
  const result = new Array<number>(degree).fill(0);
  result[degree - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < result.length; j++) {
      result[j] = gfMultiply(result[j], root);
      if (j + 1 < result.length) result[j] ^= result[j + 1];
    }
    root = gfMultiply(root, 0x02);
  }
  return result;
}

function rsRemainder(data: number[], divisor: number[]) {
  const result = new Array<number>(divisor.length).fill(0);
  for (const b of data) {
    const factor = b ^ (result.shift() as number);
    result.push(0);
    divisor.forEach((coef, i) => (result[i] ^= gfMultiply(coef, factor)));
  }
  return result;
}

const bit = (x: number, i: number) => ((x >>> i) & 1) !== 0;

type Segment = { mode: QrCode["mode"]; modeBits: number; count: number; bits: number[] };

function pushBits(out: number[], val: number, len: number) {
  for (let i = len - 1; i >= 0; i--) out.push((val >>> i) & 1);
}

function makeSegment(text: string, mode: "auto" | "byte"): Segment {
  if (mode === "auto" && /^[0-9]*$/.test(text) && text.length > 0) {
    const bits: number[] = [];
    for (let i = 0; i < text.length; i += 3) {
      const chunk = text.slice(i, i + 3);
      pushBits(bits, parseInt(chunk, 10), chunk.length * 3 + 1);
    }
    return { mode: "numeric", modeBits: 0b0001, count: text.length, bits };
  }
  if (mode === "auto" && text.length > 0 && [...text].every((c) => ALNUM.includes(c))) {
    const bits: number[] = [];
    let i = 0;
    for (; i + 1 < text.length; i += 2) pushBits(bits, ALNUM.indexOf(text[i]) * 45 + ALNUM.indexOf(text[i + 1]), 11);
    if (i < text.length) pushBits(bits, ALNUM.indexOf(text[i]), 6);
    return { mode: "alphanumeric", modeBits: 0b0010, count: text.length, bits };
  }
  const bytes = new TextEncoder().encode(text);
  const bits: number[] = [];
  bytes.forEach((b) => pushBits(bits, b, 8));
  return { mode: "byte", modeBits: 0b0100, count: bytes.length, bits };
}

function countBits(mode: Segment["mode"], ver: number) {
  const i = ver <= 9 ? 0 : ver <= 26 ? 1 : 2;
  return { numeric: [10, 12, 14], alphanumeric: [9, 11, 13], byte: [8, 16, 16] }[mode][i];
}

/** Largest number of UTF-8 bytes that fit at a given level (version 40, byte mode). */
export const qrByteCapacity = (ecc: QrEcc = "M", version = 40) => Math.floor((dataCodewords(version, ecc) * 8 - 4 - countBits("byte", version)) / 8);

/** Encode a text into a QR code (modules + the role of each module). Throws "QR: text too long" when it does not fit. */
export function qrEncode(text: string, opts: QrOptions = {}): QrCode {
  const ecc: QrEcc = opts.ecc && opts.ecc in ECC_FORMAT_BITS ? opts.ecc : "M";
  const minV = Math.max(1, Math.min(40, opts.minVersion ?? 1));
  const maxV = Math.max(minV, Math.min(40, opts.maxVersion ?? 40));
  const seg = makeSegment(text, opts.mode ?? "auto");

  let ver = minV;
  for (; ver <= maxV; ver++) {
    if (4 + countBits(seg.mode, ver) + seg.bits.length <= dataCodewords(ver, ecc) * 8 && seg.count < 2 ** countBits(seg.mode, ver)) break;
  }
  if (ver > maxV) throw new Error("QR: text too long");
  const size = ver * 4 + 17;

  // ---- data bits: mode, character count, data, terminator, byte padding, pad codewords
  const bits: number[] = [];
  pushBits(bits, seg.modeBits, 4);
  pushBits(bits, seg.count, countBits(seg.mode, ver));
  for (const b of seg.bits) bits.push(b);
  const capacity = dataCodewords(ver, ecc) * 8;
  pushBits(bits, 0, Math.min(4, capacity - bits.length));
  pushBits(bits, 0, (8 - (bits.length % 8)) % 8);
  for (let pad = 0xec; bits.length < capacity; pad ^= 0xec ^ 0x11) pushBits(bits, pad, 8);
  const data: number[] = [];
  for (let i = 0; i < bits.length; i += 8) data.push(bits.slice(i, i + 8).reduce((a, b) => (a << 1) | b, 0));

  // ---- error correction + interleaving
  const numBlocks = NUM_ERROR_CORRECTION_BLOCKS[ecc][ver];
  const eccLen = ECC_CODEWORDS_PER_BLOCK[ecc][ver];
  const rawCodewords = Math.floor(rawDataModules(ver) / 8);
  const numShort = numBlocks - (rawCodewords % numBlocks);
  const shortLen = Math.floor(rawCodewords / numBlocks);
  const divisor = rsDivisor(eccLen);
  const blocks: number[][] = [];
  for (let i = 0, k = 0; i < numBlocks; i++) {
    const dat = data.slice(k, k + shortLen - eccLen + (i < numShort ? 0 : 1));
    k += dat.length;
    const ec = rsRemainder(dat, divisor);
    if (i < numShort) dat.push(0);
    blocks.push(dat.concat(ec));
  }
  const codewords: number[] = [];
  const blockOf: number[] = [];
  for (let i = 0; i < blocks[0].length; i++) {
    blocks.forEach((block, j) => {
      if (i !== shortLen - eccLen || j >= numShort) {
        codewords.push(block[i]);
        blockOf.push(j);
      }
    });
  }

  // ---- function patterns
  const modules = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
  const role = Array.from({ length: size }, () => new Array<QrRole>(size).fill(QR_ROLE.data));
  const isFn = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
  const setFn = (x: number, y: number, dark: boolean, r: QrRole) => {
    modules[y][x] = dark;
    isFn[y][x] = true;
    role[y][x] = r;
  };
  for (let i = 0; i < size; i++) {
    setFn(6, i, i % 2 === 0, QR_ROLE.timing);
    setFn(i, 6, i % 2 === 0, QR_ROLE.timing);
  }
  const finder = (cx: number, cy: number) => {
    for (let dy = -4; dy <= 4; dy++)
      for (let dx = -4; dx <= 4; dx++) {
        const d = Math.max(Math.abs(dx), Math.abs(dy));
        const x = cx + dx;
        const y = cy + dy;
        if (x >= 0 && x < size && y >= 0 && y < size) setFn(x, y, d !== 2 && d !== 4, d === 4 ? QR_ROLE.separator : QR_ROLE.finder);
      }
  };
  finder(3, 3);
  finder(size - 4, 3);
  finder(3, size - 4);
  const align = alignmentPositions(ver, size);
  const na = align.length;
  align.forEach((y, i) =>
    align.forEach((x, j) => {
      if ((i === 0 && j === 0) || (i === 0 && j === na - 1) || (i === na - 1 && j === 0)) return;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) setFn(x + dx, y + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1, QR_ROLE.alignment);
    }),
  );
  const drawFormat = (mask: number) => {
    const d = (ECC_FORMAT_BITS[ecc] << 3) | mask;
    let rem = d;
    for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    const f = ((d << 10) | rem) ^ 0x5412;
    const F = QR_ROLE.format;
    for (let i = 0; i <= 5; i++) setFn(8, i, bit(f, i), F);
    setFn(8, 7, bit(f, 6), F);
    setFn(8, 8, bit(f, 7), F);
    setFn(7, 8, bit(f, 8), F);
    for (let i = 9; i < 15; i++) setFn(14 - i, 8, bit(f, i), F);
    for (let i = 0; i < 8; i++) setFn(size - 1 - i, 8, bit(f, i), F);
    for (let i = 8; i < 15; i++) setFn(8, size - 15 + i, bit(f, i), F);
    setFn(8, size - 8, true, QR_ROLE.darkModule);
  };
  drawFormat(0);
  if (ver >= 7) {
    let rem = ver;
    for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
    const v = (ver << 12) | rem;
    for (let i = 0; i < 18; i++) {
      const a = size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      setFn(a, b, bit(v, i), QR_ROLE.version);
      setFn(b, a, bit(v, i), QR_ROLE.version);
    }
  }

  // ---- codewords (zig-zag)
  const codewordAt = new Int16Array(size * size).fill(-1);
  let n = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) {
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        const upward = ((right + 1) & 2) === 0;
        const y = upward ? size - 1 - vert : vert;
        if (!isFn[y][x] && n < codewords.length * 8) {
          modules[y][x] = bit(codewords[n >>> 3], 7 - (n & 7));
          codewordAt[y * size + x] = n >>> 3;
          n++;
        }
      }
    }
  }

  // ---- mask
  const maskFn = [
    (x: number, y: number) => (x + y) % 2 === 0,
    (_x: number, y: number) => y % 2 === 0,
    (x: number) => x % 3 === 0,
    (x: number, y: number) => (x + y) % 3 === 0,
    (x: number, y: number) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
    (x: number, y: number) => ((x * y) % 2) + ((x * y) % 3) === 0,
    (x: number, y: number) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
    (x: number, y: number) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
  ];
  const applyMask = (m: number) => {
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!isFn[y][x] && maskFn[m](x, y)) modules[y][x] = !modules[y][x];
  };
  let best = opts.mask !== undefined && opts.mask >= 0 && opts.mask <= 7 ? Math.floor(opts.mask) : -1;
  if (best < 0) {
    let bestScore = Infinity;
    for (let m = 0; m < 8; m++) {
      applyMask(m);
      drawFormat(m);
      const score = penalty(modules);
      if (score < bestScore) {
        best = m;
        bestScore = score;
      }
      applyMask(m); // undo (XOR)
    }
  }
  applyMask(best);
  drawFormat(best);
  return { version: ver, size, ecc, mask: best, mode: seg.mode, modules, role, codewordAt, blockOf, eccPerBlock: eccLen };
}

/** Penalty score of a masked symbol (rules N1 runs, N2 2×2 blocks, N3 finder-like patterns, N4 balance). */
function penalty(modules: boolean[][]) {
  const size = modules.length;
  let p = 0;
  const N1 = 3;
  const N2 = 3;
  const N3 = 40;
  const N4 = 10;

  // N1 + N3 along rows and columns, using run-length history (finder-like 1:1:3:1:1 with 4 light modules on one side).
  const line = (get: (i: number) => boolean) => {
    let runColor = false;
    let runLen = 0;
    const history = [0, 0, 0, 0, 0, 0, 0];
    const addHistory = (len: number) => {
      if (history[0] === 0) len += size; // light border before the first run
      history.pop();
      history.unshift(len);
    };
    const countPatterns = () => {
      const n = history[1];
      const core = n > 0 && history[2] === n && history[3] === n * 3 && history[4] === n && history[5] === n;
      return (core && history[0] >= n * 4 && history[6] >= n ? 1 : 0) + (core && history[6] >= n * 4 && history[0] >= n ? 1 : 0);
    };
    for (let i = 0; i < size; i++) {
      const c = get(i);
      if (c === runColor) {
        runLen++;
        if (runLen === 5) p += N1;
        else if (runLen > 5) p++;
      } else {
        addHistory(runLen);
        if (!runColor) p += countPatterns() * N3;
        runColor = c;
        runLen = 1;
      }
    }
    // terminate
    if (runColor) {
      addHistory(runLen);
      runLen = 0;
    }
    runLen += size;
    addHistory(runLen);
    p += countPatterns() * N3;
  };
  for (let y = 0; y < size; y++) line((x) => modules[y][x]);
  for (let x = 0; x < size; x++) line((y) => modules[y][x]);

  // N2: 2×2 blocks of one colour
  for (let y = 0; y < size - 1; y++)
    for (let x = 0; x < size - 1; x++) {
      const c = modules[y][x];
      if (c === modules[y][x + 1] && c === modules[y + 1][x] && c === modules[y + 1][x + 1]) p += N2;
    }

  // N4: dark/light balance
  let dark = 0;
  for (const row of modules) for (const c of row) if (c) dark++;
  const total = size * size;
  const k = Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1;
  p += Math.max(0, k) * N4;
  return p;
}

/**
 * Share of the error-correction budget used up when the given modules are unreadable (hidden by a logo…):
 * worst block, damaged codewords / correctable codewords. Above 1 the code cannot be decoded.
 */
export function qrDamage(code: QrCode, hidden: (x: number, y: number) => boolean): number {
  const per = new Map<number, Set<number>>();
  for (let y = 0; y < code.size; y++)
    for (let x = 0; x < code.size; x++) {
      const cw = code.codewordAt[y * code.size + x];
      if (cw >= 0 && hidden(x, y)) {
        const b = code.blockOf[cw];
        if (!per.has(b)) per.set(b, new Set());
        per.get(b)!.add(cw);
      }
    }
  let worst = 0;
  const budget = Math.floor(code.eccPerBlock / 2) - (code.version <= 2 && code.ecc === "L" ? 1 : 0);
  for (const set of per.values()) worst = Math.max(worst, set.size / Math.max(1, budget));
  return worst;
}

/** Is the module part of one of the three finder patterns ("eyes", 7×7 each)? */
export const isFinderModule = (size: number, x: number, y: number) => (x < 7 && y < 7) || (x >= size - 7 && y < 7) || (x < 7 && y >= size - 7);

/** Dark/light module matrix for the text (UTF-8, level M by default). */
export function qrMatrix(text: string, opts: QrOptions = {}): boolean[][] {
  return qrEncode(text, opts).modules;
}

/** SVG path ("M x y h1 v1 h-1 z" squares) and the viewBox size, quiet zone included. */
export function qrSvgPath(text: string, quiet = 4, opts: QrOptions = {}) {
  const m = qrMatrix(text, opts);
  let d = "";
  m.forEach((row, y) =>
    row.forEach((dark, x) => {
      if (dark) d += `M${x + quiet} ${y + quiet}h1v1h-1z`;
    }),
  );
  return { d, size: m.length + quiet * 2 };
}
