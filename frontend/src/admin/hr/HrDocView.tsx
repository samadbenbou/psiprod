/**
 * Printable HR document (A4): letters (attestations, certificat de travail, ordre de mission, lettres) and the payslip.
 * Same letterhead, footer and stamp as the commercial documents; Arabic is laid out right to left.
 */
import { forwardRef, type CSSProperties, type ReactNode } from "react";
import { amountL, arAt, dateL, dateShort, iso, isRtl, monthL, pctL } from "../biz/doc-i18n";
import { PaperAuthQr, showsAuthQr } from "../biz/AuthQr";
import { Bidi, Caption, INK, LINE, Letterhead, MUTED, PaperFooter, Rich, StampBox, paperStyle, type PaperBiz } from "../biz/paper";
import type { DocVerify } from "../biz/types";
import { DOC_TITLES, hrContent } from "./templates";
import type { HrData, HrLang, HrSettings, HrType } from "./types";

export type HrRender = { type: HrType; lang: HrLang; number: string; date: string; period: string; data: HrData; verify?: DocVerify | null };

const UI = {
  fr: { ref: "Réf.", doneAt: (p: string, d: string) => `Fait à ${p}, le ${d}`, forCompany: "Pour la société", stamp: "Signature et cachet", ack: "Reçu en main propre le ……………………", ackSign: "Signature du salarié", readAccepted: "« Lu et accepté » — signature" },
  ar: { ref: "المرجع", doneAt: (p: string, d: string) => `حرر ${arAt(p)} بتاريخ ${d}`, forCompany: "عن الشركة", stamp: "التوقيع والطابع", ack: "توصلت به يدا بيد بتاريخ ……………………", ackSign: "توقيع الأجير", readAccepted: "«قرئ وقبل» — التوقيع" },
  en: { ref: "Ref.", doneAt: (p: string, d: string) => `Done at ${p}, on ${d}`, forCompany: "For the company", stamp: "Signature and stamp", ack: "Received by hand on ……………………", ackSign: "Employee’s signature", readAccepted: "“Read and accepted” — signature" },
};

export const HrDocView = forwardRef<HTMLDivElement, { doc: HrRender; biz: PaperBiz; settings: HrSettings; className?: string; style?: CSSProperties }>(function HrDocView({ doc, biz, settings, className, style }, ref) {
  const lang = doc.lang;
  const rtl = isRtl(lang);
  const u = UI[lang];
  const br = biz.branding;
  const place = doc.data.place || settings.place[lang] || biz.company.city;
  const sig = doc.data.signatory;
  const payslip = doc.type === "payslip";

  const aside = (
    <>
      {payslip && <div style={{ fontSize: rtl ? "15pt" : "14pt", fontWeight: 800, color: br.primary, textTransform: rtl ? "none" : "uppercase", lineHeight: 1.15 }}>{DOC_TITLES.payslip[lang]}</div>}
      {payslip && <div style={{ marginTop: 4, fontSize: "10.5pt", fontWeight: 700 }}>{monthL(lang, doc.period)}</div>}
      <div style={{ marginTop: payslip ? 2 : 0, fontSize: "8.6pt", color: MUTED }}>
        {u.ref} : <bdi>{doc.number || "—"}</bdi>
      </div>
    </>
  );

  return (
    <div ref={ref} dir={rtl ? "rtl" : "ltr"} lang={lang} className={`doc-paper doc-hr ${className || ""}`} style={paperStyle(lang, { fontSize: payslip ? (rtl ? "9pt" : "8.6pt") : rtl ? "12pt" : "11pt", lineHeight: payslip ? 1.45 : rtl ? 1.95 : 1.75, ...style })}>
      <Letterhead biz={biz} lang={lang} aside={aside} />
      {payslip ? (
        <Payslip doc={doc} biz={biz} settings={settings} />
      ) : (
        <Letter doc={doc} biz={biz} />
      )}
      <div style={{ marginTop: payslip ? "5mm" : "10mm", display: "flex", justifyContent: "space-between", gap: "10mm", alignItems: "flex-start" }}>
        <div style={{ flex: 1 }}>
          {!payslip && hasAck(doc) && (
            <div style={{ border: `1px solid ${LINE}`, borderRadius: 8, padding: "6px 12px", fontSize: "9pt", maxWidth: "80mm" }}>
              <div>{doc.type === "hiring_letter" ? u.readAccepted : u.ack}</div>
              {doc.type !== "hiring_letter" && <div style={{ color: MUTED, marginTop: 2 }}>{u.ackSign}</div>}
              <div style={{ height: "18mm" }} />
            </div>
          )}
        </div>
        <div style={{ width: "78mm", textAlign: "center", fontSize: payslip ? "8.6pt" : rtl ? "11pt" : "10pt" }}>
          <div style={{ fontWeight: 600 }}>
            <Bidi text={u.doneAt(place, iso(lang, dateL(lang, doc.date)))} />
          </div>
          <Caption rtl={rtl} style={{ marginTop: 6 }}>
            {u.forCompany}
          </Caption>
          {(sig.name || sig.title) && (
            <div style={{ marginTop: 2 }}>
              {sig.name && <div style={{ fontWeight: 700 }}>{sig.name}</div>}
              {sig.title && <div style={{ color: "#3a3a40" }}>{sig.title}</div>}
            </div>
          )}
          <div style={{ color: MUTED, fontSize: "8pt" }}>{u.stamp}</div>
          <StampBox biz={biz} height={payslip ? "24mm" : "32mm"} />
        </div>
      </div>
      {showsAuthQr(biz.print, "hr", doc.verify) ? (
        <div style={{ marginTop: "auto", paddingTop: "6mm" }}>
          <PaperAuthQr verify={doc.verify} lang={lang} position={biz.print.verify_position} />
          <PaperFooter biz={biz} />
        </div>
      ) : (
        <PaperFooter biz={biz} />
      )}
    </div>
  );
});

const hasAck = (doc: HrRender) => doc.type === "warning" || doc.type === "hiring_letter";

function Letter({ doc, biz }: { doc: HrRender; biz: PaperBiz }) {
  const lang = doc.lang;
  const rtl = isRtl(lang);
  const c = hrContent(doc.type, { lang, e: doc.data.employee, f: doc.data.fields || {}, biz, date: doc.date });
  const br = biz.branding;
  const P: CSSProperties = { margin: "0 0 4mm", textAlign: "justify" };
  return (
    <div>
      {c.recipient && (
        <div style={{ marginInlineStart: "auto", width: "80mm", marginTop: "8mm", lineHeight: 1.5 }}>
          {c.recipient.map((l, i) => (
            <div key={i} style={{ fontWeight: i === 0 ? 700 : 400 }}>
              <Bidi text={l} />
            </div>
          ))}
        </div>
      )}
      <div style={{ textAlign: "center", margin: c.recipient ? "8mm 0 7mm" : "16mm 0 11mm" }}>
        <h1 style={{ margin: 0, fontSize: rtl ? "20pt" : "18pt", fontWeight: 800, textTransform: rtl ? "none" : "uppercase", letterSpacing: rtl ? 0 : "0.04em", color: INK }}>{c.title}</h1>
        <div style={{ width: "24mm", height: 2.5, background: br.primary, margin: "4mm auto 0", borderRadius: 2 }} />
      </div>
      {c.subject && (
        <p style={{ ...P, fontWeight: 700 }}>
          <Bidi text={c.subject} />
        </p>
      )}
      {c.salutation && (
        <p style={P}>
          <Bidi text={c.salutation} />
        </p>
      )}
      {c.blocks.map((b, i) =>
        "p" in b ? (
          <p key={i} style={{ ...P, whiteSpace: "pre-line" }}>
            <Rich text={b.p} />
          </p>
        ) : "rows" in b ? (
          <table key={i} style={{ width: "100%", borderCollapse: "collapse", margin: "1mm 0 5mm", fontSize: "0.92em" }}>
            <tbody>
              {b.rows.map(([k, v], j) => (
                <tr key={j}>
                  <td style={{ width: "38%", padding: "5px 10px", borderBottom: `1px solid ${LINE}`, color: MUTED, fontWeight: 600, verticalAlign: "top" }}>{k}</td>
                  <td style={{ padding: "5px 10px", borderBottom: `1px solid ${LINE}`, fontWeight: 600, whiteSpace: "pre-line" }}>
                    <bdi>
                      <Bidi text={v} />
                    </bdi>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <table key={i} style={{ width: "100%", borderCollapse: "collapse", margin: "1mm 0 5mm", fontSize: "0.92em" }}>
            <thead>
              <tr style={{ background: br.head_bg, color: br.head_text }}>
                {b.table.head.map((h, j) => (
                  <th key={j} style={{ padding: "5px 10px", textAlign: "start", fontWeight: 700 }}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {b.table.rows.map((r, j) => (
                <tr key={j}>
                  {r.map((cell, k) => (
                    <td key={k} style={{ padding: "5px 10px", borderBottom: `1px solid ${LINE}` }}>
                      <bdi>
                        <Bidi text={cell} />
                      </bdi>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        ),
      )}
      {c.closing && (
        <p style={P}>
          <Bidi text={c.closing} />
        </p>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ payslip */

const PL = {
  fr: {
    employer: "Employeur", employee: "Salarié", cnssEmp: "N° CNSS employeur", ice: "ICE", name: "Nom et prénom", matricule: "Matricule", cin: "CIN", cnss: "N° CNSS", job: "Fonction", category: "Catégorie",
    hired: "Date d’embauche", seniority: "Ancienneté", years: (n: number) => `${n} an${n > 1 ? "s" : ""}`, family: "Situation familiale", deps: "Personnes à charge", contract: "Contrat",
    period: "Période", payDate: "Date de paiement", worked: "Jours travaillés", leaveTaken: "Congés pris", leaveBal: "Solde de congés", method: "Mode de paiement",
    rubric: "Rubrique", base: "Base", rate: "Taux", gain: "Gains", ded: "Retenues",
    baseSalary: "Salaire de base", absence: "Absences non rémunérées", senior: "Prime d’ancienneté", ot: (r: number) => `Heures supplémentaires +${r} %`, hours: (n: number) => `${n} h`,
    sbi: "Salaire brut imposable", cnssL: "Cotisation CNSS", amo: "Cotisation AMO", cimr: "Retraite complémentaire (CIMR)", ir: "Impôt sur le revenu (IR)",
    totals: "Totaux", net: "Net à payer", netBefore: "Salaire net", gross: "Salaire brut global", fp: "Frais professionnels", sni: "Net imposable", irGross: "IR brut", famDed: "Déductions charges de famille",
    taxCalc: "Calcul de l’IR", ytd: "Cumuls de l’année", employerCharges: "Charges patronales (pour information)", af: "Allocations familiales", tfp: "Taxe de formation professionnelle", amoEmp: "AMO (part patronale)", cnssEmpL: "CNSS (part patronale)", totalCost: "Coût total employeur",
    keep: "Bulletin à conserver sans limitation de durée.", note: "Barème indicatif — à vérifier avec votre comptable.",
    families: { "": "—", single: "Célibataire", married: "Marié(e)", divorced: "Divorcé(e)", widowed: "Veuf / veuve" } as Record<string, string>,
    methods: { transfer: "Virement", cash: "Espèces", check: "Chèque" } as Record<string, string>,
  },
  ar: {
    employer: "المشغل", employee: "الأجير", cnssEmp: "رقم الانخراط في الضمان الاجتماعي", ice: "التعريف الموحد", name: "الاسم الكامل", matricule: "رقم التسجيل", cin: "ب.و.ت", cnss: "رقم الضمان الاجتماعي", job: "المهمة", category: "الفئة",
    hired: "تاريخ التشغيل", seniority: "الأقدمية", years: (n: number) => `${n} ${n === 1 ? "سنة" : n === 2 ? "سنتان" : n <= 10 ? "سنوات" : "سنة"}`, family: "الحالة العائلية", deps: "الأشخاص المتكفل بهم", contract: "العقد",
    period: "الفترة", payDate: "تاريخ الأداء", worked: "أيام العمل", leaveTaken: "العطل المستفاد منها", leaveBal: "رصيد العطل", method: "طريقة الأداء",
    rubric: "البيان", base: "الأساس", rate: "النسبة", gain: "المستحقات", ded: "الاقتطاعات",
    baseSalary: "الأجر الأساسي", absence: "غياب غير مؤدى عنه", senior: "منحة الأقدمية", ot: (r: number) => `ساعات إضافية +${r}٪`, hours: (n: number) => `${n} ساعة`,
    sbi: "الأجر الإجمالي الخاضع للضريبة", cnssL: "اشتراك الضمان الاجتماعي", amo: "اشتراك التأمين الإجباري عن المرض", cimr: "التقاعد التكميلي", ir: "الضريبة على الدخل",
    totals: "المجموع", net: "الصافي المؤدى", netBefore: "الأجر الصافي", gross: "الأجر الإجمالي", fp: "المصاريف المهنية", sni: "الصافي الخاضع للضريبة", irGross: "الضريبة الإجمالية", famDed: "خصم الأعباء العائلية",
    taxCalc: "احتساب الضريبة على الدخل", ytd: "المجاميع السنوية", employerCharges: "تكاليف المشغل (للإخبار)", af: "التعويضات العائلية", tfp: "رسم التكوين المهني", amoEmp: "التأمين عن المرض (حصة المشغل)", cnssEmpL: "الضمان الاجتماعي (حصة المشغل)", totalCost: "الكلفة الإجمالية",
    keep: "يحتفظ بهذه الورقة دون تحديد للمدة.", note: "جدول إرشادي — يرجى التحقق منه مع المحاسب.",
    families: { "": "—", single: "أعزب / عزباء", married: "متزوج(ة)", divorced: "مطلق(ة)", widowed: "أرمل(ة)" } as Record<string, string>,
    methods: { transfer: "تحويل بنكي", cash: "نقدا", check: "شيك" } as Record<string, string>,
  },
  en: {
    employer: "Employer", employee: "Employee", cnssEmp: "Employer CNSS No.", ice: "ICE", name: "Full name", matricule: "Employee ID", cin: "ID card (CIN)", cnss: "CNSS No.", job: "Position", category: "Grade",
    hired: "Hiring date", seniority: "Seniority", years: (n: number) => `${n} year${n > 1 ? "s" : ""}`, family: "Marital status", deps: "Dependants", contract: "Contract",
    period: "Period", payDate: "Payment date", worked: "Days worked", leaveTaken: "Leave taken", leaveBal: "Leave balance", method: "Payment method",
    rubric: "Item", base: "Base", rate: "Rate", gain: "Earnings", ded: "Deductions",
    baseSalary: "Base salary", absence: "Unpaid absence", senior: "Seniority bonus", ot: (r: number) => `Overtime +${r}%`, hours: (n: number) => `${n} h`,
    sbi: "Gross taxable salary", cnssL: "CNSS contribution", amo: "AMO (health insurance)", cimr: "Supplementary pension (CIMR)", ir: "Income tax (IR)",
    totals: "Totals", net: "Net pay", netBefore: "Net salary", gross: "Total gross salary", fp: "Professional expenses", sni: "Net taxable income", irGross: "Gross income tax", famDed: "Family deductions",
    taxCalc: "Income tax calculation", ytd: "Year to date", employerCharges: "Employer contributions (for information)", af: "Family allowances", tfp: "Vocational training tax", amoEmp: "AMO (employer share)", cnssEmpL: "CNSS (employer share)", totalCost: "Total employer cost",
    keep: "Keep this payslip without time limit.", note: "Indicative scale — to be checked with your accountant.",
    families: { "": "—", single: "Single", married: "Married", divorced: "Divorced", widowed: "Widowed" } as Record<string, string>,
    methods: { transfer: "Bank transfer", cash: "Cash", check: "Cheque" } as Record<string, string>,
  },
};

function Payslip({ doc, biz, settings }: { doc: HrRender; biz: PaperBiz; settings: HrSettings }) {
  const lang = doc.lang;
  const rtl = isRtl(lang);
  const t = PL[lang];
  const e = doc.data.employee;
  const p = doc.data.payslip;
  const r = doc.data.result;
  const sc = settings.payroll;
  const br = biz.branding;
  if (!p || !r) return null;
  const a = (v: number) => amountL(lang, v);
  const box: CSSProperties = { flex: 1, border: `1px solid ${LINE}`, borderRadius: 8, padding: "6px 10px", minWidth: 0 };
  const kv = (k: string, v: ReactNode) => (
    <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
      <span style={{ color: MUTED }}>{k}</span>
      <span style={{ fontWeight: 600, textAlign: "end" }}>{v || "—"}</span>
    </div>
  );
  const cell: CSSProperties = { padding: "3.5px 8px", borderBottom: `1px solid ${LINE}` };
  const num: CSSProperties = { ...cell, textAlign: "end", whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" };
  type Row = { label: string; base?: string; rate?: string; gain?: number; ded?: number; strong?: boolean };
  const rows: Row[] = [
    { label: t.baseSalary, base: a(r.base), rate: `${a(r.worked_days).replace(/[,.]00$/, "")} / ${sc.working_days}`, gain: r.base_due },
    ...(r.seniority > 0 ? [{ label: t.senior, base: a(r.seniority_base), rate: pctL(lang, r.seniority_rate), gain: r.seniority }] : []),
    ...(r.overtime.day > 0 ? [{ label: t.ot(sc.overtime_day), base: t.hours(p.overtime_day), rate: a(r.hourly * (1 + sc.overtime_day / 100)), gain: r.overtime.day }] : []),
    ...(r.overtime.night > 0 ? [{ label: t.ot(sc.overtime_night), base: t.hours(p.overtime_night), rate: a(r.hourly * (1 + sc.overtime_night / 100)), gain: r.overtime.night }] : []),
    ...(r.overtime.rest > 0 ? [{ label: t.ot(sc.overtime_rest), base: t.hours(p.overtime_rest), rate: a(r.hourly * (1 + sc.overtime_rest / 100)), gain: r.overtime.rest }] : []),
    ...p.items.filter((i) => i.taxable && i.amount > 0).map((i) => ({ label: i.label, gain: i.amount })),
    { label: t.sbi, gain: r.sbi, strong: true },
    ...p.items.filter((i) => !i.taxable && i.amount > 0).map((i) => ({ label: i.label, gain: i.amount })),
    { label: t.cnssL, base: a(r.cnss_base), rate: pctL(lang, sc.cnss_employee), ded: r.cnss },
    { label: t.amo, base: a(r.sbi), rate: pctL(lang, sc.amo_employee), ded: r.amo },
    ...(r.cimr > 0 ? [{ label: t.cimr, base: a(r.sbi), rate: pctL(lang, p.cimr_rate), ded: r.cimr }] : []),
    { label: t.ir, base: a(r.sni), rate: pctL(lang, r.ir_rate), ded: r.ir },
    ...p.deductions.filter((d) => d.amount > 0).map((d) => ({ label: d.label, ded: d.amount })),
  ];
  const ytd = doc.data.ytd;
  const y = (k: "sbi" | "cnss" | "amo" | "ir" | "net", cur: number) => (ytd?.totals?.[k] || 0) + cur;
  const sub: CSSProperties = { fontSize: "8.2pt", fontWeight: 700, color: br.primary, margin: "0 0 2px", textTransform: rtl ? "none" : "uppercase", letterSpacing: rtl ? 0 : "0.04em" };

  return (
    <div style={{ marginTop: "6mm" }}>
      <div style={{ display: "flex", gap: "4mm" }}>
        <div style={box}>
          <Caption rtl={rtl}>{t.employer}</Caption>
          <div style={{ fontWeight: 700, marginTop: 2 }}>
            <bdi>{biz.company.name}</bdi>
          </div>
          <div style={{ color: MUTED }}>
            <bdi>{[biz.company.address, biz.company.city].filter(Boolean).join(", ")}</bdi>
          </div>
          {kv(t.cnssEmp, <bdi>{biz.legal.cnss}</bdi>)}
          {kv(t.ice, <bdi>{biz.legal.ice}</bdi>)}
        </div>
        <div style={box}>
          <Caption rtl={rtl}>{t.employee}</Caption>
          <div style={{ fontWeight: 700, marginTop: 2 }}>
            <bdi>{e.name}</bdi>
          </div>
          {kv(t.job, e.job_title && <bdi>{e.job_title}</bdi>)}
          {kv(t.matricule, <bdi>{e.matricule}</bdi>)}
          {kv(t.cin, <bdi>{e.cin}</bdi>)}
          {kv(t.cnss, <bdi>{e.cnss_number}</bdi>)}
        </div>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: "1.5mm 4mm", margin: "3mm 0", padding: "6px 10px", background: "#f6f6f8", borderRadius: 8, fontSize: "8.2pt" }}>
        {kv(t.period, monthL(lang, doc.period))}
        {kv(t.payDate, <bdi>{dateShort(p.payment_date || doc.date)}</bdi>)}
        {kv(t.hired, <bdi>{dateShort(e.start_date)}</bdi>)}
        {kv(t.seniority, t.years(r.seniority_years))}
        {kv(t.family, t.families[e.family_status] || "—")}
        {kv(t.deps, String(r.family_count))}
        {kv(t.worked, a(r.worked_days).replace(/[,.]00$/, ""))}
        {kv(t.category, e.category)}
        {kv(t.leaveTaken, p.leave_taken ? String(p.leave_taken) : "0")}
        {kv(t.leaveBal, String(p.leave_balance || 0))}
        {kv(t.method, t.methods[p.payment_method] || p.payment_method)}
        {kv("RIB", e.rib ? <bdi style={{ fontSize: "7.4pt" }}>{e.rib}</bdi> : "—")}
      </div>

      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "8.4pt" }}>
        <thead>
          <tr style={{ background: br.head_bg, color: br.head_text }}>
            <th style={{ ...cell, textAlign: "start", width: "40%" }}>{t.rubric}</th>
            <th style={{ ...cell, textAlign: "end" }}>{t.base}</th>
            <th style={{ ...cell, textAlign: "end" }}>{t.rate}</th>
            <th style={{ ...cell, textAlign: "end" }}>{t.gain}</th>
            <th style={{ ...cell, textAlign: "end" }}>{t.ded}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i} style={row.strong ? { background: "#f6f6f8", fontWeight: 700 } : undefined}>
              <td style={cell}>{row.label}</td>
              <td style={num}>{row.base || ""}</td>
              <td style={num}>{row.rate || ""}</td>
              <td style={num}>{row.gain !== undefined ? a(row.gain) : ""}</td>
              <td style={num}>{row.ded !== undefined ? a(row.ded) : ""}</td>
            </tr>
          ))}
          <tr style={{ fontWeight: 700 }}>
            <td style={{ ...cell, borderTop: `1.5px solid ${INK}` }}>{t.totals}</td>
            <td style={{ ...num, borderTop: `1.5px solid ${INK}` }} />
            <td style={{ ...num, borderTop: `1.5px solid ${INK}` }} />
            <td style={{ ...num, borderTop: `1.5px solid ${INK}` }}>{a(r.total_gains)}</td>
            <td style={{ ...num, borderTop: `1.5px solid ${INK}` }}>{a(r.total_deductions)}</td>
          </tr>
        </tbody>
      </table>

      <div style={{ display: "flex", justifyContent: "flex-end", marginTop: "2.5mm" }}>
        <div style={{ display: "flex", alignItems: "baseline", gap: "6mm", background: br.primary, color: "#fff", borderRadius: 8, padding: "6px 14px" }}>
          <span style={{ fontWeight: 700, textTransform: rtl ? "none" : "uppercase" }}>{t.net}</span>
          <span style={{ fontSize: "13pt", fontWeight: 800, fontVariantNumeric: "tabular-nums" }}>
            <bdi>{a(r.net_to_pay)} MAD</bdi>
          </span>
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: "4mm", marginTop: "4mm", fontSize: "8pt" }}>
        <div style={box}>
          <div style={sub}>{t.taxCalc}</div>
          {kv(t.gross, a(r.gross))}
          {kv(t.sbi, a(r.sbi))}
          {kv(`${t.fp} (${pctL(lang, r.fp_rate)})`, a(r.fp))}
          {kv(t.sni, a(r.sni))}
          {kv(t.irGross, a(r.ir_gross))}
          {kv(t.famDed, a(r.family_deduction))}
          {kv(t.ir, a(r.ir))}
        </div>
        <div style={box}>
          <div style={sub}>{t.ytd}</div>
          {kv(t.sbi, a(y("sbi", r.sbi)))}
          {kv(t.cnssL, a(y("cnss", r.cnss)))}
          {kv(t.amo, a(y("amo", r.amo)))}
          {kv(t.ir, a(y("ir", r.ir)))}
          {kv(t.netBefore, a(y("net", r.net)))}
        </div>
        <div style={box}>
          <div style={sub}>{t.employerCharges}</div>
          {kv(`${t.cnssEmpL} ${pctL(lang, sc.cnss_employer)}`, a(r.employer.cnss))}
          {kv(`${t.af} ${pctL(lang, sc.family_allowance)}`, a(r.employer.family_allowance))}
          {kv(`${t.tfp} ${pctL(lang, sc.training_tax)}`, a(r.employer.training_tax))}
          {kv(`${t.amoEmp} ${pctL(lang, sc.amo_employer)}`, a(r.employer.amo))}
          {kv(t.totalCost, a(r.cost))}
        </div>
      </div>
      <p style={{ margin: "3mm 0 0", fontSize: "7.6pt", color: MUTED }}>
        {t.keep}
        {settings.show_payslip_note ? ` ${t.note}` : ""}
      </p>
    </div>
  );
}
