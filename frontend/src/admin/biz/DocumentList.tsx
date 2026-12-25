/** Lists of Devis, Factures, Avoirs, Bons de livraison, Bons de commande. */
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { api } from "../../lib/api";
import { cn } from "../../lib/utils";
import { StatTile } from "../charts";
import { Button, Card, Empty, Icon, IconButton, PageHeader, Select, useFeedback } from "../ui";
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
  docLabel,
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
import { tr, trn, trNode } from "../i18n";
import { useRowSelect } from "../select";
import { useMedia } from "../../lib/media";
import { scrollToTop } from "../../lib/scroll";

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
          fb.success(tr("Document créé : {doc} {number}", { doc: docLabel(c.to), number: r.item.number }));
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

  const sumMad = (f: (d: BizDoc) => number) => round2(sorted.reduce((a, d) => a + f(d) * d.fx_rate, 0));
  const checkbox = (d: BizDoc, className?: string) => (
    <input
      type="checkbox"
      disabled={!!d.invoice_id || d.status === "cancelled"}
      aria-label={`Sélectionner ${d.number}`}
      checked={selected.includes(d.id)}
      onChange={(e) => setSelected((s) => (e.target.checked ? [...s, d.id] : s.filter((x) => x !== d.id)))}
      className={cn("h-4 w-4 accent-[var(--color-brand)] disabled:opacity-30", className)}
    />
  );
  const showPay = type === "invoice" || type === "purchase";
  const selectable = type === "delivery";
  const tabsWithCount = TABS[type].map((t) => ({
    ...t,
    count: t.id === "to_invoice" ? kpi.toInvoice.length : t.id === "grouped" ? (rows || []).filter((d) => d.source_ids?.length).length : undefined,
  }));

  /** The figures are under the list: go back up to see what they filter. */
  const showList = (filter: () => void) => {
    filter();
    scrollToTop("smooth");
  };

  // Phones: one card per document, with its menu always on screen, instead of a table wider than the screen.
  const phone = useMedia("(max-width: 767px)");
  const sel = useRowSelect({ swipe: phone, edit: (r) => nav(`${m.path}/${r.id}/edit`), rows: tab === "report" ? [] : sorted, path: (r) => `admin/biz/documents/${r.id}`, onStart: () => setSelected([]), onDeleted: () => void load() });

  return (
    <div>
      {sel.bar}
      <PageHeader
        title={trNode(m.plural)}
        description={DESCRIPTIONS[type]}
        actions={
          <>
            <Button icon="download" onClick={exportCsv} disabled={!sorted.length}>
              {tr("Export CSV")}
            </Button>
            {type === "invoice" && (
              <Button icon="layers" onClick={() => nav("/admin/sales/delivery-notes?tab=to_invoice")}>
                {tr("Grouper des BL")}
              </Button>
            )}
            <Button variant="primary" icon="plus" onClick={() => nav(`${m.path}/new${partyId ? `?${type === "purchase" ? "supplier" : "client"}=${partyId}` : ""}`)}>
              {tr("Ajouter")}
            </Button>
          </>
        }
      />

      <Tabs tabs={tabsWithCount} value={tab} onChange={(t) => { setTab(t); setSelected([]); }} className="mb-4" />

      <Toolbar>
        <SearchInput value={q} onChange={setQ} placeholder={m.partyLabel === "Fournisseur" ? tr("N°, fournisseur, objet…") : tr("N°, client, objet…")} className="w-full sm:w-72" />
        <div className="w-full sm:w-64">
          <PartySelect kind={type === "purchase" ? "suppliers" : "clients"} value={partyId} onChange={(id) => setPartyId(id)} allowEmpty={type === "purchase" ? "Tous les fournisseurs" : "Tous les clients"} placeholder={type === "purchase" ? tr("Tous les fournisseurs") : tr("Tous les clients")} />
        </div>
        <PeriodSelect value={period.key} onChange={setPeriod} className="max-sm:flex-1" />
        {tab !== "report" && (
          <Select value={status} onChange={(e) => setStatus(e.target.value)} className="w-auto min-w-[170px] max-sm:flex-1" aria-label={tr("Statut")}>
            <option value="">{tr("All statuses")}</option>
            {STATUS_FILTERS[type].map((s) => (
              <option key={s} value={s}>
                {tr(statusLabel(s, type))}
              </option>
            ))}
          </Select>
        )}
        {(period.key !== "all" || partyId || status || q) && (
          <Button variant="ghost" size="sm" icon="x" onClick={() => { setQ(""); setStatus(""); setPartyId(null); setPeriod(periodOf("all")); }}>
            {tr("Réinitialiser")}
          </Button>
        )}
      </Toolbar>

      {tab === "report" ? (
        <Report rows={filtered} type={type} />
      ) : rows !== null && !sorted.length ? (
        <Empty
          icon={m.icon}
          title={rows.length ? tr("Aucun résultat avec ces filtres") : tr("Aucun document ({type}) pour le moment", { type: tr(m.label).toLowerCase() })}
          text={rows.length ? tr("Modifiez la recherche ou les filtres.") : tr("Créez votre premier document en quelques secondes.")}
          action={
            !rows.length ? (
              <Button variant="primary" icon="plus" onClick={() => nav(`${m.path}/new`)}>
                {tr("Ajouter")}
              </Button>
            ) : undefined
          }
        />
      ) : (
        <>
          {phone ? (
            <ul className="overflow-hidden rounded-2xl border border-fg/[0.07] bg-surface">
              {rows === null
                ? Array.from({ length: 5 }, (_, i) => <li key={i} className="h-24 animate-pulse border-b border-fg/[0.05] bg-fg/[0.02] last:border-0" />)
                : sorted.map((d) => (
                    <li key={d.id} {...sel.row(d)} className={cn("flex items-start gap-3 border-b border-fg/[0.05] bg-surface py-3.5 pe-2 ps-4 last:border-0", selected.includes(d.id) && "bg-brand/[0.03]")}>
                      {selectable && checkbox(d, "mt-0.5 shrink-0")}
                      <Link to={`${m.path}/${d.id}`} className="min-w-0 flex-1 space-y-1.5">
                        {/* The title and the client are never cut: long ones go on to the next line. */}
                        <span className="block text-[13px] text-fg/55">{d.subject ? `${d.number} · ${dateFr(d.date)}` : dateFr(d.date)}</span>
                        <span className="block break-words font-semibold leading-snug">{d.subject || d.number}</span>
                        <span className="flex items-start gap-1.5 text-sm text-fg/75">
                          <Icon name="clients" className="mt-0.5 h-4 w-4 shrink-0 text-fg/45" />
                          <span className="min-w-0 break-words">{d.party_name || "—"}</span>
                        </span>
                        <span className="flex flex-wrap items-baseline justify-between gap-x-3">
                          <span className="font-semibold tabular-nums">{money(d.total, d.currency)}</span>
                          {showPay && d.remaining > 0.005 && !["draft", "cancelled"].includes(d.status) && (
                            <span className="text-[13px] tabular-nums text-brand-600">
                              {tr("Reste")} {money(d.remaining, d.currency)}
                            </span>
                          )}
                        </span>
                        <span className="flex flex-wrap items-center gap-1.5">
                          <StatusPill status={d.effective_status} type={type} />
                          {type === "purchase" && d.pay_status && <PayPill status={d.pay_status} />}
                          {d.days_overdue > 0 && (
                            <span className="text-xs text-brand-600">
                              +{d.days_overdue} {tr("j de retard")}
                            </span>
                          )}
                        </span>
                      </Link>
                      <Menu items={rowMenu(d)} />
                    </li>
                  ))}
              {rows !== null && sorted.length > 1 && (
                <li className="space-y-1 bg-fg/[0.02] px-4 py-3 text-[13px] text-fg/55">
                  <span className="block">{trn(sorted.length, "{n} document · totaux convertis en MAD", "{n} documents · totaux convertis en MAD")}</span>
                  <span className="flex flex-wrap justify-between gap-x-3 font-semibold tabular-nums text-fg">
                    <span>{money(sumMad((d) => d.total))}</span>
                    {showPay && (
                      <span>
                        {tr("Reste")} {money(sumMad((d) => d.remaining))}
                      </span>
                    )}
                  </span>
                </li>
              )}
            </ul>
          ) : (
            <TableWrap minWidth={selectable ? 960 : 900}>
              <thead>
                <tr>
                  {selectable && (
                    <Th className="w-10">
                      <input
                        type="checkbox"
                        aria-label={tr("Tout sélectionner")}
                        checked={selected.length > 0 && sorted.filter((d) => !d.invoice_id && d.status !== "cancelled").every((d) => selected.includes(d.id))}
                        onChange={(e) => setSelected(e.target.checked ? sorted.filter((d) => !d.invoice_id && d.status !== "cancelled").map((d) => d.id) : [])}
                        className="h-4 w-4 accent-[var(--color-brand)]"
                      />
                    </Th>
                  )}
                  <Th {...by("number")}>N°</Th>
                  <Th {...by("party")}>{m.partyLabel}</Th>
                  <Th {...by("date")}>{tr("Date")}</Th>
                  {type !== "credit" && type !== "delivery" && <Th {...by("due")}>{type === "quote" ? tr("Validité") : tr("Échéance")}</Th>}
                  <Th align="right" {...by("total")}>
                    {tr("Montant")}
                  </Th>
                  {showPay && (
                    <Th align="right" {...by("remaining")}>
                      {tr("Reste à payer")}
                    </Th>
                  )}
                  <Th {...by("status")}>{tr("Statut")}</Th>
                  <Th align="right" className="w-[132px]">
                    {tr("Actions")}
                  </Th>
                </tr>
              </thead>
              {rows === null ? (
                <SkeletonRows cols={selectable ? 8 : showPay ? 8 : 7} />
              ) : (
                <tbody>
                  {sorted.map((d) => {
                    return (
                      <tr key={d.id} {...sel.row(d)} className={cn("group transition-colors hover:bg-fg/[0.015]", selected.includes(d.id) && "bg-brand/[0.03]")}>
                        {selectable && (
                          <Td>
                            {checkbox(d)}
                          </Td>
                        )}
                        <Td>
                          <DocLink d={d} />
                          {d.source_ids?.length > 0 && <span className="mt-0.5 block text-[11px] text-fg/45">{d.source_ids.length} {tr("BL groupés")}</span>}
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
                            <IconButton icon="eye" label={tr("Voir")} onClick={() => nav(`${m.path}/${d.id}`)} />
                            <IconButton icon="edit" label={tr("Éditer")} onClick={() => nav(`${m.path}/${d.id}/edit`)} />
                            <IconButton icon="share" label={tr("Partager")} onClick={() => nav(`${m.path}/${d.id}?share=1`)} />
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
                      {trn(sorted.length, "{n} document · totaux convertis en MAD", "{n} documents · totaux convertis en MAD")}
                    </Td>
                    <Td align="right" className="whitespace-nowrap">{money(sumMad((d) => d.total))}</Td>
                    {showPay && <Td align="right" className="whitespace-nowrap">{money(sumMad((d) => d.remaining))}</Td>}
                    <Td colSpan={2} />
                  </tr>
                </tfoot>
              )}
            </TableWrap>
          )}
          {selectable && (
            <SelectionBar count={selected.length} onClear={() => setSelected([])}>
              <Button variant="primary" icon="invoice" className="h-9" onClick={groupSelected}>
                {tr("Facturer la sélection")}
              </Button>
            </SelectionBar>
          )}
        </>
      )}

      {/* KPIs, under the list */}
      <div className="mt-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {type === "invoice" && (
          <>
            <StatTile label={tr("Total facturé")} value={money0(kpi.total)} icon="invoice" sub={trn(kpi.count, "{n} facture · TTC, en MAD", "{n} factures · TTC, en MAD")} />
            <StatTile label={tr("Total encaissé")} value={money0(kpi.paid)} icon="wallet" tone="success" sub={kpi.total ? tr("{n} % du facturé", { n: Math.round((kpi.paid / kpi.total) * 100) }) : undefined} />
            <StatTile label={tr("Reste à recouvrer")} value={money0(kpi.remaining)} icon="coins" tone="warning" sub={trn(kpi.partial, "{n} paiement partiel", "{n} paiements partiels")} onClick={() => showList(() => setStatus(""))} />
            <StatTile label={tr("En retard")} value={money0(kpi.overdueAmount)} icon="alert" tone="danger" sub={trn(kpi.overdue.length, "{n} facture échue", "{n} factures échues")} onClick={() => showList(() => setStatus("overdue"))} />
          </>
        )}
        {type === "quote" && (
          <>
            <StatTile label={tr("Montant des devis")} value={money0(kpi.total)} icon="quote" sub={tr("{n} devis", { n: kpi.count })} />
            <StatTile label={tr("En cours")} value={String(kpi.open.length)} icon="clock" tone="warning" sub={money0(kpi.open.reduce((a, d) => a + d.total * d.fx_rate, 0))} onClick={() => showList(() => setTab("open"))} />
            <StatTile label={tr("Acceptés / facturés")} value={String(kpi.won)} icon="check" tone="success" onClick={() => showList(() => setTab("won"))} />
            <StatTile label={tr("Taux de transformation")} value={`${kpi.count ? Math.round((kpi.won / kpi.count) * 100) : 0} %`} icon="percent" />
          </>
        )}
        {type === "delivery" && (
          <>
            <StatTile label={tr("Bons de livraison")} value={String(kpi.count)} icon="truck" />
            <StatTile label={tr("À facturer")} value={String(kpi.toInvoice.length)} icon="invoice" tone="warning" sub={money0(kpi.toInvoice.reduce((a, d) => a + d.total * d.fx_rate, 0))} onClick={() => showList(() => setTab("to_invoice"))} />
            <StatTile label={tr("Livrés")} value={String((rows || []).filter((d) => d.status === "delivered").length)} icon="check" tone="success" />
            <StatTile label={tr("Facturés")} value={String((rows || []).filter((d) => d.status === "invoiced").length)} icon="layers" />
          </>
        )}
        {type === "credit" && (
          <>
            <StatTile label={tr("Total des avoirs")} value={money0(kpi.total)} icon="credit" sub={trn(kpi.count, "{n} avoir", "{n} avoirs")} />
            <StatTile label={tr("Validés")} value={String((rows || []).filter((d) => d.status === "validated").length)} icon="check" tone="success" />
            <StatTile label={tr("Rattachés à une facture")} value={String((rows || []).filter((d) => d.invoice_id).length)} icon="link" />
            <StatTile label={tr("Brouillons")} value={String((rows || []).filter((d) => d.status === "draft").length)} icon="edit" />
          </>
        )}
        {type === "purchase" && (
          <>
            <StatTile label={tr("Total commandé")} value={money0(kpi.total)} icon="cart" sub={trn(kpi.count, "{n} commande", "{n} commandes")} />
            <StatTile label={tr("Réglé")} value={money0(kpi.paid)} icon="wallet" tone="success" />
            <StatTile label={tr("Reste à régler")} value={money0(kpi.remaining)} icon="coins" tone="warning" onClick={() => showList(() => setTab("to_pay"))} />
            <StatTile label={tr("Échu")} value={money0(kpi.overdueAmount)} icon="alert" tone="danger" sub={trn(kpi.overdue.length, "{n} commande", "{n} commandes")} />
          </>
        )}
      </div>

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

  if (!live.length) return <Empty icon="chart" title={tr("Rien à analyser")} text={tr("Aucun document validé sur la période et les filtres choisis.")} />;

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
      <Card
        title={tr("Synthèse mensuelle")}
        description={tr("Montants convertis en MAD, hors brouillons et documents annulés.")}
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
            {tr("CSV")}
          </Button>
        }
      >
        <div className="relative overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="text-[11.5px] uppercase tracking-wide text-fg/45">
                <th className="px-5 py-2.5 text-start font-semibold">{tr("Mois")}</th>
                <th className="px-3 py-2.5 text-end font-semibold">{tr("Nb")}</th>
                <th className="px-3 py-2.5 text-end font-semibold">{tr("Total HT")}</th>
                <th className="px-3 py-2.5 text-end font-semibold">{tr("TVA")}</th>
                <th className="px-3 py-2.5 text-end font-semibold">{tr("Total TTC")}</th>
                {pay && <th className="px-3 py-2.5 text-end font-semibold">{tr("Réglé")}</th>}
                {pay && <th className="px-5 py-2.5 text-end font-semibold">{tr("Reste")}</th>}
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {byMonth.map(([k, r]) => (
                <tr key={k} className="border-t border-fg/[0.06]">
                  <td className="px-5 py-2.5 capitalize">{monthLabel(k)}</td>
                  <td className="px-3 py-2.5 text-end">{r.n}</td>
                  <td className="px-3 py-2.5 text-end">{money(r.ht)}</td>
                  <td className="px-3 py-2.5 text-end">{money(r.tax)}</td>
                  <td className="px-3 py-2.5 text-end font-semibold">{money(r.ttc)}</td>
                  {pay && <td className="px-3 py-2.5 text-end text-emerald-700">{money(r.paid)}</td>}
                  {pay && <td className={cn("px-5 py-2.5 text-end", r.remaining > 0 && "text-brand-600")}>{money(r.remaining)}</td>}
                </tr>
              ))}
              <tr className="border-t-2 border-fg/10 bg-fg/[0.02] font-semibold">
                <td className="px-5 py-2.5">{tr("Total")}</td>
                <td className="px-3 py-2.5 text-end">{tot.n}</td>
                <td className="px-3 py-2.5 text-end">{money(tot.ht)}</td>
                <td className="px-3 py-2.5 text-end">{money(tot.tax)}</td>
                <td className="px-3 py-2.5 text-end">{money(tot.ttc)}</td>
                {pay && <td className="px-3 py-2.5 text-end">{money(tot.paid)}</td>}
                {pay && <td className="px-5 py-2.5 text-end">{money(tot.remaining)}</td>}
              </tr>
            </tbody>
          </table>
        </div>
      </Card>
      <div className="space-y-6">
        <Card title={type === "purchase" ? tr("Par fournisseur") : tr("Par client")} padded={false}>
          <ul className="divide-y divide-fg/[0.06]">
            {byParty.slice(0, 12).map(([name, r]) => (
              <li key={name} className="flex items-center justify-between gap-3 px-5 py-2.5 text-sm">
                <span className="min-w-0 truncate">
                  {name || "—"} <span className="text-xs text-fg/40">· {r.n}</span>
                </span>
                <span className="shrink-0 text-end tabular-nums">
                  <span className="font-semibold">{money0(r.ttc)}</span>
                  {pay && r.remaining > 0.005 && <span className="block text-xs text-brand-600">{tr("reste")} {money0(r.remaining)}</span>}
                </span>
              </li>
            ))}
          </ul>
        </Card>
        {type !== "credit" && (
          <Card title={tr("Par mode de paiement")} padded={false}>
            <ul className="divide-y divide-fg/[0.06]">
              {methods.map(([k, v]) => (
                <li key={k} className="flex items-center justify-between px-5 py-2.5 text-sm">
                  <span className="flex items-center gap-2">
                    <Icon name="wallet" className="h-4 w-4 text-fg/40" />
                    {METHODS[k] ? tr(METHODS[k]) : tr("Non précisé")}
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
