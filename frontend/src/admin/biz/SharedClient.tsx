/** Public pages of a client file (/doc/<token>), loaded by pages/SharedDocument: the card behind a QR code, and the form a client fills in. */
import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { ApiError, api } from "../../lib/api";
import { preferredLang } from "../../lib/i18n";
import { intlPhone } from "../../lib/phone";
import { PhoneInput } from "../../components/PhoneInput";
import { ClientCardView } from "./ClientCardView";
import { COMPANY_FIELDS, CONTACT_FIELDS, FULL_NAME, fieldLabel, isId, legalFields, type ClientField, type ClientInfo, websiteText, websiteUrl } from "./client-fields";
import { CountryOptions, checkId, countryCode, countryName, formatId, idFields, idHint, idLines, storedCountry } from "./company-ids";
import type { DocLang } from "./doc-i18n";
import { PaperStage, paperFont, type PaperBiz } from "./paper";
import { downloadBlob, pdfName, renderPdf } from "./pdf";

export type ClientPayload =
  | { kind: "client"; client: ClientInfo; biz: PaperBiz }
  | { kind: "client_form"; state: "open"; lang: DocLang; client: ClientInfo | null; biz: PaperBiz }
  | { kind: "client_form"; state: "closed"; biz: PaperBiz };

const UI = {
  fr: {
    legal: "Identifiants légaux", contact: "Coordonnées", pdf: "Télécharger le PDF", busy: "Préparation…", save: "Ajouter aux contacts", copy: "Copier", copied: "Copié",
    title: "Vos informations", intro: "Remplissez les informations qui figureront sur vos devis et factures. PSIPROD les vérifie avant de les enregistrer.", company: "Entreprise", individual: "Particulier", more: "Autres informations (facultatif)",
    send: "Envoyer mes informations", sending: "Envoi…", doneTitle: "Merci, c’est envoyé", done: "L’équipe PSIPROD a bien reçu vos informations. Vous pouvez fermer cette page.",
    closedTitle: "Ce lien n’est plus valable", closed: "Il a déjà été utilisé ou il a expiré. Demandez un nouveau lien à votre interlocuteur chez PSIPROD.",
    required: "Champ obligatoire", email: "Adresse e-mail invalide", ice: "L’ICE contient 15 chiffres", check: "Ce numéro semble contenir une erreur. Vérifiez-le.", expected: "Format habituel :", failed: "L’envoi n’a pas marché. Vérifiez votre connexion et réessayez.", busyServer: "Trop d’essais. Réessayez dans une heure.",
    privacy: "Vos informations servent uniquement à la gestion de votre dossier client et à la facturation.",
  },
  en: {
    legal: "Legal identifiers", contact: "Contact details", pdf: "Download PDF", busy: "Preparing…", save: "Add to contacts", copy: "Copy", copied: "Copied",
    title: "Your details", intro: "Fill in the details that will appear on your quotes and invoices. PSIPROD checks them before saving.", company: "Company", individual: "Individual", more: "Other details (optional)",
    send: "Send my details", sending: "Sending…", doneTitle: "Thank you, it is sent", done: "The PSIPROD team has received your details. You can close this page.",
    closedTitle: "This link is no longer valid", closed: "It has already been used or has expired. Ask your contact at PSIPROD for a new link.",
    required: "Required field", email: "Invalid e-mail address", ice: "The ICE has 15 digits", check: "This number seems to contain a mistake. Please check it.", expected: "Usual format:", failed: "Sending did not work. Check your connection and try again.", busyServer: "Too many attempts. Try again in an hour.",
    privacy: "Your details are only used to manage your client file and for invoicing.",
  },
  ar: {
    legal: "المعرفات القانونية", contact: "معلومات الاتصال", pdf: "تحميل PDF", busy: "جارٍ التحضير…", save: "إضافة إلى جهات الاتصال", copy: "نسخ", copied: "تم النسخ",
    title: "معلوماتكم", intro: "املؤوا المعلومات التي ستظهر في عروض الأسعار والفواتير. يتحقق فريق PSIPROD منها قبل حفظها.", company: "شركة", individual: "شخص ذاتي", more: "معلومات أخرى (اختيارية)",
    send: "إرسال معلوماتي", sending: "جارٍ الإرسال…", doneTitle: "شكرا، تم الإرسال", done: "توصل فريق PSIPROD بمعلوماتكم. يمكنكم إغلاق هذه الصفحة.",
    closedTitle: "هذا الرابط لم يعد صالحا", closed: "تم استعماله من قبل أو انتهت مدته. اطلبوا رابطا جديدا من مخاطبكم في PSIPROD.",
    required: "حقل إجباري", email: "البريد الإلكتروني غير صحيح", ice: "يتكون ICE من 15 رقما", check: "يبدو أن هناك خطأ في هذا الرقم. تحققوا منه.", expected: "الصيغة المعتادة:", failed: "لم يتم الإرسال. تحققوا من الاتصال وأعيدوا المحاولة.", busyServer: "محاولات كثيرة. أعيدوا المحاولة بعد ساعة.",
    privacy: "تستعمل معلوماتكم فقط لتدبير ملفكم كعميل وللفوترة.",
  },
};
const LANGS: [DocLang, string][] = [["fr", "FR"], ["ar", "العربية"], ["en", "EN"]];
/** Numbers and addresses read left to right, in Arabic too. */
const LTR = new Set<ClientField>(["email", "website", "phone", "ice", "rc", "if_number", "tp_number", "cnss_number", "vat_number", "site_number"]);

function Shell({ lang, setLang, biz, children }: { lang: DocLang; setLang: (l: DocLang) => void; biz: PaperBiz; children: ReactNode }) {
  return (
    <main dir={lang === "ar" ? "rtl" : "ltr"} lang={lang} className="min-h-screen bg-[#f4f4f5] text-[#18181b]" style={{ fontFamily: paperFont(lang) }}>
      <header className="border-b border-[#e4e4e7] bg-white">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-3 px-4 py-3">
          {biz.branding.logo ? <img src={biz.branding.logo} alt={biz.company.name} className="h-8 w-auto max-w-[150px]" /> : <b>{biz.company.name}</b>}
          <div className="flex gap-1">
            {LANGS.map(([l, name]) => (
              <button key={l} type="button" onClick={() => setLang(l)} aria-pressed={l === lang} className={`h-9 rounded-lg px-3 text-sm font-medium ${l === lang ? "bg-[#18181b] text-white" : "text-[#52525b] hover:bg-[#f4f4f5]"}`}>
                {name}
              </button>
            ))}
          </div>
        </div>
      </header>
      <div className="mx-auto max-w-2xl px-4 py-6 sm:py-10">{children}</div>
    </main>
  );
}

export default function SharedClient({ data, token }: { data: ClientPayload; token: string }) {
  const [lang, setLang] = useState<DocLang>(data.kind === "client_form" && data.state === "open" ? data.lang : preferredLang("fr"));
  const t = UI[lang];
  const [sent, setSent] = useState(false);
  return (
    <Shell lang={lang} setLang={setLang} biz={data.biz}>
      {data.kind === "client" ? (
        <Card data={data} lang={lang} />
      ) : sent || data.state === "closed" ? (
        <div className="rounded-2xl bg-white px-6 py-14 text-center">
          <h1 className="text-2xl font-bold">{sent ? t.doneTitle : t.closedTitle}</h1>
          <p className="mx-auto mt-3 max-w-md leading-relaxed text-[#52525b]">{sent ? t.done : t.closed}</p>
        </div>
      ) : (
        <Form initial={data.client} lang={lang} token={token} onSent={() => (setSent(true), window.scrollTo(0, 0))} />
      )}
    </Shell>
  );
}

/* ------------------------------------------------------------------ card */

/** vCard 3.0, read by the contacts app of every phone. */
function vcard(c: ClientInfo, lang: DocLang) {
  const e = (s?: string | null) => (s || "").replace(/([\\;,])/g, "\\$1").replace(/\r?\n/g, "\\n");
  const org = c.type === "company";
  const ids = idLines(c, lang);
  return [
    "BEGIN:VCARD", "VERSION:3.0", `N:${e(c.contact_name || c.name)};;;;`, `FN:${e(c.contact_name || c.name)}`,
    org && `ORG:${e(c.name)}`, c.phone && `TEL;TYPE=WORK,VOICE:${e(c.phone)}`, c.email && `EMAIL;TYPE=WORK:${e(c.email)}`, websiteUrl(c.website) && `URL:${websiteUrl(c.website)}`,
    (c.address || c.city || c.country) && `ADR;TYPE=WORK:;;${e(c.address)};${e(c.city)};;;${e(c.country)}`,
    ids.length > 0 && `NOTE:${e(ids.map((x) => `${x.label}: ${x.value}`).join(" - "))}`, "END:VCARD",
  ].filter(Boolean).join("\r\n");
}

function Card({ data, lang }: { data: Extract<ClientPayload, { kind: "client" }>; lang: DocLang }) {
  const t = UI[lang];
  const c = data.client;
  const stage = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState("");
  const pdf = async () => {
    if (!stage.current) return;
    setBusy(true);
    try {
      downloadBlob(await renderPdf(stage.current), pdfName("client", c.name));
    } finally {
      setBusy(false);
    }
  };
  const list = (title: string, fields: ClientField[]) => {
    const shown = fields.filter((k) => c[k]);
    if (!shown.length) return null;
    return (
      <section className="mt-4 rounded-2xl bg-white px-5 py-4">
        <h2 className="mb-1 text-base font-bold">{title}</h2>
        <dl className="divide-y divide-[#eeeef0]">
          {shown.map((k) => (
            <div key={k} className="flex items-center gap-3 py-3">
              <div className="min-w-0 flex-1">
                <dt className="text-sm text-[#71717a]">{fieldLabel(c, k, lang)}</dt>
                <dd className="mt-0.5 break-words font-semibold">
                  <bdi>{k === "email" ? <a href={`mailto:${c.email}`}>{c.email}</a> : k === "phone" ? <a href={`tel:${c.phone.replace(/\s/g, "")}`}>{c.phone}</a> : k === "website" && websiteUrl(c.website) ? <a href={websiteUrl(c.website)} target="_blank" rel="noreferrer nofollow">{websiteText(c.website!)}</a> : k === "country" ? countryName(c.country, lang) : isId(k) ? formatId(k, c[k]!) : c[k]}</bdi>
                </dd>
              </div>
              {LTR.has(k) && (
                <button
                  type="button"
                  onClick={() => navigator.clipboard.writeText(String(c[k])).then(() => setCopied(k), () => undefined)}
                  className="h-9 shrink-0 rounded-lg border border-[#e4e4e7] px-3 text-sm font-medium hover:bg-[#f4f4f5]"
                >
                  {copied === k ? t.copied : t.copy}
                </button>
              )}
            </div>
          ))}
        </dl>
      </section>
    );
  };
  return (
    <>
      <div className="rounded-2xl bg-[#111114] px-5 py-7 text-white">
        <span className="inline-block rounded-full bg-[#ed2123] px-3 py-0.5 text-sm font-semibold">{c.type === "individual" ? t.individual : [t.company, c.legal_form].filter(Boolean).join(" · ")}</span>
        <h1 className="mt-3 break-words text-2xl font-bold leading-snug sm:text-3xl">
          <bdi>{c.name}</bdi>
        </h1>
        {(c.city || c.country) && <p className="mt-1 text-[#c9c9cf]">{[c.city, countryName(c.country, lang)].filter(Boolean).join(", ")}</p>}
        <div className="mt-5 flex flex-wrap gap-2">
          <button type="button" onClick={() => downloadBlob(new Blob([vcard(c, lang)], { type: "text/vcard" }), pdfName("contact", c.name).replace(/\.pdf$/, ".vcf"))} className="h-11 rounded-lg bg-white px-4 text-sm font-semibold text-[#18181b]">
            {t.save}
          </button>
          <button type="button" onClick={() => void pdf()} disabled={busy} className="h-11 rounded-lg border border-[#52525b] px-4 text-sm font-semibold text-white disabled:opacity-60">
            {busy ? t.busy : t.pdf}
          </button>
        </div>
      </div>
      {list(t.legal, legalFields(c))}
      {list(t.contact, CONTACT_FIELDS)}
      <PaperStage>
        <ClientCardView ref={stage} client={c} biz={data.biz} lang={lang} url={window.location.href.split(/[?#]/)[0]} />
      </PaperStage>
    </>
  );
}

/* ------------------------------------------------------------------ form */

/** Identifiers asked at the end, among the optional details. */
const SECONDARY: ClientField[] = ["rc_court", "tp_number", "cnss_number"];
const EMPTY: Record<ClientField, string> = {
  name: "", contact_name: "", email: "", website: "", phone: "", address: "", city: "", country: "", legal_form: "", capital: "", activity: "",
  ice: "", if_number: "", rc: "", rc_court: "", tp_number: "", cnss_number: "", vat_number: "", site_number: "",
};

function Form({ initial, lang, token, onSent }: { initial: ClientInfo | null; lang: DocLang; token: string; onSent: () => void }) {
  const t = UI[lang];
  const [type, setType] = useState<ClientInfo["type"]>(initial?.type || "company");
  const [f, setF] = useState<Record<ClientField, string>>(() => ({ ...EMPTY, country: "Maroc", ...Object.fromEntries(Object.entries(initial || {}).filter(([k, v]) => k !== "type" && v)) }));
  const [errors, setErrors] = useState<Partial<Record<ClientField, "required" | "email" | "ice">>>({});
  const [fail, setFail] = useState<"" | "failed" | "closed" | "busyServer">("");
  const [busy, setBusy] = useState(false);
  const company = type === "company";
  const ids: ClientField[] = idFields(f);
  const more = [...ids.filter((k) => SECONDARY.includes(k)), ...COMPANY_FIELDS];

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const bad: typeof errors = {};
    const phone = intlPhone(f.phone, countryCode(f.country));
    for (const k of ["name", "phone", "email"] as const) if (!f[k].trim()) bad[k] = "required";
    if (!bad.email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(f.email.trim())) bad.email = "email";
    if (company && f.ice && !/^\d{15}$/.test(f.ice.replace(/\s/g, ""))) bad.ice = "ice";
    setErrors(bad);
    const first = Object.keys(bad)[0];
    if (first) return document.getElementById(`cf-${first}`)?.focus();
    setBusy(true);
    setFail("");
    try {
      const legal = company ? {} : Object.fromEntries(legalFields(f).map((k) => [k, ""]));
      await api(`doc/${encodeURIComponent(token)}`, { method: "POST", json: { ...f, phone, ...legal, type } });
      onSent();
    } catch (err) {
      if (err instanceof ApiError && err.data.fields) {
        const fields = err.data.fields as Record<string, string>;
        setErrors(Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, v === "required" ? "required" : k === "ice" ? "ice" : "email"])));
      } else setFail(err instanceof ApiError && err.status === 410 ? "closed" : err instanceof ApiError && err.status === 429 ? "busyServer" : "failed");
    } finally {
      setBusy(false);
    }
  };

  const field = (k: ClientField, o: { type?: string; required?: boolean; wide?: boolean } = {}) => {
    const err = errors[k];
    const hint = isId(k) ? idHint(f.country, k, lang) : "";
    const doubt = isId(k) && ["format", "key"].includes(checkId(f.country, k, f[k]));
    const note = err ? t[err] : doubt ? `${t.check} ${hint && `${t.expected} ${hint}`}` : hint;
    return (
      <div key={k} className={o.wide ? "sm:col-span-2" : ""}>
        <label htmlFor={`cf-${k}`} className="mb-1.5 block text-sm font-medium">
          {k === "name" && !company ? FULL_NAME[lang] : fieldLabel(f, k, lang)}
          {o.required && <span className="text-[#ed2123]"> *</span>}
        </label>
        {k === "phone" ? (
          <PhoneInput
            id="cf-phone"
            lang={lang}
            country={countryCode(f.country) || "auto"}
            value={f.phone}
            onChange={(v) => {
              setF((x) => ({ ...x, phone: v }));
              setErrors((x) => ({ ...x, phone: undefined }));
            }}
            invalid={!!err}
            aria-describedby={note ? "cf-phone-note" : undefined}
            className={`h-12 rounded-lg border bg-white px-3 text-base focus-within:border-[#ed2123] ${err ? "border-[#ed2123]" : "border-[#d4d4d8]"}`}
          />
        ) : (
          <input
            id={`cf-${k}`}
            type={o.type || "text"}
            dir={LTR.has(k) ? "ltr" : undefined}
            inputMode={k === "website" ? "url" : ["ice", "tp_number", "cnss_number"].includes(k) ? "numeric" : undefined}
            value={f[k]}
            onChange={(e) => {
              setF((x) => ({ ...x, [k]: e.target.value }));
              setErrors((x) => ({ ...x, [k]: undefined }));
            }}
            aria-invalid={!!err}
            aria-describedby={note ? `cf-${k}-note` : undefined}
            className={`h-12 w-full rounded-lg border bg-white px-3 text-base outline-none focus:border-[#ed2123] ${lang === "ar" ? "text-right" : ""} ${err ? "border-[#ed2123]" : "border-[#d4d4d8]"}`}
          />
        )}
        {note && (
          <p id={`cf-${k}-note`} className={`mt-1 text-sm ${err || doubt ? "text-[#c5161a]" : "text-[#71717a]"}`}>
            {note}
          </p>
        )}
      </div>
    );
  };

  return (
    <form onSubmit={submit} noValidate className="rounded-2xl bg-white p-5 sm:p-8">
      <h1 className="text-2xl font-bold">{t.title}</h1>
      <p className="mt-2 leading-relaxed text-[#52525b]">{t.intro}</p>
      <div className="mt-6 grid grid-cols-2 gap-1 rounded-xl bg-[#f4f4f5] p-1">
        {(["company", "individual"] as const).map((k) => (
          <button key={k} type="button" aria-pressed={type === k} onClick={() => setType(k)} className={`h-11 rounded-lg text-sm font-semibold ${type === k ? "bg-white shadow-sm" : "text-[#52525b]"}`}>
            {t[k]}
          </button>
        ))}
      </div>
      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label htmlFor="cf-country" className="mb-1.5 block text-sm font-medium">
            {fieldLabel(f, "country", lang)}
          </label>
          <select
            id="cf-country"
            value={countryCode(f.country)}
            onChange={(e) => setF((x) => ({ ...x, country: storedCountry(e.target.value) }))}
            className="h-12 w-full rounded-lg border border-[#d4d4d8] bg-white px-3 text-base outline-none focus:border-[#ed2123]"
          >
            <CountryOptions value={f.country} lang={lang} />
          </select>
        </div>
        {field("name", { required: true, wide: true })}
        {company && ids.filter((k) => !SECONDARY.includes(k)).map((k) => field(k))}
        {company && field("contact_name")}
        {field("phone", { type: "tel", required: true })}
        {field("email", { type: "email", required: true })}
        {field("website", { wide: true })}
        {field("address", { wide: true })}
        {field("city")}
      </div>
      {company && (
        <details className="mt-6 rounded-xl border border-[#e4e4e7] px-4 py-3">
          <summary className="cursor-pointer text-sm font-semibold">{t.more}</summary>
          <div className="mt-4 grid gap-4 pb-2 sm:grid-cols-2">{more.map((k) => field(k, { wide: k === "activity" }))}</div>
        </details>
      )}
      {fail && (
        <p role="alert" className="mt-5 rounded-lg bg-[#fdecec] px-4 py-3 text-sm text-[#a31215]">
          {t[fail]}
        </p>
      )}
      <button type="submit" disabled={busy} className="mt-6 h-12 w-full rounded-lg bg-[#ed2123] font-semibold text-white hover:bg-[#c5161a] disabled:opacity-60">
        {busy ? t.sending : t.send}
      </button>
      <p className="mt-4 text-center text-sm leading-relaxed text-[#71717a]">{t.privacy}</p>
    </form>
  );
}
