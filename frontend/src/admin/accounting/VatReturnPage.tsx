/** One VAT return: the amounts to copy into SIMPL-TVA, and the payments behind them. */
import { useState } from "react";
import { useNavigate, useParams } from "react-router";
import { api } from "../../lib/api";
import { METHODS, dateFr, downloadCsv, money, pct, round2, today } from "../biz/calc";
import { Alert, Pill, TableWrap, Tabs, Td, Th } from "../biz/components";
import { tr } from "../i18n";
import { Button, Card, Empty, Field, Input, Loading, Modal, PageHeader, useFeedback, useLoad } from "../ui";
import { saveFile, type FileData } from "./filing";
import { Row, periodLabel, usePhone } from "./shared";

type Line = { key: string; date: string; side: "collected" | "deductible"; rate: number; base: number; vat: number; fixed: boolean; ref: string; label: string; party_name: string; ice: string; if_number: string; invoice_date: string; method: string; late?: boolean };
type Data = {
  item: { period: string; from: string; to: string; deadline: string; lines: Line[]; rates: { rate: number; base: number; vat: number }[]; collected: number; deductible_fixed: number; deductible_costs: number; credit_before: number; due: number; credit: number };
  declared: boolean; declared_at: string | null; paid: boolean; can_declare: boolean; can_cancel: boolean; first_pending: string | null; over: boolean; company: { name: string; ice: string; if_number: string };
};

type Issue = { kind: "no_company_if" | "no_supplier_id" | "bad_ice" | "negative"; ref?: string; party?: string };
type Statement = { count: number; issues: Issue[]; blocked: boolean; file: FileData | null };
const ISSUES: Record<Issue["kind"], string> = {
  no_company_if: "L’identifiant fiscal de l’entreprise manque dans Paramètres & Modèles.",
  no_supplier_id: "Ni IF ni ICE pour ce fournisseur",
  bad_ice: "L’ICE du fournisseur n’a pas 15 chiffres",
  negative: "Montant négatif : à régulariser à la main sur le site",
};

export default function VatReturnPage() {
  const { period = "" } = useParams();
  const fb = useFeedback();
  const nav = useNavigate();
  const phone = usePhone();
  const { data, reload } = useLoad<Data>(`admin/accounting/vat/${period}`);
  const [tab, setTab] = useState<"collected" | "deductible">("collected");
  const [busy, setBusy] = useState(false);
  const [pay, setPay] = useState<string | null>(null);
  const [statement, setStatement] = useState<Statement | null>(null);
  if (!data) return <Loading />;
  const v = data.item;
  const name = periodLabel(v.period);
  const lines = v.lines.filter((l) => l.side === tab);

  const run = async (path: string, method: string, json: unknown, done: string) => {
    setBusy(true);
    try {
      await api(`admin/accounting/vat/${v.period}${path}`, { method, ...(json ? { json } : {}) });
      fb.success(tr(done));
      setPay(null);
      await reload();
    } catch (e) {
      fb.error(e);
      await reload();
    } finally {
      setBusy(false);
    }
  };
  const declare = async () => {
    const ok = await fb.confirm({ title: tr("Marquer la TVA de {period} comme déclarée ?", { period: name }), text: tr("Faites d’abord la déclaration sur SIMPL-TVA. Les montants seront figés ici ; une facture modifiée ensuite passera dans la prochaine déclaration."), confirmLabel: tr("Marquer comme déclarée") });
    if (ok) await run("/declare", "POST", { due: v.due, credit: v.credit }, "Déclaration enregistrée.");
  };
  const cancel = async () => {
    if (await fb.confirm({ title: tr("Annuler cette déclaration ?"), text: tr("Elle est seulement retirée d’ici, pas de SIMPL-TVA."), confirmLabel: tr("Annuler la déclaration"), danger: true })) await run("", "DELETE", null, "Déclaration annulée.");
  };
  const simpl = async () => {
    setBusy(true);
    try {
      const r = await api<Statement>(`admin/accounting/vat/${v.period}/file`);
      if (r.issues.length) setStatement(r);
      else if (r.file) saveFile(r.file);
    } catch (e) {
      fb.error(e);
    } finally {
      setBusy(false);
    }
  };
  const exportCsv = () =>
    tab === "deductible"
      ? downloadCsv(`tva-deductions-${v.period}.csv`, ["N°", "Facture", "Désignation", "HT", "TVA", "TTC", "IF fournisseur", "Fournisseur", "ICE fournisseur", "Taux", "Mode de paiement", "Date de paiement", "Date de facture", "Immobilisation"], lines.map((l, i) => [i + 1, l.ref, l.label, l.base, l.vat, round2(l.base + l.vat), l.if_number, l.party_name, l.ice, l.rate, METHODS[l.method] || "", l.date, l.invoice_date, l.fixed ? "Oui" : ""]))
      : downloadCsv(`tva-encaissements-${v.period}.csv`, ["N°", "Facture", "Client", "ICE client", "HT", "TVA", "TTC", "Taux", "Date", "Date de facture"], lines.map((l, i) => [i + 1, l.ref, l.party_name, l.ice, l.base, l.vat, round2(l.base + l.vat), l.rate, l.date, l.invoice_date]));

  return (
    <div>
      <PageHeader
        back="/admin/accounting/vat"
        title={tr("TVA {period}", { period: name })}
        description={tr("Du {from} au {to}. À déclarer et payer avant le {date}.", { from: dateFr(v.from), to: dateFr(v.to), date: dateFr(v.deadline) })}
        actions={
          data.declared ? (
            <>
              {data.can_cancel && (
                <Button variant="ghost" onClick={cancel} disabled={busy}>
                  {tr("Annuler la déclaration")}
                </Button>
              )}
              {v.due > 0 && !data.paid && (
                <Button variant="primary" icon="wallet" onClick={() => setPay(today())}>
                  {tr("Enregistrer le paiement")}
                </Button>
              )}
            </>
          ) : (
            data.can_declare && (
              <Button variant="primary" icon="check" loading={busy} onClick={declare}>
                {tr("Marquer comme déclarée")}
              </Button>
            )
          )
        }
      />
      {data.declared && (
        <Alert tone="green" icon="check" title={data.paid ? "Déclarée et payée" : "Déclarée"}>
          {tr("Enregistrée le {date}. Les montants sont figés.", { date: dateFr(data.declared_at) })}
        </Alert>
      )}
      {!data.declared && !data.over && <Alert tone="blue" icon="clock" title="Période en cours">{tr("Les montants changent encore à chaque paiement.")}</Alert>}
      {!data.declared && data.over && !data.can_declare && data.first_pending && (
        <Alert
          tone="amber"
          title={tr("Déclarez d’abord {period}", { period: periodLabel(data.first_pending) })}
          action={
            <Button size="sm" onClick={() => nav(`/admin/accounting/vat/${data.first_pending}`)}>
              {tr("Ouvrir")}
            </Button>
          }
        />
      )}
      <div className="mb-6 grid gap-6 lg:grid-cols-2">
        <Card title="TVA facturée">
          {!v.rates.length && <p className="py-2 text-sm text-fg/45">{tr("Aucun encaissement sur la période.")}</p>}
          {v.rates.map((r) => (
            <Row key={r.rate} label={r.rate ? tr("Taux {rate}", { rate: pct(r.rate) }) : tr("Sans TVA ou exonéré")} sub={tr("Base HT {v}", { v: money(r.base) })} value={money(r.vat)} />
          ))}
          <Row strong label={tr("Total")} value={money(v.collected)} />
        </Card>
        <Card title="TVA à payer">
          <Row label={tr("TVA facturée")} value={money(v.collected)} />
          <Row label={tr("TVA déductible sur les charges")} value={`− ${money(v.deductible_costs)}`} />
          <Row label={tr("TVA déductible sur les immobilisations")} value={`− ${money(v.deductible_fixed)}`} />
          {v.credit_before > 0 && <Row label={tr("Crédit de la période précédente")} value={`− ${money(v.credit_before)}`} />}
          <Row strong label={v.credit > 0 ? tr("Crédit à reporter") : tr("À payer")} value={money(v.credit > 0 ? v.credit : v.due)} tone={v.due > 0 ? "red" : "green"} />
        </Card>
      </div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Tabs
          value={tab}
          onChange={setTab}
          tabs={[
            { id: "collected", label: "Encaissements", count: v.lines.filter((l) => l.side === "collected").length },
            { id: "deductible", label: "Déductions", count: v.lines.filter((l) => l.side === "deductible").length },
          ]}
        />
        <div className="flex flex-wrap gap-2">
          <Button icon="download" disabled={!lines.length} onClick={exportCsv}>
            {tr("Export CSV")}
          </Button>
          <Button icon="download" variant="primary" loading={busy} disabled={!v.lines.some((l) => l.side === "deductible")} onClick={simpl}>
            {tr("Relevé pour SIMPL-TVA")}
          </Button>
        </div>
      </div>
      {!lines.length ? (
        <Empty icon="percent" title={tr("Rien sur cette période")} />
      ) : phone ? (
        <ul className="overflow-hidden rounded-2xl border border-fg/[0.07] bg-surface">
          {lines.map((l) => (
            <li key={`${l.key}${l.vat}`} className="border-b border-fg/[0.06] px-4 py-3 text-sm last:border-0">
              <div className="flex items-start justify-between gap-3">
                <span className="min-w-0 font-medium">{l.party_name || l.label}</span>
                <span className="shrink-0 font-semibold tabular-nums">{money(l.vat)}</span>
              </div>
              <p className="mt-0.5 flex flex-wrap justify-between gap-x-3 text-xs text-fg/45">
                <span className="break-all">
                  {dateFr(l.date)} · {l.ref}
                </span>
                <span>
                  {tr("Base HT {v}", { v: money(l.base) })} · {pct(l.rate)}
                </span>
              </p>
              {l.late && <Pill tone="violet" className="mt-1.5">Changement après déclaration</Pill>}
            </li>
          ))}
        </ul>
      ) : (
        <TableWrap minWidth={760}>
          <thead>
            <tr>
              <Th>Payé le</Th>
              <Th>Pièce</Th>
              <Th>{tab === "deductible" ? "Fournisseur" : "Client"}</Th>
              <Th align="right">Base HT</Th>
              <Th align="right">Taux</Th>
              <Th align="right">TVA</Th>
            </tr>
          </thead>
          <tbody>
            {lines.map((l) => (
              <tr key={`${l.key}${l.vat}`}>
                <Td className="whitespace-nowrap text-fg/70">{dateFr(l.date)}</Td>
                <Td>
                  <span className="font-medium">{l.ref}</span>
                  <span className="block text-xs text-fg/45">{l.label}</span>
                  {l.late && <Pill tone="violet" className="mt-1">Changement après déclaration</Pill>}
                </Td>
                <Td>
                  {l.party_name || "—"}
                  {tab === "deductible" && <span className="block text-xs text-fg/45">{l.ice ? `ICE ${l.ice}` : tr("ICE manquant")}</span>}
                </Td>
                <Td align="right" className="whitespace-nowrap">{money(l.base)}</Td>
                <Td align="right" className="whitespace-nowrap">{pct(l.rate)}</Td>
                <Td align="right" className="whitespace-nowrap font-semibold">{money(l.vat)}</Td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
      )}
      <Modal
        open={!!statement}
        onClose={() => setStatement(null)}
        title={tr(statement?.blocked ? "À corriger avant l’envoi" : "À vérifier avant l’envoi")}
        footer={
          statement?.file && (
            <Button
              variant="primary"
              icon="download"
              onClick={() => {
                if (statement.file) saveFile(statement.file);
                setStatement(null);
              }}
            >
              {tr("Télécharger quand même")}
            </Button>
          )
        }
      >
        <ul className="divide-y divide-fg/[0.06] text-sm">
          {statement?.issues.map((x, i) => (
            <li key={i} className="py-2.5">
              <span className="block font-medium">{tr(ISSUES[x.kind])}</span>
              {(x.party || x.ref) && <span className="block text-xs text-fg/45">{[x.party, x.ref].filter(Boolean).join(" · ")}</span>}
            </li>
          ))}
        </ul>
      </Modal>
      <Modal
        open={pay !== null}
        onClose={() => setPay(null)}
        size="sm"
        title={tr("Enregistrer le paiement")}
        footer={
          <Button variant="primary" icon="check" loading={busy} onClick={() => run("/pay", "POST", { date: pay }, "Paiement enregistré.")}>
            {tr("Enregistrer")}
          </Button>
        }
      >
        <p className="mb-4 text-sm text-fg/65">{tr("{v} payés à la DGI depuis la banque. L’écriture se fait toute seule.", { v: money(v.due) })}</p>
        <Field label={tr("Date du paiement")}>
          <Input type="date" value={pay || ""} onChange={(e) => setPay(e.target.value)} />
        </Field>
      </Modal>
    </div>
  );
}
