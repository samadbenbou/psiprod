/** Suivi Paiements: payments received / paid, remaining balances and partially paid documents. */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { api } from "../../lib/api";
import { useGoBack } from "../../lib/go-back";
import { cn } from "../../lib/utils";
import { StatTile } from "../charts";
import { Button, Empty, IconButton, PageHeader, SearchInput, useFeedback } from "../ui";
import { METHODS, dateFr, docPath, downloadCsv, money, money0, round2 } from "./calc";
import { Alert, DocLink, DueCell, Menu, PartySelect, PayPill, PaymentModal, PeriodSelect, SkeletonRows, TableWrap, Tabs, Td, Th, Toolbar, periodOf, useSort, type Period } from "./components";
import type { BizDoc, Payment } from "./types";
import { tr, trn } from "../i18n";
import { useRowSelect } from "../select";

type Tab = "payments" | "open" | "partial";

export function PaymentsPage() {
  const fb = useFeedback();
  const [sp, setSp] = useSearchParams();
  const goBack = useGoBack();
  /** Opened by "Create" from another page: back there once it is added. */
  const adding = useRef(sp.get("new") === "1");
  const kind: "in" | "out" = sp.get("kind") === "out" ? "out" : "in";
  const tab = (["payments", "open", "partial"].includes(sp.get("tab") || "") ? sp.get("tab") : "payments") as Tab;
  const partyId = Number(sp.get(kind === "in" ? "client" : "supplier")) || null;
  const [q, setQ] = useState(sp.get("q") || "");
  const [period, setPeriod] = useState<Period>(periodOf(sp.get("period") || "year"));
  const [payments, setPayments] = useState<Payment[] | null>(null);
  const [docs, setDocs] = useState<BizDoc[] | null>(null);
  const [pay, setPay] = useState<{ doc: BizDoc | null } | null>(null);

  const update = (patch: Record<string, string | null>) => {
    const n = new URLSearchParams(sp);
    for (const [k, v] of Object.entries(patch)) {
      if (v) n.set(k, v);
      else n.delete(k);
    }
    setSp(n, { replace: true });
  };

  useEffect(() => {
    if (sp.get("new") === "1") {
      setPay({ doc: null });
      update({ new: null });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const docType = kind === "in" ? "invoice" : "purchase";
  const load = useCallback(async () => {
    const pq = new URLSearchParams({ kind });
    const dq = new URLSearchParams({ type: docType, balance: "open" });
    if (partyId) {
      pq.set(kind === "in" ? "client_id" : "supplier_id", String(partyId));
      dq.set(kind === "in" ? "client_id" : "supplier_id", String(partyId));
    }
    if (period.from) pq.set("from", period.from);
    if (period.to) pq.set("to", period.to);
    try {
      const [p, d] = await Promise.all([api<{ items: Payment[] }>(`admin/biz/payments?${pq}`), api<{ items: BizDoc[] }>(`admin/biz/documents?${dq}`)]);
      setPayments(p.items);
      setDocs(d.items);
    } catch (e) {
      setPayments([]);
      setDocs([]);
      fb.error(e);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, docType, partyId, period.from, period.to]);
  useEffect(() => {
    setPayments(null);
    setDocs(null);
    void load();
  }, [load]);

  const s = q.trim().toLowerCase();
  const fPayments = useMemo(() => (payments || []).filter((p) => !s || `${p.number} ${p.party_name} ${p.reference}`.toLowerCase().includes(s)), [payments, s]);
  const fDocs = useMemo(() => (docs || []).filter((d) => (tab !== "partial" || d.partial) && (!s || `${d.number} ${d.party_name} ${d.subject}`.toLowerCase().includes(s))), [docs, s, tab]);

  const collected = (payments || []).reduce((a, p) => a + p.amount * (p.fx_rate || 1), 0);
  const outstanding = (docs || []).reduce((a, d) => a + d.remaining * d.fx_rate, 0);
  const partials = (docs || []).filter((d) => d.partial);
  const partialRest = partials.reduce((a, d) => a + d.remaining * d.fx_rate, 0);
  const overdue = (docs || []).filter((d) => d.days_overdue > 0);
  const overdueAmt = overdue.reduce((a, d) => a + d.remaining * d.fx_rate, 0);

  const removePayment = async (p: Payment) => {
    if (!(await fb.confirm({ title: "Supprimer ce paiement ?", text: `${money(p.amount, p.currency)} sur ${p.number}. Le solde du document sera recalculé.`, confirmLabel: "Supprimer", danger: true }))) return;
    try {
      await api(`admin/biz/payments/${p.id}`, { method: "DELETE" });
      fb.success("Paiement supprimé.");
      void load();
    } catch (e) {
      fb.error(e);
    }
  };

  const exportCsv = () => {
    if (tab === "payments")
      downloadCsv(
        kind === "in" ? "encaissements.csv" : "reglements-fournisseurs.csv",
        ["Date", "Document", kind === "in" ? "Client" : "Fournisseur", "Mode", "Référence", "Devise", "Montant", "Montant MAD", "Saisi par"],
        fPayments.map((p) => [p.date, p.number, p.party_name, METHODS[p.method] || p.method, p.reference, p.currency, p.amount, round2(p.amount * (p.fx_rate || 1)), p.user_name]),
      );
    else
      downloadCsv(
        tab === "open" ? "soldes-restants.csv" : "paiements-partiels.csv",
        ["Document", kind === "in" ? "Client" : "Fournisseur", "Date", "Échéance", "Retard (j)", "Devise", "Total TTC", "Réglé", "Reste à payer"],
        fDocs.map((d) => [d.number, d.party_name, d.date, d.due_date, d.days_overdue || 0, d.currency, d.total, round2(d.paid), d.remaining]),
      );
  };

  return (
    <div>
      <PageHeader
        title={tr("Suivi des paiements")}
        description={kind === "in" ? tr("Encaissements clients, soldes restants et paiements partiels.") : tr("Règlements fournisseurs et bons de commande à payer.")}
        actions={
          <>
            <Button icon="download" onClick={exportCsv}>
              {tr("Export CSV")}
            </Button>
            <Button variant="primary" icon="plus" onClick={() => setPay({ doc: null })}>
              {kind === "in" ? tr("Enregistrer un encaissement") : tr("Enregistrer un règlement")}
            </Button>
          </>
        }
      />

      <div className="mb-5 inline-grid grid-cols-2 gap-1 rounded-xl bg-fg/[0.05] p-1">
        {(
          [
            ["in", "Clients"],
            ["out", "Fournisseurs"],
          ] as const
        ).map(([k, l]) => (
          <button key={k} type="button" onClick={() => update({ kind: k === "in" ? null : "out", client: null, supplier: null })} className={cn("h-9 rounded-lg px-5 text-sm font-medium", kind === k ? "bg-surface shadow-sm" : "text-fg/55 hover:text-fg")}>
            {tr(l)}
          </button>
        ))}
      </div>

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile label={kind === "in" ? tr("Total encaissé") : tr("Total réglé")} value={money0(collected)} icon="wallet" tone="success" sub={trn(payments?.length ?? 0, "{n} paiement · {period}", "{n} paiements · {period}", { period: tr(period.key === "all" ? "toutes dates" : "période") })} onClick={() => update({ tab: null })} />
        <StatTile label={kind === "in" ? tr("Reste à recouvrer") : tr("Reste à payer")} value={money0(outstanding)} icon="coins" tone="warning" sub={trn(docs?.length ?? 0, "{n} document ouvert", "{n} documents ouverts")} onClick={() => update({ tab: "open" })} />
        <StatTile label={tr("Reste sur partiel")} value={money0(partialRest)} icon="pie" sub={trn(partials.length, "{n} paiement partiel", "{n} paiements partiels")} onClick={() => update({ tab: "partial" })} />
        <StatTile label={tr("En retard")} value={money0(overdueAmt)} icon="alert" tone="danger" sub={trn(overdue.length, "{n} document échu", "{n} documents échus")} onClick={() => update({ tab: "open" })} />
      </div>

      {overdue.length > 0 && tab !== "payments" && (
        <div className="mb-5">
          <Alert title={kind === "in" ? trn(overdue.length, "{n} facture en retard de paiement", "{n} factures en retard de paiement") : trn(overdue.length, "{n} bon de commande en retard de paiement", "{n} bons de commande en retard de paiement")}>
            {tr("Le plus ancien :")} {overdue.sort((a, b) => b.days_overdue - a.days_overdue)[0].number} — {overdue[0].days_overdue} {tr("jours de retard.")}
          </Alert>
        </div>
      )}

      <Tabs
        className="mb-4"
        value={tab}
        onChange={(t) => update({ tab: t === "payments" ? null : t })}
        tabs={[
          { id: "payments", label: kind === "in" ? "Paiements reçus" : "Paiements effectués", count: payments?.length },
          { id: "open", label: "Soldes restants", count: docs?.length },
          { id: "partial", label: "Paiements partiels", count: partials.length },
        ]}
      />
      <Toolbar>
        <SearchInput value={q} onChange={setQ} placeholder={kind === "in" ? tr("Client ou N° de document…") : tr("Fournisseur ou N° de document…")} className="w-full sm:w-72" />
        <div className="w-full sm:w-64">
          <PartySelect kind={kind === "in" ? "clients" : "suppliers"} value={partyId} onChange={(id) => update({ [kind === "in" ? "client" : "supplier"]: id ? String(id) : null })} allowEmpty={kind === "in" ? "Tous les clients" : "Tous les fournisseurs"} placeholder={kind === "in" ? tr("Tous les clients") : tr("Tous les fournisseurs")} />
        </div>
        {tab === "payments" && (
          <PeriodSelect
            value={period.key}
            onChange={(p) => {
              setPeriod(p);
              update({ period: p.key === "year" ? null : p.key });
            }}
          />
        )}
      </Toolbar>

      {tab === "payments" ? (
        payments !== null && !fPayments.length ? (
          <Empty icon="wallet" title={tr("Aucun paiement")} text={tr("Aucun paiement enregistré pour ces critères.")} />
        ) : (
          <PaymentsTable rows={fPayments} loading={payments === null} kind={kind} onDelete={removePayment} onDeleted={() => void load()} />
        )
      ) : docs !== null && !fDocs.length ? (
        <Empty icon="check" title={tab === "open" ? tr("Aucun solde restant") : tr("Aucun paiement partiel")} text={kind === "in" ? tr("Toutes les factures sont réglées. 🎉") : tr("Tous les bons de commande sont réglés.")} />
      ) : (
        <BalancesTable rows={fDocs} loading={docs === null} kind={kind} onPay={(d) => setPay({ doc: d })} />
      )}

      <PaymentModal
        open={!!pay}
        doc={pay?.doc}
        kind={kind}
        clientId={kind === "in" ? partyId : null}
        onClose={() => {
          adding.current = false;
          setPay(null);
        }}
        onSaved={() => {
          setPay(null);
          if (adding.current && goBack()) return;
          void load();
        }}
      />
    </div>
  );
}

function PaymentsTable({ rows, loading, kind, onDelete, onDeleted }: { rows: Payment[]; loading: boolean; kind: "in" | "out"; onDelete: (p: Payment) => void; onDeleted: () => void }) {
  const { sorted, by } = useSort(rows, { key: "date", dir: "desc" }, (p, k) => (k === "amount" ? p.amount * (p.fx_rate || 1) : k === "party" ? p.party_name : `${p.date}${String(p.id).padStart(8, "0")}`));
  const sel = useRowSelect({ rows: sorted, path: (p) => `admin/biz/payments/${p.id}`, text: "Le solde des documents concernés sera recalculé.", onDeleted });
  const total = rows.reduce((a, p) => a + p.amount * (p.fx_rate || 1), 0);
  return (
    <TableWrap minWidth={780}>
      <thead>
        <tr>
          <Th {...by("date")}>{tr("Date")}</Th>
          <Th>{tr("Document")}</Th>
          <Th {...by("party")}>{kind === "in" ? tr("Client") : tr("Fournisseur")}</Th>
          <Th>{tr("Mode")}</Th>
          <Th>{tr("Référence")}</Th>
          <Th align="right" {...by("amount")}>
            {tr("Montant")}
          </Th>
          <Th align="right" className="w-[60px]">{sel.bar}</Th>
        </tr>
      </thead>
      {loading ? (
        <SkeletonRows cols={7} />
      ) : (
        <>
          <tbody>
            {sorted.map((p) => (
              <tr key={p.id} {...sel.row(p)} className="hover:bg-fg/[0.015]">
                <Td className="whitespace-nowrap text-fg/70">{dateFr(p.date)}</Td>
                <Td>{p.type && p.number ? <DocLink d={{ id: p.document_id, type: p.type, number: p.number }} /> : "—"}</Td>
                <Td className="max-w-[220px] truncate">
                  {p.client_id ? (
                    <Link to={`/admin/sales/clients/${p.client_id}`} className="hover:text-brand-600">
                      {p.party_name}
                    </Link>
                  ) : (
                    p.party_name
                  )}
                </Td>
                <Td className="text-[13px] text-fg/65">{METHODS[p.method] ? tr(METHODS[p.method]) : p.method}</Td>
                <Td className="max-w-[160px] truncate text-[13px] text-fg/55">{p.reference || "—"}</Td>
                <Td align="right" className="whitespace-nowrap font-semibold text-emerald-700 dark:text-emerald-400">
                  {money(p.amount, p.currency)}
                </Td>
                <Td align="right">
                  <IconButton icon="trash" label={tr("Supprimer le paiement")} onClick={() => onDelete(p)} />
                </Td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t border-fg/[0.08] bg-fg/[0.02] font-semibold">
              <Td colSpan={5}>{tr("Total (")}{rows.length})</Td>
              <Td align="right" className="whitespace-nowrap">
                {money(total)}
              </Td>
              <Td />
            </tr>
          </tfoot>
        </>
      )}
    </TableWrap>
  );
}

function BalancesTable({ rows, loading, kind, onPay }: { rows: BizDoc[]; loading: boolean; kind: "in" | "out"; onPay: (d: BizDoc) => void }) {
  const { sorted, by } = useSort(rows, { key: "due", dir: "asc" }, (d, k) => (k === "remaining" ? d.remaining * d.fx_rate : k === "party" ? d.party_name : k === "date" ? d.date : d.due_date || "9999"));
  const total = rows.reduce((a, d) => a + d.remaining * d.fx_rate, 0);
  return (
    <TableWrap minWidth={900}>
      <thead>
        <tr>
          <Th>{tr("Document")}</Th>
          <Th {...by("party")}>{kind === "in" ? tr("Client") : tr("Fournisseur")}</Th>
          <Th {...by("date")}>{tr("Date")}</Th>
          <Th {...by("due")}>{tr("Échéance")}</Th>
          <Th align="right">{tr("Total TTC")}</Th>
          <Th>{tr("Progression")}</Th>
          <Th align="right" {...by("remaining")}>
            {tr("Reste à payer")}
          </Th>
          <Th align="right" className="w-[110px]">
            {tr("Actions")}
          </Th>
        </tr>
      </thead>
      {loading ? (
        <SkeletonRows cols={8} />
      ) : (
        <>
          <tbody>
            {sorted.map((d) => {
              const pct = d.total > 0 ? Math.min(100, Math.round(((d.total - d.remaining) / d.total) * 100)) : 0;
              return (
                <tr key={d.id} className="hover:bg-fg/[0.015]">
                  <Td>
                    <DocLink d={d} />
                    <span className="mt-0.5 block">
                      <PayPill status={d.pay_status} />
                    </span>
                  </Td>
                  <Td className="max-w-[200px] truncate">{d.party_name}</Td>
                  <Td className="whitespace-nowrap text-fg/70">{dateFr(d.date)}</Td>
                  <Td>
                    <DueCell d={d} />
                  </Td>
                  <Td align="right" className="whitespace-nowrap">
                    {money(d.total, d.currency)}
                  </Td>
                  <Td className="min-w-[120px]">
                    <div className="flex items-center gap-2">
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-fg/[0.08]" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={tr("Part réglée")}>
                        <div className="h-full rounded-full bg-emerald-500" style={{ width: `${pct}%` }} />
                      </div>
                      <span className="w-9 text-end text-xs tabular-nums text-fg/50">{pct}%</span>
                    </div>
                  </Td>
                  <Td align="right" className={cn("whitespace-nowrap font-semibold", d.days_overdue > 0 ? "text-brand-600" : "")}>
                    {money(d.remaining, d.currency)}
                  </Td>
                  <Td align="right">
                    <div className="flex justify-end gap-1">
                      <Button size="sm" variant="primary" onClick={() => onPay(d)}>
                        {tr("Régler")}
                      </Button>
                      <Menu
                        items={[
                          { label: "Voir le document", icon: "eye", to: docPath(d) },
                          { label: "Relancer / partager", icon: "share", to: `${docPath(d)}?share=1` },
                        ]}
                      />
                    </div>
                  </Td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="border-t border-fg/[0.08] bg-fg/[0.02] font-semibold">
              <Td colSpan={6}>{tr("Total (")}{rows.length}{tr(") · en MAD")}</Td>
              <Td align="right" className="whitespace-nowrap">
                {money(total)}
              </Td>
              <Td />
            </tr>
          </tfoot>
        </>
      )}
    </TableWrap>
  );
}
