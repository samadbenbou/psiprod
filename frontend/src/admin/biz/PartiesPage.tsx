/** Clients & Fournisseurs: directory with balances / debts, and a detail page with the full history. */
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { api } from "../../lib/api";
import { useGoBack } from "../../lib/go-back";
import { useMedia } from "../../lib/media";
import { TOUCH_APP } from "../../lib/swipe";
import { cn } from "../../lib/utils";
import { StatTile } from "../charts";
import { Button, Card, Empty, Icon, IconButton, Loading, PageHeader, SearchInput, useFeedback } from "../ui";
import { METHODS, dateFr, downloadCsv, money, money0 } from "./calc";
import { Alert, DocLink, DueCell, Menu, PartyModal, docLabel, PaymentModal, Pill, SkeletonRows, StatusPill, TableWrap, Tabs, Td, Th, Toolbar, useSort, type MenuItem, type PartyDraft } from "./components";
import { ClientFormModal, ClientFormsPanel, type ClientFormLink } from "./ClientForms";
import { websiteText, websiteUrl } from "./client-fields";
import { countryName, idLines } from "./company-ids";
import { ClientShareModal } from "./ClientShare";
import type { BizDoc, Expense, Party, Payment } from "./types";
import { useAdmin } from "../context";
import { tr, trn, uiLang } from "../i18n";
import { usePrefill } from "../assistant/store";
import { useOnNotification } from "../notifications";
import { useRowSelect } from "../select";

type Kind = "clients" | "suppliers";
const BASE: Record<Kind, string> = { clients: "/admin/sales/clients", suppliers: "/admin/purchases/suppliers" };

export function PartiesPage({ kind }: { kind: Kind }) {
  const isClient = kind === "clients";
  const nav = useNavigate();
  const fb = useFeedback();
  const { has } = useAdmin();
  const [rows, setRows] = useState<Party[] | null>(null);
  const [q, setQ] = useState("");
  const [tab, setTab] = useState<"all" | "credit" | "archived">("all");
  const [edit, setEdit] = useState<PartyDraft | null>(null);
  const [forms, setForms] = useState<ClientFormLink[]>([]);
  const [formFor, setFormFor] = useState<{ client: Party | null } | null>(null);
  const [share, setShare] = useState<Party | null>(null);
  const [sp, setSp] = useSearchParams();
  const goBack = useGoBack();
  /** Opened by "Create": back to the page the person came from once the client is added. */
  const adding = useRef(false);
  const isNew = sp.get("new") === "1";
  useEffect(() => {
    if (!isNew) return;
    adding.current = true;
    setEdit({});
    const n = new URLSearchParams(sp);
    n.delete("new");
    setSp(n, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isNew]);
  // Client prepared by the assistant ("Modifier") opens in the normal form.
  usePrefill<Partial<Party>>("client", isClient && rows !== null, (d) => setEdit(d));

  const load = useCallback(async () => {
    try {
      setRows((await api<{ items: Party[] }>(`admin/biz/${kind}`)).items);
    } catch (e) {
      setRows([]);
      fb.error(e);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind]);
  useEffect(() => {
    void load();
  }, [load]);
  const loadForms = useCallback(async () => {
    if (!isClient) return;
    try {
      setForms((await api<{ items: ClientFormLink[] }>("admin/biz/clients/forms")).items);
    } catch (e) {
      fb.error(e);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isClient]);
  useEffect(() => {
    void loadForms();
  }, [loadForms]);
  useOnNotification(["client_form"], () => void loadForms());

  /** What the client sent, in the normal form. For an existing client, only what changed is highlighted. */
  const reviewForm = (form: ClientFormLink) => {
    if (!form.data) return;
    const current = rows?.find((p) => p.id === form.client_id);
    const changed = current ? Object.entries(form.data).filter(([k, v]) => v !== (current[k as keyof Party] ?? "")) : [];
    setEdit({ ...current, ...form.data, form_id: form.id, _review: changed.map(([k]) => k) });
  };
  // A notification opens /admin/sales/clients?form=<id>.
  const asked = Number(sp.get("form"));
  useEffect(() => {
    const form = forms.find((x) => x.id === asked);
    if (!asked || !rows || !form) return;
    reviewForm(form);
    setSp({}, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asked, forms, rows]);

  const balance = (p: Party) => (isClient ? p.remaining || 0 : p.debt || 0);
  const filtered = useMemo(() => {
    let list = rows || [];
    if (tab === "archived") list = list.filter((p) => !p.active);
    else list = list.filter((p) => p.active);
    if (tab === "credit") list = list.filter((p) => balance(p) > 0.005);
    const s = q.trim().toLowerCase();
    if (s) list = list.filter((p) => `${p.name} ${p.code} ${p.email} ${p.website || ""} ${p.phone} ${p.city} ${p.country} ${p.ice} ${p.rc || ""} ${p.if_number || ""} ${p.vat_number || ""} ${p.site_number || ""} ${p.contact_name} ${p.category || ""}`.toLowerCase().includes(s));
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, tab, q]);
  const { sorted, by } = useSort(filtered, { key: "name", dir: "asc" }, (p, k) => (k === "balance" ? balance(p) : k === "overdue" ? p.overdue || 0 : k === "volume" ? (isClient ? p.invoiced : p.purchased) || 0 : k === "code" ? p.code : p.name));

  const active = (rows || []).filter((p) => p.active);
  const totalBalance = active.reduce((a, p) => a + balance(p), 0);
  const overdue = active.filter((p) => (p.overdue || 0) > 0.005);
  const overdueTotal = overdue.reduce((a, p) => a + (p.overdue || 0), 0);
  const withBalance = active.filter((p) => balance(p) > 0.005).length;

  const remove = async (p: Party) => {
    if (!(await fb.confirm({ title: `Supprimer ${p.name} ?`, text: "Une fiche avec des documents est archivée au lieu d’être supprimée.", confirmLabel: "Supprimer", danger: true }))) return;
    try {
      const r = await api<{ archived?: boolean }>(`admin/biz/${kind}/${p.id}`, { method: "DELETE" });
      fb.success(r.archived ? "Fiche archivée (historique conservé)." : "Fiche supprimée.");
      void load();
    } catch (e) {
      fb.error(e);
    }
  };

  const rowMenu = (p: Party): MenuItem[] =>
    isClient
      ? [
          { label: "Partager (PDF, QR code)", icon: "qr", onClick: () => setShare(p) },
          { label: "Faire vérifier par le client", icon: "link", onClick: () => setFormFor({ client: p }) },
          { label: "", divider: true },
          { label: "Nouvelle facture", icon: "invoice", to: `/admin/sales/invoices/new?client=${p.id}` },
          { label: "Nouveau devis", icon: "quote", to: `/admin/sales/quotes/new?client=${p.id}` },
          ...(has("calendar") ? [{ label: "Nouveau rendez-vous", icon: "calendar", to: `/admin/meetings?new=1&client=${p.id}` }] : []),
          { label: "Paiements du client", icon: "wallet", to: `/admin/sales/payments?client=${p.id}` },
        ]
      : [{ label: "Nouveau bon de commande", icon: "cart", to: `/admin/purchases/orders/new?supplier=${p.id}` }];

  // The app on a phone: rows that open with a touch and a swipe, instead of a table wider than the screen.
  const cards = useMedia("(max-width: 767px)") && TOUCH_APP;
  const sel = useRowSelect({ swipe: cards, edit: setEdit, rows: sorted, path: (r) => `admin/biz/${kind}/${r.id}`, text: "Une fiche avec des documents est archivée au lieu d’être supprimée.", onDeleted: () => void load() });

  return (
    <div>
      {sel.bar}
      <PageHeader
        title={isClient ? tr("Clients") : tr("Fournisseurs")}
        description={isClient ? tr("Annuaire clients avec historique de facturation et soldes.") : tr("Annuaire fournisseurs, dettes et échéances de règlement.")}
        actions={
          <>
            <Button
              icon="download"
              disabled={!sorted.length}
              onClick={() =>
                downloadCsv(
                  `${kind}.csv`,
                  isClient
                    ? ["Code", "Type", "Nom", "Contact", "E-mail", "Téléphone", "Site web", "Ville", "Pays", "ICE", "N° TVA", "Facturé (MAD)", "Encaissé (MAD)", "Solde (MAD)", "En retard (MAD)"]
                    : ["Code", "Type", "Nom", "Catégorie", "E-mail", "Téléphone", "Ville", "ICE", "Achats (MAD)", "Réglé (MAD)", "Dette (MAD)", "Échu (MAD)"],
                  sorted.map((p) => [p.code, p.type === "company" ? "Entreprise" : "Particulier", p.name, isClient ? p.contact_name : p.category, p.email, p.phone, ...(isClient ? [p.website] : []), p.city, ...(isClient ? [p.country, p.ice, p.vat_number] : [p.ice]), isClient ? p.invoiced : p.purchased, p.paid, balance(p), p.overdue]),
                )
              }
            >
              {tr("Export CSV")}
            </Button>
            {isClient && (
              <Button icon="link" onClick={() => setFormFor({ client: null })}>
                {tr("Formulaire client")}
              </Button>
            )}
            <Button variant="primary" icon="plus" onClick={() => setEdit({})}>
              {isClient ? tr("Nouveau client") : tr("Nouveau fournisseur")}
            </Button>
          </>
        }
      />

      {!isClient && overdue.length > 0 && (
        <Alert title={trn(overdue.length, "{n} fournisseur avec une dette échue : {total}", "{n} fournisseurs avec une dette échue : {total}", { total: money0(overdueTotal) })} action={<Button size="sm" onClick={() => setTab("credit")}>{tr("Voir")}</Button>}>
          {overdue
            .slice(0, 4)
            .map((p) => `${p.name} (${money0(p.overdue)})`)
            .join(" · ")}
        </Alert>
      )}

      {isClient && <ClientFormsPanel forms={forms} onReview={reviewForm} onChanged={() => void loadForms()} />}

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile label={isClient ? tr("Clients actifs") : tr("Fournisseurs actifs")} value={String(active.length)} icon={isClient ? "clients" : "truck"} />
        <StatTile label={isClient ? tr("Reste à recouvrer") : tr("Dette totale")} value={money0(totalBalance)} icon="coins" tone="warning" sub={trn(withBalance, "{n} fiche avec solde", "{n} fiches avec solde")} onClick={() => setTab("credit")} />
        <StatTile label={isClient ? tr("Créances en retard") : tr("Dette échue")} value={money0(overdueTotal)} icon="alert" tone="danger" sub={isClient ? trn(overdue.length, "{n} client", "{n} clients") : trn(overdue.length, "{n} fournisseur", "{n} fournisseurs")} />
        <StatTile
          label={isClient ? tr("Chiffre d’affaires (TTC)") : tr("Volume d’achats")}
          value={money0(active.reduce((a, p) => a + ((isClient ? p.invoiced : p.purchased) || 0), 0))}
          icon={isClient ? "trendUp" : "cart"}
          tone="success"
        />
      </div>

      <Tabs
        className="mb-4"
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "all", label: isClient ? "Tous les clients" : "Tous les fournisseurs", count: active.length },
          { id: "credit", label: isClient ? "Clients avec solde" : "Fournisseurs avec Crédit", count: withBalance },
          { id: "archived", label: "Archivés", count: (rows || []).filter((p) => !p.active).length },
        ]}
      />
      <Toolbar>
        <SearchInput value={q} onChange={setQ} placeholder={tr("Nom, code, ICE, ville, téléphone…")} className="w-full sm:w-80" />
      </Toolbar>

      {rows !== null && !sorted.length ? (
        <Empty
          icon={isClient ? "clients" : "truck"}
          title={rows.length ? tr("Aucun résultat") : isClient ? tr("Aucun client pour le moment") : tr("Aucun fournisseur pour le moment")}
          action={
            !rows.length ? (
              <Button variant="primary" icon="plus" onClick={() => setEdit({})}>
                {tr("Ajouter")}
              </Button>
            ) : undefined
          }
        />
      ) : cards ? (
        <ul className="overflow-hidden rounded-2xl border border-fg/[0.07] bg-surface">
          {rows === null
            ? Array.from({ length: 5 }, (_, i) => <li key={i} className="h-20 animate-pulse border-b border-fg/[0.05] bg-fg/[0.02] last:border-0" />)
            : sorted.map((p) => (
                <li key={p.id} {...sel.row(p)} className="flex items-start gap-3 border-b border-fg/[0.05] bg-surface py-3.5 pe-2 ps-4 last:border-0">
                  <Link to={`${BASE[kind]}/${p.id}`} className="min-w-0 flex-1 space-y-1">
                    <span className="block break-words font-semibold leading-snug">{p.name}</span>
                    <span className="flex flex-wrap items-center gap-1.5 text-[13px] text-fg/55">
                      <Pill dot={false} tone={p.type === "company" ? "blue" : "violet"}>
                        {p.type === "company" ? tr("Entreprise") : tr("Particulier")}
                      </Pill>
                      {[p.city, p.category].filter(Boolean).join(" · ")}
                    </span>
                    {(balance(p) > 0.005 || (p.overdue || 0) > 0.005) && (
                      <span className="flex flex-wrap gap-x-3 text-[13px] font-semibold tabular-nums">
                        {balance(p) > 0.005 && (
                          <span className="text-amber-700">
                            {isClient ? tr("Solde") : tr("Dette")} {money0(balance(p))}
                          </span>
                        )}
                        {(p.overdue || 0) > 0.005 && (
                          <span className="text-brand-600">
                            {tr("En retard")} {money0(p.overdue)}
                          </span>
                        )}
                      </span>
                    )}
                  </Link>
                  <Menu items={rowMenu(p)} />
                </li>
              ))}
        </ul>
      ) : (
        <TableWrap minWidth={920}>
          <thead>
            <tr>
              <Th {...by("code")}>{tr("Code")}</Th>
              <Th {...by("name")}>{isClient ? tr("Client") : tr("Fournisseur")}</Th>
              <Th>{tr("Contact")}</Th>
              <Th align="right" {...by("volume")}>
                {isClient ? tr("Facturé") : tr("Achats")}
              </Th>
              <Th align="right" {...by("balance")}>
                {isClient ? tr("Solde") : tr("Dette")}
              </Th>
              <Th align="right" {...by("overdue")}>
                {tr("En retard")}
              </Th>
              <Th align="right" className="w-[110px]">
                {tr("Actions")}
              </Th>
            </tr>
          </thead>
          {rows === null ? (
            <SkeletonRows cols={7} />
          ) : (
            <tbody>
              {sorted.map((p) => (
                <tr key={p.id} {...sel.row(p)} className="hover:bg-fg/[0.015]">
                  <Td className="font-mono text-xs text-fg/55">{p.code || "—"}</Td>
                  <Td className="max-w-[280px]">
                    <Link to={`${BASE[kind]}/${p.id}`} className="block truncate font-semibold hover:text-brand-600">
                      {p.name}
                    </Link>
                    <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-fg/45">
                      <Pill dot={false} tone={p.type === "company" ? "blue" : "violet"}>
                        {p.type === "company" ? tr("Entreprise") : tr("Particulier")}
                      </Pill>
                      {[p.city, p.category].filter(Boolean).join(" · ")}
                    </span>
                  </Td>
                  <Td className="max-w-[220px] text-[13px] text-fg/65">
                    {p.contact_name && <span className="block truncate">{p.contact_name}</span>}
                    {p.email && (
                      <a href={`mailto:${p.email}`} className="block truncate hover:text-fg">
                        {p.email}
                      </a>
                    )}
                    {p.phone && (
                      <a href={`tel:${p.phone.replace(/\s/g, "")}`} className="block truncate hover:text-fg">
                        <bdi dir="ltr">{p.phone}</bdi>
                      </a>
                    )}
                  </Td>
                  <Td align="right">{money0((isClient ? p.invoiced : p.purchased) || 0)}</Td>
                  <Td align="right" className={cn("font-semibold", balance(p) > 0.005 ? "text-amber-700" : "text-fg/35")}>
                    {money0(balance(p))}
                  </Td>
                  <Td align="right" className={cn((p.overdue || 0) > 0.005 ? "font-semibold text-brand-600" : "text-fg/30")}>
                    {(p.overdue || 0) > 0.005 ? money0(p.overdue) : "—"}
                  </Td>
                  <Td align="right">
                    <div className="flex justify-end gap-0.5">
                      <IconButton icon="eye" label={tr("Fiche")} onClick={() => nav(`${BASE[kind]}/${p.id}`)} />
                      <IconButton icon="edit" label={tr("Modifier")} onClick={() => setEdit(p)} />
                      <Menu items={[...rowMenu(p), { label: "", divider: true }, { label: "Supprimer", icon: "trash", danger: true, onClick: () => remove(p) }]} />
                    </div>
                  </Td>
                </tr>
              ))}
            </tbody>
          )}
        </TableWrap>
      )}

      <PartyModal
        kind={kind}
        open={!!edit}
        initial={edit}
        onClose={() => {
          adding.current = false;
          setEdit(null);
        }}
        onSaved={() => {
          setEdit(null);
          if (adding.current) {
            adding.current = false;
            goBack();
          }
          void load();
          void loadForms();
        }}
      />
      <ClientFormModal open={!!formFor} client={formFor?.client} onClose={() => setFormFor(null)} onChanged={() => void loadForms()} />
      <ClientShareModal client={share} onClose={() => setShare(null)} onChanged={(card_token) => setRows((l) => l && l.map((x) => (x.id === share?.id ? { ...x, card_token } : x)))} />
    </div>
  );
}

/* ------------------------------------------------------------------ detail */

export function PartyDetail({ kind }: { kind: Kind }) {
  const isClient = kind === "clients";
  const { id } = useParams();
  const nav = useNavigate();
  const fb = useFeedback();
  const { has } = useAdmin();
  const [data, setData] = useState<{ item: Party; documents: BizDoc[]; payments: Payment[]; expenses: Expense[] } | null>(null);
  const [edit, setEdit] = useState(false);
  const [pay, setPay] = useState(false);
  const [share, setShare] = useState(false);
  const [ask, setAsk] = useState(false);
  const [tab, setTab] = useState<"docs" | "payments" | "expenses">("docs");

  const load = useCallback(async () => {
    try {
      setData(await api(`admin/biz/${kind}/${id}`));
    } catch (e) {
      fb.error(e);
      nav(BASE[kind], { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, id]);
  useEffect(() => {
    void load();
  }, [load]);

  if (!data) return <Loading />;
  const p = data.item;
  const ids = idLines(p, uiLang());
  const invoices = data.documents.filter((d) => d.type === "invoice" && !["draft", "cancelled"].includes(d.status));
  const open = data.documents.filter((d) => d.remaining > 0.005);

  return (
    <div>
      <PageHeader
        title={p.name}
        back={BASE[kind]}
        description={[p.code, p.type === "company" ? "Entreprise" : "Particulier", p.city, ids[0] && `${ids[0].label} ${ids[0].value}`].filter(Boolean).join(" · ")}
        actions={
          <>
            <Button icon="edit" onClick={() => setEdit(true)}>
              {tr("Modifier")}
            </Button>
            {isClient ? (
              <>
                <Button icon="qr" onClick={() => setShare(true)}>
                  {tr("PDF et QR code")}
                </Button>
                <Button icon="link" onClick={() => setAsk(true)}>
                  {tr("Faire vérifier par le client")}
                </Button>
                {has("calendar") && (
                  <Button icon="calendar" onClick={() => nav(`/admin/meetings?client=${p.id}`)}>
                    {tr("Rendez-vous")}
                  </Button>
                )}
                <Button icon="quote" onClick={() => nav(`/admin/sales/quotes/new?client=${p.id}`)}>
                  {tr("Devis")}
                </Button>
                <Button variant="dark" icon="invoice" onClick={() => nav(`/admin/sales/invoices/new?client=${p.id}`)}>
                  {tr("Facture")}
                </Button>
                {open.length > 0 && (
                  <Button variant="primary" icon="wallet" onClick={() => setPay(true)}>
                    {tr("Paiement")}
                  </Button>
                )}
              </>
            ) : (
              <Button variant="dark" icon="cart" onClick={() => nav(`/admin/purchases/orders/new?supplier=${p.id}`)}>
                {tr("Bon de commande")}
              </Button>
            )}
          </>
        }
      />

      {(p.overdue || 0) > 0.005 && <Alert title={tr(isClient ? "Créances en retard : {total}" : "Dettes en retard : {total}", { total: money0(p.overdue) })}>{tr("Des échéances sont dépassées.")} {isClient ? tr("Pensez à relancer le client.") : tr("Planifiez le règlement.")}</Alert>}

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {isClient ? (
          <>
            <StatTile label={tr("Total facturé")} value={money0(p.invoiced)} icon="invoice" sub={trn(invoices.length, "{n} facture", "{n} factures")} />
            <StatTile label={tr("Encaissé")} value={money0((p.paid || 0) + (p.credited || 0))} icon="wallet" tone="success" />
            <StatTile label={tr("Reste à recouvrer")} value={money0(p.remaining)} icon="coins" tone="warning" />
            <StatTile label={tr("Dernière facture")} value={p.last_date ? dateFr(p.last_date) : "—"} icon="calendar" sub={(p.open_credit || 0) > 0 ? tr("Avoirs disponibles : {total}", { total: money0(p.open_credit) }) : undefined} />
          </>
        ) : (
          <>
            <StatTile label={tr("Volume d’achats")} value={money0(p.purchased)} icon="cart" />
            <StatTile label={tr("Réglé")} value={money0(p.paid)} icon="wallet" tone="success" />
            <StatTile label={tr("Dette")} value={money0(p.debt)} icon="coins" tone="warning" sub={p.opening_balance ? tr("dont solde d’ouverture {total}", { total: money0(p.opening_balance) }) : undefined} />
            <StatTile label={tr("Prochaine échéance")} value={p.next_due ? dateFr(p.next_due) : "—"} icon="calendar" />
          </>
        )}
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0">
          <Tabs
            className="mb-4"
            value={tab}
            onChange={setTab}
            tabs={[
              { id: "docs", label: "Documents", count: data.documents.length },
              { id: "payments", label: "Paiements", count: data.payments.length },
              ...(!isClient ? [{ id: "expenses" as const, label: "Dépenses", count: data.expenses.length }] : []),
            ]}
          />
          {tab === "docs" &&
            (data.documents.length ? (
              <TableWrap minWidth={720}>
                <thead>
                  <tr>
                    <Th>{tr("Document")}</Th>
                    <Th>{tr("Date")}</Th>
                    <Th>{tr("Échéance")}</Th>
                    <Th align="right">{tr("Montant")}</Th>
                    <Th align="right">{tr("Reste")}</Th>
                    <Th>{tr("Statut")}</Th>
                  </tr>
                </thead>
                <tbody>
                  {data.documents.map((d) => (
                    <tr key={d.id} className="hover:bg-fg/[0.015]">
                      <Td>
                        <DocLink d={d} />
                        <span className="block text-xs text-fg/45">{docLabel(d.type)}</span>
                      </Td>
                      <Td>{dateFr(d.date)}</Td>
                      <Td>
                        <DueCell d={d} />
                      </Td>
                      <Td align="right" className="font-semibold">
                        {money(d.total, d.currency)}
                      </Td>
                      <Td align="right" className={d.remaining > 0.005 ? "text-brand-600" : "text-fg/30"}>
                        {d.remaining > 0.005 ? money(d.remaining, d.currency) : "—"}
                      </Td>
                      <Td>
                        <StatusPill status={d.effective_status} type={d.type} />
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </TableWrap>
            ) : (
              <Empty icon="file" title={tr("Aucun document")} />
            ))}
          {tab === "payments" &&
            (data.payments.length ? (
              <TableWrap minWidth={620}>
                <thead>
                  <tr>
                    <Th>{tr("Date")}</Th>
                    <Th>{tr("Document")}</Th>
                    <Th>{tr("Mode")}</Th>
                    <Th>{tr("Référence")}</Th>
                    <Th align="right">{tr("Montant")}</Th>
                  </tr>
                </thead>
                <tbody>
                  {data.payments.map((x) => (
                    <tr key={x.id}>
                      <Td>{dateFr(x.date)}</Td>
                      <Td>{x.type && x.number ? <DocLink d={{ id: x.document_id, type: x.type, number: x.number }} /> : "—"}</Td>
                      <Td>{METHODS[x.method] ? tr(METHODS[x.method]) : x.method}</Td>
                      <Td className="text-fg/55">{x.reference || "—"}</Td>
                      <Td align="right" className="font-semibold text-emerald-700">
                        {money(x.amount, x.currency)}
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </TableWrap>
            ) : (
              <Empty icon="wallet" title={tr("Aucun paiement")} />
            ))}
          {tab === "expenses" &&
            (data.expenses.length ? (
              <TableWrap minWidth={620}>
                <thead>
                  <tr>
                    <Th>{tr("Date")}</Th>
                    <Th>{tr("Description")}</Th>
                    <Th>{tr("Catégorie")}</Th>
                    <Th align="right">{tr("Montant")}</Th>
                    <Th align="right">{tr("Reste")}</Th>
                  </tr>
                </thead>
                <tbody>
                  {data.expenses.map((e) => (
                    <tr key={e.id}>
                      <Td>{dateFr(e.date)}</Td>
                      <Td>{e.description || "—"}</Td>
                      <Td className="text-fg/55">{e.category}</Td>
                      <Td align="right">{money(e.amount, e.currency)}</Td>
                      <Td align="right" className={e.remaining > 0 ? "text-brand-600" : "text-fg/30"}>
                        {e.remaining > 0 ? money(e.remaining, e.currency) : "—"}
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </TableWrap>
            ) : (
              <Empty icon="receipt" title={tr("Aucune dépense")} />
            ))}
        </div>
        <aside className="space-y-4">
          <Card title={tr("Coordonnées")}>
            <dl className="space-y-2.5 text-sm">
              {p.contact_name && <Info icon="account" v={p.contact_name} />}
              {p.email && <Info icon="mail" v={<a href={`mailto:${p.email}`} className="hover:text-brand-600">{p.email}</a>} />}
              {p.phone && (
                <Info
                  icon="whatsapp"
                  v={
                    <a href={`https://wa.me/${p.phone.replace(/[^\d]/g, "").replace(/^0/, "212")}`} target="_blank" rel="noreferrer" className="hover:text-brand-600">
                      {p.phone}
                    </a>
                  }
                />
              )}
              {p.website && (
                <Info
                  icon="globe"
                  v={
                    websiteUrl(p.website) ? (
                      <a href={websiteUrl(p.website)} target="_blank" rel="noreferrer" className="break-all hover:text-brand-600">
                        <bdi dir="ltr">{websiteText(p.website)}</bdi>
                      </a>
                    ) : (
                      p.website
                    )
                  }
                />
              )}
              {(p.address || p.city) && <Info icon="pin" v={[p.address, p.city, countryName(p.country, uiLang())].filter(Boolean).join(", ")} />}
              <Info icon="clock" v={tr("Paiement à {n} jours", { n: p.payment_terms })} />
            </dl>
          </Card>
          {(ids.length > 0 || p.legal_form || p.capital || p.activity) && (
            <Card title={tr("Identifiants légaux")}>
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
                {[...ids.map((x) => [x.label, x.value, true] as const), [tr("Forme juridique"), p.legal_form] as const, [tr("Capital social"), p.capital] as const, [tr("Activité"), p.activity] as const].map(([label, v, id]) =>
                  v ? (
                    <Fragment key={label}>
                      <dt className="text-fg/45">{label}</dt>
                      <dd className={id ? "font-mono" : undefined}>
                        <bdi>{v}</bdi>
                      </dd>
                    </Fragment>
                  ) : null,
                )}
              </dl>
            </Card>
          )}
          {p.notes && (
            <Card title={tr("Notes internes")}>
              <p className="whitespace-pre-line text-sm text-fg/70">{p.notes}</p>
            </Card>
          )}
        </aside>
      </div>

      <PartyModal
        kind={kind}
        open={edit}
        initial={p}
        onClose={() => setEdit(false)}
        onSaved={() => {
          setEdit(false);
          void load();
        }}
      />
      {isClient && (
        <>
          <ClientShareModal client={share ? p : null} onClose={() => setShare(false)} onChanged={(card_token) => setData((d) => d && { ...d, item: { ...d.item, card_token } })} />
          <ClientFormModal open={ask} client={p} onClose={() => setAsk(false)} />
        </>
      )}
      {isClient && (
        <PaymentModal
          open={pay}
          clientId={p.id}
          onClose={() => setPay(false)}
          onSaved={() => {
            setPay(false);
            void load();
          }}
        />
      )}
    </div>
  );
}

function Info({ icon, v }: { icon: string; v: React.ReactNode }) {
  return (
    <div className="flex items-start gap-2.5">
      <Icon name={icon} className="mt-0.5 h-4 w-4 shrink-0 text-fg/40" />
      <dd className="min-w-0 break-words">{v}</dd>
    </div>
  );
}
