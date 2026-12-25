/** Windows of the CRM: contact, deal, follow-up, e-mail, reason of a lost deal, stages of the board. */
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { api, ApiError } from "../../lib/api";
import { cn } from "../../lib/utils";
import { CURRENCY_LABEL, addDays, today, type Tone } from "../biz/calc";
import { useAdmin } from "../context";
import { tr } from "../i18n";
import { Button, Field, Icon, IconButton, Input, Modal, PhoneField, Select, Textarea, useFeedback } from "../ui";
import { CONTACT_STATUS, LOST_REASONS, SOURCES, TYPED_SOURCES, contactLabel, matches, setMeta } from "./shared";
import type { Activity, Contact, Deal, Meta, Stage } from "./types";

/** Form window: the button sends the form, errors keep it open. */
function FormModal({ title, submit, onClose, onSave, children, size }: { title: string; submit: string; onClose: () => void; onSave: () => Promise<unknown>; children: ReactNode; size?: "sm" | "md" | "lg" }) {
  const fb = useFeedback();
  const [busy, setBusy] = useState(false);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    // The form of a window opened from another one must not send that one too.
    e.stopPropagation();
    setBusy(true);
    try {
      await onSave();
    } catch (err) {
      fb.error(err);
    } finally {
      setBusy(false);
    }
  };
  const id = useRef(`crm-form-${Math.random().toString(36).slice(2)}`).current;
  return (
    <Modal
      open
      size={size}
      onClose={onClose}
      title={title}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {tr("Annuler")}
          </Button>
          <Button variant="primary" type="submit" form={id} loading={busy}>
            {tr(submit)}
          </Button>
        </>
      }
    >
      <form id={id} onSubmit={save} className="grid gap-4 sm:grid-cols-2">
        {children}
      </form>
    </Modal>
  );
}

function SourceOptions({ value }: { value: string }) {
  return (
    <>
      <option value="">—</option>
      {[...TYPED_SOURCES, ...(value && !TYPED_SOURCES.includes(value) ? [value] : [])].map((s) => (
        <option key={s} value={s}>
          {tr(SOURCES[s] ?? s)}
        </option>
      ))}
    </>
  );
}

function PeopleOptions({ meta }: { meta: Meta }) {
  return (
    <>
      <option value="">{tr("Sans responsable")}</option>
      {meta.people.map((p) => (
        <option key={p.id} value={p.id}>
          {p.name}
        </option>
      ))}
    </>
  );
}

/* ------------------------------------------------------------------ contact */

export function ContactModal({ meta, initial, onClose, onSaved }: { meta: Meta; initial?: Partial<Contact>; onClose: () => void; onSaved: (c: Contact) => void }) {
  const fb = useFeedback();
  const { user } = useAdmin();
  const [f, setF] = useState({
    name: "", email: "", phone: "", company: "", job_title: "", city: "", lang: "fr", source: "", status: "lead", notes: "",
    ...Object.fromEntries(Object.entries(initial ?? {}).filter(([, v]) => v !== null)),
    owner_id: initial?.id ? (initial.owner_id ?? null) : (user?.id ?? null),
  });
  const set = (v: Partial<typeof f>) => setF({ ...f, ...v });
  const save = async () => {
    const { name, email, phone, company, job_title, city, lang, source, status, notes, owner_id } = f;
    const json = { name, email, phone, company, job_title, city, lang, source, status, notes, owner_id };
    try {
      const r = initial?.id ? await api<{ item: Contact }>(`admin/crm/contacts/${initial.id}`, { method: "PATCH", json }) : await api<{ item: Contact }>("admin/crm/contacts", { method: "POST", json });
      fb.success("Contact enregistré.");
      onSaved(r.item);
    } catch (e) {
      // This person is already there: their file is opened instead of making a second one.
      const twin = e instanceof ApiError && e.data?.error === "crm_contact_exists" ? Number(e.data.id) : 0;
      if (!twin || initial?.id) throw e;
      if (await fb.confirm({ title: "Ce contact existe déjà", text: "Une fiche porte déjà cette adresse e-mail. L’utiliser ?", confirmLabel: "Utiliser cette fiche" })) onSaved((await api<{ item: Contact }>(`admin/crm/contacts/${twin}`)).item);
    }
  };
  return (
    <FormModal title={tr(initial?.id ? "Modifier le contact" : "Nouveau contact")} submit="Enregistrer" onClose={onClose} onSave={save}>
      <Field label="Nom" required className="sm:col-span-2">
        <Input required autoFocus maxLength={190} value={f.name} onChange={(e) => set({ name: e.target.value })} />
      </Field>
      <Field label="E-mail">
        <Input type="email" dir="ltr" value={f.email} onChange={(e) => set({ email: e.target.value })} />
      </Field>
      <Field label="Téléphone" htmlFor="crm-phone">
        <PhoneField id="crm-phone" value={f.phone} onChange={(phone) => set({ phone })} />
      </Field>
      <Field label="Société">
        <Input maxLength={190} value={f.company} onChange={(e) => set({ company: e.target.value })} />
      </Field>
      <Field label="Fonction">
        <Input maxLength={120} value={f.job_title} onChange={(e) => set({ job_title: e.target.value })} />
      </Field>
      <Field label="Ville">
        <Input maxLength={120} value={f.city} onChange={(e) => set({ city: e.target.value })} />
      </Field>
      <Field label="Langue">
        <Select value={f.lang} onChange={(e) => set({ lang: e.target.value })}>
          <option value="fr">Français</option>
          <option value="en">English</option>
          <option value="ar">العربية</option>
        </Select>
      </Field>
      <Field label="Statut">
        <Select value={f.status} onChange={(e) => set({ status: e.target.value as Contact["status"] })}>
          {Object.entries(CONTACT_STATUS).map(([k, v]) => (
            <option key={k} value={k}>
              {tr(v.label)}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Origine">
        <Select value={f.source} onChange={(e) => set({ source: e.target.value })}>
          <SourceOptions value={initial?.source ?? ""} />
        </Select>
      </Field>
      <Field label="Responsable commercial" className="sm:col-span-2">
        <Select value={f.owner_id ?? ""} onChange={(e) => set({ owner_id: Number(e.target.value) || null })}>
          <PeopleOptions meta={meta} />
        </Select>
      </Field>
      <Field label="Notes" className="sm:col-span-2">
        <Textarea rows={3} value={f.notes ?? ""} onChange={(e) => set({ notes: e.target.value })} />
      </Field>
    </FormModal>
  );
}

/** Search field that finds a contact, or adds the typed name as a new one. */
function ContactPicker({ meta, value, onChange }: { meta: Meta; value: Pick<Contact, "id" | "name" | "email" | "phone" | "company"> | null; onChange: (c: Contact | null) => void }) {
  const [list, setList] = useState<Contact[] | null>(null);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    if (!list) api<{ items: Contact[] }>("admin/crm/contacts").then((r) => setList(r.items), () => setList([]));
    const away = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", away);
    return () => document.removeEventListener("mousedown", away);
  }, [open, list]);
  const found = (list ?? []).filter((c) => matches(q, c.name, c.email, c.phone, c.company)).slice(0, 30);
  const pick = (c: Contact) => {
    onChange(c);
    setOpen(false);
    setQ("");
  };
  if (value)
    return (
      <div className="flex min-h-10 items-center gap-2 rounded-lg border border-fg/[0.12] ps-3 text-sm">
        <span className="min-w-0 flex-1 truncate py-2">
          <span className="font-medium">{contactLabel(value)}</span>
          {value.company && <span className="text-fg/45"> · {value.company}</span>}
        </span>
        <IconButton icon="x" label="Retirer" onClick={() => onChange(null)} className="me-1" />
      </div>
    );
  return (
    <div ref={ref} className="relative">
      <Input
        value={q}
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key !== "Enter") return;
          e.preventDefault();
          if (found[0]) pick(found[0]);
        }}
        placeholder={tr("Nom, société, e-mail ou téléphone…")}
        role="combobox"
        aria-expanded={open}
      />
      {open && (
        <div className="absolute inset-x-0 z-50 mt-1 max-h-64 overflow-y-auto rounded-xl border border-fg/10 bg-surface p-1 shadow-xl">
          {found.map((c) => (
            <button key={c.id} type="button" onClick={() => pick(c)} className="block w-full rounded-lg px-3 py-2 text-start text-sm hover:bg-brand/10">
              <span className="block truncate font-medium">{contactLabel(c)}</span>
              <span className="block truncate text-xs text-fg/45">{[c.company, c.name && c.email].filter(Boolean).join(" · ")}</span>
            </button>
          ))}
          <button type="button" onClick={() => setAdding(true)} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-start text-sm font-medium text-brand-600 hover:bg-brand/10">
            <Icon name="plus" className="h-4 w-4" /> {q.trim() ? tr("Ajouter « {name} »", { name: q.trim() }) : tr("Nouveau contact")}
          </button>
        </div>
      )}
      {/* Outside the form of the deal: a form cannot hold another one. */}
      {adding &&
        createPortal(
          <ContactModal
            meta={meta}
            initial={q.includes("@") ? { email: q.trim() } : { name: q.trim() }}
            onClose={() => setAdding(false)}
            onSaved={(c) => {
              setAdding(false);
              setList(null);
              pick(c);
            }}
          />,
          document.body,
        )}
    </div>
  );
}

/* ------------------------------------------------------------------ deal */

type DealContact = Pick<Contact, "id" | "name" | "email" | "phone" | "company">;

export function DealModal({ meta, deal, contact, stage, onClose, onSaved }: { meta: Meta; deal?: Deal; contact?: DealContact | null; stage?: number; onClose: () => void; onSaved: (d: Deal) => void }) {
  const fb = useFeedback();
  const { user } = useAdmin();
  const open = meta.stages.filter((s) => s.kind === "open");
  const [who, setWho] = useState<DealContact | null>(contact ?? (deal?.contact_id ? { id: deal.contact_id, name: deal.contact_name, company: deal.company, email: "", phone: "" } : null));
  const [f, setF] = useState({
    title: deal?.title ?? "",
    amount: deal ? String(deal.amount) : "",
    currency: deal?.currency ?? "MAD",
    expected_on: deal?.expected_on ?? "",
    owner_id: deal ? deal.owner_id : (user?.id ?? null),
    source: deal?.source ?? "",
    service: deal?.service ?? "",
    description: deal?.description ?? "",
    stage_id: deal?.stage_id ?? stage ?? open[0]?.id,
  });
  const set = (v: Partial<typeof f>) => setF({ ...f, ...v });
  const save = async () => {
    const { stage_id, ...rest } = f;
    const json = { ...rest, amount: Number(f.amount.replace(/\s/g, "").replace(",", ".")) || 0, contact_id: who?.id ?? null, ...(deal ? {} : { stage_id }) };
    const r = deal ? await api<{ item: Deal }>(`admin/crm/deals/${deal.id}`, { method: "PATCH", json }) : await api<{ item: Deal }>("admin/crm/deals", { method: "POST", json });
    fb.success(deal ? "Affaire enregistrée." : "Affaire créée.");
    onSaved(r.item);
  };
  return (
    <FormModal title={tr(deal ? "Modifier l’affaire" : "Nouvelle affaire")} submit="Enregistrer" onClose={onClose} onSave={save}>
      <Field label="Titre" required className="sm:col-span-2">
        <Input required autoFocus={!deal} maxLength={190} value={f.title} onChange={(e) => set({ title: e.target.value })} placeholder={tr("Ex. Film institutionnel pour un hôtel")} />
      </Field>
      <Field label="Contact" className="sm:col-span-2">
        <ContactPicker meta={meta} value={who} onChange={setWho} />
      </Field>
      <Field label="Montant TTC" hint={deal?.quote_id ? tr("Montant du devis {number} : il se modifie dans le devis.", { number: deal.quote_number ?? "" }) : undefined}>
        <Input inputMode="decimal" dir="ltr" value={f.amount} disabled={!!deal?.quote_id} onChange={(e) => set({ amount: e.target.value.replace(/[^\d.,\s]/g, "") })} placeholder="0" />
      </Field>
      <Field label="Devise">
        <Select value={f.currency} disabled={!!deal?.quote_id} onChange={(e) => set({ currency: e.target.value })}>
          {meta.currencies.map((c) => (
            <option key={c} value={c}>
              {tr(CURRENCY_LABEL[c] ?? c)}
            </option>
          ))}
        </Select>
      </Field>
      {!deal && (
        <Field label="Étape">
          <Select value={f.stage_id} onChange={(e) => set({ stage_id: Number(e.target.value) })}>
            {open.map((s) => (
              <option key={s.id} value={s.id}>
                {tr(s.name)}
              </option>
            ))}
          </Select>
        </Field>
      )}
      <Field label="Signature prévue le">
        <Input type="date" value={f.expected_on} onChange={(e) => set({ expected_on: e.target.value })} />
      </Field>
      <Field label="Service demandé">
        <Input maxLength={190} value={f.service} onChange={(e) => set({ service: e.target.value })} />
      </Field>
      <Field label="Origine">
        <Select value={f.source} onChange={(e) => set({ source: e.target.value })}>
          <SourceOptions value={deal?.source ?? ""} />
        </Select>
      </Field>
      <Field label="Responsable commercial">
        <Select value={f.owner_id ?? ""} onChange={(e) => set({ owner_id: Number(e.target.value) || null })}>
          <PeopleOptions meta={meta} />
        </Select>
      </Field>
      <Field label="Description" className="sm:col-span-2">
        <Textarea rows={3} value={f.description} onChange={(e) => set({ description: e.target.value })} />
      </Field>
    </FormModal>
  );
}

/** Why a deal is lost: kept for the report. */
export function LostModal({ title, onClose, onSave }: { title: string; onClose: () => void; onSave: (reason: string) => Promise<unknown> }) {
  const [reason, setReason] = useState("");
  return (
    <FormModal title={tr("Affaire perdue")} submit="Marquer comme perdue" onClose={onClose} onSave={() => onSave(reason)} size="sm">
      <p className="text-sm text-fg/60 sm:col-span-2">{title}</p>
      <div className="flex flex-wrap gap-2 sm:col-span-2">
        {LOST_REASONS.map((r) => (
          <button key={r} type="button" aria-pressed={reason === r} onClick={() => setReason(r)} className={cn("rounded-full border px-3 py-1.5 text-[13px]", reason === r ? "border-brand bg-brand/10 font-medium text-brand-600" : "border-fg/10 hover:bg-brand/10")}>
            {tr(r)}
          </button>
        ))}
      </div>
      <Field label="Raison" className="sm:col-span-2">
        <Input maxLength={190} value={LOST_REASONS.includes(reason) ? tr(reason) : reason} onChange={(e) => setReason(e.target.value)} />
      </Field>
    </FormModal>
  );
}

/* ------------------------------------------------------------------ follow-up */

export function FollowupModal({ meta, task, target, onClose, onSaved }: { meta: Meta; task?: Activity; target?: { contact_id?: number | null; deal_id?: number | null }; onClose: () => void; onSaved: () => void }) {
  const fb = useFeedback();
  const { user } = useAdmin();
  const [f, setF] = useState({ title: task?.title ?? "", due_on: task?.due_on ?? addDays(today(), 1), due_time: task?.due_time ?? "", body: task?.body ?? "", assignee_id: task ? task.assignee_id : (user?.id ?? null) });
  const [who, setWho] = useState<DealContact | null>(null);
  const set = (v: Partial<typeof f>) => setF({ ...f, ...v });
  const save = async () => {
    if (task) await api(`admin/crm/activities/${task.id}`, { method: "PATCH", json: f });
    else {
      if (!target && !who) throw new Error("Choisissez un contact.");
      await api("admin/crm/activities", { method: "POST", json: { ...f, type: "task", ...(target ?? { contact_id: who?.id }) } });
    }
    fb.success("Relance enregistrée.");
    onSaved();
  };
  const quick = [["Demain", 1], ["Dans 3 jours", 3], ["Dans 1 semaine", 7], ["Dans 1 mois", 30]] as const;
  return (
    <FormModal title={tr(task ? "Modifier la relance" : "Nouvelle relance")} submit="Enregistrer" onClose={onClose} onSave={save}>
      {!task && !target && (
        <Field label="Contact" required className="sm:col-span-2">
          <ContactPicker meta={meta} value={who} onChange={setWho} />
        </Field>
      )}
      <Field label="À faire" required className="sm:col-span-2">
        <Input required autoFocus={!!target || !!task} maxLength={255} value={f.title} onChange={(e) => set({ title: e.target.value })} placeholder={tr("Ex. Rappeler pour le devis")} />
      </Field>
      <div className="flex flex-wrap gap-2 sm:col-span-2">
        {quick.map(([label, n]) => (
          <button key={n} type="button" onClick={() => set({ due_on: addDays(today(), n) })} className={cn("rounded-full border px-3 py-1.5 text-[13px]", f.due_on === addDays(today(), n) ? "border-brand bg-brand/10 font-medium text-brand-600" : "border-fg/10 hover:bg-brand/10")}>
            {tr(label)}
          </button>
        ))}
      </div>
      <Field label="Date" required>
        <Input type="date" required value={f.due_on} onChange={(e) => set({ due_on: e.target.value })} />
      </Field>
      <Field label="Heure">
        <Input type="time" value={f.due_time} onChange={(e) => set({ due_time: e.target.value })} />
      </Field>
      <Field label="Pour" className="sm:col-span-2">
        <Select value={f.assignee_id ?? ""} onChange={(e) => set({ assignee_id: Number(e.target.value) || null })}>
          <option value="">{tr("Toute l’équipe")}</option>
          {meta.people.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Notes" className="sm:col-span-2">
        <Textarea rows={2} value={f.body} onChange={(e) => set({ body: e.target.value })} />
      </Field>
    </FormModal>
  );
}

/* ------------------------------------------------------------------ e-mail */

export function EmailModal({ meta, contact, deal, onClose, onSent }: { meta: Meta; contact: Pick<Contact, "id" | "name" | "email">; deal?: number; onClose: () => void; onSent: () => void }) {
  const fb = useFeedback();
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const send = async () => {
    await api(`admin/crm/contacts/${contact.id}/email`, { method: "POST", json: { subject, body, deal_id: deal } });
    fb.success("E-mail envoyé.");
    onSent();
  };
  return (
    <FormModal title={tr("Envoyer un e-mail")} submit="Envoyer" onClose={onClose} onSave={send}>
      {!meta.mail.ready && <p className="rounded-xl bg-amber-500/10 p-3 text-sm text-amber-800 sm:col-span-2 dark:text-amber-300">{tr("E-mail sending is not set up yet: add RESEND_API_KEY in Vercel.")}</p>}
      <p className="text-sm text-fg/60 sm:col-span-2">
        {tr("À")} <bdi className="font-medium text-fg">{contact.email}</bdi>. {tr("Le message part de {from} ; la réponse arrive dans cette boîte.", { from: meta.mail.from })}
      </p>
      <Field label="Objet" required className="sm:col-span-2">
        <Input required autoFocus dir="auto" maxLength={200} value={subject} onChange={(e) => setSubject(e.target.value)} />
      </Field>
      <Field label="Message" required className="sm:col-span-2">
        <Textarea required dir="auto" rows={9} maxLength={10000} value={body} onChange={(e) => setBody(e.target.value)} />
      </Field>
    </FormModal>
  );
}

/* ------------------------------------------------------------------ stages */

const TONES: [Tone, string][] = [["blue", "Bleu"], ["violet", "Violet"], ["amber", "Orange"], ["green", "Vert"], ["red", "Rouge"], ["neutral", "Gris"]];

export function StagesModal({ meta, onClose, onSaved }: { meta: Meta; onClose: () => void; onSaved: () => void }) {
  const fb = useFeedback();
  const [list, setList] = useState<(Partial<Stage> & { name: string; probability: number; tone: Tone; kind: Stage["kind"]; _k: string })[]>(() => meta.stages.map((s) => ({ ...s, name: tr(s.name), _k: String(s.id) })));
  const open = list.filter((s) => s.kind === "open").length;
  const set = (i: number, v: Partial<Stage>) => setList(list.map((s, j) => (j === i ? { ...s, ...v } : s)));
  const move = (i: number, d: number) => {
    const next = [...list];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    setList(next);
  };
  const save = async () => {
    // A name left as it was stays in the language of the dictionary, for the others.
    const stages = list.map(({ _k, ...s }) => {
      const old = meta.stages.find((x) => x.id === s.id);
      return { ...s, name: old && tr(old.name) === s.name ? old.name : s.name };
    });
    const r = await api<{ stages: Stage[] }>("admin/crm/stages", { method: "PUT", json: { stages } });
    setMeta({ ...meta, stages: r.stages });
    fb.success("Étapes enregistrées.");
    onSaved();
  };
  return (
    <FormModal title={tr("Étapes du pipeline")} submit="Enregistrer" onClose={onClose} onSave={save} size="lg">
      <p className="text-sm text-fg/60 sm:col-span-2">{tr("La probabilité sert à calculer la prévision. Une étape qui contient des affaires ne peut pas être supprimée.")}</p>
      <ul className="space-y-3 sm:col-span-2">
        {list.map((s, i) => (
          <li key={s._k} className="flex flex-wrap items-center gap-2 rounded-xl border border-fg/[0.07] p-2.5 sm:flex-nowrap">
            <Input required maxLength={80} value={s.name} onChange={(e) => set(i, { name: e.target.value })} aria-label={tr("Nom")} className="w-full sm:w-auto sm:flex-1" />
            <Select value={s.tone} onChange={(e) => set(i, { tone: e.target.value as Tone })} aria-label={tr("Couleur")} className="w-[110px]">
              {TONES.map(([k, l]) => (
                <option key={k} value={k}>
                  {tr(l)}
                </option>
              ))}
            </Select>
            <span className="flex items-center gap-1 text-sm text-fg/50">
              <Input type="number" min={0} max={100} disabled={s.kind !== "open"} value={s.probability} onChange={(e) => set(i, { probability: Number(e.target.value) })} aria-label={tr("Probabilité")} className="w-[72px]" /> %
            </span>
            <span className="ms-auto flex w-24 justify-end">
              {s.kind === "open" && (
                <>
                  <IconButton icon="up" label="Monter" disabled={i === 0} onClick={() => move(i, -1)} />
                  <IconButton icon="down" label="Descendre" disabled={i >= open - 1} onClick={() => move(i, 1)} />
                  <IconButton icon="trash" label="Supprimer" disabled={open < 2} onClick={() => setList(list.filter((_, j) => j !== i))} />
                </>
              )}
            </span>
          </li>
        ))}
      </ul>
      <Button icon="plus" className="sm:col-span-2 sm:justify-self-start" onClick={() => setList([...list.slice(0, open), { _k: Math.random().toString(36), name: "", probability: 50, tone: "blue", kind: "open" }, ...list.slice(open)])}>
        {tr("Ajouter une étape")}
      </Button>
    </FormModal>
  );
}
