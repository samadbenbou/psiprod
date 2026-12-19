/**
 * Texts of the HR documents in French, Arabic and English. Each builder returns the title, optional recipient/subject
 * lines and the body blocks; **bold** marks values. Values inserted in Arabic text are wrapped in Unicode isolates.
 * Wording follows Moroccan practice (Code du travail: the certificat de travail states the dates of entry and exit and
 * the positions held); no article numbers are quoted.
 */
import { arAt, dateL, iso, moneyL, wordsL } from "../biz/doc-i18n";
import type { PaperBiz } from "../biz/paper";
import type { Employee, HrLang, HrType } from "./types";
import { uiLang } from "../i18n";

export const PAYSLIP_NOTE = "Barème indicatif — à vérifier avec votre comptable.";

export type Block = { p: string } | { rows: [string, string][] } | { table: { head: string[]; rows: string[][] } };
export type HrContent = { title: string; recipient?: string[]; subject?: string; salutation?: string; blocks: Block[]; closing?: string; ack?: boolean };
export type Fields = Record<string, unknown>;

export const HR_META: Record<HrType, { label: string; icon: string; hint: string; optional?: boolean }> = {
  work_attestation: { label: "Attestation de travail", icon: "idcard", hint: "Le salarié fait partie du personnel (poste, date d’entrée)." },
  work_certificate: { label: "Certificat de travail", icon: "stamp", hint: "À la sortie : dates d’entrée et de sortie, postes occupés." },
  salary_attestation: { label: "Attestation de salaire", icon: "coins", hint: "Salaire mensuel brut / net (banque, location…)." },
  payslip: { label: "Bulletin de paie", icon: "receipt", hint: "Fiche de paie mensuelle : CNSS, AMO, IR, net à payer." },
  internship_attestation: { label: "Attestation de stage", icon: "graduation", hint: "Stage effectué : dates, service, thème." },
  leave_attestation: { label: "Attestation de congé", icon: "calendar", hint: "Congé annuel, exceptionnel, maternité, sans solde…" },
  mission_order: { label: "Ordre de mission", icon: "briefcase", hint: "Déplacement professionnel : destination, dates, transport." },
  warning: { label: "Avertissement / blâme", icon: "alert", hint: "Lettre de sanction disciplinaire.", optional: true },
  hiring_letter: { label: "Promesse d’embauche", icon: "mail", hint: "Engagement à recruter : poste, salaire, date d’entrée.", optional: true },
};

export const HR_TYPES = Object.keys(HR_META) as HrType[];

export const DOC_TITLES: Record<HrType, Record<HrLang, string>> = {
  work_attestation: { fr: "Attestation de travail", ar: "شهادة العمل", en: "Employment certificate" },
  work_certificate: { fr: "Certificat de travail", ar: "شهادة العمل (عند انتهاء العقد)", en: "Certificate of employment" },
  salary_attestation: { fr: "Attestation de salaire", ar: "شهادة الأجر", en: "Salary certificate" },
  payslip: { fr: "Bulletin de paie", ar: "ورقة الأداء", en: "Payslip" },
  internship_attestation: { fr: "Attestation de stage", ar: "شهادة التدريب", en: "Internship certificate" },
  leave_attestation: { fr: "Attestation de congé", ar: "شهادة العطلة", en: "Leave certificate" },
  mission_order: { fr: "Ordre de mission", ar: "أمر بمهمة", en: "Mission order" },
  warning: { fr: "Avertissement", ar: "إنذار", en: "Written warning" },
  hiring_letter: { fr: "Promesse d’embauche", ar: "وعد بالتشغيل", en: "Offer of employment" },
};

/* ------------------------------------------------------------------ editor fields */

export type FieldDef = {
  key: string;
  label: string;
  kind: "text" | "date" | "number" | "textarea" | "select" | "toggle" | "positions";
  options?: { value: string; label: string }[];
  hint?: string;
  /** Free text printed as is: typed in the document language (RTL in Arabic). */
  localized?: boolean;
  wide?: boolean;
};

export const LEAVE_TYPES: Record<string, Record<HrLang, string>> = {
  annual: { fr: "congé annuel payé", ar: "عطلة سنوية مؤدى عنها", en: "paid annual leave" },
  exceptional: { fr: "congé exceptionnel", ar: "رخصة استثنائية", en: "special leave" },
  maternity: { fr: "congé de maternité", ar: "إجازة الأمومة", en: "maternity leave" },
  paternity: { fr: "congé de paternité", ar: "رخصة الأبوة", en: "paternity leave" },
  sick: { fr: "congé de maladie", ar: "رخصة مرضية", en: "sick leave" },
  unpaid: { fr: "congé sans solde", ar: "عطلة بدون أجر", en: "unpaid leave" },
};

export const TRANSPORTS: Record<string, Record<HrLang, string>> = {
  company_car: { fr: "Véhicule de service", ar: "سيارة المصلحة", en: "Company vehicle" },
  personal_car: { fr: "Véhicule personnel", ar: "سيارة شخصية", en: "Personal vehicle" },
  train: { fr: "Train", ar: "القطار", en: "Train" },
  plane: { fr: "Avion", ar: "الطائرة", en: "Plane" },
  bus: { fr: "Autocar", ar: "الحافلة", en: "Coach" },
  other: { fr: "Autre", ar: "وسيلة أخرى", en: "Other" },
};

export const EXPENSES: Record<string, Record<HrLang, string>> = {
  company: { fr: "Pris en charge par la société (sur justificatifs)", ar: "على نفقة الشركة (بناء على المستندات المثبتة)", en: "Borne by the company (against receipts)" },
  per_diem: { fr: "Indemnité forfaitaire de déplacement", ar: "تعويض جزافي عن التنقل", en: "Fixed travel allowance" },
  none: { fr: "Sans frais", ar: "بدون مصاريف", en: "No expenses" },
};

const SANCTIONS: Record<string, Record<HrLang, string>> = {
  warning: { fr: "avertissement", ar: "إنذار", en: "written warning" },
  reprimand: { fr: "blâme", ar: "توبيخ", en: "reprimand" },
};

/** Select options in the admin's interface language (read when rendered, so a language switch applies). */
const opts = (m: Record<string, Record<HrLang, string>>) =>
  Object.entries(m).map(([value, l]) => ({
    value,
    get label() {
      const s = l[uiLang()] || l.fr;
      return s.charAt(0).toUpperCase() + s.slice(1);
    },
  }));

export const HR_FIELDS: Record<HrType, FieldDef[]> = {
  work_attestation: [{ key: "still_employed", label: "Toujours en poste à la date de l’attestation", kind: "toggle" }],
  work_certificate: [
    { key: "positions", label: "Postes occupés", kind: "positions", wide: true },
    { key: "free", label: "Mention « libre de tout engagement »", kind: "toggle" },
  ],
  salary_attestation: [
    { key: "gross", label: "Salaire mensuel brut (MAD)", kind: "number" },
    { key: "net", label: "Salaire mensuel net (MAD)", kind: "number", hint: "Facultatif." },
    { key: "annual", label: "Salaire annuel brut (MAD)", kind: "number", hint: "Facultatif." },
  ],
  payslip: [],
  internship_attestation: [
    { key: "start", label: "Début du stage", kind: "date" },
    { key: "end", label: "Fin du stage", kind: "date" },
    { key: "school", label: "Établissement", kind: "text", localized: true },
    { key: "field", label: "Filière", kind: "text", localized: true },
    { key: "department", label: "Service d’accueil", kind: "text", localized: true },
    { key: "tutor", label: "Encadrant", kind: "text", localized: true },
    { key: "subject", label: "Thème du stage", kind: "text", localized: true, wide: true },
    { key: "appreciation", label: "Appréciation (facultatif)", kind: "textarea", localized: true, wide: true },
  ],
  leave_attestation: [
    { key: "leave_type", label: "Type de congé", kind: "select", options: opts(LEAVE_TYPES) },
    { key: "days", label: "Nombre de jours", kind: "number" },
    { key: "from", label: "Du", kind: "date" },
    { key: "to", label: "Au (inclus)", kind: "date" },
    { key: "return", label: "Reprise du travail le", kind: "date" },
  ],
  mission_order: [
    { key: "destination", label: "Destination", kind: "text", localized: true },
    { key: "purpose", label: "Objet de la mission", kind: "text", localized: true, wide: true },
    { key: "from", label: "Date de départ", kind: "date" },
    { key: "to", label: "Date de retour", kind: "date" },
    { key: "transport", label: "Moyen de transport", kind: "select", options: opts(TRANSPORTS) },
    { key: "vehicle", label: "Immatriculation du véhicule", kind: "text" },
    { key: "expenses", label: "Frais de mission", kind: "select", options: opts(EXPENSES) },
    { key: "advance", label: "Avance sur frais (MAD)", kind: "number" },
    { key: "companions", label: "Accompagné(e) de (facultatif)", kind: "text", localized: true, wide: true },
  ],
  warning: [
    { key: "sanction", label: "Sanction", kind: "select", options: opts(SANCTIONS) },
    { key: "facts_date", label: "Date des faits", kind: "date" },
    { key: "facts", label: "Faits reprochés", kind: "textarea", localized: true, wide: true, hint: "Décrivez les faits de façon précise et objective (date, lieu, nature)." },
  ],
  hiring_letter: [
    { key: "position", label: "Poste", kind: "text", localized: true },
    { key: "contract", label: "Type de contrat", kind: "select", options: [
      { value: "cdi", label: "CDI" },
      { value: "cdd", label: "CDD" },
      { value: "anapec", label: "ANAPEC" },
      { value: "intern", label: "Stage" },
    ] },
    { key: "start", label: "Date d’entrée en fonction", kind: "date" },
    { key: "gross", label: "Salaire mensuel brut (MAD)", kind: "number" },
    { key: "trial", label: "Période d’essai", kind: "text", localized: true, hint: "Ex. 3 mois renouvelable une fois." },
    { key: "workplace", label: "Lieu de travail", kind: "text", localized: true },
    { key: "deadline", label: "Réponse attendue avant le", kind: "date" },
  ],
};

/** Default type-specific values from the employee file. */
export function defaultFields(type: HrType, e: Employee, date: string): Fields {
  switch (type) {
    case "work_attestation":
      return { still_employed: !e.end_date };
    case "work_certificate":
      return { positions: [{ title: e.job_title, from: e.start_date, to: e.end_date || date }], free: true };
    case "salary_attestation":
      return { gross: e.base_salary || 0, net: 0, annual: 0 };
    case "internship_attestation":
      return { start: e.start_date, end: e.end_date || date, school: "", field: "", department: e.department, tutor: "", subject: "", appreciation: "" };
    case "leave_attestation":
      return { leave_type: "annual", days: 0, from: date, to: date, return: "" };
    case "mission_order":
      return { destination: "", purpose: "", from: date, to: date, transport: "company_car", vehicle: "", expenses: "company", advance: 0, companions: "" };
    case "warning":
      return { sanction: "warning", facts_date: date, facts: "" };
    case "hiring_letter":
      return { position: e.job_title, contract: e.contract || "cdi", start: e.start_date || date, gross: e.base_salary || 0, trial: "", workplace: "", deadline: "" };
    default:
      return {};
  }
}

/* ------------------------------------------------------------------ texts */

const CONTRACT_L: Record<string, Record<HrLang, string>> = {
  cdi: { fr: "contrat à durée indéterminée (CDI)", ar: "عقد شغل غير محدد المدة", en: "permanent employment contract" },
  cdd: { fr: "contrat à durée déterminée (CDD)", ar: "عقد شغل محدد المدة", en: "fixed-term employment contract" },
  anapec: { fr: "contrat d’insertion (ANAPEC)", ar: "عقد إدماج (أنابيك)", en: "ANAPEC integration contract" },
  intern: { fr: "convention de stage", ar: "اتفاقية تدريب", en: "internship agreement" },
  freelance: { fr: "contrat de prestation de services", ar: "عقد تقديم خدمات", en: "services agreement" },
};

const BLANK = "……………………";
const s = (v: unknown) => (typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "");
const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : Number(v) || 0);

type Ctx = { lang: HrLang; e: Employee; f: Fields; biz: PaperBiz; date: string };

/** Grammatical forms by gender. */
function g(lang: HrLang, gender: Employee["gender"]) {
  const m = gender !== "f";
  const unknown = !gender;
  if (lang === "fr")
    return {
      civ: unknown ? "M./Mme" : m ? "M." : "Mme",
      dear: unknown ? "Madame, Monsieur" : m ? "Monsieur" : "Madame",
      e: unknown ? "(e)" : m ? "" : "e",
      il: unknown ? "Il/Elle" : m ? "Il" : "Elle",
    };
  if (lang === "en") return { civ: unknown ? "Mr/Ms" : m ? "Mr" : "Ms", dear: unknown ? "Dear Sir or Madam" : m ? "Dear Sir" : "Dear Madam", e: "", il: unknown ? "The employee" : m ? "He" : "She" };
  return { civ: m ? "السيد" : "السيدة", dear: m ? "السيد" : "السيدة", e: m ? "" : "ة", il: "" };
}

/** Company identification sentence. */
function companyLine(c: Ctx) {
  const { company: co, legal: l } = c.biz;
  const v = (x: string) => iso(c.lang, x);
  const addr = [co.address, [co.zip, co.city].filter(Boolean).join(" ")].filter(Boolean).join(", ") || BLANK;
  if (c.lang === "ar")
    return `شركة **${v(co.name)}**${co.capital ? `، رأسمالها ${v(co.capital)}` : ""}، الكائن مقرها الاجتماعي ${arAt(addr)}${l.rc ? `، المسجلة بالسجل التجاري بمدينة ${v(co.city)} تحت رقم ${v(l.rc)}` : ""}${l.ice ? `، التعريف الموحد للمقاولة ${v(l.ice)}` : ""}${l.cnss ? `، المنخرطة في الصندوق الوطني للضمان الاجتماعي تحت رقم ${v(l.cnss)}` : ""}`;
  if (c.lang === "en")
    return `**${co.name}**${co.capital ? `, a company with a share capital of ${co.capital}` : ""}, having its registered office at ${addr}${l.rc ? `, registered with the Trade Register of ${co.city} under No. ${l.rc}` : ""}${l.ice ? `, ICE ${l.ice}` : ""}${l.cnss ? `, CNSS employer No. ${l.cnss}` : ""}`;
  return `**${co.name}**${co.capital ? `, société au capital de ${co.capital}` : ""}, dont le siège social est sis ${addr}${l.rc ? `, immatriculée au registre du commerce de ${co.city} sous le n° ${l.rc}` : ""}${l.ice ? `, ICE ${l.ice}` : ""}${l.cnss ? `, affiliée à la CNSS sous le n° ${l.cnss}` : ""}`;
}

/** Employee identification (name, CIN, CNSS). */
function personLine(c: Ctx) {
  const e = c.e;
  const G = g(c.lang, e.gender);
  const v = (x: string) => iso(c.lang, x);
  if (c.lang === "ar")
    return `${G.civ} **${v(e.name || BLANK)}**${e.cin ? `، الحامل${G.e} للبطاقة الوطنية للتعريف رقم **${v(e.cin)}**` : ""}${e.cnss_number ? `، المسجل${G.e} بالصندوق الوطني للضمان الاجتماعي تحت رقم ${v(e.cnss_number)}` : ""}`;
  if (c.lang === "en") return `**${G.civ} ${e.name || BLANK}**${e.cin ? `, holder of national identity card No. **${e.cin}**` : ""}${e.cnss_number ? `, CNSS No. ${e.cnss_number}` : ""}`;
  return `**${G.civ} ${e.name || BLANK}**${e.cin ? `, titulaire de la CIN n° **${e.cin}**` : ""}${e.cnss_number ? `, immatriculé${G.e} à la CNSS sous le n° ${e.cnss_number}` : ""}`;
}

const D = (c: Ctx, v: unknown) => (s(v) ? iso(c.lang, dateL(c.lang, s(v))) : BLANK);
const M = (c: Ctx, v: number) => iso(c.lang, moneyL(c.lang, v, "MAD"));
const T = (c: Ctx, v: unknown) => (s(v) ? iso(c.lang, s(v)) : BLANK);

const FOR_LEGAL = {
  fr: (e: string) => `La présente attestation est délivrée à l’intéressé${e}, à sa demande, pour servir et valoir ce que de droit.`,
  ar: (m: boolean) => `سلمت هذه الشهادة ${m ? "للمعني بالأمر بطلب منه" : "للمعنية بالأمر بطلب منها"} للإدلاء بها عند الحاجة.`,
  en: "This certificate is issued at the employee’s request for whatever legal purpose it may serve.",
};

export function hrContent(type: HrType, c: Ctx): HrContent {
  const { lang, e, f } = c;
  const G = g(lang, e.gender);
  const m = e.gender !== "f";
  const title = DOC_TITLES[type][lang];
  const job = T(c, e.job_title);
  const contract = CONTRACT_L[e.contract]?.[lang];
  const legal = lang === "fr" ? FOR_LEGAL.fr(G.e) : lang === "ar" ? FOR_LEGAL.ar(m) : FOR_LEGAL.en;
  const intro = lang === "fr" ? `Nous soussignés, ${companyLine(c)}, ` : lang === "ar" ? `نشهد نحن الموقعين أسفله، ${companyLine(c)}، ` : `We, the undersigned, ${companyLine(c)}, `;

  switch (type) {
    case "work_attestation": {
      const still = f.still_employed !== false;
      if (lang === "ar")
        return {
          title,
          blocks: [
            { p: `${intro}أن ${personLine(c)}، ${m ? "يعمل" : "تعمل"} لدى شركتنا منذ **${D(c, e.start_date)}** بصفة **${job}**${contract ? `، في إطار ${contract}` : ""}.` },
            ...(still ? [{ p: `${m ? "ولا يزال يزاول عمله" : "ولا تزال تزاول عملها"} لدينا إلى غاية تاريخ تحرير هذه الشهادة.` }] : []),
            { p: legal },
          ],
        };
      if (lang === "en")
        return {
          title,
          blocks: [
            { p: `${intro}hereby certify that ${personLine(c)}, has been employed by our company since **${D(c, e.start_date)}** as **${job}**${contract ? ` under a ${contract}` : ""}.` },
            ...(still ? [{ p: `${G.il} is still a member of our staff as of the date of this certificate.` }] : []),
            { p: legal },
          ],
        };
      return {
        title,
        blocks: [
          { p: `${intro}attestons par la présente que ${personLine(c)}, est employé${G.e} au sein de notre société depuis le **${D(c, e.start_date)}** en qualité de **${job}**${contract ? `, dans le cadre d’un ${contract}` : ""}.` },
          ...(still ? [{ p: `${G.il} fait toujours partie de notre personnel à la date de la présente attestation.` }] : []),
          { p: legal },
        ],
      };
    }

    case "work_certificate": {
      const positions = (Array.isArray(f.positions) ? (f.positions as Record<string, string>[]) : []).filter((p) => p.title || p.from || p.to);
      const end = e.end_date || positions[positions.length - 1]?.to || "";
      const single = positions.length <= 1;
      const pTitle = single ? T(c, positions[0]?.title || e.job_title) : "";
      const table: Block = { table: { head: lang === "ar" ? ["المنصب", "من", "إلى"] : lang === "en" ? ["Position", "From", "To"] : ["Poste occupé", "Du", "Au"], rows: positions.map((p) => [s(p.title) || BLANK, D(c, p.from), D(c, p.to)]) } };
      const free = f.free !== false;
      if (lang === "ar")
        return {
          title,
          blocks: [
            { p: `${intro}أن ${personLine(c)}، قد اشتغل${m ? "" : "ت"} لدى شركتنا من **${D(c, e.start_date)}** إلى **${D(c, end)}**${single ? ` بصفة **${pTitle}**.` : "، وشغل" + (m ? "" : "ت") + " خلال هذه المدة المناصب التالية:"}` },
            ...(single ? [] : [table]),
            ...(free ? [{ p: `وقد غادر${m ? "" : "ت"} الشركة ${m ? "حرا" : "حرة"} من كل التزام.` }] : []),
            { p: `سلمت ${m ? "له" : "لها"} هذه الشهادة للإدلاء بها عند الحاجة.` },
          ],
        };
      if (lang === "en")
        return {
          title,
          blocks: [
            { p: `${intro}hereby certify that ${personLine(c)}, was employed by our company from **${D(c, e.start_date)}** to **${D(c, end)}**${single ? ` as **${pTitle}**.` : ", in the following positions:"}` },
            ...(single ? [] : [table]),
            ...(free ? [{ p: `${G.il} leaves our company free of any commitment.` }] : []),
            { p: "This certificate is issued for whatever legal purpose it may serve." },
          ],
        };
      return {
        title,
        blocks: [
          { p: `${intro}certifions que ${personLine(c)}, a été employé${G.e} au sein de notre société du **${D(c, e.start_date)}** au **${D(c, end)}**${single ? `, en qualité de **${pTitle}**.` : ", et y a occupé successivement les postes suivants :"}` },
          ...(single ? [] : [table]),
          ...(free ? [{ p: `${G.il} nous quitte libre de tout engagement.` }] : []),
          { p: "Le présent certificat est délivré pour servir et valoir ce que de droit." },
        ],
      };
    }

    case "salary_attestation": {
      const gross = n(f.gross);
      const net = n(f.net);
      const annual = n(f.annual);
      const words = wordsL(lang, gross, "MAD");
      if (lang === "ar")
        return {
          title,
          blocks: [
            { p: `${intro}أن ${personLine(c)}، ${m ? "الذي يعمل" : "التي تعمل"} لدى شركتنا منذ **${D(c, e.start_date)}** بصفة **${job}**، ${m ? "يتقاضى" : "تتقاضى"} أجرا شهريا إجماليا قدره **${M(c, gross)}**${net > 0 ? `، أي أجرا شهريا صافيا قدره **${M(c, net)}**` : ""}${annual > 0 ? `، وأجرا سنويا إجماليا قدره **${M(c, annual)}**` : ""}.` },
            { p: legal },
          ],
        };
      if (lang === "en")
        return {
          title,
          blocks: [
            { p: `${intro}hereby certify that ${personLine(c)}, employed by our company since **${D(c, e.start_date)}** as **${job}**, receives a gross monthly salary of **${M(c, gross)}**${words ? ` (${words})` : ""}${net > 0 ? `, i.e. a net monthly salary of **${M(c, net)}**` : ""}${annual > 0 ? `, and a gross annual salary of **${M(c, annual)}**` : ""}.` },
            { p: legal },
          ],
        };
      return {
        title,
        blocks: [
          { p: `${intro}attestons que ${personLine(c)}, employé${G.e} au sein de notre société depuis le **${D(c, e.start_date)}** en qualité de **${job}**, perçoit un salaire mensuel brut de **${M(c, gross)}**${words ? ` (${words})` : ""}${net > 0 ? `, soit un salaire mensuel net de **${M(c, net)}**` : ""}${annual > 0 ? `, et un salaire annuel brut de **${M(c, annual)}**` : ""}.` },
          { p: legal },
        ],
      };
    }

    case "internship_attestation": {
      const school = s(f.school);
      const field = s(f.field);
      const dept = s(f.department);
      const tutor = s(f.tutor);
      const subject = s(f.subject);
      const appr = s(f.appreciation);
      if (lang === "ar")
        return {
          title,
          blocks: [
            { p: `${intro}أن ${personLine(c)}${school ? `، ${m ? "الطالب" : "الطالبة"} ${arAt(school)}` : ""}${field ? ` (شعبة ${iso(lang, field)})` : ""}، قد ${m ? "أجرى" : "أجرت"} تدريبا داخل شركتنا${dept ? ` بمصلحة ${iso(lang, dept)}` : ""} من **${D(c, f.start)}** إلى **${D(c, f.end)}**${tutor ? `، تحت إشراف ${iso(lang, tutor)}` : ""}.` },
            ...(subject ? [{ p: `موضوع التدريب: **${iso(lang, subject)}**.` }] : []),
            ...(appr ? [{ p: appr }] : []),
            { p: `سلمت هذه الشهادة ${m ? "للمعني بالأمر" : "للمعنية بالأمر"} للإدلاء بها عند الحاجة.` },
          ],
        };
      if (lang === "en")
        return {
          title,
          blocks: [
            { p: `${intro}hereby certify that ${personLine(c)}${school ? `, a student at ${school}` : ""}${field ? ` (${field})` : ""}, completed an internship with our company${dept ? ` in the ${dept} department` : ""} from **${D(c, f.start)}** to **${D(c, f.end)}**${tutor ? `, under the supervision of ${tutor}` : ""}.` },
            ...(subject ? [{ p: `Internship topic: **${subject}**.` }] : []),
            ...(appr ? [{ p: appr }] : []),
            { p: "This certificate is issued for whatever legal purpose it may serve." },
          ],
        };
      return {
        title,
        blocks: [
          { p: `${intro}attestons que ${personLine(c)}${school ? `, étudiant${G.e} à ${school}` : ""}${field ? ` (filière ${field})` : ""}, a effectué un stage au sein de notre société${dept ? `, au service ${dept}` : ""}, du **${D(c, f.start)}** au **${D(c, f.end)}**${tutor ? `, sous l’encadrement de ${tutor}` : ""}.` },
          ...(subject ? [{ p: `Thème du stage : **${subject}**.` }] : []),
          ...(appr ? [{ p: appr }] : []),
          { p: `La présente attestation est délivrée à l’intéressé${G.e} pour servir et valoir ce que de droit.` },
        ],
      };
    }

    case "leave_attestation": {
      const kind = LEAVE_TYPES[s(f.leave_type)]?.[lang] || LEAVE_TYPES.annual[lang];
      const days = n(f.days);
      const ret = s(f.return);
      if (lang === "ar")
        return {
          title,
          blocks: [
            { p: `${intro}أن ${personLine(c)}، ${m ? "الذي يعمل" : "التي تعمل"} لدى شركتنا بصفة **${job}**، ${m ? "يستفيد" : "تستفيد"} من **${kind}**${days > 0 ? ` مدتها **${days === 1 ? "يوم واحد" : days === 2 ? "يومان" : `${iso(lang, String(days))} ${days > 2 && days < 11 ? "أيام" : "يوما"}`}**` : ""}، من **${D(c, f.from)}** إلى **${D(c, f.to)}** ضمنا${ret ? `، على أن ${m ? "يستأنف عمله" : "تستأنف عملها"} يوم **${D(c, ret)}**` : ""}.` },
            { p: legal },
          ],
        };
      if (lang === "en")
        return {
          title,
          blocks: [
            { p: `${intro}hereby certify that ${personLine(c)}, employed by our company as **${job}**, is granted **${kind}**${days > 0 ? ` of **${days} day${days > 1 ? "s" : ""}**` : ""}, from **${D(c, f.from)}** to **${D(c, f.to)}** inclusive${ret ? `, and will resume work on **${D(c, ret)}**` : ""}.` },
            { p: legal },
          ],
        };
      return {
        title,
        blocks: [
          { p: `${intro}attestons que ${personLine(c)}, employé${G.e} au sein de notre société en qualité de **${job}**, bénéficie d’un **${kind}**${days > 0 ? ` de **${String(days).replace(".", ",")} jour${days > 1 ? "s" : ""}**` : ""}, du **${D(c, f.from)}** au **${D(c, f.to)}** inclus${ret ? `. ${G.il} reprendra son travail le **${D(c, ret)}**` : ""}.` },
          { p: legal },
        ],
      };
    }

    case "mission_order": {
      const tr = TRANSPORTS[s(f.transport)]?.[lang] || "";
      const ex = EXPENSES[s(f.expenses)]?.[lang] || "";
      const adv = n(f.advance);
      const L =
        lang === "ar"
          ? ["الاسم الكامل", "المنصب", "الوجهة", "موضوع المهمة", "تاريخ الذهاب", "تاريخ العودة", "وسيلة النقل", "رقم تسجيل السيارة", "مصاريف المهمة", "تسبيق على المصاريف", "المرافقون"]
          : lang === "en"
            ? ["Full name", "Position", "Destination", "Purpose of the mission", "Departure", "Return", "Means of transport", "Vehicle registration", "Expenses", "Advance on expenses", "Accompanied by"]
            : ["Nom et prénom", "Fonction", "Destination", "Objet de la mission", "Date de départ", "Date de retour", "Moyen de transport", "Immatriculation du véhicule", "Frais de mission", "Avance sur frais", "Accompagné(e) de"];
      const rows: [string, string][] = [
        [L[0], `${G.civ} ${iso(lang, e.name || BLANK)}`],
        [L[1], job],
        [L[2], T(c, f.destination)],
        [L[3], T(c, f.purpose)],
        [L[4], D(c, f.from)],
        [L[5], D(c, f.to)],
        ...(tr ? [[L[6], tr] as [string, string]] : []),
        ...(s(f.vehicle) ? [[L[7], iso(lang, s(f.vehicle))] as [string, string]] : []),
        ...(ex ? [[L[8], ex] as [string, string]] : []),
        ...(adv > 0 ? [[L[9], M(c, adv)] as [string, string]] : []),
        ...(s(f.companions) ? [[L[10], iso(lang, s(f.companions))] as [string, string]] : []),
      ];
      if (lang === "ar")
        return {
          title,
          blocks: [{ p: `تأمر ${companyLine(c)}، ${G.civ} **${iso(lang, e.name || BLANK)}**${e.cin ? `، الحامل${G.e} للبطاقة الوطنية للتعريف رقم ${iso(lang, e.cin)}` : ""}، بالقيام بالمهمة التالية:` }, { rows }, { p: `نرجو من السلطات المدنية والعسكرية تسهيل ${m ? "مهمته" : "مهمتها"}.` }],
        };
      if (lang === "en")
        return {
          title,
          blocks: [{ p: `${companyLine(c)} hereby instructs **${G.civ} ${e.name || BLANK}**${e.cin ? `, holder of national identity card No. ${e.cin}` : ""}, to carry out the following mission:` }, { rows }, { p: "Civil and military authorities are kindly requested to facilitate the accomplishment of this mission." }],
        };
      return {
        title,
        blocks: [{ p: `${companyLine(c)} donne ordre à **${G.civ} ${e.name || BLANK}**${e.cin ? `, titulaire de la CIN n° ${e.cin}` : ""}, d’effectuer la mission suivante :` }, { rows }, { p: "Les autorités civiles et militaires sont priées de bien vouloir faciliter l’accomplissement de sa mission." }],
      };
    }

    case "warning": {
      const sanction = SANCTIONS[s(f.sanction)]?.[lang] || SANCTIONS.warning[lang];
      const facts = s(f.facts) || BLANK;
      const recipient = [`${G.civ} ${iso(lang, e.name || BLANK)}`, ...(e.job_title ? [iso(lang, e.job_title)] : []), ...(e.address ? [iso(lang, [e.address, e.city].filter(Boolean).join(", "))] : [])];
      if (lang === "ar")
        return {
          title,
          recipient,
          subject: `الموضوع: ${sanction}`,
          salutation: `${G.dear} ${iso(lang, e.name || "")}،`,
          blocks: [
            { p: `لقد عاينا بتاريخ **${D(c, f.facts_date)}** الوقائع التالية:` },
            { p: facts },
            { p: "وتشكل هذه الوقائع إخلالا بالتزاماتكم المهنية وبمقتضيات النظام الداخلي للشركة." },
            { p: `وبناء عليه، نوجه إليكم بموجب هذه الرسالة **${sanction}** يضاف إلى ملفكم الإداري.` },
            { p: "ونطلب منكم الحرص على عدم تكرار مثل هذه الوقائع، وإلا سنضطر إلى اتخاذ عقوبات أشد وفقا لمقتضيات مدونة الشغل." },
          ],
          closing: "وتقبلوا فائق التقدير والاحترام.",
          ack: true,
        };
      if (lang === "en")
        return {
          title,
          recipient,
          subject: `Subject: ${sanction.charAt(0).toUpperCase()}${sanction.slice(1)}`,
          salutation: `${G.dear},`,
          blocks: [
            { p: `On **${D(c, f.facts_date)}**, we noted the following facts:` },
            { p: facts },
            { p: "These facts constitute a breach of your professional obligations and of the company’s internal rules." },
            { p: `Accordingly, we hereby give you a **${sanction}**, which will be placed in your personnel file.` },
            { p: "We ask you to ensure that such facts do not happen again; otherwise we would have to consider more serious sanctions in accordance with the Labour Code." },
          ],
          closing: "Yours faithfully,",
          ack: true,
        };
      return {
        title,
        recipient,
        subject: `Objet : ${sanction.charAt(0).toUpperCase()}${sanction.slice(1)}`,
        salutation: `${G.dear},`,
        blocks: [
          { p: `Nous avons constaté le **${D(c, f.facts_date)}** les faits suivants :` },
          { p: facts },
          { p: "Ces faits constituent un manquement à vos obligations professionnelles et au règlement intérieur de la société." },
          { p: `En conséquence, nous vous notifions par la présente un **${sanction}**, qui sera versé à votre dossier administratif.` },
          { p: "Nous vous demandons de veiller à ce que de tels faits ne se reproduisent pas ; à défaut, nous serions amenés à envisager des sanctions plus sévères, conformément aux dispositions du Code du travail." },
        ],
        closing: `Veuillez agréer, ${G.dear}, l’expression de nos salutations distinguées.`,
        ack: true,
      };
    }

    case "hiring_letter": {
      const ctr = CONTRACT_L[s(f.contract)]?.[lang] || T(c, f.contract);
      const gross = n(f.gross);
      const L =
        lang === "ar"
          ? ["المنصب", "نوع العقد", "تاريخ بدء العمل", "مكان العمل", "الأجر الشهري الإجمالي", "فترة الاختبار"]
          : lang === "en"
            ? ["Position", "Type of contract", "Start date", "Place of work", "Gross monthly salary", "Probation period"]
            : ["Poste", "Type de contrat", "Date d’entrée en fonction", "Lieu de travail", "Rémunération mensuelle brute", "Période d’essai"];
      const rows: [string, string][] = [
        [L[0], T(c, f.position)],
        [L[1], ctr],
        [L[2], D(c, f.start)],
        [L[3], T(c, f.workplace || c.biz.company.city)],
        [L[4], gross > 0 ? M(c, gross) : BLANK],
        ...(s(f.trial) ? [[L[5], iso(lang, s(f.trial))] as [string, string]] : []),
      ];
      const recipient = [`${G.civ} ${iso(lang, e.name || BLANK)}`, ...(e.address ? [iso(lang, [e.address, e.city].filter(Boolean).join(", "))] : [])];
      const deadline = s(f.deadline);
      if (lang === "ar")
        return {
          title,
          recipient,
          subject: "الموضوع: وعد بالتشغيل",
          salutation: `${G.dear} ${iso(lang, e.name || "")}،`,
          blocks: [
            { p: `على إثر المقابلات التي أجريناها معكم، يسرنا أن نؤكد لكم رغبتنا في تشغيلكم لدى ${companyLine(c)}، وفق الشروط التالية:` },
            { rows },
            { p: `${deadline ? `يظل هذا الوعد صالحا إلى غاية **${D(c, deadline)}**. ` : ""}ويصبح نهائيا بعد توقيع عقد الشغل وتسليم الوثائق الإدارية المطلوبة.` },
            { p: "نرجو منكم إرجاع نسخة من هذه الرسالة موقعة ومذيلة بعبارة «قرئ وقبل»." },
          ],
          closing: "وتقبلوا فائق التقدير والاحترام.",
          ack: true,
        };
      if (lang === "en")
        return {
          title,
          recipient,
          subject: "Subject: Offer of employment",
          salutation: `${G.dear},`,
          blocks: [
            { p: `Following our interviews, we are pleased to confirm our intention to hire you at ${companyLine(c)}, on the following terms:` },
            { rows },
            { p: `${deadline ? `This offer is valid until **${D(c, deadline)}**. ` : ""}It will become final upon signature of the employment contract and submission of the required administrative documents.` },
            { p: "Please return a copy of this letter signed and marked “Read and accepted”." },
          ],
          closing: "Yours sincerely,",
          ack: true,
        };
      return {
        title,
        recipient,
        subject: "Objet : Promesse d’embauche",
        salutation: `${G.dear},`,
        blocks: [
          { p: `Suite à nos entretiens, nous avons le plaisir de vous confirmer notre intention de vous engager au sein de ${companyLine(c)}, aux conditions suivantes :` },
          { rows },
          { p: `${deadline ? `La présente promesse est valable jusqu’au **${D(c, deadline)}**. ` : ""}Elle deviendra définitive après la signature du contrat de travail et la remise des pièces administratives requises.` },
          { p: "Nous vous remercions de nous retourner un exemplaire de la présente, signé et revêtu de la mention « Lu et accepté »." },
        ],
        closing: `Veuillez agréer, ${G.dear}, l’expression de nos salutations distinguées.`,
        ack: true,
      };
    }

    default:
      return { title, blocks: [] };
  }
}
