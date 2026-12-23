/** Produits & Services (catalogue) and Stock (Tous les Stocks / Rupture / Critique). */
import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "../../lib/api";
import { cn } from "../../lib/utils";
import { StatTile } from "../charts";
import { AiAssist } from "../ai";
import { Button, Empty, Field, Icon, IconButton, Input, Modal, PageHeader, Select, Textarea, Toggle, useFeedback } from "../ui";
import { DOC_META, TAX_OPTIONS, amount, dateFr, downloadCsv, money0, qty, taxValue } from "./calc";
import { Alert, Menu, Pill, SearchInput, SkeletonRows, TableWrap, Tabs, Td, Th, Toolbar, useSort } from "./components";
import { useBiz } from "./store";
import type { Item, StockMove } from "./types";
import { tr, trn, trNode } from "../i18n";
import { useRowSelect } from "../select";

const UNITS = ["forfait", "jour", "demi-journée", "heure", "unité", "page", "écran", "minute", "mois", "lot", "m²", "pièce"];

function useItems() {
  const fb = useFeedback();
  const [items, setItems] = useState<Item[] | null>(null);
  const load = useCallback(async () => {
    try {
      setItems((await api<{ items: Item[] }>("admin/biz/items")).items);
    } catch (e) {
      setItems([]);
      fb.error(e);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  return { items, load };
}

const stockTone = (s: Item["stock_state"]) => (s === "out" ? "red" : s === "critical" ? "amber" : s === "ok" ? "green" : "neutral");
const stockLabel = (s: Item["stock_state"]) => tr(s === "out" ? "Rupture" : s === "critical" ? "Critique" : s === "ok" ? "En stock" : "Service");

/* ------------------------------------------------------------------ catalogue */

export function CatalogPage() {
  const { items, load } = useItems();
  const fb = useFeedback();
  const [q, setQ] = useState("");
  const [kind, setKind] = useState<"all" | "service" | "product">("all");
  const [cat, setCat] = useState("");
  const [edit, setEdit] = useState<Partial<Item> | null>(null);
  const cats = useMemo(() => [...new Set((items || []).map((i) => i.category).filter(Boolean))].sort(), [items]);
  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (items || []).filter((i) => (kind === "all" || i.kind === kind) && (!cat || i.category === cat) && (!s || `${i.name} ${i.ref} ${i.category} ${i.description || ""}`.toLowerCase().includes(s)));
  }, [items, q, kind, cat]);
  const { sorted, by } = useSort(filtered, { key: "category", dir: "asc" }, (i, k) => (k === "price" ? i.price : k === "ref" ? i.ref : k === "name" ? i.name : `${i.kind === "service" ? 0 : 1}${i.category}${i.name}`));

  const remove = async (i: Item) => {
    if (!(await fb.confirm({ title: `Supprimer « ${i.name} » ?`, text: "Les documents existants gardent leurs lignes. Vous pouvez aussi désactiver l’article.", confirmLabel: "Supprimer", danger: true }))) return;
    try {
      await api(`admin/biz/items/${i.id}`, { method: "DELETE" });
      fb.success("Article supprimé.");
      void load();
    } catch (e) {
      fb.error(e);
    }
  };

  const services = (items || []).filter((i) => i.kind === "service");
  const products = (items || []).filter((i) => i.kind === "product");

  const sel = useRowSelect({ rows: sorted, path: (r) => `admin/biz/items/${r.id}`, text: "Les documents existants gardent leurs lignes. Vous pouvez aussi désactiver l’article.", onDeleted: () => void load() });

  return (
    <div>
      {sel.bar}
      <PageHeader
        title={tr("Produits & Services")}
        description={tr("Catalogue des prestations PSIPROD (direction artistique, branding, UI/UX, web & apps, 3D, tournage, post-production, son, événementiel) et des produits stockés.")}
        actions={
          <>
            <Button
              icon="download"
              disabled={!sorted.length}
              onClick={() =>
                downloadCsv(
                  "catalogue.csv",
                  ["Réf.", "Désignation", "Type", "Catégorie", "Unité", "Prix HT", "Coût", "TVA", "Stock", "Actif"],
                  sorted.map((i) => [i.ref, i.name, i.kind === "service" ? "Service" : "Produit", i.category, i.unit, i.price, i.cost, i.tax_exempt ? "Exonéré" : i.tax_rate, i.track_stock ? i.stock : "", i.active ? "oui" : "non"]),
                )
              }
            >
              {tr("Export CSV")}
            </Button>
            <Button variant="primary" icon="plus" onClick={() => setEdit({})}>
              {tr("Nouvel article")}
            </Button>
          </>
        }
      />
      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile label={tr("Services")} value={String(services.length)} icon="layers" sub={tr("Prestations sans stock")} onClick={() => setKind("service")} />
        <StatTile label={tr("Produits")} value={String(products.length)} icon="box" sub={tr("Articles avec suivi de stock")} onClick={() => setKind("product")} />
        <StatTile label={tr("Catégories")} value={String(cats.length)} icon="tag" />
        <StatTile label={tr("Prix moyen d’un service")} value={money0(services.length ? services.reduce((a, i) => a + i.price, 0) / services.length : 0)} icon="coins" />
      </div>
      <Tabs
        className="mb-4"
        value={kind}
        onChange={setKind}
        tabs={[
          { id: "all", label: "Tout", count: items?.length },
          { id: "service", label: "Services", count: services.length },
          { id: "product", label: "Produits", count: products.length },
        ]}
      />
      <Toolbar>
        <SearchInput value={q} onChange={setQ} placeholder={tr("Nom, référence, code…")} className="w-full sm:w-80" />
        <Select value={cat} onChange={(e) => setCat(e.target.value)} className="w-auto min-w-[200px]" aria-label={tr("Catégorie")}>
          <option value="">{tr("Toutes les catégories")}</option>
          {cats.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </Select>
      </Toolbar>
      {items !== null && !sorted.length ? (
        <Empty icon="box" title={tr("Aucun article")} />
      ) : (
        <TableWrap minWidth={900}>
          <thead>
            <tr>
              <Th {...by("ref")}>{tr("Réf.")}</Th>
              <Th {...by("name")}>{tr("Désignation")}</Th>
              <Th {...by("category")}>{tr("Catégorie")}</Th>
              <Th align="right" {...by("price")}>
                {tr("Prix HT")}
              </Th>
              <Th>{tr("TVA")}</Th>
              <Th align="right">{tr("Stock")}</Th>
              <Th align="right" className="w-[100px]">
                {tr("Actions")}
              </Th>
            </tr>
          </thead>
          {items === null ? (
            <SkeletonRows cols={7} />
          ) : (
            <tbody>
              {sorted.map((i) => (
                <tr key={i.id} {...sel.row(i)} className={cn("hover:bg-fg/[0.015]", !i.active && "opacity-50")}>
                  <Td className="font-mono text-xs text-fg/55">{i.ref || "—"}</Td>
                  <Td className="max-w-[340px]">
                    <button type="button" onClick={() => setEdit(i)} className="block max-w-full truncate text-start font-semibold hover:text-brand-600">
                      {i.name}
                    </button>
                    {i.description && <span className="block truncate text-xs text-fg/45">{trNode(i.description)}</span>}
                  </Td>
                  <Td>
                    <span className="flex items-center gap-2">
                      <Pill dot={false} tone={i.kind === "service" ? "violet" : "blue"}>
                        {i.kind === "service" ? tr("Service") : tr("Produit")}
                      </Pill>
                      <span className="text-[13px] text-fg/60">{i.category}</span>
                    </span>
                  </Td>
                  <Td align="right" className="whitespace-nowrap">
                    <span className="font-semibold">{amount(i.price)}</span> <span className="text-xs text-fg/40">/ {i.unit}</span>
                  </Td>
                  <Td className="text-fg/60">{i.tax_exempt ? tr("Exonéré") : `${String(i.tax_rate).replace(".", ",")} %`}</Td>
                  <Td align="right">{i.track_stock ? <Pill tone={stockTone(i.stock_state)}>{qty(i.stock)}</Pill> : <span className="text-fg/30">—</span>}</Td>
                  <Td align="right">
                    <div className="flex justify-end gap-0.5">
                      <IconButton icon="edit" label={tr("Modifier")} onClick={() => setEdit(i)} />
                      <Menu
                        items={[
                          { label: "Dupliquer", icon: "duplicate", onClick: () => setEdit({ ...i, id: undefined, ref: "", name: `${i.name} (copie)` }) },
                          { label: "", divider: true },
                          { label: "Supprimer", icon: "trash", danger: true, onClick: () => remove(i) },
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
      <ItemModal
        item={edit}
        categories={cats}
        onClose={() => setEdit(null)}
        onSaved={() => {
          setEdit(null);
          void load();
        }}
      />
    </div>
  );
}

function ItemModal({ item, categories, onClose, onSaved }: { item: Partial<Item> | null; categories: string[]; onClose: () => void; onSaved: () => void }) {
  const fb = useFeedback();
  const { biz } = useBiz();
  const [f, setF] = useState<Partial<Item>>({});
  const [saving, setSaving] = useState(false);
  const [tried, setTried] = useState(false);
  useEffect(() => {
    if (item) {
      setF({ kind: "service", unit: "forfait", price: 0, cost: 0, tax_rate: biz?.tax_rate ?? 20, tax_exempt: false, track_stock: false, stock_initial: 0, stock_min: 0, active: true, category: "", ref: "", description: "", ...item });
      setTried(false);
    }
  }, [item, biz]);
  const set = <K extends keyof Item>(k: K, v: Item[K]) => setF((x) => ({ ...x, [k]: v }));
  const save = async () => {
    setTried(true);
    if (!f.name?.trim()) return;
    setSaving(true);
    try {
      if (f.id) await api(`admin/biz/items/${f.id}`, { method: "PUT", json: f });
      else await api("admin/biz/items", { method: "POST", json: f });
      fb.success("Article enregistré.");
      onSaved();
    } catch (e) {
      fb.error(e);
    } finally {
      setSaving(false);
    }
  };
  const margin = f.price && f.cost ? Math.round(((f.price - f.cost) / f.price) * 100) : null;
  return (
    <Modal
      open={!!item}
      onClose={onClose}
      size="lg"
      title={f.id ? f.name : tr("Nouvel article")}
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
        <Field label={tr("Type")} className="sm:col-span-2">
          <div className="grid grid-cols-2 gap-1 rounded-lg bg-fg/[0.05] p-1">
            {(["service", "product"] as const).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setF((x) => ({ ...x, kind: k, track_stock: k === "product" ? (x.id ? x.track_stock : true) : false, unit: k === "product" && x.unit === "forfait" ? "unité" : x.unit }))}
                className={cn("flex h-9 items-center justify-center gap-2 rounded-md text-sm font-medium", f.kind === k ? "bg-surface shadow-sm" : "text-fg/55")}
              >
                <Icon name={k === "service" ? "layers" : "box"} className="h-4 w-4" />
                {k === "service" ? tr("Service (sans stock)") : tr("Produit (stockable)")}
              </button>
            ))}
          </div>
        </Field>
        <Field label={tr("Désignation")} required className="sm:col-span-2">
          <Input value={f.name || ""} onChange={(e) => set("name", e.target.value)} className={tried && !f.name?.trim() ? "border-brand" : ""} autoFocus />
        </Field>
        <Field label={tr("Référence / code")}>
          <Input value={f.ref || ""} onChange={(e) => set("ref", e.target.value)} className="font-mono" placeholder={tr("Ex. VID-001")} />
        </Field>
        <Field label={tr("Catégorie")}>
          <Input value={f.category || ""} onChange={(e) => set("category", e.target.value)} list="biz-cats" />
          <datalist id="biz-cats">
            {categories.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </Field>
        <Field
          label={tr("Description (reprise sur les documents)")}
          className="sm:col-span-2"
          action={
            <AiAssist
              field="description"
              label={tr("Description")}
              lang="fr"
              value={f.description || ""}
              resource="biz_catalog"
              multiline
              compact
              context={() => ({ name: f.name || "", category: f.category || "", unit: f.unit || "", reference: f.ref || "" })}
              onApply={(t) => set("description", t)}
            />
          }
        >
          <Textarea rows={3} value={f.description || ""} onChange={(e) => set("description", e.target.value)} />
        </Field>
        <Field label={tr("Unité")}>
          <Input value={f.unit || ""} onChange={(e) => set("unit", e.target.value)} list="biz-units" />
          <datalist id="biz-units">
            {UNITS.map((u) => (
              <option key={u} value={u} />
            ))}
          </datalist>
        </Field>
        <Field label={tr("TVA")}>
          <Select value={taxValue({ exempt: f.tax_exempt, tax_rate: f.tax_rate })} onChange={(e) => (e.target.value === "x" ? setF((x) => ({ ...x, tax_exempt: true, tax_rate: 0 })) : setF((x) => ({ ...x, tax_exempt: false, tax_rate: Number(e.target.value) })))}>
            {TAX_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {trNode(o.label)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={tr("Prix de vente HT (MAD)")}>
          <Input type="number" step="0.01" min={0} value={f.price ?? 0} onChange={(e) => set("price", Number(e.target.value))} />
        </Field>
        <Field label={tr("Coût d’achat / revient HT (MAD)")} hint={margin !== null ? tr("Marge : {n} %", { n: margin }) : undefined}>
          <Input type="number" step="0.01" min={0} value={f.cost ?? 0} onChange={(e) => set("cost", Number(e.target.value))} />
        </Field>
        {f.kind === "product" && (
          <>
            <div className="sm:col-span-2">
              <Toggle checked={!!f.track_stock} onChange={(v) => set("track_stock", v)} label={tr("Suivre le stock")} hint={tr("Les BL, factures, avoirs et réceptions fournisseurs mettent le stock à jour.")} />
            </div>
            {f.track_stock && (
              <>
                <Field label={tr("Stock initial")} hint={f.id ? tr("Pour corriger le stock, préférez « Ajuster » dans la page Stock.") : undefined}>
                  <Input type="number" step="any" value={f.stock_initial ?? 0} onChange={(e) => set("stock_initial", Number(e.target.value))} />
                </Field>
                <Field label={tr("Seuil d’alerte (stock critique)")}>
                  <Input type="number" step="any" min={0} value={f.stock_min ?? 0} onChange={(e) => set("stock_min", Number(e.target.value))} />
                </Field>
              </>
            )}
          </>
        )}
        <div className="sm:col-span-2">
          <Toggle checked={f.active !== false} onChange={(v) => set("active", v)} label={tr("Article actif")} hint={tr("Les articles inactifs n’apparaissent plus dans le catalogue des formulaires.")} />
        </div>
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ stock */

export function StockPage() {
  const { items, load } = useItems();
  const [tab, setTab] = useState<"all" | "out" | "critical">("all");
  const [q, setQ] = useState("");
  const [adjust, setAdjust] = useState<Item | null>(null);
  const [moves, setMoves] = useState<Item | null>(null);
  const tracked = useMemo(() => (items || []).filter((i) => i.track_stock), [items]);
  const out = tracked.filter((i) => i.stock_state === "out");
  const critical = tracked.filter((i) => i.stock_state === "critical");
  const filtered = useMemo(() => {
    let list = tab === "out" ? out : tab === "critical" ? critical : tracked;
    const s = q.trim().toLowerCase();
    if (s) list = list.filter((i) => `${i.name} ${i.ref} ${i.category}`.toLowerCase().includes(s));
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tracked, tab, q]);
  const { sorted, by } = useSort(filtered, { key: "state", dir: "asc" }, (i, k) => (k === "stock" ? i.stock : k === "value" ? i.stock_value : k === "name" ? i.name : k === "ref" ? i.ref : `${{ out: 0, critical: 1, ok: 2, service: 3 }[i.stock_state]}${i.name}`));
  const value = tracked.reduce((a, i) => a + i.stock_value, 0);

  return (
    <div>
      <PageHeader
        title={tr("Stock")}
        description={tr("Niveaux de stock des produits suivis. Les mouvements viennent des BL, factures, avoirs (retours) et réceptions fournisseurs.")}
        actions={
          <Button
            icon="download"
            disabled={!sorted.length}
            onClick={() =>
              downloadCsv(
                "stock.csv",
                ["Réf.", "Article", "Catégorie", "Unité", "Stock", "Seuil", "État", "Valeur (MAD)"],
                sorted.map((i) => [i.ref, i.name, i.category, i.unit, i.stock, i.stock_min, stockLabel(i.stock_state), i.stock_value]),
              )
            }
          >
            {tr("Export CSV")}
          </Button>
        }
      />
      {(out.length > 0 || critical.length > 0) && (
        <Alert tone={out.length ? "red" : "amber"} title={trn(out.length, "{n} article en rupture · {c} en stock critique", "{n} articles en rupture · {c} en stock critique", { c: critical.length })}>
          {[...out, ...critical]
            .slice(0, 5)
            .map((i) => `${i.name} (${qty(i.stock)} ${i.unit})`)
            .join(" · ")}
        </Alert>
      )}
      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile label={tr("Articles suivis")} value={String(tracked.length)} icon="box" />
        <StatTile label={tr("Rupture de stock")} value={String(out.length)} icon="alert" tone="danger" onClick={() => setTab("out")} />
        <StatTile label={tr("Stock critique")} value={String(critical.length)} icon="clock" tone="warning" onClick={() => setTab("critical")} />
        <StatTile label={tr("Valeur du stock")} value={money0(value)} icon="coins" tone="success" sub={tr("Au coût d’achat (ou prix de vente)")} />
      </div>
      <Tabs
        className="mb-4"
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "all", label: "Tous les Stocks", count: tracked.length },
          { id: "out", label: "Rupture de Stock", count: out.length },
          { id: "critical", label: "Stock Critique", count: critical.length },
        ]}
      />
      <Toolbar>
        <SearchInput value={q} onChange={setQ} placeholder={tr("Nom, référence, code…")} className="w-full sm:w-80" />
      </Toolbar>
      {items !== null && !sorted.length ? (
        <Empty icon="box" title={tab === "all" ? tr("Aucun produit suivi") : tr("Rien à signaler")} text={tab === "all" ? tr("Activez « Suivre le stock » sur un produit du catalogue.") : tr("Aucun article dans cet état.")} />
      ) : (
        <TableWrap minWidth={860}>
          <thead>
            <tr>
              <Th {...by("ref")}>{tr("Réf.")}</Th>
              <Th {...by("name")}>{tr("Article")}</Th>
              <Th align="right" {...by("stock")}>
                {tr("Stock")}
              </Th>
              <Th align="right">{tr("Seuil")}</Th>
              <Th {...by("state")}>{tr("État")}</Th>
              <Th align="right" {...by("value")}>
                {tr("Valeur")}
              </Th>
              <Th align="right" className="w-[150px]">
                {tr("Actions")}
              </Th>
            </tr>
          </thead>
          {items === null ? (
            <SkeletonRows cols={7} />
          ) : (
            <tbody>
              {sorted.map((i) => {
                const pct = i.stock_min > 0 ? Math.min(100, (Math.max(0, i.stock) / (i.stock_min * 3)) * 100) : 100;
                return (
                  <tr key={i.id} className="hover:bg-fg/[0.015]">
                    <Td className="font-mono text-xs text-fg/55">{i.ref || "—"}</Td>
                    <Td>
                      <span className="block font-semibold">{i.name}</span>
                      <span className="block text-xs text-fg/45">{i.category}</span>
                    </Td>
                    <Td align="right">
                      <span className="font-semibold">{qty(i.stock)}</span> <span className="text-xs text-fg/40">{i.unit}</span>
                      <span className="mt-1 ms-auto block h-1.5 w-24 overflow-hidden rounded-full bg-fg/[0.07]">
                        <span className={cn("block h-full rounded-full", i.stock_state === "out" ? "bg-brand" : i.stock_state === "critical" ? "bg-amber-500" : "bg-emerald-500")} style={{ width: `${pct}%` }} />
                      </span>
                    </Td>
                    <Td align="right" className="text-fg/55">
                      {qty(i.stock_min)}
                    </Td>
                    <Td>
                      <Pill tone={stockTone(i.stock_state)}>{stockLabel(i.stock_state)}</Pill>
                    </Td>
                    <Td align="right">{money0(i.stock_value)}</Td>
                    <Td align="right">
                      <div className="flex justify-end gap-1">
                        <Button size="sm" icon="refresh" onClick={() => setAdjust(i)}>
                          {tr("Ajuster")}
                        </Button>
                        <IconButton icon="activity" label={tr("Mouvements")} onClick={() => setMoves(i)} />
                      </div>
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          )}
        </TableWrap>
      )}
      <AdjustModal
        item={adjust}
        onClose={() => setAdjust(null)}
        onSaved={() => {
          setAdjust(null);
          void load();
        }}
      />
      <MovesModal item={moves} onClose={() => setMoves(null)} />
    </div>
  );
}

function AdjustModal({ item, onClose, onSaved }: { item: Item | null; onClose: () => void; onSaved: () => void }) {
  const fb = useFeedback();
  const [mode, setMode] = useState<"delta" | "set">("delta");
  const [value, setValue] = useState("");
  const [reason, setReason] = useState("adjustment");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (item) {
      setMode("delta");
      setValue("");
      setReason("adjustment");
      setNote("");
    }
  }, [item]);
  if (!item) return null;
  const v = Number(value.replace(",", "."));
  const after = mode === "set" ? v : item.stock + (Number.isFinite(v) ? v : 0);
  const save = async () => {
    setSaving(true);
    try {
      await api(`admin/biz/items/${item.id}/adjust`, { method: "POST", json: { mode, qty: v, reason, note } });
      fb.success("Stock mis à jour.");
      onSaved();
    } catch (e) {
      fb.error(e);
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={tr("Ajuster le stock — {name}", { name: item.name })}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {tr("Annuler")}
          </Button>
          <Button variant="primary" icon="check" loading={saving} disabled={!value || !Number.isFinite(v)} onClick={save}>
            {tr("Valider")}
          </Button>
        </>
      }
    >
      <div className="grid gap-4">
        <div className="grid grid-cols-2 gap-1 rounded-lg bg-fg/[0.05] p-1">
          {(
            [
              ["delta", "Entrée / sortie (±)"],
              ["set", "Inventaire (quantité réelle)"],
            ] as const
          ).map(([k, l]) => (
            <button key={k} type="button" onClick={() => setMode(k)} className={cn("h-9 rounded-md text-sm font-medium", mode === k ? "bg-surface shadow-sm" : "text-fg/55")}>
              {l}
            </button>
          ))}
        </div>
        <Field label={mode === "set" ? `Quantité comptée (${item.unit})` : `Quantité à ajouter (+) ou retirer (−) (${item.unit})`}>
          <Input type="number" step="any" autoFocus value={value} onChange={(e) => setValue(e.target.value)} />
        </Field>
        <Field label={tr("Motif")}>
          <Select value={reason} onChange={(e) => setReason(e.target.value)}>
            <option value="adjustment">{tr("Ajustement")}</option>
            <option value="inventory">{tr("Inventaire")}</option>
            <option value="purchase">{tr("Réception (hors bon de commande)")}</option>
            <option value="usage">{tr("Utilisation interne (tournage, événement…)")}</option>
            <option value="loss">{tr("Perte / casse")}</option>
            <option value="return">{tr("Retour")}</option>
          </Select>
        </Field>
        <Field label={tr("Note")}>
          <Input value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
        <div className="flex items-center justify-between rounded-xl bg-fg/[0.03] px-4 py-3 text-sm">
          <span className="text-fg/55">{tr("Stock actuel → après")}</span>
          <span className="font-semibold tabular-nums">
            {qty(item.stock)} → <span className={after <= 0 ? "text-brand-600" : after <= item.stock_min ? "text-amber-700" : "text-emerald-700"}>{qty(Number.isFinite(after) ? after : item.stock)}</span> {item.unit}
          </span>
        </div>
      </div>
    </Modal>
  );
}

const REASONS: Record<string, string> = {
  adjustment: "Ajustement",
  inventory: "Inventaire",
  purchase: "Réception",
  usage: "Utilisation interne",
  loss: "Perte / casse",
  return: "Retour",
  delivery: "Bon de livraison",
  invoice: "Facture",
  credit: "Avoir (retour)",
};

function MovesModal({ item, onClose }: { item: Item | null; onClose: () => void }) {
  const [moves, setMoves] = useState<StockMove[] | null>(null);
  useEffect(() => {
    if (!item) return;
    setMoves(null);
    api<{ items: StockMove[] }>(`admin/biz/items/${item.id}/moves`)
      .then((r) => setMoves(r.items))
      .catch(() => setMoves([]));
  }, [item]);
  return (
    <Modal open={!!item} onClose={onClose} size="lg" title={tr("Mouvements — {name}", { name: item?.name || "" })}>
      {item && (
        <div className="mb-4 grid grid-cols-3 gap-2 text-center text-sm">
          <div className="rounded-xl bg-fg/[0.03] p-3">
            <p className="text-xs text-fg/45">{tr("Stock initial")}</p>
            <p className="font-semibold">{qty(item.stock_initial)}</p>
          </div>
          <div className="rounded-xl bg-fg/[0.03] p-3">
            <p className="text-xs text-fg/45">{tr("Sorties")}</p>
            <p className="font-semibold">{qty(item.out_qty)}</p>
          </div>
          <div className="rounded-xl bg-fg/[0.03] p-3">
            <p className="text-xs text-fg/45">{tr("Stock actuel")}</p>
            <p className="font-semibold">{qty(item.stock)}</p>
          </div>
        </div>
      )}
      {moves === null ? (
        <p className="py-8 text-center text-sm text-fg/45">{tr("Chargement…")}</p>
      ) : !moves.length ? (
        <p className="py-8 text-center text-sm text-fg/45">{tr("Aucun mouvement.")}</p>
      ) : (
        <ul className="divide-y divide-fg/[0.06] rounded-xl border border-fg/[0.07]">
          {moves.map((mv) => (
            <li key={mv.id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
              <span className={cn("w-16 shrink-0 text-end font-semibold tabular-nums", mv.qty > 0 ? "text-emerald-700" : "text-brand-600")}>
                {mv.qty > 0 ? "+" : ""}
                {qty(mv.qty)}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block">
                  {REASONS[mv.reason] || mv.reason}
                  {mv.doc_number && mv.doc_type && <span className="ms-1 text-fg/50">· {tr(DOC_META[mv.doc_type as keyof typeof DOC_META]?.short ?? "")} {mv.doc_number}</span>}
                </span>
                {(mv.note || mv.user_name) && <span className="block truncate text-xs text-fg/45">{[mv.note !== mv.doc_number ? mv.note : "", mv.user_name].filter(Boolean).join(" · ")}</span>}
              </span>
              <span className="shrink-0 text-xs text-fg/45">{dateFr(mv.date)}</span>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}

