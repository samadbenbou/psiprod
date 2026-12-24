/** Comptabilité: the year at a glance, the next deadlines and the expenses that need the accountant. */
import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { cn } from "../../lib/utils";
import { ChartCard, ColumnChart, Legend, SERIES, StatTile, useMonthLabels } from "../charts";
import { dateFr, daysBetween, money, money0, today } from "../biz/calc";
import { Pill } from "../biz/components";
import { tr, trn } from "../i18n";
import { Button, Card, Empty, Icon, Loading, PageHeader, Select, useLoad } from "../ui";
import { ClassifyModal, Row, periodLabel, type Account, type Names, type VatPeriod } from "./shared";

type Issue = "no_account" | "no_receipt" | "no_ice" | "cash_limit";
type ToSort = { key: string; id: number; date: string; label: string; category: string; supplier_name: string; amount: number; vat: number; account: string; issues: Issue[] };
type Overview = {
  year: string; to: string; start: string; closed_until: string; revenue: number; charges: number; result: number; before_tax: number; tax: { is: number; minimum: number; due: number };
  bank: number; cash: number; receivable: number; payable: number; series: { income: number[]; charges: number[] };
  vat: VatPeriod | null; deadlines: { kind: string; date: string; period?: string; n?: number; amount?: number }[]; sort: ToSort[]; sort_total: number; names: Names;
};

const ISSUES: Record<Issue, { label: string; tone: "red" | "amber" | "blue" }> = {
  no_account: { label: "Compte à choisir", tone: "red" },
  no_receipt: { label: "Justificatif manquant", tone: "amber" },
  no_ice: { label: "ICE du fournisseur manquant", tone: "amber" },
  cash_limit: { label: "Espèces ≥ 5 000 MAD : TVA non déduite", tone: "blue" },
};

function deadlineLabel(d: Overview["deadlines"][number]) {
  if (d.kind === "vat") return tr("TVA {period}", { period: periodLabel(d.period || "") });
  if (d.kind === "is_return") return tr("Déclaration de l’impôt sur les sociétés {year}", { year: d.period || "" });
  if (d.kind === "is_advance") return tr("Acompte n° {n} de l’impôt sur les sociétés", { n: d.n || 1 });
  if (d.kind === "cnss") return tr("Déclaration et paiement CNSS");
  return tr("Impôt sur les salaires (IR)");
}

export default function OverviewPage() {
  const nav = useNavigate();
  const now = today();
  const [year, setYear] = useState(now.slice(0, 4));
  const { data, reload } = useLoad<Overview>(`admin/accounting/overview?year=${year}`);
  const [issue, setIssue] = useState<Issue | "">("");
  const [target, setTarget] = useState<{ key: string; label: string; account: string } | null>(null);
  const [all, setAll] = useState(false);
  const labels = useMonthLabels(Number(year));
  if (!data) return <Loading />;

  const first = Number(data.start.slice(0, 4));
  const years = Array.from({ length: Math.max(1, Number(now.slice(0, 4)) - first + 1) }, (_, i) => String(Number(now.slice(0, 4)) - i));
  const accounts: Account[] = Object.entries(data.names).map(([code, name]) => ({ code, name })).sort((a, b) => a.code.localeCompare(b.code));
  const list = data.sort.filter((x) => !issue || x.issues.includes(issue));
  const shown = all ? list : list.slice(0, 8);
  const count = (i: Issue) => data.sort.filter((x) => x.issues.includes(i)).length;

  return (
    <div>
      <PageHeader
        title={tr("Comptabilité")}
        description={tr("Les écritures se font toutes seules à partir des factures, des dépenses et des paiements.")}
        actions={
          <>
            {years.length > 1 && (
              <Select value={year} onChange={(e) => setYear(e.target.value)} className="w-auto" aria-label={tr("Année")}>
                {years.map((y) => (
                  <option key={y}>{y}</option>
                ))}
              </Select>
            )}
            <Button variant="primary" icon="plus" onClick={() => nav("/admin/accounting/entries?new=1")}>
              {tr("Nouvelle écriture")}
            </Button>
          </>
        }
      />
      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile label="Chiffre d’affaires HT" value={money0(data.revenue)} icon="trendUp" to="/admin/accounting/statements" />
        <StatTile label="Résultat avant impôt" value={money0(data.before_tax)} icon="chart" tone={data.before_tax < 0 ? "danger" : "success"} sub={tr("Avant les amortissements de l’année")} to="/admin/accounting/statements" />
        <StatTile label="Banque" value={money0(data.bank)} icon="wallet" sub={tr("Caisse : {v}", { v: money0(data.cash) })} tone={data.bank < 0 || data.cash < 0 ? "danger" : "default"} to="/admin/accounting/ledger?account=5141" />
        <StatTile
          label={data.vat ? tr("TVA {period}", { period: periodLabel(data.vat.period) }) : "TVA"}
          value={money0(data.vat ? data.vat.due || data.vat.credit : 0)}
          icon="percent"
          tone="warning"
          sub={data.vat ? (data.vat.due > 0 ? tr("À payer avant le {date}", { date: dateFr(data.vat.deadline) }) : tr("Crédit de TVA")) : tr("Tout est déclaré")}
          to={data.vat ? `/admin/accounting/vat/${data.vat.period}` : "/admin/accounting/vat"}
        />
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0 space-y-6">
          <ChartCard
            title={tr("Revenus et charges")}
            description={tr("Hors taxes, par mois, en MAD.")}
            legend={<Legend items={[{ name: "Revenus", color: SERIES[0] }, { name: "Charges", color: SERIES[1] }]} />}
            table={{ head: ["Mois", "Revenus", "Charges"], rows: labels.map((l, i) => [l, money0(data.series.income[i]), money0(data.series.charges[i])]) }}
          >
            <ColumnChart labels={labels} series={[{ name: "Revenus", values: data.series.income }, { name: "Charges", values: data.series.charges }]} format={(n) => money0(n)} height={230} />
          </ChartCard>

          <Card title="À vérifier" description="Dépenses qui demandent une décision ou une pièce." padded={false}>
            <div className="flex flex-wrap gap-2 px-5 pt-4 sm:px-6">
              {(Object.keys(ISSUES) as Issue[]).filter(count).map((i) => (
                <button key={i} type="button" aria-pressed={issue === i} onClick={() => setIssue(issue === i ? "" : i)} className={cn("rounded-full border px-3 py-1.5 text-xs font-medium", issue === i ? "border-fg bg-fg text-surface" : "border-fg/10 text-fg/65 hover:text-fg")}>
                  {tr(ISSUES[i].label)} ({count(i)})
                </button>
              ))}
            </div>
            {!list.length ? (
              <div className="p-5">
                <Empty icon="check" title={tr("Rien à vérifier")} />
              </div>
            ) : (
              <ul className="mt-3 divide-y divide-fg/[0.06]">
                {shown.map((x) => (
                  <li key={x.key} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3 sm:px-6">
                    <div className="min-w-0 flex-1 basis-56">
                      <Link to={`/admin/purchases/expenses?id=${x.id}`} className="block truncate text-sm font-semibold hover:text-brand-600">
                        {x.label || tr("Dépense")}
                      </Link>
                      <p className="truncate text-xs text-fg/45">{[dateFr(x.date), x.supplier_name, x.category].filter(Boolean).join(" · ")}</p>
                      <p className="mt-1.5 flex flex-wrap gap-1.5">
                        {x.issues.map((i) => (
                          <Pill key={i} tone={ISSUES[i].tone}>
                            {ISSUES[i].label}
                          </Pill>
                        ))}
                      </p>
                    </div>
                    <span className="text-sm font-semibold tabular-nums">{money(x.amount)}</span>
                    <Button size="sm" onClick={() => setTarget({ key: x.key, label: x.label || x.category, account: x.account })}>
                      {tr("Compte {code}", { code: x.account })}
                    </Button>
                  </li>
                ))}
              </ul>
            )}
            {list.length > shown.length && (
              <button type="button" onClick={() => setAll(true)} className="w-full border-t border-fg/[0.06] py-3 text-sm font-medium text-fg/60 hover:text-fg">
                {tr("Tout afficher")} ({list.length})
              </button>
            )}
          </Card>
        </div>

        <aside className="space-y-6">
          <Card title="Prochaines échéances">
            <ul className="space-y-3">
              {data.deadlines.map((d) => {
                const days = daysBetween(now, d.date);
                return (
                  <li key={`${d.kind}${d.date}${d.period || ""}`} className="flex items-start gap-3 text-sm">
                    <Icon name={days < 0 ? "alert" : "calendar"} className={cn("mt-0.5 h-4 w-4 shrink-0", days < 0 ? "text-brand" : "text-fg/40")} />
                    <span className="min-w-0 flex-1">
                      {d.kind === "vat" ? (
                        <Link to={`/admin/accounting/vat/${d.period}`} className="font-medium hover:text-brand-600">
                          {deadlineLabel(d)}
                        </Link>
                      ) : (
                        <span className="font-medium">{deadlineLabel(d)}</span>
                      )}
                      <span className={cn("block text-xs", days < 0 ? "text-brand-600" : days <= 10 ? "text-amber-700" : "text-fg/45")}>
                        {dateFr(d.date)} · {days < 0 ? trn(-days, "{n} jour de retard", "{n} jours de retard") : days === 0 ? tr("aujourd’hui") : trn(days, "dans {n} jour", "dans {n} jours")}
                      </span>
                    </span>
                  </li>
                );
              })}
            </ul>
          </Card>
          <Card title="Impôt sur les sociétés" description="Estimation sur le résultat à ce jour.">
            <Row label={tr("Impôt au taux de {rate} %", { rate: data.before_tax >= 1e8 ? 35 : 20 })} value={money(data.tax.is)} />
            <Row label={tr("Cotisation minimale (0,25 % du chiffre d’affaires)")} value={money(data.tax.minimum)} />
            <Row strong label={tr("Impôt estimé")} value={money(data.tax.due)} />
          </Card>
          <Card title="Tiers">
            <Row label={tr("Dû par les clients")} value={money(data.receivable)} onClick={() => nav("/admin/accounting/ledger?account=3421")} />
            <Row label={tr("Dû aux fournisseurs")} value={money(data.payable)} onClick={() => nav("/admin/accounting/ledger?account=4411")} />
          </Card>
        </aside>
      </div>
      <ClassifyModal
        target={target}
        accounts={accounts}
        onClose={() => setTarget(null)}
        onSaved={() => {
          setTarget(null);
          void reload();
        }}
      />
    </div>
  );
}
