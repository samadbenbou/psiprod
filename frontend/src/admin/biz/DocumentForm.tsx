/** Nouvelle facture / devis / avoir / BL / bon de commande — and edit mode. */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router";
import { api } from "../../lib/api";
import { useGoBack } from "../../lib/go-back";
import { cn } from "../../lib/utils";
import { Button, Card, Field, Icon, IconButton, Input, Loading, Modal, PageHeader, Select, Textarea, Toggle, useFeedback, useUnsavedWarning } from "../ui";
import {
  CURRENCY_LABEL,
  DOC_META,
  METHODS,
  TAX_OPTIONS,
  addDays,
  amount,
  amountInWords,
  computeTotals,
  endOfMonth,
  lineNet,
  money,
  newKey,
  pct,
  qty as fmtQty,
  round2,
  taxValue,
  today,
} from "./calc";
import { AiLinesBox, useDocLang, writeLines, type AiLine } from "./DocumentAi";
import { PartySelect, Pill, docLabel } from "./components";
import { useBiz } from "./store";
import type { BizDoc, Currency, DocOptions, DocType, Item, Line, Party, Staff, TaxMode } from "./types";
import { useAiEnabled } from "../ai";
import { useAdmin } from "../context";
import { tr, trn, trNode } from "../i18n";
import { usePrefill, type DocPrefill } from "../assistant/store";

type Form = {
  number: string;
  client_id: number | null;
  supplier_id: number | null;
  staff_id: number | null;
  invoice_id: number | null;
  date: string;
  due_date: string;
  subject: string;
  po_number: string;
  payment_method: string;
  currency: Currency;
  fx_rate: number;
  tax_mode: TaxMode;
  lines: Line[];
  discount_type: "percent" | "amount";
  discount_value: number;
  status: string;
  notes: string;
  terms: string;
  options: DocOptions;
};

const STATUS_CHOICES: Record<DocType, { value: string; label: string }[]> = {
  quote: [
    { value: "draft", label: "Brouillon" },
    { value: "sent", label: "Envoyé" },
    { value: "accepted", label: "Accepté" },
    { value: "refused", label: "Refusé" },
    { value: "invoiced", label: "Facturé" },
  ],
  invoice: [
    { value: "draft", label: "Brouillon" },
    { value: "pending", label: "En attente" },
    { value: "unpaid", label: "Non payée" },
    { value: "paid", label: "Payée (solde enregistré automatiquement)" },
    { value: "cancelled", label: "Annulée" },
  ],
  credit: [
    { value: "draft", label: "Brouillon" },
    { value: "validated", label: "Validé" },
    { value: "cancelled", label: "Annulé" },
  ],
  delivery: [
    { value: "pending", label: "À livrer" },
    { value: "delivered", label: "Livré" },
    { value: "invoiced", label: "Facturé" },
    { value: "cancelled", label: "Annulé" },
  ],
  purchase: [
    { value: "draft", label: "Brouillon" },
    { value: "ordered", label: "Commandé" },
    { value: "received", label: "Reçu (entrée en stock)" },
    { value: "cancelled", label: "Annulé" },
  ],
};

const DEFAULT_STATUS: Record<DocType, string> = { quote: "draft", invoice: "pending", credit: "validated", delivery: "pending", purchase: "ordered" };

const emptyLine = (rate: number): Line => ({ kind: "item", item_id: null, ref: "", name: "", description: "", qty: 1, unit: "", price: 0, discount: 0, tax_rate: rate, exempt: false, _k: newKey() });

export function DocumentForm({ type }: { type: DocType }) {
  const { id } = useParams();
  const editId = id ? Number(id) : null;
  const [sp] = useSearchParams();
  const nav = useNavigate();
  const goBack = useGoBack();
  const fb = useFeedback();
  const { can, has } = useAdmin();
  const ai = useAiEnabled() === true && has("ai");
  const { biz, meta } = useBiz();
  const m = DOC_META[type];
  const isPurchase = type === "purchase";

  const [form, setForm] = useState<Form | null>(null);
  const [initial, setInitial] = useState("");
  const [autoNumber, setAutoNumber] = useState("");
  const [editNumber, setEditNumber] = useState(false);
  const [showDue, setShowDue] = useState(true);
  const [tried, setTried] = useState(false);
  const [saving, setSaving] = useState(false);
  const [picker, setPicker] = useState(false);
  const [items, setItems] = useState<Item[]>([]);
  const [staff, setStaff] = useState<Staff[]>([]);
  const [invoices, setInvoices] = useState<BizDoc[]>([]);
  const [party, setParty] = useState<Party | null>(null);
  const [existing, setExisting] = useState<BizDoc | null>(null);

  // lines written by the AI: the line being written, and what each line held before
  const [aiLang, setAiLang] = useDocLang();
  const [writing, setWriting] = useState<string | null>(null);
  const [before, setBefore] = useState<Record<string, Line>>({});

  // initial load
  useEffect(() => {
    if (!biz) return;
    let alive = true;
    (async () => {
      try {
        const [it, st] = await Promise.all([
          api<{ items: Item[] }>("admin/biz/items").catch(() => ({ items: [] as Item[] })),
          can("staff") ? api<{ items: Staff[] }>("admin/biz/staff").catch(() => ({ items: [] as Staff[] })) : { items: [] as Staff[] },
        ]);
        if (!alive) return;
        setItems(it.items);
        setStaff(st.items.filter((s) => s.status !== "left"));
        if (editId) {
          const r = await api<{ item: BizDoc; party: Party }>(`admin/biz/documents/${editId}`);
          if (!alive) return;
          const d = r.item;
          setExisting(d);
          setParty(r.party);
          const f: Form = {
            number: d.number,
            client_id: d.client_id,
            supplier_id: d.supplier_id,
            staff_id: d.staff_id,
            invoice_id: d.invoice_id,
            date: d.date,
            due_date: d.due_date || "",
            subject: d.subject,
            po_number: d.po_number,
            payment_method: d.payment_method,
            currency: d.currency,
            fx_rate: d.fx_rate,
            tax_mode: d.tax_mode,
            lines: (d.lines || []).map((l) => ({ ...l, _k: newKey() })),
            discount_type: d.discount_type,
            discount_value: d.discount_value,
            status: d.status,
            notes: d.notes || "",
            terms: d.terms || "",
            options: d.options || {},
          };
          setForm(f);
          setInitial(JSON.stringify(f));
          setShowDue(!!d.due_date);
        } else {
          const date = today();
          const n = await api<{ number: string }>(`admin/biz/documents/next-number?type=${type}&date=${date}`).catch(() => ({ number: "" }));
          if (!alive) return;
          setAutoNumber(n.number);
          const clientParam = Number(sp.get("client")) || null;
          const terms = type === "quote" ? biz.footer.quote_terms : type === "invoice" ? biz.footer.terms : "";
          const f: Form = {
            number: "",
            client_id: isPurchase ? null : clientParam,
            supplier_id: isPurchase ? Number(sp.get("supplier")) || null : null,
            staff_id: null,
            invoice_id: null,
            date,
            due_date: type === "delivery" || type === "credit" ? "" : addDays(date, type === "quote" ? biz.quote_validity : biz.payment_terms),
            subject: sp.get("subject")?.slice(0, 190) ?? "",
            po_number: "",
            payment_method: type === "delivery" || type === "credit" ? "" : "transfer",
            currency: biz.currency,
            fx_rate: 1,
            tax_mode: biz.price_mode,
            lines: [emptyLine(biz.tax_rate)],
            discount_type: "percent",
            discount_value: 0,
            status: DEFAULT_STATUS[type],
            notes: biz.footer.notes || "",
            terms,
            options: { show_signature: true, restock: false, hide_prices: false, deposit: type === "quote" ? 0 : 0 },
          };
          setForm(f);
          setInitial(JSON.stringify(f));
          setShowDue(type !== "delivery" && type !== "credit");
        }
      } catch (e) {
        fb.error(e);
      }
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [biz, editId, type]);

  // credit notes: invoices of the client
  useEffect(() => {
    if (type !== "credit" || !form?.client_id) return setInvoices([]);
    api<{ items: BizDoc[] }>(`admin/biz/documents?type=invoice&client_id=${form.client_id}`)
      .then((r) => setInvoices(r.items.filter((d) => d.status !== "cancelled" && d.status !== "draft")))
      .catch(() => setInvoices([]));
  }, [type, form?.client_id]);

  const dirty = !!form && JSON.stringify(form) !== initial;
  useUnsavedWarning(dirty && !saving);

  const set = useCallback(<K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => (f ? { ...f, [k]: v } : f)), []);
  // Quote / invoice prepared by the assistant ("Modifier"): applied to a new document only.
  const prefillKind = type === "invoice" ? "invoice" : "quote";
  usePrefill<DocPrefill>(prefillKind, !!form && !editId && type === prefillKind, (d) =>
    setForm((f) =>
      f
        ? {
            ...f,
            ...d,
            date: d.date || f.date,
            due_date: d.due_date || f.due_date,
            notes: d.notes || f.notes,
            lines: d.lines?.length ? d.lines.map((l) => ({ ...emptyLine(biz?.tax_rate ?? 20), ...l, _k: newKey() })) : f.lines,
          }
        : f,
    ),
  );
  const setLine = (i: number, patch: Partial<Line>) => setForm((f) => (f ? { ...f, lines: f.lines.map((l, j) => (j === i ? { ...l, ...patch } : l)) } : f));
  const removeLine = (i: number) => setForm((f) => (f ? { ...f, lines: f.lines.filter((_, j) => j !== i) } : f));
  const moveLine = (i: number, d: number) =>
    setForm((f) => {
      if (!f) return f;
      const lines = [...f.lines];
      const j = i + d;
      if (j < 0 || j >= lines.length) return f;
      [lines[i], lines[j]] = [lines[j], lines[i]];
      return { ...f, lines };
    });
  const addLine = (l: Line) =>
    setForm((f) => {
      if (!f) return f;
      // replace the initial empty line instead of appending after it
      const lines = f.lines.length === 1 && f.lines[0].kind === "item" && !f.lines[0].name && !f.lines[0].item_id && !f.lines[0].price ? [] : f.lines;
      return { ...f, lines: [...lines, { ...l, _k: newKey() }] };
    });

  const fromItem = (it: Item): Line => {
    const rate = it.tax_exempt ? 0 : it.tax_rate;
    const base = isPurchase && it.cost > 0 ? it.cost : it.price;
    const price = form?.tax_mode === "ttc" ? round2(base * (1 + rate / 100)) : base;
    return { kind: "item", item_id: it.id, ref: it.ref, name: it.name, description: it.description || "", qty: 1, unit: it.unit, price, discount: 0, tax_rate: rate, exempt: it.tax_exempt };
  };

  /** The price is the one that was typed in the title, otherwise 0. */
  const fromAi = (a: AiLine): Line => ({ ...emptyLine(biz?.tax_rate ?? 20), ...a });
  const noPrice = (lines: Line[]) => (type === "delivery" ? 0 : lines.filter((l) => !l.price).length);

  /** The whole document from one title. */
  const fillAll = async (text: string) => {
    try {
      const r = await writeLines(text, "document", aiLang);
      const lines = r.lines.map(fromAi);
      lines.forEach(addLine);
      setForm((f) => (f && !f.subject.trim() ? { ...f, subject: r.subject } : f));
      const left = noPrice(lines);
      fb.success(tr("Lignes ajoutées : {n}.", { n: lines.length }) + (left ? ` ${tr("Prix à compléter : {n}.", { n: left })}` : ""));
      return true;
    } catch (e) {
      fb.error(e);
      return false;
    }
  };

  /** One line from the title typed in its designation. What the user already filled in (price, quantity) is kept. */
  const fillLine = async (l: Line) => {
    const key = l._k;
    if (!key || writing || !l.name.trim()) return;
    setWriting(key);
    try {
      const n = fromAi((await writeLines(l.name, "line", aiLang)).lines[0]);
      setForm((f) =>
        f
          ? {
              ...f,
              lines: f.lines.map((x) => (x._k === key ? { ...x, name: n.name, description: n.description, qty: x.qty && x.qty !== 1 ? x.qty : n.qty, unit: x.unit || n.unit, price: x.price || n.price } : x)),
            }
          : f,
      );
      setBefore((b) => ({ ...b, [key]: l }));
    } catch (e) {
      fb.error(e);
    } finally {
      setWriting(null);
    }
  };
  const undoLine = (key: string) => {
    const { name, description } = before[key];
    setForm((f) => (f ? { ...f, lines: f.lines.map((x) => (x._k === key ? { ...x, name, description } : x)) } : f));
    setBefore(({ [key]: _, ...rest }) => rest);
  };

  const totals = useMemo(() => (form ? computeTotals(form.lines, form.tax_mode, form.discount_type, form.discount_value) : null), [form]);
  const itemById = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);

  const switchMode = (mode: TaxMode) => {
    if (!form || mode === form.tax_mode) return;
    const conv = (l: Line) => {
      if (l.kind !== "item") return l;
      const r = l.exempt ? 0 : l.tax_rate || 0;
      return { ...l, price: mode === "ttc" ? round2((l.price || 0) * (1 + r / 100)) : round2((l.price || 0) / (1 + r / 100)) };
    };
    setForm({ ...form, tax_mode: mode, lines: form.lines.map(conv) });
    fb.success(mode === "ttc" ? "Mode simplifié : les prix saisis sont TTC (TVA incluse)." : "Mode classique : les prix saisis sont HT.");
  };

  const errors = useMemo(() => {
    if (!form) return [] as string[];
    const e: string[] = [];
    if (isPurchase ? !form.supplier_id : !form.client_id) e.push(isPurchase ? "Fournisseur" : "Client");
    if (!form.date) e.push("Date");
    if (!form.lines.some((l) => l.kind === "item" && (l.name.trim() || l.item_id))) e.push("Au moins une ligne");
    return e;
  }, [form, isPurchase]);

  const save = async () => {
    if (!form) return;
    setTried(true);
    if (errors.length) {
      fb.error(new Error(tr("À compléter : {list}.", { list: errors.map((x) => tr(x)).join(", ") })));
      return;
    }
    setSaving(true);
    try {
      const body = {
        ...form,
        type,
        number: editNumber || editId ? form.number : "",
        due_date: showDue ? form.due_date : "",
        lines: form.lines.map(({ _k, ...l }) => l),
        // Quote made from a deal of the CRM: the deal follows it.
        ...(type === "quote" && !editId && Number(sp.get("deal")) ? { deal_id: Number(sp.get("deal")) } : {}),
      };
      const r = editId
        ? await api<{ item: BizDoc }>(`admin/biz/documents/${editId}`, { method: "PUT", json: body })
        : await api<{ item: BizDoc }>("admin/biz/documents", { method: "POST", json: body });
      setInitial(JSON.stringify(form));
      fb.success(tr(editId ? "Document enregistré : {doc} {number}" : "Document créé : {doc} {number}", { doc: docLabel(type), number: r.item.number }));
      if (editId) nav(`${m.path}/${editId}`);
      else goBack(m.path);
    } catch (e) {
      fb.error(e);
    } finally {
      setSaving(false);
    }
  };

  // Ctrl/⌘ + S
  const saveRef = useRef(save);
  saveRef.current = save;
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void saveRef.current();
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  if (!biz || !meta || !form || !totals) return <Loading label={tr("Chargement du formulaire…")} />;

  const title = editId ? `${docLabel(type)} ${existing?.number || ""}` : `Nouveau${type === "invoice" ? "elle" : ""} ${m.label.toLowerCase()}`.replace("Nouveauelle", "Nouvelle");
  const partyMissing = tried && (isPurchase ? !form.supplier_id : !form.client_id);
  const hidePrices = type === "delivery" && !!form.options.hide_prices;
  const stockOut = type === "invoice" || type === "delivery";

  return (
    <div className="pb-24">
      <PageHeader
        title={title}
        back={editId ? `${m.path}/${editId}` : m.path}
        description={editId ? tr("Modifiez le document puis enregistrez. Les paiements déjà enregistrés sont conservés.") : tr("Les totaux, la TVA et le montant en lettres sont calculés en direct.")}
        actions={
          <>
            <Button variant="ghost" onClick={() => nav(editId ? `${m.path}/${editId}` : m.path)}>
              {tr("Annuler")}
            </Button>
            <Button variant="primary" icon="check" loading={saving} onClick={() => save()}>
              {tr("Enregistrer")}
            </Button>
          </>
        }
      />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-6">
          {/* ---------------------------------------------------- header fields */}
          <Card title={tr("Informations")}>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <Field label={tr("Numéro")} hint={!editId && !editNumber ? tr("Attribué automatiquement à l’enregistrement.") : undefined}>
                <div className="flex gap-1.5">
                  <Input
                    value={editId || editNumber ? form.number : autoNumber}
                    disabled={!editId && !editNumber}
                    onChange={(e) => set("number", e.target.value)}
                    className="font-mono"
                  />
                  {!editId && (
                    <IconButton
                      icon={editNumber ? "refresh" : "edit"}
                      label={editNumber ? tr("Revenir à la numérotation automatique") : tr("Saisir un numéro manuellement")}
                      className="h-10 w-10 shrink-0 border border-fg/[0.12]"
                      onClick={() => {
                        setEditNumber((v) => !v);
                        set("number", editNumber ? "" : autoNumber);
                      }}
                    />
                  )}
                </div>
              </Field>
              <Field label={isPurchase ? tr("Fournisseur") : tr("Client")} required className="lg:col-span-2" hint={partyMissing ? <span className="text-brand-600">{tr("Ce champ est obligatoire.")}</span> : undefined}>
                <PartySelect
                  kind={isPurchase ? "suppliers" : "clients"}
                  value={isPurchase ? form.supplier_id : form.client_id}
                  invalid={partyMissing}
                  required
                  onChange={(pid, p) => {
                    setParty(p);
                    setForm((f) => {
                      if (!f) return f;
                      const next = { ...f, [isPurchase ? "supplier_id" : "client_id"]: pid } as Form;
                      if (p && !editId) {
                        if (!isPurchase && p.currency && p.currency !== f.currency) {
                          next.currency = p.currency;
                          next.fx_rate = p.currency === "MAD" ? 1 : biz.fx[p.currency] || 1;
                        }
                        if ((type === "invoice" || type === "purchase") && f.due_date) next.due_date = addDays(f.date, p.payment_terms ?? biz.payment_terms);
                      }
                      return next;
                    });
                  }}
                />
              </Field>
              <Field label={tr("Date")} required>
                <Input type="date" value={form.date} onChange={(e) => set("date", e.target.value)} />
              </Field>
              <div className="sm:col-span-2">
                {showDue ? (
                  <Field
                    label={
                      <span className="flex items-center justify-between gap-2">
                        {type === "quote" ? tr("Valable jusqu’au") : type === "delivery" ? tr("Date de livraison") : tr("Échéance")}
                        <button type="button" className="text-xs font-normal text-fg/45 hover:text-fg" onClick={() => setShowDue(false)}>
                          {tr("Retirer")}
                        </button>
                      </span>
                    }
                  >
                    <div className="flex flex-wrap gap-1.5">
                      <Input type="date" value={form.due_date} min={form.date} onChange={(e) => set("due_date", e.target.value)} className="w-auto min-w-[160px] flex-1" />
                      {[
                        ["À réception", 0],
                        ["15 j", 15],
                        ["30 j", 30],
                        ["45 j", 45],
                        ["60 j", 60],
                      ].map(([label, d]) => (
                        <button
                          key={label}
                          type="button"
                          onClick={() => set("due_date", addDays(form.date, Number(d)))}
                          className={cn("h-10 rounded-lg border border-fg/[0.1] px-2.5 text-[13px] hover:bg-fg/5", form.due_date === addDays(form.date, Number(d)) && "border-fg bg-fg text-surface hover:bg-fg")}
                        >
                          {Number(d) ? tr("{n} j", { n: Number(d) }) : tr(String(label))}
                        </button>
                      ))}
                      <button type="button" onClick={() => set("due_date", endOfMonth(addDays(form.date, 30)))} className="h-10 rounded-lg border border-fg/[0.1] px-2.5 text-[13px] hover:bg-fg/5">
                        {tr("30 j fin de mois")}
                      </button>
                    </div>
                  </Field>
                ) : (
                  <Field label=" ">
                    <button
                      type="button"
                      onClick={() => {
                        setShowDue(true);
                        if (!form.due_date) set("due_date", addDays(form.date, type === "quote" ? biz.quote_validity : party?.payment_terms ?? biz.payment_terms));
                      }}
                      className="inline-flex h-10 items-center gap-2 rounded-lg border border-dashed border-fg/20 px-3 text-sm text-fg/60 hover:border-fg/40 hover:text-fg"
                    >
                      <Icon name="calendar" className="h-4 w-4" /> {tr("Ajouter")} {type === "quote" ? tr("une date de validité") : type === "delivery" ? tr("une date de livraison") : tr("une échéance")}
                    </button>
                  </Field>
                )}
              </div>
              <Field label={tr("Objet")} className="sm:col-span-2 lg:col-span-3">
                <Input value={form.subject} onChange={(e) => set("subject", e.target.value)} placeholder={tr("Ex. Tournage film institutionnel — 2 jours")} />
              </Field>
              <Field label={isPurchase ? tr("Réf. fournisseur") : tr("N° bon de commande client")}>
                <Input value={form.po_number} onChange={(e) => set("po_number", e.target.value)} />
              </Field>
              {type !== "delivery" && (
                <Field label={tr("Mode de paiement")}>
                  <Select value={form.payment_method} onChange={(e) => set("payment_method", e.target.value)}>
                    <option value="">—</option>
                    {Object.entries(METHODS).map(([k, v]) => (
                      <option key={k} value={k}>
                        {tr(v)}
                      </option>
                    ))}
                  </Select>
                </Field>
              )}
              <Field label={tr("Statut")}>
                <Select value={form.status} onChange={(e) => set("status", e.target.value)}>
                  {STATUS_CHOICES[type].map((s) => (
                    <option key={s.value} value={s.value}>
                      {trNode(s.label)}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label={tr("Devise")}>
                <Select
                  value={form.currency}
                  onChange={(e) => {
                    const c = e.target.value as Currency;
                    setForm({ ...form, currency: c, fx_rate: c === "MAD" ? 1 : biz.fx[c] || 1 });
                  }}
                >
                  {meta.currencies.map((c) => (
                    <option key={c} value={c}>
                      {tr(CURRENCY_LABEL[c] || c)}
                    </option>
                  ))}
                </Select>
              </Field>
              {form.currency !== "MAD" && (
                <Field label={`Taux : 1 ${form.currency} = … MAD`} hint={tr("Sert à convertir le chiffre d’affaires en MAD dans les statistiques.")}>
                  <Input type="number" step="0.0001" min={0} value={form.fx_rate} onChange={(e) => set("fx_rate", Number(e.target.value))} />
                </Field>
              )}
              {staff.length > 0 && (
                <Field label={tr("Responsable du dossier")}>
                  <Select value={form.staff_id ?? ""} onChange={(e) => set("staff_id", Number(e.target.value) || null)}>
                    <option value="">—</option>
                    {staff.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                        {s.role ? ` — ${s.role}` : ""}
                      </option>
                    ))}
                  </Select>
                </Field>
              )}
              {type === "credit" && (
                <Field label={tr("Facture d’origine")} hint={tr("L’avoir validé vient en déduction du reste à payer de cette facture.")} className="sm:col-span-2">
                  <Select value={form.invoice_id ?? ""} onChange={(e) => set("invoice_id", Number(e.target.value) || null)}>
                    <option value="">{tr("— Avoir non rattaché (crédit client) —")}</option>
                    {invoices.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.number} — {money(d.total, d.currency)} {tr("— reste")} {money(d.remaining, d.currency)}
                      </option>
                    ))}
                  </Select>
                </Field>
              )}
            </div>
          </Card>

          {/* ---------------------------------------------------- lines */}
          <Card
            title={tr("Lignes")}
            description={form.tax_mode === "ttc" ? tr("Mode simplifié — prix unitaires TTC (TVA incluse).") : tr("Mode classique — prix unitaires HT.")}
            actions={
              <div className="grid grid-cols-2 gap-1 rounded-lg bg-fg/[0.05] p-1 text-[13px]">
                {(["ht", "ttc"] as const).map((mo) => (
                  <button key={mo} type="button" onClick={() => switchMode(mo)} className={cn("h-7 rounded-md px-3 font-medium", form.tax_mode === mo ? "bg-surface shadow-sm" : "text-fg/55 hover:text-fg")}>
                    {mo === "ht" ? tr("Prix HT") : tr("Prix TTC")}
                  </button>
                ))}
              </div>
            }
            padded={false}
          >
            {ai && <AiLinesBox lang={aiLang} onLang={setAiLang} onFill={fillAll} />}
            <ol className="divide-y divide-fg/[0.06] border-t border-fg/[0.06]">
              {form.lines.map((l, i) => {
                const it = l.item_id ? itemById.get(l.item_id) : undefined;
                const short = stockOut && it?.track_stock && (l.qty || 0) > it.stock;
                if (l.kind !== "item") {
                  return (
                    <li key={l._k || i} className="flex items-center gap-2 bg-fg/[0.015] px-3 py-2.5 sm:px-4">
                      <Mover i={i} n={form.lines.length} move={moveLine} />
                      <Pill tone={l.kind === "section" ? "violet" : "neutral"} dot={false}>
                        {l.kind === "section" ? tr("Titre") : tr("Note")}
                      </Pill>
                      <Input value={l.name} onChange={(e) => setLine(i, { name: e.target.value })} placeholder={l.kind === "section" ? tr("Ex. Phase 1 — Pré-production") : tr("Texte libre affiché sur le document")} className={cn("h-9 min-w-0 flex-1", l.kind === "section" && "font-semibold")} aria-label={l.kind === "section" ? tr("Titre de section") : tr("Note")} />
                      <IconButton icon="trash" label={tr("Supprimer la ligne")} onClick={() => removeLine(i)} />
                    </li>
                  );
                }
                const lineTotal = lineNet(l);
                const nameMissing = tried && !l.name.trim() && !l.item_id;
                const lbl = "mb-1 block text-[11px] font-medium uppercase tracking-wide text-fg/45";
                return (
                  <li key={l._k || i} className="flex gap-2 px-3 py-3.5 sm:px-4">
                    <Mover i={i} n={form.lines.length} move={moveLine} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <Input value={l.name} onChange={(e) => setLine(i, { name: e.target.value })} placeholder={tr("Désignation de l’article ou de la prestation")} className={cn("h-10 min-w-0 flex-1 font-medium", nameMissing && "border-brand")} dir="auto" onKeyDown={(e) => {
                          if (!ai || e.key !== "Enter" || e.nativeEvent.isComposing || l.description?.trim()) return;
                          e.preventDefault();
                          void fillLine(l);
                        }} aria-label={tr("Désignation")} aria-invalid={nameMissing || undefined} />
                        {ai && (
                          <Button className="shrink-0 !px-3 text-brand" icon="sparkles" loading={!!l._k && writing === l._k} disabled={!l.name.trim() || !!writing} onClick={() => void fillLine(l)} title={tr("Écrire la désignation avec l’IA")} aria-label={tr("Écrire la désignation avec l’IA")}>
                            <span className="hidden sm:inline">{tr("IA")}</span>
                          </Button>
                        )}
                      </div>
                      <Textarea rows={Math.min(6, Math.ceil((l.description || "").length / 60) || 1)} value={l.description || ""} onChange={(e) => setLine(i, { description: e.target.value })} placeholder={tr("Description / remarque de ligne (facultatif)")} className="mt-1.5 min-h-[36px] text-[13px] [field-sizing:content]" aria-label={tr("Description de la ligne")} />
                      {l._k && before[l._k] && (
                        <button type="button" onClick={() => undoLine(l._k!)} className="mt-1 inline-flex items-center gap-1.5 py-1 text-xs font-medium text-fg/55 hover:text-fg">
                          <Icon name="refresh" className="h-3.5 w-3.5" /> {tr("Remettre mon texte")}
                        </button>
                      )}
                      {(l.ref || it?.track_stock) && (
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-[11.5px] text-fg/45">
                          {l.ref && <span className="font-mono">{l.ref}</span>}
                          {it?.track_stock && (
                            <span className={cn(short && "font-semibold text-brand-600")}>
                              {tr("Stock :")} {fmtQty(it.stock)} {it.unit}
                              {short && tr(" — insuffisant")}
                            </span>
                          )}
                        </div>
                      )}
                      <div className={cn("mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-3", !hidePrices && "2xl:grid-cols-[90px_110px_minmax(110px,1fr)_90px_120px_minmax(110px,1fr)]")}>
                        <label className="block">
                          <span className={lbl}>{tr("Qté")}</span>
                          <Input type="number" step="any" min={0} value={l.qty ?? 0} onChange={(e) => setLine(i, { qty: Number(e.target.value) })} className="h-9 text-end tabular-nums" />
                        </label>
                        <label className="block">
                          <span className={lbl}>{tr("Unité")}</span>
                          <Input value={l.unit || ""} onChange={(e) => setLine(i, { unit: e.target.value })} placeholder={tr("u., jour…")} className="h-9" />
                        </label>
                        {!hidePrices && (
                          <>
                            <label className="block">
                              <span className={lbl}>P.U. {form.tax_mode === "ttc" ? tr("TTC") : tr("HT")}</span>
                              <Input type="number" step="0.01" value={l.price ?? 0} onChange={(e) => setLine(i, { price: Number(e.target.value) })} className="h-9 text-end tabular-nums" />
                            </label>
                            <label className="block">
                              <span className={lbl}>{tr("Remise %")}</span>
                              <Input type="number" step="any" min={0} max={100} value={l.discount ?? 0} onChange={(e) => setLine(i, { discount: Math.min(100, Math.max(0, Number(e.target.value))) })} className="h-9 text-end tabular-nums" />
                            </label>
                            <label className="block">
                              <span className={lbl}>{tr("TVA")}</span>
                              <Select value={taxValue(l)} onChange={(e) => (e.target.value === "x" ? setLine(i, { exempt: true, tax_rate: 0 }) : setLine(i, { exempt: false, tax_rate: Number(e.target.value) }))} className="h-9">
                                {TAX_OPTIONS.map((o) => (
                                  <option key={o.value} value={o.value}>
                                    {trNode(o.label)}
                                  </option>
                                ))}
                              </Select>
                            </label>
                            <div>
                              <span className={lbl}>{tr("Total")} {form.tax_mode === "ttc" ? tr("TTC") : tr("HT")}</span>
                              <p className="flex h-9 items-center justify-end rounded-lg bg-fg/[0.04] px-3 font-semibold tabular-nums" aria-live="polite">
                                {amount(lineTotal)}
                              </p>
                            </div>
                          </>
                        )}
                      </div>
                    </div>
                    <div className="pt-1">
                      <IconButton icon="trash" label={tr("Supprimer la ligne")} onClick={() => removeLine(i)} disabled={form.lines.length === 1} />
                    </div>
                  </li>
                );
              })}
            </ol>
            <div className="flex flex-wrap gap-2 border-t border-fg/[0.06] p-4">
              <Button variant="dark" icon="box" onClick={() => setPicker(true)}>
                {tr("Ajouter depuis le catalogue")}
              </Button>
              <Button icon="plus" onClick={() => addLine(emptyLine(biz.tax_rate))}>
                {tr("Ligne libre")}
              </Button>
              <Button variant="ghost" icon="hash" onClick={() => addLine({ kind: "section", name: "" })}>
                {tr("Titre de section")}
              </Button>
              <Button variant="ghost" icon="texts" onClick={() => addLine({ kind: "note", name: "" })}>
                {tr("Note")}
              </Button>
            </div>
          </Card>

          {/* ---------------------------------------------------- remarks */}
          <Card title={tr("Remarques & conditions")}>
            <div className="grid gap-4 lg:grid-cols-2">
              <Field label={tr("Remarques")} hint={tr("Affichées sur le document.")}>
                <Textarea rows={4} value={form.notes} onChange={(e) => set("notes", e.target.value)} />
              </Field>
              <Field label={type === "quote" ? tr("Conditions") : tr("Conditions de règlement")}>
                <Textarea rows={4} value={form.terms} onChange={(e) => set("terms", e.target.value)} />
              </Field>
            </div>
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              <Toggle checked={form.options.show_signature !== false} onChange={(v) => set("options", { ...form.options, show_signature: v })} label={tr("Zone cachet & signature")} />
              {type === "delivery" && <Toggle checked={!!form.options.hide_prices} onChange={(v) => set("options", { ...form.options, hide_prices: v })} label={tr("Masquer les prix")} hint={tr("BL sans montants (bon de livraison chiffré ou non).")} />}
              {type === "credit" && <Toggle checked={!!form.options.restock} onChange={(v) => set("options", { ...form.options, restock: v })} label={tr("Remettre les articles en stock")} hint={tr("Retour de marchandise : les quantités reviennent en stock.")} />}
              {type === "quote" && (
                <Field label={tr("Acompte demandé (%)")}>
                  <Input type="number" min={0} max={100} value={form.options.deposit || 0} onChange={(e) => set("options", { ...form.options, deposit: Number(e.target.value) })} />
                </Field>
              )}
            </div>
          </Card>
        </div>

        {/* ---------------------------------------------------- summary */}
        <aside className="space-y-4 xl:sticky xl:top-6 xl:self-start">
          <Card title={tr("Remise globale")}>
            <div className="flex gap-2">
              <div className="grid shrink-0 grid-cols-2 gap-1 rounded-lg bg-fg/[0.05] p-1">
                {(["percent", "amount"] as const).map((t) => (
                  <button key={t} type="button" onClick={() => set("discount_type", t)} className={cn("h-8 rounded-md px-3 text-sm font-medium", form.discount_type === t ? "bg-surface shadow-sm" : "text-fg/55")}>
                    {t === "percent" ? "%" : form.currency}
                  </button>
                ))}
              </div>
              <Input type="number" min={0} step="0.01" value={form.discount_value} onChange={(e) => set("discount_value", Math.max(0, Number(e.target.value)))} className="text-end tabular-nums" />
            </div>
          </Card>
          {!hidePrices && (
            <Card title={tr("Totaux")}>
              <dl className="space-y-2 text-sm">
                {totals.discount_total > 0 && (
                  <>
                    <Row k={tr("Total brut {mode}", { mode: tr(form.tax_mode.toUpperCase()) })} v={amount(totals.subtotal)} />
                    {totals.line_discounts > 0 && <Row k="Remises de lignes" v={`− ${amount(totals.line_discounts)}`} />}
                    {totals.global_discount > 0 && <Row k={`${tr("Remise globale")}${form.discount_type === "percent" ? ` (${pct(form.discount_value)})` : ""}`} v={`− ${amount(totals.global_discount)}`} />}
                  </>
                )}
                <Row k="Total HT" v={amount(totals.total_ht)} strong />
                {totals.taxes.map((t) => (
                  <Row key={t.exempt ? "x" : t.rate} k={t.exempt ? tr("Exonéré (base {base})", { base: amount(t.base) }) : tr("TVA {rate} (base {base})", { rate: pct(t.rate), base: amount(t.base) })} v={amount(t.amount)} />
                ))}
                <div className="!mt-3 flex items-baseline justify-between rounded-xl bg-fg px-3 py-2.5 text-surface">
                  <dt className="text-sm font-semibold">{tr("Net à payer TTC")}</dt>
                  <dd className="text-lg font-bold tabular-nums">{money(totals.total, form.currency)}</dd>
                </div>
                {form.currency !== "MAD" && <p className="text-end text-xs text-fg/45">≈ {money(totals.total * form.fx_rate, "MAD")}</p>}
                {type === "quote" && (form.options.deposit || 0) > 0 && <Row k={tr("Acompte ({pct})", { pct: pct(form.options.deposit || 0) })} v={money((totals.total * (form.options.deposit || 0)) / 100, form.currency)} />}
              </dl>
              <p className="mt-4 rounded-lg bg-fg/[0.03] px-3 py-2 text-[12.5px] leading-relaxed text-fg/60">{amountInWords(totals.total, form.currency)}</p>
            </Card>
          )}
          <div className="flex flex-col gap-2">
            <Button variant="primary" icon="check" loading={saving} onClick={() => save()} className="w-full">
              {editId ? tr("Enregistrer les modifications") : tr("Enregistrer {article}", { article: tr(m.article) })}
            </Button>
            {tried && errors.length > 0 && <p className="text-center text-[13px] text-brand-600">{tr("À compléter : {list}.", { list: errors.map((x) => tr(x)).join(", ") })}</p>}
            <p className="text-center text-xs text-fg/40">{tr("Astuce : Ctrl / ⌘ + S pour enregistrer.")}</p>
          </div>
        </aside>
      </div>

      <ItemPicker
        open={picker}
        onClose={() => setPicker(false)}
        items={items}
        purchase={isPurchase}
        onPick={(it) => {
          addLine(fromItem(it));
          fb.success(`« ${it.name} » ajouté.`);
        }}
        onCustom={(name) => {
          addLine({ ...emptyLine(biz.tax_rate), name });
          setPicker(false);
        }}
      />
    </div>
  );
}

function Row({ k, v, strong }: { k: string; v: string; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className={cn("text-fg/55", strong && "font-semibold text-fg")}>{tr(k)}</dt>
      <dd className={cn("tabular-nums", strong && "font-semibold")}>{v}</dd>
    </div>
  );
}

function Mover({ i, n, move }: { i: number; n: number; move: (i: number, d: number) => void }) {
  return (
    <div className="flex flex-col items-center pt-1">
      <button type="button" aria-label={tr("Monter")} disabled={i === 0} onClick={() => move(i, -1)} className="grid h-5 w-6 place-items-center rounded text-fg/35 hover:bg-fg/5 hover:text-fg disabled:opacity-20">
        <Icon name="up" className="h-3.5 w-3.5" />
      </button>
      <span className="text-[11px] tabular-nums text-fg/35">{i + 1}</span>
      <button type="button" aria-label={tr("Descendre")} disabled={i === n - 1} onClick={() => move(i, 1)} className="grid h-5 w-6 place-items-center rounded text-fg/35 hover:bg-fg/5 hover:text-fg disabled:opacity-20">
        <Icon name="down" className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

/** Catalogue picker (services & products). */
function ItemPicker({ open, onClose, items, onPick, onCustom, purchase }: { open: boolean; onClose: () => void; items: Item[]; onPick: (it: Item) => void; onCustom: (name: string) => void; purchase: boolean }) {
  const [q, setQ] = useState("");
  const [kind, setKind] = useState<"all" | "service" | "product">("all");
  const [cat, setCat] = useState("");
  const [added, setAdded] = useState<Record<number, number>>({});
  useEffect(() => {
    if (open) {
      setQ("");
      setAdded({});
    }
  }, [open]);
  const cats = useMemo(() => [...new Set(items.map((i) => i.category).filter(Boolean))].sort(), [items]);
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return items.filter(
      (i) => i.active && (kind === "all" || i.kind === kind) && (!cat || i.category === cat) && (!s || `${i.name} ${i.ref} ${i.category} ${i.description || ""}`.toLowerCase().includes(s)),
    );
  }, [items, q, kind, cat]);
  const count = Object.values(added).reduce((a, b) => a + b, 0);
  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title={tr("Catalogue — produits & services")}
      footer={
        <>
          {q.trim() && !list.length && (
            <Button icon="plus" onClick={() => onCustom(q.trim())}>
              {tr("Ligne libre « {text} »", { text: q.trim() })}
            </Button>
          )}
          <Button variant="primary" onClick={onClose}>
            {tr("Terminé")}{count ? ` (${trn(count, "{n} ajouté", "{n} ajoutés")})` : ""}
          </Button>
        </>
      }
    >
      <div className="mb-3 flex flex-wrap gap-2">
        <div className="relative min-w-[200px] flex-1">
          <Icon name="search" className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-fg/35" />
          <Input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={tr("Nom, référence, catégorie…")} className="ps-9" />
        </div>
        <Select value={kind} onChange={(e) => setKind(e.target.value as typeof kind)} className="w-auto">
          <option value="all">{tr("Tout")}</option>
          <option value="service">{tr("Services")}</option>
          <option value="product">{tr("Produits")}</option>
        </Select>
        <Select value={cat} onChange={(e) => setCat(e.target.value)} className="w-auto max-w-[220px]">
          <option value="">{tr("Toutes catégories")}</option>
          {cats.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </Select>
      </div>
      <ul className="divide-y divide-fg/[0.06] rounded-xl border border-fg/[0.07]">
        {list.map((it) => (
          <li key={it.id}>
            <button
              type="button"
              onClick={() => {
                onPick(it);
                setAdded((a) => ({ ...a, [it.id]: (a[it.id] || 0) + 1 }));
              }}
              className="flex w-full items-center gap-3 px-4 py-3 text-start hover:bg-fg/[0.03]"
            >
              <span className={cn("grid h-9 w-9 shrink-0 place-items-center rounded-lg", it.kind === "service" ? "bg-violet-500/10 text-violet-700" : "bg-sky-500/10 text-sky-700")}>
                <Icon name={it.kind === "service" ? "layers" : "box"} className="h-4 w-4" />
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-x-3 sm:flex-row sm:items-center">
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold leading-snug sm:truncate">{it.name}</span>
                  <span className="block truncate text-xs text-fg/45">
                    {[it.ref, it.category, it.track_stock ? `stock ${fmtQty(it.stock)} ${it.unit}` : null].filter(Boolean).join(" · ")}
                  </span>
                </span>
                <span className="mt-0.5 shrink-0 text-sm tabular-nums sm:mt-0 sm:text-right">
                  {amount(purchase && it.cost > 0 ? it.cost : it.price)} <span className="text-xs text-fg/40">{tr("HT /")} {it.unit}</span>
                </span>
              </span>
              {added[it.id] ? <Pill tone="green">+{added[it.id]}</Pill> : <Icon name="plus" className="h-4 w-4 text-fg/40" />}
            </button>
          </li>
        ))}
        {!list.length && <li className="px-4 py-8 text-center text-sm text-fg/45">{tr("Aucun article ne correspond.")}</li>}
      </ul>
    </Modal>
  );
}
