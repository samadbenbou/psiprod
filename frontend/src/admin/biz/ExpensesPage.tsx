/** Dépenses: charges (loyer, location matériel, sous-traitance…), partially paid or not, with due dates. */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router";
import { api } from "../../lib/api";
import { useGoBack } from "../../lib/go-back";
import { cn } from "../../lib/utils";
import { BarList, ChartCard, SERIES, StatTile } from "../charts";
import { MediaField } from "../media";
import { Button, Empty, Field, IconButton, Input, Modal, PageHeader, Select, Textarea, useFeedback } from "../ui";
import { CURRENCY_LABEL, METHODS, TAX_OPTIONS, dateFr, downloadCsv, money, money0, round2, today } from "./calc";
import { Menu, PartySelect, PeriodSelect, Pill, SearchInput, SkeletonRows, TableWrap, Tabs, Td, Th, Toolbar, periodOf, useSort, type Period } from "./components";
import { useBiz } from "./store";
import type { Currency, Expense } from "./types";
import { tr, trn, trNode } from "../i18n";
import { useRowSelect } from "../select";

const EXP_STATUS: Record<Expense["status"], { label: string; tone: "green" | "blue" | "amber" | "red" }> = {
  paid: { label: "Payée", tone: "green" },
  partial: { label: "Partielle", tone: "blue" },
  unpaid: { label: "À payer", tone: "amber" },
  overdue: { label: "En retard", tone: "red" },
};

export function ExpensesPage() {
  const fb = useFeedback();
  const [sp, setSp] = useSearchParams();
  const goBack = useGoBack();
  /** Opened by "Create" from another page: back there once it is added. */
  const adding = useRef(sp.get("new") === "1");
  const [rows, setRows] = useState<Expense[] | null>(null);
  // ?id=: opened from the accounting pages, whatever its date.
  const [openId, setOpenId] = useState(() => Number(sp.get("id")) || 0);
  const [period, setPeriod] = useState<Period>(() => periodOf(sp.get("id") ? "all" : "year"));
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("");
  const [tab, setTab] = useState<"all" | "unpaid" | "overdue">("all");
  const [edit, setEdit] = useState<Partial<Expense> | null>(null);

  useEffect(() => {
    if (sp.get("new") === "1") {
      setEdit({});
      const n = new URLSearchParams(sp);
      n.delete("new");
      setSp(n, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const load = useCallback(async () => {
    const qs = new URLSearchParams();
    if (period.from) qs.set("from", period.from);
    if (period.to) qs.set("to", period.to);
    try {
      setRows((await api<{ items: Expense[] }>(`admin/biz/expenses?${qs}`)).items);
    } catch (e) {
      setRows([]);
      fb.error(e);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [period.from, period.to]);
  useEffect(() => {
    setRows(null);
    void load();
  }, [load]);

  useEffect(() => {
    if (!openId || !rows) return;
    const e = rows.find((x) => x.id === openId);
    if (e) setEdit(e);
    setOpenId(0);
    setSp({}, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, openId]);

  const cats = useMemo(() => [...new Set((rows || []).map((e) => e.category).filter(Boolean))].sort(), [rows]);
  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (rows || []).filter(
      (e) => (tab === "all" || (tab === "unpaid" ? e.remaining > 0 : e.status === "overdue")) && (!cat || e.category === cat) && (!s || `${trNode(e.description)} ${e.reference} ${e.category} ${e.supplier_name || ""}`.toLowerCase().includes(s)),
    );
  }, [rows, q, cat, tab]);
  const { sorted, by } = useSort(filtered, { key: "date", dir: "desc" }, (e, k) => (k === "amount" ? e.amount_mad : k === "remaining" ? e.remaining * e.fx_rate : k === "category" ? e.category : `${e.date}${String(e.id).padStart(8, "0")}`));

  const total = (rows || []).reduce((a, e) => a + e.amount_mad, 0);
  const paid = (rows || []).reduce((a, e) => a + e.paid_amount * e.fx_rate, 0);
  const due = (rows || []).reduce((a, e) => a + e.remaining * e.fx_rate, 0);
  const overdue = (rows || []).filter((e) => e.status === "overdue");
  const byCat = useMemo(() => {
    const m = new Map<string, number>();
    for (const e of rows || []) m.set(e.category || "Autre", (m.get(e.category || "Autre") || 0) + e.amount_mad);
    return [...m.entries()].map(([label, value]) => ({ label, value: round2(value) })).sort((a, b) => b.value - a.value);
  }, [rows]);

  const remove = async (e: Expense) => {
    if (!(await fb.confirm({ title: "Supprimer cette dépense ?", text: `${e.description || e.category} — ${money(e.amount, e.currency)}`, confirmLabel: "Supprimer", danger: true }))) return;
    try {
      await api(`admin/biz/expenses/${e.id}`, { method: "DELETE" });
      fb.success("Dépense supprimée.");
      void load();
    } catch (err) {
      fb.error(err);
    }
  };
  const markPaid = async (e: Expense) => {
    try {
      await api(`admin/biz/expenses/${e.id}`, { method: "PATCH", json: { paid_amount: e.amount } });
      fb.success("Dépense marquée comme payée.");
      void load();
    } catch (err) {
      fb.error(err);
    }
  };

  const sel = useRowSelect({ rows: sorted, path: (r) => `admin/biz/expenses/${r.id}`, onDeleted: () => void load() });

  return (
    <div>
      {sel.bar}
      <PageHeader
        title={tr("Dépenses")}
        description={tr("Charges de l’agence : loyer, location de matériel de tournage, logiciels, sous-traitance, déplacements…")}
        actions={
          <>
            <Button
              icon="download"
              disabled={!sorted.length}
              onClick={() =>
                downloadCsv(
                  "depenses.csv",
                  ["Date", "Catégorie", "Description", "Fournisseur", "Référence", "Devise", "Montant TTC", "TVA %", "Payé", "Reste", "Échéance", "Mode"],
                  sorted.map((e) => [e.date, e.category, e.description, e.supplier_name, e.reference, e.currency, e.amount, e.tax_rate, e.paid_amount, e.remaining, e.due_date, METHODS[e.payment_method] || ""]),
                )
              }
            >
              {tr("Export CSV")}
            </Button>
            <Button variant="primary" icon="plus" onClick={() => setEdit({})}>
              {tr("Nouvelle dépense")}
            </Button>
          </>
        }
      />
      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile label={tr("Total des dépenses")} value={money0(total)} icon="receipt" sub={trn(rows?.length ?? 0, "{n} dépense · TTC", "{n} dépenses · TTC")} />
        <StatTile label={tr("Payé")} value={money0(paid)} icon="wallet" tone="success" />
        <StatTile label={tr("Reste à payer")} value={money0(due)} icon="coins" tone="warning" onClick={() => setTab("unpaid")} />
        <StatTile label={tr("En retard")} value={String(overdue.length)} icon="alert" tone="danger" sub={money0(overdue.reduce((a, e) => a + e.remaining * e.fx_rate, 0))} onClick={() => setTab("overdue")} />
      </div>
      <div className="grid gap-6 2xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0">
          <Tabs
            className="mb-4"
            value={tab}
            onChange={setTab}
            tabs={[
              { id: "all", label: "Toutes", count: rows?.length },
              { id: "unpaid", label: "À payer", count: (rows || []).filter((e) => e.remaining > 0).length },
              { id: "overdue", label: "En retard", count: overdue.length },
            ]}
          />
          <Toolbar>
            <SearchInput value={q} onChange={setQ} placeholder={tr("Description, référence, fournisseur…")} className="w-full sm:w-72" />
            <Select value={cat} onChange={(e) => setCat(e.target.value)} className="w-auto min-w-[180px]" aria-label={tr("Catégorie")}>
              <option value="">{tr("Toutes catégories")}</option>
              {cats.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </Select>
            <PeriodSelect value={period.key} onChange={setPeriod} />
          </Toolbar>
          {rows !== null && !sorted.length ? (
            <Empty
              icon="receipt"
              title={tr("Aucune dépense")}
              text={tr("Enregistrez vos charges pour suivre la rentabilité de l’agence.")}
              action={
                <Button variant="primary" icon="plus" onClick={() => setEdit({})}>
                  {tr("Nouvelle dépense")}
                </Button>
              }
            />
          ) : (
            <TableWrap minWidth={820}>
              <thead>
                <tr>
                  <Th {...by("date")}>{tr("Date")}</Th>
                  <Th>{tr("Description")}</Th>
                  <Th {...by("category")}>{tr("Catégorie")}</Th>
                  <Th align="right" {...by("amount")}>
                    {tr("Montant")}
                  </Th>
                  <Th align="right" {...by("remaining")}>
                    {tr("Reste")}
                  </Th>
                  <Th>{tr("Statut")}</Th>
                  <Th align="right" className="w-[90px]">
                    {tr("Actions")}
                  </Th>
                </tr>
              </thead>
              {rows === null ? (
                <SkeletonRows cols={7} />
              ) : (
                <tbody>
                  {sorted.map((e) => (
                    <tr key={e.id} {...sel.row(e)} className="hover:bg-fg/[0.015]">
                      <Td className="whitespace-nowrap text-fg/70">{dateFr(e.date)}</Td>
                      <Td className="max-w-[260px]">
                        <button type="button" onClick={() => setEdit(e)} className="block max-w-full truncate text-start font-semibold hover:text-brand-600">
                          {e.description || e.category || tr("Dépense")}
                        </button>
                        <span className="block truncate text-xs text-fg/45">{[e.supplier_name, e.reference, e.attachment ? "📎 justificatif" : ""].filter(Boolean).join(" · ")}</span>
                      </Td>
                      <Td className="text-[13px] text-fg/65">{e.category}</Td>
                      <Td align="right" className="whitespace-nowrap font-semibold">
                        {money(e.amount, e.currency)}
                      </Td>
                      <Td align="right" className={cn("whitespace-nowrap", e.remaining > 0 ? "text-brand-600" : "text-fg/30")}>
                        {e.remaining > 0 ? money(e.remaining, e.currency) : "—"}
                        {e.due_date && e.remaining > 0 && <span className="block text-[11px] text-fg/45">{tr("éch.")} {dateFr(e.due_date)}</span>}
                      </Td>
                      <Td>
                        <Pill tone={EXP_STATUS[e.status].tone}>{EXP_STATUS[e.status].label}</Pill>
                      </Td>
                      <Td align="right">
                        <div className="flex justify-end gap-0.5">
                          <IconButton icon="edit" label={tr("Modifier")} onClick={() => setEdit(e)} />
                          <Menu
                            items={[
                              ...(e.remaining > 0 ? [{ label: "Marquer comme payée", icon: "check", onClick: () => markPaid(e) }] : []),
                              ...(e.attachment ? [{ label: "Voir le justificatif", icon: "file", onClick: () => window.open(e.attachment, "_blank", "noopener") }] : []),
                              { label: "Dupliquer", icon: "duplicate", onClick: () => setEdit({ ...e, id: undefined, date: today(), paid_on: undefined, paid_amount: 0 }) },
                              { label: "", divider: true },
                              { label: "Supprimer", icon: "trash", danger: true, onClick: () => remove(e) },
                            ]}
                          />
                        </div>
                      </Td>
                    </tr>
                  ))}
                </tbody>
              )}
            </TableWrap>
          )}
        </div>
        <aside>
          <ChartCard title={tr("Par catégorie")} description={tr("Période sélectionnée, en MAD TTC.")} table={{ head: ["Catégorie", "Montant"], rows: byCat.map((c) => [c.label, money0(c.value)]) }}>
            <BarList items={byCat} format={(n) => money0(n)} color={SERIES[1]} />
          </ChartCard>
        </aside>
      </div>
      <ExpenseModal
        expense={edit}
        onClose={() => {
          adding.current = false;
          setEdit(null);
        }}
        onSaved={() => {
          setEdit(null);
          if (adding.current && goBack()) return;
          void load();
        }}
      />
    </div>
  );
}

function ExpenseModal({ expense, onClose, onSaved }: { expense: Partial<Expense> | null; onClose: () => void; onSaved: () => void }) {
  const fb = useFeedback();
  const { biz, meta } = useBiz();
  const [f, setF] = useState<Partial<Expense>>({});
  const [saving, setSaving] = useState(false);
  const [paidMode, setPaidMode] = useState<"paid" | "partial" | "unpaid">("paid");
  useEffect(() => {
    if (!expense) return;
    const init: Partial<Expense> = { date: today(), category: "", description: "", reference: "", amount: 0, tax_rate: biz?.tax_rate ?? 20, currency: "MAD", fx_rate: 1, payment_method: "transfer", paid_amount: 0, due_date: null, attachment: "", notes: "", supplier_id: null, ...expense, paid_on: expense.id ? expense.paid_on || expense.date : expense.date || today() };
    setF(init);
    setPaidMode(!expense.id ? "paid" : (init.paid_amount || 0) >= (init.amount || 0) ? "paid" : (init.paid_amount || 0) > 0 ? "partial" : "unpaid");
  }, [expense, biz]);
  const set = <K extends keyof Expense>(k: K, v: Expense[K]) => setF((x) => ({ ...x, [k]: v }));
  // Money added to a saved expense left today, unless another date is typed.
  const setMode = (m: typeof paidMode) => {
    setPaidMode(m);
    if (f.id && m !== "unpaid" && m !== paidMode) set("paid_on", today());
  };
  /** An expense is paid on its own date until someone says otherwise. */
  const setDate = (date: string) => setF((x) => ({ ...x, date, ...(x.paid_on === x.date ? { paid_on: date } : {}) }));
  const save = async () => {
    if (!(Number(f.amount) > 0)) {
      fb.error(new Error("Saisissez un montant."));
      return;
    }
    setSaving(true);
    try {
      const body = { ...f, paid_amount: paidMode === "paid" ? f.amount : paidMode === "unpaid" ? 0 : f.paid_amount };
      if (f.id) await api(`admin/biz/expenses/${f.id}`, { method: "PUT", json: body });
      else await api("admin/biz/expenses", { method: "POST", json: body });
      fb.success("Dépense enregistrée.");
      onSaved();
    } catch (e) {
      fb.error(e);
    } finally {
      setSaving(false);
    }
  };
  const ht = f.amount ? round2((f.amount || 0) / (1 + (f.tax_rate || 0) / 100)) : 0;
  return (
    <Modal
      open={!!expense}
      onClose={onClose}
      size="lg"
      title={f.id ? tr("Modifier la dépense") : tr("Nouvelle dépense")}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {tr("Annuler")}
          </Button>
          <Button variant="primary" icon="check" loading={saving} onClick={save}>
            {tr("Enregistrer")}
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={tr("Date")} required>
          <Input type="date" value={f.date || ""} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label={tr("Catégorie")}>
          <Select value={f.category || ""} onChange={(e) => set("category", e.target.value)}>
            <option value="">—</option>
            {(biz?.expense_categories || []).map((c) => (
              <option key={c}>{c}</option>
            ))}
            {f.category && !(biz?.expense_categories || []).includes(f.category) && <option>{f.category}</option>}
          </Select>
        </Field>
        <Field label={tr("Description")} className="sm:col-span-2">
          <Input value={f.description || ""} onChange={(e) => set("description", e.target.value)} placeholder={tr("Ex. Location caméra FX6 — tournage Auto Hall")} />
        </Field>
        <Field label={tr("Fournisseur")} className="sm:col-span-2">
          <PartySelect kind="suppliers" value={f.supplier_id ?? null} onChange={(id) => set("supplier_id", id)} allowEmpty="— Aucun —" placeholder={tr("— Aucun —")} />
        </Field>
        <Field label={tr("Montant TTC")} required hint={f.tax_rate ? tr("Soit {ht} HT + TVA {tva}", { ht: money(ht, f.currency), tva: money(round2((f.amount || 0) - ht), f.currency) }) : undefined}>
          <Input type="number" step="0.01" min={0} value={f.amount ?? 0} onChange={(e) => set("amount", Number(e.target.value))} />
        </Field>
        <Field label={tr("TVA récupérable")}>
          <Select value={f.tax_rate === 0 ? "0" : String(f.tax_rate ?? 20)} onChange={(e) => set("tax_rate", e.target.value === "x" ? 0 : Number(e.target.value))}>
            {TAX_OPTIONS.map((o) => (
              <option key={o.value} value={o.value === "x" ? "0" : o.value}>
                {o.value === "x" ? tr("Sans TVA") : o.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={tr("Devise")}>
          <Select value={f.currency || "MAD"} onChange={(e) => setF((x) => ({ ...x, currency: e.target.value as Currency, fx_rate: e.target.value === "MAD" ? 1 : biz?.fx[e.target.value] || 1 }))}>
            {(meta?.currencies || ["MAD"]).map((c) => (
              <option key={c} value={c}>
                {tr(CURRENCY_LABEL[c] || c)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={tr("Référence / N° de facture fournisseur")}>
          <Input value={f.reference || ""} onChange={(e) => set("reference", e.target.value)} />
        </Field>
        <Field label={tr("Règlement")} className="sm:col-span-2">
          <div className="grid grid-cols-3 gap-1 rounded-lg bg-fg/[0.05] p-1">
            {(
              [
                ["paid", "Payée"],
                ["partial", "Partielle"],
                ["unpaid", "À payer"],
              ] as const
            ).map(([k, l]) => (
              <button key={k} type="button" onClick={() => setMode(k)} className={cn("h-8 rounded-md text-sm font-medium", paidMode === k ? "bg-surface shadow-sm" : "text-fg/55")}>
                {l}
              </button>
            ))}
          </div>
        </Field>
        {paidMode === "partial" && (
          <Field label={tr("Montant déjà payé")}>
            <Input type="number" step="0.01" min={0} max={f.amount} value={f.paid_amount ?? 0} onChange={(e) => setF((x) => ({ ...x, paid_amount: Number(e.target.value), ...(x.id ? { paid_on: today() } : {}) }))} />
          </Field>
        )}
        {paidMode !== "unpaid" && (
          <Field label={tr("Mode de paiement")}>
            <Select value={f.payment_method || ""} onChange={(e) => set("payment_method", e.target.value)}>
              {Object.entries(METHODS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </Select>
          </Field>
        )}
        {paidMode !== "unpaid" && (
          <Field label={tr("Date du paiement")} hint={paidMode === "partial" ? tr("Du dernier paiement.") : undefined}>
            <Input type="date" value={f.paid_on || ""} onChange={(e) => set("paid_on", e.target.value)} />
          </Field>
        )}
        {paidMode !== "paid" && (
          <Field label={tr("Échéance")}>
            <Input type="date" value={f.due_date || ""} onChange={(e) => set("due_date", e.target.value || null)} />
          </Field>
        )}
        <div className="sm:col-span-2">
          <MediaField label={tr("Justificatif (photo ou PDF)")} value={f.attachment || ""} onChange={(v) => set("attachment", v)} kind="any" aspect="aspect-[3/1]" fit="contain" />
        </div>
        <Field label={tr("Notes")} className="sm:col-span-2">
          <Textarea rows={2} value={f.notes || ""} onChange={(e) => set("notes", e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}
