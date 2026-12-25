/** Sales reports: forecast, win rate, where the deals won come from and why the others are lost. */
import { useState } from "react";
import { money0 } from "../biz/calc";
import { PeriodSelect, periodOf } from "../biz/components";
import { BarList, ChartCard, ColumnChart, Legend, SERIES, StatTile } from "../charts";
import { tr, trn, uiLocale } from "../i18n";
import { Loading, PageHeader, useLoad } from "../ui";
import { SOURCES, dealsText } from "./shared";

type Total = { count: number; amount: number };
type Group = Total & { name: string };
type Report = { open: Total & { weighted: number }; won: Total; lost: Total; created: number; win_rate: number | null; days_to_win: number | null; stages: (Group & { id: number })[]; months: { month: string; won: number; lost: number }[]; sources: Group[]; owners: Group[]; reasons: Group[] };

const HEAD = ["Nom", "Affaires", "Montant"];

export default function ReportsPage() {
  const [period, setPeriod] = useState(() => periodOf("year"));
  const { data: r } = useLoad<Report>(`admin/crm/report?from=${period.from}&to=${period.to}`);
  if (!r) return <Loading />;
  const month = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString(uiLocale(), { month: "short", timeZone: "UTC" });
  const bars = (l: Group[], name: (s: string) => string) => l.map((g) => ({ label: name(g.name), value: g.amount, sub: dealsText(g.count) }));
  const table = (l: Group[], name: (s: string) => string) => ({ head: HEAD, rows: l.map((g) => [name(g.name), g.count, money0(g.amount)]) });
  const source = (s: string) => (s ? tr(SOURCES[s] ?? s) : tr("Non précisé"));
  const owner = (s: string) => s || tr("Sans responsable");
  const reason = (s: string) => (s ? tr(s) : tr("Non précisé"));
  const same = (s: string) => tr(s);
  return (
    <div>
      <PageHeader title="Rapports CRM" description="Montants convertis en dirhams." actions={<PeriodSelect value={period.key} onChange={setPeriod} />} />
      <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatTile label="Affaires en cours" value={money0(r.open.amount)} icon="coins" sub={dealsText(r.open.count)} />
        <StatTile label="Prévision" value={money0(r.open.weighted)} icon="trendUp" sub={tr("Montants selon la probabilité")} />
        <StatTile label="Affaires gagnées" value={money0(r.won.amount)} icon="check" tone="success" sub={dealsText(r.won.count)} />
        <StatTile label="Taux de réussite" value={r.win_rate === null ? "—" : `${r.win_rate} %`} icon="percent" sub={r.days_to_win === null ? tr("Gagnées parmi les affaires terminées") : trn(r.days_to_win, "Signature en {n} jour en moyenne", "Signature en {n} jours en moyenne")} />
      </div>
      <div className="grid gap-5 xl:grid-cols-2">
        <ChartCard title={tr("Affaires en cours par étape")} table={table(r.stages, same)}>
          <BarList items={bars(r.stages, same)} format={money0} max={20} />
        </ChartCard>
        <ChartCard
          title={tr("Gagné et perdu par mois")}
          legend={<Legend items={[{ name: "Gagné", color: SERIES[0] }, { name: "Perdu", color: SERIES[1] }]} />}
          table={{ head: ["Mois", "Gagné", "Perdu"], rows: r.months.map((m) => [`${month(m.month)} ${m.month.slice(0, 4)}`, money0(m.won), money0(m.lost)]) }}
        >
          <ColumnChart labels={r.months.map((m) => month(m.month))} series={[{ name: "Gagné", values: r.months.map((m) => m.won) }, { name: "Perdu", values: r.months.map((m) => m.lost) }]} format={money0} />
        </ChartCard>
        <ChartCard title={tr("Affaires gagnées par origine")} table={table(r.sources, source)}>
          <BarList items={bars(r.sources, source)} format={money0} />
        </ChartCard>
        <ChartCard title={tr("Affaires gagnées par responsable")} table={table(r.owners, owner)}>
          <BarList items={bars(r.owners, owner)} format={money0} />
        </ChartCard>
        <ChartCard title={tr("Raisons des affaires perdues")} description={dealsText(r.lost.count)} table={table(r.reasons, reason)}>
          <BarList items={bars(r.reasons, reason)} format={money0} />
        </ChartCard>
      </div>
    </div>
  );
}
