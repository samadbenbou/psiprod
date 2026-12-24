/** Salaires et CNSS: the month's payslips with their CNSS and income tax, then the yearly statement (9421). */
import { useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { api } from "../../lib/api";
import { dateFr, money, round2, today } from "../biz/calc";
import { Alert, Pill, TableWrap, Tabs, Td, Th, Toolbar } from "../biz/components";
import { defaultPayslip, employeeFromStaff, signatoryOf } from "../hr/defaults";
import { computePayslip, periodEnd } from "../hr/payroll";
import { useHrContext } from "../hr/store";
import type { Ytd } from "../hr/types";
import { tr, trn } from "../i18n";
import { Button, Card, Empty, Input, Loading, Modal, PageHeader, Select, useFeedback, useLoad } from "../ui";
import { PaymentList, PaymentModal, saveFile, type FileData, type StatePayment, type ToPay } from "./filing";
import { Row, periodLabel, usePhone } from "./shared";

type Slip = { id: number; number: string; name: string; cnss_number: string; days: number; gross: number; sbi: number; cnss: number; amo: number; ir: number; net: number; employer: number };
type Month = {
  month: string; slips: Slip[]; missing: { id: number; name: string }[]; booked: boolean; category: string; company_cnss: string; totals: Record<string, number>;
  cnss: { due: number; deadline: string }; ir: { due: number; deadline: string }; payments: StatePayment[];
};
type YearStaff = { name: string; cin: string; cnss_number: string; months: number; days: number; gross: number; sbi: number; fp: number; contributions: number; sni: number; ir: number };
type Year = { year: string; staff: YearStaff[]; months: { month: string; count: number; ir: number; paid: number }[]; totals: Record<string, number>; deadline: string };

export default function PayrollPage() {
  const [sp, setSp] = useSearchParams();
  const now = today();
  const month = /^20\d{2}-(0[1-9]|1[0-2])$/.test(sp.get("month") || "") ? (sp.get("month") as string) : now.slice(0, 7);
  const year = sp.get("year") || "";
  const tab = year ? "year" : "month";
  return (
    <div>
      <PageHeader title={tr("Salaires et CNSS")} description={tr("Bulletins du mois, CNSS et impôt sur les salaires à déclarer et à payer.")} />
      <Toolbar>
        <Tabs
          value={tab}
          onChange={(v) => setSp(v === "year" ? { year: month.slice(0, 4) } : {}, { replace: true })}
          tabs={[
            { id: "month", label: "Mois" },
            { id: "year", label: "État annuel 9421" },
          ]}
        />
        {tab === "month" ? (
          <Input type="month" value={month} max={now.slice(0, 7)} onChange={(e) => e.target.value && setSp({ month: e.target.value }, { replace: true })} className="w-auto" aria-label={tr("Mois")} />
        ) : (
          <Select value={year} onChange={(e) => setSp({ year: e.target.value }, { replace: true })} className="w-auto" aria-label={tr("Année")}>
            {Array.from({ length: 4 }, (_, i) => String(Number(now.slice(0, 4)) - i)).map((y) => (
              <option key={y}>{y}</option>
            ))}
          </Select>
        )}
      </Toolbar>
      {tab === "month" ? <MonthView month={month} /> : <YearView year={year} />}
    </div>
  );
}

function MonthView({ month }: { month: string }) {
  const fb = useFeedback();
  const nav = useNavigate();
  const phone = usePhone();
  const { ctx } = useHrContext();
  const { data, reload } = useLoad<Month>(`admin/accounting/payroll/${month}`);
  const [busy, setBusy] = useState("");
  const [pay, setPay] = useState<ToPay | null>(null);
  const [cnss, setCnss] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  if (!data || data.month !== month) return <Loading />;
  const name = periodLabel(month);
  const paid = (kind: string) => round2(data.payments.filter((p) => p.kind === kind).reduce((a, p) => a + p.amount, 0));

  /** Payslips with a full month of work, from the staff files; each one stays editable. */
  const createMissing = async () => {
    if (!ctx) return;
    if (!(await fb.confirm({ title: trn(data.missing.length, "Créer {n} bulletin ?", "Créer {n} bulletins ?"), text: tr("Mois complet, sans prime ni absence. Vous pourrez modifier chaque bulletin ensuite."), confirmLabel: tr("Créer") }))) return;
    setBusy("create");
    try {
      for (const m of data.missing) {
        const staff = ctx.staff.find((s) => s.id === m.id);
        if (!staff) continue;
        const employee = employeeFromStaff(staff);
        const payslip = defaultPayslip(employee, ctx, month);
        const ytd = await api<Ytd>(`admin/biz/hr-documents/ytd?staff_id=${m.id}&period=${month}`);
        const end = periodEnd(month);
        await api("admin/biz/hr-documents", {
          method: "POST",
          json: {
            type: "payslip", staff_id: m.id, lang: "fr", date: end > today() ? today() : end, period: month,
            data: { employee, fields: {}, payslip, result: computePayslip(payslip, ctx.settings.payroll), ytd, signatory: signatoryOf(ctx, "fr"), place: ctx.settings.place.fr || ctx.biz.company.city || "" },
          },
        });
      }
      fb.success(tr("Bulletins créés."));
    } catch (e) {
      fb.error(e);
    } finally {
      await reload();
      setBusy("");
    }
  };
  const makeBds = async (f: File | undefined) => {
    if (!f) return;
    setBusy("bds");
    try {
      const text = new TextDecoder("windows-1252").decode(await f.arrayBuffer());
      const r = await api<{ file: FileData; entrants: number; leavers: string[]; declared: number }>(`admin/accounting/payroll/${month}/bds`, { method: "POST", json: { file: text } });
      saveFile(r.file);
      setCnss(false);
      if (r.leavers.length) await fb.confirm({ title: tr("Fichier créé"), text: tr("Déclarés comme sortis, car sans bulletin ce mois-ci : {list}. Corrigez sur Damancom si c’est une erreur.", { list: r.leavers.join(", ") }), confirmLabel: tr("Compris") });
      else fb.success(tr("Fichier créé"));
    } catch (e) {
      fb.error(e);
    } finally {
      setBusy("");
      if (picker.current) picker.current.value = "";
    }
  };
  const due = (kind: "cnss" | "ir", d: { due: number; deadline: string }) => {
    const left = round2(d.due - paid(kind));
    return (
      <>
        <Row strong label={tr("À payer avant le {date}", { date: dateFr(d.deadline) })} value={money(d.due)} />
        <div className="mb-2 mt-3 flex flex-wrap items-center gap-2">
          {kind === "cnss" && (
            <Button icon="download" disabled={!data.slips.length} onClick={() => setCnss(true)}>
              {tr("Fichier Damancom")}
            </Button>
          )}
          {d.due > 0 && left <= 0 ? (
            <Pill tone="green">Payé</Pill>
          ) : (
            d.due > 0 &&
            data.booked && (
              <Button icon="wallet" onClick={() => setPay({ kind, period: month, amount: left, title: kind === "cnss" ? tr("CNSS {period}", { period: name }) : tr("IR sur salaires {period}", { period: name }) })}>
                {tr("Enregistrer le paiement")}
              </Button>
            )
          )}
        </div>
        <PaymentList items={data.payments.filter((p) => p.kind === kind)} label={() => tr("Paiement")} onChange={reload} />
      </>
    );
  };

  return (
    <>
      {!data.booked && (
        <Alert
          tone="amber"
          title="Les bulletins ne sont pas encore comptabilisés"
          action={
            <Button size="sm" onClick={() => nav("/admin/accounting/settings")}>
              {tr("Réglages")}
            </Button>
          }
        >
          {tr("Activez « Comptabiliser les bulletins de paie » pour enregistrer les paiements CNSS et IR.")}
        </Alert>
      )}
      {data.missing.length > 0 && (
        <Alert
          tone="blue"
          icon="users"
          title={trn(data.missing.length, "{n} salarié sans bulletin", "{n} salariés sans bulletin")}
          action={
            <Button size="sm" variant="primary" loading={busy === "create"} disabled={!ctx} onClick={createMissing}>
              {tr("Créer les bulletins")}
            </Button>
          }
        >
          {data.missing.map((m) => m.name).join(", ")}
        </Alert>
      )}
      {!data.slips.length ? (
        <Empty icon="idcard" title={tr("Aucun bulletin pour {period}", { period: name })} text={tr("Indiquez le salaire de base dans la fiche du personnel pour créer les bulletins d’ici.")} />
      ) : (
        <>
          <div className="mb-6 grid gap-6 lg:grid-cols-2">
            <Card title="CNSS et AMO">
              <Row label={tr("Part des salariés")} value={money(data.totals.cnss + data.totals.amo)} />
              <Row label={tr("Part de l’entreprise")} sub={tr("CNSS, allocations familiales, AMO, formation professionnelle")} value={money(data.totals.employer)} />
              {due("cnss", data.cnss)}
            </Card>
            <Card title="Impôt sur les salaires (IR)">
              <Row label={tr("Salaires bruts imposables")} value={money(data.totals.sbi)} />
              <Row label={tr("Nets à payer aux salariés")} value={money(data.totals.net)} />
              {due("ir", data.ir)}
            </Card>
          </div>
          {phone ? (
            <ul className="overflow-hidden rounded-2xl border border-fg/[0.07] bg-surface">
              {data.slips.map((s) => (
                <li key={s.id} className="border-b border-fg/[0.06] last:border-0">
                  <button type="button" onClick={() => nav(`/admin/hr-documents/${s.id}`)} className="block w-full px-4 py-3 text-start text-sm">
                    <span className="flex justify-between gap-3 font-medium">
                      <span className="min-w-0">{s.name}</span>
                      <span className="shrink-0 tabular-nums">{money(s.net)}</span>
                    </span>
                    <span className="mt-0.5 flex flex-wrap justify-between gap-x-3 text-xs text-fg/45">
                      <span>{s.cnss_number ? `CNSS ${s.cnss_number}` : tr("N° CNSS manquant")}</span>
                      <span>
                        {tr("Brut {v}", { v: money(s.gross) })} · IR {money(s.ir)}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <TableWrap minWidth={760}>
              <thead>
                <tr>
                  <Th>Salarié</Th>
                  <Th align="right">Jours</Th>
                  <Th align="right">Brut</Th>
                  <Th align="right">CNSS et AMO</Th>
                  <Th align="right">IR</Th>
                  <Th align="right">Net à payer</Th>
                  <Th align="right">Charges patronales</Th>
                </tr>
              </thead>
              <tbody>
                {data.slips.map((s) => (
                  <tr key={s.id}>
                    <Td>
                      <button type="button" onClick={() => nav(`/admin/hr-documents/${s.id}`)} className="text-start font-medium hover:text-brand-600">
                        {s.name}
                      </button>
                      <span className="block text-xs text-fg/45">{s.cnss_number ? `CNSS ${s.cnss_number}` : tr("N° CNSS manquant")}</span>
                    </Td>
                    <Td align="right">{s.days}</Td>
                    {[s.gross, s.cnss + s.amo, s.ir].map((v, i) => (
                      <Td key={i} align="right" className="whitespace-nowrap">{money(v)}</Td>
                    ))}
                    <Td align="right" className="whitespace-nowrap font-semibold">{money(s.net)}</Td>
                    <Td align="right" className="whitespace-nowrap text-fg/60">{money(s.employer)}</Td>
                  </tr>
                ))}
              </tbody>
            </TableWrap>
          )}
        </>
      )}
      <Modal
        open={cnss}
        onClose={() => setCnss(false)}
        title={tr("Fichier Damancom")}
        footer={
          <Button variant="primary" icon="upload" loading={busy === "bds"} onClick={() => picker.current?.click()}>
            {tr("Choisir le fichier préétabli")}
          </Button>
        }
      >
        <ol className="list-decimal space-y-2 ps-5 text-sm text-fg/75">
          <li>{tr("Sur damancom.ma, téléchargez le fichier préétabli de {period}.", { period: name })}</li>
          <li>{tr("Choisissez-le ici : les jours et les salaires des bulletins y sont ajoutés.")}</li>
          <li>{tr("Envoyez le nouveau fichier sur damancom.ma et vérifiez les totaux avant de valider.")}</li>
        </ol>
        <input ref={picker} type="file" accept=".txt,text/plain" className="hidden" onChange={(e) => makeBds(e.target.files?.[0])} />
      </Modal>
      <PaymentModal
        target={pay}
        onClose={() => setPay(null)}
        onSaved={() => {
          setPay(null);
          void reload();
        }}
      />
    </>
  );
}

function YearView({ year }: { year: string }) {
  const fb = useFeedback();
  const phone = usePhone();
  const { data } = useLoad<Year>(`admin/accounting/payroll/${year}`);
  const [busy, setBusy] = useState(false);
  if (!data || data.year !== year) return <Loading />;
  if (!data.staff.length) return <Empty icon="idcard" title={tr("Aucun bulletin en {year}", { year })} />;
  const download = async () => {
    setBusy(true);
    try {
      saveFile((await api<{ file: FileData }>(`admin/accounting/payroll/${year}/xlsx`)).file);
    } catch (e) {
      fb.error(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="min-w-0 flex-1 basis-60 text-sm text-fg/60">{tr("À saisir sur SIMPL-IR au plus tard le {date}.", { date: dateFr(data.deadline) })}</p>
        <Button variant="primary" icon="download" loading={busy} onClick={download}>
          {tr("État 9421 (Excel)")}
        </Button>
      </div>
      {phone ? (
        <ul className="overflow-hidden rounded-2xl border border-fg/[0.07] bg-surface">
          {data.staff.map((s) => (
            <li key={`${s.name}${s.cin}`} className="border-b border-fg/[0.06] px-4 py-3 last:border-0">
              <p className="text-sm font-medium">{s.name}</p>
              <p className="text-xs text-fg/45">{[s.cin ? `CIN ${s.cin}` : tr("CIN manquante"), trn(s.months, "{n} mois payé", "{n} mois payés")].join(" · ")}</p>
              <Row label={tr("Brut imposable")} value={money(s.sbi)} />
              <Row label={tr("Net imposable")} value={money(s.sni)} />
              <Row label={tr("IR prélevé")} value={money(s.ir)} />
            </li>
          ))}
        </ul>
      ) : (
        <TableWrap minWidth={820}>
          <thead>
            <tr>
              <Th>Salarié</Th>
              <Th align="right">Mois</Th>
              <Th align="right">Brut imposable</Th>
              <Th align="right">Frais professionnels</Th>
              <Th align="right">Cotisations</Th>
              <Th align="right">Net imposable</Th>
              <Th align="right">IR prélevé</Th>
            </tr>
          </thead>
          <tbody>
            {data.staff.map((s) => (
              <tr key={`${s.name}${s.cin}`}>
                <Td>
                  <span className="font-medium">{s.name}</span>
                  <span className="block text-xs text-fg/45">{s.cin ? `CIN ${s.cin}` : tr("CIN manquante")}</span>
                </Td>
                <Td align="right">{s.months}</Td>
                {[s.sbi, s.fp, s.contributions, s.sni].map((v, i) => (
                  <Td key={i} align="right" className="whitespace-nowrap">{money(v)}</Td>
                ))}
                <Td align="right" className="whitespace-nowrap font-semibold">{money(s.ir)}</Td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
      )}
      <Card title="Versements de l’IR" className="mt-6 max-w-2xl">
        {data.months
          .filter((m) => m.count > 0)
          .map((m) => (
            <Row key={m.month} label={periodLabel(m.month)} sub={m.paid >= m.ir ? tr("Payé") : tr("Payé : {a} sur {b}", { a: money(m.paid), b: money(m.ir) })} value={money(m.ir)} tone={m.paid >= m.ir ? "green" : undefined} />
          ))}
      </Card>
    </>
  );
}
