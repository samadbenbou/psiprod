/**
 * Staff file form (Personnel): Identité, Contact, Poste & contrat, Paie & banque, Documents.
 * - CIN recto / verso and other personal documents are private files (database), never the media library.
 * - "Scanner la CIN" reads the card with the AI and fills the fields for review (never saved automatically).
 * - The assistant panel can fill this form while it is open (form bridge); filled fields are highlighted.
 * - IBAN / RIB / SWIFT are checked as you type (same rules as the server).
 */
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { useNavigate } from "react-router";
import { api } from "../../lib/api";
import { intlPhone } from "../../lib/phone";
import { cn } from "../../lib/utils";
import { SkillsInput } from "../skills";
import { tr, trn, trNode } from "../i18n";
import { MediaField } from "../media";
import { roleLabel } from "../roles";
import { Button, Field, Icon, Input, PhoneField, Modal, Select, Textarea, useFeedback } from "../ui";
import { CONTRACTS, STAFF_STATUS, dateFr } from "../biz/calc";
import type { Staff } from "../biz/types";
import { checkIban, checkRib, checkSwift, compactIban, digitsOnly, formatIban, formatRib, ibanFromRib, ribFromIban } from "./bank";
import { CinScanBox, type ScanOutcome } from "./CinScan";
import { AIcon } from "./icons";
import { CinSlots, StaffDocuments, pendingFromBlob, uploadPending, useStaffFiles, type PendingFile } from "./StaffFiles";
import { takeImages, useAiStatus, useFormBridge, type CinImages, type Confidence, type StaffFill } from "./store";

export type UserLite = { id: number; name: string; email: string; role: string };
/** Staff data opened in the form; `_review` = fields filled by the assistant, to highlight. */
export type StaffDraft = Partial<Staff> & { _review?: Record<string, Confidence> };

const DEPARTMENTS = ["Direction", "Création & direction artistique", "Design", "Développement", "Production vidéo", "3D & motion", "Contenu & rédaction", "Marketing", "Événementiel", "Administration & finance"];

type Tab = "identity" | "contact" | "job" | "pay" | "docs";
const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: "identity", label: "Identité", icon: "idcard" },
  { id: "contact", label: "Contact", icon: "phone" },
  { id: "job", label: "Poste & contrat", icon: "briefcase" },
  { id: "pay", label: "Paie & banque", icon: "wallet" },
  { id: "docs", label: "Documents", icon: "file" },
];

const TAB_OF: Record<string, Tab> = {};
const put = (tab: Tab, keys: string) => keys.split(" ").forEach((k) => (TAB_OF[k] = tab));
put("identity", "name first_name last_name name_ar gender birth_date birth_place nationality cin cin_expiry family_status children photo");
put("contact", "phone email personal_email address city emergency_contact_name emergency_contact_phone");
put("job", "role department status contract start_date end_date matricule category user_id skills permissions notes");
put("pay", "base_salary monthly_cost cnss_number cimr_number bank_name rib iban swift");

/** Fields the assistant may fill (see STAFF_PROPS in api/_lib/assistant.js). */
const FILLABLE = new Set(Object.keys(TAB_OF).filter((k) => !["photo", "user_id", "permissions"].includes(k)));
const NUMBERS = new Set(["base_salary", "monthly_cost", "children"]);
const DATES = new Set(["birth_date", "cin_expiry", "start_date", "end_date"]);
const ENUMS: Record<string, string[]> = {
  gender: ["m", "f"],
  status: Object.keys(STAFF_STATUS),
  contract: Object.keys(CONTRACTS),
  family_status: ["single", "married", "divorced", "widowed"],
};

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CIN_RE = /^[A-Z]{1,2}\d{3,7}$/;
const compose = (first?: string, last?: string) => [first?.trim(), last?.trim()].filter(Boolean).join(" ");
const todayIso = () => new Date().toISOString().slice(0, 10);
const daysUntil = (iso: string) => Math.round((Date.parse(`${iso}T00:00:00`) - Date.parse(`${todayIso()}T00:00:00`)) / 86_400_000);

/** Values from the assistant / scan → clean form values (unknown keys and invalid values are dropped). */
function normalize(fields: StaffFill): Partial<Staff> {
  const out: Record<string, unknown> = {};
  for (const [k, raw] of Object.entries(fields || {})) {
    if (!FILLABLE.has(k) || raw === null || raw === undefined || raw === "") continue;
    if (NUMBERS.has(k)) {
      const n = Number(String(raw).replace(/\s/g, "").replace(",", "."));
      if (Number.isFinite(n) && n >= 0) out[k] = k === "children" ? Math.round(n) : n;
    } else if (DATES.has(k)) {
      const s = String(raw).slice(0, 10);
      if (/^\d{4}-\d{2}-\d{2}$/.test(s)) out[k] = s;
    } else if (ENUMS[k]) {
      const s = String(raw).toLowerCase();
      if (ENUMS[k].includes(s)) out[k] = s;
    } else if (k === "cin") out[k] = String(raw).toUpperCase().replace(/\s/g, "");
    else if (k === "iban") out[k] = formatIban(String(raw));
    else if (k === "rib") out[k] = formatRib(String(raw));
    else if (k === "swift") out[k] = String(raw).toUpperCase().replace(/\s/g, "");
    else out[k] = String(raw).slice(0, 500);
  }
  return out as Partial<Staff>;
}

type Errors = Partial<Record<string, string>>;

function validate(f: Partial<Staff>, initialRib: string): Errors {
  const e: Errors = {};
  if (!f.name?.trim()) e.name = "Le nom complet est obligatoire.";
  if (f.email && !EMAIL.test(f.email.trim())) e.email = "Adresse e-mail invalide.";
  if (f.personal_email && !EMAIL.test(f.personal_email.trim())) e.personal_email = "Adresse e-mail invalide.";
  const ib = checkIban(f.iban || "");
  if (ib === "format") e.iban = "IBAN mal formé : au Maroc, MA suivi de 26 chiffres (28 caractères).";
  if (ib === "key") e.iban = "Clé de contrôle IBAN incorrecte : vérifiez les chiffres saisis.";
  // A RIB already on file is only checked when it is changed (older files may hold an unchecked value).
  if (digitsOnly(f.rib || "") !== digitsOnly(initialRib)) {
    const rb = checkRib(f.rib || "");
    if (rb === "format") e.rib = "Le RIB doit contenir exactement 24 chiffres.";
    if (rb === "key") e.rib = "Clé RIB incorrecte : vérifiez les chiffres (les 2 derniers forment la clé).";
  }
  if (!e.iban && !e.rib && ib === "ok" && checkRib(f.rib || "") === "ok") {
    const inIban = ribFromIban(f.iban || "");
    if (inIban && inIban !== digitsOnly(f.rib || "")) e.iban = "L’IBAN ne correspond pas au RIB saisi.";
  }
  if (checkSwift(f.swift || "") === "format") e.swift = "Code SWIFT / BIC invalide : 8 ou 11 caractères (ex. BCMAMAMC).";
  return e;
}

const HL: Record<Confidence, string> = {
  high: "border-emerald-500/60! bg-emerald-500/[0.05]!",
  medium: "border-amber-500/80! bg-amber-400/[0.08]!",
  low: "border-brand/70! bg-brand/[0.05]!",
};
const HL_TAG: Record<Confidence, [string, string]> = {
  high: ["Lu par l’IA", "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300"],
  medium: ["À vérifier", "bg-amber-400/20 text-amber-800 dark:text-amber-300"],
  low: ["Incertain", "bg-brand/10 text-brand-600 dark:text-red-400"],
};

function ReviewTag({ c }: { c: Confidence }) {
  const [label, cls] = HL_TAG[c];
  return (
    <span className={cn("inline-flex shrink-0 items-center gap-1 rounded-full px-1.5 py-px text-[10.5px] font-semibold", cls)}>
      <Icon name="sparkles" className="h-3 w-3" />
      {tr(label)}
    </span>
  );
}

function Section({ title, children, hint }: { title: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className="sm:col-span-2">
      <div className="mb-3 mt-2 flex items-center gap-3">
        <h4 className="text-[11.5px] font-semibold uppercase tracking-[0.08em] text-fg/45">{tr(title)}</h4>
        <span className="h-px flex-1 bg-fg/[0.07]" />
      </div>
      {hint && <p className="-mt-1 mb-3 text-xs text-fg/45">{hint}</p>}
      {children}
    </div>
  );
}

export function StaffModal({ person, users, onClose, onSaved }: { person: StaffDraft | null; users: UserLite[]; onClose: () => void; onSaved: () => void }) {
  const fb = useFeedback();
  const nav = useNavigate();
  const ai = useAiStatus();
  const [f, setF] = useState<Partial<Staff>>({});
  const [tab, setTab] = useState<Tab>("identity");
  const [saving, setSaving] = useState(false);
  const [tried, setTried] = useState(false);
  const [hl, setHl] = useState<Record<string, Confidence>>({});
  const [filled, setFilled] = useState(0);
  const [scanOpen, setScanOpen] = useState(false);
  const [scanInfo, setScanInfo] = useState<{ warnings: string[]; expired: boolean } | null>(null);
  const [pending, setPending] = useState<PendingFile[]>([]);
  const [scanFiles, setScanFiles] = useState<PendingFile[]>([]);
  const [keepScan, setKeepScan] = useState(true);
  const autoName = useRef(true);
  const initialRib = useRef("");
  const tabsRef = useRef<HTMLDivElement>(null);
  const files = useStaffFiles(person ? person.id : null);

  const addPending = useCallback((p: PendingFile) => setPending((l) => [...l.filter((x) => !(x.kind === p.kind && (p.kind === "cin_front" || p.kind === "cin_back"))), p]), []);
  const removePending = useCallback((key: string) => {
    setPending((l) => l.filter((x) => x.key !== key));
    setScanFiles((l) => l.filter((x) => x.key !== key));
  }, []);

  const addImages = useCallback(
    (images: CinImages | null | undefined) => {
      const list = (["front", "back"] as const).flatMap((side) => {
        const b = images?.[side];
        return b ? [pendingFromBlob(side === "front" ? "cin_front" : "cin_back", b)] : [];
      });
      if (!list.length) return;
      setScanFiles(list);
      setKeepScan(true);
      list.forEach(addPending);
    },
    [addPending],
  );

  // Open / reset.
  useEffect(() => {
    if (!person) return;
    const { _review, ...p } = person;
    const base: Partial<Staff> = { status: "active", contract: "cdi", name: "", role: "", department: "", email: "", phone: "", photo: "", skills: "", permissions: "", notes: "", start_date: null, monthly_cost: null, user_id: null, ...p };
    if (base.iban) base.iban = formatIban(base.iban);
    setF(base);
    autoName.current = !base.name || base.name === compose(base.first_name, base.last_name);
    initialRib.current = person.id ? person.rib || "" : "";
    setTried(false);
    setTab("identity");
    setScanOpen(false);
    setScanInfo(null);
    setPending([]);
    setScanFiles([]);
    setHl(_review || {});
    setFilled(_review ? Object.keys(_review).length : 0);
    const imgs = takeImages();
    if (imgs) addImages(imgs);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [person]);

  // Free the previews of files that were never saved.
  useEffect(() => {
    if (person) return;
    setPending((l) => {
      l.forEach((p) => URL.revokeObjectURL(p.url));
      return [];
    });
  }, [person]);

  const set = <K extends keyof Staff>(k: K, v: Staff[K]) => {
    setF((x) => {
      const n = { ...x, [k]: v };
      if ((k === "first_name" || k === "last_name") && autoName.current) n.name = compose(n.first_name, n.last_name);
      return n;
    });
    if (k === "name") autoName.current = !v || v === compose(f.first_name, f.last_name);
    if (hl[k as string])
      setHl((h) => {
        const n = { ...h };
        delete n[k as string];
        return n;
      });
  };

  /** Fill from the assistant or the ID card scan (the user reviews, then saves). */
  const apply = useCallback(
    (fields: StaffFill, o?: { confidence?: Record<string, Confidence>; images?: CinImages }) => {
      const clean = normalize(fields);
      const keys = Object.keys(clean);
      if (!keys.length && !o?.images) return;
      setF((x) => {
        const n = { ...x, ...clean };
        if (!clean.name && (clean.first_name || clean.last_name) && (autoName.current || !x.name)) n.name = compose(n.first_name, n.last_name);
        if (clean.name) autoName.current = clean.name === compose(n.first_name, n.last_name);
        return n;
      });
      setHl((h) => ({ ...h, ...Object.fromEntries(keys.map((k) => [k, o?.confidence?.[k] ?? "medium"])) }));
      setFilled(keys.length);
      if (o?.images) addImages(o.images);
      const first = TABS.find((t) => keys.some((k) => TAB_OF[k] === t.id));
      if (first) setTab(first.id);
    },
    [addImages],
  );

  useFormBridge(person ? { kind: "staff", apply } : null);

  const onScan = (o: ScanOutcome) => {
    apply(o.fields, { confidence: o.confidence, images: o.images });
    setScanOpen(false);
    setScanInfo({ warnings: o.warnings, expired: o.expired });
  };

  const toggleKeep = (on: boolean) => {
    setKeepScan(on);
    if (on) scanFiles.forEach(addPending);
    else setPending((l) => l.filter((p) => !scanFiles.some((s) => s.key === p.key)));
  };

  const errors = useMemo(() => validate(f, initialRib.current), [f]);
  const shown = (k: string) => (tried ? errors[k] : undefined);
  const tabErrors = (t: Tab) => tried && Object.keys(errors).some((k) => TAB_OF[k] === t);
  const tabReview = (t: Tab) => Object.keys(hl).filter((k) => TAB_OF[k] === t).length;

  const save = async () => {
    setTried(true);
    const keys = Object.keys(errors);
    if (keys.length) {
      const first = TABS.find((t) => keys.some((k) => TAB_OF[k] === t.id));
      if (first) setTab(first.id);
      fb.error(new Error(tr("Vérifiez les champs signalés en rouge.")));
      return;
    }
    setSaving(true);
    try {
      const empty = (v: unknown) => v === null || v === undefined || v === "";
      const rib = digitsOnly(f.rib || "");
      const body = {
        ...f,
        phone: intlPhone(f.phone),
        emergency_contact_phone: intlPhone(f.emergency_contact_phone),
        monthly_cost: empty(f.monthly_cost) ? "" : f.monthly_cost,
        base_salary: empty(f.base_salary) ? "" : f.base_salary,
        iban: compactIban(f.iban || ""),
        rib: rib.length === 24 ? rib : (f.rib || "").trim(),
        swift: (f.swift || "").replace(/\s/g, "").toUpperCase(),
        cin: (f.cin || "").replace(/\s/g, "").toUpperCase(),
      };
      const r = f.id ? await api<{ item: Staff }>(`admin/biz/staff/${f.id}`, { method: "PUT", json: body }) : await api<{ item: Staff }>("admin/biz/staff", { method: "POST", json: body });
      const id = r.item?.id || f.id;
      let failed = 0;
      if (id && pending.length) failed = await uploadPending(id, pending);
      if (failed) fb.error(new Error(trn(failed, "Fiche enregistrée, mais {n} fichier n’a pas pu être envoyé.", "Fiche enregistrée, mais {n} fichiers n’ont pas pu être envoyés.", { n: failed })));
      else fb.success(tr("Fiche enregistrée."));
      onSaved();
    } catch (e) {
      fb.error(e);
    } finally {
      setSaving(false);
    }
  };

  /* ---------------------------------------------------------------- field helpers */

  const inputCls = (k: string, extra?: string) => cn(shown(k) && "border-brand!", hl[k] && HL[hl[k]], extra);
  const hintOf = (k: string, hint?: ReactNode) => (shown(k) ? <span className="text-brand-600 dark:text-red-400">{tr(errors[k] || "")}</span> : hint);

  type TextOpts = { type?: string; placeholder?: string; dir?: "rtl" | "ltr" | "auto"; inputMode?: "numeric" | "email" | "text"; className?: string; hint?: ReactNode; upper?: boolean; required?: boolean; autoComplete?: string };
  const text = (k: keyof Staff & string, label: string, o: TextOpts = {}) => (
    <Field label={label} required={o.required} className={o.className} htmlFor={`sf-${k}`} action={hl[k] ? <ReviewTag c={hl[k]} /> : undefined} hint={hintOf(k, o.hint)}>
      <Input
        id={`sf-${k}`}
        type={o.type || "text"}
        value={(f[k] as string | null | undefined) ?? ""}
        onChange={(e) => set(k, (o.upper ? e.target.value.toUpperCase() : e.target.value) as never)}
        placeholder={o.placeholder ? tr(o.placeholder) : undefined}
        dir={o.dir}
        inputMode={o.inputMode}
        autoComplete={o.autoComplete || "off"}
        aria-invalid={shown(k) ? true : undefined}
        className={inputCls(k)}
      />
    </Field>
  );
  const phone = (k: "phone" | "emergency_contact_phone", label: string) => (
    <Field label={label} htmlFor={`sf-${k}`} action={hl[k] ? <ReviewTag c={hl[k]} /> : undefined}>
      <PhoneField id={`sf-${k}`} value={f[k] || ""} onChange={(v) => set(k, v)} className={inputCls(k)} />
    </Field>
  );
  const date = (k: keyof Staff & string, label: string, hint?: ReactNode) => (
    <Field label={label} htmlFor={`sf-${k}`} action={hl[k] ? <ReviewTag c={hl[k]} /> : undefined} hint={hintOf(k, hint)}>
      <Input id={`sf-${k}`} type="date" value={(f[k] as string | null | undefined) || ""} onChange={(e) => set(k, (e.target.value || null) as never)} className={inputCls(k)} />
    </Field>
  );
  const num = (k: "base_salary" | "monthly_cost", label: string, hint?: ReactNode) => (
    <Field label={label} htmlFor={`sf-${k}`} action={hl[k] ? <ReviewTag c={hl[k]} /> : undefined} hint={hintOf(k, hint)}>
      <Input id={`sf-${k}`} type="number" step="0.01" min={0} inputMode="decimal" value={f[k] ?? ""} onChange={(e) => set(k, e.target.value === "" ? null : Number(e.target.value))} className={inputCls(k)} />
    </Field>
  );
  const sel = (k: keyof Staff & string, label: string, options: [string, string][], blank = true) => (
    <Field label={label} htmlFor={`sf-${k}`} action={hl[k] ? <ReviewTag c={hl[k]} /> : undefined}>
      <Select id={`sf-${k}`} value={(f[k] as string | undefined) ?? ""} onChange={(e) => set(k, e.target.value as never)} className={inputCls(k)}>
        {blank && <option value="">—</option>}
        {options.map(([v, l]) => (
          <option key={v} value={v}>
            {trNode(l)}
          </option>
        ))}
      </Select>
    </Field>
  );

  /* ---------------------------------------------------------------- computed hints */

  const cinHint = (() => {
    const c = (f.cin || "").trim();
    if (c && !CIN_RE.test(c)) return <span className="text-amber-700 dark:text-amber-300">{tr("Format inhabituel : 1 ou 2 lettres puis des chiffres (ex. BE123456).")}</span>;
    return undefined;
  })();
  const expiryHint = (() => {
    if (!f.cin_expiry) return undefined;
    const d = daysUntil(f.cin_expiry);
    if (d < 0) return <span className="font-medium text-brand-600 dark:text-red-400">{tr("Carte expirée depuis le {date}.", { date: dateFr(f.cin_expiry) })}</span>;
    if (d <= 90) return <span className="font-medium text-amber-700 dark:text-amber-300">{trn(d, "Expire dans {n} jour.", "Expire dans {n} jours.", { n: d })}</span>;
    return undefined;
  })();
  const ribState = checkRib(f.rib || "");
  const ibanState = checkIban(f.iban || "");
  const okHint = (label: string) => (
    <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300">
      <Icon name="check" className="h-3.5 w-3.5" />
      {tr(label)}
    </span>
  );
  const suggestedIban = ribState === "ok" ? ibanFromRib(f.rib || "") : "";
  const canFillIban = !!suggestedIban && compactIban(f.iban || "") !== suggestedIban;

  const reviewCount = Object.keys(hl).length;

  const onTabKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
    e.preventDefault();
    const i = TABS.findIndex((t) => t.id === tab);
    const rtl = document.documentElement.dir === "rtl";
    const step = (e.key === "ArrowRight") !== rtl ? 1 : -1;
    const next = e.key === "Home" ? 0 : e.key === "End" ? TABS.length - 1 : (i + step + TABS.length) % TABS.length;
    setTab(TABS[next].id);
    tabsRef.current?.querySelectorAll<HTMLButtonElement>("[role=tab]")[next]?.focus();
  };

  const docCount = files.items.length + pending.length;

  return (
    <Modal
      open={!!person}
      onClose={onClose}
      size="lg"
      title={f.id ? f.name || tr("Fiche employé") : tr("Nouveau membre")}
      footer={
        <>
          {f.id && (
            <Button icon="printer" className="sm:me-auto" onClick={() => nav(`/admin/hr-documents/new?staff=${f.id}`)}>
              {tr("Imprimer un document")}
            </Button>
          )}
          <Button variant="ghost" onClick={onClose}>
            {tr("Annuler")}
          </Button>
          <Button variant="primary" icon="check" loading={saving} onClick={save}>
            {tr("Enregistrer")}
          </Button>
        </>
      }
    >
      <div className="sticky top-0 z-10 -mx-5 -mt-5 mb-5 border-b border-fg/[0.06] bg-surface/95 px-3 py-2 backdrop-blur">
        <div ref={tabsRef} role="tablist" aria-label={tr("Sections de la fiche")} onKeyDown={onTabKey} className="flex gap-1 overflow-x-auto [scrollbar-width:none]">
          {TABS.map((t) => {
            const on = tab === t.id;
            const rv = tabReview(t.id);
            const n = t.id === "docs" ? docCount : 0;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                id={`sf-tab-${t.id}`}
                aria-selected={on}
                aria-controls="sf-panel"
                tabIndex={on ? 0 : -1}
                onClick={() => setTab(t.id)}
                className={cn("relative inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg px-3 text-[13px] font-medium transition-colors", on ? "bg-fg text-surface" : "text-fg/60 hover:bg-fg/5 hover:text-fg")}
              >
                <Icon name={t.icon} className="h-4 w-4" />
                {tr(t.label)}
                {!!n && <span className={cn("rounded-full px-1.5 text-[10.5px] font-semibold tabular-nums", on ? "bg-surface/20" : "bg-fg/[0.07]")}>{n}</span>}
                {!!rv && !tabErrors(t.id) && <span className="h-1.5 w-1.5 rounded-full bg-amber-500" aria-label={trn(rv, "{n} champ à vérifier", "{n} champs à vérifier", { n: rv })} />}
                {tabErrors(t.id) && <span className="h-2 w-2 rounded-full bg-brand ring-2 ring-surface" aria-label={tr("Champs à corriger")} />}
              </button>
            );
          })}
        </div>
      </div>

      {!!reviewCount && (tab === "identity" || tabReview(tab) > 0) && (
        <div className="mb-5 flex items-start gap-3 rounded-xl border border-amber-500/25 bg-amber-400/[0.08] p-3 text-[13px]" role="status">
          <AIcon name="scan" className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300" />
          <div className="min-w-0 flex-1">
            <p className="font-medium text-fg/85">{trn(filled || reviewCount, "L’assistant a pré-rempli {n} champ : vérifiez-le avant d’enregistrer.", "L’assistant a pré-rempli {n} champs : vérifiez-les avant d’enregistrer.", { n: filled || reviewCount })}</p>
            <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-fg/55">
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-emerald-500" />
                {tr("lecture sûre")}
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-amber-500" />
                {tr("à vérifier")}
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-brand" />
                {tr("incertain")}
              </span>
            </p>
            {scanInfo && (scanInfo.expired || scanInfo.warnings.length > 0) && (
              <ul className="mt-2 list-disc space-y-0.5 ps-4 text-xs text-fg/65">
                {scanInfo.expired && <li className="font-medium text-brand-600 dark:text-red-400">{tr("Cette carte d’identité est expirée.")}</li>}
                {scanInfo.warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            )}
            {scanFiles.length > 0 && (
              <label className="mt-2 flex cursor-pointer items-center gap-2 text-xs font-medium text-fg/75">
                <input type="checkbox" checked={keepScan} onChange={(e) => toggleKeep(e.target.checked)} className="h-4 w-4 accent-brand" />
                {tr("Garder les photos de la CIN dans le dossier privé de l’employé")}
              </label>
            )}
          </div>
          <button type="button" onClick={() => setHl({})} className="shrink-0 rounded-md px-2 py-1 text-xs font-medium text-fg/55 hover:bg-fg/5 hover:text-fg">
            {tr("Tout est vérifié")}
          </button>
        </div>
      )}

      <div id="sf-panel" role="tabpanel" aria-labelledby={`sf-tab-${tab}`} className="sm:min-h-[440px]">
        {tab === "identity" && (
          <div className="grid gap-4 sm:grid-cols-2">
            {ai && !ai.scan && ai.admin && (
              <p className="rounded-xl bg-amber-500/10 p-3 text-[13px] text-amber-700 sm:col-span-2">
                {tr("Pour remplir la fiche depuis la CIN :")} {tr("L'IA gratuite n'est disponible que sur le site en ligne.")}
              </p>
            )}
            {ai?.scan &&
              (scanOpen ? (
                <div className="sm:col-span-2">
                  <p className="mb-2 flex items-center gap-2 text-sm font-semibold">
                    <AIcon name="scan" className="h-4 w-4 text-brand" />
                    {tr("Scanner la CIN (recto/verso)")}
                  </p>
                  <CinScanBox onDone={onScan} onCancel={() => setScanOpen(false)} />
                </div>
              ) : f.cin ? (
                <div className="flex justify-end sm:col-span-2">
                  <Button size="sm" onClick={() => setScanOpen(true)}>
                    <AIcon name="scan" className="h-4 w-4 text-brand" />
                    {tr("Scanner la CIN (recto/verso)")}
                  </Button>
                </div>
              ) : (
                <div className="flex flex-col gap-3 rounded-xl border border-dashed border-brand/30 bg-brand/[0.03] p-3.5 sm:col-span-2 sm:flex-row sm:items-center">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand/10 text-brand">
                    <AIcon name="scan" className="h-5 w-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold">{tr("Remplir depuis la carte d’identité")}</p>
                    <p className="text-xs text-fg/55">{tr("Photographiez la CIN : nom, prénom, n° CIN, dates et adresse sont remplis pour vérification.")}</p>
                  </div>
                  <Button size="sm" variant="primary" onClick={() => setScanOpen(true)} className="shrink-0">
                    <AIcon name="camera" className="h-4 w-4" />
                    {tr("Scanner la CIN (recto/verso)")}
                  </Button>
                </div>
              ))}
            {text("first_name", "Prénom", { autoComplete: "off" })}
            {text("last_name", "Nom de famille")}
            {text("name", "Nom complet", { required: true, hint: "Repris dans les attestations et bulletins de paie." })}
            {text("name_ar", "Nom en arabe", { dir: "rtl", placeholder: "الاسم الكامل" })}
            {sel("gender", "Civilité", [
              ["m", "Monsieur"],
              ["f", "Madame"],
            ])}
            {text("nationality", "Nationalité", { placeholder: "Marocaine" })}
            {date("birth_date", "Date de naissance")}
            {text("birth_place", "Lieu de naissance")}
            {text("cin", "N° CIN", { upper: true, placeholder: "BE123456", hint: cinHint })}
            {date("cin_expiry", "CIN valable jusqu’au", expiryHint)}
            {sel("family_status", "Situation familiale", [
              ["single", "Célibataire"],
              ["married", "Marié(e)"],
              ["divorced", "Divorcé(e)"],
              ["widowed", "Veuf / veuve"],
            ])}
            <Field label="Enfants à charge" htmlFor="sf-children" action={hl.children ? <ReviewTag c={hl.children} /> : undefined}>
              <Input id="sf-children" type="number" min={0} max={30} value={f.children ?? 0} onChange={(e) => set("children", Math.max(0, Math.round(Number(e.target.value) || 0)))} className={inputCls("children")} />
            </Field>
            <Section
              title="Carte d’identité — fichiers privés"
              hint={
                <span className="inline-flex items-center gap-1.5">
                  <Icon name="lock" className="h-3.5 w-3.5" />
                  {tr("Stockées dans la base de données, jamais dans la médiathèque publique.")}
                </span>
              }
            >
              <CinSlots files={files} pending={pending} onPending={addPending} onRemovePending={removePending} />
            </Section>
            <div className="sm:col-span-2">
              <MediaField label="Photo de profil" hint="Image de la médiathèque (publique) : n’utilisez pas la photo de la CIN." value={f.photo || ""} onChange={(v) => set("photo", v)} aspect="aspect-square max-w-[120px]" />
            </div>
          </div>
        )}

        {tab === "contact" && (
          <div className="grid gap-4 sm:grid-cols-2">
            {phone("phone", "Téléphone")}
            {text("email", "E-mail professionnel", { type: "email", inputMode: "email", dir: "ltr" })}
            {text("personal_email", "E-mail personnel", { type: "email", inputMode: "email", dir: "ltr" })}
            {text("city", "Ville")}
            {text("address", "Adresse", { className: "sm:col-span-2", dir: "auto" })}
            <Section title="Contact d’urgence">
              <div className="grid gap-4 sm:grid-cols-2">
                {text("emergency_contact_name", "Nom et lien", { placeholder: "Ex. Amina Bennani (sœur)" })}
                {phone("emergency_contact_phone", "Téléphone d’urgence")}
              </div>
            </Section>
          </div>
        )}

        {tab === "job" && (
          <div className="grid gap-4 sm:grid-cols-2">
            {text("role", "Poste", { placeholder: "Directeur de création, monteur, développeur…" })}
            <Field label="Département" htmlFor="sf-department" action={hl.department ? <ReviewTag c={hl.department} /> : undefined}>
              <Input id="sf-department" value={f.department || ""} onChange={(e) => set("department", e.target.value)} list="staff-depts" className={inputCls("department")} />
              <datalist id="staff-depts">
                {DEPARTMENTS.map((d) => (
                  <option key={d} value={d} />
                ))}
              </datalist>
            </Field>
            {sel(
              "status",
              "Statut",
              Object.entries(STAFF_STATUS).map(([k, v]) => [k, v.label]),
              false,
            )}
            {sel("contract", "Contrat", Object.entries(CONTRACTS), false)}
            {date("start_date", "Date d’entrée")}
            {date("end_date", "Date de sortie", tr("Pour le certificat de travail."))}
            {text("matricule", "Matricule")}
            {text("category", "Catégorie / échelon")}
            <Field label="Compte du tableau de bord" hint="Associe la fiche à un utilisateur (ses accès dépendent de son rôle)." className="sm:col-span-2" htmlFor="sf-user">
              <Select id="sf-user" value={f.user_id ?? ""} onChange={(e) => set("user_id", Number(e.target.value) || null)}>
                <option value="">{tr("— Aucun —")}</option>
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name} — {roleLabel(u.role)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Compétences" className="sm:col-span-2" htmlFor="sf-skills" action={hl.skills ? <ReviewTag c={hl.skills} /> : undefined}>
              <SkillsInput id="sf-skills" value={f.skills || ""} onChange={(v) => set("skills", v)} />
            </Field>
            <Field label="Affectations & permissions" hint="Projets, documents ou droits particuliers (note interne)." className="sm:col-span-2">
              <Textarea rows={2} value={f.permissions || ""} onChange={(e) => set("permissions", e.target.value)} />
            </Field>
            <Field label="Notes" className="sm:col-span-2" action={hl.notes ? <ReviewTag c={hl.notes} /> : undefined}>
              <Textarea rows={2} value={f.notes || ""} onChange={(e) => set("notes", e.target.value)} className={inputCls("notes")} />
            </Field>
          </div>
        )}

        {tab === "pay" && (
          <div className="grid gap-4 sm:grid-cols-2">
            {num("base_salary", "Salaire de base mensuel brut (MAD)", tr("Utilisé par les bulletins de paie et attestations de salaire."))}
            {num("monthly_cost", "Coût mensuel (MAD)", tr("Salaire chargé ou forfait freelance — visible uniquement par l’administration et la finance."))}
            {text("cnss_number", "N° d’immatriculation CNSS", { inputMode: "numeric", dir: "ltr" })}
            {text("cimr_number", "N° CIMR", { inputMode: "numeric", dir: "ltr", hint: "Retraite complémentaire, si l’employé est affilié." })}
            <Section title="Coordonnées bancaires">
              <div className="grid gap-4 sm:grid-cols-2">
                {text("bank_name", "Banque", { placeholder: "Ex. Attijariwafa bank, BMCE, CIH…" })}
                {text("swift", "Code SWIFT / BIC", { upper: true, dir: "ltr", placeholder: "BCMAMAMC" })}
                <Field label="RIB (24 chiffres)" className="sm:col-span-2" htmlFor="sf-rib" action={hl.rib ? <ReviewTag c={hl.rib} /> : undefined} hint={hintOf("rib", ribState === "ok" ? okHint("Clé RIB valide") : ribState === "key" && !shown("rib") ? <span className="text-amber-700 dark:text-amber-300">{tr("Clé RIB incorrecte : vérifiez les chiffres (les 2 derniers forment la clé).")}</span> : tr("Banque (3) · ville (3) · compte (16) · clé (2)"))}>
                  <Input
                    id="sf-rib"
                    value={f.rib || ""}
                    inputMode="numeric"
                    dir="ltr"
                    autoComplete="off"
                    placeholder="011 780 0000123456789012 34"
                    onChange={(e) => set("rib", e.target.value.replace(/[^\d\s]/g, "").slice(0, 32))}
                    onBlur={() => f.rib && set("rib", formatRib(f.rib))}
                    aria-invalid={shown("rib") ? true : undefined}
                    className={inputCls("rib", "font-mono tracking-wide")}
                  />
                </Field>
                <Field
                  label="IBAN"
                  className="sm:col-span-2"
                  htmlFor="sf-iban"
                  action={
                    hl.iban ? (
                      <ReviewTag c={hl.iban} />
                    ) : canFillIban ? (
                      <button type="button" onClick={() => set("iban", formatIban(suggestedIban))} className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium text-brand-600 dark:text-red-400 hover:bg-brand/[0.06]">
                        <Icon name="wand" className="h-3.5 w-3.5" />
                        {tr("Calculer depuis le RIB")}
                      </button>
                    ) : undefined
                  }
                  hint={hintOf("iban", ibanState === "ok" ? okHint("IBAN valide") : tr("MA + 2 chiffres de contrôle + RIB (28 caractères)."))}
                >
                  <Input
                    id="sf-iban"
                    value={f.iban || ""}
                    dir="ltr"
                    autoComplete="off"
                    placeholder="MA64 0115 1900 0001 2050 0053 4921"
                    onChange={(e) => set("iban", e.target.value.toUpperCase().replace(/[^A-Z0-9\s]/g, "").slice(0, 42))}
                    onBlur={() => f.iban && set("iban", formatIban(f.iban))}
                    aria-invalid={shown("iban") ? true : undefined}
                    className={inputCls("iban", "font-mono tracking-wide")}
                  />
                </Field>
              </div>
            </Section>
          </div>
        )}

        {tab === "docs" && (
          <div>
            <StaffDocuments files={files} pending={pending} onPending={addPending} onRemovePending={removePending} />
            {pending.length > 0 && <p className="mt-3 text-xs text-fg/50">{tr("Les fichiers « À enregistrer » sont envoyés quand vous enregistrez la fiche.")}</p>}
          </div>
        )}
      </div>
    </Modal>
  );
}
