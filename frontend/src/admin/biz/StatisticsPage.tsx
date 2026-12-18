/** Statistiques: revenue vs expenses, paid vs unpaid, top clients & services, VAT and payroll — all in MAD. */
import { useEffect, useState } from "react";
import { api } from "../../lib/api";
import { BarList, ChartCard, ColumnChart, Donut, Legend, LineChart, SERIES, StatTile, pctChange, useMonthLabels } from "../charts";
import { Button, Empty, Icon, PageHeader, Select, useFeedback } from "../ui";
import { downloadCsv, money, money0, round2 } from "./calc";
import { Alert, Tabs } from "./components";

type Stats = {
  year: number;
  monthly: { revenue: number[]; revenue_prev: number[]; expenses: number[]; collected: number[]; purchases: number[] };
  totals: { revenue: number; revenue_prev: number; revenue_ht: number; expenses: number; expenses_prev: number; collected: number; collected_prev: number; tax_collected: number; tax_deductible: number };
  profit: number;
  by_status: Record<"paid" | "partial" | "unpaid" | "overdue", { count: number; amount: number }>;
  top_clients: { name: string; amount: number; count: number }[];
  top_services: { name: string; category: string; amount: number; qty: number }[];
  by_category: { label: string; value: number }[];
  expenses_by_category: { label: string; value: number }[];
  quotes: { count: number; won: number; amount: number; conversion: number };
  avg_payment_days: number | null;
  payroll: { headcount: number; monthly: number };
};

const STATUS_COLORS = { paid: SERIES[2], partial: SERIES[0], unpaid: SERIES[3], overdue: "var(--color-brand)" };
const STATUS_LABELS = { paid: "Payées", partial: "Partielles", unpaid: "Non payées", overdue: "En retard" };

export function StatisticsPage() {
  const fb = useFeedback();
  const thisYear = new Date().getFullYear();
  const [year, setYear] = useState(thisYear);
  const [s, setS] = useState<Stats | null>(null);
  const [err, setErr] = useState(false);
  const [view, setView] = useState<"flow" | "compare">("flow");
  const labels = useMonthLabels(year);

  useEffect(() => {
    let live = true;
    setS(null);
    setErr(false);
    api<Stats>(`admin/biz/stats?year=${year}`)
      .then((r) => live && setS(r))
      .catch((e) => {
        if (!live) return;
        setErr(true);
        fb.error(e);
      });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [year]);

  const years = Array.from({ length: Math.max(1, thisYear - 2019) }, (_, i) => thisYear - i);
  const t = s?.totals;
  const statusItems = s ? (["paid", "partial", "unpaid", "overdue"] as const).map((k) => ({ label: `${STATUS_LABELS[k]} (${s.by_status[k].count})`, value: s.by_status[k].amount, color: STATUS_COLORS[k] })) : [];
  const vatDue = t ? round2(t.tax_collected - t.tax_deductible) : 0;
  const empty = s && !t?.revenue && !t?.expenses && !s.quotes.count;

  const exportCsv = () => {
    if (!s) return;
    downloadCsv(
      `statistiques-${year}.csv`,
      ["Mois", "CA TTC", `CA TTC ${year - 1}`, "Encaissé", "Dépenses TTC", "dont achats", "Solde"],
      labels.map((l, i) => [l, s.monthly.revenue[i], s.monthly.revenue_prev[i], s.monthly.collected[i], s.monthly.expenses[i], s.monthly.purchases[i], round2(s.monthly.revenue[i] - s.monthly.expenses[i])]),
    );
  };

  return (
    <div>
      <PageHeader
        title="Statistiques"
        description="Vue financière de l’année : chiffre d’affaires, encaissements, dépenses, TVA. Montants convertis en MAD."
        actions={
          <>
            <Select value={year} onChange={(e) => setYear(Number(e.target.value))} className="w-auto" aria-label="Année">
              {years.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </Select>
            <Button icon="download" onClick={exportCsv} disabled={!s}>
              Export CSV
            </Button>
          </>
        }
      />

      {err && <Alert title="Statistiques indisponibles">Impossible de charger les données. Réessayez dans un instant.</Alert>}

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile label="Chiffre d’affaires TTC" value={t ? money0(t.revenue) : "…"} icon="trendUp" tone="brand" delta={t ? pctChange(t.revenue, t.revenue_prev) : null} sub={t ? `${money0(t.revenue_ht)} HT · ${year - 1} : ${money0(t.revenue_prev)}` : undefined} trend={s?.monthly.revenue} />
        <StatTile label="Total encaissé" value={t ? money0(t.collected) : "…"} icon="wallet" tone="success" delta={t ? pctChange(t.collected, t.collected_prev) : null} sub={t && t.revenue ? `${Math.round((t.collected / t.revenue) * 100)} % du CA facturé` : undefined} />
        <StatTile label="Dépenses TTC" value={t ? money0(t.expenses) : "…"} icon="receipt" delta={t ? pctChange(t.expenses, t.expenses_prev) : null} upIsGood={false} sub="Dépenses + achats reçus" />
        <StatTile label="Résultat (HT)" value={s ? money0(s.profit) : "…"} icon="chart" tone={s && s.profit < 0 ? "danger" : "default"} sub={t && t.revenue_ht ? `Marge ${Math.round((s!.profit / t.revenue_ht) * 100)} %` : "CA HT − dépenses HT"} />
      </div>

      {empty ? (
        <Empty icon="chart" title={`Aucune donnée pour ${year}`} text="Les statistiques apparaîtront dès vos premières factures et dépenses de l’année." />
      ) : (
        <div className="grid gap-6">
          <ChartCard
            title={view === "flow" ? "Chiffre d’affaires vs dépenses" : `Chiffre d’affaires ${year} vs ${year - 1}`}
            description={view === "flow" ? "Facturé (TTC, avoirs déduits), encaissé et dépensé, par mois." : "CA TTC mensuel comparé à l’année précédente."}
            actions={
              <Tabs
                value={view}
                onChange={setView}
                tabs={[
                  { id: "flow", label: "Flux" },
                  { id: "compare", label: `vs ${year - 1}` },
                ]}
              />
            }
            legend={
              view === "flow" ? (
                <Legend
                  items={[
                    { name: "Facturé", color: SERIES[0] },
                    { name: "Encaissé", color: SERIES[2] },
                    { name: "Dépenses", color: SERIES[1] },
                  ]}
                />
              ) : (
                <Legend
                  shape="line"
                  items={[
                    { name: String(year), color: SERIES[0] },
                    { name: String(year - 1), color: SERIES[3] },
                  ]}
                />
              )
            }
            table={
              s
                ? view === "flow"
                  ? { head: ["Mois", "Facturé", "Encaissé", "Dépenses"], rows: labels.map((l, i) => [l, money0(s.monthly.revenue[i]), money0(s.monthly.collected[i]), money0(s.monthly.expenses[i])]) }
                  : { head: ["Mois", String(year), String(year - 1)], rows: labels.map((l, i) => [l, money0(s.monthly.revenue[i]), money0(s.monthly.revenue_prev[i])]) }
                : undefined
            }
          >
            {!s ? (
              <div className="h-[280px] animate-pulse rounded-xl bg-fg/[0.04]" />
            ) : view === "flow" ? (
              <ColumnChart
                labels={labels}
                height={280}
                format={money0}
                series={[
                  { name: "Facturé", values: s.monthly.revenue, color: SERIES[0] },
                  { name: "Encaissé", values: s.monthly.collected, color: SERIES[2] },
                  { name: "Dépenses", values: s.monthly.expenses, color: SERIES[1] },
                ]}
              />
            ) : (
              <LineChart
                labels={labels}
                height={280}
                format={money0}
                area={false}
                series={[
                  { name: String(year), values: s.monthly.revenue, color: SERIES[0] },
                  { name: String(year - 1), values: s.monthly.revenue_prev, color: SERIES[3] },
                ]}
              />
            )}
          </ChartCard>

          <div className="grid gap-6 lg:grid-cols-2">
            <ChartCard title="Factures payées vs impayées" description="Payées : montant TTC · autres : reste à payer." table={s ? { head: ["Statut", "Factures", "Montant"], rows: (["paid", "partial", "unpaid", "overdue"] as const).map((k) => [STATUS_LABELS[k], s.by_status[k].count, money0(s.by_status[k].amount)]) } : undefined}>
              {s ? <Donut items={statusItems} format={money0} center={{ label: "Factures", value: String(Object.values(s.by_status).reduce((a, b) => a + b.count, 0)) }} /> : <div className="h-[180px] animate-pulse rounded-xl bg-fg/[0.04]" />}
            </ChartCard>
            <ChartCard title="Indicateurs commerciaux" description={`Devis et délais de paiement ${year}.`}>
              <dl className="grid grid-cols-2 gap-3">
                <Kpi icon="quote" label="Devis émis" value={s ? String(s.quotes.count) : "…"} sub={s ? money0(s.quotes.amount) : undefined} />
                <Kpi icon="check" label="Taux de transformation" value={s ? `${Math.round(s.quotes.conversion)} %` : "…"} sub={s ? `${s.quotes.won} devis acceptés` : undefined} />
                <Kpi icon="clock" label="Délai moyen de paiement" value={s ? (s.avg_payment_days == null ? "—" : `${s.avg_payment_days} j`) : "…"} sub="Factures soldées" />
                <Kpi icon="users" label="Masse salariale" value={s ? money0(s.payroll.monthly) : "…"} sub={s ? `${s.payroll.headcount} personne(s) · ${money0(s.payroll.monthly * 12)}/an` : undefined} />
              </dl>
            </ChartCard>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <ChartCard title="Top clients" description="Chiffre d’affaires HT facturé." table={s ? { head: ["Client", "Factures", "CA HT"], rows: s.top_clients.map((c) => [c.name, c.count, money0(c.amount)]) } : undefined}>
              <BarList items={(s?.top_clients || []).map((c) => ({ label: c.name, value: c.amount, sub: `${c.count} facture(s)` }))} format={money0} color={SERIES[0]} />
            </ChartCard>
            <ChartCard title="Top prestations & produits" description="Montant HT par ligne de facture (remises déduites)." table={s ? { head: ["Prestation", "Catégorie", "Qté", "CA HT"], rows: s.top_services.map((x) => [x.name, x.category, x.qty, money0(x.amount)]) } : undefined}>
              <BarList items={(s?.top_services || []).map((x) => ({ label: x.name, value: x.amount, sub: `${x.category} · qté ${x.qty}` }))} format={money0} color={SERIES[0]} />
            </ChartCard>
          </div>

          <div className="grid gap-6 lg:grid-cols-3">
            <ChartCard title="CA par catégorie" description="Montant HT." table={s ? { head: ["Catégorie", "CA HT"], rows: s.by_category.map((c) => [c.label, money0(c.value)]) } : undefined}>
              <BarList items={s?.by_category || []} format={money0} color={SERIES[0]} />
            </ChartCard>
            <ChartCard title="Dépenses par catégorie" description="Montant TTC." table={s ? { head: ["Catégorie", "Montant"], rows: s.expenses_by_category.map((c) => [c.label, money0(c.value)]) } : undefined}>
              <BarList items={s?.expenses_by_category || []} format={money0} color={SERIES[1]} />
            </ChartCard>
            <ChartCard title="TVA de l’année" description="Estimation à partir des factures, avoirs, achats reçus et dépenses.">
              <dl className="divide-y divide-fg/[0.06] text-sm">
                <Row label="TVA collectée" value={t ? money(t.tax_collected) : "…"} />
                <Row label="TVA déductible" value={t ? money(t.tax_deductible) : "…"} />
                <Row label={vatDue >= 0 ? "TVA à payer" : "Crédit de TVA"} value={t ? money(Math.abs(vatDue)) : "…"} strong />
              </dl>
              <p className="mt-3 flex gap-2 text-xs text-fg/45">
                <Icon name="alert" className="mt-px h-3.5 w-3.5 shrink-0" />
                Indicatif : à rapprocher de vos déclarations avec votre expert-comptable.
              </p>
            </ChartCard>
          </div>
        </div>
      )}
    </div>
  );
}

function Kpi({ icon, label, value, sub }: { icon: string; label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-xl border border-fg/[0.07] p-4">
      <dt className="flex items-center gap-2 text-xs font-medium text-fg/50">
        <Icon name={icon} className="h-4 w-4" />
        {label}
      </dt>
      <dd className="mt-2 text-xl font-bold tabular-nums">{value}</dd>
      {sub && <dd className="mt-0.5 truncate text-xs text-fg/45">{sub}</dd>}
    </div>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex items-center justify-between py-2.5">
      <dt className={strong ? "font-semibold" : "text-fg/60"}>{label}</dt>
      <dd className={strong ? "font-bold tabular-nums" : "tabular-nums"}>{value}</dd>
    </div>
  );
}
