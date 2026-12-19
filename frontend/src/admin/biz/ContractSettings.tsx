/** Paramètres & modèles → Contrats: signatory, default conditions and the FR / AR / EN clause library. */
import { useMemo, useState } from "react";
import { Button, Card, Field, Input, Select, Toggle } from "../ui";
import { formatNumber, today } from "./calc";
import { Alert } from "./components";
import { CLAUSES, SCHEDULE_DEFAULT, clauseLibrary, defaultClause } from "./contract-clauses";
import { ClauseEditor, LEGAL_DISCLAIMER, LangSwitch, PlaceholderLegend, contractRenderData } from "./ContractParts";
import { ContractView } from "./ContractView";
import { ScaledPaper } from "./DocumentView";
import type { BizSettings, ClauseOverride, ContractClause, ContractLang, ContractSettings, Line } from "./types";
import { tr } from "../i18n";

type SetFn = <K extends keyof BizSettings>(k: K, v: BizSettings[K]) => void;

const LANG_NAME: Record<ContractLang, string> = { fr: "Français", ar: "العربية", en: "English" };
const DEFAULT_ON = new Map(CLAUSES.map((c) => [c.key, c.enabled]));

/** Overrides of one language: only what differs from the built-in defaults is stored (empty title/body = default text). */
function toOverrides(lang: ContractLang, list: ContractClause[]): ClauseOverride[] {
  return list.flatMap((c): ClauseOverride[] => {
    if (c.custom) return [{ key: c.key, lang, title: c.title, body: c.body, enabled: c.enabled, custom: true }];
    const d = defaultClause(c.key, lang);
    if (!d) return [];
    if (d.title === c.title && d.body === c.body && c.enabled === DEFAULT_ON.get(c.key)) return [];
    return [{ key: c.key, lang, title: c.title === d.title ? "" : c.title, body: c.body === d.body ? "" : c.body, enabled: c.enabled, custom: false }];
  });
}

export function ContractsSection({ f, set }: { f: BizSettings; set: SetFn }) {
  const k = f.contract;
  const [lang, setLang] = useState<ContractLang>("fr");
  const [preview, setPreview] = useState(false);
  const up = (v: Partial<ContractSettings>) => set("contract", { ...k, ...v });
  const lib = useMemo(() => clauseLibrary(lang, k.clauses), [lang, k.clauses]);
  const edits = k.clauses.filter((o) => o.lang === lang).length;

  return (
    <>
      <Alert tone="amber" icon="shield" title={LEGAL_DISCLAIMER}>
        {tr("Clauses rédigées selon le droit marocain (DOC, Code de commerce et délais de paiement, loi 2-00 sur le droit d’auteur, loi 09-08 sur les données personnelles), sans jurisprudence ni numéros d’articles. Cette mention n’est jamais imprimée.")}
      </Alert>

      <Card title={tr("Signataire & lieu")} description={tr("Représentant légal de l’agence, cité dans la comparution des parties et le bloc de signature.")}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={tr("Représentant légal")} className="sm:col-span-2" hint={tr("Nom et prénom, tels qu’au registre du commerce.")}>
            <Input value={k.representative} onChange={(e) => up({ representative: e.target.value })} />
          </Field>
          {(["fr", "ar", "en"] as ContractLang[]).map((l) => (
            <Field key={`t-${l}`} label={`Qualité — ${LANG_NAME[l]}`}>
              <Input value={k.representative_title[l]} dir={l === "ar" ? "rtl" : "ltr"} onChange={(e) => up({ representative_title: { ...k.representative_title, [l]: e.target.value } })} />
            </Field>
          ))}
          {(["fr", "ar", "en"] as ContractLang[]).map((l) => (
            <Field key={`p-${l}`} label={`Lieu de signature — ${LANG_NAME[l]}`}>
              <Input value={k.place[l]} dir={l === "ar" ? "rtl" : "ltr"} onChange={(e) => up({ place: { ...k.place, [l]: e.target.value } })} />
            </Field>
          ))}
        </div>
      </Card>

      <Card title={tr("Conditions par défaut")} description={tr("Proposées à la création d’un contrat ; modifiables sur chaque contrat.")}>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field label={tr("Allers-retours inclus")}>
            <Input type="number" min={0} max={20} value={k.revisions} onChange={(e) => up({ revisions: Math.max(0, Math.round(Number(e.target.value))) })} />
          </Field>
          <Field label={tr("Tarif travaux supplémentaires ({currency} HT)", { currency: f.currency })} hint={tr("0 = « tarif en vigueur ».")}>
            <div className="flex gap-1.5">
              <Input type="number" min={0} step="0.01" value={k.extra_rate} onChange={(e) => up({ extra_rate: Math.max(0, Number(e.target.value)) })} className="min-w-0 flex-1" />
              <Select value={k.extra_unit} onChange={(e) => up({ extra_unit: e.target.value as ContractSettings["extra_unit"] })} className="w-auto">
                <option value="hour">{tr("/ heure")}</option>
                <option value="day">{tr("/ jour")}</option>
                <option value="flat">{tr("forfait")}</option>
              </Select>
            </div>
          </Field>
          <Field label={tr("Délai de validation client (jours)")}>
            <Input type="number" min={0} max={365} value={k.approval_days} onChange={(e) => up({ approval_days: Math.max(0, Math.round(Number(e.target.value))) })} />
          </Field>
          <Field label={tr("Délai de recette (jours)")}>
            <Input type="number" min={0} max={365} value={k.acceptance_days} onChange={(e) => up({ acceptance_days: Math.max(0, Math.round(Number(e.target.value))) })} />
          </Field>
          <Field label={tr("Préavis (jours)")} hint={tr("Mise en demeure avant suspension / résiliation.")}>
            <Input type="number" min={0} max={365} value={k.notice_days} onChange={(e) => up({ notice_days: Math.max(0, Math.round(Number(e.target.value))) })} />
          </Field>
        </div>
        <div className="mt-5">
          <Toggle checked={k.show_initials} onChange={(v) => up({ show_initials: v })} label={tr("Zone « Paraphes » en bas de chaque page")} hint={tr("Impression et PDF des contrats de plusieurs pages.")} />
        </div>
      </Card>

      <Card
        title={tr("Bibliothèque de clauses")}
        description={tr("Texte par défaut des nouveaux contrats, dans chaque langue. Les contrats déjà créés gardent leur propre texte.")}
        actions={<LangSwitch value={lang} onChange={setLang} />}
      >
        <div className="space-y-4">
          <ClauseEditor clauses={lib} lang={lang} movable={false} onChange={(list) => up({ clauses: [...k.clauses.filter((o) => o.lang !== lang), ...toOverrides(lang, list)] })} reference={(key) => defaultClause(key, lang)} />
          {edits > 0 && (
            <Button size="sm" variant="ghost" icon="refresh" onClick={() => up({ clauses: k.clauses.filter((o) => o.lang !== lang) })}>
              {tr("Rétablir toute la bibliothèque")} {LANG_NAME[lang]}
            </Button>
          )}
          <PlaceholderLegend />
        </div>
      </Card>

      <Card
        title={tr("Aperçu")}
        description={tr("Contrat d’exemple avec vos réglages non enregistrés.")}
        actions={
          <Button size="sm" icon={preview ? "collapse" : "eye"} onClick={() => setPreview((v) => !v)}>
            {preview ? tr("Masquer") : tr("Afficher")}
          </Button>
        }
      >
        {preview ? (
          <div className="max-h-[78vh] overflow-auto rounded-xl bg-fg/[0.04] p-3">
            <ScaledPaper>
              <ContractView data={sampleContract(f, lang)} />
            </ScaledPaper>
          </div>
        ) : (
          <p className="text-sm text-fg/50">{tr("Affichez l’aperçu pour relire la bibliothèque")} {LANG_NAME[lang]} {tr("mise en page.")}</p>
        )}
      </Card>
    </>
  );
}

function sampleContract(f: BizSettings, lang: ContractLang) {
  const d = today();
  const y = Number(d.slice(0, 4));
  const add = (days: number) => new Date(Date.parse(`${d}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10);
  const S = {
    fr: { subject: "Réalisation d’un film institutionnel", scope: "- Film institutionnel de 3 minutes (FR / AR)\n- 2 déclinaisons de 30 secondes pour les réseaux sociaux", item: "Film institutionnel", p: ["Pré-production", "Production", "Livraison"], dl: ["Script et planning", "Tournage (2 jours)", "Fichiers finaux"], name: "Client Exemple SARL", sign: "Mme Exemple", title: "Directrice générale" },
    ar: { subject: "إنتاج فيلم مؤسساتي", scope: "- فيلم مؤسساتي مدته 3 دقائق\n- نسختان مدة كل منهما 30 ثانية لشبكات التواصل", item: "فيلم مؤسساتي", p: ["ما قبل الإنتاج", "الإنتاج", "التسليم"], dl: ["السيناريو والبرنامج", "التصوير (يومان)", "الملفات النهائية"], name: "Client Exemple SARL", sign: "Mme Exemple", title: "المديرة العامة" },
    en: { subject: "Corporate film production", scope: "- 3-minute corporate film (FR / AR)\n- 2 × 30-second cut-downs for social media", item: "Corporate film", p: ["Pre-production", "Production", "Delivery"], dl: ["Script and schedule", "Shooting (2 days)", "Final files"], name: "Client Exemple SARL", sign: "Ms Example", title: "Managing Director" },
  }[lang];
  const lines: Line[] = [{ kind: "item", item_id: null, ref: "", name: S.item, description: "", qty: 1, unit: "", price: 40000, discount: 0, tax_rate: f.tax_rate, exempt: false }];
  return contractRenderData(
    {
      lang,
      title: "",
      subject: S.subject,
      status: "draft",
      date: d,
      start_date: add(7),
      end_date: add(45),
      scope: S.scope,
      milestones: S.p.map((phase, i) => ({ phase, deliverable: S.dl[i], due: add(14 + i * 15) })),
      currency: f.currency,
      tax_mode: "ht",
      lines,
      discount_type: "percent",
      discount_value: 0,
      payment_schedule: SCHEDULE_DEFAULT[lang],
      revisions: f.contract.revisions,
      extra_rate: f.contract.extra_rate,
      extra_unit: f.contract.extra_unit,
      clauses: null,
      options: { pricing: "lines", approval_days: f.contract.approval_days, acceptance_days: f.contract.acceptance_days, notice_days: f.contract.notice_days, payment_days: f.payment_terms, show_initials: f.contract.show_initials, show_words: true },
      client_signatory: S.sign,
      client_signatory_title: S.title,
      signed_at: null,
      signer_name: "",
      signer_title: "",
    },
    { name: S.name, type: "company", address: "Bd Exemple", city: "Casablanca", ice: "001234567000089" },
    f,
    formatNumber(f.numbering.contract, y, f.numbering.contract.start),
    null,
  );
}
