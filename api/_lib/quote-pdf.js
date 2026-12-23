// @ts-check
/**
 * PDF of a quote made on the server, for the e-mail sent right after an online booking (no browser is open to draw it).
 * Same content and figures as frontend/src/admin/biz/DocumentView.tsx, which stays the reference layout: the admin, the
 * share page and its download button use that one. The authenticity QR is only on the shared page.
 */
import fs from 'node:fs';
import { computeTotals } from './business.js';
import { str } from './http.js';

const MM = 72 / 25.4;
const W = 210 * MM;
const H = 297 * MM;
const PAD = 13 * MM;
const RIGHT = W - PAD;
const INNER = W - 2 * PAD;
const INK = '#111114';
const MUTED = '#6b6b73';
const LINE = '#e6e6ea';
const ARABIC = /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFEFF]/;

// One literal URL per file: Vercel's bundler finds the assets by reading these lines.
const ASSETS = {
  regular: () => fs.readFileSync(new URL('./assets/ibm-plex-sans-latin-400-normal.woff', import.meta.url)),
  bold: () => fs.readFileSync(new URL('./assets/ibm-plex-sans-latin-700-normal.woff', import.meta.url)),
  arRegular: () => fs.readFileSync(new URL('./assets/ibm-plex-sans-arabic-arabic-400-normal.woff', import.meta.url)),
  arBold: () => fs.readFileSync(new URL('./assets/ibm-plex-sans-arabic-arabic-700-normal.woff', import.meta.url)),
  logo: () => fs.readFileSync(new URL('./assets/logo.png', import.meta.url)),
};

const nf = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const amount = (/** @type {number} */ v) => nf.format(v || 0).replace(/[\u202f\u00a0 ]/g, '\u00a0');
const pct = (/** @type {number} */ v) => `${String(Math.round(v * 100) / 100).replace('.', ',')}\u00a0%`;
const qty = (/** @type {number} */ v) => String(Math.round(v * 1000) / 1000).replace('.', ',');
const dateFr = (/** @type {unknown} */ d) => str(d).slice(0, 10).split('-').reverse().join('/');

/* ------------------------------------------------------------ amount in French words (as in calc.ts) */

const UNITS = ['zéro', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix', 'onze', 'douze', 'treize', 'quatorze', 'quinze', 'seize', 'dix-sept', 'dix-huit', 'dix-neuf'];
const TENS = ['', 'dix', 'vingt', 'trente', 'quarante', 'cinquante', 'soixante', 'soixante', 'quatre-vingt', 'quatre-vingt'];

/** @param {number} n @returns {string} */
function below100(n) {
  if (n < 20) return UNITS[n];
  const t = Math.floor(n / 10);
  const u = n % 10;
  if (t === 7 || t === 9) return t === 7 && u === 1 ? 'soixante et onze' : `${TENS[t]}-${UNITS[10 + u]}`;
  if (u === 0) return t === 8 ? 'quatre-vingts' : TENS[t];
  if (u === 1 && t !== 8) return `${TENS[t]} et un`;
  return `${TENS[t]}-${UNITS[u]}`;
}

/** @param {number} n */
function below1000(n) {
  const h = Math.floor(n / 100);
  const r = n % 100;
  const hundreds = h === 0 ? '' : h === 1 ? 'cent' : `${UNITS[h]} cent${r === 0 ? 's' : ''}`;
  return [hundreds, r > 0 ? below100(r) : ''].filter(Boolean).join(' ');
}

/** @param {number} n */
function frenchWords(n) {
  if (n === 0) return 'zéro';
  const parts = [];
  const billions = Math.floor(n / 1e9);
  const millions = Math.floor((n % 1e9) / 1e6);
  const thousands = Math.floor((n % 1e6) / 1000);
  const rest = n % 1000;
  if (billions) parts.push(`${below1000(billions)} milliard${billions > 1 ? 's' : ''}`);
  if (millions) parts.push(`${below1000(millions)} million${millions > 1 ? 's' : ''}`);
  if (thousands) parts.push(thousands === 1 ? 'mille' : `${below1000(thousands).replace(/(cent|vingt)s$/, '$1')} mille`);
  if (rest) parts.push(below1000(rest));
  return parts.join(' ');
}

/** Dirhams only: quotes in another currency are printed without the amount in words. @param {number} v */
export function dirhamsInWords(v) {
  const cents100 = Math.round(Math.abs(v) * 100);
  const int = Math.floor(cents100 / 100);
  const cents = cents100 % 100;
  const w = frenchWords(int);
  const s = `${w} ${/(million|milliard)s?$/.test(w) ? 'de ' : ''}dirham${int > 1 ? 's' : ''}${cents ? ` et ${frenchWords(cents)} centime${cents > 1 ? 's' : ''}` : ''}`;
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Company logo or stamp set in the admin (PNG or JPEG only; pdfkit reads no other format). @param {string} src @param {string} origin @returns {Promise<Buffer | null>} */
async function picture(src, origin) {
  if (!src || src.endsWith('.svg')) return null;
  try {
    const r = await fetch(new URL(src, origin), { signal: AbortSignal.timeout(5000) });
    const buf = Buffer.from(await r.arrayBuffer());
    const ok = r.ok && buf.length < 3_000_000 && (buf.subarray(1, 4).toString() === 'PNG' || (buf[0] === 0xff && buf[1] === 0xd8));
    return ok ? buf : null;
  } catch {
    return null;
  }
}

/** Legal numbers of the client. Neutral names abroad: the exact ones by country are in frontend/src/admin/biz/company-ids.tsx. @param {any} party */
function clientNumbers(party) {
  const moroccan = !party?.country || party.country === 'Maroc';
  return [
    party?.ice && `I.C.E : ${party.ice}`,
    party?.rc && `${moroccan ? 'R.C' : 'N° d’immatriculation'} : ${party.rc}`,
    party?.vat_number && `N° de TVA : ${party.vat_number}`,
    party?.site_number && `${party.country === 'France' ? 'SIRET' : 'N° d’établissement'} : ${party.site_number}`,
    !moroccan && party?.if_number && `N° fiscal : ${party.if_number}`,
  ];
}

/**
 * @param {{ doc: any, party: any, biz: any, origin: string }} data
 * @returns {Promise<Buffer>}
 */
export async function quotePdf({ doc, party, biz, origin }) {
  const { default: PDFDocument } = await import('pdfkit');
  const { company, legal, bank, branding, print, footer } = biz;
  const [logo, stamp] = await Promise.all([branding.logo === '/media/brand/logo-dark.svg' ? ASSETS.logo() : picture(branding.logo, origin), picture(branding.stamp, origin)]);

  const pdf = new PDFDocument({ size: 'A4', margin: 0, font: /** @type {any} */ (ASSETS.regular()), info: { Title: `Devis ${doc.number}`, Author: company.name } });
  /** @type {Buffer[]} */
  const chunks = [];
  const done = new Promise((resolve, reject) => {
    pdf.on('data', (/** @type {Buffer} */ c) => chunks.push(c));
    pdf.on('end', () => resolve(null));
    pdf.on('error', reject);
  });
  for (const name of /** @type {const} */ (['regular', 'bold', 'arRegular', 'arBold'])) pdf.registerFont(name, /** @type {any} */ (ASSETS[name]()));

  /**
   * Text with Arabic in it. pdfkit places words from left to right, so each line is laid out here, word by word:
   * from the right when it starts in Arabic, each word in the font that has its letters.
   * @param {string} s @param {number} x @param {number} y @param {{ w?: number, size?: number, bold?: boolean, color?: string, align?: string, gap?: number, dry?: boolean }} o
   */
  const arabicText = (s, x, y, o) => {
    const size = o.size || 8.6;
    const width = o.w ?? INNER;
    const setFont = (/** @type {string} */ w) => pdf.font(ARABIC.test(w) ? (o.bold ? 'arBold' : 'arRegular') : o.bold ? 'bold' : 'regular').fontSize(size);
    const measure = (/** @type {string} */ w) => setFont(w).widthOfString(w);
    const space = size * 0.26;
    const step = size * 1.5 + (o.gap ?? 1.2);
    let height = 0;
    for (const paragraph of s.split('\n')) {
      /** @type {Array<Array<{ w: string, width: number }>>} */
      const lines = [[]];
      let used = 0;
      for (const w of paragraph.split(/\s+/).filter(Boolean)) {
        const n = measure(w);
        if (used && used + space + n > width) {
          lines.push([]);
          used = 0;
        }
        used += (used ? space : 0) + n;
        lines[lines.length - 1].push({ w, width: n });
      }
      const rtl = ARABIC.test(lines[0][0]?.w || '');
      for (const line of lines) {
        const total = line.reduce((sum, p) => sum + p.width, 0) + space * Math.max(0, line.length - 1);
        let at = x + (o.align === 'right' ? width - total : o.align === 'center' ? (width - total) / 2 : 0);
        // Neighbouring words of the other direction keep their own order.
        /** @type {Array<typeof line>} */
        const runs = [];
        line.forEach((p, i) => {
          if (i && ARABIC.test(line[i - 1].w) === ARABIC.test(p.w)) runs[runs.length - 1].push(p);
          else runs.push([p]);
        });
        const ordered = (rtl ? runs.reverse() : runs).flatMap((r) => (ARABIC.test(r[0].w) ? r.reverse() : r));
        for (const p of ordered) {
          if (!o.dry) setFont(p.w).fillColor(o.color || INK).text(p.w, at, y + height, { lineBreak: false });
          at += p.width + space;
        }
        height += step;
      }
    }
    return height;
  };
  /**
   * Text block; returns its height.
   * @param {unknown} value @param {number} x @param {number} y @param {{ w?: number, size?: number, bold?: boolean, color?: string, align?: 'left' | 'right' | 'center', gap?: number, dry?: boolean, spacing?: number }} [o]
   */
  const text = (value, x, y, o = {}) => {
    const s = str(value).replace(/\u202f/g, '\u00a0').trim();
    if (!s) return 0;
    if (ARABIC.test(s)) return arabicText(s, x, y, o);
    pdf.font(o.bold ? 'bold' : 'regular').fontSize(o.size || 8.6).fillColor(o.color || INK);
    const opts = { width: o.w ?? INNER, align: o.align || 'left', lineGap: o.gap ?? 1.2, characterSpacing: o.spacing || 0 };
    const h = pdf.heightOfString(s, opts);
    if (!o.dry) pdf.text(s, x, y, opts);
    return h;
  };
  const rule = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ w, color = LINE) => pdf.moveTo(x, y).lineTo(x + w, y).lineWidth(0.7).strokeColor(color).stroke();
  const box = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ w, /** @type {number} */ h, dash = false) => {
    pdf.roundedRect(x, y, w, h, 6).lineWidth(0.7).strokeColor(LINE);
    if (dash) pdf.dash(3, { space: 2 });
    pdf.stroke().undash();
  };
  const BOTTOM = H - 22 * MM;
  let y = PAD;
  /** Starts a new page when the next block does not fit; true when it did. */
  const room = (/** @type {number} */ h) => {
    if (y + h <= BOTTOM) return false;
    foot();
    pdf.addPage();
    y = PAD;
    return true;
  };
  const foot = () => {
    const l = legal;
    const lines = [
      footer.text,
      print.show_legal && [company.name, company.capital && `Capital : ${company.capital}`, l.ice && `I.C.E : ${l.ice}`, l.rc && `R.C : ${l.rc}`, l.if_number && `I.F : ${l.if_number}`, l.tp && `T.P : ${l.tp}`, l.cnss && `CNSS : ${l.cnss}`].filter(Boolean).join('  ·  '),
      [company.address, company.city, company.phone, company.email, company.website].filter(Boolean).join('  ·  '),
    ].filter(Boolean);
    let fy = H - 17 * MM;
    rule(PAD, fy, INNER);
    fy += 6;
    for (const s of lines) fy += text(s, PAD, fy, { size: 7.2, color: MUTED, align: 'center' });
  };

  // Header
  let left = y;
  if (logo) {
    const w = Math.min(branding.logo_width * 0.75, 80 * MM);
    const img = /** @type {any} */ (pdf).openImage(logo);
    pdf.image(img, PAD, left, { width: w });
    left += (w * img.height) / img.width + 8;
  } else left += text(company.name, PAD, left, { size: 16, bold: true, color: branding.primary, w: 95 * MM }) + 5;
  left += text(company.name, PAD, left, { size: 9.4, bold: true, w: 95 * MM });
  for (const s of [company.tagline, [company.address, [company.zip, company.city].filter(Boolean).join(' '), company.country].filter(Boolean).join(', '), [company.phone, company.phone2].filter(Boolean).join('  ·  '), [company.email, company.website].filter(Boolean).join('  ·  ')])
    left += text(s, PAD, left, { size: 8.4, color: MUTED, w: 95 * MM });
  const metaX = RIGHT - 75 * MM;
  let right = y + text('DEVIS', metaX, y, { size: 21, bold: true, color: branding.primary, align: 'right', w: 75 * MM });
  right += text(`N° ${doc.number}`, metaX, right, { size: 11, bold: true, align: 'right', w: 75 * MM }) + 6;
  for (const [k, v] of [['Date', dateFr(doc.date)], ['Valable jusqu’au', doc.due_date ? dateFr(doc.due_date) : ''], ['N° bon de commande', doc.po_number]]) {
    if (!v) continue;
    text(k, metaX, right, { color: MUTED, align: 'right', w: 75 * MM - 62 });
    right += text(v, RIGHT - 56, right, { bold: true, align: 'right', w: 56 }) + 1;
  }
  y = Math.max(left, right) + 8 * MM;

  // Client
  const cw = 88 * MM;
  const cx = RIGHT - cw;
  const client = [
    { s: 'CLIENT', size: 7.6, bold: true, color: MUTED, spacing: 0.6 },
    { s: party?.name || '—', size: 10.6, bold: true, color: INK },
    ...[party?.contact_name && `À l’attention de ${party.contact_name}`, party?.address, [party?.city, party?.country].filter(Boolean).join(', '), ...(print.show_client_ice ? clientNumbers(party) : []), [party?.phone, party?.email].filter(Boolean).join('  ·  ')]
      .filter(Boolean)
      .map((s) => ({ s, size: 8.6, bold: false, color: '#3a3a40' })),
  ];
  let cy = y + 8;
  for (const c of client) cy += text(c.s, cx + 11, cy, { ...c, w: cw - 22 }) + 1;
  box(cx, y, cw, cy - y + 7);
  y = cy + 7 + 6 * MM;
  if (doc.subject) y += text(`Objet : ${doc.subject}`, PAD, y, { size: 9.4, bold: true }) + 4 * MM;

  // Lines
  const t = computeTotals(doc.lines, doc.tax_mode, doc.discount_type, doc.discount_value);
  const ttc = doc.tax_mode === 'ttc';
  const lineDiscount = doc.lines.some((/** @type {any} */ l) => l.kind === 'item' && l.discount > 0);
  const cols = [
    { label: 'Désignation', w: 0, align: /** @type {const} */ ('left') },
    { label: 'Qté', w: 36, align: /** @type {const} */ ('right') },
    { label: `P.U. ${ttc ? 'TTC' : 'HT'}`, w: 74, align: /** @type {const} */ ('right') },
    ...(lineDiscount ? [{ label: 'Remise', w: 50, align: /** @type {const} */ ('right') }] : []),
    { label: 'TVA', w: 42, align: /** @type {const} */ ('right') },
    { label: 'Total HT', w: 78, align: /** @type {const} */ ('right') },
  ];
  cols[0].w = INNER - cols.reduce((s, c) => s + c.w, 0);
  const head = () => {
    pdf.roundedRect(PAD, y, INNER, 22, 5).fill(branding.head_bg);
    let x = PAD;
    for (const c of cols) {
      text(c.label.toUpperCase(), x + 6, y + 6, { size: 7.6, bold: true, color: branding.head_text, align: c.align, w: c.w - 12 });
      x += c.w;
    }
    y += 26;
  };
  room(80);
  head();
  for (const l of doc.lines) {
    if (l.kind !== 'item') {
      const o = { size: 8.8, bold: l.kind === 'section', color: l.kind === 'section' ? branding.primary : MUTED, w: INNER - 12 };
      const s = [l.name, l.description].filter(Boolean).join('\n');
      const h = text(s, 0, 0, { ...o, dry: true }) + 10;
      room(h);
      text(s, PAD + 6, y + 4, o);
      y += h;
      rule(PAD, y, INNER);
      continue;
    }
    const net = l.qty * l.price * (1 - (l.discount || 0) / 100);
    const rate = l.exempt ? 0 : l.tax_rate || 0;
    const cells = [qty(l.qty), amount(l.price), ...(lineDiscount ? [l.discount > 0 ? pct(l.discount) : ''] : []), l.exempt ? 'Exo.' : pct(rate), amount(ttc ? net / (1 + rate / 100) : net)];
    const nw = cols[0].w - 12;
    const nameH = text(l.name, 0, 0, { size: 8.8, bold: true, w: nw, dry: true });
    const h = nameH + (l.description ? text(l.description, 0, 0, { size: 8.2, w: nw, dry: true }) + 1 : 0) + 12;
    if (room(h)) head();
    text(l.name, PAD + 6, y + 5, { size: 8.8, bold: true, w: nw });
    if (l.description) text(l.description, PAD + 6, y + 6 + nameH, { size: 8.2, color: MUTED, w: nw });
    let x = PAD + cols[0].w;
    cells.forEach((c, i) => {
      text(c, x + 4, y + 5, { size: 8.8, align: 'right', w: cols[i + 1].w - 10 });
      x += cols[i + 1].w;
    });
    y += h;
    rule(PAD, y, INNER);
  }

  // Totals
  /** @type {Array<[string, string, boolean]>} */
  const totals = [];
  if (t.discount_total > 0) {
    totals.push([`Total brut ${ttc ? 'TTC' : 'HT'}`, amount(t.subtotal), false]);
    totals.push([`Remise${doc.discount_type === 'percent' && doc.discount_value > 0 && !lineDiscount ? ` (${pct(doc.discount_value)})` : ''}`, `− ${amount(t.discount_total)}`, false]);
  }
  totals.push(['Total HT', amount(t.total_ht), true]);
  for (const x of t.taxes) totals.push([x.exempt ? 'Exonéré de TVA' : `TVA ${pct(x.rate)}${t.taxes.length > 1 ? ` sur ${amount(x.base)}` : ''}`, amount(x.amount), false]);
  const deposit = Number(doc.options?.deposit) || 0;
  y += 5 * MM;
  room((totals.length + 2) * 19 + 10);
  const tw = 80 * MM;
  const tx = RIGHT - tw;
  let ty = y;
  for (const [k, v, strong] of totals) {
    text(k, tx + 8, ty + 4, { size: 9, bold: strong, color: strong ? INK : MUTED, w: tw / 2 + 10 });
    text(v, tx + tw / 2, ty + 4, { size: 9, bold: strong, align: 'right', w: tw / 2 - 8 });
    ty += 19;
    rule(tx, ty, tw);
  }
  pdf.roundedRect(tx, ty + 1, tw, 24, 5).fill(branding.primary);
  text('Total TTC', tx + 8, ty + 7, { size: 9.4, bold: true, color: '#ffffff', w: tw / 2 });
  text(`${amount(doc.total)} ${doc.currency}`, tx + tw / 2 - 20, ty + 7, { size: 9.4, bold: true, color: '#ffffff', align: 'right', w: tw / 2 + 12 });
  ty += 29;
  if (deposit > 0) {
    text(`Acompte à la commande (${pct(deposit)})`, tx + 8, ty, { size: 8.6, bold: true, w: tw / 2 + 20 });
    text(`${amount((doc.total * deposit) / 100)} ${doc.currency}`, tx + tw / 2, ty, { size: 8.6, bold: true, align: 'right', w: tw / 2 - 8 });
    ty += 18;
  }
  let wy = y;
  if (print.show_amount_words && doc.currency === 'MAD') {
    const ww = tx - PAD - 8 * MM;
    wy += 8;
    wy += text('Arrêté le présent devis à la somme de :', PAD + 10, wy, { color: MUTED, w: ww - 20 });
    wy += text(`${dirhamsInWords(doc.total)} TTC`, PAD + 10, wy + 1, { bold: true, w: ww - 20 }) + 8;
    box(PAD, y, ww, wy - y, true);
  }
  y = Math.max(ty, wy) + 6 * MM;

  // Notes, terms, bank details
  const block = (/** @type {string} */ title, /** @type {unknown} */ body) => {
    if (!str(body).trim()) return;
    room(text(body, 0, 0, { size: 8.4, dry: true }) + 16);
    y += text(title.toUpperCase(), PAD, y, { size: 7.4, bold: true, color: MUTED, spacing: 0.6 }) + 1;
    y += text(body, PAD, y, { size: 8.4, color: '#2a2a30' }) + 8;
  };
  block('Remarques', doc.notes);
  block('Conditions', doc.terms);
  if (print.show_bank && (bank.rib || bank.iban))
    block('Coordonnées bancaires', [bank.name, bank.account_name && `Titulaire : ${bank.account_name}`, bank.rib && `RIB : ${bank.rib}`, bank.iban && `IBAN : ${bank.iban}`, bank.swift && `SWIFT : ${bank.swift}`].filter(Boolean).join('\n'));

  // Signatures
  if (print.show_signature && doc.options?.show_signature !== false) {
    const sw = 70 * MM;
    room(110);
    const x2 = RIGHT - sw;
    text('Bon pour accord', PAD, y, { bold: true, w: sw });
    text(company.name, x2, y, { bold: true, w: sw, align: 'center' });
    y += 13;
    text('Date, cachet et signature du client', PAD, y, { size: 8.2, color: MUTED, w: sw });
    text('Cachet et signature', x2, y, { size: 8.2, color: MUTED, w: sw, align: 'center' });
    y += 15;
    box(PAD, y, sw, 24 * MM, true);
    if (stamp) pdf.image(stamp, x2, y, { fit: [sw, 28 * MM], align: 'center', valign: 'center' });
  }
  foot();
  pdf.end();
  await done;
  return Buffer.concat(chunks);
}
