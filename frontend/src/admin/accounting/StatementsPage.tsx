/** États financiers: income statement (CPC), balance sheet (bilan) and fixed assets, up to a date. */
import { useState } from "react";
import { cn } from "../../lib/utils";
import { dateFr, downloadCsv, money, pct, today } from "../biz/calc";
import { TableWrap, Tabs, Td, Th, Toolbar } from "../biz/components";
import { tr } from "../i18n";
import { Button, Card, Empty, Input, Loading, PageHeader, Select, useLoad } from "../ui";
import { Row, usePhone, type Names } from "./shared";

type Amount = { account: string; amount: number };
type Fixed = Amount & { gross: number; depreciation: number };
type Totals = { to: string; revenue: number; operating: number; financial: number; other: number; before_tax: number; tax: number; result: number };
type Data = Totals & {
  start: string;
  income: Record<"operating" | "financial" | "other", Amount[]>;
  charges: Record<"operating" | "financial" | "other" | "tax", Amount[]>;
  assets: { fixed: Fixed[]; current: Amount[]; cash: Amount[] };
  liabilities: { equity: Amount[]; current: Amount[]; cash: Amount[] };
  total_assets: number;
  total_liabilities: number;
  estimate: { due: number };
  registered: { key: string; account: string; date: string; label: string; ref: string; value: number; rate: number; year: number; depreciated: number; left: number }[];
  names: Names;
  previous: (Totals & { charges: number }) | null;
};

export default function StatementsPage() {
  const now = today();
  const phone = usePhone();
  const [to, setTo] = useState(now);
  const [tab, setTab] = useState<"cpc" | "bilan" | "assets">("cpc");
  const { data } = useLoad<Data>(to ? `admin/accounting/statements?to=${to}` : null);
  const years = data ? Array.from({ length: Math.max(1, Number(now.slice(0, 4)) - Number(data.start.slice(0, 4)) + 1) }, (_, i) => Number(now.slice(0, 4)) - i) : [];
  const list = (rows: Amount[]) => rows.map((r) => <Row key={r.account} label={`${r.account} · ${data?.names[r.account] || ""}`} value={money(r.amount)} />);
  const group = (title: string, rows: Amount[], total: string) =>
    rows.length > 0 && (
      <div className="mb-5 last:mb-0">
        <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-fg/45">{tr(title)}</h3>
        {list(rows)}
        <Row strong label={tr(total)} value={money(rows.reduce((a, r) => a + r.amount, 0))} />
      </div>
    );
  const exportCsv = () => {
    if (!data) return;
    const d = data;
    const lines = (section: string, rows: Amount[]) => rows.map((r) => [section, r.account, d.names[r.account], r.amount]);
    if (tab === "assets") downloadCsv(`immobilisations-${d.to}.csv`, ["Compte", "Libellé", "Pièce", "Date", "Valeur", "Taux %", "Dotation de l’année", "Amortissements cumulés", "Valeur nette"], d.registered.map((a) => [a.account, a.label, a.ref, a.date, a.value, a.rate, a.year, a.depreciated, a.left]));
    else if (tab === "cpc")
      downloadCsv(`cpc-${d.to}.csv`, ["Rubrique", "Compte", "Intitulé", "Montant"], [
        ...lines("Produits d’exploitation", d.income.operating), ...lines("Charges d’exploitation", d.charges.operating), ["Résultat d’exploitation", "", "", d.operating],
        ...lines("Produits financiers", d.income.financial), ...lines("Charges financières", d.charges.financial), ["Résultat financier", "", "", d.financial],
        ...lines("Produits non courants", d.income.other), ...lines("Charges non courantes", d.charges.other), ["Résultat non courant", "", "", d.other],
        ["Résultat avant impôts", "", "", d.before_tax], ...lines("Impôts sur les résultats", d.charges.tax), ["Résultat net", "", "", d.result],
      ]);
    else
      downloadCsv(`bilan-${d.to}.csv`, ["Rubrique", "Compte", "Intitulé", "Montant net"], [
        ...lines("Actif immobilisé", d.assets.fixed), ...lines("Actif circulant", d.assets.current), ...lines("Trésorerie actif", d.assets.cash), ["Total actif", "", "", d.total_assets],
        ...lines("Financement permanent", d.liabilities.equity), ...lines("Passif circulant", d.liabilities.current), ...lines("Trésorerie passif", d.liabilities.cash), ["Total passif", "", "", d.total_liabilities],
      ]);
  };
  return (
    <div>
      <PageHeader
        title={tr("États financiers")}
        description={tr("Résultat et bilan calculés à la date choisie. À faire valider par un expert-comptable avant dépôt.")}
        actions={
          <Button icon="download" disabled={!data} onClick={exportCsv}>
            {tr("Export CSV")}
          </Button>
        }
      />
      <Toolbar>
        <Tabs
          value={tab}
          onChange={setTab}
          tabs={[
            { id: "cpc", label: "Produits et charges" },
            { id: "bilan", label: "Bilan" },
            { id: "assets", label: "Immobilisations" },
          ]}
        />
        <Select value={to === now ? "now" : to.endsWith("-12-31") ? to : ""} onChange={(e) => setTo(e.target.value === "now" ? now : e.target.value)} className="w-auto max-sm:flex-1" aria-label={tr("Exercice")}>
          <option value="" disabled>
            {tr("Autre date")}
          </option>
          <option value="now">{tr("À ce jour")}</option>
          {years.map((y) => (
            <option key={y} value={`${y}-12-31`}>
              {tr("Fin {year}", { year: y })}
            </option>
          ))}
        </Select>
        <Input type="date" value={to} onChange={(e) => e.target.value && setTo(e.target.value)} className="w-auto max-sm:flex-1" aria-label={tr("Date")} />
      </Toolbar>
      {!data ? (
        <Loading />
      ) : tab === "cpc" ? (
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
          <Card title="Compte de produits et charges" description={`${dateFr(`${data.to.slice(0, 4)}-01-01`)} → ${dateFr(data.to)}`}>
            {group("Produits d’exploitation", data.income.operating, "Total des produits d’exploitation")}
            {group("Charges d’exploitation", data.charges.operating, "Total des charges d’exploitation")}
            {group("Produits financiers", data.income.financial, "Total des produits financiers")}
            {group("Charges financières", data.charges.financial, "Total des charges financières")}
            {group("Produits non courants", data.income.other, "Total des produits non courants")}
            {group("Charges non courantes", data.charges.other, "Total des charges non courantes")}
            {group("Impôts sur les résultats", data.charges.tax, "Total des impôts")}
            <Row strong label={tr("Résultat net")} value={money(data.result)} tone={data.result < 0 ? "red" : "green"} />
          </Card>
          <div className="space-y-6">
            <Card title="Résultat">
              <Row label={tr("Résultat d’exploitation")} value={money(data.operating)} />
              <Row label={tr("Résultat financier")} value={money(data.financial)} />
              <Row label={tr("Résultat non courant")} value={money(data.other)} />
              <Row strong label={tr("Résultat avant impôts")} value={money(data.before_tax)} />
              <Row label={tr("Impôt comptabilisé")} value={money(data.tax)} sub={!data.tax && data.estimate.due > 0 ? tr("Estimé à {v}, à saisir en fin d’année", { v: money(data.estimate.due) }) : undefined} />
              <Row strong label={tr("Résultat net")} value={money(data.result)} />
            </Card>
            {data.previous && (
              <Card title={tr("Exercice {year}", { year: data.previous.to.slice(0, 4) })}>
                <Row label={tr("Produits d’exploitation")} value={money(data.previous.revenue)} />
                <Row label={tr("Charges d’exploitation")} value={money(data.previous.charges)} />
                <Row strong label={tr("Résultat net")} value={money(data.previous.result)} />
              </Card>
            )}
          </div>
        </div>
      ) : tab === "bilan" ? (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card title="Actif du bilan" description="Ce que l’entreprise possède.">
            {data.assets.fixed.length > 0 && (
              <div className="mb-5">
                <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-fg/45">{tr("Actif immobilisé")}</h3>
                {data.assets.fixed.map((r) => (
                  <Row key={r.account} label={`${r.account} · ${data.names[r.account] || ""}`} value={money(r.amount)} sub={r.depreciation ? tr("Brut {a}, amorti {b}", { a: money(r.gross), b: money(r.depreciation) }) : undefined} />
                ))}
                <Row strong label={tr("Total de l’actif immobilisé")} value={money(data.assets.fixed.reduce((a, r) => a + r.amount, 0))} />
              </div>
            )}
            {group("Actif circulant", data.assets.current, "Total de l’actif circulant")}
            {group("Trésorerie actif", data.assets.cash, "Total de la trésorerie actif")}
            <Row strong label={tr("Total actif")} value={money(data.total_assets)} />
          </Card>
          <Card title="Passif du bilan" description="D’où vient l’argent et ce qui est dû.">
            {group("Financement permanent", data.liabilities.equity, "Total du financement permanent")}
            {group("Passif circulant", data.liabilities.current, "Total du passif circulant")}
            {group("Trésorerie passif", data.liabilities.cash, "Total de la trésorerie passif")}
            <Row strong label={tr("Total passif")} value={money(data.total_liabilities)} />
          </Card>
        </div>
      ) : !data.registered.length ? (
        <Empty icon="box" title={tr("Aucune immobilisation")} text={tr("Une dépense classée dans un compte 21 à 23 (caméra, ordinateur, mobilier) apparaît ici et s’amortit chaque année.")} />
      ) : phone ? (
        <ul className="overflow-hidden rounded-2xl border border-fg/[0.07] bg-surface">
          {data.registered.map((a) => (
            <li key={`${a.key}${a.account}`} className="border-b border-fg/[0.06] px-4 py-3 text-sm last:border-0">
              <div className="flex justify-between gap-3 font-medium">
                <span className="min-w-0">{a.label}</span>
                <span className="shrink-0 tabular-nums">{money(a.value)}</span>
              </div>
              <p className="mt-0.5 text-xs text-fg/45">
                {dateFr(a.date)} · {a.account} · {tr("{rate} par an", { rate: pct(a.rate) })} · {tr("valeur nette {v}", { v: money(a.left) })}
              </p>
            </li>
          ))}
        </ul>
      ) : (
        <TableWrap minWidth={760}>
          <thead>
            <tr>
              <Th>Bien</Th>
              <Th>Date</Th>
              <Th align="right">Valeur</Th>
              <Th align="right">Taux</Th>
              <Th align="right">Dotation de l’année</Th>
              <Th align="right">Valeur nette</Th>
            </tr>
          </thead>
          <tbody>
            {data.registered.map((a) => (
              <tr key={`${a.key}${a.account}`}>
                <Td>
                  <span className="font-medium">{a.label}</span>
                  <span className="block text-xs text-fg/45">
                    {a.account} · {data.names[a.account]}
                  </span>
                </Td>
                <Td className="whitespace-nowrap text-fg/70">{dateFr(a.date)}</Td>
                <Td align="right" className="whitespace-nowrap">{money(a.value)}</Td>
                <Td align="right" className="whitespace-nowrap">{pct(a.rate)}</Td>
                <Td align="right" className="whitespace-nowrap">{money(a.year)}</Td>
                <Td align="right" className={cn("whitespace-nowrap font-semibold")}>{money(a.left)}</Td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
      )}
    </div>
  );
}
