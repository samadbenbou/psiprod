/** Fields and texts shared by the client card (PDF, QR code page) and the form a client fills in. Independent of the admin language. */
import { idFields, idLabel, type IdField } from "./company-ids";
import type { DocLang } from "./doc-i18n";
import type { Party } from "./types";

type OtherField = "name" | "contact_name" | "email" | "phone" | "address" | "city" | "country" | "legal_form" | "capital" | "activity";
export type ClientField = OtherField | IdField;
export type ClientInfo = Pick<Party, "type" | ClientField>;

export const COMPANY_FIELDS: ClientField[] = ["legal_form", "capital", "activity"];
export const CONTACT_FIELDS: ClientField[] = ["contact_name", "phone", "email", "address", "city", "country"];
/** Identifiers of the client's country, then what every company has. */
export const legalFields = (c: Partial<ClientInfo>): ClientField[] => [...idFields(c), ...COMPANY_FIELDS];

const LABEL: Record<DocLang, Record<OtherField, string>> = {
  fr: { name: "Raison sociale", contact_name: "Gérant / contact", email: "E-mail", phone: "Téléphone", address: "Adresse", city: "Ville", country: "Pays", legal_form: "Forme juridique", capital: "Capital social", activity: "Activité" },
  en: { name: "Company name", contact_name: "Manager / contact", email: "E-mail", phone: "Phone", address: "Address", city: "City", country: "Country", legal_form: "Legal form", capital: "Share capital", activity: "Activity" },
  ar: { name: "اسم الشركة", contact_name: "المسير / جهة الاتصال", email: "البريد الإلكتروني", phone: "الهاتف", address: "العنوان", city: "المدينة", country: "البلد", legal_form: "الشكل القانوني", capital: "رأس المال", activity: "النشاط" },
};
export const FULL_NAME: Record<DocLang, string> = { fr: "Nom complet", en: "Full name", ar: "الاسم الكامل" };
export const isId = (k: ClientField): k is IdField => !(k in LABEL.fr);
export const fieldLabel = (c: Partial<ClientInfo>, k: ClientField, lang: DocLang) => (isId(k) ? idLabel(c.country, k, lang) : LABEL[lang][k]);
