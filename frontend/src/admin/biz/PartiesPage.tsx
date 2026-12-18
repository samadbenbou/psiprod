/** Clients & Fournisseurs: directory with balances / debts, and a detail page with the full history. */
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { api } from "../../lib/api";
import { cn } from "../../lib/utils";
import { StatTile } from "../charts";
import { Button, Card, Empty, Icon, IconButton, Loading, PageHeader, useFeedback } from "../ui";
import { DOC_META, METHODS, dateFr, downloadCsv, money, money0 } from "./calc";
import { Alert, DocLink, DueCell, Menu, PartyModal, PaymentModal, Pill, SearchInput, SkeletonRows, StatusPill, TableWrap, Tabs, Td, Th, Toolbar, useSort } from "./components";
import type { BizDoc, Expense, Party, Payment } from "./types";

type Kind = "clients" | "suppliers";
const BASE: Record<Kind, string> = { clients: "/admin/sales/clients", suppliers: "/admin/purchases/suppliers" };

export function PartiesPage({ kind }: { kind: Kind }) {
  const isClient = kind === "clients";
  const nav = useNavigate();
  const fb = useFeedback();
  const [rows, setRows] = useState<Party[] | null>(null);
  const [q, setQ] = useState("");
  const [tab, setTab] = useState<"all" | "credit" | "archived">("all");
  const [edit, setEdit] = useState<Partial<Party> | null>(null);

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

  const balance = (p: Party) => (isClient ? p.remaining || 0 : p.debt || 0);
  const filtered = useMemo(() => {
    let list = rows || [];
    if (tab === "archived") list = list.filter((p) => !p.active);
    else list = list.filter((p) => p.active);
    if (tab === "credit") list = list.filter((p) => balance(p) > 0.005);
    const s = q.trim().toLowerCase();
    if (s) list = list.filter((p) => `${p.name} ${p.code} ${p.email} ${p.phone} ${p.city} ${p.ice} ${p.contact_name} ${p.category || ""}`.toLowerCase().includes(s));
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

  return (
    <div>
      <PageHeader
        title={isClient ? "Clients" : "Fournisseurs"}
        description={isClient ? "Annuaire clients avec historique de facturation et soldes." : "Annuaire fournisseurs, dettes et échéances de règlement."}
        actions={
          <>
            <Button
              icon="download"
              disabled={!sorted.length}
              onClick={() =>
                downloadCsv(
                  `${kind}.csv`,
                  isClient
                    ? ["Code", "Type", "Nom", "Contact", "E-mail", "Téléphone", "Ville", "ICE", "Facturé (MAD)", "Encaissé (MAD)", "Solde (MAD)", "En retard (MAD)"]
                    : ["Code", "Type", "Nom", "Catégorie", "E-mail", "Téléphone", "Ville", "ICE", "Achats (MAD)", "Réglé (MAD)", "Dette (MAD)", "Échu (MAD)"],
                  sorted.map((p) => [p.code, p.type === "company" ? "Entreprise" : "Particulier", p.name, isClient ? p.contact_name : p.category, p.email, p.phone, p.city, p.ice, isClient ? p.invoiced : p.purchased, p.paid, balance(p), p.overdue]),
                )
              }
            >
              Export CSV
            </Button>
            <Button variant="primary" icon="plus" onClick={() => setEdit({})}>
              {isClient ? "Nouveau client" : "Nouveau fournisseur"}
            </Button>
          </>
        }
      />

      {!isClient && overdue.length > 0 && (
        <Alert title={`${overdue.length} fournisseur${overdue.length > 1 ? "s" : ""} avec une dette échue : ${money0(overdueTotal)}`} action={<Button size="sm" onClick={() => setTab("credit")}>Voir</Button>}>
          {overdue
            .slice(0, 4)
            .map((p) => `${p.name} (${money0(p.overdue)})`)
            .join(" · ")}
        </Alert>
      )}

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile label={isClient ? "Clients actifs" : "Fournisseurs actifs"} value={String(active.length)} icon={isClient ? "clients" : "truck"} />
        <StatTile label={isClient ? "Reste à recouvrer" : "Dette totale"} value={money0(totalBalance)} icon="coins" tone="warning" sub={`${withBalance} fiche${withBalance > 1 ? "s" : ""} avec solde`} onClick={() => setTab("credit")} />
        <StatTile label={isClient ? "Créances en retard" : "Dette échue"} value={money0(overdueTotal)} icon="alert" tone="danger" sub={`${overdue.length} ${isClient ? "client" : "fournisseur"}${overdue.length > 1 ? "s" : ""}`} />
        <StatTile
          label={isClient ? "Chiffre d’affaires (TTC)" : "Volume d’achats"}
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
        <SearchInput value={q} onChange={setQ} placeholder="Nom, code, ICE, ville, téléphone…" className="w-full sm:w-80" />
      </Toolbar>

      {rows !== null && !sorted.length ? (
        <Empty
          icon={isClient ? "clients" : "truck"}
          title={rows.length ? "Aucun résultat" : isClient ? "Aucun client pour le moment" : "Aucun fournisseur pour le moment"}
          action={
            !rows.length ? (
              <Button variant="primary" icon="plus" onClick={() => setEdit({})}>
                Ajouter
              </Button>
            ) : undefined
          }
        />
      ) : (
        <TableWrap minWidth={920}>
          <thead>
            <tr>
              <Th {...by("code")}>Code</Th>
              <Th {...by("name")}>{isClient ? "Client" : "Fournisseur"}</Th>
              <Th>Contact</Th>
              <Th align="right" {...by("volume")}>
                {isClient ? "Facturé" : "Achats"}
              </Th>
              <Th align="right" {...by("balance")}>
                {isClient ? "Solde" : "Dette"}
              </Th>
              <Th align="right" {...by("overdue")}>
                En retard
              </Th>
              <Th align="right" className="w-[110px]">
                Actions
              </Th>
            </tr>
          </thead>
          {rows === null ? (
            <SkeletonRows cols={7} />
          ) : (
            <tbody>
              {sorted.map((p) => (
                <tr key={p.id} className="hover:bg-fg/[0.015]">
                  <Td className="font-mono text-xs text-fg/55">{p.code || "—"}</Td>
                  <Td className="max-w-[280px]">
                    <Link to={`${BASE[kind]}/${p.id}`} className="block truncate font-semibold hover:text-brand-600">
                      {p.name}
                    </Link>
                    <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-fg/45">
                      <Pill dot={false} tone={p.type === "company" ? "blue" : "violet"}>
                        {p.type === "company" ? "Entreprise" : "Particulier"}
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
                        {p.phone}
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
                      <IconButton icon="eye" label="Fiche" onClick={() => nav(`${BASE[kind]}/${p.id}`)} />
                      <IconButton icon="edit" label="Modifier" onClick={() => setEdit(p)} />
                      <Menu
                        items={[
                          ...(isClient
                            ? [
                                { label: "Nouvelle facture", icon: "invoice", to: `/admin/sales/invoices/new?client=${p.id}` },
                                { label: "Nouveau devis", icon: "quote", to: `/admin/sales/quotes/new?client=${p.id}` },
                                { label: "Paiements du client", icon: "wallet", to: `/admin/sales/payments?client=${p.id}` },
                              ]
                            : [{ label: "Nouveau bon de commande", icon: "cart", to: `/admin/purchases/orders/new?supplier=${p.id}` }]),
                          { label: "", divider: true },
                          { label: "Supprimer", icon: "trash", danger: true, onClick: () => remove(p) },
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

      <PartyModal
        kind={kind}
        open={!!edit}
        initial={edit}
        onClose={() => setEdit(null)}
        onSaved={() => {
          setEdit(null);
          void load();
        }}
      />
    </div>
  );
}

/* ------------------------------------------------------------------ detail */

export function PartyDetail({ kind }: { kind: Kind }) {
  const isClient = kind === "clients";
  const { id } = useParams();
  const nav = useNavigate();
  const fb = useFeedback();
  const [data, setData] = useState<{ item: Party; documents: BizDoc[]; payments: Payment[]; expenses: Expense[] } | null>(null);
  const [edit, setEdit] = useState(false);
  const [pay, setPay] = useState(false);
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
  const invoices = data.documents.filter((d) => d.type === "invoice" && !["draft", "cancelled"].includes(d.status));
  const open = data.documents.filter((d) => d.remaining > 0.005);

  return (
    <div>
      <PageHeader
        title={p.name}
        back={BASE[kind]}
        description={[p.code, p.type === "company" ? "Entreprise" : "Particulier", p.city, p.ice && `ICE ${p.ice}`].filter(Boolean).join(" · ")}
        actions={
          <>
            <Button icon="edit" onClick={() => setEdit(true)}>
              Modifier
            </Button>
            {isClient ? (
              <>
                <Button icon="quote" onClick={() => nav(`/admin/sales/quotes/new?client=${p.id}`)}>
                  Devis
                </Button>
                <Button variant="dark" icon="invoice" onClick={() => nav(`/admin/sales/invoices/new?client=${p.id}`)}>
                  Facture
                </Button>
                {open.length > 0 && (
                  <Button variant="primary" icon="wallet" onClick={() => setPay(true)}>
                    Paiement
                  </Button>
                )}
              </>
            ) : (
              <Button variant="dark" icon="cart" onClick={() => nav(`/admin/purchases/orders/new?supplier=${p.id}`)}>
                Bon de commande
              </Button>
            )}
          </>
        }
      />

      {(p.overdue || 0) > 0.005 && <Alert title={`${isClient ? "Créances" : "Dettes"} en retard : ${money0(p.overdue)}`}>Des échéances sont dépassées. {isClient ? "Pensez à relancer le client." : "Planifiez le règlement."}</Alert>}

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {isClient ? (
          <>
            <StatTile label="Total facturé" value={money0(p.invoiced)} icon="invoice" sub={`${invoices.length} facture${invoices.length > 1 ? "s" : ""}`} />
            <StatTile label="Encaissé" value={money0((p.paid || 0) + (p.credited || 0))} icon="wallet" tone="success" />
            <StatTile label="Reste à recouvrer" value={money0(p.remaining)} icon="coins" tone="warning" />
            <StatTile label="Dernière facture" value={p.last_date ? dateFr(p.last_date) : "—"} icon="calendar" sub={(p.open_credit || 0) > 0 ? `Avoirs disponibles : ${money0(p.open_credit)}` : undefined} />
          </>
        ) : (
          <>
            <StatTile label="Volume d’achats" value={money0(p.purchased)} icon="cart" />
            <StatTile label="Réglé" value={money0(p.paid)} icon="wallet" tone="success" />
            <StatTile label="Dette" value={money0(p.debt)} icon="coins" tone="warning" sub={p.opening_balance ? `dont solde d’ouverture ${money0(p.opening_balance)}` : undefined} />
            <StatTile label="Prochaine échéance" value={p.next_due ? dateFr(p.next_due) : "—"} icon="calendar" />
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
                    <Th>Document</Th>
                    <Th>Date</Th>
                    <Th>Échéance</Th>
                    <Th align="right">Montant</Th>
                    <Th align="right">Reste</Th>
                    <Th>Statut</Th>
                  </tr>
                </thead>
                <tbody>
                  {data.documents.map((d) => (
                    <tr key={d.id} className="hover:bg-fg/[0.015]">
                      <Td>
                        <DocLink d={d} />
                        <span className="block text-xs text-fg/45">{DOC_META[d.type].label}</span>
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
              <Empty icon="file" title="Aucun document" />
            ))}
          {tab === "payments" &&
            (data.payments.length ? (
              <TableWrap minWidth={620}>
                <thead>
                  <tr>
                    <Th>Date</Th>
                    <Th>Document</Th>
                    <Th>Mode</Th>
                    <Th>Référence</Th>
                    <Th align="right">Montant</Th>
                  </tr>
                </thead>
                <tbody>
                  {data.payments.map((x) => (
                    <tr key={x.id}>
                      <Td>{dateFr(x.date)}</Td>
                      <Td>{x.type && x.number ? <DocLink d={{ id: x.document_id, type: x.type, number: x.number }} /> : "—"}</Td>
                      <Td>{METHODS[x.method] || x.method}</Td>
                      <Td className="text-fg/55">{x.reference || "—"}</Td>
                      <Td align="right" className="font-semibold text-emerald-700">
                        {money(x.amount, x.currency)}
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </TableWrap>
            ) : (
              <Empty icon="wallet" title="Aucun paiement" />
            ))}
          {tab === "expenses" &&
            (data.expenses.length ? (
              <TableWrap minWidth={620}>
                <thead>
                  <tr>
                    <Th>Date</Th>
                    <Th>Description</Th>
                    <Th>Catégorie</Th>
                    <Th align="right">Montant</Th>
                    <Th align="right">Reste</Th>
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
              <Empty icon="receipt" title="Aucune dépense" />
            ))}
        </div>
        <aside className="space-y-4">
          <Card title="Coordonnées">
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
              {(p.address || p.city) && <Info icon="pin" v={[p.address, p.city, p.country].filter(Boolean).join(", ")} />}
              <Info icon="clock" v={`Paiement à ${p.payment_terms} jours`} />
            </dl>
          </Card>
          {(p.ice || p.rc || p.if_number) && (
            <Card title="Identifiants légaux">
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
                {p.ice && (
                  <>
                    <dt className="text-fg/45">ICE</dt>
                    <dd className="font-mono">{p.ice}</dd>
                  </>
                )}
                {p.rc && (
                  <>
                    <dt className="text-fg/45">RC</dt>
                    <dd className="font-mono">{p.rc}</dd>
                  </>
                )}
                {p.if_number && (
                  <>
                    <dt className="text-fg/45">IF</dt>
                    <dd className="font-mono">{p.if_number}</dd>
                  </>
                )}
              </dl>
            </Card>
          )}
          {p.notes && (
            <Card title="Notes internes">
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
