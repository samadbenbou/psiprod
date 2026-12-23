/**
 * The printable services contract (FR / AR / EN): letterhead, parties, numbered articles (clause library with
 * placeholders filled from the contract), timeline, pricing and payment schedule tables, signatures and stamp.
 * Used by the admin editor (live preview), the contract page, the PDF export, printing and the public share link.
 * Multi-page: paragraphs are .doc-flow (the PDF breaks between their lines), headings .doc-keep-next, signatures .doc-keep.
 */
import { Fragment, forwardRef, type CSSProperties, type ReactNode } from "react";
import { computeTotals, lineNet } from "./calc";
import { countryName, idLines, isMoroccan } from "./company-ids";
import { CONTRACT_TITLE, clauseLibrary } from "./contract-clauses";
import { amountL, arAt, dateL, dateShort, iso, isRtl, moneyL, pctL, wordsL, type DocLang } from "./doc-i18n";
import { PaperAuthQr, showsAuthQr } from "./AuthQr";
import { Bidi, Caption, INK, LINE, Letterhead, MUTED, PaperFooter, StampBox, paperStyle } from "./paper";
import type { ContractRenderData, PaymentStep } from "./types";

type L = {
  kind: string;
  number: string;
  date: string;
  between: string;
  onePart: string;
  and: string;
  otherPart: string;
  parties: string;
  agreed: string;
  article: (n: number, t: string) => string;
  phase: string;
  deliverable: string;
  due: string;
  designation: string;
  qty: string;
  unitPrice: string;
  lineTotal: string;
  totalHt: string;
  vat: (rate: string) => string;
  vatExempt: string;
  discount: string;
  totalTtc: string;
  inWords: string;
  instalment: string;
  share: string;
  amountTtc: string;
  when: string;
  total: string;
  doneAt: (place: string, date: string) => string;
  forAgency: string;
  forClient: string;
  readApproved: string;
  clientMention: string;
  stamp: string;
  signedOn: (d: string) => string;
  units: Record<string, string>;
  taxExcl: string;
  blank: string;
  quoteRef: (n: string) => string;
};

const LABELS: Record<DocLang, L> = {
  fr: {
    kind: "Contrat",
    number: "N°",
    date: "Date",
    between: "Entre les soussignés :",
    onePart: "d’une part,",
    and: "Et :",
    otherPart: "d’autre part,",
    parties: "Le Prestataire et le Client étant ci-après désignés ensemble « les Parties » et individuellement « une Partie ».",
    agreed: "Il a été convenu et arrêté ce qui suit :",
    article: (n, t) => `Article ${n} – ${t}`,
    phase: "Phase",
    deliverable: "Livrables",
    due: "Échéance",
    designation: "Désignation",
    qty: "Qté",
    unitPrice: "P.U. HT",
    lineTotal: "Total HT",
    totalHt: "Total HT",
    vat: (r) => `TVA ${r}`,
    vatExempt: "Exonéré de TVA",
    discount: "Remise",
    totalTtc: "Total TTC",
    inWords: "Soit en toutes lettres :",
    instalment: "Échéance",
    share: "%",
    amountTtc: "Montant TTC",
    when: "Exigibilité",
    total: "Total",
    doneAt: (p, d) => `Fait à ${p}, le ${d}, en deux (2) exemplaires originaux, dont un pour chaque Partie.`,
    forAgency: "Pour le Prestataire",
    forClient: "Pour le Client",
    readApproved: "« Lu et approuvé »",
    clientMention: "Signature précédée de la mention manuscrite « Lu et approuvé », et cachet",
    stamp: "Cachet et signature",
    signedOn: (d) => `Signé le ${d}`,
    units: { hour: "par heure", day: "par jour", flat: "forfaitaire" },
    taxExcl: "HT",
    blank: "………………",
    quoteRef: (n) => ` (devis n° ${n})`,
  },
  ar: {
    kind: "عقد",
    number: "رقم",
    date: "التاريخ",
    between: "بين الموقعين أسفله:",
    onePart: "من جهة،",
    and: "و:",
    otherPart: "من جهة أخرى،",
    parties: "ويشار إلى مقدم الخدمات والزبون مجتمعين باسم «الطرفين» وإلى كل منهما باسم «الطرف».",
    agreed: "وقد تم الاتفاق والتراضي على ما يلي:",
    article: (n, t) => `المادة ${n}: ${t}`,
    phase: "المرحلة",
    deliverable: "المخرجات",
    due: "تاريخ التسليم",
    designation: "البيان",
    qty: "الكمية",
    unitPrice: "الثمن الأحادي دون الرسوم",
    lineTotal: "المجموع دون الرسوم",
    totalHt: "المجموع دون احتساب الرسوم",
    vat: (r) => `الضريبة على القيمة المضافة ${r}`,
    vatExempt: "معفى من الضريبة على القيمة المضافة",
    discount: "تخفيض",
    totalTtc: "المجموع مع احتساب الرسوم",
    inWords: "",
    instalment: "القسط",
    share: "النسبة",
    amountTtc: "المبلغ مع احتساب الرسوم",
    when: "الاستحقاق",
    total: "المجموع",
    doneAt: (p, d) => `حرر ${arAt(p)} بتاريخ ${d}، في نظيرين أصليين، تسلم كل طرف نظيرا منهما.`,
    forAgency: "عن مقدم الخدمات",
    forClient: "عن الزبون",
    readApproved: "«قرئ وصودق عليه»",
    clientMention: "التوقيع مسبوقا بعبارة «قرئ وصودق عليه» بخط اليد، مع الخاتم",
    stamp: "الخاتم والتوقيع",
    signedOn: (d) => `وقع بتاريخ ${d}`,
    units: { hour: "للساعة", day: "لليوم", flat: "جزافيا" },
    taxExcl: "دون احتساب الرسوم",
    blank: "………………",
    quoteRef: (n) => ` (عرض الأثمان رقم ${n})`,
  },
  en: {
    kind: "Agreement",
    number: "No.",
    date: "Date",
    between: "Between:",
    onePart: "of the one part,",
    and: "And:",
    otherPart: "of the other part,",
    parties: "The Agency and the Client are hereinafter referred to together as the “Parties” and individually as a “Party”.",
    agreed: "It is hereby agreed as follows:",
    article: (n, t) => `${n}. ${t}`,
    phase: "Phase",
    deliverable: "Deliverables",
    due: "Due date",
    designation: "Description",
    qty: "Qty",
    unitPrice: "Unit price excl. VAT",
    lineTotal: "Total excl. VAT",
    totalHt: "Total excl. VAT",
    vat: (r) => `VAT ${r}`,
    vatExempt: "VAT exempt",
    discount: "Discount",
    totalTtc: "Total incl. VAT",
    inWords: "In words:",
    instalment: "Instalment",
    share: "%",
    amountTtc: "Amount incl. VAT",
    when: "Payable",
    total: "Total",
    doneAt: (p, d) => `Signed in ${p} on ${d}, in two (2) original copies, one for each Party.`,
    forAgency: "For the Agency",
    forClient: "For the Client",
    readApproved: "“Read and approved”",
    clientMention: "Signature preceded by the handwritten words “Read and approved”, and company stamp",
    stamp: "Stamp and signature",
    signedOn: (d) => `Signed on ${d}`,
    units: { hour: "per hour", day: "per day", flat: "flat fee" },
    taxExcl: "excl. VAT",
    blank: "………………",
    quoteRef: (n) => ` (quotation No. ${n})`,
  },
};

export const contractLabels = (lang: DocLang) => LABELS[lang];

/** Footer of every PDF / printed page: initials space and page number. */
export const CONTRACT_PAGE_FOOTER: Record<DocLang, { initials: string; page: (i: number, n: number) => string }> = {
  fr: { initials: "Paraphes :  ____________   ____________", page: (i, n) => `Page ${i} / ${n}` },
  ar: { initials: "التأشير بالأحرف الأولى:  ____________   ____________", page: (i, n) => `الصفحة ${i} من ${n}` },
  en: { initials: "Initials:  ____________   ____________", page: (i, n) => `Page ${i} / ${n}` },
};

/** Print CSS for a contract (several pages: margins, page numbers and initials in the page margin boxes). */
export function contractPrintCss(lang: DocLang, initials: boolean) {
  const f = CONTRACT_PAGE_FOOTER[lang];
  const rtl = isRtl(lang);
  const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
  const box = (side: "left" | "right", content: string) =>
    `@bottom-${side} { content: ${content}; direction: ${rtl ? "rtl" : "ltr"}; text-align: ${side}; font: 7pt "IBM Plex Sans", "IBM Plex Sans Arabic", sans-serif; color: #8c8c8c; vertical-align: middle; }`;
  const pageNo = `"${esc({ fr: "Page ", ar: "الصفحة ", en: "Page " }[lang])}" counter(page) "${lang === "ar" ? " من " : " / "}" counter(pages)`;
  return `@page { size: A4; margin: 14mm 13mm 16mm; ${initials ? box(rtl ? "right" : "left", `"${esc(f.initials)}"`) : ""} ${box(rtl ? "left" : "right", pageNo)} }
html body.psi-printing #psi-print .doc-paper.doc-contract { width: auto !important; min-height: 0 !important; padding: 0 !important; }
body.psi-printing .doc-contract .doc-keep { break-inside: avoid; }
body.psi-printing .doc-contract .doc-keep-next { break-after: avoid; }
body.psi-printing .doc-contract .doc-flow { orphans: 2; widows: 2; }`;
}

const P: CSSProperties = { margin: "0 0 2.2mm", textAlign: "justify" };

function Th({ children, end, style }: { children: ReactNode; end?: boolean; style?: CSSProperties }) {
  return <th style={{ padding: "5px 8px", fontSize: "7.6pt", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.03em", textAlign: end ? "end" : "start", whiteSpace: "nowrap", ...style }}>{children}</th>;
}
function Td({ children, end, style }: { children: ReactNode; end?: boolean; style?: CSSProperties }) {
  return <td style={{ padding: "5px 8px", borderBottom: `1px solid ${LINE}`, verticalAlign: "top", textAlign: end ? "end" : "start", fontVariantNumeric: "tabular-nums", ...style }}>{children}</td>;
}

export const ContractView = forwardRef<HTMLDivElement, { data: ContractRenderData; className?: string; style?: CSSProperties }>(function ContractView({ data, className, style }, ref) {
  const { contract: k, party, biz } = data;
  const lang: DocLang = k.lang || "fr";
  const rtl = isRtl(lang);
  const t = LABELS[lang];
  const br = biz.branding;
  const cur = k.currency;
  const lines = k.lines || [];
  const totals = computeTotals(lines, k.tax_mode, k.discount_type, k.discount_value);
  const o = k.options || {};
  const blank = t.blank;
  const company = biz.company;
  const place = biz.contract.place?.[lang] || company.city || blank;
  const rep = biz.contract.representative;
  const repTitle = biz.contract.representative_title?.[lang] || "";
  const clauses = (k.clauses && k.clauses.length ? k.clauses : clauseLibrary(lang, biz.contract.clauses)).filter((c) => c.enabled);
  const lastDue = (k.milestones || []).map((m) => m.due).filter(Boolean).sort().pop() || null;
  const deadline = k.end_date || lastDue;
  const words = o.show_words !== false ? wordsL(lang, totals.total, cur) : null;
  const extra =
    k.extra_rate > 0
      ? `${moneyL(lang, k.extra_rate, cur)} ${t.taxExcl} ${t.units[k.extra_unit] || ""}`.trim()
      : { fr: "le tarif en vigueur du Prestataire", ar: "التعريفة الجاري بها العمل لدى مقدم الخدمات", en: "the Agency’s current rates" }[lang];
  const bank = [biz.bank.name, biz.bank.rib && `RIB ${biz.bank.rib}`].filter(Boolean).join(" – ");
  const v = (s: string | null | undefined) => (s && s.trim() ? iso(lang, s.trim()) : blank);
  const vars: Record<string, string> = {
    company: v(company.name),
    company_city: v(company.city),
    client: v(party?.name),
    subject: v(k.subject),
    // one isolate per line: Latin lines keep their own direction (and brackets) inside Arabic text
    scope: k.scope?.trim()
      ? k.scope
          .trim()
          .split("\n")
          .map((line) => {
            const m = line.match(/^(\s*[–•-]\s+)(.*)$/);
            return m ? `${m[1]}${iso(lang, m[2])}` : iso(lang, line);
          })
          .join("\n")
      : blank,
    date: v(dateL(lang, k.date)),
    start_date: v(dateL(lang, k.start_date)),
    end_date: v(dateL(lang, k.end_date)),
    deadline: v(dateL(lang, deadline)),
    total_ht: v(moneyL(lang, totals.total_ht, cur)),
    total_tax: v(moneyL(lang, totals.total_tax, cur)),
    total: v(moneyL(lang, totals.total, cur)),
    total_words: words || v(moneyL(lang, totals.total, cur)),
    revisions: String(k.revisions ?? 0),
    extra_rate: v(extra),
    approval_days: String(o.approval_days ?? 5),
    acceptance_days: String(o.acceptance_days ?? 8),
    notice_days: String(o.notice_days ?? 15),
    payment_days: String(o.payment_days ?? 30),
    bank: v(bank),
    quote_ref: k.quote_number ? t.quoteRef(iso(lang, k.quote_number)) : "",
    place: v(place),
  };
  const fill = (s: string) => s.replace(/\{(\w+)\}/g, (m, key: string) => (key in vars ? vars[key] : m));

  /* ---------------------------------------------------------------- tables */
  const head: CSSProperties = { background: br.head_bg, color: br.head_text };
  const tableStyle: CSSProperties = { width: "100%", borderCollapse: "collapse", fontSize: "8.6pt", margin: "1.5mm 0 3mm", lineHeight: 1.4 };

  const milestones = (k.milestones || []).length ? (
    <table style={tableStyle}>
      <thead>
        <tr style={head}>
          <Th style={{ width: "28%" }}>{t.phase}</Th>
          <Th>{t.deliverable}</Th>
          <Th end style={{ width: "22%" }}>
            {t.due}
          </Th>
        </tr>
      </thead>
      <tbody>
        {k.milestones.map((m, i) => (
          <tr key={i}>
            <Td style={{ fontWeight: 600 }}>
              <bdi>{m.phase}</bdi>
            </Td>
            <Td style={{ whiteSpace: "pre-line" }}>
              <bdi>{m.deliverable}</bdi>
            </Td>
            <Td end style={{ whiteSpace: "nowrap" }}>
              {m.due ? dateL(lang, m.due) : "—"}
            </Td>
          </tr>
        ))}
      </tbody>
    </table>
  ) : null;

  const items = lines.filter((l) => l.kind === "item");
  const totalsBlock = (
    <table className="doc-row" style={{ width: "92mm", marginInlineStart: "auto", borderCollapse: "collapse", fontSize: "8.8pt", fontVariantNumeric: "tabular-nums", marginBottom: "2mm" }}>
      <tbody>
        {totals.discount_total > 0 && (
          <TotRow label={t.discount} value={`− ${amountL(lang, totals.discount_total)}`} />
        )}
        <TotRow label={t.totalHt} value={moneyL(lang, totals.total_ht, cur)} strong />
        {totals.taxes.map((x) => (
          <TotRow key={x.exempt ? "x" : x.rate} label={x.exempt ? t.vatExempt : t.vat(pctL(lang, x.rate))} value={moneyL(lang, x.amount, cur)} />
        ))}
        <tr>
          <td style={{ padding: "6px 10px", background: br.primary, color: "#fff", fontWeight: 800 }}>{t.totalTtc}</td>
          <td style={{ padding: "6px 10px", background: br.primary, color: "#fff", fontWeight: 800, textAlign: "end", whiteSpace: "nowrap" }}>{moneyL(lang, totals.total, cur)}</td>
        </tr>
      </tbody>
    </table>
  );
  const pricing = (
    <div>
      {o.pricing !== "total" && items.length > 0 && (
        <table style={tableStyle}>
          <thead>
            <tr style={head}>
              <Th>{t.designation}</Th>
              <Th end>{t.qty}</Th>
              <Th end>{t.unitPrice}</Th>
              <Th end>{t.lineTotal}</Th>
            </tr>
          </thead>
          <tbody>
            {lines.map((l, i) =>
              l.kind === "section" ? (
                <tr key={i}>
                  <td colSpan={4} style={{ padding: "6px 8px 3px", fontWeight: 700, color: br.primary, borderBottom: `1.5px solid ${br.primary}` }}>
                    <bdi>{l.name}</bdi>
                  </td>
                </tr>
              ) : l.kind === "note" ? (
                <tr key={i}>
                  <td colSpan={4} style={{ padding: "4px 8px", color: MUTED, fontStyle: "italic", borderBottom: `1px solid ${LINE}`, whiteSpace: "pre-line" }}>
                    <bdi>{[l.name, l.description].filter(Boolean).join("\n")}</bdi>
                  </td>
                </tr>
              ) : (
                <tr key={i}>
                  <Td>
                    <div style={{ fontWeight: 600 }}>
                      <bdi>{l.name}</bdi>
                    </div>
                    {l.description && (
                      <div style={{ color: MUTED, fontSize: "8pt", whiteSpace: "pre-line" }}>
                        <bdi>{l.description}</bdi>
                      </div>
                    )}
                  </Td>
                  <Td end style={{ whiteSpace: "nowrap" }}>
                    <bdi>
                      {String(l.qty ?? 0).replace(".", lang === "en" ? "." : ",")}
                      {l.unit ? ` ${l.unit}` : ""}
                    </bdi>
                  </Td>
                  <Td end style={{ whiteSpace: "nowrap" }}>
                    {amountL(lang, k.tax_mode === "ttc" ? (l.price || 0) / (1 + (l.exempt ? 0 : l.tax_rate || 0) / 100) : l.price)}
                  </Td>
                  <Td end style={{ whiteSpace: "nowrap" }}>
                    {amountL(lang, k.tax_mode === "ttc" ? lineNet(l) / (1 + (l.exempt ? 0 : l.tax_rate || 0) / 100) : lineNet(l))}
                  </Td>
                </tr>
              ),
            )}
          </tbody>
        </table>
      )}
      {totalsBlock}
      {words && t.inWords && (
        <p className="doc-flow" style={{ ...P, fontSize: "8.6pt", color: "#2a2a30" }}>
          {t.inWords} <strong>{words}</strong> {lang === "fr" ? "TTC" : lang === "en" ? "including VAT" : ""}.
        </p>
      )}
    </div>
  );

  const schedule = (k.payment_schedule || []).filter((p) => p.label || p.percent || p.amount);
  const stepAmount = (p: PaymentStep) => (p.percent > 0 ? Math.round(totals.total * p.percent) / 100 : p.amount || 0);
  const scheduleTable = schedule.length ? (
    <table style={tableStyle}>
      <thead>
        <tr style={head}>
          <Th>{t.instalment}</Th>
          <Th end style={{ width: "12%" }}>
            {t.share}
          </Th>
          <Th end style={{ width: "24%" }}>
            {t.amountTtc}
          </Th>
          <Th style={{ width: "24%" }}>{t.when}</Th>
        </tr>
      </thead>
      <tbody>
        {schedule.map((p, i) => (
          <tr key={i}>
            <Td style={{ fontWeight: 600 }}>
              <bdi>{p.label}</bdi>
            </Td>
            <Td end>{p.percent > 0 ? pctL(lang, p.percent) : "—"}</Td>
            <Td end style={{ whiteSpace: "nowrap" }}>
              {moneyL(lang, stepAmount(p), cur)}
            </Td>
            <Td>{/^\d{4}-\d{2}-\d{2}$/.test(p.due) ? dateL(lang, p.due) : <bdi>{p.due}</bdi>}</Td>
          </tr>
        ))}
        <tr>
          <Td style={{ fontWeight: 700 }}>{t.total}</Td>
          <Td end style={{ fontWeight: 700 }}>
            {schedule.some((p) => p.percent > 0) ? pctL(lang, schedule.reduce((a, p) => a + (p.percent || 0), 0)) : ""}
          </Td>
          <Td end style={{ fontWeight: 700, whiteSpace: "nowrap" }}>
            {moneyL(lang, schedule.reduce((a, p) => a + stepAmount(p), 0), cur)}
          </Td>
          <Td>{""}</Td>
        </tr>
      </tbody>
    </table>
  ) : null;

  const tables: Record<string, ReactNode> = { "{milestones}": milestones, "{pricing}": pricing, "{payment_schedule}": scheduleTable };

  /* ---------------------------------------------------------------- parties */
  const b = (s: ReactNode) => <strong>{s}</strong>;
  const bd = (s?: string | null) => <bdi>{s}</bdi>;
  const l = biz.legal;
  const addr = [company.address, [company.zip, company.city].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  const isPerson = party?.type === "individual";
  const pAddr = [party?.address, party?.city, isMoroccan(party?.country) ? "" : countryName(party?.country, lang)].filter(Boolean).join(", ");
  const signatory = k.client_signatory || party?.contact_name || "";
  const moroccan = isMoroccan(party?.country);
  /** Numbers of a foreign company, each with the name it has in its country. */
  const foreignIds = !isPerson && !moroccan && idLines(party, lang).map((x) => <Fragment key={x.key}>{lang === "ar" ? "، " : ", "}{x.label} {bd(x.value)}</Fragment>);
  let agency: ReactNode;
  let client: ReactNode;
  if (lang === "ar") {
    agency = (
      <>
        {b(bd(company.name))}
        {company.capital && <>، رأسمالها {bd(company.capital)}</>}، الكائن مقرها الاجتماعي بالعنوان التالي: {bd(addr || blank)}
        {l.rc && <>، المسجلة بالسجل التجاري بمدينة {bd(company.city)} تحت رقم {bd(l.rc)}</>}
        {l.ice && <>، التعريف الموحد للمقاولة {bd(l.ice)}</>}
        {l.if_number && <>، التعريف الضريبي {bd(l.if_number)}</>}
        {l.tp && <>، الضريبة المهنية {bd(l.tp)}</>}
        {l.cnss && <>، رقم الانخراط في الصندوق الوطني للضمان الاجتماعي {bd(l.cnss)}</>}، في شخص ممثلها القانوني {bd(rep || blank)} بصفته {repTitle || blank}، المؤهل قانونا لهذا الغرض،
        <br />
        ويشار إليها فيما يلي باسم {b("«مقدم الخدمات»")}،
      </>
    );
    client = (
      <>
        {b(bd(party?.name || blank))}
        {isPerson ? <>، القاطن بالعنوان التالي: {bd(pAddr || blank)}</> : <>، الكائن مقرها بالعنوان التالي: {bd(pAddr || blank)}</>}
        {foreignIds}
        {!isPerson && moroccan && party?.ice && <>، التعريف الموحد للمقاولة {bd(party.ice)}</>}
        {!isPerson && moroccan && party?.rc && <>، السجل التجاري رقم {bd(party.rc)}</>}
        {!isPerson && moroccan && party?.if_number && <>، التعريف الضريبي {bd(party.if_number)}</>}
        {!isPerson && (
          <>
            ، في شخص {bd(signatory || blank)}
            {k.client_signatory_title && <> بصفته {bd(k.client_signatory_title)}</>}
          </>
        )}
        ،
        <br />
        ويشار إليه فيما يلي باسم {b("«الزبون»")}،
      </>
    );
  } else if (lang === "en") {
    agency = (
      <>
        {b(company.name)}
        {company.capital && <>, with a share capital of {company.capital}</>}, having its registered office at {addr || blank}
        {l.rc && (
          <>
            , registered with the Trade Register of {company.city} under No. {l.rc}
          </>
        )}
        {l.ice && <>, ICE {l.ice}</>}
        {l.if_number && <>, Tax ID (IF) {l.if_number}</>}
        {l.tp && <>, Business Tax (Patente) {l.tp}</>}
        {l.cnss && <>, CNSS {l.cnss}</>}, represented by {rep || blank}
        {repTitle && <>, {repTitle}</>}, duly authorised for the purposes hereof,
        <br />
        (hereinafter the {b("“Agency”")}),
      </>
    );
    client = (
      <>
        {b(party?.name || blank)}
        {isPerson ? <>, residing at {pAddr || blank}</> : <>, having its registered office at {pAddr || blank}</>}
        {foreignIds}
        {!isPerson && moroccan && party?.ice && <>, ICE {party.ice}</>}
        {!isPerson && moroccan && party?.rc && <>, Trade Register No. {party.rc}</>}
        {!isPerson && moroccan && party?.if_number && <>, Tax ID (IF) {party.if_number}</>}
        {!isPerson && (
          <>
            , represented by {signatory || blank}
            {k.client_signatory_title && <>, {k.client_signatory_title}</>}
          </>
        )}
        ,
        <br />
        (hereinafter the {b("“Client”")}),
      </>
    );
  } else {
    agency = (
      <>
        {b(company.name)}
        {company.capital && <>, au capital de {company.capital}</>}, dont le siège social est sis {addr || blank}
        {l.rc && (
          <>
            , immatriculée au registre du commerce de {company.city} sous le n° {l.rc}
          </>
        )}
        {l.ice && <>, ICE {l.ice}</>}
        {l.if_number && <>, IF {l.if_number}</>}
        {l.tp && <>, Patente {l.tp}</>}
        {l.cnss && <>, CNSS {l.cnss}</>}, représentée par {rep || blank}
        {repTitle && <>, en sa qualité de {repTitle}</>}, dûment habilité(e) aux fins des présentes,
        <br />
        ci-après dénommée {b("« le Prestataire »")},
      </>
    );
    client = (
      <>
        {b(party?.name || blank)}
        {isPerson ? <>, demeurant {pAddr || blank}</> : <>, dont le siège social est sis {pAddr || blank}</>}
        {foreignIds}
        {!isPerson && moroccan && party?.ice && <>, ICE {party.ice}</>}
        {!isPerson && moroccan && party?.rc && <>, RC {party.rc}</>}
        {!isPerson && moroccan && party?.if_number && <>, IF {party.if_number}</>}
        {!isPerson && (
          <>
            , représentée par {signatory || blank}
            {k.client_signatory_title && <>, en sa qualité de {k.client_signatory_title}</>}
          </>
        )}
        ,
        <br />
        ci-après dénommé(e) {b("« le Client »")},
      </>
    );
  }

  const partyBox: CSSProperties = { border: `1px solid ${LINE}`, borderRadius: 8, padding: "8px 12px", textAlign: "justify", lineHeight: rtl ? 1.75 : 1.55 };
  const small: CSSProperties = { margin: "2mm 0", fontWeight: 600, fontStyle: rtl ? "normal" : "italic", color: "#2a2a30" };

  return (
    <div ref={ref} dir={rtl ? "rtl" : "ltr"} lang={lang} className={`doc-paper doc-contract ${className || ""}`} style={paperStyle(lang, style)}>
      <Letterhead
        biz={biz}
        lang={lang}
        aside={
          <>
            <div style={{ fontSize: "15pt", fontWeight: 800, color: br.primary, textTransform: rtl ? "none" : "uppercase", lineHeight: 1.15 }}>{t.kind}</div>
            <div style={{ marginTop: 4, fontSize: "10.5pt", fontWeight: 700 }}>
              {t.number} <bdi>{k.number || "—"}</bdi>
            </div>
            <div style={{ marginTop: 2, fontSize: "8.6pt", color: MUTED }}>
              {t.date} : <bdi>{dateShort(k.date)}</bdi>
            </div>
            {k.status === "signed" && k.signed_at && <div style={{ marginTop: 6, display: "inline-block", border: "1.5px solid #0f9d58", color: "#0f9d58", borderRadius: 6, padding: "1px 8px", fontSize: "8pt", fontWeight: 700 }}>{t.signedOn(dateShort(k.signed_at))}</div>}
          </>
        }
      />

      <div style={{ textAlign: "center", margin: "8mm 0 5mm" }}>
        <h1 style={{ margin: 0, fontSize: rtl ? "17pt" : "15.5pt", fontWeight: 800, letterSpacing: rtl ? 0 : "0.02em", textTransform: rtl ? "none" : "uppercase", color: INK }}>{k.title || CONTRACT_TITLE[lang]}</h1>
        {k.subject && (
          <div style={{ marginTop: 3, fontSize: "10pt", color: "#3a3a40" }}>
            <bdi>{k.subject}</bdi>
          </div>
        )}
        <div style={{ width: "22mm", height: 2.5, background: br.primary, margin: "4mm auto 0", borderRadius: 2 }} />
      </div>

      <section className="doc-keep" style={{ fontSize: "9pt" }}>
        <Caption rtl={rtl} style={{ marginBottom: "2mm" }}>{t.between}</Caption>
        <div style={partyBox}>{agency}</div>
        <p style={small}>{t.onePart}</p>
        <Caption rtl={rtl} style={{ marginBottom: "2mm" }}>{t.and}</Caption>
        <div style={partyBox}>{client}</div>
        <p style={small}>{t.otherPart}</p>
        <p style={{ ...P, margin: "2mm 0" }}>{t.parties}</p>
        <p style={{ margin: "3mm 0 1mm", fontWeight: 800, textTransform: rtl ? "none" : "uppercase", letterSpacing: rtl ? 0 : "0.03em" }}>{t.agreed}</p>
      </section>

      {clauses.map((c, i) => (
        <section key={`${c.key}-${i}`} style={{ marginTop: "3.5mm" }}>
          <h3 className="doc-keep-next" style={{ margin: "0 0 1.6mm", fontSize: rtl ? "10.6pt" : "10pt", fontWeight: 700, color: br.primary }}>
            {t.article(i + 1, c.title)}
          </h3>
          {fill(c.body)
            .split("\n")
            .map((raw, j) => {
              const s = raw.trim();
              if (!s) return null;
              const tbl = Object.keys(tables).find((key) => s === key);
              if (tbl !== undefined) return tables[tbl] ? <div key={j}>{tables[tbl]}</div> : null;
              const bullet = /^[–•-]\s+/.test(s);
              return bullet ? (
                <p key={j} className="doc-flow" style={{ ...P, margin: "0 0 1.2mm", paddingInlineStart: "5mm", textIndent: "-3.5mm" }}>
                  {"–\u00a0"}
                  <Bidi text={s.replace(/^[–•-]\s+/, "")} />
                </p>
              ) : (
                <p key={j} className="doc-flow" style={P}>
                  <Bidi text={s} />
                </p>
              );
            })}
        </section>
      ))}

      <section className="doc-keep" style={{ marginTop: "6mm", fontSize: "9pt" }}>
        <p style={{ ...P, fontWeight: 600 }}>
          <Bidi text={t.doneAt(place, dateL(lang, k.date))} />
        </p>
        <div style={{ display: "flex", gap: "8mm", marginTop: "3mm" }}>
          <div style={{ flex: 1, border: `1px solid ${LINE}`, borderRadius: 8, padding: "8px 12px", textAlign: "center" }}>
            <Caption rtl={rtl}>{t.forAgency}</Caption>
            <div style={{ marginTop: 3, fontWeight: 700 }}>{company.name}</div>
            <div style={{ color: "#3a3a40" }}>{[rep, repTitle].filter(Boolean).join(" – ") || "\u00a0"}</div>
            <div style={{ color: MUTED, fontSize: "8.2pt", marginTop: 2 }}>
              {t.readApproved} · {t.stamp}
            </div>
            <StampBox biz={biz} height="28mm" />
          </div>
          <div style={{ flex: 1, border: `1px solid ${LINE}`, borderRadius: 8, padding: "8px 12px", textAlign: "center" }}>
            <Caption rtl={rtl}>{t.forClient}</Caption>
            <div style={{ marginTop: 3, fontWeight: 700 }}>{party?.name || blank}</div>
            <div style={{ color: "#3a3a40" }}>{[k.status === "signed" && k.signer_name ? k.signer_name : signatory, k.status === "signed" && k.signer_name ? k.signer_title : k.client_signatory_title].filter(Boolean).join(" – ") || "\u00a0"}</div>
            <div style={{ color: MUTED, fontSize: "8.2pt", marginTop: 2 }}>{t.clientMention}</div>
            <div style={{ height: "28mm" }} />
          </div>
        </div>
      </section>

      {showsAuthQr(biz.print, "contract", k.verify) && (
        <div className="doc-keep" style={{ marginTop: "5mm" }}>
          <PaperAuthQr verify={k.verify} lang={lang} position={biz.print.verify_position} />
        </div>
      )}

      <PaperFooter biz={biz} />
    </div>
  );
});

function TotRow({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <tr>
      <td style={{ padding: "3.5px 10px", color: strong ? INK : MUTED, fontWeight: strong ? 700 : 400, borderBottom: `1px solid ${LINE}` }}>{label}</td>
      <td style={{ padding: "3.5px 10px", textAlign: "end", fontWeight: strong ? 700 : 500, borderBottom: `1px solid ${LINE}`, whiteSpace: "nowrap" }}>{value}</td>
    </tr>
  );
}
