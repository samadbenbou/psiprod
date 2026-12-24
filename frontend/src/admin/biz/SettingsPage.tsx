/** Paramètres & Modèles: company identity, legal IDs, branding, numbering, PDF columns, footer, VAT & currencies, e-mail. */
import { useEffect, useMemo, useState } from "react";
import { api } from "../../lib/api";
import { cn } from "../../lib/utils";
import { MediaField } from "../media";
import { Button, Card, Field, Icon, IconButton, Input, PhoneField, PageHeader, SaveBar, Select, Textarea, Toggle, useFeedback, useUnsavedWarning } from "../ui";
import { CURRENCY_LABEL, DOC_META, TAX_OPTIONS, computeTotals, formatNumber, today } from "./calc";
import { Alert } from "./components";
import { DocumentView, ScaledPaper } from "./DocumentView";
import { setBizSettings, useBiz } from "./store";
import type { BizSettings, DocRenderData, DocType, Line, Numbering, NumberingKey, VerifyDocKind } from "./types";
import { VERIFY_DEFAULT_TYPES } from "./AuthQr";
import { ContractsSection } from "./ContractSettings";
import { tr, trNode } from "../i18n";

type Section = "company" | "legal" | "branding" | "numbering" | "columns" | "footer" | "tax" | "email" | "contracts" | "verify";

const SECTIONS: { id: Section; label: string; icon: string; hint: string }[] = [
  { id: "company", label: "Coordonnées & Contact", icon: "idcard", hint: "Raison sociale, adresse, téléphones" },
  { id: "legal", label: "Identifiants fiscaux & légaux", icon: "shield", hint: "ICE, RC, IF, TP, CNSS, banque" },
  { id: "branding", label: "Logos, filigrane, cachet & couleurs", icon: "palette", hint: "Identité visuelle des documents" },
  { id: "numbering", label: "Structure & numérotation", icon: "hash", hint: "Préfixes, compteurs, mode de prix" },
  { id: "columns", label: "Colonnes du tableau PDF", icon: "columns", hint: "Afficher, renommer, réordonner" },
  { id: "footer", label: "Pied de page & conditions", icon: "file", hint: "Conditions de règlement, mentions" },
  { id: "tax", label: "Devises & TVA", icon: "percent", hint: "Devise, taux par défaut, taux de change" },
  { id: "email", label: "E-mail & dépenses", icon: "mail", hint: "Modèle d’envoi, catégories" },
  { id: "contracts", label: "Contrats", icon: "stamp", hint: "Signataire, conditions, bibliothèque de clauses FR / AR / EN" },
  { id: "verify", label: "QR d’authenticité", icon: "qr", hint: "Vérification en ligne des documents émis" },
];

const PREVIEW_SECTIONS: Section[] = ["company", "legal", "branding", "numbering", "columns", "footer", "verify"];

const PRESETS: { name: string; primary: string; head_bg: string; head_text: string }[] = [
  { name: "Noir PSIPROD", primary: "#0b0b0c", head_bg: "#0b0b0c", head_text: "#ffffff" },
  { name: "Rouge signature", primary: "#e3262f", head_bg: "#e3262f", head_text: "#ffffff" },
  { name: "Bleu nuit", primary: "#1d3a6e", head_bg: "#1d3a6e", head_text: "#ffffff" },
  { name: "Émeraude", primary: "#0f7a5c", head_bg: "#e7f4ef", head_text: "#0f5a44" },
  { name: "Or", primary: "#9a7419", head_bg: "#f6efdd", head_text: "#5e4710" },
  { name: "Graphite clair", primary: "#2b2b2f", head_bg: "#f1f1f3", head_text: "#2b2b2f" },
];

const COLUMN_HINT: Record<string, string> = {
  ref: "Référence article",
  designation: "Libellé + description",
  qty: "Quantité",
  unit: "Unité (jour, heure, pièce…)",
  price: "Prix unitaire",
  discount: "Remise de ligne (%)",
  tax: "Taux de TVA",
  total_ht: "Montant HT de la ligne",
  total_ttc: "Montant TTC de la ligne",
};

const EMAIL_VARS = ["{type}", "{number}", "{company}", "{client}", "{total}", "{type_lower}"];

const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

export function SettingsPage() {
  const fb = useFeedback();
  const { biz, defaults, meta, error } = useBiz();
  const [f, setF] = useState<BizSettings | null>(null);
  const [saving, setSaving] = useState(false);
  const [section, setSection] = useState<Section>(() => (SECTIONS.some((s) => s.id === location.hash.slice(1)) ? (location.hash.slice(1) as Section) : "company"));
  const [previewType, setPreviewType] = useState<DocType>("invoice");

  useEffect(() => {
    if (biz && !f) setF(clone(biz));
  }, [biz, f]);
  const dirty = useMemo(() => !!f && !!biz && JSON.stringify(f) !== JSON.stringify(biz), [f, biz]);
  useUnsavedWarning(dirty);

  const go = (s: Section) => {
    setSection(s);
    history.replaceState(null, "", `#${s}`);
  };

  if (error) return <Alert title={tr("Paramètres indisponibles")}>{tr("Impossible de charger les paramètres commerciaux.")}</Alert>;
  if (!f || !defaults || !meta) return <div className="h-96 animate-pulse rounded-2xl bg-fg/[0.04]" />;

  const set = <K extends keyof BizSettings>(k: K, v: BizSettings[K]) => setF((x) => (x ? { ...x, [k]: v } : x));
  const patch = <K extends "company" | "legal" | "bank" | "branding" | "print" | "footer" | "email">(k: K, v: Partial<BizSettings[K]>) => setF((x) => (x ? { ...x, [k]: { ...x[k], ...v } } : x));

  const save = async () => {
    setSaving(true);
    try {
      const r = await api<{ settings: BizSettings }>("admin/biz/settings", { method: "PUT", json: { settings: f } });
      setBizSettings(r.settings);
      setF(clone(r.settings));
      fb.success("Paramètres enregistrés.");
    } catch (e) {
      fb.error(e);
    } finally {
      setSaving(false);
    }
  };

  const showPreview = PREVIEW_SECTIONS.includes(section);

  return (
    <div>
      <PageHeader title={tr("Paramètres & modèles")} description={tr("Ces réglages s’appliquent aux devis, factures, avoirs, bons de livraison et bons de commande — à l’écran, en PDF, à l’impression et sur les liens partagés.")} />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[250px_minmax(0,1fr)]">
        <nav aria-label={tr("Sections des paramètres")} className="min-w-0 lg:sticky lg:top-20 lg:self-start">
          <ul className="flex gap-1 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible">
            {SECTIONS.map((s) => (
              <li key={s.id} className="shrink-0">
                <button
                  type="button"
                  onClick={() => go(s.id)}
                  aria-current={section === s.id ? "page" : undefined}
                  className={cn("flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-start transition-colors", section === s.id ? "bg-surface shadow-sm ring-1 ring-fg/[0.07]" : "text-fg/60 hover:bg-fg/[0.04] hover:text-fg")}
                >
                  <Icon name={s.icon} className={cn("mt-0.5 h-[18px] w-[18px] shrink-0", section === s.id && "text-brand-600")} />
                  <span className="min-w-0">
                    <span className="block whitespace-nowrap text-sm font-medium lg:whitespace-normal">{trNode(s.label)}</span>
                    <span className="hidden text-xs text-fg/45 lg:block">{trNode(s.hint)}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </nav>

        <div className={cn("grid min-w-0 gap-6", showPreview && "2xl:grid-cols-[minmax(0,1fr)_minmax(0,520px)]")}>
          <div className="min-w-0 space-y-6">
            {section === "company" && <CompanySection f={f} patch={patch} set={set} />}
            {section === "legal" && <LegalSection f={f} patch={patch} />}
            {section === "branding" && <BrandingSection f={f} patch={patch} defaults={defaults} />}
            {section === "numbering" && <NumberingSection f={f} set={set} patch={patch} />}
            {section === "columns" && <ColumnsSection f={f} set={set} defaults={defaults} />}
            {section === "footer" && <FooterSection f={f} patch={patch} defaults={defaults} />}
            {section === "tax" && <TaxSection f={f} set={set} meta={meta} />}
            {section === "email" && <EmailSection f={f} patch={patch} set={set} mail={meta.mail} />}
            {section === "contracts" && <ContractsSection f={f} set={set} />}
            {section === "verify" && <VerifySection f={f} patch={patch} />}
          </div>
          {showPreview && (
            <aside className="min-w-0 2xl:sticky 2xl:top-20 2xl:self-start">
              <Card
                title={tr("Aperçu en direct")}
                description={tr("Exemple de document avec vos réglages non enregistrés.")}
                actions={
                  <Select value={previewType} onChange={(e) => setPreviewType(e.target.value as DocType)} className="h-8 w-auto text-[13px]" aria-label={tr("Type de document de l’aperçu")}>
                    {(["invoice", "quote", "delivery", "credit", "purchase"] as DocType[]).map((t) => (
                      <option key={t} value={t}>
                        {tr(DOC_META[t].label)}
                      </option>
                    ))}
                  </Select>
                }
              >
                <div className="max-h-[78vh] overflow-auto rounded-xl bg-fg/[0.04] p-3">
                  <ScaledPaper>
                    <DocumentView data={sampleDoc(f, previewType)} />
                  </ScaledPaper>
                </div>
              </Card>
            </aside>
          )}
        </div>
      </div>
      <SaveBar dirty={dirty} saving={saving} onSave={save} onReset={() => biz && setF(clone(biz))} label={tr("Modifications non enregistrées")} />
    </div>
  );
}

/* ------------------------------------------------------------------ sections */

type Patch = <K extends "company" | "legal" | "bank" | "branding" | "print" | "footer" | "email">(k: K, v: Partial<BizSettings[K]>) => void;
type SetFn = <K extends keyof BizSettings>(k: K, v: BizSettings[K]) => void;

function CompanySection({ f, patch, set }: { f: BizSettings; patch: Patch; set: SetFn }) {
  const c = f.company;
  const inp = (k: keyof BizSettings["company"], label: string, props: { type?: string; placeholder?: string; className?: string; required?: boolean } = {}) => (
    <Field label={label} required={props.required} className={props.className}>
      <Input type={props.type || "text"} value={c[k]} placeholder={props.placeholder} onChange={(e) => patch("company", { [k]: e.target.value })} />
    </Field>
  );
  const tel = (k: "phone" | "phone2", label: string) => (
    <Field label={label} htmlFor={`biz-${k}`}>
      <PhoneField id={`biz-${k}`} value={c[k] || ""} onChange={(v) => patch("company", { [k]: v })} />
    </Field>
  );
  return (
    <>
      <Card title={tr("Coordonnées de l’entreprise")} description={tr("Affichées dans l’en-tête de chaque document.")}>
        <div className="grid gap-4 sm:grid-cols-2">
          {inp("name", "Raison sociale", { required: true })}
          {inp("tagline", "Activité / slogan", { placeholder: "Agence créative, production & 3D" })}
          {inp("address", "Adresse", { className: "sm:col-span-2" })}
          {inp("zip", "Code postal")}
          {inp("city", "Ville")}
          {inp("country", "Pays")}
          {inp("capital", "Capital social", { placeholder: "100 000 MAD" })}
        </div>
      </Card>
      <Card title={tr("Contact")}>
        <div className="grid gap-4 sm:grid-cols-2">
          {tel("phone", "Téléphone")}
          {tel("phone2", "Téléphone 2 / WhatsApp")}
          {inp("email", "E-mail", { type: "email" })}
          {inp("website", "Site web")}
        </div>
      </Card>
      <Card title={tr("Délais par défaut")} description={tr("Pré-remplis à la création d’un document ; modifiables document par document.")}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={tr("Échéance des factures (jours)")} hint={tr("0 = paiement à réception")}>
            <Input type="number" min={0} max={365} value={f.payment_terms} onChange={(e) => set("payment_terms", Math.max(0, Number(e.target.value) || 0))} />
          </Field>
          <Field label={tr("Validité des devis (jours)")}>
            <Input type="number" min={1} max={365} value={f.quote_validity} onChange={(e) => set("quote_validity", Math.max(1, Number(e.target.value) || 1))} />
          </Field>
        </div>
      </Card>
    </>
  );
}

function LegalSection({ f, patch }: { f: BizSettings; patch: Patch }) {
  const l = f.legal;
  const b = f.bank;
  return (
    <>
      <Card title={tr("Identifiants fiscaux & légaux")} description={tr("Repris dans les mentions légales du pied de page des PDF (obligatoires sur les factures au Maroc).")}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="I.C.E" hint={tr("Identifiant Commun de l’Entreprise — 15 chiffres")}>
            <Input value={l.ice} inputMode="numeric" onChange={(e) => patch("legal", { ice: e.target.value })} />
          </Field>
          <Field label="R.C" hint={tr("Registre du commerce")}>
            <Input value={l.rc} onChange={(e) => patch("legal", { rc: e.target.value })} />
          </Field>
          <Field label="I.F" hint={tr("Identifiant fiscal")}>
            <Input value={l.if_number} onChange={(e) => patch("legal", { if_number: e.target.value })} />
          </Field>
          <Field label={tr("T.P / Patente")}>
            <Input value={l.tp} onChange={(e) => patch("legal", { tp: e.target.value })} />
          </Field>
          <Field label={tr("N° CNSS")}>
            <Input value={l.cnss} onChange={(e) => patch("legal", { cnss: e.target.value })} />
          </Field>
        </div>
        {l.ice && !/^\d{15}$/.test(l.ice.replace(/\s/g, "")) && <p className="mt-3 text-xs text-amber-700 dark:text-amber-400">{tr("L’ICE comporte normalement 15 chiffres.")}</p>}
        <div className="mt-5 grid gap-3 border-t border-fg/[0.06] pt-5">
          <Toggle checked={f.print.show_legal} onChange={(v) => patch("print", { show_legal: v })} label={tr("Afficher les mentions légales en pied de page")} />
          <Toggle checked={f.print.show_client_ice} onChange={(v) => patch("print", { show_client_ice: v })} label={tr("Afficher les identifiants du client (ICE, TVA, SIRET…) dans le bloc client")} />
        </div>
      </Card>
      <Card title={tr("Coordonnées bancaires")} description={tr("Affichées sous les totaux des factures et devis pour faciliter le virement.")}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={tr("Banque")}>
            <Input value={b.name} onChange={(e) => patch("bank", { name: e.target.value })} />
          </Field>
          <Field label={tr("Titulaire du compte")}>
            <Input value={b.account_name} onChange={(e) => patch("bank", { account_name: e.target.value })} />
          </Field>
          <Field label={tr("RIB (24 chiffres)")} className="sm:col-span-2">
            <Input value={b.rib} inputMode="numeric" onChange={(e) => patch("bank", { rib: e.target.value })} />
          </Field>
          <Field label="IBAN">
            <Input value={b.iban} onChange={(e) => patch("bank", { iban: e.target.value })} />
          </Field>
          <Field label={tr("SWIFT / BIC")}>
            <Input value={b.swift} onChange={(e) => patch("bank", { swift: e.target.value })} />
          </Field>
        </div>
        <div className="mt-5 border-t border-fg/[0.06] pt-5">
          <Toggle checked={f.print.show_bank} onChange={(v) => patch("print", { show_bank: v })} label={tr("Afficher les coordonnées bancaires sur les documents")} />
        </div>
      </Card>
    </>
  );
}

function Slider({ label, value, min, max, step = 1, unit, onChange }: { label: string; value: number; min: number; max: number; step?: number; unit: string; onChange: (v: number) => void }) {
  return (
    <Field label={label}>
      <div className="flex items-center gap-3">
        <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="h-2 flex-1 cursor-pointer accent-brand" aria-label={label} />
        <span className="w-16 shrink-0 rounded-md bg-fg/[0.05] px-2 py-1 text-center text-xs font-semibold tabular-nums">
          {value}
          {unit}
        </span>
      </div>
    </Field>
  );
}

function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const [txt, setTxt] = useState(value);
  useEffect(() => setTxt(value), [value]);
  return (
    <Field label={label}>
      <div className="flex items-center gap-2">
        <label className="relative h-10 w-12 shrink-0 cursor-pointer overflow-hidden rounded-lg border border-fg/15" style={{ background: value }}>
          <input type="color" value={value} onChange={(e) => onChange(e.target.value)} className="absolute inset-0 h-full w-full cursor-pointer opacity-0" aria-label={label} />
        </label>
        <Input
          value={txt}
          maxLength={7}
          className="font-mono uppercase"
          onChange={(e) => {
            setTxt(e.target.value);
            if (/^#[0-9a-f]{6}$/i.test(e.target.value)) onChange(e.target.value.toLowerCase());
          }}
          onBlur={() => setTxt(value)}
          aria-label={`${label} (hexadécimal)`}
        />
      </div>
    </Field>
  );
}

function BrandingSection({ f, patch, defaults }: { f: BizSettings; patch: Patch; defaults: BizSettings }) {
  const br = f.branding;
  return (
    <>
      <Card title={tr("Logo")}>
        <div className="grid gap-5 sm:grid-cols-2">
          <MediaField label={tr("Logo des documents")} value={br.logo} onChange={(v) => patch("branding", { logo: v })} aspect="aspect-[3/1]" fit="contain" hint={tr("SVG ou PNG transparent, version foncée (fond blanc).")} />
          <div className="space-y-4">
            <Slider label={tr("Largeur du logo")} value={br.logo_width} min={40} max={320} unit=" px" onChange={(v) => patch("branding", { logo_width: v })} />
            <Button size="sm" variant="ghost" icon="refresh" onClick={() => patch("branding", { logo: defaults.branding.logo, logo_width: defaults.branding.logo_width })}>
              {tr("Logo PSIPROD par défaut")}
            </Button>
          </div>
        </div>
      </Card>
      <Card title={tr("Filigrane")} description={tr("Image très légère placée au centre de la page, derrière le contenu.")}>
        <Toggle checked={br.watermark_enabled} onChange={(v) => patch("branding", { watermark_enabled: v, watermark: v && !br.watermark ? br.logo : br.watermark })} label={tr("Activer le filigrane")} />
        {br.watermark_enabled && (
          <div className="mt-5 grid gap-5 sm:grid-cols-2">
            <div>
              <MediaField label={tr("Image du filigrane")} value={br.watermark} onChange={(v) => patch("branding", { watermark: v })} aspect="aspect-[3/2]" fit="contain" />
              {br.watermark !== br.logo && (
                <Button size="sm" variant="ghost" className="mt-2" onClick={() => patch("branding", { watermark: br.logo })}>
                  {tr("Utiliser le logo")}
                </Button>
              )}
            </div>
            <div className="space-y-4">
              <Slider label={tr("Taille (largeur de page)")} value={br.watermark_size} min={10} max={100} unit=" %" onChange={(v) => patch("branding", { watermark_size: v })} />
              <Slider label={tr("Opacité")} value={br.watermark_opacity} min={1} max={40} unit=" %" onChange={(v) => patch("branding", { watermark_opacity: v })} />
              <p className="text-xs text-fg/45">{tr("Conseil : 4 à 8 % d’opacité reste lisible à l’impression.")}</p>
            </div>
          </div>
        )}
      </Card>
      <Card title={tr("Cachet & signature")} description={tr("Image du cachet commercial signé, placée dans le bloc « Cachet et signature ».")}>
        <div className="grid gap-5 sm:grid-cols-2">
          <MediaField label={tr("Cachet (PNG transparent)")} value={br.stamp} onChange={(v) => patch("branding", { stamp: v })} aspect="aspect-[3/2]" fit="contain" />
          <div className="space-y-4">
            <Slider label={tr("Largeur du cachet")} value={br.stamp_width} min={60} max={320} unit=" px" onChange={(v) => patch("branding", { stamp_width: v })} />
            <Toggle checked={f.print.show_signature} onChange={(v) => patch("print", { show_signature: v })} label={tr("Afficher le bloc signatures")} hint={tr("Bon pour accord (devis), reçu conforme (BL) et cachet de l’entreprise.")} />
          </div>
        </div>
      </Card>
      <Card title={tr("Couleurs")} description={tr("Couleur principale (titres, total TTC) et en-tête du tableau.")}>
        <div className="mb-5 flex flex-wrap gap-2">
          {PRESETS.map((p) => {
            const active = p.primary === br.primary && p.head_bg === br.head_bg && p.head_text === br.head_text;
            return (
              <button
                key={p.name}
                type="button"
                onClick={() => patch("branding", { primary: p.primary, head_bg: p.head_bg, head_text: p.head_text })}
                aria-pressed={active}
                className={cn("flex items-center gap-2 rounded-full border py-1 ps-1 pe-3 text-[13px] transition-colors", active ? "border-fg/40 bg-fg/[0.05] font-medium" : "border-fg/10 hover:border-fg/25")}
              >
                <span className="flex overflow-hidden rounded-full ring-1 ring-fg/10">
                  <span className="h-5 w-3" style={{ background: p.primary }} />
                  <span className="h-5 w-3" style={{ background: p.head_bg }} />
                </span>
                {p.name}
              </button>
            );
          })}
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <ColorField label={tr("Couleur principale")} value={br.primary} onChange={(v) => patch("branding", { primary: v })} />
          <ColorField label={tr("Fond en-tête tableau")} value={br.head_bg} onChange={(v) => patch("branding", { head_bg: v })} />
          <ColorField label={tr("Texte en-tête tableau")} value={br.head_text} onChange={(v) => patch("branding", { head_text: v })} />
        </div>
        <div className="mt-4 overflow-hidden rounded-lg border border-fg/10 text-[12px]">
          <div className="flex px-3 py-2 font-semibold" style={{ background: br.head_bg, color: br.head_text }}>
            <span className="flex-1">{tr("Désignation")}</span>
            <span className="w-14 text-end">{tr("Qté")}</span>
            <span className="w-24 text-end">{tr("Total HT")}</span>
          </div>
          <div className="flex bg-white px-3 py-2 text-[#222]">
            <span className="flex-1">{tr("Film corporate 90 s")}</span>
            <span className="w-14 text-end">1</span>
            <span className="w-24 text-end font-bold" style={{ color: br.primary }}>
              24 000,00
            </span>
          </div>
        </div>
      </Card>
    </>
  );
}

const TYPES: DocType[] = ["quote", "invoice", "credit", "delivery", "purchase"];
const NUMBERED: NumberingKey[] = [...TYPES, "contract", "hr"];

function NumberingSection({ f, set, patch }: { f: BizSettings; set: SetFn; patch: Patch }) {
  const y = Number(today().slice(0, 4));
  const upd = (t: NumberingKey, v: Partial<Numbering>) => set("numbering", { ...f.numbering, [t]: { ...f.numbering[t], ...v } });
  return (
    <>
      <Card title={tr("Numérotation des documents")} description={tr("Le compteur reprend à « Départ » chaque année (ou jamais). Un numéro peut toujours être saisi à la main sur un document.")}>
        <div className="space-y-4">
          {NUMBERED.map((t) => {
            const n = f.numbering[t];
            if (!n) return null;
            const nm = t === "contract" ? { icon: "stamp", plural: "Contrats" } : t === "hr" ? { icon: "file", plural: "Documents RH (attestations, bulletins de paie…)" } : DOC_META[t];
            return (
              <div key={t} className="rounded-xl border border-fg/[0.07] p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-sm font-semibold">
                    <Icon name={nm.icon} className="h-4 w-4 text-fg/50" />
                    {trNode(nm.plural)}
                  </span>
                  <span className="rounded-md bg-fg/[0.05] px-2 py-1 font-mono text-[13px]" aria-label={tr("Aperçu du prochain numéro")}>
                    {formatNumber(n, y, n.start)} · {formatNumber(n, y, 55)}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
                  <Field label={tr("Préfixe")}>
                    <Input value={n.prefix} maxLength={12} onChange={(e) => upd(t, { prefix: e.target.value.replace(/\s/g, "") })} />
                  </Field>
                  <Field label={tr("Séparateur")}>
                    <Select value={n.sep} onChange={(e) => upd(t, { sep: e.target.value })}>
                      <option value="-">{tr("Tiret -")}</option>
                      <option value="/">{tr("Barre /")}</option>
                      <option value=".">{tr("Point .")}</option>
                      <option value="_">{tr("Souligné _")}</option>
                      <option value="">{tr("Aucun")}</option>
                    </Select>
                  </Field>
                  <Field label={tr("Année")}>
                    <Select value={n.year} onChange={(e) => upd(t, { year: e.target.value as Numbering["year"] })}>
                      <option value="YYYY">{y}</option>
                      <option value="YY">{String(y).slice(2)}</option>
                      <option value="none">{tr("Sans")}</option>
                    </Select>
                  </Field>
                  <Field label={tr("Départ")}>
                    <Input type="number" min={1} value={n.start} onChange={(e) => upd(t, { start: Math.max(1, Number(e.target.value) || 1) })} />
                  </Field>
                  <Field label={tr("Chiffres")}>
                    <Select value={n.pad} onChange={(e) => upd(t, { pad: Number(e.target.value) })}>
                      {[1, 2, 3, 4, 5, 6].map((p) => (
                        <option key={p} value={p}>
                          {p} ({"0".repeat(p - 1)}1)
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label={tr("Remise à zéro")}>
                    <Select value={n.reset} onChange={(e) => upd(t, { reset: e.target.value as Numbering["reset"] })}>
                      <option value="yearly">{tr("Chaque année")}</option>
                      <option value="never">{tr("Jamais")}</option>
                    </Select>
                  </Field>
                </div>
              </div>
            );
          })}
        </div>
      </Card>
      <Card title={tr("Mode de prix & impression")}>
        <Field label={tr("Saisie des prix par défaut")}>
          <div className="grid gap-2 sm:grid-cols-2">
            {(
              [
                ["ht", "Mode classique (HT)", "Prix saisis hors taxes ; la TVA s’ajoute."],
                ["ttc", "Mode simplifié (TTC)", "Prix saisis toutes taxes comprises ; la TVA est extraite."],
              ] as const
            ).map(([k, l, d]) => (
              <button key={k} type="button" onClick={() => set("price_mode", k)} aria-pressed={f.price_mode === k} className={cn("rounded-xl border p-3 text-start transition-colors", f.price_mode === k ? "border-fg/40 bg-fg/[0.04]" : "border-fg/10 hover:border-fg/25")}>
                <span className="flex items-center gap-2 text-sm font-semibold">
                  <span className={cn("grid h-4 w-4 place-items-center rounded-full border-2", f.price_mode === k ? "border-brand" : "border-fg/25")}>{f.price_mode === k && <span className="h-1.5 w-1.5 rounded-full bg-brand" />}</span>
                  {l}
                </span>
                <span className="mt-1 block ps-6 text-xs text-fg/50">{d}</span>
              </button>
            ))}
          </div>
        </Field>
        <div className="mt-5 grid gap-3 border-t border-fg/[0.06] pt-5">
          <Toggle checked={f.print.compact} onChange={(v) => patch("print", { compact: v })} label={tr("Impression compacte")} hint={tr("Marges et interlignes réduits pour faire tenir plus de lignes par page.")} />
          <Toggle checked={f.print.show_amount_words} onChange={(v) => patch("print", { show_amount_words: v })} label={tr("Montant en toutes lettres")} hint={tr("« Arrêtée la présente facture à la somme de … »")} />
        </div>
      </Card>
    </>
  );
}

function ColumnsSection({ f, set, defaults }: { f: BizSettings; set: SetFn; defaults: BizSettings }) {
  const cols = f.columns;
  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= cols.length) return;
    const n = [...cols];
    [n[i], n[j]] = [n[j], n[i]];
    set("columns", n);
  };
  const upd = (i: number, v: Partial<BizSettings["columns"][number]>) => set("columns", cols.map((c, k) => (k === i ? { ...c, ...v } : c)));
  return (
    <Card
      title={tr("Colonnes du tableau PDF")}
      description={tr("Choisissez les colonnes visibles, leur ordre et leur intitulé. La désignation reste toujours affichée.")}
      actions={
        <Button size="sm" variant="ghost" icon="refresh" onClick={() => set("columns", clone(defaults.columns))}>
          {tr("Réinitialiser")}
        </Button>
      }
    >
      <ol className="divide-y divide-fg/[0.06] rounded-xl border border-fg/[0.07]">
        {cols.map((c, i) => (
          <li key={c.key} className={cn("flex flex-wrap items-center gap-3 px-3 py-2.5 sm:flex-nowrap", !c.visible && "bg-fg/[0.02]")}>
            <div className="flex shrink-0 flex-col">
              <button type="button" onClick={() => move(i, -1)} disabled={i === 0} className="grid h-4 w-6 place-items-center rounded text-fg/40 hover:text-fg disabled:opacity-25" aria-label={`Monter ${trNode(c.label)}`}>
                <Icon name="up" className="h-3.5 w-3.5" />
              </button>
              <button type="button" onClick={() => move(i, 1)} disabled={i === cols.length - 1} className="grid h-4 w-6 place-items-center rounded text-fg/40 hover:text-fg disabled:opacity-25" aria-label={`Descendre ${trNode(c.label)}`}>
                <Icon name="down" className="h-3.5 w-3.5" />
              </button>
            </div>
            <label className="flex shrink-0 cursor-pointer items-center gap-2">
              <input type="checkbox" checked={c.visible || c.key === "designation"} disabled={c.key === "designation"} onChange={(e) => upd(i, { visible: e.target.checked })} className="h-4 w-4 accent-brand" aria-label={`Afficher ${trNode(c.label)}`} />
            </label>
            <Input value={trNode(c.label)} maxLength={30} onChange={(e) => upd(i, { label: e.target.value })} className={cn("h-9 max-w-[220px]", !c.visible && "text-fg/45")} aria-label={`Intitulé de la colonne ${COLUMN_HINT[c.key]}`} />
            <span className="min-w-0 flex-1 truncate text-xs text-fg/45">{COLUMN_HINT[c.key]}</span>
            <span className="font-mono text-[11px] text-fg/30">{c.key}</span>
          </li>
        ))}
      </ol>
      <p className="mt-3 text-xs text-fg/45">{tr("Sur les bons de livraison « sans prix », seules les colonnes Réf., Désignation, Qté et Unité sont imprimées.")}</p>
    </Card>
  );
}

function FooterSection({ f, patch, defaults }: { f: BizSettings; patch: Patch; defaults: BizSettings }) {
  const area = (k: keyof BizSettings["footer"], label: string, hint: string, rows = 3) => (
    <Field
      label={
        <span className="flex w-full items-center justify-between gap-2">
          {tr(label)}
          {f.footer[k] !== defaults.footer[k] && (
            <button type="button" className="text-xs font-normal text-fg/45 hover:text-fg" onClick={() => patch("footer", { [k]: defaults.footer[k] })}>
              {tr("Texte par défaut")}
            </button>
          )}
        </span>
      }
      hint={hint}
    >
      <Textarea rows={rows} value={f.footer[k]} onChange={(e) => patch("footer", { [k]: e.target.value })} />
    </Field>
  );
  return (
    <Card title={tr("Pied de page & conditions de règlement")} description={tr("Textes pré-remplis sur chaque nouveau document ; modifiables document par document.")}>
      <div className="space-y-5">
        {area("terms", "Conditions de règlement (factures)", "Délai, moyens de paiement, pénalités de retard.")}
        {area("quote_terms", "Conditions des devis", "Validité, acompte, droits de diffusion, nombre d’allers-retours inclus…")}
        {area("notes", "Remarque par défaut", "Message de remerciement ou information générale.", 2)}
        {area("text", "Texte du pied de page", "Petite ligne centrée en bas de chaque page, au-dessus des mentions légales.", 2)}
      </div>
    </Card>
  );
}

function TaxSection({ f, set, meta }: { f: BizSettings; set: SetFn; meta: { currencies: string[] } }) {
  const fb = useFeedback();
  const [applyRate, setApplyRate] = useState(String(f.tax_rate));
  const [fromRate, setFromRate] = useState("");
  const [busy, setBusy] = useState(false);
  const apply = async () => {
    const label = TAX_OPTIONS.find((o) => o.value === applyRate)?.label;
    if (!(await fb.confirm({ title: `Appliquer la TVA ${label} au catalogue ?`, text: fromRate ? `Les articles à ${fromRate} % passeront à ${label}. Les articles exonérés ne changent pas.` : `Tous les articles non exonérés passeront à ${label}. Les documents existants ne sont pas modifiés.`, confirmLabel: "Appliquer" }))) return;
    setBusy(true);
    try {
      const r = await api<{ updated: number }>("admin/biz/settings/apply-vat", { method: "POST", json: { rate: Number(applyRate), from_rate: fromRate === "" ? null : Number(fromRate) } });
      fb.success(`${r.updated} article(s) mis à jour.`);
    } catch (e) {
      fb.error(e);
    } finally {
      setBusy(false);
    }
  };
  const rates = TAX_OPTIONS.filter((o) => o.value !== "x");
  return (
    <>
      <Card title={tr("Devise & TVA par défaut")}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={tr("Devise par défaut")}>
            <Select value={f.currency} onChange={(e) => set("currency", e.target.value as BizSettings["currency"])}>
              {meta.currencies.map((c) => (
                <option key={c} value={c}>
                  {tr(CURRENCY_LABEL[c] || c)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={tr("Taux de TVA par défaut")} hint={tr("Proposé sur les nouvelles lignes libres et les nouveaux articles.")}>
            <Select value={String(f.tax_rate)} onChange={(e) => set("tax_rate", Number(e.target.value))}>
              {rates.map((o) => (
                <option key={o.value} value={o.value}>
                  {trNode(o.label)}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      </Card>
      <Card title={tr("Appliquer un taux au catalogue")} description={tr("Met à jour le taux de TVA des produits & services (hors articles exonérés).")}>
        <div className="grid items-end gap-4 sm:grid-cols-[1fr_1fr_auto]">
          <Field label={tr("Articles concernés")}>
            <Select value={fromRate} onChange={(e) => setFromRate(e.target.value)}>
              <option value="">{tr("Tous les articles")}</option>
              {rates.map((o) => (
                <option key={o.value} value={o.value}>
                  {tr("Seulement ceux à")} {trNode(o.label)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={tr("Nouveau taux")}>
            <Select value={applyRate} onChange={(e) => setApplyRate(e.target.value)}>
              {rates.map((o) => (
                <option key={o.value} value={o.value}>
                  {trNode(o.label)}
                </option>
              ))}
            </Select>
          </Field>
          <Button icon="percent" loading={busy} onClick={apply}>
            {tr("Appliquer")}
          </Button>
        </div>
      </Card>
      <Card title={tr("Taux de change")} description={tr("Valeur d’une unité en MAD. Utilisés pour convertir les montants en devise dans les tableaux de bord et statistiques ; modifiables sur chaque document.")}>
        <div className="grid gap-4 sm:grid-cols-2">
          {meta.currencies
            .filter((c) => c !== "MAD")
            .map((c) => (
              <Field key={c} label={`1 ${c} =`}>
                <div className="relative">
                  <Input type="number" min={0} step="0.0001" value={f.fx[c] ?? ""} onChange={(e) => set("fx", { ...f.fx, [c]: Number(e.target.value) })} className="pe-14" />
                  <span className="pointer-events-none absolute inset-y-0 end-3 grid place-items-center text-sm text-fg/45">{tr("MAD")}</span>
                </div>
              </Field>
            ))}
        </div>
      </Card>
    </>
  );
}

function EmailSection({ f, patch, set, mail }: { f: BizSettings; patch: Patch; set: SetFn; mail: boolean }) {
  const [cat, setCat] = useState("");
  const add = () => {
    const v = cat.trim();
    if (!v || f.expense_categories.includes(v)) return;
    set("expense_categories", [...f.expense_categories, v]);
    setCat("");
  };
  return (
    <>
      <Card title={tr("Modèle d’e-mail")} description={tr("Utilisé par « Partager → E-mail » sur les documents.")}>
        {!mail && (
          <div className="mb-4">
            <Alert tone="amber" title={tr("Envoi direct non configuré")}>
              {tr("Ajoutez les variables SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS et SMTP_FROM sur Vercel pour envoyer les documents depuis le tableau de bord. En attendant, l’e-mail s’ouvre dans votre messagerie.")}
            </Alert>
          </div>
        )}
        <div className="space-y-4">
          <Field label={tr("Objet")}>
            <Input value={f.email.subject} onChange={(e) => patch("email", { subject: e.target.value })} />
          </Field>
          <Field label={tr("Message")}>
            <Textarea rows={7} value={f.email.body} onChange={(e) => patch("email", { body: e.target.value })} />
          </Field>
          <div className="flex flex-wrap items-center gap-1.5 text-xs text-fg/50">
            {tr("Variables :")}
            {EMAIL_VARS.map((v) => (
              <button key={v} type="button" onClick={() => patch("email", { body: `${f.email.body}${v}` })} className="rounded-md bg-fg/[0.06] px-1.5 py-0.5 font-mono text-fg/70 hover:bg-fg/[0.1]">
                {v}
              </button>
            ))}
          </div>
        </div>
      </Card>
      <Card title={tr("Catégories de dépenses")}>
        <div className="flex flex-wrap gap-2">
          {f.expense_categories.map((c) => (
            <span key={c} className="inline-flex items-center gap-1 rounded-full bg-fg/[0.06] py-1 ps-3 pe-1 text-[13px]">
              {c}
              <IconButton icon="x" label={`Retirer ${c}`} className="h-6 w-6" onClick={() => set("expense_categories", f.expense_categories.filter((x) => x !== c))} />
            </span>
          ))}
        </div>
        <div className="mt-4 flex gap-2">
          <Input
            value={cat}
            onChange={(e) => setCat(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                add();
              }
            }}
            placeholder={tr("Nouvelle catégorie…")}
            className="max-w-xs"
          />
          <Button icon="plus" onClick={add} disabled={!cat.trim()}>
            {tr("Ajouter")}
          </Button>
        </div>
      </Card>
    </>
  );
}

/* ------------------------------------------------------------------ authenticity QR */

const VERIFY_KINDS: { id: VerifyDocKind; label: string }[] = [
  { id: "quote", label: "Devis" },
  { id: "invoice", label: "Factures" },
  { id: "credit", label: "Avoirs" },
  { id: "delivery", label: "Bons de livraison" },
  { id: "purchase", label: "Bons de commande" },
  { id: "contract", label: "Contrats" },
  { id: "hr", label: "Documents RH (attestations, bulletins de paie…)" },
];

function VerifySection({ f, patch }: { f: BizSettings; patch: Patch }) {
  const p = f.print;
  const on = p.verify_qr !== false;
  const types = p.verify_types ?? VERIFY_DEFAULT_TYPES;
  const pos = p.verify_position === "right" ? "right" : "left";
  const setType = (k: VerifyDocKind, v: boolean) => patch("print", { verify_types: v ? [...types.filter((t) => t !== k), k] : types.filter((t) => t !== k) });
  return (
    <>
      <Card
        title="QR code d’authenticité"
        description="Imprimé sur chaque document émis, il ouvre une page de notre site, servie depuis notre base de données, qui confirme que le document est authentique et affiche ses données clés et son empreinte. Une facture falsifiée ou modifiée est ainsi repérable."
      >
        <Toggle checked={on} onChange={(v) => patch("print", { verify_qr: v })} label={tr("Imprimer le QR d’authenticité sur les documents")} hint={tr("Les brouillons n’en portent pas : le QR est attribué à l’émission du document.")} />
        {on && (
          <div className="mt-5 space-y-5 border-t border-fg/[0.06] pt-5">
            <Field label="Position sur la page">
              <div className="grid max-w-md grid-cols-2 gap-2">
                {(
                  [
                    ["left", "En bas à gauche"],
                    ["right", "En bas à droite"],
                  ] as const
                ).map(([k, l]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => patch("print", { verify_position: k })}
                    aria-pressed={pos === k}
                    className={cn("flex items-center gap-3 rounded-xl border p-3 text-start text-sm transition-colors", pos === k ? "border-fg/40 bg-fg/[0.04] font-semibold" : "border-fg/10 hover:border-fg/25")}
                  >
                    {/* physical position on the paper: the page itself is always left-to-right */}
                    <span dir="ltr" className="relative h-11 w-8 shrink-0 rounded-[3px] border border-zinc-300 bg-white" aria-hidden="true">
                      <span className="absolute inset-x-1 top-1.5 h-0.5 rounded bg-zinc-300" />
                      <span className="absolute inset-x-1 top-3 h-0.5 rounded bg-zinc-300" />
                      <span className={cn("absolute bottom-1 h-2.5 w-2.5 rounded-[1px] bg-zinc-800", k === "left" ? "left-1" : "right-1")} />
                    </span>
                    {tr(l)}
                  </button>
                ))}
              </div>
            </Field>
            <Field label="Documents concernés">
              <div className="grid gap-2 sm:grid-cols-2">
                {VERIFY_KINDS.map((k) => (
                  <label key={k.id} className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 text-sm hover:bg-fg/[0.03]">
                    <input type="checkbox" checked={types.includes(k.id)} onChange={(e) => setType(k.id, e.target.checked)} className="h-4 w-4 accent-brand" />
                    {tr(k.label)}
                  </label>
                ))}
              </div>
            </Field>
          </div>
        )}
      </Card>
      <Card title="Comment ça marche">
        <ol className="list-decimal space-y-2 ps-5 text-sm text-fg/70 marker:text-fg/40">
          <li>{tr("À l’émission d’un document (devis envoyé, facture validée…), le serveur lui attribue un code de vérification aléatoire, impossible à deviner.")}</li>
          <li>{tr("Le QR imprimé contient l’adresse de vérification sur notre site : votre client la scanne avec son téléphone.")}</li>
          <li>{tr("La page affiche les données enregistrées chez nous (numéro, date, client, montants, statut) et l’empreinte du document, à comparer avec l’exemplaire reçu.")}</li>
          <li>{tr("Sur la page du document, vous voyez le nombre de vérifications et pouvez générer un nouveau QR ou le révoquer.")}</li>
        </ol>
      </Card>
    </>
  );
}

/* ------------------------------------------------------------------ preview sample */

function sampleDoc(f: BizSettings, type: DocType): DocRenderData {
  const rate = f.tax_rate;
  const lines: Line[] = [
    { kind: "section", name: "Production" },
    { kind: "item", ref: "VID-001", name: "Film corporate 90 s", description: "Écriture, tournage 1 jour, montage, étalonnage, sous-titres FR/AR", qty: 1, unit: "forfait", price: 24000, discount: 0, tax_rate: rate },
    { kind: "item", ref: "3D-002", name: "Animation 3D produit", description: "Modélisation, texturing et rendu 4K (Cinema 4D / Blender)", qty: 2, unit: "jour", price: 4500, discount: 10, tax_rate: rate },
    { kind: "item", ref: "PRD-001", name: "Roll-up 85 × 200 cm", qty: 3, unit: "pièce", price: 650, discount: 0, tax_rate: rate },
    { kind: "note", name: "Livraison des fichiers via lien de téléchargement sécurisé." },
  ];
  const t = computeTotals(lines, f.price_mode, "percent", 5);
  const y = Number(today().slice(0, 4));
  const n = f.numbering[type];
  return {
    doc: {
      type,
      number: formatNumber(n, y, Math.max(n.start, 55)),
      date: today(),
      due_date: type === "invoice" || type === "purchase" ? addDaysIso(today(), f.payment_terms) : type === "quote" ? addDaysIso(today(), f.quote_validity) : null,
      subject: "Campagne de lancement — Auto Hall",
      po_number: type === "invoice" ? "BC-2026-118" : "",
      payment_method: "transfer",
      currency: f.currency,
      tax_mode: f.price_mode,
      discount_type: "percent",
      discount_value: 5,
      subtotal: t.subtotal,
      discount_total: t.discount_total,
      total_ht: t.total_ht,
      total_tax: t.total_tax,
      total: t.total,
      status: type === "invoice" ? "unpaid" : "sent",
      effective_status: type === "invoice" ? "unpaid" : "sent",
      notes: f.footer.notes,
      terms: type === "quote" ? f.footer.quote_terms : f.footer.terms,
      options: { show_signature: f.print.show_signature },
      paid: 0,
      remaining: t.total,
      credited: 0,
      lines,
      // Example only (the real token is created by the server when a document is issued): leads to "not found".
      verify: { state: "active", path: "/v/exemple-de-verification", fingerprint: "0000-0000-0000-0000" },
    },
    party: { name: "Client exemple SARL", contact_name: "Mme Exemple", address: "Bd d’Anfa", city: "Casablanca", ice: "000000000000000", email: "contact@exemple.ma" },
    biz: { company: f.company, legal: f.legal, bank: f.bank, branding: f.branding, print: f.print, columns: f.columns, footer: f.footer },
  };
}

function addDaysIso(d: string, n: number) {
  const x = new Date(`${d}T12:00:00`);
  x.setDate(x.getDate() + n);
  return x.toISOString().slice(0, 10);
}

