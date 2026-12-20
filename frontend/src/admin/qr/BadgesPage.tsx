import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { api } from "../../lib/api";
import { cn } from "../../lib/utils";
import { SearchInput, Tabs } from "../biz/components";
import { PaperStage } from "../biz/paper";
import { downloadBlob, printStage } from "../biz/pdf";
import { tr, trn, useUiLang } from "../i18n";
import { MediaField } from "../media";
import { useStoredState } from "../theme";
import { Button, Card, Field, IconButton, Input, Loading, Modal, PageHeader, Select, Textarea, Toggle, errorMessage, useFeedback, useLoad } from "../ui";
import { ColorField, QrSvg, Segmented } from "./components";
import { fileBase } from "./export";
import { QIcon } from "./icons";
import { DEFAULT_STYLE, type QrStyle } from "./render";
import { shortLink, siteOrigin, vcardText, type QrContent, type QrItem } from "./types";

/* ------------------------------------------------------------ data */

type Tri = { fr: string; en: string; ar: string };
type TeamRow = { id: number; name: string; role: Tri; department: string; photo: string };
type StaffRow = { id: number; name: string; role: string; department: string; photo: string; phone: string; email: string; matricule: string; status: string };
type People = { team: TeamRow[]; staff: StaffRow[] | null; codes: { id: number; code: string; ref: string }[] };
type CardLang = "fr" | "en" | "ar";

type Person = {
  ref: string;
  source: "team" | "staff" | "custom";
  name: string;
  role: string;
  department: string;
  photo: string;
  phone: string;
  email: string;
  matricule: string;
  org: string;
  category: string;
};

type Custom = { id: string; name: string; role: string; org: string; category: string; photo: string; phone: string; email: string };

type Settings = {
  kind: "team" | "festival";
  orientation: "landscape" | "portrait";
  lang: CardLang;
  theme: string;
  bg: string;
  fg: string;
  accent: string;
  event: string;
  eventSub: string;
  category: string;
  valid: string;
  qr: "dynamic" | "static" | "none";
  photo: boolean;
  matricule: boolean;
  company: string;
  phone: string;
  email: string;
  website: string;
  order: "duplex" | "separate";
};

const DEFAULTS: Settings = {
  kind: "team",
  orientation: "landscape",
  lang: "fr",
  theme: "ink",
  bg: "#0b0b0c",
  fg: "#ffffff",
  accent: "#ed2123",
  event: "",
  eventSub: "",
  category: "staff",
  valid: `${new Date().getFullYear() + 1}-12-31`,
  qr: "dynamic",
  photo: true,
  matricule: true,
  company: "PSIPROD",
  phone: "",
  email: "",
  website: "https://www.psiprod.com",
  order: "duplex",
};

const THEMES = [
  { id: "ink", label: "Noir", bg: "#0b0b0c", fg: "#ffffff", accent: "#ed2123" },
  { id: "light", label: "Clair", bg: "#ffffff", fg: "#0b0b0c", accent: "#ed2123" },
  { id: "red", label: "Rouge", bg: "#ed2123", fg: "#ffffff", accent: "#0b0b0c" },
  { id: "paper", label: "Papier", bg: "#f4f3ef", fg: "#1c1d20", accent: "#ed2123" },
  { id: "festival", label: "Festival", bg: "#2b1640", fg: "#ffffff", accent: "#f2a600" },
];

/** Accreditation categories: label per card language and colour (access level at a glance). */
const CATEGORIES: { id: string; label: string; color: string; t: Tri }[] = [
  { id: "staff", label: "Staff", color: "#ed2123", t: { fr: "STAFF", en: "STAFF", ar: "طاقم العمل" } },
  { id: "production", label: "Production", color: "#0b0b0c", t: { fr: "PRODUCTION", en: "PRODUCTION", ar: "الإنتاج" } },
  { id: "artist", label: "Artiste", color: "#7b3fa0", t: { fr: "ARTISTE", en: "ARTIST", ar: "فنان" } },
  { id: "press", label: "Presse", color: "#257de0", t: { fr: "PRESSE", en: "PRESS", ar: "صحافة" } },
  { id: "vip", label: "VIP", color: "#b8901c", t: { fr: "VIP", en: "VIP", ar: "كبار الضيوف" } },
  { id: "volunteer", label: "Bénévole", color: "#00a37a", t: { fr: "BÉNÉVOLE", en: "VOLUNTEER", ar: "متطوع" } },
  { id: "security", label: "Sécurité", color: "#f47230", t: { fr: "SÉCURITÉ", en: "SECURITY", ar: "الأمن" } },
  { id: "supplier", label: "Prestataire", color: "#5b5b66", t: { fr: "PRESTATAIRE", en: "SUPPLIER", ar: "مزوّد خدمات" } },
];
const cat = (id: string) => CATEGORIES.find((c) => c.id === id) ?? CATEGORIES[0];

const DEPTS: Record<string, Tri> = {
  direction: { fr: "Direction créative", en: "Creative direction", ar: "الإدارة الإبداعية" },
  design: { fr: "Design", en: "Design", ar: "التصميم" },
  development: { fr: "Développement", en: "Development", ar: "التطوير" },
  film: { fr: "Film & photo", en: "Film & photography", ar: "الفيلم والتصوير" },
  "3d": { fr: "3D & motion", en: "3D & motion", ar: "الأبعاد الثلاثية والموشن" },
  content: { fr: "Rédaction", en: "Content writing", ar: "كتابة المحتوى" },
  marketing: { fr: "Marketing", en: "Marketing", ar: "التسويق" },
  sound: { fr: "Son & musique", en: "Sound & music", ar: "الصوت والموسيقى" },
  events: { fr: "Événementiel", en: "Events", ar: "الفعاليات" },
  production: { fr: "Production", en: "Production", ar: "الإنتاج" },
};

/** Printed words of the card, in the language of the card (not the admin language). */
const CARD_T: Record<CardLang, Record<string, string>> = {
  fr: {
    teamCard: "Carte d'équipe",
    accreditation: "Accréditation",
    valid: "Valable jusqu'au",
    scan: "Scannez pour enregistrer le contact",
    property: "Cette carte est la propriété de {c}. Si vous la trouvez, merci de nous la retourner.",
    personal: "Badge strictement personnel, à porter de façon visible.",
    contact: "Contact",
    id: "N°",
  },
  en: {
    teamCard: "Team ID card",
    accreditation: "Accreditation",
    valid: "Valid until",
    scan: "Scan to save the contact",
    property: "This card is the property of {c}. If found, please return it to us.",
    personal: "Strictly personal badge, to be worn visibly.",
    contact: "Contact",
    id: "No.",
  },
  ar: {
    teamCard: "بطاقة الفريق",
    accreditation: "اعتماد",
    valid: "صالحة حتى",
    scan: "امسح الرمز لحفظ جهة الاتصال",
    property: "هذه البطاقة ملك لـ {c}. إذا وجدتها، يرجى إعادتها إلينا.",
    personal: "شارة شخصية، يجب وضعها بشكل ظاهر.",
    contact: "للتواصل",
    id: "رقم",
  },
};
const ct = (lang: CardLang, k: string, vars?: Record<string, string>) => (CARD_T[lang][k] || k).replace(/\{(\w+)\}/g, (_, v) => (lang === "ar" ? `\u2068${vars?.[v] ?? ""}\u2069` : vars?.[v] ?? ""));

const SIZES = { landscape: { w: 85.6, h: 54 }, portrait: { w: 54, h: 85.6 } };
const SHEET = {
  landscape: { cols: 2, rows: 5, gx: 4, gy: 3 },
  portrait: { cols: 3, rows: 3, gx: 5, gy: 4 },
};

const lum = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
};
const isDark = (hex: string) => (/^#[0-9a-f]{6}$/i.test(hex) ? lum(hex) < 0.35 : true);
const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");
const okPhone = (s: string) => (/^\+?[\d\s().-]{4,30}$/.test(s.trim()) && s.replace(/\D/g, "").length >= 4 ? s.trim() : "");
const okEmail = (s: string) => (/^[^\s@<>"',;]+@[^\s@<>"',;]+\.[a-z0-9-]{2,}$/i.test(s.trim()) ? s.trim() : "");
const randomId = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => "abcdefghijkmnpqrstuvwxyz23456789"[b % 32]).join("");

/** vCard of a badge holder. */
function personVcard(p: Person, s: Settings): QrContent {
  const [first, ...rest] = p.name.trim().split(/\s+/);
  return {
    first_name: first || p.name,
    last_name: rest.join(" "),
    org: p.org || s.company || "PSIPROD",
    title: p.role,
    department: p.department,
    mobile: okPhone(p.phone),
    email: okEmail(p.email),
    website: s.website,
    photo: p.photo && p.photo.startsWith("/") ? p.photo : "",
  };
}

/* ------------------------------------------------------------ page */

export default function BadgesPage() {
  useUiLang();
  const fb = useFeedback();
  const { data, loading } = useLoad<People>("admin/qr/people");
  const [s, setS] = useStoredState<Settings>("psi_qr_badges", DEFAULTS);
  const settings: Settings = { ...DEFAULTS, ...s };
  const set = (patch: Partial<Settings>) => setS((p) => ({ ...DEFAULTS, ...p, ...patch }));
  const [custom, setCustom] = useStoredState<Custom[]>("psi_qr_badges_people", []);
  const [tab, setTab] = useState<"team" | "staff" | "custom">("team");
  const [q, setQ] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [current, setCurrent] = useState("");
  const [codes, setCodes] = useState<Record<string, string>>({});
  const [printing, setPrinting] = useState<Person[] | null>(null);
  const [busy, setBusy] = useState("");
  const [editing, setEditing] = useState<Custom | null>(null);
  const [importing, setImporting] = useState(false);
  const rectoRef = useRef<HTMLDivElement>(null);
  const versoRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (data) setCodes(Object.fromEntries(data.codes.map((c) => [c.ref, c.code])));
  }, [data]);

  const lang = settings.lang;
  const people = useMemo(() => {
    const team: Person[] = (data?.team || []).map((t) => ({
      ref: `team:${t.id}`,
      source: "team",
      name: t.name,
      role: t.role[lang] || t.role.fr || t.role.en || "",
      department: DEPTS[t.department]?.[lang] || "",
      photo: t.photo || "",
      phone: "",
      email: "",
      matricule: "",
      org: "",
      category: settings.category,
    }));
    const staff: Person[] = (data?.staff || []).map((t) => ({
      ref: `staff:${t.id}`,
      source: "staff",
      name: t.name,
      role: t.role || "",
      department: DEPTS[t.department]?.[lang] || t.department || "",
      photo: t.photo || "",
      phone: t.phone || "",
      email: t.email || "",
      matricule: t.matricule || "",
      org: "",
      category: settings.category,
    }));
    const added: Person[] = custom.map((c) => ({ ref: `custom:${c.id}`, source: "custom", name: c.name, role: c.role, department: "", photo: c.photo, phone: c.phone, email: c.email, matricule: "", org: c.org, category: c.category || settings.category }));
    return { team, staff, custom: added };
  }, [data, custom, lang, settings.category]);

  const all = useMemo(() => [...people.team, ...people.staff, ...people.custom], [people]);
  const byRef = useMemo(() => new Map(all.map((p) => [p.ref, p])), [all]);
  const list = people[tab].filter((p) => !q || `${p.name} ${p.role} ${p.department} ${p.matricule}`.toLowerCase().includes(q.toLowerCase()));
  const person = byRef.get(current) || list[0] || all[0] || null;
  const chosen = selected.map((r) => byRef.get(r)).filter((p): p is Person => !!p);

  useEffect(() => {
    if (!data) return;
    if (!people.team.length && people.staff.length) setTab("staff");
    else if (!people.team.length && !people.staff.length) setTab("custom");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  useEffect(() => {
    if (!printing) return;
    const t = window.setTimeout(async () => {
      await printStage("a4", "@page { size: A4; margin: 0; }");
      setPrinting(null);
    }, 200);
    return () => window.clearTimeout(t);
  }, [printing]);

  const qrTextOf = (p: Person, map = codes) => (settings.qr === "none" ? "" : settings.qr === "static" ? vcardText(personVcard(p, settings), siteOrigin()) : shortLink(map[p.ref]));

  /** Create / refresh the dynamic vCard code of each person (one code per person, reused). */
  const ensureCodes = async (list: Person[]) => {
    if (settings.qr !== "dynamic") return codes;
    const next = { ...codes };
    for (const p of list) {
      const r = await api<{ item: QrItem }>("admin/qr/badge", { method: "POST", json: { ref: p.ref, name: `${tr("Badge")} — ${p.name}`, content: personVcard(p, settings) } });
      next[p.ref] = r.item.code;
    }
    setCodes(next);
    return next;
  };

  const print = async () => {
    const list = chosen.length ? chosen : person ? [person] : [];
    if (!list.length) return;
    setBusy("print");
    try {
      await ensureCodes(list);
      setPrinting(list);
    } catch (e) {
      fb.error(e);
    } finally {
      setBusy("");
    }
  };

  const exportCard = async (kind: "png" | "pdf") => {
    if (!person) return;
    setBusy(kind);
    try {
      if (settings.qr === "dynamic" && !codes[person.ref]) await ensureCodes([person]);
      await new Promise((r) => setTimeout(r, 80));
      const sides = [rectoRef.current, versoRef.current].filter((x): x is HTMLDivElement => !!x);
      const canvases = await Promise.all(sides.map((el) => snapshot(el)));
      const name = fileBase(`badge-${person.name}`);
      const { w, h } = SIZES[settings.orientation];
      if (kind === "png") {
        canvases.forEach((c, i) => c.toBlob((b) => b && downloadBlob(b, `${name}-${i ? "verso" : "recto"}.png`), "image/png"));
      } else {
        const { jsPDF } = await import("jspdf");
        const pdf = new jsPDF({ unit: "mm", format: [w, h], orientation: w > h ? "landscape" : "portrait", compress: true });
        canvases.forEach((c, i) => {
          if (i) pdf.addPage([w, h], w > h ? "landscape" : "portrait");
          pdf.addImage(c.toDataURL("image/png"), "PNG", 0, 0, w, h, undefined, "FAST");
        });
        pdf.setProperties({ title: person.name, creator: "PSIPROD" });
        downloadBlob(pdf.output("blob"), `${name}.pdf`);
      }
    } catch (e) {
      fb.error(errorMessage(e));
    } finally {
      setBusy("");
    }
  };

  const toggle = (ref: string) => setSelected((sel) => (sel.includes(ref) ? sel.filter((r) => r !== ref) : [...sel, ref]));
  const allSelected = list.length > 0 && list.every((p) => selected.includes(p.ref));
  const selectAll = () => setSelected((sel) => (allSelected ? sel.filter((r) => !list.some((p) => p.ref === r)) : [...new Set([...sel, ...list.map((p) => p.ref)])]));

  if (loading && !data) return <Loading />;

  const perSheet = SHEET[settings.orientation].cols * SHEET[settings.orientation].rows;
  const printCount = chosen.length || (person ? 1 : 0);
  const tabs = [
    { id: "team" as const, label: "Équipe", count: people.team.length },
    ...(data?.staff ? [{ id: "staff" as const, label: "Personnel (RH)", count: people.staff.length }] : []),
    { id: "custom" as const, label: settings.kind === "festival" ? "Accréditations" : "Ajoutés", count: people.custom.length },
  ];

  return (
    <div>
      <PageHeader
        title="Badges et accréditations"
        back="/admin/qr"
        description="Cartes d'équipe au format carte bancaire (CR80, 85,6 × 54 mm) et badges de festival, avec un QR code vCard au verso."
        actions={
          <Button variant="primary" icon="printer" loading={busy === "print"} disabled={!printCount} onClick={print}>
            {trn(printCount, "Imprimer {n} badge", "Imprimer {n} badges")}
          </Button>
        }
      />

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_380px] xl:grid-cols-[minmax(0,1fr)_420px]">
        <div className="min-w-0 space-y-6">
          <Card title="Modèle">
            <div className="space-y-5">
              <div className="flex flex-wrap gap-4">
                <Field label="Type de badge">
                  <Segmented label="Type de badge" value={settings.kind} onChange={(v) => set({ kind: v })} options={[{ value: "team", label: "Carte d'équipe" }, { value: "festival", label: "Accréditation festival" }]} />
                </Field>
                <Field label="Orientation">
                  <Segmented label="Orientation" value={settings.orientation} onChange={(v) => set({ orientation: v })} options={[{ value: "landscape", label: "Paysage" }, { value: "portrait", label: "Portrait" }]} />
                </Field>
                <Field label="Langue de la carte">
                  <Segmented label="Langue de la carte" value={settings.lang} onChange={(v) => set({ lang: v })} options={[{ value: "fr", label: "Français" }, { value: "en", label: "English" }, { value: "ar", label: "العربية" }]} />
                </Field>
              </div>
              {settings.kind === "festival" && (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Field label="Nom de l'événement" htmlFor="bd-event">
                    <Input id="bd-event" value={settings.event} maxLength={60} onChange={(e) => set({ event: e.target.value })} placeholder={tr("Festival Lumières 2027")} dir="auto" />
                  </Field>
                  <Field label="Dates / lieu" htmlFor="bd-eventsub">
                    <Input id="bd-eventsub" value={settings.eventSub} maxLength={60} onChange={(e) => set({ eventSub: e.target.value })} placeholder={tr("12–14 juin · Casablanca")} dir="auto" />
                  </Field>
                  <Field label="Catégorie par défaut" htmlFor="bd-cat" hint="Chaque personne ajoutée peut avoir sa propre catégorie (couleur d'accès).">
                    <Select id="bd-cat" value={settings.category} onChange={(e) => set({ category: e.target.value })}>
                      {CATEGORIES.map((c) => (
                        <option key={c.id} value={c.id}>
                          {tr(c.label)}
                        </option>
                      ))}
                    </Select>
                  </Field>
                </div>
              )}
              <div>
                <p className="mb-2 text-[13px] font-medium text-fg/75">{tr("Couleurs")}</p>
                <div className="flex flex-wrap gap-2">
                  {THEMES.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      aria-pressed={settings.theme === t.id}
                      onClick={() => set({ theme: t.id, bg: t.bg, fg: t.fg, accent: t.accent })}
                      className={cn("flex items-center gap-2 rounded-xl border px-3 py-2 text-sm", settings.theme === t.id ? "border-brand ring-2 ring-brand/20" : "border-fg/10 hover:border-fg/25")}
                    >
                      <span className="flex h-5 w-8 overflow-hidden rounded border border-fg/10">
                        <span className="flex-1" style={{ background: t.bg }} />
                        <span className="w-2" style={{ background: t.accent }} />
                      </span>
                      {tr(t.label)}
                    </button>
                  ))}
                </div>
                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <ColorField label="Fond" value={settings.bg} onChange={(v) => set({ bg: v, theme: "custom" })} />
                  <ColorField label="Texte" value={settings.fg} onChange={(v) => set({ fg: v, theme: "custom" })} />
                  <ColorField label="Accent" value={settings.accent} onChange={(v) => set({ accent: v, theme: "custom" })} />
                </div>
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field label="QR code au verso" hint={settings.qr === "dynamic" ? "Un code vCard par personne, créé automatiquement, modifiable et suivi (dossier « Badges »)." : settings.qr === "static" ? "La vCard est dans le code : sans connexion, mais non modifiable et plus dense." : undefined}>
                  <Segmented
                    label="QR code au verso"
                    size="sm"
                    value={settings.qr}
                    onChange={(v) => set({ qr: v })}
                    options={[
                      { value: "dynamic", label: "Dynamique" },
                      { value: "static", label: "Statique" },
                      { value: "none", label: "Aucun" },
                    ]}
                  />
                </Field>
                <Field label="Valable jusqu'au" htmlFor="bd-valid">
                  <Input id="bd-valid" type="date" dir="ltr" value={settings.valid} onChange={(e) => set({ valid: e.target.value })} />
                </Field>
              </div>
              <div className="flex flex-wrap gap-x-8 gap-y-3">
                <Toggle checked={settings.photo} onChange={(v) => set({ photo: v })} label="Photo" />
                <Toggle checked={settings.matricule} onChange={(v) => set({ matricule: v })} label="Matricule (personnel RH)" />
              </div>
              <div>
                <p className="mb-2 text-[13px] font-medium text-fg/75">{tr("Contact au verso (carte perdue, urgence)")}</p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Input value={settings.company} maxLength={60} onChange={(e) => set({ company: e.target.value })} placeholder="PSIPROD" aria-label={tr("Société")} />
                  <Input value={settings.phone} maxLength={30} onChange={(e) => set({ phone: e.target.value })} placeholder="+212 5 22 00 00 00" dir="ltr" inputMode="tel" aria-label={tr("Téléphone")} />
                  <Input value={settings.email} maxLength={80} onChange={(e) => set({ email: e.target.value })} placeholder="contact@psiprod.com" dir="ltr" type="email" aria-label={tr("E-mail")} />
                  <Input value={settings.website} maxLength={80} onChange={(e) => set({ website: e.target.value })} placeholder="https://www.psiprod.com" dir="ltr" aria-label={tr("Site web")} />
                </div>
              </div>
            </div>
          </Card>

          <Card title="Personnes" description="Cochez les personnes à imprimer ; cliquez sur un nom pour l'aperçu.">
            <Tabs tabs={tabs} value={tab} onChange={setTab} className="mb-4" />
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <SearchInput value={q} onChange={setQ} placeholder={tr("Rechercher…")} className="w-full sm:w-64" />
              {list.length > 0 && (
                <Button size="sm" variant="ghost" onClick={selectAll}>
                  {allSelected ? tr("Tout désélectionner") : tr("Tout sélectionner")}
                </Button>
              )}
              {tab === "custom" && (
                <div className="flex flex-wrap gap-2 sm:ms-auto">
                  <Button size="sm" icon="plus" onClick={() => setEditing({ id: randomId(), name: "", role: "", org: "", category: settings.category, photo: "", phone: "", email: "" })}>
                    {tr("Ajouter une personne")}
                  </Button>
                  <Button size="sm" icon="upload" onClick={() => setImporting(true)}>
                    {tr("Importer une liste")}
                  </Button>
                </div>
              )}
            </div>
            {list.length === 0 ? (
              <p className="rounded-xl border border-dashed border-fg/10 py-10 text-center text-sm text-fg/45">
                {tab === "team" ? tr("Aucun membre publié dans Équipe.") : tab === "staff" ? tr("Aucun employé.") : tr("Ajoutez des personnes (invités, artistes, presse, bénévoles…) ou importez une liste.")}
              </p>
            ) : (
              <ul className="divide-y divide-fg/[0.06] rounded-xl border border-fg/[0.08]">
                {list.map((p) => (
                  <li key={p.ref} className={cn("flex items-center gap-3 px-3 py-2", person?.ref === p.ref && "bg-brand/[0.04]")}>
                    <input type="checkbox" checked={selected.includes(p.ref)} onChange={() => toggle(p.ref)} className="h-4 w-4 shrink-0 accent-[var(--color-brand)]" aria-label={tr("Sélectionner {name}", { name: p.name })} />
                    <button type="button" onClick={() => setCurrent(p.ref)} className="flex min-w-0 flex-1 items-center gap-3 text-start">
                      <Avatar person={p} />
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium">{p.name}</span>
                        <span className="block truncate text-xs text-fg/50">{[p.role, p.department, p.matricule].filter(Boolean).join(" · ") || "—"}</span>
                      </span>
                    </button>
                    {settings.kind === "festival" && <span className="hidden h-2.5 w-2.5 shrink-0 rounded-full sm:block" style={{ background: cat(p.category).color }} title={tr(cat(p.category).label)} />}
                    {codes[p.ref] && settings.qr === "dynamic" && <QIcon name="qr" className="h-4 w-4 shrink-0 text-fg/35" />}
                    {p.source === "custom" && (
                      <>
                        <IconButton icon="edit" label="Modifier" onClick={() => setEditing(custom.find((c) => `custom:${c.id}` === p.ref) || null)} />
                        <IconButton icon="trash" label="Retirer" className="hover:text-brand" onClick={() => (setCustom((l) => l.filter((c) => `custom:${c.id}` !== p.ref)), setSelected((sel) => sel.filter((r) => r !== p.ref)))} />
                      </>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {selected.length > 0 && (
              <p className="mt-3 text-sm text-fg/55">
                {trn(selected.length, "{n} personne sélectionnée", "{n} personnes sélectionnées")} · {trn(Math.ceil(selected.length / perSheet), "{n} planche A4", "{n} planches A4")}
                <button type="button" className="ms-2 font-medium underline" onClick={() => setSelected([])}>
                  {tr("Vider")}
                </button>
              </p>
            )}
          </Card>
        </div>

        <aside className="min-w-0 space-y-4 lg:sticky lg:top-6" aria-label={tr("Aperçu")}>
          <div className="rounded-2xl border border-fg/[0.07] bg-surface p-5">
            <h2 className="mb-3 font-semibold">{tr("Aperçu")}</h2>
            {person ? (
              <>
                <div className={cn("flex flex-col items-center gap-4", settings.orientation === "portrait" && "sm:flex-row sm:items-start sm:justify-center lg:flex-col lg:items-center xl:flex-row xl:items-start")}>
                  <figure className="text-center">
                    <div ref={rectoRef} className="inline-block shadow-[0_8px_30px_rgba(0,0,0,0.18)]" style={{ borderRadius: "3.2mm" }}>
                      <Badge person={person} s={settings} side="recto" text="" rounded />
                    </div>
                    <figcaption className="mt-1.5 text-xs text-fg/45">{tr("Recto")}</figcaption>
                  </figure>
                  <figure className="text-center">
                    <div ref={versoRef} className="inline-block shadow-[0_8px_30px_rgba(0,0,0,0.18)]" style={{ borderRadius: "3.2mm" }}>
                      <Badge person={person} s={settings} side="verso" text={qrTextOf(person)} rounded />
                    </div>
                    <figcaption className="mt-1.5 text-xs text-fg/45">{tr("Verso")}</figcaption>
                  </figure>
                </div>
                {settings.qr === "dynamic" && !codes[person.ref] && <p className="mt-3 text-xs text-fg/50">{tr("Le QR code de cette personne sera créé à l'impression ou au téléchargement (aperçu provisoire).")}</p>}
                {settings.qr === "static" && <p className="mt-3 text-xs text-amber-700 dark:text-amber-300">{tr("vCard statique : code dense, imprimez en bonne qualité et testez-le avant de lancer la série.")}</p>}
                <div className="mt-4 grid grid-cols-2 gap-2">
                  <Button size="sm" icon="download" loading={busy === "png"} onClick={() => exportCard("png")}>
                    {tr("PNG (recto + verso)")}
                  </Button>
                  <Button size="sm" icon="download" loading={busy === "pdf"} onClick={() => exportCard("pdf")}>
                    {tr("PDF de la carte")}
                  </Button>
                </div>
              </>
            ) : (
              <p className="py-10 text-center text-sm text-fg/45">{tr("Choisissez ou ajoutez une personne.")}</p>
            )}
          </div>
          <div className="rounded-2xl border border-fg/[0.07] bg-surface p-5 text-sm">
            <h2 className="mb-2 font-semibold">{tr("Impression")}</h2>
            <Segmented
              label="Ordre des pages"
              size="sm"
              value={settings.order}
              onChange={(v) => set({ order: v })}
              options={[
                { value: "duplex", label: "Recto-verso alterné" },
                { value: "separate", label: "Rectos puis versos" },
              ]}
            />
            <ul className="mt-3 space-y-1.5 text-xs text-fg/55">
              <li>{tr("Planche A4 : {n} cartes par page, avec traits de coupe.", { n: perSheet })}</li>
              <li>{tr("Versos en miroir : imprimez en recto-verso, retournement sur le bord long, à l'échelle 100 % (sans « ajuster à la page »).")}</li>
              <li>{tr("Pour du PVC, enregistrez en PDF depuis la fenêtre d'impression et envoyez-le à l'imprimeur.")}</li>
            </ul>
          </div>
        </aside>
      </div>

      <PersonModal value={editing} onClose={() => setEditing(null)} onSave={(c) => (setCustom((l) => (l.some((x) => x.id === c.id) ? l.map((x) => (x.id === c.id ? c : x)) : [...l, c])), setCurrent(`custom:${c.id}`), setEditing(null))} />
      <ImportModal
        open={importing}
        onClose={() => setImporting(false)}
        category={settings.category}
        onImport={(rows) => {
          setCustom((l) => [...l, ...rows]);
          setSelected((sel) => [...sel, ...rows.map((r) => `custom:${r.id}`)]);
          setImporting(false);
          fb.success(trn(rows.length, "{n} personne ajoutée", "{n} personnes ajoutées"));
        }}
      />

      {printing && (
        <PaperStage>
          <Sheets people={printing} s={settings} textOf={(p) => qrTextOf(p)} />
        </PaperStage>
      )}
    </div>
  );
}

/* ------------------------------------------------------------ list bits */

function Avatar({ person }: { person: Person }) {
  return person.photo ? (
    <img src={person.photo} alt="" className="h-9 w-9 shrink-0 rounded-full object-cover" loading="lazy" />
  ) : (
    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-fg/[0.07] text-xs font-semibold text-fg/60">{initials(person.name)}</span>
  );
}

function PersonModal({ value, onClose, onSave }: { value: Custom | null; onClose: () => void; onSave: (c: Custom) => void }) {
  const [f, setF] = useState<Custom | null>(value);
  useEffect(() => setF(value), [value]);
  if (!f) return null;
  const up = (patch: Partial<Custom>) => setF({ ...f, ...patch });
  return (
    <Modal
      open={!!value}
      onClose={onClose}
      title={tr("Personne")}
      footer={
        <>
          <Button onClick={onClose}>{tr("Annuler")}</Button>
          <Button variant="primary" disabled={!f.name.trim()} onClick={() => onSave({ ...f, name: f.name.trim() })}>
            {tr("Enregistrer")}
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Nom complet" required className="sm:col-span-2" htmlFor="bp-name">
          <Input id="bp-name" value={f.name} maxLength={80} onChange={(e) => up({ name: e.target.value })} autoFocus dir="auto" />
        </Field>
        <Field label="Fonction / rôle" htmlFor="bp-role">
          <Input id="bp-role" value={f.role} maxLength={80} onChange={(e) => up({ role: e.target.value })} dir="auto" />
        </Field>
        <Field label="Organisation" htmlFor="bp-org">
          <Input id="bp-org" value={f.org} maxLength={80} onChange={(e) => up({ org: e.target.value })} dir="auto" />
        </Field>
        <Field label="Catégorie (accréditation)" htmlFor="bp-cat">
          <Select id="bp-cat" value={f.category} onChange={(e) => up({ category: e.target.value })}>
            {CATEGORIES.map((c) => (
              <option key={c.id} value={c.id}>
                {tr(c.label)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Téléphone" htmlFor="bp-phone">
          <Input id="bp-phone" value={f.phone} maxLength={30} dir="ltr" inputMode="tel" onChange={(e) => up({ phone: e.target.value })} />
        </Field>
        <Field label="E-mail" className="sm:col-span-2" htmlFor="bp-email">
          <Input id="bp-email" value={f.email} maxLength={80} dir="ltr" type="email" onChange={(e) => up({ email: e.target.value })} />
        </Field>
        <div className="sm:col-span-2">
          <MediaField label="Photo" value={f.photo} onChange={(photo) => up({ photo })} kind="image" aspect="aspect-square" />
        </div>
      </div>
      <p className="mt-4 text-xs text-fg/45">{tr("Les personnes ajoutées ici restent dans ce navigateur uniquement.")}</p>
    </Modal>
  );
}

function ImportModal({ open, onClose, onImport, category }: { open: boolean; onClose: () => void; onImport: (rows: Custom[]) => void; category: string }) {
  const [text, setText] = useState("");
  const rows = useMemo(
    () =>
      text
        .split(/\r?\n/)
        .map((l) => l.split(/[;\t]/).map((x) => x.trim()))
        .filter((c) => c[0])
        .slice(0, 500)
        .map((c) => {
          const k = (c[2] || "").toLowerCase();
          const found = CATEGORIES.find((x) => x.id === k || x.label.toLowerCase() === k || tr(x.label).toLowerCase() === k || Object.values(x.t).some((v) => v.toLowerCase() === k));
          return { id: randomId(), name: c[0].slice(0, 80), role: (c[1] || "").slice(0, 80), category: found?.id || category, org: (c[3] || "").slice(0, 80), photo: "", phone: (c[4] || "").slice(0, 30), email: (c[5] || "").slice(0, 80) };
        }),
    [text, category],
  );
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={tr("Importer une liste")}
      size="lg"
      footer={
        <>
          <Button onClick={onClose}>{tr("Annuler")}</Button>
          <Button variant="primary" disabled={!rows.length} onClick={() => (onImport(rows), setText(""))}>
            {trn(rows.length, "Ajouter {n} personne", "Ajouter {n} personnes")}
          </Button>
        </>
      }
    >
      <p className="mb-3 text-sm text-fg/60">{tr("Une personne par ligne. Colonnes séparées par un point-virgule ou une tabulation (copier-coller depuis Excel) : Nom ; Fonction ; Catégorie ; Organisation ; Téléphone ; E-mail.")}</p>
      <Textarea rows={8} value={text} onChange={(e) => setText(e.target.value)} placeholder={"Amina El Idrissi; Régie plateau; staff\nYoussef Benali; Photographe; presse; Le Matin"} dir="auto" />
      <p className="mt-2 text-xs text-fg/45">{tr("Catégories : {list}", { list: CATEGORIES.map((c) => tr(c.label).toLowerCase()).join(", ") })}</p>
    </Modal>
  );
}

/* ------------------------------------------------------------ the card */

function Badge({ person: p, s, side, text, rounded }: { person: Person; s: Settings; side: "recto" | "verso"; text: string; rounded?: boolean }) {
  const { w, h } = SIZES[s.orientation];
  const land = s.orientation === "landscape";
  const rtl = s.lang === "ar";
  const festival = s.kind === "festival";
  const category = cat(p.category);
  const dark = isDark(s.bg);
  const muted = dark ? "rgba(255,255,255,0.68)" : "rgba(0,0,0,0.58)";
  const accent = festival ? category.color : s.accent;
  const logo = dark ? "/media/brand/logo-light.svg" : "/media/brand/logo-dark.svg";
  const font = rtl ? '"IBM Plex Sans Arabic", "IBM Plex Sans", system-ui, sans-serif' : '"IBM Plex Sans", "IBM Plex Sans Arabic", system-ui, sans-serif';
  const validTxt = s.valid ? new Date(`${s.valid}T12:00:00`).toLocaleDateString(s.lang === "ar" ? "ar-MA" : s.lang === "en" ? "en-GB" : "fr-FR", { day: "2-digit", month: "2-digit", year: "numeric" }) : "";
  const root: CSSProperties = {
    width: `${w}mm`,
    height: `${h}mm`,
    position: "relative",
    overflow: "hidden",
    background: s.bg,
    color: s.fg,
    fontFamily: font,
    borderRadius: rounded ? "3.2mm" : 0,
    boxSizing: "border-box",
    direction: rtl ? "rtl" : "ltr",
    textAlign: "start",
    lineHeight: 1.25,
  };
  const nameSize = (base: number) => `${Math.max(base * 0.62, base - Math.max(0, p.name.length - 16) * 0.35)}pt`;

  if (side === "recto") {
    const photo = s.photo ? (
      p.photo ? (
        <img src={p.photo} alt="" crossOrigin="anonymous" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
      ) : (
        <div style={{ width: "100%", height: "100%", display: "grid", placeItems: "center", background: dark ? "rgba(255,255,255,0.1)" : "rgba(0,0,0,0.06)", fontWeight: 700, fontSize: land ? "16pt" : "20pt", color: muted }}>{initials(p.name)}</div>
      )
    ) : null;
    const label = festival ? ct(s.lang, "accreditation") : ct(s.lang, "teamCard");
    const lines = (
      <>
        <div style={{ fontWeight: 800, fontSize: nameSize(land ? 12.5 : 12), lineHeight: 1.1, wordBreak: "break-word" }}>{p.name}</div>
        {p.role && <div style={{ fontSize: land ? "7.6pt" : "7.4pt", marginTop: "1.2mm", fontWeight: 600 }}>{p.role}</div>}
        {(p.department || p.org) && <div style={{ fontSize: "6.6pt", color: muted, marginTop: "0.6mm" }}>{p.org || p.department}</div>}
        {s.matricule && p.matricule && (
          <div style={{ fontSize: "6.4pt", color: muted, marginTop: "0.8mm" }}>
            {ct(s.lang, "id")} <span dir="ltr">{p.matricule}</span>
          </div>
        )}
      </>
    );
    const band = festival ? (
      <div style={{ position: "absolute", insetInline: 0, bottom: 0, height: land ? "11mm" : "14mm", background: category.color, color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 900, letterSpacing: rtl ? 0 : "0.14em", fontSize: land ? "13pt" : "14pt" }}>
        {category.t[s.lang]}
      </div>
    ) : (
      <div style={{ position: "absolute", insetInline: 0, bottom: 0, height: land ? "6.5mm" : "8mm", background: accent, color: isDark(accent) ? "#fff" : "#0b0b0c", display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0 4mm", fontSize: "6pt", fontWeight: 600 }}>
        <span dir="ltr">{s.website.replace(/^https?:\/\//, "").replace(/\/$/, "")}</span>
        {validTxt && (
          <span>
            {ct(s.lang, "valid")} <span dir="ltr">{validTxt}</span>
          </span>
        )}
      </div>
    );
    const head = (
      <div style={{ display: "flex", alignItems: "center", justifyContent: land ? "space-between" : "center", gap: "2mm" }}>
        <img src={logo} alt="PSIPROD" style={{ height: land ? "5mm" : "5.6mm", width: "auto", display: "block" }} />
        {land && <span style={{ fontSize: "5.6pt", fontWeight: 700, letterSpacing: rtl ? 0 : "0.16em", textTransform: "uppercase", color: muted }}>{label}</span>}
      </div>
    );
    const event = festival && (s.event || s.eventSub) && (
      <div style={{ marginTop: land ? "2mm" : "2.6mm", textAlign: land ? "start" : "center" }}>
        {s.event && <div style={{ fontWeight: 800, fontSize: land ? "8.4pt" : "8.8pt", color: s.fg }}>{s.event}</div>}
        {s.eventSub && <div style={{ fontSize: "6.2pt", color: muted }}>{s.eventSub}</div>}
      </div>
    );
    return (
      <div style={root}>
        {!festival && <div style={{ position: "absolute", insetInlineStart: 0, top: 0, bottom: 0, width: "1.6mm", background: accent }} />}
        <div style={{ position: "absolute", inset: 0, padding: land ? "4mm 4.5mm" : "5mm 4mm", paddingBottom: festival ? (land ? "13mm" : "16mm") : land ? "8.5mm" : "10mm", display: "flex", flexDirection: "column" }}>
          {head}
          {event}
          {land ? (
            <div style={{ display: "flex", gap: "4mm", alignItems: "center", marginTop: "auto" }}>
              {photo && <div style={{ width: festival ? "18mm" : "21mm", height: festival ? "18mm" : "24mm", borderRadius: "2mm", overflow: "hidden", flexShrink: 0, border: `0.5mm solid ${accent}` }}>{photo}</div>}
              <div style={{ minWidth: 0, flex: 1 }}>{lines}</div>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", marginTop: "auto", marginBottom: "auto" }}>
              {photo && <div style={{ width: festival ? "24mm" : "28mm", height: festival ? "24mm" : "28mm", borderRadius: "50%", overflow: "hidden", border: `0.6mm solid ${accent}`, marginBottom: "3mm" }}>{photo}</div>}
              {lines}
            </div>
          )}
        </div>
        {band}
      </div>
    );
  }

  // ---- verso
  const qrStyle: QrStyle = { ...DEFAULT_STYLE, ecc: "M", margin: 2, fg: "#0b0b0c", bg: "#ffffff", eyeFrame: "rounded", eyeRadius: 30, eyeBall: "rounded", eyeFrameColor: isDark(accent) && accent.toLowerCase() !== "#ffffff" ? accent : "", logo: "", frame: "none" };
  const contact = [s.phone, s.email].filter(Boolean);
  const qr = text ? (
    <div style={{ background: "#fff", borderRadius: "1.6mm", padding: "0.6mm", width: land ? "33mm" : "34mm", flexShrink: 0 }}>
      <QrSvg text={text} style={qrStyle} />
    </div>
  ) : null;
  const info = (
    <div style={{ minWidth: 0, flex: 1, fontSize: "6pt", lineHeight: 1.35 }}>
      {text && <div style={{ fontWeight: 700, fontSize: "6.8pt", marginBottom: "1.6mm" }}>{ct(s.lang, "scan")}</div>}
      <div style={{ color: muted }}>{festival ? ct(s.lang, "personal") : ct(s.lang, "property", { c: s.company || "PSIPROD" })}</div>
      {contact.length > 0 && (
        <div style={{ marginTop: "1.6mm" }}>
          <span style={{ fontWeight: 700 }}>{ct(s.lang, "contact")} : </span>
          <span dir="ltr">{contact.join(" · ")}</span>
        </div>
      )}
      {s.website && (
        <div dir="ltr" style={{ marginTop: "0.6mm", color: muted, textAlign: rtl ? "right" : "left" }}>
          {s.website.replace(/^https?:\/\//, "").replace(/\/$/, "")}
        </div>
      )}
      {validTxt && (
        <div style={{ marginTop: "1.6mm", fontWeight: 700 }}>
          {ct(s.lang, "valid")} <span dir="ltr">{validTxt}</span>
        </div>
      )}
    </div>
  );
  return (
    <div style={root}>
      <div style={{ position: "absolute", insetInline: 0, top: 0, height: "1.6mm", background: accent }} />
      <div style={{ position: "absolute", inset: 0, padding: land ? "4.5mm" : "5mm 4mm", display: "flex", flexDirection: land ? "row" : "column", alignItems: "center", gap: land ? "4mm" : "3mm", textAlign: land ? "start" : "center" }}>
        {qr}
        {info}
      </div>
      <img src={dark ? "/media/brand/logo-light.svg" : "/media/brand/logo-dark.svg"} alt="" style={{ position: "absolute", bottom: "3mm", insetInlineEnd: "4mm", height: "3.2mm", width: "auto", opacity: 0.8 }} />
    </div>
  );
}

/* ------------------------------------------------------------ A4 sheets */

function Sheets({ people, s, textOf }: { people: Person[]; s: Settings; textOf: (p: Person) => string }) {
  const { w, h } = SIZES[s.orientation];
  const g = SHEET[s.orientation];
  const per = g.cols * g.rows;
  const gridW = g.cols * w + (g.cols - 1) * g.gx;
  const gridH = g.rows * h + (g.rows - 1) * g.gy;
  const left = (210 - gridW) / 2;
  const top = (297 - gridH) / 2;
  const pages: Person[][] = [];
  for (let i = 0; i < people.length; i += per) pages.push(people.slice(i, i + per));
  const sheet = (chunk: Person[], side: "recto" | "verso", key: string) => (
    <div key={key} style={{ width: "210mm", height: "297mm", position: "relative", background: "#fff", pageBreakAfter: "always", breakAfter: "page", overflow: "hidden" }}>
      <CropMarks cols={g.cols} rows={g.rows} w={w} h={h} gx={g.gx} gy={g.gy} left={left} top={top} />
      {chunk.map((p, i) => {
        const r = Math.floor(i / g.cols);
        const c0 = i % g.cols;
        // Long-edge duplex: the back of column c is printed at column (cols - 1 - c).
        const c = side === "verso" ? g.cols - 1 - c0 : c0;
        return (
          <div key={p.ref} style={{ position: "absolute", left: `${left + c * (w + g.gx)}mm`, top: `${top + r * (h + g.gy)}mm` }}>
            <Badge person={p} s={s} side={side} text={side === "verso" ? textOf(p) : ""} />
          </div>
        );
      })}
    </div>
  );
  const out: ReactNode[] = [];
  if (s.order === "duplex") pages.forEach((chunk, i) => out.push(sheet(chunk, "recto", `r${i}`), sheet(chunk, "verso", `v${i}`)));
  else {
    pages.forEach((chunk, i) => out.push(sheet(chunk, "recto", `r${i}`)));
    pages.forEach((chunk, i) => out.push(sheet(chunk, "verso", `v${i}`)));
  }
  return <div>{out}</div>;
}

function CropMarks({ cols, rows, w, h, gx, gy, left, top }: { cols: number; rows: number; w: number; h: number; gx: number; gy: number; left: number; top: number }) {
  const marks: ReactNode[] = [];
  const len = 4;
  const off = 1.5;
  const line = (k: string, x: number, y: number, mw: number, mh: number) => <div key={k} style={{ position: "absolute", left: `${x}mm`, top: `${y}mm`, width: `${mw}mm`, height: `${mh}mm`, background: "#000" }} />;
  const gridW = cols * w + (cols - 1) * gx;
  const gridH = rows * h + (rows - 1) * gy;
  for (let c = 0; c < cols; c++)
    for (const x of [left + c * (w + gx), left + c * (w + gx) + w]) {
      marks.push(line(`t${c}-${x}`, x - 0.075, top - off - len, 0.15, len));
      marks.push(line(`b${c}-${x}`, x - 0.075, top + gridH + off, 0.15, len));
    }
  for (let r = 0; r < rows; r++)
    for (const y of [top + r * (h + gy), top + r * (h + gy) + h]) {
      marks.push(line(`l${r}-${y}`, left - off - len, y - 0.075, len, 0.15));
      marks.push(line(`r${r}-${y}`, left + gridW + off, y - 0.075, len, 0.15));
    }
  return <>{marks}</>;
}

/* ------------------------------------------------------------ PNG snapshot of a card */

/** Raster copy of an element (300 dpi). SVG <img> are drawn on a canvas first (html2canvas renders them poorly). */
async function snapshot(el: HTMLElement): Promise<HTMLCanvasElement> {
  const scale = 300 / 96;
  const imgs = Array.from(el.querySelectorAll("img"));
  await Promise.all(imgs.map((i) => (i.complete ? Promise.resolve() : new Promise((r) => ((i.onload = r), (i.onerror = r))))));
  const svgPng = new Map<number, string>();
  imgs.forEach((img, i) => {
    if (!/\.svg(\?|$)/i.test(img.currentSrc || img.src)) return;
    try {
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(img.clientWidth * scale));
      c.height = Math.max(1, Math.round(img.clientHeight * scale));
      c.getContext("2d")?.drawImage(img, 0, 0, c.width, c.height);
      svgPng.set(i, c.toDataURL("image/png"));
    } catch {
      /* keep the original */
    }
  });
  const { default: html2canvas } = await import("html2canvas-pro");
  return html2canvas(el, {
    scale,
    backgroundColor: null,
    useCORS: true,
    logging: false,
    onclone: (_doc, clone) => {
      Array.from(clone.querySelectorAll("img")).forEach((img, i) => {
        const png = svgPng.get(i);
        if (png) img.src = png;
      });
      clone.style.boxShadow = "none";
    },
  });
}
