// @ts-check
/**
 * Files made by the accounting: SIMPL-TVA deduction statement (XML in a ZIP), CNSS salary statement (e-BDS),
 * Excel workbooks and PDF tables. Pure functions.
 */
import { crc32, deflateRawSync } from 'node:zlib';
import PDFDocument from 'pdfkit';
import { r2 } from './accounting-engine.js';

/** @typedef {import('./accounting-liasse.js').Table} Table */

/** @param {{ name: string, data: Buffer | string }[]} files */
export function zip(files) {
  const parts = [];
  const central = [];
  let offset = 0;
  for (const f of files) {
    const raw = Buffer.isBuffer(f.data) ? f.data : Buffer.from(f.data, 'utf8');
    const name = Buffer.from(f.name, 'utf8');
    const data = deflateRawSync(raw);
    // Version, UTF-8 names, deflate, 1 January 2026 (the date is not used), checksum, sizes.
    const common = Buffer.alloc(26);
    common.writeUInt16LE(20, 0);
    common.writeUInt16LE(0x0800, 2);
    common.writeUInt16LE(8, 4);
    common.writeUInt16LE(0, 6);
    common.writeUInt16LE((46 << 9) | (1 << 5) | 1, 8);
    common.writeUInt32LE(crc32(raw), 10);
    common.writeUInt32LE(data.length, 14);
    common.writeUInt32LE(raw.length, 18);
    common.writeUInt16LE(name.length, 22);
    parts.push(Buffer.from('PK\x03\x04', 'latin1'), common, name, data);
    const tail = Buffer.alloc(14);
    tail.writeUInt32LE(offset, 10);
    central.push(Buffer.from('PK\x01\x02', 'latin1'), Buffer.from([20, 0]), common, tail, name);
    offset += 30 + name.length + data.length;
  }
  const dir = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.write('PK\x05\x06', 0, 'latin1');
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(dir.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, dir, end]);
}

// Control characters are not allowed in XML, even escaped.
// eslint-disable-next-line no-control-regex
const esc = (/** @type {unknown} */ s) => String(s ?? '').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const digits = (/** @type {unknown} */ s) => String(s ?? '').replace(/\D/g, '');

// ------------------------------------------------------------------ SIMPL-TVA

/** Payment methods of the DGI: 1 cash, 2 cheque, 3 direct debit, 4 transfer, 5 bill, 6 offset, 7 other. */
const DGI_METHOD = /** @type {Record<string, number>} */ ({ cash: 1, check: 2, direct_debit: 3, transfer: 4, lcr: 5 });

/**
 * Deduction statement (relevé de déductions) of a VAT return, and what the site would refuse.
 * @param {{ period: string, lines: import('./accounting-engine.js').VatLine[] }} v @param {string} ifNumber
 */
export function vatXml(v, ifNumber) {
  const quarter = v.period.match(/^(\d{4})-Q(\d)$/);
  const lines = v.lines.filter((l) => l.side === 'deductible');
  /** @type {{ kind: string, ref?: string, party?: string }[]} */
  const issues = [];
  const who = digits(ifNumber);
  if (!who) issues.push({ kind: 'no_company_if' });
  for (const l of lines) {
    const at = { ref: l.ref, party: l.party_name };
    if (!digits(l.if_number) && !digits(l.ice)) issues.push({ kind: 'no_supplier_id', ...at });
    else if (digits(l.ice).length !== 15) issues.push({ kind: 'bad_ice', ...at });
    if (l.vat < 0 || l.base < 0) issues.push({ kind: 'negative', ...at });
  }
  const rows = lines.map((l, i) =>
    `<rd><ord>${i + 1}</ord><num>${esc(l.ref)}</num><des>${esc(l.label || 'Achat')}</des><mht>${l.base.toFixed(2)}</mht><tva>${l.vat.toFixed(2)}</tva><ttc>${r2(l.base + l.vat).toFixed(2)}</ttc>` +
    `<refF><if>${digits(l.if_number)}</if><nom>${esc(l.party_name)}</nom><ice>${digits(l.ice)}</ice></refF><tx>${Number(l.rate).toFixed(2)}</tx><prorata>100.00</prorata><mp><id>${DGI_METHOD[l.method] || 7}</id></mp><dpai>${l.date}</dpai><dfac>${l.invoice_date}</dfac></rd>`);
  const xml = `<DeclarationReleveDeduction><identifiantFiscal>${who}</identifiantFiscal><annee>${v.period.slice(0, 4)}</annee><periode>${quarter ? quarter[2] : Number(v.period.slice(5))}</periode><regime>${quarter ? 2 : 1}</regime><releveDeductions>${rows.join('')}</releveDeductions></DeclarationReleveDeduction>`;
  return { xml: `\ufeff${xml}`, count: lines.length, issues, blocked: issues.some((i) => i.kind !== 'bad_ice') };
}

// ------------------------------------------------------------------ CNSS (Damancom, e-BDS)

const text = (/** @type {unknown} */ s, /** @type {number} */ n) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’‘]/g, "'").replace(/[^\x20-\x7e]/g, ' ').toUpperCase().slice(0, n).padEnd(n, ' ');
const int = (/** @type {number | string} */ v, /** @type {number} */ n) => String(v).padStart(n, '0').slice(-n);
const SITUATION = /** @type {Record<string, number>} */ ({ SO: 1, DE: 2, IT: 3, IL: 4, AT: 5, CS: 6, MS: 7, MP: 8 });

/** The file downloaded from Damancom: fixed lines of 260 characters. @param {string} file */
export function readPreset(file) {
  const lines = String(file || '').split(/\r?\n/).filter((l) => l.trim()).map((l) => l.replace(/^\ufeff/, '').padEnd(260, ' '));
  const a00 = lines.find((l) => l.startsWith('A00'));
  const a01 = lines.find((l) => l.startsWith('A01'));
  if (!a00 || !a01) return null;
  return {
    transfer: a00.slice(3, 17), company: a01.slice(3, 10), period: `${a01.slice(10, 14)}-${a01.slice(14, 16)}`, head: a01.slice(3, 260),
    employees: lines.filter((l) => l.startsWith('A02')).map((l) => ({ number: l.slice(16, 25), name: l.slice(25, 85), children: l.slice(85, 87), pay: l.slice(87, 93), deduct: l.slice(93, 99), net: l.slice(99, 105) })),
  };
}

/**
 * Salary statement to send back to Damancom.
 * @param {NonNullable<ReturnType<typeof readPreset>>} preset
 * @param {{ number: string, name: string, cin: string, days: number, gross: number, capped: number }[]} staff
 */
export function bdsFile(preset, staff) {
  const period = preset.period.replace('-', '');
  const id = `${preset.company}${period}`;
  const cents = (/** @type {number} */ v) => Math.round(v * 100);
  const left = new Map(staff.map((s) => [digits(s.number).padStart(9, '0'), s]));
  const z = { count: 0, children: 0, pay: 0, deduct: 0, net: 0, numbers: 0, days: 0, gross: 0, capped: 0, ctr: 0 };
  const t = { ...z };
  const e = { ...z };
  const out = [`B00${preset.transfer}B0`, `B01${preset.head}`];
  for (const a of preset.employees) {
    const s = left.get(a.number);
    left.delete(a.number);
    const code = s ? '' : 'SO';
    const days = s?.days || 0;
    const gross = cents(s?.gross || 0);
    const capped = cents(s?.capped || 0);
    const ctr = Number(a.number) + days + gross + capped + (SITUATION[code] || 0);
    out.push(`B02${id}${a.number}${a.name}${a.children}${a.pay}${a.deduct}${a.net}${int(0, 6)}${int(days, 2)}${int(gross, 13)}${int(capped, 9)}${code.padEnd(2)}${int(ctr, 19)}`);
    t.count++;
    t.children += Number(a.children) || 0;
    t.pay += Number(a.pay) || 0;
    t.deduct += Number(a.deduct) || 0;
    t.net += Number(a.net) || 0;
    t.numbers += Number(a.number);
    t.days += days;
    t.gross += gross;
    t.capped += capped;
    t.ctr += ctr;
  }
  out.push(`B03${id}${int(t.count, 6)}${int(t.children, 6)}${int(t.pay, 12)}${int(t.deduct, 12)}${int(t.net, 12)}${int(t.numbers, 15)}${int(0, 12)}${int(t.days, 6)}${int(t.gross, 15)}${int(t.capped, 13)}${int(t.ctr, 19)}`);
  for (const [number, s] of left) {
    const ctr = Number(number) + s.days + cents(s.gross) + cents(s.capped);
    out.push(`B04${id}${number}${text(s.name, 60)}${text(s.cin, 8)}${int(s.days, 2)}${int(cents(s.gross), 13)}${int(cents(s.capped), 9)}${int(ctr, 19)}`);
    e.count++;
    e.numbers += Number(number);
    e.days += s.days;
    e.gross += cents(s.gross);
    e.capped += cents(s.capped);
    e.ctr += ctr;
  }
  const recap = (/** @type {string} */ type, /** @type {typeof z[]} */ ...l) => {
    const sum = (/** @type {keyof typeof z} */ k) => l.reduce((a, x) => a + x[k], 0);
    return `${type}${id}${int(sum('count'), 6)}${int(sum('numbers'), 15)}${int(sum('days'), 6)}${int(sum('gross'), 15)}${int(sum('capped'), 13)}${int(sum('ctr'), 19)}`;
  };
  out.push(recap('B05', e), recap('B06', t, e));
  return { name: `DS_${preset.company}_${period}.txt`, data: Buffer.from(out.map((l) => l.padEnd(260, ' ')).join('\r\n') + '\r\n', 'latin1'), entrants: e.count, leavers: preset.employees.filter((a) => !staff.some((s) => digits(s.number).padStart(9, '0') === a.number)).map((a) => a.name.trim()) };
}

// ------------------------------------------------------------------ Excel and PDF

const colName = (/** @type {number} */ i) => (i < 26 ? String.fromCharCode(65 + i) : `${String.fromCharCode(64 + Math.floor(i / 26))}${String.fromCharCode(65 + (i % 26))}`);

/** One sheet per table. @param {Table[]} tables @param {string} company */
export function xlsx(tables, company) {
  /** Styles: 0 text, 1 amount, 2 bold text, 3 bold amount, 4 title. */
  const cell = (/** @type {number} */ c, /** @type {number} */ r, /** @type {number | string | null} */ v, /** @type {number} */ s) =>
    v === null || v === '' ? '' : typeof v === 'number' ? `<c r="${colName(c)}${r}" s="${s}"><v>${v}</v></c>` : `<c r="${colName(c)}${r}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
  const names = new Set();
  const list = tables.map((t) => {
    const base = `${t.no} ${t.title}`.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31).trim();
    let name = base;
    for (let i = 2; names.has(name.toLowerCase()); i++) name = `${base.slice(0, 28)} ${i}`;
    names.add(name.toLowerCase());
    let r = 0;
    const row = (/** @type {string} */ cells) => `<row r="${r}">${cells}</row>`;
    const rows = [];
    r++;
    rows.push(row(cell(0, r, `Tableau ${t.no} : ${t.title}`, 4)));
    r++;
    rows.push(row(cell(0, r, company, 0)));
    r += 2;
    rows.push(row(['', ...t.cols].map((x, i) => cell(i, r, x, 2)).join('')));
    for (const x of t.rows) {
      r++;
      const bold = x.k ? 2 : 0;
      rows.push(row(cell(0, r, x.label, bold) + x.v.map((v, i) => cell(i + 1, r, v, typeof v === 'number' ? bold + 1 : bold)).join('')));
    }
    return { name, xml: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><cols><col min="1" max="1" width="60" customWidth="1"/><col min="2" max="${Math.max(2, t.cols.length + 1)}" width="20" customWidth="1"/></cols><sheetData>${rows.join('')}</sheetData></worksheet>` };
  });
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  return zip([
    { name: '[Content_Types].xml', data: `${head}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${list.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>` },
    { name: '_rels/.rels', data: `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>` },
    { name: 'xl/workbook.xml', data: `${head}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${rel}"><sheets>${list.map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>` },
    { name: 'xl/_rels/workbook.xml.rels', data: `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${list.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${rel}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${list.length + 1}" Type="${rel}/styles" Target="styles.xml"/></Relationships>` },
    { name: 'xl/styles.xml', data: `${head}<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="14"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="5"><xf fontId="0"/><xf fontId="0" numFmtId="4" applyNumberFormat="1"/><xf fontId="1" applyFont="1"/><xf fontId="1" numFmtId="4" applyFont="1" applyNumberFormat="1"/><xf fontId="2" applyFont="1"/></cellXfs></styleSheet>` },
    ...list.map((s, i) => ({ name: `xl/worksheets/sheet${i + 1}.xml`, data: s.xml })),
  ]);
}

/** Amounts as printed on the French forms (spaces the PDF's standard font has). @param {number | string | null} v */
const printed = (v) => (v === null ? '' : typeof v === 'string' ? v : v.toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, ' '));

/** @param {Table[]} tables @param {{ name: string, ids: string, period: string }} info @param {string} [title] @returns {Promise<Buffer>} */
export function pdf(tables, info, title = 'Liasse fiscale') {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 34, bufferPages: true, info: { Title: `${title} ${info.period}`, Author: info.name } });
    /** @type {Buffer[]} */
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    const W = doc.page.width - 68;
    const bottom = doc.page.height - 48;
    tables.forEach((t, n) => {
      if (n) doc.addPage();
      const first = Math.max(150, W - t.cols.length * 80);
      const w = (W - first) / t.cols.length;
      let y = 34;
      const header = () => {
        doc.font('Helvetica').fontSize(8).fillColor('#555').text(`${info.name}   ${info.ids}`, 34, 34, { width: W }).text(`Exercice ${info.period}`, 34, 45, { width: W });
        doc.font('Helvetica-Bold').fontSize(12).fillColor('#000').text(`Tableau ${t.no} : ${t.title}`, 34, 60, { width: W });
        y = doc.y + 8;
        doc.rect(34, y, W, 24).fill('#ececec');
        doc.fillColor('#000').fontSize(7);
        t.cols.forEach((c, i) => doc.text(c, 34 + first + i * w, y + 4, { width: w - 4, align: 'right' }));
        y += 26;
      };
      header();
      if (!t.rows.length) doc.font('Helvetica').fontSize(9).text('Néant', 38, y + 4);
      for (const r of t.rows) {
        const bold = !!r.k;
        doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(8);
        const h = Math.max(doc.heightOfString(r.label, { width: first - 10 - (bold ? 0 : 8) }) + 3, 12.2);
        if (y + h > bottom) {
          doc.addPage();
          header();
          doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(8);
        }
        if (r.k === 'total') doc.rect(34, y, W, h).fill('#f4f4f4');
        doc.fillColor('#000').text(r.label, 38 + (bold ? 0 : 8), y + 2, { width: first - 10 - (bold ? 0 : 8) });
        r.v.forEach((v, i) => doc.text(printed(v), 34 + first + i * w, y + 2, { width: w - 4, align: 'right', lineBreak: false }));
        y += h;
        doc.moveTo(34, y).lineTo(34 + W, y).lineWidth(0.4).stroke('#dddddd');
      }
    });
    const range = doc.bufferedPageRange();
    for (let i = 0; i < range.count; i++) {
      doc.switchToPage(i);
      doc.page.margins.bottom = 0;
      doc.font('Helvetica').fontSize(7).fillColor('#777').text(`${i + 1} / ${range.count}`, 34, doc.page.height - 30, { width: W, align: 'right', lineBreak: false });
    }
    doc.end();
  });
}

const DOCX = 'http://schemas.openxmlformats.org/';
/**
 * A plain Word document, to complete and sign. A line starting with "# " is the title, "## " a heading.
 * @param {string[]} lines
 */
export function docx(lines) {
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const body = lines.map((l) => {
    const [, mark, text] = /** @type {RegExpMatchArray} */ (l.match(/^(#{0,2}) ?([^]*)$/));
    const size = mark === '#' ? 30 : mark ? 24 : 22;
    const para = `<w:pPr>${mark === '##' ? '<w:keepNext/>' : ''}<w:spacing w:before="${mark ? 240 : 0}" w:after="140"/><w:jc w:val="${mark === '#' ? 'center' : mark ? 'left' : 'both'}"/></w:pPr>`;
    return `<w:p>${para}<w:r><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/>${mark ? '<w:b/>' : ''}<w:sz w:val="${size}"/></w:rPr><w:t xml:space="preserve">${esc(text)}</w:t></w:r></w:p>`;
  });
  return zip([
    { name: '[Content_Types].xml', data: `${head}<Types xmlns="${DOCX}package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>` },
    { name: '_rels/.rels', data: `${head}<Relationships xmlns="${DOCX}package/2006/relationships"><Relationship Id="rId1" Type="${DOCX}officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>` },
    { name: 'word/document.xml', data: `${head}<w:document xmlns:w="${DOCX}wordprocessingml/2006/main"><w:body>${body.join('')}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1304" w:right="1304" w:bottom="1304" w:left="1304" w:header="600" w:footer="600" w:gutter="0"/></w:sectPr></w:body></w:document>` },
  ]);
}

/**
 * Minutes that approve the accounts: a meeting of the partners, or the decision of the only partner.
 * @param {{ year: string, biz: any, data: import('./accounting-liasse.js').YearData, approval: { result: number, carried: number, capital: number }, split: { reserve: number, dividends: number, kept: number } }} x
 */
export function minutes({ year, biz, data, approval, split }) {
  const m = data.meeting;
  const alone = data.partners.length === 1;
  const mad = (/** @type {number} */ v) => `${printed(v)} MAD`;
  const day = m.date ? m.date.split('-').reverse().join('/') : '…………';
  const total = data.partners.reduce((s, p) => s + p.shares, 0);
  const seat = [biz.company.address, biz.company.city].filter(Boolean).join(', ') || '…………';
  const chair = m.chair || data.partners[0]?.name || '…………';
  const loss = approval.result < 0;
  const vote = alone ? [] : ['Résultat du vote : pour ………… parts, contre ………… parts, abstentions ………… parts.'];
  const who = alone ? 'L’associé unique' : 'L’assemblée générale';
  const texts = [
    [`${who}, après examen des états de synthèse de l’exercice clos le 31/12/${year}, les approuve tels qu’ils ont été présentés. Ils font apparaître ${loss ? 'une perte nette' : 'un bénéfice net'} de ${mad(Math.abs(approval.result))}.`],
    loss
      ? [`${who} décide d’affecter la perte de ${mad(-approval.result)} au report à nouveau.`]
      : [
          `${who} décide d’affecter comme suit le résultat de l’exercice :`,
          `Bénéfice net de l’exercice : ${mad(approval.result)}`,
          `Report à nouveau antérieur : ${mad(approval.carried)}`,
          `Réserve légale : ${mad(split.reserve)}`,
          `Dividendes : ${mad(split.dividends)}`,
          `Nouveau report à nouveau : ${mad(split.kept)}`,
        ],
    [`${who} donne quitus à la gérance pour sa gestion de l’exercice ${year}.`],
    [`${who} donne tous pouvoirs au porteur d’une copie du présent document pour accomplir les formalités de dépôt et de publicité.`],
  ];
  return docx([
    `# ${biz.company.name}`,
    `Capital social : ${approval.capital > 0 ? mad(approval.capital) : biz.company.capital || '…………'}. Siège social : ${seat}. ${[biz.legal.rc && `RC ${biz.legal.rc}`, biz.legal.if_number && `IF ${biz.legal.if_number}`, biz.legal.ice && `ICE ${biz.legal.ice}`].filter(Boolean).join(', ')}`,
    alone ? `# Décision de l’associé unique du ${day}` : `# Procès-verbal de l’assemblée générale ordinaire du ${day}`,
    `## Approbation des comptes de l’exercice ${year}`,
    alone
      ? `Le ${day}, au siège social, ${data.partners[0].name}, associé unique, titulaire de la totalité des parts sociales, a pris les décisions suivantes, après avoir pris connaissance de l’inventaire, des états de synthèse et du rapport de gestion.`
      : `Le ${day}, à ${m.time || '…………'}, les associés se sont réunis au siège social, sur convocation de la gérance. La séance est présidée par ${chair}.`,
    ...(alone
      ? []
      : [
          '## Associés',
          ...(data.partners.length ? data.partners.map((p) => `${p.name} : ${p.shares} parts sociales. Présent ou représenté : …………`) : ['…………']),
          `Total des parts sociales : ${total || '…………'}. Le président constate que les associés présents ou représentés détiennent plus de la moitié des parts et que l’assemblée peut délibérer.`,
          'Le président dépose sur le bureau l’inventaire, les états de synthèse, le rapport de gestion et le texte des résolutions, adressés aux associés dans les délais légaux.',
          '## Résumé des débats',
          '…………',
        ]),
    ...texts.flatMap((t, i) => [`## ${alone ? 'Décision' : 'Résolution'} n° ${i + 1}`, ...t, ...vote]),
    alone ? 'De tout ce qui précède, le présent procès-verbal a été dressé et signé par l’associé unique.' : 'Plus rien n’étant à l’ordre du jour, la séance est levée. Le présent procès-verbal est signé par le président de séance et les associés présents.',
    `Signature : ${alone ? data.partners[0].name : chair}`,
  ]);
}
