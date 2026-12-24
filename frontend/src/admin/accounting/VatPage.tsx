/** TVA: one return per month or quarter. */
import { useNavigate } from "react-router";
import { dateFr, daysBetween, money } from "../biz/calc";
import { Pill, TableWrap, Td, Th } from "../biz/components";
import { tr } from "../i18n";
import { Button, Loading, PageHeader, useLoad } from "../ui";
import { periodLabel, usePhone, type VatPeriod } from "./shared";

type Data = { items: VatPeriod[]; regime: string; vat_period: string; now: string };

export default function VatPage() {
  const nav = useNavigate();
  const phone = usePhone();
  const { data } = useLoad<Data>("admin/accounting/vat");
  if (!data) return <Loading />;
  const status = (v: VatPeriod) =>
    v.declared ? (
      <Pill tone={v.due > 0 && !v.paid ? "amber" : "green"}>{v.due > 0 && !v.paid ? "Déclarée, à payer" : v.due > 0 ? "Déclarée et payée" : "Déclarée"}</Pill>
    ) : v.to >= data.now ? (
      <Pill>Période en cours</Pill>
    ) : daysBetween(data.now, v.deadline) < 0 ? (
      <Pill tone="red">En retard</Pill>
    ) : (
      <Pill tone="blue">À déclarer</Pill>
    );
  const result = (v: VatPeriod) => (v.due > 0 ? money(v.due) : v.credit > 0 ? tr("Crédit {v}", { v: money(v.credit) }) : money(0));
  const open = (v: VatPeriod) => nav(`/admin/accounting/vat/${v.period}`);
  return (
    <div>
      <PageHeader
        title={tr("TVA")}
        description={data.regime === "debit" ? tr("TVA due à la date des factures (option débits).") : tr("TVA due quand le client paie (régime de l’encaissement).")}
        actions={
          <Button icon="settings" onClick={() => nav("/admin/accounting/settings")}>
            {tr("Réglages")}
          </Button>
        }
      />
      {phone ? (
        <ul className="overflow-hidden rounded-2xl border border-fg/[0.07] bg-surface">
          {data.items.map((v) => (
            <li key={v.period} className="border-b border-fg/[0.06] last:border-0">
              <button type="button" onClick={() => open(v)} className="block w-full px-4 py-3.5 text-start text-sm">
                <span className="flex items-baseline justify-between gap-3 font-semibold">
                  <span>{periodLabel(v.period)}</span>
                  <span className="tabular-nums">{result(v)}</span>
                </span>
                <span className="mt-1.5 flex items-center justify-between gap-3 text-xs text-fg/50">
                  {status(v)}
                  <span>{tr("avant le {date}", { date: dateFr(v.deadline) })}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <TableWrap minWidth={720}>
          <thead>
            <tr>
              <Th>Période</Th>
              <Th align="right">TVA facturée</Th>
              <Th align="right">TVA déductible</Th>
              <Th align="right">À payer</Th>
              <Th>Date limite</Th>
              <Th>Statut</Th>
            </tr>
          </thead>
          <tbody>
            {data.items.map((v) => (
              <tr key={v.period} className="hover:bg-fg/[0.015]">
                <Td>
                  <button type="button" onClick={() => open(v)} className="font-semibold hover:text-brand-600">
                    {periodLabel(v.period)}
                  </button>
                </Td>
                <Td align="right" className="whitespace-nowrap">{money(v.collected)}</Td>
                <Td align="right" className="whitespace-nowrap">{money(v.deductible)}</Td>
                <Td align="right" className="whitespace-nowrap font-semibold">{result(v)}</Td>
                <Td className="whitespace-nowrap text-fg/70">{dateFr(v.deadline)}</Td>
                <Td>{status(v)}</Td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
      )}
    </div>
  );
}
