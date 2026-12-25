/** Fields and texts shared by the client card (PDF, QR code page) and the form a client fills in. Independent of the admin language. */
import { idFields, idLabel, type IdField } from "./company-ids";
import type { DocLang } from "./doc-i18n";
import type { Party } from "./types";

type OtherField = "name" | "contact_name" | "email" | "website" | "phone" | "address" | "city" | "country" | "legal_form" | "capital" | "activity";
export type ClientField = OtherField | IdField;
export type ClientInfo = Pick<Party, "type" | ClientField>;

export const COMPANY_FIELDS: ClientField[] = ["legal_form", "capital", "activity"];
export const CONTACT_FIELDS: ClientField[] = ["contact_name", "phone", "email", "website", "address", "city", "country"];
/** Identifiers of the client's country, then what every company has. */
export const legalFields = (c: Partial<ClientInfo>): ClientField[] => [...idFields(c), ...COMPANY_FIELDS];

const LABEL: Record<DocLang, Record<OtherField, string>> = {
  fr: { name: "Raison sociale", contact_name: "Gérant / contact", email: "E-mail", website: "Site web", phone: "Téléphone", address: "Adresse", city: "Ville", country: "Pays", legal_form: "Forme juridique", capital: "Capital social", activity: "Activité" },
  en: { name: "Company name", contact_name: "Manager / contact", email: "E-mail", website: "Website", phone: "Phone", address: "Address", city: "City", country: "Country", legal_form: "Legal form", capital: "Share capital", activity: "Activity" },
  ar: { name: "اسم الشركة", contact_name: "المسير / جهة الاتصال", email: "البريد الإلكتروني", website: "الموقع الإلكتروني", phone: "الهاتف", address: "العنوان", city: "المدينة", country: "البلد", legal_form: "الشكل القانوني", capital: "رأس المال", activity: "النشاط" },
};
/** Link to a client's website, or "" when the text is not a web address. Clients type it themselves: only http and https are allowed. */
export function websiteUrl(site?: string | null): string {
  const s = (site || "").trim();
  if (!s || /\s/.test(s)) return "";
  try {
    const u = new URL(/^[a-z][a-z\d+.-]*:/i.test(s) && !/^[^/:]+\.[^/:]+:\d/.test(s) ? s : `https://${s.replace(/^\/+/, "")}`);
    return /^https?:$/.test(u.protocol) && u.hostname.includes(".") && !u.username ? u.href : "";
  } catch {
    return "";
  }
}
/** The website without "https://" and the last slash. */
export const websiteText = (site: string) => site.trim().replace(/^https?:\/\//i, "").replace(/\/$/, "");
export const FULL_NAME: Record<DocLang, string> = { fr: "Nom complet", en: "Full name", ar: "الاسم الكامل" };
export const isId = (k: ClientField): k is IdField => !(k in LABEL.fr);
export const fieldLabel = (c: Partial<ClientInfo>, k: ClientField, lang: DocLang) => (isId(k) ? idLabel(c.country, k, lang) : LABEL[lang][k]);
