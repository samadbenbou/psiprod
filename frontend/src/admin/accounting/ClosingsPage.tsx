/** Clôtures: closing a month numbers its entries and makes them final. */
import { useState } from "react";
import { api } from "../../lib/api";
import { dateFr } from "../biz/calc";
import { Pill } from "../biz/components";
import { tr, trn } from "../i18n";
import { Button, Loading, PageHeader, useFeedback, useLoad } from "../ui";
import { periodLabel } from "./shared";

type Month = { month: string; end: string; count: number; pending: number; closed: boolean; over: boolean };
type Data = { items: Month[]; closed_until: string; can_reopen: boolean };

export default function ClosingsPage() {
  const fb = useFeedback();
  const { data, reload } = useLoad<Data>("admin/accounting/closings");
  const [busy, setBusy] = useState("");
  if (!data) return <Loading />;
  const run = async (month: string, path: string, json: unknown, done: string) => {
    setBusy(month);
    try {
      await api(`admin/accounting/${path}`, { method: "POST", json });
      fb.success(tr(done));
      await reload();
    } catch (e) {
      fb.error(e);
    } finally {
      setBusy("");
    }
  };
  const close = async (m: Month) => {
    const earlier = data.items.filter((x) => x.end < m.end && !x.closed).length;
    const text = [
      earlier ? tr("Les mois précédents encore ouverts seront clôturés aussi.") : "",
      m.pending || data.items.some((x) => x.end <= m.end && !x.closed && x.pending) ? tr("Des dépenses attendent encore un compte.") : "",
      tr("Les écritures reçoivent leur numéro et ne changent plus. Une facture modifiée ensuite crée une régularisation dans le mois ouvert."),
    ].filter(Boolean).join(" ");
    if (await fb.confirm({ title: tr("Clôturer {month} ?", { month: periodLabel(m.month) }), text, confirmLabel: tr("Clôturer") })) await run(m.month, "close", { until: m.end }, "Mois clôturé.");
  };
  const reopen = async (m: Month) => {
    if (await fb.confirm({ title: tr("Rouvrir {month} ?", { month: periodLabel(m.month) }), text: tr("Ce mois et les suivants redeviennent modifiables et leurs écritures perdent leur numéro."), confirmLabel: tr("Rouvrir"), danger: true })) await run(m.month, "reopen", { from: `${m.month}-01` }, "Mois rouvert.");
  };
  return (
    <div>
      <PageHeader title={tr("Clôtures")} description={tr("Clôturez un mois quand il est vérifié : ses écritures deviennent définitives.")} />
      <ul className="max-w-3xl overflow-hidden rounded-2xl border border-fg/[0.07] bg-surface">
        {data.items.map((m) => (
          <li key={m.month} className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-fg/[0.06] px-4 py-3.5 last:border-0 sm:px-5">
            <div className="min-w-0 flex-1 basis-40">
              <p className="text-sm font-semibold">{periodLabel(m.month)}</p>
              <p className="text-xs text-fg/45">{trn(m.count, "{n} écriture", "{n} écritures")}</p>
            </div>
            {m.pending > 0 && <Pill tone="amber">{trn(m.pending, "{n} compte à choisir", "{n} comptes à choisir")}</Pill>}
            <Pill tone={m.closed ? "green" : m.over ? "blue" : "neutral"}>{m.closed ? "Clôturé" : m.over ? "Ouvert" : "Mois en cours"}</Pill>
            {!m.closed && m.over && (
              <Button size="sm" icon="lock" loading={busy === m.month} onClick={() => close(m)}>
                {tr("Clôturer")}
              </Button>
            )}
            {m.closed && data.can_reopen && (
              <Button size="sm" variant="ghost" loading={busy === m.month} onClick={() => reopen(m)}>
                {tr("Rouvrir")}
              </Button>
            )}
          </li>
        ))}
      </ul>
      {data.closed_until && <p className="mt-3 text-sm text-fg/50">{tr("Clôturé jusqu’au {date}.", { date: dateFr(data.closed_until) })}</p>}
    </div>
  );
}
