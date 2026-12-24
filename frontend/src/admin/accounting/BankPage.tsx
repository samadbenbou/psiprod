/** Rapprochement bancaire: tick what is on the bank statement; what is left explains the difference. */
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import { api } from "../../lib/api";
import { cn } from "../../lib/utils";
import { dateFr, money, round2, today } from "../biz/calc";
import { Alert, Toolbar } from "../biz/components";
import { tr } from "../i18n";
import { Button, Card, Empty, Field, Input, Loading, PageHeader, SaveBar, useFeedback, useLoad, useUnsavedWarning } from "../ui";
import { Row, periodLabel } from "./shared";

type Line = { key: string; date: string; label: string; ref: string; amount: number; later: boolean };
type Data = { month: string; first: string; account: string; book: number; saved: boolean; balance: number | null; keys: string[]; items: Line[] };

export default function BankPage() {
  const fb = useFeedback();
  const [sp, setSp] = useSearchParams();
  const now = today().slice(0, 7);
  const month = /^20\d{2}-(0[1-9]|1[0-2])$/.test(sp.get("month") || "") ? (sp.get("month") as string) : now;
  const { data, reload } = useLoad<Data>(`admin/accounting/bank/${month}`);
  const [balance, setBalance] = useState("");
  const [keys, setKeys] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (!data) return;
    setBalance(data.balance === null ? "" : String(data.balance));
    setKeys(new Set(data.keys));
  }, [data]);
  const dirty = !!data && (balance !== (data.balance === null ? "" : String(data.balance)) || keys.size !== data.keys.length || data.keys.some((k) => !keys.has(k)));
  useUnsavedWarning(dirty);
  if (!data || data.month !== month) return <Loading />;
  const typed = Number(balance.replace(",", ".").replace(/\s/g, ""));
  const missing = round2(data.items.filter((l) => !keys.has(l.key)).reduce((a, l) => a + l.amount, 0));
  const expected = round2(data.book - missing);
  const gap = round2(typed - expected);
  const free = data.items.filter((l) => !l.later);
  const toggle = (k: string) =>
    setKeys((s) => {
      const n = new Set(s);
      if (!n.delete(k)) n.add(k);
      return n;
    });
  const save = async () => {
    setSaving(true);
    try {
      await api(`admin/accounting/bank/${month}`, { method: "PUT", json: { balance, keys: [...keys] } });
      await reload();
      fb.success(tr("Rapprochement enregistré."));
    } catch (e) {
      fb.error(e);
    } finally {
      setSaving(false);
    }
  };
  return (
    <div>
      <PageHeader title={tr("Rapprochement bancaire")} description={tr("Cochez les mouvements présents sur le relevé de la banque.")} />
      <Toolbar>
        <Input type="month" value={month} min={data.first} max={now} disabled={dirty} onChange={(e) => e.target.value && setSp({ month: e.target.value }, { replace: true })} className="w-auto" aria-label={tr("Mois")} />
      </Toolbar>
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-6 xl:order-2">
          <Card title={periodLabel(month)}>
            <Field label={tr("Solde du relevé en fin de mois (MAD)")}>
              <Input inputMode="decimal" dir="ltr" value={balance} onChange={(e) => setBalance(e.target.value)} />
            </Field>
            <div className="mt-3">
              <Row label={tr("Solde en comptabilité ({account})", { account: data.account })} value={money(data.book)} />
              <Row label={tr("Mouvements absents du relevé")} value={money(missing)} />
              <Row strong label={tr("Solde attendu à la banque")} value={money(expected)} />
            </div>
          </Card>
          {balance.trim() !== "" &&
            (gap ? (
              <Alert tone="amber" title={tr("Écart de {v}", { v: money(gap) })}>
                {tr("Un mouvement du relevé manque peut-être en comptabilité : frais bancaires, dépense ou encaissement.")}
              </Alert>
            ) : (
              <Alert tone="green" icon="check" title="La banque et la comptabilité sont d’accord" />
            ))}
        </div>
        {!data.items.length ? (
          <Empty icon="wallet" title={tr("Aucun mouvement à pointer")} />
        ) : (
          <div>
            <div className="mb-3 flex items-center justify-between gap-3 text-sm text-fg/50">
              <span>{tr("{n} sur {total} pointés", { n: keys.size, total: data.items.length })}</span>
              <Button size="sm" variant="ghost" onClick={() => setKeys(keys.size >= free.length ? new Set() : new Set(free.map((l) => l.key)))}>
                {keys.size >= free.length ? tr("Tout décocher") : tr("Tout cocher")}
              </Button>
            </div>
            <ul className="overflow-hidden rounded-2xl border border-fg/[0.07] bg-surface">
              {data.items.map((l) => (
                <li key={l.key} className="border-b border-fg/[0.06] last:border-0">
                  <label className={cn("flex cursor-pointer items-center gap-3 px-4 py-3 text-sm", l.later && "cursor-default opacity-60")}>
                    <input type="checkbox" checked={keys.has(l.key)} disabled={l.later} onChange={() => toggle(l.key)} className="h-5 w-5 shrink-0 accent-brand" />
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium">{l.label}</span>
                      <span className="block text-xs text-fg/45">{[dateFr(l.date), l.ref, l.later ? tr("trouvé sur un relevé suivant") : ""].filter(Boolean).join(" · ")}</span>
                    </span>
                    <span className={cn("shrink-0 whitespace-nowrap font-semibold tabular-nums", l.amount > 0 && "text-emerald-700")}>{money(l.amount)}</span>
                  </label>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
      <SaveBar dirty={dirty} saving={saving} onSave={save} onReset={() => void reload()} />
    </div>
  );
}
