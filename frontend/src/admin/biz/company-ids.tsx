/**
 * Company identifiers by country: which numbers exist, what they are called and what they look like.
 *
 * The columns of a client are shared by all countries and named here:
 *   rc           trade or company register number (RC, RCS, SIREN, KvK, Company number…)
 *   rc_court     where that register is kept (court, city, state, emirate…)
 *   if_number    tax number (IF, EIN, Steuernummer, NIF…)
 *   vat_number   VAT number
 *   site_number  number of the establishment (SIRET, NIS)
 *   ice, tp_number, cnss_number   Morocco only
 * Formats and control keys were compared with python-stdnum. They only warn: a wrong rule must never block a real client.
 */
import type { DocLang } from "./doc-i18n";
import type { Party } from "./types";

export type IdField = "ice" | "if_number" | "rc" | "rc_court" | "tp_number" | "cnss_number" | "vat_number" | "site_number";
/** The same text in every language, or [fr, en, ar]. */
type Text = string | [string, string, string];
type Check = "ok" | "format" | "key";
type Id = { label: Text; hint?: Text; check?: (compact: string) => Check };
type Layout = Partial<Record<IdField, Id>>;

const say = (t: Text, lang: DocLang) => (typeof t === "string" ? t : t[{ fr: 0, en: 1, ar: 2 }[lang]]);
const compact = (v: string) => v.replace(/[\s.\-/]/g, "").toUpperCase();

/* ------------------------------------------------------------------ checks */

const shape = (re: RegExp, key?: (s: string) => boolean) => (s: string): Check => (!re.test(s) ? "format" : key && !key(s) ? "key" : "ok");
const luhn = (s: string) => [...s].reverse().reduce((n, c, i) => n + (i % 2 ? [0, 2, 4, 6, 8, 1, 3, 5, 7, 9][+c] : +c), 0) % 10 === 0;
const sum = (s: string) => [...s].reduce((n, c) => n + +c, 0);
const siren = shape(/^\d{9}$/, luhn);
/** The establishments of La Poste follow their own rule. */
const siret = shape(/^\d{14}$/, (s) => (s.startsWith("356000000") ? luhn(s) || sum(s) % 5 === 0 : luhn(s) && luhn(s.slice(0, 9))));
const be = shape(/^(BE)?[01]?\d{9}$/, (s) => {
  const n = s.replace("BE", "").padStart(10, "0");
  return (Number(n.slice(0, 8)) + Number(n.slice(8))) % 97 === 0;
});
/** The last two digits of an ICE are a control key: the whole number is a multiple of 97. */
const ice = shape(/^\d{15}$/, (s) => Number(s) % 97 === 0);
const digits = (n: number) => shape(new RegExp(`^\\d{${n}}$`));

/* ------------------------------------------------------------------ labels */

const REG: Text = ["N° d’immatriculation", "Registration number", "رقم التسجيل"];
const REG_PLACE: Text = ["Lieu du registre", "Place of registration", "مكان التسجيل"];
const TAX: Text = ["N° fiscal", "Tax ID", "الرقم الضريبي"];
const VAT: Text = ["N° de TVA", "VAT number", "رقم الضريبة على القيمة المضافة"];
const DIGITS = (n: number): Text => [`${n} chiffres`, `${n} digits`, `${n} رقما`];

/** VAT numbers of Europe, after the country prefix, with an example. */
const VAT_SHAPES: Record<string, [RegExp, string]> = {
  AT: [/^U\d{8}$/, "ATU12345678"], BE: [/^[01]?\d{9}$/, "BE0123456789"], BG: [/^\d{9,10}$/, "BG123456789"], CY: [/^\d{8}[A-Z]$/, "CY12345678X"],
  CZ: [/^\d{8,10}$/, "CZ12345678"], DE: [/^\d{9}$/, "DE123456789"], DK: [/^\d{8}$/, "DK12345678"], EE: [/^\d{9}$/, "EE123456789"], ES: [/^[A-Z0-9]\d{7}[A-Z0-9]$/, "ESB12345678"],
  FI: [/^\d{8}$/, "FI12345678"], FR: [/^[A-Z0-9]{2}\d{9}$/, "FR12345678901"], GB: [/^(\d{9}|\d{12}|(GD|HA)\d{3})$/, "GB123456789"], GR: [/^\d{9}$/, "EL123456789"], HR: [/^\d{11}$/, "HR12345678901"],
  HU: [/^\d{8}$/, "HU12345678"], IE: [/^\d[A-Z0-9+*]\d{5}[A-Z]{1,2}$/, "IE1234567X"], IT: [/^\d{11}$/, "IT12345678901"], LT: [/^(\d{9}|\d{12})$/, "LT123456789"], LU: [/^\d{8}$/, "LU12345678"],
  LV: [/^\d{11}$/, "LV12345678901"], MT: [/^\d{8}$/, "MT12345678"], NL: [/^\d{9}B\d{2}$/, "NL123456789B01"], PL: [/^\d{10}$/, "PL1234567890"], PT: [/^\d{9}$/, "PT123456789"],
  RO: [/^\d{2,10}$/, "RO12345678"], SE: [/^\d{12}$/, "SE123456789001"], SI: [/^\d{8}$/, "SI12345678"], SK: [/^\d{10}$/, "SK1234567890"],
};
const VAT_KEYS: Record<string, (s: string) => boolean> = {
  BE: (s) => be(s) === "ok",
  LU: (s) => Number(s.slice(0, 6)) % 89 === Number(s.slice(6)),
  // Letters in the key are rare and follow another rule: not checked.
  FR: (s) => !/^\d+$/.test(s) || Number(`${s.slice(2)}12`) % 97 === Number(s.slice(0, 2)),
};
const vat = (code: string, label: Text = VAT): Id => {
  const [re, example] = VAT_SHAPES[code];
  const prefix = code === "GR" ? /^(EL|GR)/ : new RegExp(`^${code}`);
  return { label, hint: example, check: (s) => shape(re, VAT_KEYS[code])(s.replace(prefix, "")) };
};

const RCCM: Text = ["RCCM", "Trade register (RCCM)", "السجل التجاري (RCCM)"];
/** The identifiers a company of that country has, most important first. */
const LAYOUTS: Record<string, Layout> = {
  MA: {
    ice: { label: ["ICE", "ICE", "ICE التعريف الموحد للمقاولة"], hint: DIGITS(15), check: ice },
    if_number: { label: ["Identifiant fiscal (IF)", "Tax ID (IF)", "التعريف الضريبي (IF)"] },
    rc: { label: ["Registre de commerce (RC)", "Trade register (RC)", "السجل التجاري (RC)"] },
    rc_court: { label: ["Tribunal du RC", "RC court", "محكمة السجل التجاري"] },
    tp_number: { label: ["Taxe professionnelle", "Business tax (TP)", "الرسم المهني"] },
    cnss_number: { label: ["CNSS", "CNSS", "الضمان الاجتماعي (CNSS)"] },
  },
  FR: {
    site_number: { label: "SIRET", hint: DIGITS(14), check: siret },
    rc: { label: "SIREN", hint: DIGITS(9), check: siren },
    vat_number: vat("FR", ["N° TVA intracommunautaire", "VAT number", "رقم الضريبة على القيمة المضافة"]),
    rc_court: { label: ["Ville du RCS", "RCS city", "مدينة السجل التجاري (RCS)"] },
  },
  LU: {
    vat_number: vat("LU"),
    rc: { label: ["N° RCS Luxembourg", "RCS Luxembourg number", "رقم السجل التجاري (RCS)"], hint: "B123456", check: shape(/^[A-Z]{1,2}\d{1,6}$/) },
    if_number: { label: ["Matricule national", "National ID number (matricule)", "الرقم الوطني (matricule)"], hint: ["11 chiffres (13 pour un indépendant)", "11 digits (13 for a sole trader)", "11 رقما (13 للمستقلين)"], check: shape(/^(\d{11}|\d{13})$/) },
  },
  BE: { rc: { label: ["N° d’entreprise (BCE)", "Enterprise number (BCE)", "رقم المقاولة (BCE)"], hint: "0123.456.789", check: be }, vat_number: vat("BE") },
  CH: {
    rc: { label: ["IDE (UID)", "UID", "UID"], hint: "CHE-123.456.789", check: shape(/^CHE\d{9}$/) },
    vat_number: { label: VAT, hint: "CHE-123.456.789 TVA", check: shape(/^CHE\d{9}(TVA|MWST|IVA)?$/) },
    rc_court: { label: ["Canton", "Canton", "الكانتون"] },
  },
  DE: {
    vat_number: vat("DE", ["N° de TVA (USt-IdNr.)", "VAT number (USt-IdNr.)", "رقم الضريبة على القيمة المضافة (USt-IdNr.)"]),
    rc: { label: ["Registre du commerce (HRB / HRA)", "Commercial register (HRB / HRA)", "السجل التجاري (HRB / HRA)"], hint: "HRB 12345" },
    rc_court: { label: ["Tribunal (Amtsgericht)", "Court (Amtsgericht)", "المحكمة (Amtsgericht)"] },
    if_number: { label: ["N° fiscal (Steuernummer)", "Tax number (Steuernummer)", "الرقم الضريبي (Steuernummer)"] },
  },
  ES: { if_number: { label: "NIF", hint: "B12345678", check: shape(/^[A-Z0-9]\d{7}[A-Z0-9]$/) }, vat_number: vat("ES", ["N° de TVA (NIF-IVA)", "VAT number (NIF-IVA)", "رقم الضريبة على القيمة المضافة (NIF-IVA)"]), rc: { label: "Registro Mercantil" } },
  IT: { vat_number: vat("IT", ["N° de TVA (Partita IVA)", "VAT number (Partita IVA)", "رقم الضريبة على القيمة المضافة (Partita IVA)"]), if_number: { label: "Codice fiscale" }, rc: { label: "REA" } },
  NL: { rc: { label: "KvK", hint: DIGITS(8), check: digits(8) }, vat_number: vat("NL", ["N° de TVA (btw-id)", "VAT number (btw-id)", "رقم الضريبة على القيمة المضافة (btw-id)"]) },
  PT: { if_number: { label: "NIPC / NIF", hint: DIGITS(9), check: digits(9) }, vat_number: vat("PT") },
  GB: { rc: { label: ["Company number", "Company number", "رقم الشركة (Company number)"], hint: "01234567", check: shape(/^([A-Z]{2}\d{6}|\d{8})$/) }, vat_number: vat("GB"), if_number: { label: "UTR", hint: DIGITS(10), check: digits(10) } },
  IE: { rc: { label: ["Company number (CRO)", "Company number (CRO)", "رقم الشركة (CRO)"] }, vat_number: vat("IE") },
  US: {
    if_number: { label: ["EIN (Federal Tax ID)", "EIN (Federal Tax ID)", "الرقم الضريبي الفدرالي (EIN)"], hint: "12-3456789", check: digits(9) },
    rc_court: { label: ["État d’immatriculation", "State of incorporation", "ولاية التسجيل"], hint: "Delaware" },
    rc: { label: ["N° de dossier de l’État (File number)", "State file number", "رقم الملف لدى الولاية"] },
  },
  CA: {
    if_number: { label: ["N° d’entreprise (NE / BN)", "Business Number (BN)", "رقم المقاولة (BN)"], hint: DIGITS(9), check: shape(/^\d{9}([A-Z]{2}\d{4})?$/) },
    vat_number: { label: ["N° TPS / TVH", "GST / HST number", "رقم GST / HST"], hint: "123456789 RT0001", check: shape(/^\d{9}RT\d{4}$/) },
    rc: { label: ["N° de société", "Corporation number", "رقم الشركة"] },
    rc_court: { label: ["Province", "Province", "المقاطعة"] },
  },
  AE: { rc: { label: ["Licence commerciale (Trade licence)", "Trade licence", "الرخصة التجارية"] }, vat_number: { label: ["N° de TVA (TRN)", "VAT number (TRN)", "رقم التسجيل الضريبي (TRN)"], hint: DIGITS(15), check: digits(15) }, rc_court: { label: ["Émirat / zone franche", "Emirate / free zone", "الإمارة / المنطقة الحرة"] } },
  SA: { rc: { label: ["Registre commercial (CR)", "Commercial registration (CR)", "السجل التجاري (CR)"], hint: DIGITS(10), check: digits(10) }, vat_number: { label: ["N° de TVA", "VAT number", "الرقم الضريبي"], hint: DIGITS(15), check: digits(15) } },
  QA: { rc: { label: ["Registre commercial (CR)", "Commercial registration (CR)", "السجل التجاري (CR)"] }, if_number: { label: ["N° fiscal (TIN)", "Tax number (TIN)", "الرقم الضريبي (TIN)"] } },
  DZ: { if_number: { label: ["NIF", "Tax ID (NIF)", "رقم التعريف الجبائي (NIF)"] }, rc: { label: ["Registre de commerce (RC)", "Trade register (RC)", "السجل التجاري (RC)"] }, site_number: { label: ["NIS", "Statistics ID (NIS)", "رقم التعريف الإحصائي (NIS)"] } },
  TN: { if_number: { label: ["Matricule fiscal", "Tax ID (matricule fiscal)", "المعرف الجبائي"] }, rc: { label: ["Registre national des entreprises (RNE)", "Business register (RNE)", "السجل الوطني للمؤسسات (RNE)"] } },
  SN: { if_number: { label: "NINEA" }, rc: { label: RCCM } },
  CI: { if_number: { label: ["Compte contribuable (NCC)", "Taxpayer number (NCC)", "رقم الملزم (NCC)"] }, rc: { label: RCCM } },
};
const SAME: Record<string, string> = { GP: "FR", MQ: "FR", GF: "FR", RE: "FR", YT: "FR" };
const generic = (code: string): Layout => ({ rc: { label: REG }, vat_number: VAT_SHAPES[code] ? vat(code) : { label: VAT }, if_number: { label: TAX }, rc_court: { label: REG_PLACE } });

/* ------------------------------------------------------------------ countries */

const COMMON = ["MA", "FR", "LU", "BE", "CH", "ES", "DE", "GB", "US", "CA", "AE", "SA"];
const CODES =
  "AD AE AF AG AI AL AM AO AR AT AU AW AZ BA BB BD BE BF BG BH BI BJ BM BN BO BR BS BT BW BY BZ CA CD CF CG CH CI CL CM CN CO CR CU CV CW CY CZ DE DJ DK DM DO DZ EC EE EG ER ES ET FI FJ FR GA GB GD GE GF GG GH GI GM GN GP GQ GR GT GW GY HK HN HR HT HU ID IE IL IM IN IQ IR IS IT JE JM JO JP KE KG KH KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MG MK ML MM MN MO MQ MR MT MU MV MW MX MY MZ NA NC NE NG NI NL NO NP NZ OM PA PE PF PG PH PK PL PR PS PT PY QA RE RO RS RU RW SA SB SC SD SE SG SI SK SL SM SN SO SR SS ST SV SY SZ TD TG TH TJ TL TM TN TO TR TT TW TZ UA UG US UY UZ VA VC VE VG VN VU WS XK YE YT ZA ZM ZW".split(" ");
const ALIASES: Record<string, string> = { usa: "US", etatsunisdamerique: "US", unitedstatesofamerica: "US", amerique: "US", uk: "GB", angleterre: "GB", england: "GB", grandebretagne: "GB", greatbritain: "GB", uae: "AE", emirats: "AE", dubai: "AE", hollande: "NL", holland: "NL", ksa: "SA", المغرب: "MA" };

const names: Partial<Record<DocLang, Intl.DisplayNames>> = {};
const nameOf = (code: string, lang: DocLang) => (names[lang] ??= new Intl.DisplayNames([lang], { type: "region" })).of(code) || code;
const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}]/gu, "");
let index: Map<string, string> | null = null;

/** ISO code of a country stored as text (in French, English or Arabic, or a code); "" when unknown. */
export function countryCode(country?: string | null): string {
  const key = plain(country || "");
  if (!key) return "";
  if (!index) {
    index = new Map();
    for (const c of CODES) for (const k of [c.toLowerCase(), ...(["fr", "en", "ar"] as const).map((l) => plain(nameOf(c, l)))]) index.set(k, c);
    for (const [k, c] of Object.entries(ALIASES)) index.set(plain(k), c);
  }
  return index.get(key) || "";
}
/** What is stored for a country: its French name, as in the existing files. */
export const storedCountry = (code: string) => (CODES.includes(code) ? nameOf(code, "fr") : "");
/** Country in the language of the reader; free text stays as it was typed. */
export const countryName = (country: string | null | undefined, lang: DocLang) => {
  const code = countryCode(country);
  return code ? nameOf(code, lang) : country || "";
};

/** Options of a country list, the usual ones first. A country typed by hand before this list existed stays selectable. */
export function CountryOptions({ value, lang }: { value?: string | null; lang: DocLang }) {
  const option = (c: string) => (
    <option key={c} value={c}>
      {nameOf(c, lang)}
    </option>
  );
  const rest = CODES.filter((c) => !COMMON.includes(c)).sort((a, b) => nameOf(a, lang).localeCompare(nameOf(b, lang), lang));
  return (
    <>
      {!countryCode(value) && <option value="">{value || "—"}</option>}
      {COMMON.map(option)}
      <option disabled>──────────</option>
      {rest.map(option)}
    </>
  );
}

/* ------------------------------------------------------------------ identifiers of a client */

type WithIds = Partial<Pick<Party, IdField | "country">>;
const ALL: IdField[] = ["ice", "if_number", "rc", "rc_court", "tp_number", "cnss_number", "vat_number", "site_number"];
const layoutOf = (country?: string | null): Layout => {
  const code = countryCode(country);
  // No country at all: a Moroccan file from before the country list.
  if (!code && !country?.trim()) return LAYOUTS.MA;
  return LAYOUTS[SAME[code] || code] || generic(code);
};
const FALLBACK: Layout = { ...LAYOUTS.MA, ...generic(""), site_number: { label: ["N° d’établissement", "Establishment number", "رقم المؤسسة"] } };

/** Identifiers to show for a client: those of its country, then any other number already in the file, so that nothing is hidden. */
export function idFields(p: WithIds): IdField[] {
  const own = Object.keys(layoutOf(p.country)) as IdField[];
  return [...own, ...ALL.filter((k) => !own.includes(k) && p[k])];
}
const idOf = (country: string | null | undefined, k: IdField) => layoutOf(country)[k] || FALLBACK[k]!;
export const idLabel = (country: string | null | undefined, k: IdField, lang: DocLang) => say(idOf(country, k).label, lang);
export const idHint = (country: string | null | undefined, k: IdField, lang: DocLang) => say(idOf(country, k).hint || "", lang);
export const checkId = (country: string | null | undefined, k: IdField, v?: string | null): Check | "empty" => (compact(v || "") ? layoutOf(country)[k]?.check?.(compact(v!)) || "ok" : "empty");
export const isMoroccan = (country?: string | null) => layoutOf(country) === LAYOUTS.MA;

/** Long numbers in groups, easier to read and to copy by hand. */
export function formatId(k: IdField, v: string): string {
  if (k === "ice" && /^\d{15}$/.test(v)) return `${v.slice(0, 9)} ${v.slice(9, 13)} ${v.slice(13)}`;
  if (k === "site_number" && /^\d{14}$/.test(v)) return `${v.slice(0, 3)} ${v.slice(3, 6)} ${v.slice(6, 9)} ${v.slice(9)}`;
  return v;
}

/** The place of the register is only worth a line in the countries whose layout asks for it. */
const linesOf = (p: WithIds) => idFields(p).filter((k) => k !== "rc_court" || layoutOf(p.country).rc_court);

/** "Label number" lines of a client, for quotes, invoices and contracts. */
export function idLines(p: WithIds | null | undefined, lang: DocLang, fields: IdField[] = linesOf(p || {})): { key: IdField; label: string; value: string }[] {
  return p ? fields.filter((k) => p[k]).map((k) => ({ key: k, label: idLabel(p.country, k, lang), value: p[k]! })) : [];
}
/** On a quote or an invoice (in French): I.C.E and R.C in Morocco, every number of the country elsewhere. */
export const documentIds = (p: WithIds | null | undefined) =>
  isMoroccan(p?.country) ? idLines(p, "fr", ["ice", "rc"]).map((x) => ({ ...x, label: x.key === "ice" ? "I.C.E" : "R.C" })) : idLines(p, "fr");
