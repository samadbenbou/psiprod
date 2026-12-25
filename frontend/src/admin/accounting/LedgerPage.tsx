/** Balance and general ledger (grand livre): all accounts, then one account line by line. */
import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { cn } from "../../lib/utils";
import { amount, dateFr, downloadCsv, money, round2 } from "../biz/calc";
import { TableWrap, Td, Th, Toolbar, type Period } from "../biz/components";
import { tr } from "../i18n";
import { Button, Empty, Loading, PageHeader, SearchInput, Select, useLoad } from "../ui";
import { DateRange, usePhone, yearSoFar } from "./shared";

type Balance = { account: string; name: string; opening: number; debit: number; credit: number; closing: number };
type Ledger = {
  account: string; name: string; from: string; to: string; opening: number;
  items: { key: string; date: string; journal: string; number?: string; ref: string; label: string; link?: string; party_name: string; debit: number; credit: number }[];
  parties: { party: string; name: string; balance: number }[];
};

/** Balance as accountants read it: the amount, then its side. */
const side = (v: number) => (v ? `${amount(Math.abs(v))} ${tr(v > 0 ? "D" : "C")}` : "—");

export default function LedgerPage() {
  const [sp, setSp] = useSearchParams();
  const account = sp.get("account") || "";
  const [period, setPeriod] = useState<Period>(yearSoFar);
  return account ? (
    <AccountLedger account={account} period={period} setPeriod={setPeriod} back={() => setSp({})} />
  ) : (
    <TrialBalance period={period} setPeriod={setPeriod} open={(a) => setSp({ account: a })} />
  );
}

function TrialBalance({ period, setPeriod, open }: { period: Period; setPeriod: (p: Period) => void; open: (a: string) => void }) {
  const phone = usePhone();
  const [q, setQ] = useState("");
  const { data } = useLoad<{ items: Balance[]; from: string; to: string }>(`admin/accounting/balance?from=${period.from}&to=${period.to}`);
  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (data?.items || []).filter((r) => !s || r.account.startsWith(s) || r.name.toLowerCase().includes(s));
  }, [data, q]);
  const sum = (f: (r: Balance) => number) => round2(rows.reduce((a, r) => a + f(r), 0));
  return (
    <div>
      <PageHeader
        title={tr("Grand livre et balance")}
        description={tr("Touchez un compte pour voir ses mouvements.")}
        actions={
          <Button
            icon="download"
            disabled={!rows.length}
            onClick={() => downloadCsv(`balance-${data?.to}.csv`, ["Compte", "Intitulé", "Solde d’ouverture", "Débit", "Crédit", "Solde débiteur", "Solde créditeur"], rows.map((r) => [r.account, r.name, r.opening, r.debit, r.credit, Math.max(0, r.closing), Math.max(0, -r.closing)]))}
          >
            {tr("Export CSV")}
          </Button>
        }
      />
      <Toolbar>
        <SearchInput value={q} onChange={setQ} placeholder={tr("Numéro ou nom du compte…")} className="w-full sm:w-72" />
        <DateRange value={period} onChange={setPeriod} />
      </Toolbar>
      {!data ? (
        <Loading />
      ) : !rows.length ? (
        <Empty icon="table" title={tr("Aucun mouvement")} />
      ) : phone ? (
        <ul className="overflow-hidden rounded-2xl border border-fg/[0.07] bg-surface">
          {rows.map((r) => (
            <li key={r.account} className="border-b border-fg/[0.06] last:border-0">
              <button type="button" onClick={() => open(r.account)} className="flex w-full items-baseline gap-3 px-4 py-3 text-start text-sm">
                <span className="w-12 shrink-0 font-semibold tabular-nums">{r.account}</span>
                <span className="min-w-0 flex-1 text-fg/70">{r.name}</span>
                <span className="shrink-0 font-medium tabular-nums">{side(r.closing)}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <TableWrap minWidth={720}>
          <thead>
            <tr>
              <Th>Compte</Th>
              <Th align="right">Ouverture</Th>
              <Th align="right">Débit</Th>
              <Th align="right">Crédit</Th>
              <Th align="right">Solde</Th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.account} className="hover:bg-fg/[0.015]">
                <Td>
                  <button type="button" onClick={() => open(r.account)} className="text-start hover:text-brand-600">
                    <span className="me-3 font-semibold tabular-nums">{r.account}</span>
                    <span className="text-fg/70">{r.name}</span>
                  </button>
                </Td>
                <Td align="right" className="whitespace-nowrap text-fg/60">{side(r.opening)}</Td>
                <Td align="right" className="whitespace-nowrap">{amount(r.debit)}</Td>
                <Td align="right" className="whitespace-nowrap">{amount(r.credit)}</Td>
                <Td align="right" className="whitespace-nowrap font-semibold">{side(r.closing)}</Td>
              </tr>
            ))}
            <tr className="font-semibold">
              <Td>{tr("Total")}</Td>
              <Td />
              <Td align="right" className="whitespace-nowrap">{amount(sum((r) => r.debit))}</Td>
              <Td align="right" className="whitespace-nowrap">{amount(sum((r) => r.credit))}</Td>
              <Td align="right" className="whitespace-nowrap">{side(sum((r) => r.closing))}</Td>
            </tr>
          </tbody>
        </TableWrap>
      )}
    </div>
  );
}

function AccountLedger({ account, period, setPeriod, back }: { account: string; period: Period; setPeriod: (p: Period) => void; back: () => void }) {
  const phone = usePhone();
  const [party, setParty] = useState("");
  const { data } = useLoad<Ledger>(`admin/accounting/ledger?account=${encodeURIComponent(account)}&from=${period.from}&to=${period.to}&party=${encodeURIComponent(party)}`);
  let running = data?.opening || 0;
  const rows = (data?.items || []).map((x) => ({ ...x, balance: (running = round2(running + x.debit - x.credit)) }));
  const title = (x: Ledger["items"][number]) =>
    x.link ? (
      <Link to={x.link} className="font-medium hover:text-brand-600">
        {x.label}
      </Link>
    ) : (
      <span className="font-medium">{x.label}</span>
    );
  return (
    <div>
      <button type="button" onClick={back} className="mb-3 inline-flex items-center gap-1.5 text-sm font-medium text-fg/60 hover:text-fg">
        <span aria-hidden className="rtl:rotate-180">←</span> {tr("Tous les comptes")}
      </button>
      <PageHeader
        title={`${account} · ${data?.name || ""}`}
        actions={
          <Button icon="download" disabled={!rows.length} onClick={() => downloadCsv(`grand-livre-${account}.csv`, ["Date", "Journal", "N° d’écriture", "Pièce", "Libellé", "Tiers", "Débit", "Crédit", "Solde"], rows.map((r) => [r.date, r.journal, r.number || "", r.ref, r.label, r.party_name, r.debit, r.credit, r.balance]))}>
            {tr("Export CSV")}
          </Button>
        }
      />
      <Toolbar>
        <DateRange value={period} onChange={setPeriod} />
        {!!data?.parties.length && (
          <Select value={party} onChange={(e) => setParty(e.target.value)} className="w-auto min-w-[220px] max-sm:w-full" aria-label={tr("Tiers")}>
            <option value="">{tr("Tous les tiers")}</option>
            {data.parties.map((p) => (
              <option key={p.party} value={p.party}>
                {p.name} ({side(p.balance)})
              </option>
            ))}
          </Select>
        )}
      </Toolbar>
      {!data ? (
        <Loading />
      ) : (
        <>
          <div className="mb-4 flex flex-wrap gap-x-8 gap-y-2 rounded-2xl border border-fg/[0.07] bg-surface px-5 py-4 text-sm">
            <span className="text-fg/55">
              {tr("Ouverture")} <b className="ms-1 text-fg tabular-nums">{side(data.opening)}</b>
            </span>
            <span className="text-fg/55">
              {tr("Solde")} <b className="ms-1 text-fg tabular-nums">{side(running)}</b>
            </span>
          </div>
          {!rows.length ? (
            <Empty icon="table" title={tr("Aucun mouvement")} />
          ) : phone ? (
            <ul className="overflow-hidden rounded-2xl border border-fg/[0.07] bg-surface">
              {rows.map((r) => (
                <li key={r.key} className="border-b border-fg/[0.06] px-4 py-3 text-sm last:border-0">
                  <div className="flex items-start justify-between gap-3">
                    <span className="min-w-0">{title(r)}</span>
                    <span className="shrink-0 font-semibold tabular-nums">{side(r.debit - r.credit)}</span>
                  </div>
                  <p className="mt-0.5 flex justify-between gap-3 text-xs text-fg/45">
                    <span>
                      {dateFr(r.date)} · {r.number || r.journal}
                    </span>
                    <span className="tabular-nums">{tr("Solde")} {side(r.balance)}</span>
                  </p>
                </li>
              ))}
            </ul>
          ) : (
            <TableWrap minWidth={720}>
              <thead>
                <tr>
                  <Th>Date</Th>
                  <Th>Journal</Th>
                  <Th>Libellé</Th>
                  <Th align="right">Débit</Th>
                  <Th align="right">Crédit</Th>
                  <Th align="right">Solde</Th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.key} className="hover:bg-fg/[0.015]">
                    <Td className="whitespace-nowrap text-fg/70">{dateFr(r.date)}</Td>
                    <Td className="whitespace-nowrap text-fg/60">{r.number || r.journal}</Td>
                    <Td>
                      {title(r)}
                      {r.ref && <span className="block text-xs text-fg/45">{r.ref}</span>}
                    </Td>
                    <Td align="right" className="whitespace-nowrap">{r.debit ? amount(r.debit) : ""}</Td>
                    <Td align="right" className="whitespace-nowrap">{r.credit ? amount(r.credit) : ""}</Td>
                    <Td align="right" className={cn("whitespace-nowrap font-medium")}>{side(r.balance)}</Td>
                  </tr>
                ))}
              </tbody>
            </TableWrap>
          )}
          {account === "5161" && running < 0 && <p className="mt-3 text-sm text-brand-600">{tr("Une caisse ne peut pas être négative : il manque un retrait ou un apport de {v}.", { v: money(-running) })}</p>}
        </>
      )}
    </div>
  );
}
