/** Client card on A4 paper: company identity, legal identifiers, contact details, and the QR code when the card is shared. */
import { forwardRef, type CSSProperties } from "react";
import { QrSvg } from "./AuthQr";
import { CONTACT_FIELDS, fieldLabel, legalFields, type ClientField, type ClientInfo, websiteText } from "./client-fields";
import { countryName, formatId, idFields } from "./company-ids";
import { dateL, isRtl, type DocLang } from "./doc-i18n";
import { Caption, INK, LINE, Letterhead, MUTED, PaperFooter, paperFont, paperStyle, type PaperBiz } from "./paper";
import { today } from "./calc";

const T = {
  fr: { title: "Fiche client", at: (d: string) => `Au ${d}`, legal: "Identifiants légaux", contact: "Coordonnées", scan: "Scannez pour ouvrir cette fiche", company: "Entreprise", individual: "Particulier" },
  en: { title: "Client card", at: (d: string) => `As of ${d}`, legal: "Legal identifiers", contact: "Contact details", scan: "Scan to open this card", company: "Company", individual: "Individual" },
  ar: { title: "بطاقة العميل", at: (d: string) => `بتاريخ ${d}`, legal: "المعرفات القانونية", contact: "معلومات الاتصال", scan: "امسح الرمز لفتح هذه البطاقة", company: "شركة", individual: "شخص ذاتي" },
};

/** PSIPROD red: the document color of the settings can be black, unreadable on the dark band. */
const red = "#ed2123";

export const ClientCardView = forwardRef<HTMLDivElement, { client: ClientInfo; biz: PaperBiz; lang: DocLang; url?: string; className?: string; style?: CSSProperties }>(function ClientCardView({ client, biz, lang, url, className, style }, ref) {
  const rtl = isRtl(lang);
  const t = T[lang];
  const country = countryName(client.country, lang);
  /** Main numbers, shown large at the top. */
  const keys = idFields(client).filter((k) => client[k] && k !== "rc_court" && client[k]!.length <= 22).slice(0, 3);
  const legal = legalFields(client).filter((k) => client[k] && !(keys as ClientField[]).includes(k));
  const contact = CONTACT_FIELDS.filter((k) => client[k]);

  const section = (title: string, fields: ClientField[]) =>
    fields.length > 0 && (
      <div style={{ marginTop: "9mm" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{ width: 4, height: 16, borderRadius: 2, background: red }} />
          <div style={{ fontSize: "11.5pt", fontWeight: 700 }}>{title}</div>
        </div>
        <table style={{ width: "100%", borderCollapse: "collapse", marginTop: "2mm" }}>
          <tbody>
            {fields.map((k) => (
              <tr key={k}>
                <td style={{ width: "36%", padding: "8px 0", borderBottom: `1px solid ${LINE}`, color: MUTED, verticalAlign: "top" }}>{fieldLabel(client, k, lang)}</td>
                <td style={{ padding: "8px 0", borderBottom: `1px solid ${LINE}`, fontWeight: 600 }}>
                  <bdi>{k === "country" ? country : k === "website" ? websiteText(client.website!) : client[k]}</bdi>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );

  return (
    <div ref={ref} dir={rtl ? "rtl" : "ltr"} lang={lang} className={`doc-paper ${className || ""}`} style={paperStyle(lang, { fontSize: rtl ? "10.6pt" : "10.2pt", ...style })}>
      <Letterhead
        biz={biz}
        lang={lang}
        aside={
          <>
            <div style={{ fontSize: "17pt", fontWeight: 800, color: red, lineHeight: 1.3 }}>{t.title}</div>
            <div style={{ color: MUTED, fontSize: "8.8pt" }}>{t.at(dateL(lang, today()))}</div>
          </>
        }
      />

      <div style={{ marginTop: "10mm", background: INK, color: "#fff", borderRadius: 14, padding: "8mm 9mm", display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8mm" }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ display: "inline-block", background: red, borderRadius: 20, padding: "2px 11px", fontSize: "8.2pt", fontWeight: 700 }}>{client.type === "individual" ? t.individual : [t.company, client.legal_form].filter(Boolean).join(" · ")}</div>
          <div style={{ marginTop: "3mm", fontSize: (client.name || "").length > 34 ? "17pt" : "23pt", fontWeight: 800, lineHeight: 1.3 }}>
            <bdi>{client.name}</bdi>
          </div>
          {(client.city || country) && (
            <div style={{ marginTop: "1mm", color: "#c9c9cf" }}>
              <bdi>{[client.city, country].filter(Boolean).join(", ")}</bdi>
            </div>
          )}
        </div>
        {url && (
          <div style={{ flexShrink: 0, width: "34mm", textAlign: "center" }}>
            <div style={{ background: "#fff", borderRadius: 10, padding: "2mm" }}>
              <QrSvg text={url} size="30mm" quiet={1} />
            </div>
            <div style={{ marginTop: 5, fontSize: "7.2pt", lineHeight: 1.4, color: "#c9c9cf" }}>{t.scan}</div>
          </div>
        )}
      </div>

      {keys.length > 0 && (
        <div style={{ marginTop: "5mm", display: "flex", gap: "4mm" }}>
          {keys.map((k) => (
            <div key={k} style={{ flex: k === "ice" || k === "site_number" ? 1.5 : 1, border: `1px solid ${LINE}`, borderRadius: 10, padding: "4mm 5mm" }}>
              <Caption rtl={rtl} style={{ textTransform: "none", letterSpacing: 0 }}>
                {fieldLabel(client, k, lang)}
              </Caption>
              <div dir="ltr" style={{ marginTop: 4, fontSize: "13pt", fontWeight: 700, textAlign: rtl ? "right" : "left", fontFamily: paperFont("fr"), whiteSpace: "nowrap" }}>
                {formatId(k, client[k]!)}
              </div>
            </div>
          ))}
        </div>
      )}

      {section(t.legal, legal)}
      {section(t.contact, contact)}
      <PaperFooter biz={biz} />
    </div>
  );
});
