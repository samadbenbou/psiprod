/** Réglages comptables: VAT regime, accounts of the categories, depreciation, chart of accounts. */
import { useEffect, useState } from "react";
import { api } from "../../lib/api";
import { tr, trn } from "../i18n";
import { Button, Card, Field, IconButton, Input, Loading, PageHeader, SaveBar, Select, Toggle, useFeedback, useLoad, useUnsavedWarning } from "../ui";
import { SettingsFrame } from "../SettingsFrame";
import { AccountSelect, type Account } from "./shared";

type Settings = {
  start: string; closed_until: string; vat_regime: string; vat_period: string; vat_start: string; vat_opening_credit: number; payroll: boolean; bank_account: string; cash_account: string;
  sales: Record<string, string>; purchases: Record<string, string>; categories: Record<string, string>; depreciation: Record<string, number>; accounts: Account[];
};
type Data = { settings: Settings; accounts: Account[]; categories: string[]; salary_category: string; pending_account: string; locked: { start: boolean; vat: boolean } };

const GROUPS: Parameters<typeof SettingsFrame>[0]["groups"] = [
  {
    title: "Général",
    tone: "red",
    items: [
      { key: "vat", title: "TVA", icon: "percent", hint: "Régime et déclarations" },
      { key: "start", title: "Démarrage et trésorerie", icon: "wallet", hint: "Date de début, banque et caisse" },
    ],
  },
  {
    title: "Comptes",
    tone: "green",
    items: [
      { key: "categories", title: "Compte de chaque catégorie de dépense", icon: "receipt" },
      { key: "sales", title: "Comptes de vente et d’achat", icon: "cart" },
      { key: "chart", title: "Plan comptable", icon: "columns", hint: "Tous les comptes, et les vôtres" },
    ],
  },
  { title: "Immobilisations", tone: "orange", items: [{ key: "depreciation", title: "Amortissements", icon: "chart", hint: "Taux par an" }] },
];

export default function SettingsPage() {
  const fb = useFeedback();
  const { data, setData } = useLoad<Data>("admin/accounting/settings");
  const [f, setF] = useState<Settings | null>(null);
  const [saving, setSaving] = useState(false);
  const [add, setAdd] = useState({ code: "", name: "" });
  useEffect(() => {
    if (data) setF(data.settings);
  }, [data]);
  const dirty = !!f && !!data && JSON.stringify(f) !== JSON.stringify(data.settings);
  useUnsavedWarning(dirty);
  if (!data || !f) return <Loading />;
  const set = (p: Partial<Settings>) => setF({ ...f, ...p });
  const chart = [...data.accounts.filter((a) => !a.custom), ...f.accounts].sort((a, b) => a.code.localeCompare(b.code));
  const costs = chart.filter((a) => /^[2-6]/.test(a.code));
  const code = add.code.trim();
  const canAdd = /^[1-7]\d{2,9}$/.test(code) && !!add.name.trim() && !chart.some((a) => a.code === code);
  const save = async () => {
    setSaving(true);
    try {
      const r = await api<{ settings: Settings; accounts: Account[] }>("admin/accounting/settings", { method: "PUT", json: { settings: f } });
      setData({ ...data, settings: r.settings, accounts: r.accounts });
      fb.success(tr("Réglages enregistrés."));
    } catch (e) {
      fb.error(e);
    } finally {
      setSaving(false);
    }
  };
  return (
    <div className="max-w-6xl">
      <PageHeader title={tr("Réglages comptables")} description={tr("À vérifier une fois avec le comptable avant de commencer.")} />
      <SettingsFrame groups={GROUPS}>
        {(section) => (
          <>
            {section === "vat" && (
              <Card title="TVA">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label={tr("Régime")} hint={data.locked.vat ? tr("Bloqué : une déclaration a déjà été faite ici.") : tr("L’encaissement est le régime normal. Les débits demandent une option auprès de la DGI.")}>
                    <Select value={f.vat_regime} disabled={data.locked.vat} onChange={(e) => set({ vat_regime: e.target.value })}>
                      <option value="encaissement">{tr("Encaissement (quand le client paie)")}</option>
                      <option value="debit">{tr("Débits (à la date de la facture)")}</option>
                    </Select>
                  </Field>
                  <Field label={tr("Déclaration")} hint={tr("Chaque mois à partir de 1 000 000 MAD de chiffre d’affaires par an.")}>
                    <Select value={f.vat_period} onChange={(e) => set({ vat_period: e.target.value })}>
                      <option value="month">{tr("Mensuelle")}</option>
                      <option value="quarter">{tr("Trimestrielle")}</option>
                    </Select>
                  </Field>
                  <Field label={tr("Première période déclarée ici")} hint={tr("Les périodes d’avant sont considérées comme déjà déclarées.")}>
                    <Input type="date" value={f.vat_start} disabled={data.locked.vat} onChange={(e) => set({ vat_start: e.target.value })} />
                  </Field>
                  <Field label={tr("Crédit de TVA au départ (MAD)")} hint={tr("Le crédit reporté de la dernière déclaration faite ailleurs.")}>
                    <Input type="number" step="0.01" min={0} value={f.vat_opening_credit} disabled={data.locked.vat} onChange={(e) => set({ vat_opening_credit: Number(e.target.value) })} />
                  </Field>
                </div>
              </Card>
            )}
            {section === "start" && (
              <Card title="Démarrage et trésorerie">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label={tr("Début de la comptabilité")} hint={tr("Les soldes d’avant se saisissent en une écriture, journal À-nouveaux.")}>
                    <Input type="date" value={f.start} disabled={data.locked.start} onChange={(e) => set({ start: e.target.value })} />
                  </Field>
                  <span className="max-sm:hidden" />
                  <Field label={tr("Compte bancaire")}>
                    <AccountSelect accounts={chart.filter((a) => /^5/.test(a.code))} value={f.bank_account} onChange={(v) => set({ bank_account: v })} />
                  </Field>
                  <Field label={tr("Compte de caisse (espèces)")}>
                    <AccountSelect accounts={chart.filter((a) => /^5/.test(a.code))} value={f.cash_account} onChange={(v) => set({ cash_account: v })} />
                  </Field>
                  <div className="sm:col-span-2">
                    <Toggle checked={f.payroll} onChange={(payroll) => set({ payroll })} label="Comptabiliser les bulletins de paie" hint={tr("Les bulletins des Documents RH créent les écritures de paie. Les dépenses « {category} » servent alors au paiement des salaires, pas une deuxième fois en charge.", { category: data.salary_category })} />
                  </div>
                </div>
              </Card>
            )}
            {section === "categories" && (
              <Card title="Compte de chaque catégorie de dépense" description="Une catégorie sans compte attend dans « À vérifier ». Un changement s’applique aussi aux dépenses déjà enregistrées.">
                <div className="grid gap-4 sm:grid-cols-2">
                  {data.categories.map((c) => (
                    <Field key={c} label={c}>
                      <AccountSelect accounts={costs} value={f.categories[c] || ""} empty={tr("À choisir à chaque fois")} label={c} onChange={(v) => set({ categories: { ...f.categories, [c]: v } })} />
                    </Field>
                  ))}
                </div>
              </Card>
            )}
            {section === "sales" && (
              <Card title="Comptes de vente et d’achat">
                <div className="grid gap-4 sm:grid-cols-2">
                  {([["service", "Services vendus au Maroc"], ["service_export", "Services vendus à l’étranger"], ["product", "Produits vendus au Maroc"], ["product_export", "Produits vendus à l’étranger"]] as const).map(([k, label]) => (
                    <Field key={k} label={tr(label)}>
                      <AccountSelect accounts={chart.filter((a) => /^7/.test(a.code))} value={f.sales[k]} onChange={(v) => set({ sales: { ...f.sales, [k]: v } })} />
                    </Field>
                  ))}
                  {([["service", "Bons de commande : services"], ["product", "Bons de commande : produits"]] as const).map(([k, label]) => (
                    <Field key={k} label={tr(label)}>
                      <AccountSelect accounts={chart.filter((a) => /^[26]/.test(a.code))} value={f.purchases[k]} onChange={(v) => set({ purchases: { ...f.purchases, [k]: v } })} />
                    </Field>
                  ))}
                </div>
              </Card>
            )}
            {section === "depreciation" && (
              <Card title="Amortissements" description="Taux par an, en ligne droite, à partir du mois d’achat. 0 : pas d’amortissement.">
                <div className="grid gap-4 sm:grid-cols-2">
                  {Object.entries(f.depreciation).map(([a, rate]) => (
                    <Field key={a} label={`${a} · ${chart.find((x) => x.code === a)?.name || ""}`}>
                      <Input type="number" min={0} max={100} step="0.01" value={rate} onChange={(e) => set({ depreciation: { ...f.depreciation, [a]: Number(e.target.value) } })} aria-label={a} />
                    </Field>
                  ))}
                </div>
              </Card>
            )}
            {section === "chart" && (
              <Card title="Plan comptable" description={trn(chart.length, "{n} compte", "{n} comptes")}>
                <div className="mb-4 grid gap-2 sm:grid-cols-[150px_minmax(0,1fr)_auto]">
                  <Input value={add.code} inputMode="numeric" dir="ltr" onChange={(e) => setAdd({ ...add, code: e.target.value })} placeholder={tr("Ex. 51411")} aria-label={tr("Numéro du compte")} />
                  <Input value={add.name} onChange={(e) => setAdd({ ...add, name: e.target.value })} placeholder={tr("Ex. Attijariwafa bank")} aria-label={tr("Nom du compte")} />
                  <Button
                    icon="plus"
                    disabled={!canAdd}
                    onClick={() => {
                      set({ accounts: [...f.accounts, { code, name: add.name.trim() }] });
                      setAdd({ code: "", name: "" });
                    }}
                  >
                    {tr("Ajouter")}
                  </Button>
                </div>
                <ul className="max-h-96 divide-y divide-fg/[0.05] overflow-y-auto rounded-xl border border-fg/[0.07] px-4">
                  {chart.map((a) => (
                    <li key={a.code} className="flex items-center gap-3 py-2 text-sm">
                      <span className="w-14 shrink-0 font-semibold tabular-nums">{a.code}</span>
                      <span className="min-w-0 flex-1 text-fg/70">{a.name}</span>
                      {f.accounts.some((x) => x.code === a.code) && <IconButton icon="trash" label={tr("Retirer")} onClick={() => set({ accounts: f.accounts.filter((x) => x.code !== a.code) })} />}
                    </li>
                  ))}
                </ul>
              </Card>
            )}
          </>
        )}
      </SettingsFrame>
      <SaveBar dirty={dirty} saving={saving} onSave={save} onReset={() => setF(data.settings)} />
    </div>
  );
}
