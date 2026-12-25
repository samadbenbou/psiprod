/** Écritures: every entry of the books, automatic or typed by the accountant. */
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { api } from "../../lib/api";
import { useGoBack } from "../../lib/go-back";
import { cn } from "../../lib/utils";
import { amount, dateFr, downloadCsv, money, newKey, round2, today } from "../biz/calc";
import { Menu, Pill, Toolbar, type MenuItem, type Period } from "../biz/components";
import { tr, trn } from "../i18n";
import { Button, Empty, Field, IconButton, Input, Loading, Modal, PageHeader, SearchInput, Select, useFeedback, useLoad } from "../ui";
import { AccountSelect, ClassifyModal, DateRange, JOURNALS, csvDate, yearSoFar, type Account, type Entry, type Names } from "./shared";

type Data = { items: Entry[]; total: number; closed_until: string; start: string; names: Names; accounts: Account[] };
const PAGE = 60;

export default function EntriesPage() {
  const fb = useFeedback();
  const nav = useNavigate();
  const [sp, setSp] = useSearchParams();
  const goBack = useGoBack();
  /** Opened by "Create" from another page: back there once it is added. */
  const adding = useRef(sp.get("new") === "1");
  const [period, setPeriod] = useState<Period>(yearSoFar);
  const [journal, setJournal] = useState("");
  const [q, setQ] = useState("");
  const [shown, setShown] = useState(PAGE);
  const [edit, setEdit] = useState<Partial<Entry> | null>(null);
  const [target, setTarget] = useState<{ key: string; label: string; account: string } | null>(null);
  const { data, reload } = useLoad<Data>(`admin/accounting/entries?${new URLSearchParams({ from: period.from, to: period.to, journal })}`);

  useEffect(() => {
    if (sp.get("new") !== "1") return;
    setEdit({});
    setSp({}, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => setShown(PAGE), [q, journal, period]);

  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (data?.items || []).filter((e) => !s || `${e.label} ${e.ref} ${e.number || ""} ${e.lines.map((l) => `${l.account} ${l.party_name || ""} ${l.debit || l.credit}`).join(" ")}`.toLowerCase().includes(s));
  }, [data, q]);

  const remove = async (e: Entry) => {
    if (!(await fb.confirm({ title: tr("Supprimer cette écriture ?"), text: e.label, confirmLabel: tr("Supprimer"), danger: true }))) return;
    try {
      await api(`admin/accounting/entries/${e.id}`, { method: "DELETE" });
      fb.success(tr("Écriture supprimée."));
      void reload();
    } catch (err) {
      fb.error(err);
    }
  };
  /** The account to change: the charge or income line, not the VAT nor the client or supplier. */
  const mainLine = (e: Entry) => e.lines.find((l) => !/^(3455|4455|3421|4411)/.test(l.account)) || e.lines[0];
  const menu = (e: Entry): MenuItem[] => [
    ...(e.link ? [{ label: "Ouvrir le document", icon: "external", onClick: () => nav(e.link || "") }] : []),
    ...(e.editable ? [{ label: "Changer le compte", icon: "tag", onClick: () => setTarget({ key: e.key, label: e.label, account: mainLine(e).account }) }] : []),
    ...(e.by_hand && e.status === "draft" ? [{ label: "Modifier", icon: "edit", onClick: () => setEdit(e) }] : []),
    ...(e.by_hand ? [{ label: "Dupliquer", icon: "duplicate", onClick: () => setEdit({ ...e, id: undefined, date: today() }) }] : []),
    ...(e.by_hand && e.status === "draft" ? [{ label: "", divider: true }, { label: "Supprimer", icon: "trash", danger: true, onClick: () => void remove(e) }] : []),
  ];

  const exportCsv = () =>
    downloadCsv(
      `ecritures-${csvDate()}.csv`,
      ["Journal", "Date", "N° d’écriture", "Compte", "Intitulé du compte", "Tiers", "Pièce", "Libellé", "Débit", "Crédit"],
      [...list].reverse().flatMap((e) => e.lines.map((l) => [e.journal, e.date, e.number || "", l.account, data?.names[l.account] || "", l.party_name || "", e.ref, e.label, l.debit, l.credit])),
    );

  return (
    <div>
      <PageHeader
        title={tr("Écritures")}
        description={tr("Journal des ventes, des achats, de la banque et de la caisse.")}
        actions={
          <>
            <Button icon="download" disabled={!list.length} onClick={exportCsv}>
              {tr("Export CSV")}
            </Button>
            <Button variant="primary" icon="plus" onClick={() => setEdit({})}>
              {tr("Nouvelle écriture")}
            </Button>
          </>
        }
      />
      <Toolbar>
        <SearchInput value={q} onChange={setQ} placeholder={tr("Libellé, compte, tiers, montant…")} className="w-full sm:w-72" />
        <Select value={journal} onChange={(e) => setJournal(e.target.value)} className="w-auto min-w-[170px] max-sm:w-full" aria-label={tr("Journal")}>
          <option value="">{tr("Tous les journaux")}</option>
          {Object.entries(JOURNALS).map(([k, v]) => (
            <option key={k} value={k}>
              {k} · {tr(v)}
            </option>
          ))}
        </Select>
        <DateRange value={period} onChange={setPeriod} />
      </Toolbar>
      {!data ? (
        <Loading />
      ) : !list.length ? (
        <Empty icon="table" title={tr("Aucune écriture")} text={tr("Créez une facture ou une dépense : son écriture apparaît ici.")} />
      ) : (
        <>
          <p className="mb-3 text-sm text-fg/50">
            {trn(list.length, "{n} écriture", "{n} écritures")}
            {data.closed_until && ` · ${tr("clôturé jusqu’au {date}", { date: dateFr(data.closed_until) })}`}
          </p>
          <ul className="overflow-hidden rounded-2xl border border-fg/[0.07] bg-surface">
            {list.slice(0, shown).map((e, i) => (
              <li key={`${e.key}${e.id ?? ""}${e.date}${i}`} className="border-b border-fg/[0.06] px-4 py-3.5 last:border-0 sm:px-5">
                <div className="flex items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold leading-snug">{e.label}</p>
                    <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-fg/50">
                      <span className="tabular-nums">{dateFr(e.date)}</span>
                      <span title={tr(JOURNALS[e.journal])}>{e.number || e.journal}</span>
                      {e.ref && <span className="break-all">{e.ref}</span>}
                      {e.status === "posted" && <Pill dot={false} tone="green">Clôturée</Pill>}
                      {e.by_hand && <Pill dot={false}>Manuelle</Pill>}
                      {e.correction && <Pill dot={false} tone="violet">Régularisation</Pill>}
                      {e.late && <Pill dot={false} tone="blue">Ajoutée après clôture</Pill>}
                      {e.pending && <Pill tone="red">Compte à choisir</Pill>}
                    </p>
                  </div>
                  {menu(e).length > 0 && <Menu items={menu(e)} />}
                </div>
                <div className="mt-2.5 grid gap-1 text-[13px]">
                  {e.lines.map((l, j) => (
                    <div key={j} className={cn("flex items-baseline gap-3", l.credit > 0 && "ps-5 sm:ps-8")}>
                      <span className="w-12 shrink-0 font-medium tabular-nums">{l.account}</span>
                      <span className="min-w-0 flex-1 text-fg/60">
                        {data.names[l.account]}
                        {l.party_name && <span className="text-fg/40"> · {l.party_name}</span>}
                      </span>
                      <span className="shrink-0 whitespace-nowrap tabular-nums" aria-label={`${tr(l.debit ? "Débit" : "Crédit")} ${amount(l.debit || l.credit)}`}>
                        <span className="me-1.5 text-[11px] text-fg/40">{tr(l.debit ? "D" : "C")}</span>
                        {amount(l.debit || l.credit)}
                      </span>
                    </div>
                  ))}
                </div>
              </li>
            ))}
          </ul>
          {list.length > shown && (
            <div className="mt-4 text-center">
              <Button onClick={() => setShown((n) => n + PAGE * 2)}>{tr("Afficher plus")}</Button>
            </div>
          )}
        </>
      )}
      <EntryModal
        entry={edit}
        accounts={data?.accounts || []}
        closed={data?.closed_until || ""}
        onClose={() => {
          adding.current = false;
          setEdit(null);
        }}
        onSaved={() => {
          setEdit(null);
          if (adding.current && goBack()) return;
          void reload();
        }}
      />
      <ClassifyModal
        target={target}
        accounts={data?.accounts || []}
        onClose={() => setTarget(null)}
        onSaved={() => {
          setTarget(null);
          void reload();
        }}
      />
    </div>
  );
}

type Draft = { _k: string; account: string; debit: string; credit: string };
const blank = (): Draft => ({ _k: newKey(), account: "", debit: "", credit: "" });
const n = (s: string) => Number(s.replace(",", ".")) || 0;

function EntryModal({ entry, accounts, closed, onClose, onSaved }: { entry: Partial<Entry> | null; accounts: Account[]; closed: string; onClose: () => void; onSaved: () => void }) {
  const fb = useFeedback();
  const [f, setF] = useState({ date: today(), journal: "OD", ref: "", label: "" });
  const [lines, setLines] = useState<Draft[]>([]);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (!entry) return;
    setF({ date: entry.date || today(), journal: entry.journal || "OD", ref: entry.ref || "", label: entry.label || "" });
    setLines(entry.lines?.length ? entry.lines.map((l) => ({ _k: newKey(), account: l.account, debit: l.debit ? String(l.debit) : "", credit: l.credit ? String(l.credit) : "" })) : [blank(), blank()]);
  }, [entry]);
  const set = (k: string, p: Partial<Draft>) => setLines((ls) => ls.map((l) => (l._k === k ? { ...l, ...p } : l)));
  const debit = round2(lines.reduce((a, l) => a + n(l.debit), 0));
  const credit = round2(lines.reduce((a, l) => a + n(l.credit), 0));
  const gap = round2(debit - credit);
  const ready = !gap && debit > 0 && !!f.label.trim() && lines.every((l) => l.account || (!n(l.debit) && !n(l.credit)));
  const save = async () => {
    setSaving(true);
    try {
      const json = { ...f, lines: lines.map((l) => ({ account: l.account, debit: n(l.debit), credit: n(l.credit) })) };
      await api(entry?.id ? `admin/accounting/entries/${entry.id}` : "admin/accounting/entries", { method: entry?.id ? "PUT" : "POST", json });
      fb.success(tr("Écriture enregistrée."));
      onSaved();
    } catch (e) {
      fb.error(e);
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal
      open={!!entry}
      onClose={onClose}
      size="lg"
      title={entry?.id ? tr("Modifier l’écriture") : tr("Nouvelle écriture")}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {tr("Annuler")}
          </Button>
          <Button variant="primary" icon="check" loading={saving} disabled={!ready} onClick={save}>
            {tr("Enregistrer")}
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={tr("Date")} required hint={closed ? tr("Après le {date} : les mois précédents sont clôturés.", { date: dateFr(closed) }) : undefined}>
          <Input type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} />
        </Field>
        <Field label={tr("Journal")} hint={f.journal === "AN" ? tr("Pour les soldes d’ouverture repris de l’ancienne comptabilité.") : undefined}>
          <Select value={f.journal} onChange={(e) => setF({ ...f, journal: e.target.value })}>
            {Object.entries(JOURNALS).map(([k, v]) => (
              <option key={k} value={k}>
                {k} · {tr(v)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={tr("Libellé")} required>
          <Input value={f.label} onChange={(e) => setF({ ...f, label: e.target.value })} placeholder={tr("Ex. Capital versé en banque")} />
        </Field>
        <Field label={tr("Pièce")}>
          <Input value={f.ref} onChange={(e) => setF({ ...f, ref: e.target.value })} />
        </Field>
      </div>
      <div className="mt-5 space-y-3">
        {lines.map((l) => (
          <div key={l._k} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_36px] gap-2 rounded-xl bg-fg/[0.03] p-2.5 sm:grid-cols-[minmax(0,1fr)_130px_130px_36px] sm:bg-transparent sm:p-0">
            <AccountSelect accounts={accounts} value={l.account} onChange={(account) => set(l._k, { account })} className="max-sm:col-span-3" />
            <Input inputMode="decimal" dir="ltr" value={l.debit} onChange={(e) => set(l._k, { debit: e.target.value, ...(e.target.value ? { credit: "" } : {}) })} placeholder={tr("Débit")} aria-label={tr("Débit")} />
            <Input inputMode="decimal" dir="ltr" value={l.credit} onChange={(e) => set(l._k, { credit: e.target.value, ...(e.target.value ? { debit: "" } : {}) })} placeholder={tr("Crédit")} aria-label={tr("Crédit")} />
            <IconButton icon="x" label={tr("Retirer la ligne")} disabled={lines.length <= 2} onClick={() => setLines((ls) => ls.filter((x) => x._k !== l._k))} />
          </div>
        ))}
        <Button size="sm" icon="plus" onClick={() => setLines((ls) => [...ls, blank()])}>
          {tr("Ajouter une ligne")}
        </Button>
      </div>
      <p className={cn("mt-4 text-sm font-medium", gap ? "text-brand-600" : "text-fg/60")} role="status">
        {gap ? tr("Il manque {v} au {side}.", { v: money(Math.abs(gap)), side: tr(gap > 0 ? "crédit" : "débit") }) : tr("Équilibrée : {v}", { v: money(debit) })}
      </p>
    </Modal>
  );
}
