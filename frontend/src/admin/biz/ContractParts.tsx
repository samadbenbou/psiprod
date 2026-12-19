/** Small pieces shared by the contract pages and the "Contrats" settings: language switch, status pill, clause editor. */
import { useState } from "react";
import { cn } from "../../lib/utils";
import { Button, Icon, IconButton, Input, Textarea } from "../ui";
import { computeTotals, newKey, type Tone } from "./calc";
import { Pill } from "./components";
import { CONTRACT_LANGS, PLACEHOLDERS } from "./contract-clauses";
import type { BizSettings, ContractClause, ContractLang, ContractRenderData, ContractStatus, Party } from "./types";
import { tr, trNode } from "../i18n";

export const CONTRACT_STATUS: Record<ContractStatus, { label: string; tone: Tone }> = {
  draft: { label: "Brouillon", tone: "neutral" },
  sent: { label: "Envoyé", tone: "blue" },
  signed: { label: "Signé", tone: "green" },
  cancelled: { label: "Annulé", tone: "red" },
};

export function ContractStatusPill({ status }: { status: ContractStatus }) {
  const m = CONTRACT_STATUS[status] || { label: status, tone: "neutral" as Tone };
  return <Pill tone={m.tone}>{trNode(m.label)}</Pill>;
}

export const LEGAL_DISCLAIMER = "Modèle indicatif — faites valider vos contrats par un juriste.";

/** FR / AR / EN segmented switch. */
export function LangSwitch({ value, onChange, className }: { value: ContractLang; onChange: (l: ContractLang) => void; className?: string }) {
  return (
    <div className={cn("inline-flex rounded-lg bg-fg/[0.05] p-1", className)} role="radiogroup" aria-label={tr("Langue du document")}>
      {CONTRACT_LANGS.map((l) => (
        <button
          key={l.code}
          type="button"
          role="radio"
          aria-checked={value === l.code}
          title={trNode(l.label)}
          onClick={() => onChange(l.code)}
          className={cn("h-8 min-w-[44px] rounded-md px-3 text-[13px] font-semibold transition-colors", value === l.code ? "bg-surface text-fg shadow-sm" : "text-fg/55 hover:text-fg")}
        >
          {l.short}
        </button>
      ))}
    </div>
  );
}

/** Placeholders legend (click to copy). */
export function PlaceholderLegend() {
  const [open, setOpen] = useState(false);
  return (
    <div className="rounded-xl border border-fg/[0.08] bg-fg/[0.02]">
      <button type="button" onClick={() => setOpen((v) => !v)} className="flex w-full items-center gap-2 px-4 py-2.5 text-start text-[13px] font-medium text-fg/70 hover:text-fg" aria-expanded={open}>
        <Icon name="hash" className="h-4 w-4" />
        {tr("Variables disponibles dans les textes")}
        <Icon name={open ? "up" : "down"} className="ms-auto h-4 w-4" />
      </button>
      {open && (
        <div className="border-t border-fg/[0.06] px-4 py-3">
          <p className="mb-2 text-xs text-fg/50">{tr("Remplacées automatiquement à l’impression. Une ligne contenant seulement")} {tr("{milestones}")}, {tr("{pricing}")} {tr("ou")} {tr("{payment_schedule}")} {tr("affiche le tableau correspondant. Une ligne commençant par « - » devient une puce. Cliquez pour copier.")}</p>
          <div className="flex flex-wrap gap-1.5">
            {PLACEHOLDERS.map((p) => (
              <button
                key={p.key}
                type="button"
                title={trNode(p.label)}
                onClick={() => void navigator.clipboard?.writeText(p.key).catch(() => undefined)}
                className="rounded-md border border-fg/[0.1] bg-surface px-2 py-1 font-mono text-[11.5px] text-fg/75 hover:border-fg/30"
              >
                {p.key} <span className="font-sans text-fg/45">{trNode(p.label)}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Ordered list of clauses: on/off, title and text editing, reset to the reference text, custom clauses.
 * `reference(key)` gives the text a clause is compared with (library for a contract, built-in default in the settings).
 */
export function ClauseEditor({
  clauses,
  onChange,
  lang,
  reference,
  movable = true,
}: {
  clauses: ContractClause[];
  onChange: (next: ContractClause[]) => void;
  lang: ContractLang;
  reference: (key: string) => { title: string; body: string; enabled?: boolean } | null;
  movable?: boolean;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const rtl = lang === "ar";
  const set = (i: number, patch: Partial<ContractClause>) => onChange(clauses.map((c, j) => (j === i ? { ...c, ...patch } : c)));
  const move = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= clauses.length) return;
    const next = [...clauses];
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  };
  let n = 0;
  return (
    <div>
      <ol className="divide-y divide-fg/[0.06] rounded-xl border border-fg/[0.08]">
        {clauses.map((c, i) => {
          const ref = reference(c.key);
          const edited = !c.custom && !!ref && (ref.title !== c.title || ref.body !== c.body);
          const id = `${c.key}-${i}`;
          const isOpen = open === id;
          if (c.enabled) n++;
          return (
            <li key={id} className={cn("px-3 py-2.5 sm:px-4", !c.enabled && "bg-fg/[0.02]")}>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  role="switch"
                  aria-checked={c.enabled}
                  aria-label={c.enabled ? tr("Désactiver la clause") : tr("Activer la clause")}
                  onClick={() => set(i, { enabled: !c.enabled })}
                  className={cn("relative h-5 w-9 shrink-0 rounded-full transition-colors", c.enabled ? "bg-brand" : "bg-fg/15")}
                >
                  <span className={cn("absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-[inset-inline-start]", c.enabled ? "start-[18px]" : "start-0.5")} />
                </button>
                <span className="w-6 shrink-0 text-center text-[12px] tabular-nums text-fg/40">{c.enabled ? n : "–"}</span>
                <button type="button" onClick={() => setOpen(isOpen ? null : id)} className={cn("min-w-0 flex-1 truncate text-start text-sm font-medium", !c.enabled && "text-fg/40 line-through", rtl && "font-arabic")} dir={rtl ? "rtl" : "ltr"}>
                  {c.title || tr("Sans titre")}
                </button>
                {c.custom && (
                  <Pill tone="violet" dot={false}>
                    {tr("Ajoutée")}
                  </Pill>
                )}
                {edited && (
                  <Pill tone="amber" dot={false}>
                    {tr("Modifiée")}
                  </Pill>
                )}
                {movable && (
                  <>
                    <IconButton icon="up" label={tr("Monter")} disabled={i === 0} onClick={() => move(i, -1)} className="hidden sm:grid" />
                    <IconButton icon="down" label={tr("Descendre")} disabled={i === clauses.length - 1} onClick={() => move(i, 1)} className="hidden sm:grid" />
                  </>
                )}
                <IconButton icon={isOpen ? "collapse" : "edit"} label={isOpen ? tr("Fermer") : tr("Modifier le texte")} onClick={() => setOpen(isOpen ? null : id)} />
              </div>
              {isOpen && (
                <div className="mt-3 space-y-2 pb-1">
                  <Input value={trNode(c.title)} dir={rtl ? "rtl" : "ltr"} onChange={(e) => set(i, { title: e.target.value })} aria-label={tr("Titre de l’article")} className="font-medium" />
                  <Textarea rows={Math.min(18, Math.max(5, c.body.split("\n").length + 2))} dir={rtl ? "rtl" : "ltr"} value={c.body} onChange={(e) => set(i, { body: e.target.value })} aria-label={tr("Texte de l’article")} className="text-[13px] leading-relaxed" />
                  <div className="flex flex-wrap gap-2">
                    {edited && ref && (
                      <Button size="sm" variant="ghost" icon="refresh" onClick={() => set(i, { title: ref.title, body: ref.body })}>
                        {tr("Rétablir le texte d’origine")}
                      </Button>
                    )}
                    {c.custom && (
                      <Button size="sm" variant="danger" icon="trash" onClick={() => onChange(clauses.filter((_, j) => j !== i))}>
                        {tr("Supprimer cette clause")}
                      </Button>
                    )}
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ol>
      <Button
        className="mt-3"
        size="sm"
        icon="plus"
        onClick={() => {
          const key = `custom_${newKey()}`;
          onChange([...clauses, { key, enabled: true, title: { fr: "Nouvelle clause", ar: "بند جديد", en: "New clause" }[lang], body: "", custom: true }]);
          setOpen(`${key}-${clauses.length}`);
        }}
      >
        {tr("Ajouter une clause")}
      </Button>
    </div>
  );
}

/** What the renderer needs, from a contract or the editor state (totals are recomputed). */
type RenderSource = Omit<ContractRenderData["contract"], "number" | "quote_number" | "subtotal" | "discount_total" | "total_ht" | "total_tax" | "total">;

export function contractRenderData(f: RenderSource, party: Partial<Party> | null, biz: BizSettings, number: string, quoteNumber?: string | null): ContractRenderData {
  const t = computeTotals(f.lines || [], f.tax_mode, f.discount_type, f.discount_value);
  return {
    contract: {
      number,
      lang: f.lang,
      title: f.title,
      subject: f.subject,
      status: f.status,
      date: f.date,
      start_date: f.start_date || null,
      end_date: f.end_date || null,
      scope: f.scope,
      milestones: f.milestones,
      currency: f.currency,
      tax_mode: f.tax_mode,
      lines: f.lines,
      discount_type: f.discount_type,
      discount_value: f.discount_value,
      subtotal: t.subtotal,
      discount_total: t.discount_total,
      total_ht: t.total_ht,
      total_tax: t.total_tax,
      total: t.total,
      payment_schedule: f.payment_schedule,
      revisions: f.revisions,
      extra_rate: f.extra_rate,
      extra_unit: f.extra_unit,
      clauses: f.clauses,
      options: f.options,
      client_signatory: f.client_signatory,
      client_signatory_title: f.client_signatory_title,
      signed_at: f.signed_at || null,
      signer_name: f.signer_name,
      signer_title: f.signer_title,
      quote_number: quoteNumber,
    },
    party,
    biz: {
      company: biz.company,
      legal: biz.legal,
      bank: biz.bank,
      branding: biz.branding,
      print: biz.print,
      footer: biz.footer,
      contract: {
        representative: biz.contract.representative,
        representative_title: biz.contract.representative_title,
        place: biz.contract.place,
        show_initials: biz.contract.show_initials,
        clauses: biz.contract.clauses,
      },
    },
  };
}
