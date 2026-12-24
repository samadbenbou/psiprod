/**
 * Confirmation cards for the actions the assistant proposes. Nothing is saved before "Confirmer": the card then
 * calls the usual admin endpoints with the same data as the normal forms. "Modifier" opens the normal form pre-filled.
 */
import { useId, useMemo, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router";
import { api } from "../../lib/api";
import { intlPhone } from "../../lib/phone";
import { cn } from "../../lib/utils";
import { useAdmin } from "../context";
import { tr, trn } from "../i18n";
import type { Section } from "../roles";
import { Button, Icon, errorMessage, PhoneField } from "../ui";
import { CONTRACTS, DOC_META, addDays, computeTotals, dateFr, money } from "../biz/calc";
import { countryCode } from "../biz/company-ids";
import { useBiz } from "../biz/store";
import type { Currency, Line, Party, Staff, TaxMode } from "../biz/types";
import { checkIban, checkRib, compactIban, digitsOnly, formatIban, formatRib } from "./bank";
import { AIcon } from "./icons";
import { pendingFromBlob, uploadPending } from "./StaffFiles";
import { sendPrefill, stashImages, type CinImages, type StaffFill } from "./store";

export type ClientData = Partial<Party> & { name: string };
type Base = { id: string; status?: "open" | "done" | "edited" | "cancelled"; link?: string; linkLabel?: string; /** corrects the card that was waiting */ replaces?: boolean };
type Candidate = { id: number; name: string; ice?: string; city?: string };
export type DocProposal = Base & {
  type: "create_quote" | "create_invoice";
  client: { id: number; name: string; ice?: string } | null;
  new_client: ClientData | null;
  doc: { type: "quote" | "invoice"; client_id: number | null; date: string; due_date: string; subject: string; currency: Currency; tax_mode: TaxMode; lines: Line[]; discount_type: "percent" | "amount"; discount_value: number; notes: string };
  /** Clients that sound like the one that was said: the user has to choose. */
  candidates?: Candidate[];
  /** Lines whose price was neither said nor found in the catalogue. */
  missing_prices?: number[];
};
export type ClientProposal = Base & { type: "create_client"; data: ClientData; similar?: { id: number; name: string }[] };
type DocRef = { id: number; type: "quote" | "invoice"; number: string; client: string; date: string; total: number; currency: Currency };
export type EmailProposal = Base & {
  type: "send_email";
  heard: string;
  to: string;
  client: { id: number; name: string } | null;
  people: { id: number; name: string; email: string }[];
  subject: string;
  message: string;
  document: DocRef | null;
  documents: DocRef[];
  ready: boolean;
};
export type ResultsProposal = Base & {
  type: "results";
  what: "invoices" | "quotes" | "clients" | "catalog" | "staff";
  query: string;
  count: number;
  items: { title: string; sub?: string; date?: string; amount?: number; currency?: Currency; path: string }[];
  remaining?: { currency: Currency; amount: number }[];
};
type Count = { count: number; amount: number };
export type SummaryProposal = Base & { type: "summary"; period: "today" | "week" | "month" | "last_month" | "year"; from: string; to: string; revenue: number; collected: number; expenses: number; profit: number; unpaid: Count; overdue: Count; quotes: Count };
export type StaffProposal = Base & { type: "create_staff"; data: StaffFill; warnings?: string[]; images?: CinImages };
export type FillProposal = Base & { type: "fill_form"; form: "staff"; data: StaffFill; warnings?: string[]; images?: CinImages };
export type NavProposal = Base & { type: "navigate"; path: string; label: string };
export type Proposal = DocProposal | ClientProposal | StaffProposal | FillProposal | NavProposal | EmailProposal | ResultsProposal | SummaryProposal;

const isDoc = (p: Proposal): p is DocProposal => p.type === "create_quote" || p.type === "create_invoice";

type CardProps<P> = { p: P; onChange: (patch: Partial<Proposal>) => void; onNavigate: () => void };

/** One-line summary sent back to the AI with the conversation, so it knows what was confirmed. */
export function proposalSummary(p: Proposal) {
  const st = p.status === "done" ? "confirmed" : p.status === "edited" ? "opened in the form" : p.status === "cancelled" ? "cancelled" : "waiting for confirmation";
  const ref = p.linkLabel ? ` (${p.linkLabel})` : "";
  if (isDoc(p)) {
    const t = computeTotals(p.doc.lines, p.doc.tax_mode, p.doc.discount_type, p.doc.discount_value);
    const lines = p.doc.lines.slice(0, 6).map((l) => `${l.qty} x ${l.name} @ ${l.price}`).join("; ");
    return `[Card ${p.id} ${p.type}: client ${p.client?.name || p.new_client?.name || "?"}, ${lines}, total ${t.total} ${p.doc.currency} - ${st}${ref}]`;
  }
  if (p.type === "create_client") return `[Card ${p.id} create_client: ${p.data.name} - ${st}${ref}]`;
  if (p.type === "create_staff") return `[Card ${p.id} create_staff: ${String(p.data.name || "")} - ${st}${ref}]`;
  if (p.type === "fill_form") return `[Staff form filled with ${Object.keys(p.data).length} field(s)]`;
  if (p.type === "send_email") return `[Card ${p.id} write_email: to ${p.client?.name || p.heard || "the address given"}, subject "${p.subject}"${p.document ? `, with ${p.document.number}` : ""} - ${st}]`;
  // What was found stays in the browser: it is not sent to the AI.
  if (p.type === "results") return `[Showed ${p.count} result(s): ${p.what} "${p.query}"]`;
  if (p.type === "summary") return `[Showed the business summary: ${p.period}]`;
  return `[Opened page ${p.path}]`;
}

/* ------------------------------------------------------------------ shared bits */

function Shell({ icon, title, sub, children, status, link, linkLabel, doneLabel = "Enregistré" }: { icon: ReactNode; title: ReactNode; sub?: ReactNode; children?: ReactNode; status?: Base["status"]; link?: string; linkLabel?: string; doneLabel?: string }) {
  return (
    <div className={cn("mt-2 overflow-hidden rounded-xl border bg-surface", status === "cancelled" ? "border-fg/[0.06] opacity-60" : "border-fg/10 shadow-sm")}>
      <div className="flex items-start gap-2.5 border-b border-fg/[0.06] px-3 py-2.5">
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-brand/10 text-brand">{icon}</span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13.5px] font-semibold">{title}</p>
          {sub && <p className="line-clamp-2 text-xs text-fg/50">{sub}</p>}
        </div>
        {status === "done" && (
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-500/12 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
            <Icon name="check" className="h-3 w-3" />
            {tr(doneLabel)}
          </span>
        )}
        {status === "edited" && <span className="shrink-0 rounded-full bg-sky-500/10 px-2 py-0.5 text-[11px] font-semibold text-sky-700 dark:text-sky-300">{tr("Ouvert dans le formulaire")}</span>}
        {status === "cancelled" && <span className="shrink-0 rounded-full bg-fg/[0.06] px-2 py-0.5 text-[11px] font-semibold text-fg/50">{tr("Annulé")}</span>}
      </div>
      {children}
      {status === "done" && link && (
        <Link to={link} className="flex items-center justify-between gap-2 border-t border-fg/[0.06] bg-emerald-500/[0.04] px-3 py-2 text-[13px] font-medium text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/[0.08]">
          <span className="truncate">{linkLabel || tr("Ouvrir")}</span>
          <AIcon name="arrowEnd" className="h-4 w-4 shrink-0" />
        </Link>
      )}
    </div>
  );
}

function Actions({ busy, onConfirm, onEdit, onCancel, confirmLabel = "Confirmer", editLabel = "Modifier", disabled }: { busy: "" | "confirm" | "edit"; onConfirm: () => void; onEdit?: () => void; onCancel: () => void; confirmLabel?: string; editLabel?: string; disabled?: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5 border-t border-fg/[0.06] bg-fg/[0.015] px-3 py-2.5">
      <Button size="sm" variant="primary" icon="check" loading={busy === "confirm"} disabled={!!busy || disabled} onClick={onConfirm}>
        {tr(confirmLabel)}
      </Button>
      {onEdit && (
        <Button size="sm" icon="edit" loading={busy === "edit"} disabled={!!busy} onClick={onEdit}>
          {tr(editLabel)}
        </Button>
      )}
      <Button size="sm" variant="ghost" disabled={!!busy} onClick={onCancel} className="ms-auto">
        {tr("Annuler")}
      </Button>
    </div>
  );
}

const cellInput = "h-8 w-full min-w-0 rounded-md border border-fg/[0.12] bg-surface px-2 text-[13px] tabular-nums outline-none focus:border-brand";

/** On its own line: the prefix and the number do not fit in half a card. */
function PhoneCell({ label, value, country, onChange }: { label: string; value?: string; country?: string; onChange: (v: string) => void }) {
  const id = useId();
  return (
    <div className="col-span-2 min-w-0">
      <label htmlFor={id} className="mb-0.5 block text-[11.5px] font-medium text-fg/55">{tr(label)}</label>
      <PhoneField id={id} value={value || ""} country={country} onChange={onChange} />
    </div>
  );
}

function Row({ label, value }: { label: string; value: ReactNode }) {
  if (value === undefined || value === null || value === "") return null;
  return (
    <div className="flex items-baseline justify-between gap-3 py-1 text-[13px]">
      <dt className="shrink-0 text-fg/50">{tr(label)}</dt>
      <dd className="min-w-0 truncate text-end font-medium">{value}</dd>
    </div>
  );
}

async function createClient(data: ClientData) {
  const body = { type: "company", country: "Maroc", currency: "MAD", payment_terms: 30, opening_balance: 0, active: true, ...data };
  return (await api<{ item: Party }>("admin/biz/clients", { method: "POST", json: body })).item;
}

/* ------------------------------------------------------------------ quote / invoice */

export function DocCard({ p, onChange, onNavigate }: CardProps<DocProposal>) {
  const nav = useNavigate();
  const { biz } = useBiz();
  const [lines, setLines] = useState<Line[]>(p.doc.lines);
  const [busy, setBusy] = useState<"" | "confirm" | "edit">("");
  const [err, setErr] = useState("");
  const [toPrice, setToPrice] = useState<Line[]>(() => (p.missing_prices || []).map((i) => p.doc.lines[i]).filter(Boolean));
  const mustChoose = !!p.candidates?.length && !p.client;
  const [choice, setChoice] = useState("");
  const meta = DOC_META[p.doc.type];
  const open = !p.status || p.status === "open";
  const totals = useMemo(() => computeTotals(lines, p.doc.tax_mode, p.doc.discount_type, p.doc.discount_value), [lines, p.doc]);
  const cur = p.doc.currency;
  const clientName = p.client?.name || p.new_client?.name || "";

  const setLine = (i: number, patch: Partial<Line>) => {
    const next = { ...lines[i], ...patch };
    setToPrice((l) => (l.includes(lines[i]) ? [...l.filter((x) => x !== lines[i]), ...(next.price ? [] : [next])] : l));
    setLines((l) => l.map((x, j) => (j === i ? next : x)));
  };
  const blocked = () => {
    if (mustChoose && !choice) return tr("Choisissez le client.");
    if (lines.some((l) => toPrice.includes(l))) return tr("Indiquez le prix manquant.");
    return "";
  };

  const docBody = (clientId: number) => {
    const isQuote = p.doc.type === "quote";
    const date = p.doc.date;
    return {
      type: p.doc.type,
      number: "",
      client_id: clientId,
      supplier_id: null,
      staff_id: null,
      invoice_id: null,
      date,
      due_date: p.doc.due_date || (biz ? addDays(date, isQuote ? biz.quote_validity : biz.payment_terms) : ""),
      subject: p.doc.subject,
      po_number: "",
      payment_method: "transfer",
      currency: cur,
      fx_rate: cur === "MAD" ? 1 : biz?.fx?.[cur] || 1,
      tax_mode: p.doc.tax_mode,
      lines: lines.map(({ _k, ...l }) => l),
      discount_type: p.doc.discount_type,
      discount_value: p.doc.discount_value,
      status: isQuote ? "draft" : "pending",
      notes: p.doc.notes || biz?.footer.notes || "",
      terms: (isQuote ? biz?.footer.quote_terms : biz?.footer.terms) || "",
      options: { show_signature: true, restock: false, hide_prices: false, deposit: 0 },
    };
  };

  const clientId = async () => {
    if (p.client) return p.client.id;
    const picked = p.candidates?.find((c) => String(c.id) === choice);
    if (picked) {
      onChange({ client: { id: picked.id, name: picked.name, ice: picked.ice }, new_client: null } as Partial<Proposal>);
      return picked.id;
    }
    if (!p.new_client) throw new Error(tr("Client manquant."));
    const c = await createClient(p.new_client);
    // The client now exists: a second click must not create it again.
    onChange({ client: { id: c.id, name: c.name, ice: c.ice }, new_client: null } as Partial<Proposal>);
    return c.id;
  };

  const confirm = async () => {
    setErr("");
    if (!lines.length) return setErr(tr("Ajoutez au moins une ligne."));
    if (blocked()) return setErr(blocked());
    setBusy("confirm");
    try {
      const cid = await clientId();
      const r = await api<{ item: { id: number; number: string } }>("admin/biz/documents", { method: "POST", json: docBody(cid) });
      onChange({ status: "done", doc: { ...p.doc, lines }, link: `${meta.path}/${r.item.id}`, linkLabel: tr("Ouvrir {doc} {number}", { doc: tr(meta.label), number: r.item.number }) });
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setBusy("");
    }
  };

  const edit = async () => {
    setErr("");
    if (mustChoose && !choice) return setErr(tr("Choisissez le client."));
    setBusy("edit");
    try {
      const cid = await clientId();
      sendPrefill(p.doc.type, { ...p.doc, client_id: cid, lines });
      onChange({ status: "edited" });
      nav(`${meta.path}/new`);
      onNavigate();
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setBusy("");
    }
  };

  return (
    <Shell
      icon={<Icon name={meta.icon} className="h-4 w-4" />}
      title={p.doc.type === "quote" ? tr("Devis pour {client}", { client: clientName }) : tr("Facture pour {client}", { client: clientName })}
      sub={
        <>
          <span dir="ltr">{dateFr(p.doc.date)}</span>
          {p.doc.subject ? ` · ${p.doc.subject}` : ""}
        </>
      }
      status={p.status}
      link={p.link}
      linkLabel={p.linkLabel}
    >
      {mustChoose && open && (
        <label className="block bg-amber-400/[0.08] px-3 py-2.5 text-xs text-amber-800 dark:text-amber-300">
          <span className="mb-1 block font-medium">{tr("J’ai entendu « {name} ». C’est quel client ?", { name: p.new_client?.name || "" })}</span>
          <select value={choice} onChange={(e) => (setChoice(e.target.value), setErr(""))} className={cn(cellInput, "text-fg")}>
            <option value="">{tr("Choisir…")}</option>
            {p.candidates!.map((c) => (
              <option key={c.id} value={c.id}>
                {[c.name, c.city].filter(Boolean).join(" · ")}
              </option>
            ))}
            <option value="new">{tr("Nouveau client : {name}", { name: p.new_client?.name || "" })}</option>
          </select>
        </label>
      )}
      {p.new_client && open && (!mustChoose || choice === "new") && (
        <p className="flex items-start gap-2 bg-sky-500/[0.06] px-3 py-2 text-xs text-sky-700 dark:text-sky-300">
          <Icon name="plus" className="mt-px h-3.5 w-3.5 shrink-0" />
          {tr("Nouveau client : {name} sera créé à la confirmation.", { name: p.new_client.name })}
          {p.new_client.ice ? ` ICE ${p.new_client.ice}` : ""}
        </p>
      )}
      <ul className="divide-y divide-fg/[0.05]">
        {lines.map((l, i) => (
          <li key={i} className="px-3 py-2">
            <div className="flex items-start gap-2">
              <p className="min-w-0 flex-1 text-[13px] font-medium leading-snug">{l.name}</p>
              {open && lines.length > 1 && (
                <button type="button" onClick={() => setLines((x) => x.filter((_, j) => j !== i))} className="grid h-6 w-6 shrink-0 place-items-center rounded text-fg/35 hover:bg-fg/5 hover:text-brand" aria-label={tr("Retirer la ligne")}>
                  <Icon name="x" className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            <div className="mt-1.5 flex items-center gap-1.5 text-xs text-fg/55">
              {open ? (
                <>
                  <input type="number" min={0} step="any" value={l.qty ?? 1} onChange={(e) => setLine(i, { qty: Math.max(0, Number(e.target.value) || 0) })} className={cn(cellInput, "w-16")} aria-label={tr("Quantité")} dir="ltr" />
                  <span className="shrink-0">{l.unit || ""} ×</span>
                  <input type="number" min={0} step="0.01" value={l.price ?? 0} onChange={(e) => setLine(i, { price: Math.max(0, Number(e.target.value) || 0) })} className={cn(cellInput, "w-24", toPrice.includes(l) && "border-brand bg-brand/[0.05]")} aria-label={p.doc.tax_mode === "ttc" ? tr("Prix unitaire TTC") : tr("Prix unitaire HT")} dir="ltr" />
                </>
              ) : (
                <span dir="ltr">
                  {l.qty} {l.unit} × {money(l.price, cur)}
                </span>
              )}
              <span className="ms-auto shrink-0 font-semibold tabular-nums text-fg/80">{money((l.qty || 0) * (l.price || 0) * (1 - (l.discount || 0) / 100), cur)}</span>
            </div>
            {open && toPrice.includes(l) && <p className="mt-1 text-[11.5px] font-medium text-brand-600 dark:text-red-400">{tr("Prix à indiquer")}</p>}
            {!!l.discount && <p className="mt-0.5 text-[11px] text-fg/45">{tr("Remise {n} %", { n: l.discount })}</p>}
          </li>
        ))}
      </ul>
      <dl className="border-t border-fg/[0.06] px-3 py-2">
        <Row label="Total HT" value={money(totals.total_ht, cur)} />
        {totals.taxes.map((t) => (
          <Row key={`${t.rate}-${t.exempt}`} label={t.exempt ? "Exonéré de TVA" : tr("TVA {rate} %", { rate: t.rate })} value={money(t.amount, cur)} />
        ))}
        {totals.discount_total > 0 && <Row label="Remise" value={`− ${money(totals.discount_total, cur)}`} />}
        <div className="mt-1 flex items-baseline justify-between gap-3 border-t border-fg/[0.06] pt-1.5">
          <dt className="text-[13px] font-semibold">{tr("Total TTC")}</dt>
          <dd className="text-[15px] font-bold tabular-nums">{money(totals.total, cur)}</dd>
        </div>
        {p.doc.tax_mode === "ttc" && <p className="mt-0.5 text-[11px] text-fg/45">{tr("Prix saisis TTC.")}</p>}
      </dl>
      {err && (
        <p role="alert" className="border-t border-fg/[0.06] px-3 py-2 text-xs text-brand-600 dark:text-red-400">
          {err}
        </p>
      )}
      {open && <Actions busy={busy} onConfirm={confirm} onEdit={edit} onCancel={() => onChange({ status: "cancelled" })} confirmLabel={p.doc.type === "quote" ? "Créer le devis" : "Créer la facture"} editLabel={p.new_client && (!mustChoose || choice === "new") ? "Créer le client et modifier" : "Modifier"} />}
    </Shell>
  );
}

/* ------------------------------------------------------------------ client */

const CLIENT_FIELDS: [keyof ClientData, string, string?][] = [
  ["name", "Nom / raison sociale"],
  ["contact_name", "Contact"],
  ["ice", "ICE", "ltr"],
  ["email", "E-mail", "ltr"],
  ["phone", "Téléphone", "ltr"],
  ["city", "Ville"],
  ["address", "Adresse"],
];

export function ClientCard({ p, onChange, onNavigate }: CardProps<ClientProposal>) {
  const nav = useNavigate();
  const [d, setD] = useState<ClientData>(p.data);
  const [busy, setBusy] = useState<"" | "confirm" | "edit">("");
  const [err, setErr] = useState("");
  const open = !p.status || p.status === "open";
  const confirm = async () => {
    setErr("");
    if (!d.name?.trim()) return setErr(tr("Le nom du client est obligatoire."));
    setBusy("confirm");
    try {
      const c = await createClient({ ...d, phone: intlPhone(d.phone, countryCode(d.country)) });
      onChange({ status: "done", link: `/admin/sales/clients/${c.id}`, linkLabel: tr("Ouvrir la fiche de {name}", { name: c.name }) });
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setBusy("");
    }
  };
  const edit = () => {
    sendPrefill("client", d);
    onChange({ status: "edited" });
    nav("/admin/sales/clients");
    onNavigate();
  };
  return (
    <Shell icon={<Icon name="clients" className="h-4 w-4" />} title={tr("Nouveau client")} sub={d.type === "individual" ? tr("Particulier") : tr("Entreprise")} status={p.status} link={p.link} linkLabel={p.linkLabel}>
      {open && !!p.similar?.length && (
        <div className="bg-amber-400/[0.08] px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
          {tr("Un client proche existe déjà :")}{" "}
          {p.similar.map((c, i) => (
            <span key={c.id}>
              {i > 0 && ", "}
              <Link to={`/admin/sales/clients/${c.id}`} onClick={onNavigate} className="font-semibold underline">
                {c.name}
              </Link>
            </span>
          ))}
        </div>
      )}
      {open ? (
        <div className="grid grid-cols-2 gap-2 px-3 py-2.5">
          <div className="col-span-2 flex gap-1 rounded-lg bg-fg/[0.04] p-0.5 text-xs font-medium">
            {(["company", "individual"] as const).map((t) => (
              <button key={t} type="button" onClick={() => setD({ ...d, type: t })} aria-pressed={(d.type || "company") === t} className={cn("flex-1 rounded-md py-1", (d.type || "company") === t ? "bg-surface shadow-sm" : "text-fg/55")}>
                {t === "company" ? tr("Entreprise") : tr("Particulier")}
              </button>
            ))}
          </div>
          {CLIENT_FIELDS.map(([k, label, dir]) =>
            k === "phone" ? (
              <PhoneCell key={k} label={label} value={d.phone} country={countryCode(d.country)} onChange={(phone) => setD({ ...d, phone })} />
            ) : (
              <label key={k} className={cn("min-w-0", (k === "name" || k === "address") && "col-span-2")}>
                <span className="mb-0.5 block text-[11.5px] font-medium text-fg/55">{tr(label)}</span>
                <input value={String(d[k] ?? "")} onChange={(e) => setD({ ...d, [k]: e.target.value })} dir={dir as "ltr" | undefined} className={cellInput} />
              </label>
            ),
          )}
        </div>
      ) : (
        <dl className="px-3 py-2">
          <Row label="Nom / raison sociale" value={d.name} />
          <Row label="ICE" value={d.ice && <span dir="ltr">{d.ice}</span>} />
          <Row label="Ville" value={d.city} />
        </dl>
      )}
      {err && (
        <p role="alert" className="border-t border-fg/[0.06] px-3 py-2 text-xs text-brand-600 dark:text-red-400">
          {err}
        </p>
      )}
      {open && <Actions busy={busy} onConfirm={confirm} onEdit={edit} onCancel={() => onChange({ status: "cancelled" })} confirmLabel="Créer le client" />}
    </Shell>
  );
}

/* ------------------------------------------------------------------ staff */

const STAFF_EDIT: [string, string, string?][] = [
  ["name", "Nom complet"],
  ["role", "Poste"],
  ["cin", "N° CIN", "ltr"],
  ["phone", "Téléphone", "ltr"],
  ["email", "E-mail professionnel", "ltr"],
  ["start_date", "Date d’entrée", "date"],
];
const STAFF_SHOW: [string, string][] = [
  ["name_ar", "Nom en arabe"],
  ["birth_date", "Date de naissance"],
  ["birth_place", "Lieu de naissance"],
  ["cin_expiry", "CIN valable jusqu’au"],
  ["address", "Adresse"],
  ["department", "Département"],
  ["contract", "Contrat"],
  ["base_salary", "Salaire de base mensuel brut (MAD)"],
  ["bank_name", "Banque"],
  ["rib", "RIB (24 chiffres)"],
  ["iban", "IBAN"],
  ["cnss_number", "N° d’immatriculation CNSS"],
];
const WARN: Record<string, string> = {
  iban: "L’IBAN lu ne passe pas le contrôle : vérifiez-le.",
  rib: "La clé du RIB lu est incorrecte : vérifiez-le.",
  cin_expired: "La carte d’identité est expirée.",
};

export function StaffCard({ p, onChange, onNavigate }: CardProps<StaffProposal>) {
  const nav = useNavigate();
  const [d, setD] = useState<StaffFill>(p.data);
  const [keep, setKeep] = useState(true);
  const [busy, setBusy] = useState<"" | "confirm" | "edit">("");
  const [err, setErr] = useState("");
  const open = !p.status || p.status === "open";
  const photos = [p.images?.front, p.images?.back].filter(Boolean).length;
  const warnings = (p.warnings || []).filter((w) => WARN[w]);
  const str = (k: string) => (d[k] === undefined || d[k] === null ? "" : String(d[k]));

  const confirm = async () => {
    setErr("");
    if (!str("name").trim()) return setErr(tr("Le nom complet est obligatoire."));
    if (checkIban(str("iban")) === "format" || checkIban(str("iban")) === "key") return setErr(tr("IBAN invalide : vérifiez le format (MA + 26 chiffres) et la clé de contrôle."));
    setBusy("confirm");
    try {
      const rib = digitsOnly(str("rib"));
      const body: Partial<Staff> & Record<string, unknown> = { status: "active", contract: "cdi", ...d, phone: intlPhone(str("phone")), iban: compactIban(str("iban")), ...(rib.length === 24 ? { rib } : {}) };
      const r = await api<{ item: Staff }>("admin/biz/staff", { method: "POST", json: body });
      let failed = 0;
      if (keep && photos) {
        const files = [p.images?.front && pendingFromBlob("cin_front", p.images.front), p.images?.back && pendingFromBlob("cin_back", p.images.back)].filter((x): x is NonNullable<typeof x> => !!x);
        failed = await uploadPending(r.item.id, files);
        files.forEach((f) => URL.revokeObjectURL(f.url));
      }
      onChange({ status: "done", link: `/admin/staff?open=${r.item.id}`, linkLabel: tr("Ouvrir la fiche de {name}", { name: r.item.name }) });
      if (failed) setErr(trn(failed, "Fiche enregistrée, mais {n} fichier n’a pas pu être envoyé.", "Fiche enregistrée, mais {n} fichiers n’ont pas pu être envoyés.", { n: failed }));
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setBusy("");
    }
  };

  const edit = () => {
    const review = Object.fromEntries(Object.keys(d).map((k) => [k, "medium" as const]));
    sendPrefill("staff", { ...d, ...(d.iban ? { iban: formatIban(String(d.iban)) } : {}), _review: review });
    stashImages(keep ? p.images || null : null);
    onChange({ status: "edited" });
    nav("/admin/staff");
    onNavigate();
  };

  const shown = STAFF_SHOW.filter(([k]) => str(k));
  return (
    <Shell icon={<Icon name="team" className="h-4 w-4" />} title={tr("Nouvel employé")} sub={str("name") || undefined} status={p.status} link={p.link} linkLabel={p.linkLabel}>
      {open ? (
        <div className="grid grid-cols-2 gap-2 px-3 py-2.5">
          {STAFF_EDIT.map(([k, label, kind]) =>
            k === "phone" ? (
              <PhoneCell key={k} label={label} value={str(k)} onChange={(v) => setD({ ...d, [k]: v })} />
            ) : (
              <label key={k} className={cn("min-w-0", k === "name" && "col-span-2")}>
                <span className="mb-0.5 block text-[11.5px] font-medium text-fg/55">{tr(label)}</span>
                <input type={kind === "date" ? "date" : "text"} value={str(k)} onChange={(e) => setD({ ...d, [k]: k === "cin" ? e.target.value.toUpperCase() : e.target.value })} dir={kind === "ltr" ? "ltr" : undefined} className={cellInput} />
              </label>
            ),
          )}
        </div>
      ) : null}
      {shown.length > 0 && (
        <dl className="border-t border-fg/[0.06] px-3 py-1.5">
          {shown.map(([k, label]) => (
            <Row
              key={k}
              label={label}
              value={
                k === "contract" ? (
                  CONTRACTS[str(k)] || str(k)
                ) : k.endsWith("date") || k === "cin_expiry" ? (
                  <span dir="ltr">{dateFr(str(k))}</span>
                ) : k === "iban" ? (
                  <span dir="ltr" className="font-mono text-[12px]">
                    {formatIban(str(k))}
                  </span>
                ) : k === "rib" || k === "base_salary" ? (
                  <span dir="ltr">{k === "base_salary" ? money(Number(d[k])) : formatRib(str(k))}</span>
                ) : (
                  <span dir={k === "name_ar" ? "rtl" : undefined}>{str(k)}</span>
                )
              }
            />
          ))}
        </dl>
      )}
      {open && (warnings.length > 0 || (str("rib") && checkRib(str("rib")) === "key")) && (
        <ul className="space-y-0.5 border-t border-fg/[0.06] bg-amber-400/[0.07] px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
          {warnings.map((w) => (
            <li key={w} className="flex gap-1.5">
              <Icon name="alert" className="mt-px h-3.5 w-3.5 shrink-0" />
              {tr(WARN[w])}
            </li>
          ))}
        </ul>
      )}
      {open && photos > 0 && (
        <label className="flex cursor-pointer items-center gap-2 border-t border-fg/[0.06] px-3 py-2 text-xs font-medium text-fg/70">
          <input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} className="h-4 w-4 accent-brand" />
          <Icon name="lock" className="h-3.5 w-3.5 text-fg/45" />
          {trn(photos, "Garder la photo de la CIN dans le dossier privé", "Garder les {n} photos de la CIN dans le dossier privé", { n: photos })}
        </label>
      )}
      {err && (
        <p role="alert" className="border-t border-fg/[0.06] px-3 py-2 text-xs text-brand-600 dark:text-red-400">
          {err}
        </p>
      )}
      {open && <Actions busy={busy} onConfirm={confirm} onEdit={edit} onCancel={() => onChange({ status: "cancelled" })} confirmLabel="Créer la fiche" editLabel="Compléter la fiche" />}
    </Shell>
  );
}

/* ------------------------------------------------------------------ e-mail */

export function EmailCard({ p, onChange }: CardProps<EmailProposal>) {
  const [to, setTo] = useState(p.to);
  const [person, setPerson] = useState("");
  const [subject, setSubject] = useState(p.subject);
  const [message, setMessage] = useState(p.message);
  const [docId, setDocId] = useState(p.document ? String(p.document.id) : "");
  const [busy, setBusy] = useState<"" | "confirm" | "edit">("");
  const [err, setErr] = useState("");
  const open = !p.status || p.status === "open";
  const doc = p.documents.find((d) => String(d.id) === docId) || null;
  const docLabel = (d: DocRef) => `${d.number} · ${d.client} · ${money(d.total, d.currency)}`;
  const area = cn(cellInput, "h-auto resize-y py-1.5 leading-relaxed");

  const check = () => {
    if (p.documents.length && !doc) return tr("Choisissez le document à envoyer.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to.trim())) return tr("Indiquez l’adresse e-mail du destinataire.");
    if (!subject.trim() || !message.trim()) return tr("L’objet et le message sont obligatoires.");
    return "";
  };
  const send = async () => {
    const problem = check();
    setErr(problem);
    if (problem) return;
    setBusy("confirm");
    try {
      await api("admin/assistant/send-email", { method: "POST", json: { to: to.trim(), subject, message, document_id: doc?.id ?? null } });
      onChange({ status: "done", to: to.trim(), subject, message, document: doc } as Partial<Proposal>);
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setBusy("");
    }
  };

  return (
    <Shell icon={<Icon name="mail" className="h-4 w-4" />} title={p.client ? tr("E-mail à {name}", { name: p.client.name }) : tr("E-mail")} sub={open ? tr("Relisez, puis envoyez.") : <span dir="ltr">{to}</span>} status={p.status} doneLabel="Envoyé">
      {open ? (
        <div className="space-y-2 px-3 py-2.5">
          {p.people.length > 0 && (
            <label className="block rounded-lg bg-amber-400/[0.08] px-2.5 py-2 text-xs text-amber-800 dark:text-amber-300">
              <span className="mb-1 block font-medium">{tr("J’ai entendu « {name} ». C’est quel client ?", { name: p.heard })}</span>
              <select
                value={person}
                onChange={(e) => {
                  setPerson(e.target.value);
                  setTo(p.people.find((c) => String(c.id) === e.target.value)?.email || "");
                }}
                className={cn(cellInput, "text-fg")}
              >
                <option value="">{tr("Choisir…")}</option>
                {p.people.map((c) => (
                  <option key={c.id} value={c.id}>
                    {[c.name, c.email || tr("sans e-mail")].join(" · ")}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="block">
            <span className="mb-0.5 block text-[11.5px] font-medium text-fg/55">{tr("Destinataire")}</span>
            <input type="email" dir="ltr" value={to} onChange={(e) => setTo(e.target.value)} className={cellInput} />
          </label>
          {p.documents.length > 0 && (
            <label className="block">
              <span className="mb-0.5 block text-[11.5px] font-medium text-fg/55">{tr("Document (lien en ligne ajouté au message)")}</span>
              <select value={docId} onChange={(e) => setDocId(e.target.value)} className={cellInput}>
                {!p.document && <option value="">{tr("Choisir…")}</option>}
                {p.documents.map((d) => (
                  <option key={d.id} value={d.id}>
                    {docLabel(d)}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="block">
            <span className="mb-0.5 block text-[11.5px] font-medium text-fg/55">{tr("Objet")}</span>
            <input dir="auto" value={subject} onChange={(e) => setSubject(e.target.value)} className={cellInput} />
          </label>
          <label className="block">
            <span className="mb-0.5 block text-[11.5px] font-medium text-fg/55">{tr("Message")}</span>
            <textarea dir="auto" rows={7} value={message} onChange={(e) => setMessage(e.target.value)} className={area} />
          </label>
          {!p.ready && <p className="text-xs text-amber-800 dark:text-amber-300">{tr("L’envoi d’e-mails n’est pas encore configuré sur le site.")}</p>}
        </div>
      ) : (
        <dl className="px-3 py-2">
          <Row label="Objet" value={subject} />
          {doc && <Row label="Document" value={doc.number} />}
        </dl>
      )}
      {err && (
        <p role="alert" className="border-t border-fg/[0.06] px-3 py-2 text-xs text-brand-600 dark:text-red-400">
          {err}
        </p>
      )}
      {open && <Actions busy={busy} disabled={!p.ready} onConfirm={send} onCancel={() => onChange({ status: "cancelled" })} confirmLabel="Envoyer l’e-mail" />}
    </Shell>
  );
}

/* ------------------------------------------------------------------ search results */

const RESULTS: Record<ResultsProposal["what"], [string, string, string, Section]> = {
  invoices: ["Factures", "invoice", "/admin/sales/invoices", "biz"],
  quotes: ["Devis", "quote", "/admin/sales/quotes", "biz"],
  clients: ["Clients", "clients", "/admin/sales/clients", "biz"],
  catalog: ["Produits & Services", "box", "/admin/catalog", "stock"],
  staff: ["Personnel", "team", "/admin/staff", "staff"],
};

const PERIODS: Record<SummaryProposal["period"], string> = { today: "Aujourd’hui", week: "Cette semaine", month: "Ce mois-ci", last_month: "Le mois dernier", year: "Cette année" };

/** Figures of a period, amounts in MAD. */
export function SummaryCard({ p, onNavigate }: CardProps<SummaryProposal>) {
  const now: [string, Count, string][] = [
    ["Factures impayées", p.unpaid, "/admin/sales/invoices"],
    ["Dont en retard", p.overdue, "/admin/sales/invoices"],
    ["Devis en attente", p.quotes, "/admin/sales/quotes"],
  ];
  return (
    <Shell icon={<Icon name="chart" className="h-4 w-4" />} title={`${tr("Résumé")} · ${tr(PERIODS[p.period])}`} sub={p.from === p.to ? dateFr(p.from) : `${dateFr(p.from)} – ${dateFr(p.to)}`}>
      <dl className="grid grid-cols-2 gap-px border-b border-fg/[0.06] bg-fg/[0.06]">
        {([["Facturé (TTC)", p.revenue], ["Encaissé", p.collected], ["Dépenses", p.expenses], ["Bénéfice (HT)", p.profit]] as [string, number][]).map(([label, value]) => (
          <div key={label} className="bg-surface px-3 py-2.5">
            <dt className="text-xs text-fg/50">{tr(label)}</dt>
            <dd className={cn("mt-0.5 truncate text-[15px] font-semibold tabular-nums", value < 0 && "text-brand-600 dark:text-red-400")}>{money(value, "MAD")}</dd>
          </div>
        ))}
      </dl>
      <ul className="divide-y divide-fg/[0.05]">
        {now.map(([label, c, to]) => (
          <li key={label}>
            <Link to={to} onClick={onNavigate} className="flex items-center justify-between gap-3 px-3 py-2 text-[13px] hover:bg-fg/[0.03]">
              <span className="text-fg/60">
                {tr(label)} · {c.count}
              </span>
              <span className="font-semibold tabular-nums">{money(c.amount, "MAD")}</span>
            </Link>
          </li>
        ))}
      </ul>
    </Shell>
  );
}

export function ResultsCard({ p, onNavigate }: CardProps<ResultsProposal>) {
  const { can } = useAdmin();
  const [label, icon, all, section] = RESULTS[p.what];
  const open = can(section);
  const cls = "flex items-center gap-3 px-3 py-2 text-[13px]";
  const row = (x: ResultsProposal["items"][number], body: ReactNode) =>
    open ? (
      <Link to={x.path} onClick={onNavigate} className={cn(cls, "hover:bg-fg/[0.03]")}>
        {body}
      </Link>
    ) : (
      <div className={cls}>{body}</div>
    );
  return (
    <Shell icon={<Icon name={icon} className="h-4 w-4" />} title={p.query ? `${tr(label)} · ${p.query}` : tr(label)} sub={p.count ? trn(p.count, "{n} résultat", "{n} résultats", { n: p.count }) : tr("Aucun résultat")}>
      {!!p.remaining?.length && (
        <dl className="border-b border-fg/[0.06] px-3 py-1.5">
          {p.remaining.map((r) => (
            <Row key={r.currency} label="Reste à payer" value={money(r.amount, r.currency)} />
          ))}
        </dl>
      )}
      <ul className="divide-y divide-fg/[0.05]">
        {p.items.map((x, i) => (
          <li key={i}>
            {row(x, <>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{x.title}</span>
                <span className="block truncate text-xs text-fg/50">{[x.date && dateFr(x.date), x.sub].filter(Boolean).join(" · ")}</span>
              </span>
              {x.amount !== undefined && <span className="shrink-0 font-semibold tabular-nums">{money(x.amount, x.currency || "MAD")}</span>}
            </>)}
          </li>
        ))}
      </ul>
      {open && p.count > p.items.length && (
        <Link to={all} onClick={onNavigate} className="block border-t border-fg/[0.06] px-3 py-2 text-[13px] font-medium text-brand-600 dark:text-red-400">
          {tr("Tout voir")}
        </Link>
      )}
    </Shell>
  );
}

/* ------------------------------------------------------------------ form filled / page opened */

export function FillCard({ p }: { p: FillProposal }) {
  const n = Object.keys(p.data).length;
  const warnings = (p.warnings || []).filter((w) => WARN[w]);
  return (
    <Shell icon={<AIcon name="scan" className="h-4 w-4" />} title={tr("Fiche employé remplie")} sub={trn(n, "{n} champ pré-rempli : vérifiez-le puis enregistrez.", "{n} champs pré-remplis : vérifiez-les puis enregistrez.", { n })}>
      {warnings.length > 0 && (
        <ul className="space-y-0.5 bg-amber-400/[0.07] px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
          {warnings.map((w) => (
            <li key={w}>{tr(WARN[w])}</li>
          ))}
        </ul>
      )}
    </Shell>
  );
}

export function NavChip({ p }: { p: NavProposal }) {
  return (
    <Link to={p.path} className="mt-2 inline-flex max-w-full items-center gap-2 rounded-full border border-fg/10 bg-surface px-3 py-1.5 text-[13px] font-medium hover:border-brand/40 hover:text-brand-600">
      <Icon name="external" className="h-3.5 w-3.5 shrink-0" />
      <span className="truncate">{tr(p.label)}</span>
    </Link>
  );
}

export function ProposalView({ p, onChange, onNavigate }: CardProps<Proposal>) {
  if (isDoc(p)) return <DocCard p={p} onChange={onChange} onNavigate={onNavigate} />;
  if (p.type === "create_client") return <ClientCard p={p} onChange={onChange} onNavigate={onNavigate} />;
  if (p.type === "create_staff") return <StaffCard p={p} onChange={onChange} onNavigate={onNavigate} />;
  if (p.type === "fill_form") return <FillCard p={p} />;
  if (p.type === "send_email") return <EmailCard p={p} onChange={onChange} onNavigate={onNavigate} />;
  if (p.type === "results") return <ResultsCard p={p} onChange={onChange} onNavigate={onNavigate} />;
  if (p.type === "summary") return <SummaryCard p={p} onChange={onChange} onNavigate={onNavigate} />;
  return <NavChip p={p} />;
}
