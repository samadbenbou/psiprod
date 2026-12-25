/** Companies of the contacts, clients or not yet, with what they are worth. */
import { useMemo, useState } from "react";
import { Link } from "react-router";
import { useMedia } from "../../lib/media";
import { dateFr, money0 } from "../biz/calc";
import { Pill, TableWrap, Td, Th, Toolbar, useSort } from "../biz/components";
import { useAdmin } from "../context";
import { tr, trn } from "../i18n";
import { Avatar } from "../security-ui";
import { Empty, Loading, PageHeader, SearchInput, useLoad } from "../ui";
import { dealsText, matches } from "./shared";
import type { Company } from "./types";

export default function CompaniesPage() {
  const { can } = useAdmin();
  const { data } = useLoad<{ items: Company[] }>("admin/crm/companies");
  const [q, setQ] = useState("");
  const phone = useMedia("(max-width: 767px)");
  const list = useMemo(() => (data?.items ?? []).filter((c) => matches(q, c.name, c.city, ...c.people)), [data, q]);
  const { sorted, by } = useSort(list, { key: "last", dir: "desc" }, (c, k) => (k === "last" ? c.last_at : k === "open" ? c.open_amount : k === "won" ? c.won_amount : k === "contacts" ? c.contacts : c.name));
  if (!data) return <Loading />;
  /** The client file when there is one, else the people of this company. */
  const to = (c: Company) => (c.client_id && can("biz") ? `/admin/sales/clients/${c.client_id}` : `/admin/crm/contacts?q=${encodeURIComponent(c.name)}`);
  const state = (c: Company) => <Pill tone={c.client_id ? "green" : "blue"}>{tr(c.client_id ? "Client" : "Prospect")}</Pill>;
  return (
    <div>
      <PageHeader title="Sociétés" description="La liste se fait toute seule, à partir de la société écrite sur chaque contact et des fiches clients." />
      <Toolbar>
        <SearchInput value={q} onChange={setQ} placeholder={tr("Société, ville ou contact…")} className="w-full sm:w-80" />
      </Toolbar>
      {!sorted.length ? (
        <Empty icon="briefcase" title={data.items.length ? "Aucun résultat" : "Aucune société pour le moment"} />
      ) : phone ? (
        <ul className="overflow-hidden rounded-2xl border border-fg/[0.07] bg-surface">
          {sorted.map((c) => (
            <li key={c.name} className="border-b border-fg/[0.05] last:border-0">
              <Link to={to(c)} className="flex items-start gap-3 px-4 py-3.5">
                <Avatar name={c.name} size={40} rounded="lg" />
                <span className="min-w-0 flex-1 space-y-1">
                  <span className="block break-words font-semibold leading-snug">{c.name}</span>
                  <span className="block truncate text-[13px] text-fg/55">{[c.city, c.people.join(", ")].filter(Boolean).join(" · ")}</span>
                  <span className="flex flex-wrap items-center gap-2 text-[13px] tabular-nums">
                    {state(c)}
                    {c.open_deals > 0 && (
                      <span>
                        {dealsText(c.open_deals)} · <b>{money0(c.open_amount)}</b>
                      </span>
                    )}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <TableWrap minWidth={880}>
          <thead>
            <tr>
              <Th {...by("name")}>Société</Th>
              <Th {...by("contacts")}>Contacts</Th>
              <Th align="right" {...by("open")}>
                En cours
              </Th>
              <Th align="right" {...by("won")}>
                Gagné
              </Th>
              <Th {...by("last")}>Dernière activité</Th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((c) => (
              <tr key={c.name} className="hover:bg-fg/[0.015]">
                <Td className="max-w-[320px]">
                  <span className="flex items-center gap-3">
                    <Avatar name={c.name} size={34} rounded="lg" />
                    <span className="min-w-0">
                      <Link to={to(c)} className="block truncate font-semibold hover:text-brand-600">
                        {c.name}
                      </Link>
                      <span className="flex items-center gap-1.5 text-xs text-fg/45">
                        {state(c)} {c.city}
                      </span>
                    </span>
                  </span>
                </Td>
                <Td className="max-w-[260px] text-[13px] text-fg/65">
                  <Link to={`/admin/crm/contacts?q=${encodeURIComponent(c.name)}`} className="block truncate hover:text-brand-600">
                    {c.people.join(", ")}
                  </Link>
                  <span className="text-xs text-fg/45">{trn(c.contacts, "{n} contact", "{n} contacts")}</span>
                </Td>
                <Td align="right">
                  {c.open_deals ? <span className="font-semibold">{money0(c.open_amount)}</span> : <span className="text-fg/30">—</span>}
                  {c.open_deals > 0 && <span className="block text-xs text-fg/45">{dealsText(c.open_deals)}</span>}
                </Td>
                <Td align="right" className={c.won_deals ? "font-semibold text-emerald-700" : "text-fg/30"}>
                  {c.won_deals ? money0(c.won_amount) : "—"}
                </Td>
                <Td className="tabular-nums text-fg/60">{dateFr(c.last_at)}</Td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
      )}
    </div>
  );
}
