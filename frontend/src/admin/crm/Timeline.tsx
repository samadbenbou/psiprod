/** What the team writes about a contact or a deal, and everything that happened with them. */
import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import { api } from "../../lib/api";
import { cn, menuLine } from "../../lib/utils";
import { money } from "../biz/calc";
import { Menu, Pill, StatusPill } from "../biz/components";
import { tr } from "../i18n";
import { Button, Empty, Icon, Textarea, formatDate, useFeedback } from "../ui";
import { EmailModal, FollowupModal } from "./forms";
import { SOURCES, dueText, dueTone } from "./shared";
import type { Activity, Contact, Entry, Meta } from "./types";

const KIND: Record<string, { label: string; icon: string; tone: string }> = {
  note: { label: "Note", icon: "edit", tone: "bg-amber-500/15 text-amber-700" },
  call: { label: "Appel", icon: "phone", tone: "bg-sky-500/12 text-sky-700" },
  email: { label: "E-mail envoyé", icon: "mail", tone: "bg-violet-500/12 text-violet-700" },
  whatsapp: { label: "WhatsApp", icon: "whatsapp", tone: "bg-emerald-500/12 text-emerald-700" },
  meeting: { label: "Réunion", icon: "team", tone: "bg-sky-500/12 text-sky-700" },
  event: { label: "Rendez-vous (singulier)", icon: "calendar", tone: "bg-sky-500/12 text-sky-700" },
  task: { label: "Relance", icon: "bell", tone: "bg-brand/10 text-brand-600" },
  stage: { label: "Étape", icon: "columns", tone: "bg-fg/[0.06] text-fg/60" },
  message: { label: "Message du site", icon: "messages", tone: "bg-violet-500/12 text-violet-700" },
  chat: { label: "Chat en direct", icon: "chat", tone: "bg-emerald-500/12 text-emerald-700" },
  order: { label: "Réservation en ligne", icon: "cart", tone: "bg-brand/10 text-brand-600" },
  lead: { label: "Inscription sur le site", icon: "userCheck", tone: "bg-fg/[0.06] text-fg/60" },
  quote: { label: "Devis (singulier)", icon: "quote", tone: "bg-amber-500/15 text-amber-700" },
  invoice: { label: "Facture", icon: "invoice", tone: "bg-emerald-500/12 text-emerald-700" },
};
/** Origins of a lead on the website, in the words of the CRM. */
const LEAD: Record<string, string> = { popup: "popup", footer: "newsletter", website: "newsletter", booking: "booking", referral: "referral", admin: "other" };
const ORDER_STATUS: Record<string, string> = { new: "New", confirmed: "Confirmed", completed: "Completed", cancelled: "Cancelled" };

const WRITE = ["note", "call", "whatsapp", "meeting"] as const;
const HINT: Record<(typeof WRITE)[number], string> = {
  note: "Écrivez une note pour l’équipe…",
  call: "Résumé de l’appel…",
  whatsapp: "Résumé de l’échange WhatsApp…",
  meeting: "Compte rendu de la réunion…",
};

export function Timeline({ meta, history, target, contact, onChanged }: { meta: Meta; history: Entry[]; target: { contact_id?: number; deal_id?: number }; contact?: Pick<Contact, "id" | "name" | "email"> | null; onChanged: () => void }) {
  const fb = useFeedback();
  const [type, setType] = useState<(typeof WRITE)[number]>("note");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [task, setTask] = useState<Activity | "new" | null>(null);
  const [mail, setMail] = useState(false);

  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (!body.trim()) return;
    setBusy(true);
    try {
      await api("admin/crm/activities", { method: "POST", json: { ...target, type, body } });
      setBody("");
      onChanged();
    } catch (err) {
      fb.error(err);
    } finally {
      setBusy(false);
    }
  };
  const change = async (a: Activity, json?: Record<string, unknown>) => {
    if (!json && !(await fb.confirm({ title: a.type === "task" ? "Supprimer cette relance ?" : "Supprimer cette ligne de l’historique ?", text: "Cette action est définitive.", confirmLabel: "Supprimer", danger: true }))) return;
    try {
      await api(`admin/crm/activities/${a.id}`, json ? { method: "PATCH", json } : { method: "DELETE" });
      onChanged();
    } catch (err) {
      fb.error(err);
    }
  };

  const todo = history.flatMap((h) => (h.activity?.type === "task" && !h.activity.done_at ? [h.activity] : [])).sort((a, b) => `${a.due_on}${a.due_time}`.localeCompare(`${b.due_on}${b.due_time}`));
  const past = history.filter((h) => !(h.activity?.type === "task" && !h.activity.done_at));
  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-fg/[0.07] bg-surface p-3 sm:p-4">
        <div className="mb-3 flex flex-wrap gap-1">
          {WRITE.map((k) => (
            <button key={k} type="button" aria-pressed={type === k} onClick={() => setType(k)} className={cn("inline-flex h-9 items-center gap-1.5 px-3 text-[13px] font-medium", menuLine(type === k))}>
              <Icon name={KIND[k].icon} className="h-4 w-4" /> {tr(KIND[k].label)}
            </button>
          ))}
        </div>
        <form onSubmit={add}>
          <Textarea rows={3} dir="auto" maxLength={8000} value={body} onChange={(e) => setBody(e.target.value)} placeholder={tr(HINT[type])} aria-label={tr(KIND[type].label)} />
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <Button size="sm" icon="bell" onClick={() => setTask("new")}>
              {tr("Relance")}
            </Button>
            {contact?.email && (
              <Button size="sm" icon="mail" onClick={() => setMail(true)}>
                {tr("E-mail")}
              </Button>
            )}
            <Button size="sm" variant="primary" type="submit" loading={busy} disabled={!body.trim()} className="ms-auto">
              {tr("Enregistrer")}
            </Button>
          </div>
        </form>
      </section>

      {todo.length > 0 && (
        <section>
          <h2 className="mb-2 text-sm font-semibold">{tr("À faire")}</h2>
          <ul className="space-y-2">
            {todo.map((a) => (
              <TaskRow key={a.id} task={a} onDone={() => void change(a, { done: true })} onEdit={() => setTask(a)} onDelete={() => void change(a)} />
            ))}
          </ul>
        </section>
      )}

      <section>
        <h2 className="mb-3 text-sm font-semibold">{tr("Historique")}</h2>
        {!past.length ? (
          <Empty icon="history" title="Rien pour le moment" text="Les notes, appels, messages et devis apparaîtront ici." />
        ) : (
          <ol className="relative space-y-4 before:absolute before:inset-y-2 before:start-[17px] before:w-px before:bg-fg/[0.08]">
            {past.map((h) => {
              const k = KIND[h.kind] ?? KIND.note;
              const title = h.kind === "stage" ? tr(h.title) : h.kind === "lead" ? tr(SOURCES[LEAD[h.title] ?? "other"]) : h.title;
              return (
                <li key={h.key} className="relative flex gap-3">
                  <span className="relative z-[1] h-9 w-9 shrink-0 rounded-full bg-canvas">
                    <span className={cn("grid h-9 w-9 place-items-center rounded-full", k.tone)}>
                      <Icon name={k.icon} className="h-4 w-4" />
                    </span>
                  </span>
                  <div className="min-w-0 flex-1 rounded-2xl border border-fg/[0.07] bg-surface px-4 py-3">
                    <div className="flex items-start gap-2">
                      <p className="min-w-0 flex-1 text-[13px] text-fg/50">
                        <span className="font-semibold text-fg/80">{tr(k.label)}</span>
                        {h.by && h.by !== "CRM" && ` · ${h.by}`} · <span className="whitespace-nowrap">{formatDate(h.at)}</span>
                      </p>
                      {h.activity && h.kind !== "stage" && <Menu items={[{ label: "Supprimer", icon: "trash", danger: true, onClick: () => void change(h.activity as Activity) }]} />}
                    </div>
                    {title && (
                      <p dir="auto" className="mt-1 break-words text-sm font-medium">
                        {h.to ? (
                          <Link to={h.to} className="hover:text-brand-600">
                            {title}
                          </Link>
                        ) : (
                          title
                        )}
                      </p>
                    )}
                    {(h.status || h.amount !== undefined) && (
                      <p className="mt-1.5 flex flex-wrap items-center gap-2 text-sm">
                        {h.amount !== undefined && <span className="font-semibold tabular-nums">{money(h.amount, h.currency)}</span>}
                        {h.status && (h.kind === "order" ? <Pill>{tr(ORDER_STATUS[h.status] ?? h.status)}</Pill> : <StatusPill status={h.status} type={h.kind === "quote" ? "quote" : "invoice"} />)}
                      </p>
                    )}
                    {h.text && (
                      <p dir="auto" className="mt-1 whitespace-pre-line break-words text-sm text-fg/70">
                        {h.text}
                      </p>
                    )}
                    {!title && h.to && (
                      <Link to={h.to} className="mt-1 inline-block text-sm font-medium text-brand-600">
                        {tr("Voir")}
                      </Link>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </section>

      {task && (
        <FollowupModal
          meta={meta}
          task={task === "new" ? undefined : task}
          target={target}
          onClose={() => setTask(null)}
          onSaved={() => {
            setTask(null);
            onChanged();
          }}
        />
      )}
      {mail && contact && (
        <EmailModal
          meta={meta}
          contact={contact}
          deal={target.deal_id}
          onClose={() => setMail(false)}
          onSent={() => {
            setMail(false);
            onChanged();
          }}
        />
      )}
    </div>
  );
}

/** A follow-up with its round tick. `about` names the person on the page that lists them all. */
export function TaskRow({ task: a, about, onDone, onEdit, onDelete }: { task: Activity; about?: boolean; onDone: () => void; onEdit: () => void; onDelete: () => void }) {
  const done = !!a.done_at;
  const where = a.deal_id ? `/admin/crm/deals/${a.deal_id}` : `/admin/crm/contacts/${a.contact_id}`;
  return (
    <li className="flex items-start gap-3 rounded-2xl border border-fg/[0.07] bg-surface py-3 pe-2 ps-3.5">
      <button
        type="button"
        role="checkbox"
        aria-checked={done}
        aria-label={tr(done ? "Remettre à faire" : "Marquer comme faite")}
        title={tr(done ? "Remettre à faire" : "Marquer comme faite")}
        onClick={onDone}
        className={cn("group mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full border-2 transition-colors", done ? "border-emerald-600 bg-emerald-600 text-white" : "border-fg/25 text-transparent hover:border-emerald-600 hover:text-emerald-600")}
      >
        <Icon name="check" className="h-3.5 w-3.5" />
      </button>
      <div className="min-w-0 flex-1">
        <p dir="auto" className={cn("break-words text-sm font-semibold", done && "text-fg/45 line-through")}>
          {a.title}
        </p>
        {about && (
          <Link to={where} className="mt-0.5 block truncate text-[13px] text-fg/60 hover:text-brand-600">
            {[a.contact_name || a.phone, a.company, a.deal_title].filter(Boolean).join(" · ")}
          </Link>
        )}
        {a.body && (
          <p dir="auto" className="mt-0.5 whitespace-pre-line break-words text-[13px] text-fg/55">
            {a.body}
          </p>
        )}
        <p className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-fg/45">
          {a.due_on && !done && (
            <Pill tone={dueTone(a.due_on)} dot={false}>
              {dueText(a.due_on, a.due_time)}
            </Pill>
          )}
          {done && formatDate(a.done_at)}
          <span>{a.assignee_name || tr("Toute l’équipe")}</span>
        </p>
      </div>
      <Menu
        items={[
          { label: "Modifier", icon: "edit", onClick: onEdit },
          { label: "Supprimer", icon: "trash", danger: true, onClick: onDelete },
        ]}
      />
    </li>
  );
}
