/** Contrats: list with status tabs, client filter and search. */
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router";
import { api } from "../../lib/api";
import { Button, Empty, PageHeader, SearchInput, useFeedback } from "../ui";
import { dateFr, money } from "./calc";
import { Menu, PartySelect, SkeletonRows, TableWrap, Tabs, Td, Th, Toolbar, useSort } from "./components";
import { CONTRACT_STATUS, ContractStatusPill } from "./ContractParts";
import type { Contract, ContractStatus } from "./types";
import { tr, trNode } from "../i18n";
import { useRowSelect } from "../select";

type Row = Pick<Contract, "id" | "number" | "client_id" | "quote_id" | "lang" | "title" | "subject" | "status" | "date" | "start_date" | "end_date" | "currency" | "total" | "total_ht" | "signed_at" | "share_token" | "client_name" | "quote_number">;
type Tab = "all" | ContractStatus;

export function ContractList() {
  const nav = useNavigate();
  const fb = useFeedback();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [tab, setTab] = useState<Tab>("all");
  const [q, setQ] = useState("");
  const [client, setClient] = useState<number | null>(null);

  const load = async () => {
    try {
      const r = await api<{ items: Row[] }>(`admin/biz/contracts${client ? `?client_id=${client}` : ""}`);
      setRows(r.items);
    } catch (e) {
      fb.error(e);
      setRows([]);
    }
  };
  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client]);

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (rows || []).filter((k) => (tab === "all" || k.status === tab) && (!s || `${k.number} ${k.client_name || ""} ${k.subject} ${trNode(k.title)} ${k.quote_number || ""}`.toLowerCase().includes(s)));
  }, [rows, tab, q]);
  const { sorted, by } = useSort(filtered, { key: "date", dir: "desc" }, (k, key) =>
    key === "number" ? k.number : key === "client" ? k.client_name : key === "total" ? k.total : key === "status" ? k.status : key === "end" ? k.end_date : k.date,
  );
  const count = (s: ContractStatus) => (rows || []).filter((k) => k.status === s).length;

  const remove = async (k: Row) => {
    if (!(await fb.confirm({ title: `Supprimer le contrat ${k.number} ?`, text: "Cette action est définitive.", confirmLabel: "Supprimer", danger: true }))) return;
    try {
      await api(`admin/biz/contracts/${k.id}`, { method: "DELETE" });
      fb.success("Contrat supprimé.");
      void load();
    } catch (e) {
      fb.error(e);
    }
  };

  const sel = useRowSelect({ rows: sorted, path: (r) => `admin/biz/contracts/${r.id}`, onDeleted: () => void load() });

  return (
    <div>
      {sel.bar}
      <PageHeader
        title={tr("Contrats")}
        description={tr("Contrats de prestation (FR / AR / EN) selon le droit marocain : calendrier, prix, échéancier de paiement, signatures. Créez-les depuis un devis en un clic.")}
        actions={
          <Button variant="primary" icon="plus" onClick={() => nav("/admin/sales/contracts/new")}>
            {tr("Nouveau contrat")}
          </Button>
        }
      />
      <Tabs<Tab>
        tabs={[{ id: "all", label: "Tous", count: rows?.length }, ...(Object.keys(CONTRACT_STATUS) as ContractStatus[]).map((s) => ({ id: s, label: CONTRACT_STATUS[s].label, count: count(s) }))]}
        value={tab}
        onChange={setTab}
        className="mb-4"
      />
      <Toolbar>
        <SearchInput value={q} onChange={setQ} placeholder={tr("N°, client, objet, devis…")} className="w-full sm:w-72" />
        <div className="w-full sm:w-64">
          <PartySelect kind="clients" value={client} onChange={(id) => setClient(id)} allowEmpty="Tous les clients" placeholder={tr("Tous les clients")} />
        </div>
      </Toolbar>

      {rows !== null && !sorted.length ? (
        <Empty
          icon="stamp"
          title={rows.length ? tr("Aucun résultat avec ces filtres") : tr("Aucun contrat pour le moment")}
          text={rows.length ? tr("Modifiez la recherche ou les filtres.") : tr("Ouvrez un devis accepté et choisissez « Créer un contrat », ou partez d’un contrat vierge.")}
          action={
            !rows.length ? (
              <Button variant="primary" icon="plus" onClick={() => nav("/admin/sales/contracts/new")}>
                {tr("Nouveau contrat")}
              </Button>
            ) : undefined
          }
        />
      ) : (
        <TableWrap minWidth={860}>
          <thead>
            <tr>
              <Th {...by("number")}>N°</Th>
              <Th {...by("client")}>{tr("Client")}</Th>
              <Th {...by("date")}>{tr("Date")}</Th>
              <Th {...by("end")}>{tr("Livraison")}</Th>
              <Th>{tr("Langue")}</Th>
              <Th align="right" {...by("total")}>
                {tr("Montant TTC")}
              </Th>
              <Th {...by("status")}>{tr("Statut")}</Th>
              <Th align="right" className="w-[72px]">
                <span className="sr-only">{tr("Actions")}</span>
              </Th>
            </tr>
          </thead>
          {rows === null ? (
            <SkeletonRows cols={8} />
          ) : (
            <tbody>
              {sorted.map((k) => (
                <tr key={k.id} {...sel.row(k)} className="transition-colors hover:bg-fg/[0.015]">
                  <Td>
                    <Link to={`/admin/sales/contracts/${k.id}`} className="font-semibold hover:text-brand-600">
                      {k.number}
                    </Link>
                    {k.quote_number && <span className="block text-[11px] text-fg/45">{tr("Devis")} {k.quote_number}</span>}
                  </Td>
                  <Td className="max-w-[260px]">
                    <span className="block truncate font-medium">{k.client_name || "—"}</span>
                    {k.subject && (
                      <span className="block truncate text-xs text-fg/45" dir="auto">
                        {k.subject}
                      </span>
                    )}
                  </Td>
                  <Td className="whitespace-nowrap text-fg/70">{dateFr(k.date)}</Td>
                  <Td className="whitespace-nowrap text-fg/70">{dateFr(k.end_date)}</Td>
                  <Td className="text-xs font-semibold uppercase text-fg/55">{k.lang}</Td>
                  <Td align="right" className="whitespace-nowrap font-semibold">
                    {money(k.total, k.currency)}
                  </Td>
                  <Td>
                    <ContractStatusPill status={k.status} />
                    {k.status === "signed" && k.signed_at && <span className="mt-0.5 block text-[11px] text-fg/45">{tr("le")} {dateFr(k.signed_at)}</span>}
                  </Td>
                  <Td align="right">
                    <Menu
                      items={[
                        { label: "Voir", icon: "eye", to: `/admin/sales/contracts/${k.id}` },
                        { label: "Éditer", icon: "edit", to: `/admin/sales/contracts/${k.id}/edit` },
                        { label: "", divider: true },
                        { label: "Supprimer", icon: "trash", danger: true, onClick: () => void remove(k) },
                      ]}
                    />
                  </Td>
                </tr>
              ))}
            </tbody>
          )}
        </TableWrap>
      )}
    </div>
  );
}
