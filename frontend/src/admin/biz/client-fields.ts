/** Fields and texts shared by the client card (PDF, QR code page) and the form a client fills in. Independent of the admin language. */
import type { DocLang } from "./doc-i18n";
import type { Party } from "./types";

export type ClientInfo = Pick<
  Party,
  "type" | "name" | "contact_name" | "email" | "phone" | "address" | "city" | "country" | "ice" | "rc" | "rc_court" | "if_number" | "tp_number" | "cnss_number" | "legal_form" | "capital" | "activity"
>;
export type ClientField = Exclude<keyof ClientInfo, "type">;

export const LEGAL_FIELDS: ClientField[] = ["ice", "if_number", "rc", "rc_court", "tp_number", "cnss_number", "legal_form", "capital", "activity"];
export const CONTACT_FIELDS: ClientField[] = ["contact_name", "phone", "email", "address", "city", "country"];

export const FIELD_LABEL: Record<DocLang, Record<ClientField, string>> = {
  fr: {
    name: "Raison sociale", contact_name: "Gérant / contact", email: "E-mail", phone: "Téléphone", address: "Adresse", city: "Ville", country: "Pays", ice: "ICE", rc: "Registre de commerce (RC)", rc_court: "Tribunal du RC",
    if_number: "Identifiant fiscal (IF)", tp_number: "Taxe professionnelle", cnss_number: "CNSS", legal_form: "Forme juridique", capital: "Capital social", activity: "Activité",
  },
  en: {
    name: "Company name", contact_name: "Manager / contact", email: "E-mail", phone: "Phone", address: "Address", city: "City", country: "Country", ice: "ICE", rc: "Trade register (RC)", rc_court: "RC court",
    if_number: "Tax ID (IF)", tp_number: "Business tax (TP)", cnss_number: "CNSS", legal_form: "Legal form", capital: "Share capital", activity: "Activity",
  },
  ar: {
    name: "اسم الشركة", contact_name: "المسير / جهة الاتصال", email: "البريد الإلكتروني", phone: "الهاتف", address: "العنوان", city: "المدينة", country: "البلد", ice: "ICE التعريف الموحد للمقاولة", rc: "السجل التجاري (RC)", rc_court: "محكمة السجل التجاري",
    if_number: "التعريف الضريبي (IF)", tp_number: "الرسم المهني", cnss_number: "الضمان الاجتماعي (CNSS)", legal_form: "الشكل القانوني", capital: "رأس المال", activity: "النشاط",
  },
};
export const FULL_NAME: Record<DocLang, string> = { fr: "Nom complet", en: "Full name", ar: "الاسم الكامل" };

/** The last two digits of an ICE are a control key: the whole number is a multiple of 97. */
export function checkIce(v: string): "empty" | "ok" | "format" | "key" {
  const s = v.replace(/\s/g, "");
  if (!s) return "empty";
  if (!/^\d{15}$/.test(s)) return "format";
  return Number(s) % 97 === 0 ? "ok" : "key";
}

/** ICE in groups, easier to read and to copy by hand: 001561191 0000 66. */
export const formatIce = (v: string) => (/^\d{15}$/.test(v) ? `${v.slice(0, 9)} ${v.slice(9, 13)} ${v.slice(13)}` : v);
