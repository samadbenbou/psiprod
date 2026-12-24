/** Liasse fiscale: the official tables of the year, the tax result and the corporate tax. Labels of the tables stay in French, as on the DGI's form. */
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import { api } from "../../lib/api";
import { cn } from "../../lib/utils";
import { dateFr, money, round2 } from "../biz/calc";
import { Alert, TableWrap, Tabs, Td, Th, Toolbar } from "../biz/components";
import { tr, trn } from "../i18n";
import { Button, Card, Empty, Field, IconButton, Input, Loading, PageHeader, SaveBar, Select, Toggle, useFeedback, useLoad, useUnsavedWarning } from "../ui";
import { PaymentList, PaymentModal, saveFile, type FileData, type StatePayment, type ToPay } from "./filing";
import { Row, usePhone } from "./shared";

type Cell = number | string | null;
type TableRow = { label: string; v: Cell[]; k?: "head" | "sub" | "total" };
type Table = { id: string; no: string; title: string; cols: string[]; rows: TableRow[] };
type Adjustment = { label: string; amount: number; side: "add" | "less"; current: boolean };
type Partner = { name: string; id_number: string; shares: number; nominal: number };
type Meeting = { date: string; time: string; chair: string; reserve: number | null; dividends: number };
type YearData = { meeting: Meeting; adjustments: Adjustment[]; deficits: number; no_minimum: boolean; dividends: number; partners: Partner[] };
type Data = {
  year: string; from: string; to: string; over: boolean; first: string; now: string; closed: boolean; tables: Table[]; to_complete: string[]; data: YearData;
  check: { assets: number; liabilities: number; balanced: boolean; unplaced: string[] };
  tax: { result: number; gross: number; used: number; fiscal: number; base: number; is: number; minimum: number; due: number; booked: number; advances: number; left: number; next_advance: number };
  approval: { result: number; carried: number; capital: number; legal: number; available: number }; split: { reserve: number; dividends: number; kept: number }; allocated: boolean;
  payments: StatePayment[]; hints: { cash: number; pending: number };
};

const amount = (v: Cell) => (typeof v === "number" ? v.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : (v ?? ""));
const toNumber = (s: string) => Number(s.replace(",", ".").replace(/\s/g, "")) || 0;

export default function LiassePage() {
  const fb = useFeedback();
  const [sp, setSp] = useSearchParams();
  const year = /^20\d{2}$/.test(sp.get("year") || "") ? (sp.get("year") as string) : String(new Date().getFullYear());
  const { data, reload } = useLoad<Data>(`admin/accounting/liasse/${year}`);
  const [tab, setTab] = useState<"tax" | "tables" | "info" | "court">("tax");
  const [f, setF] = useState<YearData | null>(null);
  const [busy, setBusy] = useState("");
  const [pay, setPay] = useState<ToPay | null>(null);
  useEffect(() => {
    if (data) setF(data.data);
  }, [data]);
  const dirty = !!f && !!data && JSON.stringify(f) !== JSON.stringify(data.data);
  useUnsavedWarning(dirty);
  if (!data || !f || data.year !== year) return <Loading />;
  const t = data.tax;
  const years = Array.from({ length: Number(data.now.slice(0, 4)) - Number(data.first) + 1 }, (_, i) => String(Number(data.now.slice(0, 4)) - i));
  const run = async (key: string, fn: () => Promise<unknown>) => {
    setBusy(key);
    try {
      await fn();
    } catch (e) {
      fb.error(e);
    } finally {
      setBusy("");
    }
  };
  const download = (kind: "xlsx" | "pdf" | "accounts" | "minutes") => run(kind, async () => saveFile((await api<{ file: FileData }>(`admin/accounting/liasse/${year}/${kind}`)).file));
  const save = () =>
    run("save", async () => {
      await api(`admin/accounting/liasse/${year}`, { method: "PUT", json: { data: f } });
      await reload();
      fb.success(tr("Informations enregistrées."));
    });
  const book = async () => {
    if (!(await fb.confirm({ title: tr("Comptabiliser l’impôt de {year} ?", { year }), text: tr("Une écriture de {v} est ajoutée au 31 décembre. Faites-le avant de clôturer décembre.", { v: money(t.due) }), confirmLabel: tr("Comptabiliser") }))) return;
    await run("tax", async () => {
      await api(`admin/accounting/liasse/${year}/tax`, { method: "POST", json: { due: t.due } });
      await reload();
      fb.success(tr("Impôt comptabilisé."));
    });
  };
  const allocate = (method: "POST" | "DELETE") =>
    run("allocate", async () => {
      await api(`admin/accounting/liasse/${year}/approval`, { method });
      await reload();
      if (method === "POST") fb.success(tr("Affectation comptabilisée."));
    });
  const unbook = () =>
    run("tax", async () => {
      await api(`admin/accounting/liasse/${year}/tax`, { method: "DELETE" });
      await reload();
    });

  return (
    <div>
      <PageHeader
        title={tr("Liasse fiscale et IS")}
        description={tr("Les tableaux du bilan à déposer sur SIMPL-IS avant le {date}.", { date: dateFr(`${Number(year) + 1}-03-31`) })}
        actions={
          <>
            <Button icon="download" loading={busy === "xlsx"} onClick={() => download("xlsx")}>
              Excel
            </Button>
            <Button icon="download" variant="primary" loading={busy === "pdf"} onClick={() => download("pdf")}>
              PDF
            </Button>
          </>
        }
      />
      <Toolbar>
        <Select value={year} onChange={(e) => setSp({ year: e.target.value }, { replace: true })} className="w-auto" aria-label={tr("Exercice")} disabled={dirty}>
          {years.map((y) => (
            <option key={y} value={y}>
              {tr("Exercice {year}", { year: y })}
            </option>
          ))}
        </Select>
        <Tabs
          value={tab}
          onChange={setTab}
          tabs={[
            { id: "tax", label: "Impôt" },
            { id: "tables", label: "Tableaux" },
            { id: "info", label: "À renseigner" },
            { id: "court", label: "Dépôt au tribunal" },
          ]}
        />
      </Toolbar>
      {!data.over && <Alert tone="blue" icon="clock" title="Exercice en cours">{tr("Chiffres provisoires au {date}, sans les amortissements de l’année.", { date: dateFr(data.to) })}</Alert>}
      {(!data.check.balanced || data.check.unplaced.length > 0) && (
        <Alert tone="red" title="Le bilan n’est pas équilibré">
          {data.check.unplaced.length ? tr("Comptes sans place dans la liasse : {list}", { list: data.check.unplaced.join(", ") }) : tr("Actif {a}, passif {b}", { a: money(data.check.assets), b: money(data.check.liabilities) })}
        </Alert>
      )}
      {data.hints.pending > 0 && <Alert tone="amber" title={trn(data.hints.pending, "{n} dépense attend encore un compte", "{n} dépenses attendent encore un compte")} />}

      {tab === "tax" && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card title="Résultat fiscal">
            <Row label={tr("Résultat net comptable")} value={money(t.result)} />
            <Row label={tr("Réintégrations et déductions")} value={money(round2(t.gross - t.result))} />
            {t.used > 0 && <Row label={tr("Déficits reportés utilisés")} value={`− ${money(t.used)}`} />}
            <Row strong label={tr("Résultat net fiscal")} value={money(t.fiscal)} />
            <Row label={tr("Impôt sur le résultat")} value={money(t.is)} />
            <Row label={tr("Cotisation minimale")} value={money(t.minimum)} />
            <Row strong label={tr("Impôt de l’année")} value={money(t.due)} />
            <div className="mt-4 flex flex-wrap gap-2">
              {!t.booked && data.over && t.due > 0 && !data.closed && (
                <Button variant="primary" icon="check" loading={busy === "tax"} onClick={book}>
                  {tr("Comptabiliser l’impôt")}
                </Button>
              )}
              {t.booked > 0 && !data.closed && (
                <Button variant="ghost" loading={busy === "tax"} onClick={unbook}>
                  {tr("Retirer l’écriture d’impôt")}
                </Button>
              )}
            </div>
            {t.booked > 0 && t.booked !== t.due && <p className="mt-3 text-sm text-brand-600">{tr("L’impôt comptabilisé est de {v} : retirez l’écriture, puis recommencez.", { v: money(t.booked) })}</p>}
          </Card>
          <Card title="Paiements de l’IS">
            <Row label={tr("Impôt de l’année")} value={money(t.due)} />
            <Row label={tr("Acomptes payés")} value={`− ${money(t.advances)}`} />
            <Row strong label={t.left < 0 ? tr("Trop versé") : tr("Reste à payer avant le {date}", { date: dateFr(`${Number(year) + 1}-03-31`) })} value={money(Math.abs(t.left))} />
            <Row label={tr("Chaque acompte de {year}", { year: Number(year) + 1 })} sub={tr("31 mars, 30 juin, 30 septembre, 31 décembre")} value={money(t.next_advance)} />
            <div className="my-4 flex flex-wrap gap-2">
              <Button icon="wallet" onClick={() => setPay({ kind: "is_advance", period: year, amount: 0, title: tr("Acompte d’IS {year}", { year }) })}>
                {tr("Payer un acompte")}
              </Button>
              {t.booked > 0 && t.left > 0 && (
                <Button icon="wallet" onClick={() => setPay({ kind: "is", period: year, amount: t.left, title: tr("Solde de l’IS {year}", { year }) })}>
                  {tr("Payer le solde")}
                </Button>
              )}
            </div>
            <PaymentList items={data.payments} label={(p) => tr(p.kind === "is" ? "Solde de l’IS {year}" : "Acompte d’IS {year}", { year: p.period })} onChange={reload} />
          </Card>
        </div>
      )}
      {tab === "tables" && <Tables data={data} />}
      {tab === "info" && <Info f={f} setF={setF} cash={data.hints.cash} />}
      {tab === "court" && <Court data={data} f={f} setF={setF} dirty={dirty} busy={busy} download={download} allocate={allocate} />}
      <PaymentModal
        target={pay}
        onClose={() => setPay(null)}
        onSaved={() => {
          setPay(null);
          void reload();
        }}
      />
      <SaveBar dirty={dirty} saving={busy === "save"} onSave={save} onReset={() => setF(data.data)} />
    </div>
  );
}

function Tables({ data }: { data: Data }) {
  const phone = usePhone();
  const [id, setId] = useState(data.tables[0].id);
  const [all, setAll] = useState(false);
  const t = data.tables.find((x) => x.id === id) || data.tables[0];
  const empty = (r: TableRow) => r.v.every((v) => !v);
  const rows = t.rows.filter((r) => all || !empty(r));
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-x-5 gap-y-3">
        <Select value={id} onChange={(e) => setId(e.target.value)} className="w-auto max-w-full max-sm:w-full" aria-label={tr("Tableau")}>
          {data.tables.map((x) => (
            <option key={x.id} value={x.id}>
              {x.no} · {x.title}
            </option>
          ))}
        </Select>
        <Toggle checked={all} onChange={setAll} label="Afficher les lignes à zéro" />
      </div>
      {!rows.length ? (
        <Empty icon="table" title={tr("Tableau vide")} text={tr("Rien à déclarer dans ce tableau pour l’instant.")} />
      ) : phone ? (
        <ul className="overflow-hidden rounded-2xl border border-fg/[0.07] bg-surface">
          {rows.map((r, i) => (
            <li key={i} className={cn("border-b border-fg/[0.06] px-4 py-3 text-sm last:border-0", r.k === "total" && "bg-fg/[0.03]")}>
              <p className={r.k ? "font-semibold" : "text-fg/80"}>{r.label}</p>
              {r.v.map(
                (v, c) =>
                  !!v && (
                    <p key={c} className="mt-1 flex justify-between gap-4 text-xs">
                      <span className="text-fg/45">{t.cols[c]}</span>
                      <span className="text-end font-medium tabular-nums">{amount(v)}</span>
                    </p>
                  ),
              )}
            </li>
          ))}
        </ul>
      ) : (
        <TableWrap minWidth={700}>
          <thead>
            <tr>
              <Th>{t.title}</Th>
              {t.cols.map((c) => (
                <Th key={c} align="right">
                  {c}
                </Th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i} className={cn(r.k === "total" && "bg-fg/[0.03]")}>
                <Td className={r.k ? "font-semibold" : "ps-8 text-fg/75"}>{r.label}</Td>
                {t.cols.map((_, c) => (
                  <Td key={c} align="right" className={cn("whitespace-nowrap tabular-nums", r.k && "font-semibold")}>
                    {amount(r.v[c] ?? null)}
                  </Td>
                ))}
              </tr>
            ))}
          </tbody>
        </TableWrap>
      )}
      <p className="mt-4 text-sm text-fg/50">{tr("Tableaux à remplir directement sur SIMPL-IS s’ils vous concernent : {list}.", { list: data.to_complete.join(", ") })}</p>
    </div>
  );
}

function Info({ f, setF, cash }: { f: YearData; setF: (f: YearData) => void; cash: number }) {
  const setAdj = (i: number, p: Partial<Adjustment>) => setF({ ...f, adjustments: f.adjustments.map((a, j) => (j === i ? { ...a, ...p } : a)) });
  const setPartner = (i: number, p: Partial<Partner>) => setF({ ...f, partners: f.partners.map((a, j) => (j === i ? { ...a, ...p } : a)) });
  return (
    <div className="max-w-4xl space-y-6">
      <Card title="Réintégrations et déductions" description="L’impôt comptabilisé et les pénalités (6583) sont déjà réintégrés.">
        {cash > 0 && <p className="mb-4 text-sm text-fg/60">{tr("À examiner : {v} de dépenses payées en espèces par montants de 5 000 MAD ou plus.", { v: money(cash) })}</p>}
        <div className="space-y-3">
          {f.adjustments.map((a, i) => (
            <div key={i} className="grid grid-cols-[minmax(0,1fr)_36px] gap-2 rounded-xl bg-fg/[0.03] p-2.5 sm:grid-cols-[minmax(0,1fr)_130px_150px_150px_36px] sm:bg-transparent sm:p-0">
              <Input value={a.label} onChange={(e) => setAdj(i, { label: e.target.value })} placeholder={tr("Libellé")} aria-label={tr("Libellé")} />
              <Amount value={a.amount} onChange={(v) => setAdj(i, { amount: v })} label={tr("Montant")} className="max-sm:order-1 max-sm:col-span-2" />
              <Select value={a.side} onChange={(e) => setAdj(i, { side: e.target.value as Adjustment["side"] })} className="max-sm:order-1 max-sm:col-span-2" aria-label={tr("Sens")}>
                <option value="add">{tr("Réintégration")}</option>
                <option value="less">{tr("Déduction")}</option>
              </Select>
              <Select value={a.current ? "1" : "0"} onChange={(e) => setAdj(i, { current: e.target.value === "1" })} className="max-sm:order-1 max-sm:col-span-2" aria-label={tr("Nature")}>
                <option value="1">{tr("Courante")}</option>
                <option value="0">{tr("Non courante")}</option>
              </Select>
              <IconButton icon="x" label={tr("Retirer la ligne")} onClick={() => setF({ ...f, adjustments: f.adjustments.filter((_, j) => j !== i) })} />
            </div>
          ))}
          <Button size="sm" icon="plus" onClick={() => setF({ ...f, adjustments: [...f.adjustments, { label: "", amount: 0, side: "add", current: true }] })}>
            {tr("Ajouter une ligne")}
          </Button>
        </div>
      </Card>
      <Card title="Autres informations">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={tr("Déficits des années précédentes (MAD)")} hint={tr("Reportables quatre ans.")}>
            <Amount value={f.deficits} onChange={(deficits) => setF({ ...f, deficits })} label={tr("Déficits des années précédentes (MAD)")} />
          </Field>
          <Field label={tr("Bénéfices distribués dans l’année (MAD)")}>
            <Amount value={f.dividends} onChange={(dividends) => setF({ ...f, dividends })} label={tr("Bénéfices distribués dans l’année (MAD)")} />
          </Field>
          <div className="sm:col-span-2">
            <Toggle checked={f.no_minimum} onChange={(no_minimum) => setF({ ...f, no_minimum })} label="Pas de cotisation minimale" hint={tr("Pendant les 36 premiers mois d’activité.")} />
          </div>
        </div>
      </Card>
      <Card title="Associés" description="Pour le tableau de répartition du capital.">
        <div className="space-y-3">
          {f.partners.map((p, i) => (
            <div key={i} className="grid grid-cols-[minmax(0,1fr)_36px] gap-2 rounded-xl bg-fg/[0.03] p-2.5 sm:grid-cols-[minmax(0,1fr)_140px_120px_120px_36px] sm:items-end sm:bg-transparent sm:p-0">
              <Input value={p.name} onChange={(e) => setPartner(i, { name: e.target.value })} placeholder={tr("Nom")} aria-label={tr("Nom")} />
              <Input value={p.id_number} onChange={(e) => setPartner(i, { id_number: e.target.value })} placeholder={tr("CIN ou IF")} aria-label={tr("CIN ou IF")} className="max-sm:order-1 max-sm:col-span-2" />
              <Field label={tr("Nombre de parts")} className="max-sm:order-1 max-sm:col-span-2">
                <Amount value={p.shares} onChange={(shares) => setPartner(i, { shares })} label={tr("Nombre de parts")} />
              </Field>
              <Field label={tr("Valeur d’une part")} className="max-sm:order-1 max-sm:col-span-2">
                <Amount value={p.nominal} onChange={(nominal) => setPartner(i, { nominal })} label={tr("Valeur d’une part")} />
              </Field>
              <IconButton icon="x" label={tr("Retirer la ligne")} onClick={() => setF({ ...f, partners: f.partners.filter((_, j) => j !== i) })} />
            </div>
          ))}
          <Button size="sm" icon="plus" onClick={() => setF({ ...f, partners: [...f.partners, { name: "", id_number: "", shares: 0, nominal: 100 }] })}>
            {tr("Ajouter un associé")}
          </Button>
        </div>
      </Card>
    </div>
  );
}

/** Approval of the accounts by the partners, then the two files to leave at the commercial court. */
function Court({ data, f, setF, dirty, busy, download, allocate }: { data: Data; f: YearData; setF: (f: YearData) => void; dirty: boolean; busy: string; download: (k: "accounts" | "minutes") => void; allocate: (m: "POST" | "DELETE") => void }) {
  const m = f.meeting;
  const a = data.approval;
  const set = (p: Partial<Meeting>) => setF({ ...f, meeting: { ...m, ...p } });
  // Same rule as on the server (allocation in accounting-filing.js), so the figures follow what is typed.
  const profit = Math.max(0, a.available);
  const reserve = Math.min(profit, m.reserve ?? a.legal);
  const dividends = Math.min(round2(profit - reserve), m.dividends);
  const next = Number(data.year) + 1;
  return (
    <div className="grid items-start gap-6 lg:grid-cols-2">
      <Card title="Approbation des comptes" description={tr("Au plus tard le {date}, par les associés ou l’associé unique.", { date: dateFr(`${next}-06-30`) })}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={tr("Date d’approbation")}>
            <Input type="date" min={`${next}-01-01`} value={m.date} onChange={(e) => set({ date: e.target.value })} />
          </Field>
          {f.partners.length !== 1 && (
            <Field label={tr("Heure")}>
              <Input type="time" value={m.time} onChange={(e) => set({ time: e.target.value })} />
            </Field>
          )}
          {f.partners.length !== 1 && (
            <Field label={tr("Président de séance")}>
              <Input value={m.chair} onChange={(e) => set({ chair: e.target.value })} />
            </Field>
          )}
          <Field label={tr("Réserve légale (MAD)")} hint={a.capital > 0 ? tr("Calculée : {v}", { v: money(a.legal) }) : tr("Le capital social (1111) manque dans les soldes de départ.")}>
            <Amount value={m.reserve ?? a.legal} onChange={(v) => set({ reserve: v === a.legal ? null : v })} label={tr("Réserve légale (MAD)")} />
          </Field>
          <Field label={tr("Dividendes (MAD)")} hint={tr("La retenue à la source se déclare à part.")}>
            <Amount value={m.dividends} onChange={(v) => set({ dividends: v })} label={tr("Dividendes (MAD)")} />
          </Field>
        </div>
        {!f.partners.length && <p className="mt-4 text-sm text-fg/60">{tr("Ajoutez les associés dans « À renseigner » pour compléter le procès-verbal.")}</p>}
        <div className="mt-4">
          <Row label={tr("Résultat net comptable")} value={money(a.result)} />
          <Row label={tr("Report à nouveau antérieur")} value={money(a.carried)} />
          <Row label={tr("Réserve légale")} value={`− ${money(reserve)}`} />
          <Row label={tr("Dividendes")} value={`− ${money(dividends)}`} />
          <Row strong label={tr("Nouveau report à nouveau")} value={money(round2(a.available - reserve - dividends))} />
        </div>
        {data.over && (
          <div className="mt-4">
            {data.allocated ? (
              <Button variant="ghost" loading={busy === "allocate"} onClick={() => allocate("DELETE")}>
                {tr("Retirer l’écriture d’affectation")}
              </Button>
            ) : (
              <Button icon="check" loading={busy === "allocate"} disabled={dirty || !m.date || !(reserve + dividends)} onClick={() => allocate("POST")}>
                {tr("Comptabiliser l’affectation")}
              </Button>
            )}
          </div>
        )}
      </Card>
      <Card title="Fichiers à déposer" description="Au greffe du tribunal de commerce, dans les 30 jours après l’approbation.">
        <ul className="space-y-4 text-sm">
          <li className="flex flex-wrap items-center justify-between gap-3">
            <span className="min-w-0 flex-1 basis-44">
              <span className="block font-medium">{tr("États de synthèse")}</span>
              <span className="block text-xs text-fg/45">{tr("Bilan, CPC et ESG")}</span>
            </span>
            <Button icon="download" loading={busy === "accounts"} onClick={() => download("accounts")}>
              PDF
            </Button>
          </li>
          <li className="flex flex-wrap items-center justify-between gap-3">
            <span className="min-w-0 flex-1 basis-44">
              <span className="block font-medium">{tr(f.partners.length === 1 ? "Décision de l’associé unique" : "Procès-verbal de l’assemblée")}</span>
              <span className="block text-xs text-fg/45">{data.over ? tr("À compléter et à signer") : tr("Disponible quand l’exercice est terminé")}</span>
            </span>
            <Button icon="download" loading={busy === "minutes"} disabled={dirty || !data.over} onClick={() => download("minutes")}>
              Word
            </Button>
          </li>
        </ul>
      </Card>
    </div>
  );
}

/** Keeps what is being typed ("12,") while the page holds a number. */
function Amount({ value, onChange, label, className }: { value: number; onChange: (v: number) => void; label: string; className?: string }) {
  const [s, setS] = useState(value ? String(value) : "");
  useEffect(() => {
    setS((cur) => (toNumber(cur) === value ? cur : value ? String(value) : ""));
  }, [value]);
  return (
    <Input
      inputMode="decimal"
      dir="ltr"
      value={s}
      className={className}
      placeholder="0"
      aria-label={label}
      onChange={(e) => {
        setS(e.target.value);
        onChange(Math.max(0, toNumber(e.target.value)));
      }}
    />
  );
}
