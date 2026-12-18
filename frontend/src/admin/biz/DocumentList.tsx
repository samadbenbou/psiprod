/** Lists of Devis, Factures, Avoirs, Bons de livraison, Bons de commande. */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { api } from "../../lib/api";
import { cn } from "../../lib/utils";
import { StatTile } from "../charts";
import { Button, Card, Empty, Icon, IconButton, PageHeader, useFeedback } from "../ui";
import { CONVERSIONS, DOC_META, METHODS, dateFr, downloadCsv, money, money0, round2, statusLabel } from "./calc";
import {
  DocLink,
  DueCell,
  Menu,
  PartySelect,
  PaymentModal,
  PayPill,
  PeriodSelect,
  SearchInput,
  SelectionBar,
  SkeletonRows,
  StatusPill,
  TableWrap,
  Tabs,
  Td,
  Th,
  Toolbar,
  periodOf,
  useSort,
  type MenuItem,
  type Period,
} from "./components";
import type { BizDoc, DocType } from "./types";

type TabId = "all" | "grouped" | "report" | "open" | "to_invoice" | "won" | "lost" | "to_pay" | "received";

const TABS: Record<DocType, { id: TabId; label: string; icon?: string }[]> = {
  invoice: [
    { id: "all", label: "Toutes les factures" },
    { id: "grouped", label: "Factures groupées (BL)" },
    { id: "report", label: "Rapport", icon: "chart" },
  ],
  quote: [
    { id: "all", label: "Tous les devis" },
    { id: "open", label: "En cours" },
    { id: "won", label: "Acceptés / facturés" },
    { id: "lost", label: "Refusés / expirés" },
    { id: "report", label: "Rapport", icon: "chart" },
  ],
  delivery: [
    { id: "all", label: "Tous les bons" },
    { id: "to_invoice", label: "À facturer" },
  ],
  credit: [
    { id: "all", label: "Tous les avoirs" },
    { id: "report", label: "Rapport", icon: "chart" },
  ],
  purchase: [
    { id: "all", label: "Tous les bons de commande" },
    { id: "to_pay", label: "À régler" },
    { id: "received", label: "Reçus" },
    { id: "report", label: "Rapport", icon: "chart" },
  ],
};

const STATUS_FILTERS: Record<DocType, string[]> = {
  invoice: ["pending", "unpaid", "partial", "overdue", "paid", "draft", "cancelled"],
  quote: ["draft", "sent", "accepted", "invoiced", "refused", "expired"],
  delivery: ["pending", "delivered", "invoiced", "cancelled"],
  credit: ["draft", "validated", "cancelled"],
  purchase: ["draft", "ordered", "received", "cancelled"],
};

const DESCRIPTIONS: Record<DocType, string> = {
  invoice: "Suivez vos factures, les échéances et les restes à payer. Groupez plusieurs bons de livraison en une seule facture.",
  quote: "Préparez vos propositions commerciales et convertissez-les en facture ou en bon de livraison en un clic.",
  delivery: "Bons de livraison clients. Sélectionnez plusieurs BL d’un même client pour les facturer ensemble.",
  credit: "Avoirs clients : annulations, remises après facturation et retours de marchandise.",
  purchase: "Commandes fournisseurs. À la réception, les articles suivis entrent en stock.",
};

export function DocumentList({ type }: { type: DocType }) {
  const m = DOC_META[type];
  const nav = useNavigate();
  const fb = useFeedback();
  const [sp, setSp] = useSearchParams();
  const [rows, setRows] = useState<BizDoc[] | null>(null);
  const [tab, setTab] = useState<TabId>((sp.get("tab") as TabId) || "all");
  const [q, setQ] = useState("");
  const [status, setStatus] = useState(sp.get("status") || "");
  const [partyId, setPartyId] = useState<number | null>(Number(sp.get(type === "purchase" ? "supplier" : "client")) || null);
  const [period, setPeriod] = useState<Period>(periodOf(sp.get("period") || "all"));
  const [selected, setSelected] = useState<number[]>([]);
  const [payDoc, setPayDoc] = useState<BizDoc | null>(null);

  const load = useCallback(async () => {
    const qs = new URLSearchParams({ type });
    if (period.from) qs.set("from", period.from);
    if (period.to) qs.set("to", period.to);
    if (partyId) qs.set(type === "purchase" ? "supplier_id" : "client_id", String(partyId));
    if (type === "invoice" && tab === "report") qs.set("lines", "1");
    try {
      const r = await api<{ items: BizDoc[] }>(`admin/biz/documents?${qs}`);
      setRows(r.items);
    } catch (e) {
      setRows([]);
      fb.error(e);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [type, period.from, period.to, partyId, tab === "report"]);

  useEffect(() => {
    setRows(null);
    void load();
  }, [load]);

  useEffect(() => {
    const next = new URLSearchParams(sp);
    tab === "all" ? next.delete("tab") : next.set("tab", tab);
    status ? next.set("status", status) : next.delete("status");
    period.key === "all" ? next.delete("period") : next.set("period", period.key);
    const pk = type === "purchase" ? "supplier" : "client";
    partyId ? next.set(pk, String(partyId)) : next.delete(pk);
    if (next.toString() !== sp.toString()) setSp(next, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, status, period.key, partyId]);

  const filtered = useMemo(() => {
    let list = rows || [];
    if (tab === "grouped") list = list.filter((d) => d.source_ids?.length > 0);
    if (tab === "open") list = list.filter((d) => ["draft", "sent"].includes(d.effective_status));
    if (tab === "won") list = list.filter((d) => ["accepted", "invoiced"].includes(d.status));
    if (tab === "lost") list = list.filter((d) => ["refused", "expired"].includes(d.effective_status));
    if (tab === "to_invoice") list = list.filter((d) => ["pending", "delivered"].includes(d.status) && !d.invoice_id);
    if (tab === "to_pay") list = list.filter((d) => d.remaining > 0.005);
    if (tab === "received") list = list.filter((d) => d.status === "received");
    if (status) list = list.filter((d) => d.effective_status === status || (status === "partial" && d.partial));
    const s = q.trim().toLowerCase();
    if (s) list = list.filter((d) => `${d.number} ${d.party_name} ${d.subject} ${d.po_number}`.toLowerCase().includes(s));
    return list;
  }, [rows, tab, status, q]);

  const { sorted, by } = useSort(filtered, { key: "date", dir: "desc" }, (d, k) =>
    k === "date" ? `${d.date}${String(d.id).padStart(8, "0")}` : k === "number" ? d.seq : k === "party" ? d.party_name : k === "total" ? d.total * d.fx_rate : k === "remaining" ? d.remaining * d.fx_rate : k === "due" ? d.due_date || "9999" : d.effective_status,
  );

  const kpi = useMemo(() => {
    const list = (rows || []).filter((d) => !["draft", "cancelled"].includes(d.status));
    const sum = (f: (d: BizDoc) => number, l = list) => round2(l.reduce((a, d) => a + f(d) * (d.fx_rate || 1), 0));
    return {
      total: sum((d) => d.total),
      paid: sum((d) => d.paid + d.credited),
      remaining: sum((d) => d.remaining),
      overdue: list.filter((d) => d.days_overdue > 0),
      overdueAmount: sum((d) => d.remaining, list.filter((d) => d.days_overdue > 0)),
      partial: list.filter((d) => d.partial).length,
      count: list.length,
      open: list.filter((d) => ["draft", "sent"].includes(d.effective_status)),
      won: list.filter((d) => ["accepted", "invoiced"].includes(d.status)).length,
      toInvoice: list.filter((d) => ["pending", "delivered"].includes(d.status) && !d.invoice_id),
    };
  }, [rows]);

  const groupSelected = async () => {
    try {
      const r = await api<{ item: BizDoc }>("admin/biz/documents/group", { method: "POST", json: { ids: selected } });
      fb.success(`Facture ${r.item.number} créée à partir de ${selected.length} BL.`);
      setSelected([]);
      nav(`/admin/sales/invoices/${r.item.id}`);
    } catch (e) {
      fb.error(e);
    }
  };

  const rowMenu = (d: BizDoc): MenuItem[] => [
    { label: "Voir", icon: "eye", to: `${m.path}/${d.id}` },
    { label: "Éditer", icon: "edit", to: `${m.path}/${d.id}/edit` },
    { label: "Partager / PDF", icon: "share", to: `${m.path}/${d.id}?share=1` },
    ...((type === "invoice" || type === "purchase") && d.remaining > 0.005 && !["draft", "cancelled"].includes(d.status) ? [{ label: "Enregistrer un paiement", icon: "wallet", onClick: () => setPayDoc(d) }] : []),
    ...CONVERSIONS[type].map((c) => ({
      label: c.label,
      icon: "convert",
      onClick: async () => {
        try {
          const r = await api<{ item: BizDoc }>(`admin/biz/documents/${d.id}/convert`, { method: "POST", json: { to: c.to } });
          fb.success(`${DOC_META[c.to].label} ${r.item.number} créé.`);
          nav(`${DOC_META[c.to].path}/${r.item.id}/edit`);
        } catch (e) {
          fb.error(e);
        }
      },
    })),
    {
      label: "Dupliquer",
      icon: "duplicate",
      onClick: async () => {
        try {
          const r = await api<{ item: BizDoc }>(`admin/biz/documents/${d.id}/duplicate`, { method: "POST" });
          fb.success(`Copie ${r.item.number} créée.`);
          nav(`${m.path}/${r.item.id}/edit`);
        } catch (e) {
          fb.error(e);
        }
      },
    },
    { label: "", divider: true },
    {
      label: "Supprimer",
      icon: "trash",
      danger: true,
      onClick: async () => {
        if (!(await fb.confirm({ title: `Supprimer ${d.number} ?`, text: "Cette action est définitive.", confirmLabel: "Supprimer", danger: true }))) return;
        try {
          await api(`admin/biz/documents/${d.id}`, { method: "DELETE" });
          fb.success("Document supprimé.");
          void load();
        } catch (e) {
          fb.error(e);
        }
      },
    },
  ];

  const exportCsv = () =>
    downloadCsv(
      `${m.plural.toLowerCase().replace(/\s+/g, "-")}-${new Date().toISOString().slice(0, 10)}.csv`,
      ["N°", m.partyLabel, "Date", "Échéance", "Objet", "Devise", "Total HT", "TVA", "Total TTC", "Réglé", "Reste à payer", "Statut"],
      sorted.map((d) => [d.number, d.party_name, d.date, d.due_date, d.subject, d.currency, d.total_ht, d.total_tax, d.total, round2(d.paid + d.credited), d.remaining, statusLabel(d.effective_status, type)]),
    );

  const showPay = type === "invoice" || type === "purchase";
  const selectable = type === "delivery";
  const tabsWithCount = TABS[type].map((t) => ({
    ...t,
    count: t.id === "to_invoice" ? kpi.toInvoice.length : t.id === "grouped" ? (rows || []).filter((d) => d.source_ids?.length).length : undefined,
  }));

  return (
    <div>
      <PageHeader
        title={m.plural}
        description={DESCRIPTIONS[type]}
        actions={
          <>
            <Button icon="download" onClick={exportCsv} disabled={!sorted.length}>
              Export CSV
            </Button>
            {type === "invoice" && (
              <Button icon="layers" onClick={() => nav("/admin/sales/delivery-notes?tab=to_invoice")}>
                Grouper des BL
              </Button>
            )}
            <Button variant="primary" icon="plus" onClick={() => nav(`${m.path}/new${partyId ? `?${type === "purchase" ? "supplier" : "client"}=${partyId}` : ""}`)}>
              Ajouter
            </Button>
          </>
        }
      />

      {/* KPIs */}
      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {type === "invoice" && (
          <>
            <StatTile label="Total facturé" value={money0(kpi.total)} icon="invoice" sub={`${kpi.count} facture${kpi.count > 1 ? "s" : ""} · TTC, en MAD`} />
            <StatTile label="Total encaissé" value={money0(kpi.paid)} icon="wallet" tone="success" sub={kpi.total ? `${Math.round((kpi.paid / kpi.total) * 100)} % du facturé` : undefined} />
            <StatTile label="Reste à recouvrer" value={money0(kpi.remaining)} icon="coins" tone="warning" sub={`${kpi.partial} paiement${kpi.partial > 1 ? "s" : ""} partiel${kpi.partial > 1 ? "s" : ""}`} onClick={() => setStatus("")} />
            <StatTile label="En retard" value={money0(kpi.overdueAmount)} icon="alert" tone="danger" sub={`${kpi.overdue.length} facture${kpi.overdue.length > 1 ? "s" : ""} échue${kpi.overdue.length > 1 ? "s" : ""}`} onClick={() => setStatus("overdue")} />
          </>
        )}
        {type === "quote" && (
          <>
            <StatTile label="Montant des devis" value={money0(kpi.total)} icon="quote" sub={`${kpi.count} devis`} />
            <StatTile label="En cours" value={String(kpi.open.length)} icon="clock" tone="warning" sub={money0(kpi.open.reduce((a, d) => a + d.total * d.fx_rate, 0))} onClick={() => setTab("open")} />
            <StatTile label="Acceptés / facturés" value={String(kpi.won)} icon="check" tone="success" onClick={() => setTab("won")} />
            <StatTile label="Taux de transformation" value={`${kpi.count ? Math.round((kpi.won / kpi.count) * 100) : 0} %`} icon="percent" />
          </>
        )}
        {type === "delivery" && (
          <>
            <StatTile label="Bons de livraison" value={String(kpi.count)} icon="truck" />
            <StatTile label="À facturer" value={String(kpi.toInvoice.length)} icon="invoice" tone="warning" sub={money0(kpi.toInvoice.reduce((a, d) => a + d.total * d.fx_rate, 0))} onClick={() => setTab("to_invoice")} />
            <StatTile label="Livrés" value={String((rows || []).filter((d) => d.status === "delivered").length)} icon="check" tone="success" />
            <StatTile label="Facturés" value={String((rows || []).filter((d) => d.status === "invoiced").length)} icon="layers" />
          </>
        )}
        {type === "credit" && (
          <>
            <StatTile label="Total des avoirs" value={money0(kpi.total)} icon="credit" sub={`${kpi.count} avoir${kpi.count > 1 ? "s" : ""}`} />
            <StatTile label="Validés" value={String((rows || []).filter((d) => d.status === "validated").length)} icon="check" tone="success" />
            <StatTile label="Rattachés à une facture" value={String((rows || []).filter((d) => d.invoice_id).length)} icon="link" />
            <StatTile label="Brouillons" value={String((rows || []).filter((d) => d.status === "draft").length)} icon="edit" />
          </>
        )}
        {type === "purchase" && (
          <>
            <StatTile label="Total commandé" value={money0(kpi.total)} icon="cart" sub={`${kpi.count} commande${kpi.count > 1 ? "s" : ""}`} />
            <StatTile label="Réglé" value={money0(kpi.paid)} icon="wallet" tone="success" />
            <StatTile label="Reste à régler" value={money0(kpi.remaining)} icon="coins" tone="warning" onClick={() => setTab("to_pay")} />
            <StatTile label="Échu" value={money0(kpi.overdueAmount)} icon="alert" tone="danger" sub={`${kpi.overdue.length} commande${kpi.overdue.length > 1 ? "s" : ""}`} />
          </>
        )}
      </div>

      <Tabs tabs={tabsWithCount} value={tab} onChange={(t) => { setTab(t); setSelected([]); }} className="mb-4" />

      <Toolbar>
        <SearchInput value={q} onChange={setQ} placeholder={`N°, ${m.partyLabel.toLowerCase()}, objet…`} className="w-full sm:w-72" />
        <div className="w-full sm:w-64">
          <PartySelect kind={type === "purchase" ? "suppliers" : "clients"} value={partyId} onChange={(id) => setPartyId(id)} allowEmpty={type === "purchase" ? "Tous les fournisseurs" : "Tous les clients"} placeholder={type === "purchase" ? "Tous les fournisseurs" : "Tous les clients"} />
        </div>
        <PeriodSelect value={period.key} onChange={setPeriod} />
        {(period.key !== "all" || partyId || status || q) && (
          <Button variant="ghost" size="sm" icon="x" onClick={() => { setQ(""); setStatus(""); setPartyId(null); setPeriod(periodOf("all")); }}>
            Réinitialiser
          </Button>
        )}
      </Toolbar>

      {tab !== "report" && (
        <div className="mb-4 flex flex-wrap gap-1.5">
          <Chip active={!status} onClick={() => setStatus("")}>
            Tous
          </Chip>
          {STATUS_FILTERS[type].map((s) => (
            <Chip key={s} active={status === s} onClick={() => setStatus(status === s ? "" : s)}>
              {statusLabel(s, type)}
            </Chip>
          ))}
        </div>
      )}

      {tab === "report" ? (
        <Report rows={filtered} type={type} />
      ) : rows !== null && !sorted.length ? (
        <Empty
          icon={m.icon}
          title={rows.length ? "Aucun résultat avec ces filtres" : `Aucun ${m.label.toLowerCase()} pour le moment`}
          text={rows.length ? "Modifiez la recherche ou les filtres." : `Créez votre premier ${m.label.toLowerCase()} en quelques secondes.`}
          action={
            !rows.length ? (
              <Button variant="primary" icon="plus" onClick={() => nav(`${m.path}/new`)}>
                Ajouter
              </Button>
            ) : undefined
          }
        />
      ) : (
        <>
          <TableWrap minWidth={selectable ? 960 : 900}>
            <thead>
              <tr>
                {selectable && (
                  <Th className="w-10">
                    <input
                      type="checkbox"
                      aria-label="Tout sélectionner"
                      checked={selected.length > 0 && sorted.filter((d) => !d.invoice_id && d.status !== "cancelled").every((d) => selected.includes(d.id))}
                      onChange={(e) => setSelected(e.target.checked ? sorted.filter((d) => !d.invoice_id && d.status !== "cancelled").map((d) => d.id) : [])}
                      className="h-4 w-4 accent-[var(--color-brand)]"
                    />
                  </Th>
                )}
                <Th {...by("number")}>N°</Th>
                <Th {...by("party")}>{m.partyLabel}</Th>
                <Th {...by("date")}>Date</Th>
                {type !== "credit" && type !== "delivery" && <Th {...by("due")}>{type === "quote" ? "Validité" : "Échéance"}</Th>}
                <Th align="right" {...by("total")}>
                  Montant
                </Th>
                {showPay && (
                  <Th align="right" {...by("remaining")}>
                    Reste à payer
                  </Th>
                )}
                <Th {...by("status")}>Statut</Th>
                <Th align="right" className="w-[132px]">
                  Actions
                </Th>
              </tr>
            </thead>
            {rows === null ? (
              <SkeletonRows cols={selectable ? 8 : showPay ? 8 : 7} />
            ) : (
              <tbody>
                {sorted.map((d) => {
                  const canSelect = selectable && !d.invoice_id && d.status !== "cancelled";
                  return (
                    <tr key={d.id} className={cn("group transition-colors hover:bg-fg/[0.015]", selected.includes(d.id) && "bg-brand/[0.03]")}>
                      {selectable && (
                        <Td>
                          <input
                            type="checkbox"
                            disabled={!canSelect}
                            aria-label={`Sélectionner ${d.number}`}
                            checked={selected.includes(d.id)}
                            onChange={(e) => setSelected((s) => (e.target.checked ? [...s, d.id] : s.filter((x) => x !== d.id)))}
                            className="h-4 w-4 accent-[var(--color-brand)] disabled:opacity-30"
                          />
                        </Td>
                      )}
                      <Td>
                        <DocLink d={d} />
                        {d.source_ids?.length > 0 && <span className="mt-0.5 block text-[11px] text-fg/45">{d.source_ids.length} BL groupés</span>}
                      </Td>
                      <Td className="max-w-[240px]">
                        <span className="block truncate font-medium">{d.party_name || "—"}</span>
                        {d.subject && <span className="block truncate text-xs text-fg/45">{d.subject}</span>}
                      </Td>
                      <Td className="whitespace-nowrap text-fg/70">{dateFr(d.date)}</Td>
                      {type !== "credit" && type !== "delivery" && (
                        <Td>
                          <DueCell d={d} />
                        </Td>
                      )}
                      <Td align="right" className="whitespace-nowrap font-semibold">
                        {money(d.total, d.currency)}
                      </Td>
                      {showPay && (
                        <Td align="right" className={cn("whitespace-nowrap", d.remaining > 0.005 ? "font-semibold text-brand-600" : "text-fg/35")}>
                          {["draft", "cancelled"].includes(d.status) ? "—" : money(d.remaining, d.currency)}
                        </Td>
                      )}
                      <Td>
                        <div className="flex flex-col items-start gap-1">
                          <StatusPill status={d.effective_status} type={type} />
                          {type === "purchase" && d.pay_status && <PayPill status={d.pay_status} />}
                        </div>
                      </Td>
                      <Td align="right">
                        <div className="flex items-center justify-end gap-0.5">
                          <IconButton icon="eye" label="Voir" onClick={() => nav(`${m.path}/${d.id}`)} />
                          <IconButton icon="edit" label="Éditer" onClick={() => nav(`${m.path}/${d.id}/edit`)} />
                          <IconButton icon="share" label="Partager" onClick={() => nav(`${m.path}/${d.id}?share=1`)} />
                          <Menu items={rowMenu(d)} />
                        </div>
                      </Td>
                    </tr>
                  );
                })}
              </tbody>
            )}
            {rows !== null && sorted.length > 1 && (
              <tfoot>
                <tr className="bg-fg/[0.02] text-sm font-semibold">
                  <Td colSpan={(selectable ? 1 : 0) + (type !== "credit" && type !== "delivery" ? 4 : 3)} className="text-fg/55">
                    {sorted.length} document{sorted.length > 1 ? "s" : ""} · totaux convertis en MAD
                  </Td>
                  <Td align="right" className="whitespace-nowrap">{money(round2(sorted.reduce((a, d) => a + d.total * d.fx_rate, 0)))}</Td>
                  {showPay && <Td align="right" className="whitespace-nowrap">{money(round2(sorted.reduce((a, d) => a + d.remaining * d.fx_rate, 0)))}</Td>}
                  <Td colSpan={2} />
                </tr>
              </tfoot>
            )}
          </TableWrap>
          {selectable && (
            <SelectionBar count={selected.length} onClear={() => setSelected([])}>
              <Button variant="primary" icon="invoice" className="h-9" onClick={groupSelected}>
                Facturer la sélection
              </Button>
            </SelectionBar>
          )}
        </>
      )}

      <PaymentModal
        open={!!payDoc}
        doc={payDoc}
        kind={type === "purchase" ? "out" : "in"}
        onClose={() => setPayDoc(null)}
        onSaved={() => {
          setPayDoc(null);
          void load();
        }}
      />
    </div>
  );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn("h-8 rounded-full border px-3 text-[13px] font-medium transition-colors", active ? "border-fg bg-fg text-surface" : "border-fg/10 text-fg/60 hover:border-fg/25 hover:text-fg")}
    >
      {children}
    </button>
  );
}

/** Rapport: totals by month, by client and by status for the filtered documents. */
function Report({ rows, type }: { rows: BizDoc[]; type: DocType }) {
  const live = rows.filter((d) => !["draft", "cancelled"].includes(d.status));
  const byMonth = useMemo(() => {
    const map = new Map<string, { ht: number; tax: number; ttc: number; paid: number; remaining: number; n: number }>();
    for (const d of live) {
      const k = d.date.slice(0, 7);
      const r = map.get(k) || { ht: 0, tax: 0, ttc: 0, paid: 0, remaining: 0, n: 0 };
      const fx = d.fx_rate || 1;
      r.ht += d.total_ht * fx;
      r.tax += d.total_tax * fx;
      r.ttc += d.total * fx;
      r.paid += (d.paid + d.credited) * fx;
      r.remaining += d.remaining * fx;
      r.n++;
      map.set(k, r);
    }
    return [...map.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  }, [live]);
  const byParty = useMemo(() => {
    const map = new Map<string, { ttc: number; remaining: number; n: number }>();
    for (const d of live) {
      const r = map.get(d.party_name) || { ttc: 0, remaining: 0, n: 0 };
      r.ttc += d.total * (d.fx_rate || 1);
      r.remaining += d.remaining * (d.fx_rate || 1);
      r.n++;
      map.set(d.party_name, r);
    }
    return [...map.entries()].sort((a, b) => b[1].ttc - a[1].ttc);
  }, [live]);
  const methods = useMemo(() => {
    const map = new Map<string, number>();
    for (const d of live) map.set(d.payment_method || "—", (map.get(d.payment_method || "—") || 0) + d.total * (d.fx_rate || 1));
    return [...map.entries()].sort((a, b) => b[1] - a[1]);
  }, [live]);
  const tot = byMonth.reduce((a, [, r]) => ({ ht: a.ht + r.ht, tax: a.tax + r.tax, ttc: a.ttc + r.ttc, paid: a.paid + r.paid, remaining: a.remaining + r.remaining, n: a.n + r.n }), { ht: 0, tax: 0, ttc: 0, paid: 0, remaining: 0, n: 0 });
  const monthLabel = (k: string) => new Date(`${k}-01T00:00:00`).toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
  const pay = type === "invoice" || type === "purchase";

  if (!live.length) return <Empty icon="chart" title="Rien à analyser" text="Aucun document validé sur la période et les filtres choisis." />;

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
      <Card
        title="Synthèse mensuelle"
        description="Montants convertis en MAD, hors brouillons et documents annulés."
        padded={false}
        actions={
          <Button
            size="sm"
            icon="download"
            onClick={() =>
              downloadCsv(
                `rapport-${type}.csv`,
                ["Mois", "Documents", "Total HT", "TVA", "Total TTC", ...(pay ? ["Réglé", "Reste"] : [])],
                byMonth.map(([k, r]) => [k, r.n, round2(r.ht), round2(r.tax), round2(r.ttc), ...(pay ? [round2(r.paid), round2(r.remaining)] : [])]),
              )
            }
          >
            CSV
          </Button>
        }
      >
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="text-[11.5px] uppercase tracking-wide text-fg/45">
                <th className="px-5 py-2.5 text-left font-semibold">Mois</th>
                <th className="px-3 py-2.5 text-right font-semibold">Nb</th>
                <th className="px-3 py-2.5 text-right font-semibold">Total HT</th>
                <th className="px-3 py-2.5 text-right font-semibold">TVA</th>
                <th className="px-3 py-2.5 text-right font-semibold">Total TTC</th>
                {pay && <th className="px-3 py-2.5 text-right font-semibold">Réglé</th>}
                {pay && <th className="px-5 py-2.5 text-right font-semibold">Reste</th>}
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {byMonth.map(([k, r]) => (
                <tr key={k} className="border-t border-fg/[0.06]">
                  <td className="px-5 py-2.5 capitalize">{monthLabel(k)}</td>
                  <td className="px-3 py-2.5 text-right">{r.n}</td>
                  <td className="px-3 py-2.5 text-right">{money(r.ht)}</td>
                  <td className="px-3 py-2.5 text-right">{money(r.tax)}</td>
                  <td className="px-3 py-2.5 text-right font-semibold">{money(r.ttc)}</td>
                  {pay && <td className="px-3 py-2.5 text-right text-emerald-700">{money(r.paid)}</td>}
                  {pay && <td className={cn("px-5 py-2.5 text-right", r.remaining > 0 && "text-brand-600")}>{money(r.remaining)}</td>}
                </tr>
              ))}
              <tr className="border-t-2 border-fg/10 bg-fg/[0.02] font-semibold">
                <td className="px-5 py-2.5">Total</td>
                <td className="px-3 py-2.5 text-right">{tot.n}</td>
                <td className="px-3 py-2.5 text-right">{money(tot.ht)}</td>
                <td className="px-3 py-2.5 text-right">{money(tot.tax)}</td>
                <td className="px-3 py-2.5 text-right">{money(tot.ttc)}</td>
                {pay && <td className="px-3 py-2.5 text-right">{money(tot.paid)}</td>}
                {pay && <td className="px-5 py-2.5 text-right">{money(tot.remaining)}</td>}
              </tr>
            </tbody>
          </table>
        </div>
      </Card>
      <div className="space-y-6">
        <Card title={type === "purchase" ? "Par fournisseur" : "Par client"} padded={false}>
          <ul className="divide-y divide-fg/[0.06]">
            {byParty.slice(0, 12).map(([name, r]) => (
              <li key={name} className="flex items-center justify-between gap-3 px-5 py-2.5 text-sm">
                <span className="min-w-0 truncate">
                  {name || "—"} <span className="text-xs text-fg/40">· {r.n}</span>
                </span>
                <span className="shrink-0 text-right tabular-nums">
                  <span className="font-semibold">{money0(r.ttc)}</span>
                  {pay && r.remaining > 0.005 && <span className="block text-xs text-brand-600">reste {money0(r.remaining)}</span>}
                </span>
              </li>
            ))}
          </ul>
        </Card>
        {type !== "credit" && (
          <Card title="Par mode de paiement" padded={false}>
            <ul className="divide-y divide-fg/[0.06]">
              {methods.map(([k, v]) => (
                <li key={k} className="flex items-center justify-between px-5 py-2.5 text-sm">
                  <span className="flex items-center gap-2">
                    <Icon name="wallet" className="h-4 w-4 text-fg/40" />
                    {METHODS[k] || "Non précisé"}
                  </span>
                  <span className="font-semibold tabular-nums">{money0(v)}</span>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </div>
    </div>
  );
}
