/** Words, colours and small parts shared by the CRM pages. */
import { useEffect, useState } from "react";
import { api } from "../../lib/api";
import { cn } from "../../lib/utils";
import { daysBetween, money0, today, type Tone } from "../biz/calc";
import { Pill } from "../biz/components";
import { tr, trn } from "../i18n";
import { Avatar } from "../security-ui";
import { Icon, Select, useFeedback } from "../ui";
import type { Contact, ContactStatus, Deal, Meta, NextTask } from "./types";

/** Where a person or a deal comes from. The first ones are set by the site itself. */
export const SOURCES: Record<string, string> = {
  website: "Formulaire du site",
  booking: "Réservation en ligne",
  chat: "Chat en direct",
  popup: "Popup d’offre",
  newsletter: "Newsletter",
  referral: "Parrainage",
  client: "Fiche client",
  quote: "Devis existant",
  phone: "Appel téléphonique",
  whatsapp: "WhatsApp",
  instagram: "Instagram",
  facebook: "Facebook",
  linkedin: "LinkedIn",
  event: "Salon ou événement",
  cold: "Prospection",
  other: "Autre",
};
/** Origins offered in the forms. */
export const TYPED_SOURCES = ["phone", "whatsapp", "instagram", "facebook", "linkedin", "referral", "website", "event", "cold", "other"];

export const CONTACT_STATUS: Record<ContactStatus, { label: string; tone: Tone }> = {
  lead: { label: "Prospect", tone: "blue" },
  qualified: { label: "Prospect qualifié", tone: "violet" },
  client: { label: "Client", tone: "green" },
  inactive: { label: "Inactif", tone: "neutral" },
};

export const LOST_REASONS = ["Prix trop élevé", "Choix d’un concurrent", "Projet annulé", "Pas de réponse", "Délai trop court", "Hors de nos services"];

export const contactLabel = (c: Pick<Contact, "name" | "email" | "phone">) => c.name || c.email || c.phone;

/* ------------------------------------------------------------------ settings of the CRM */

let cache: Meta | null = null;
const subs = new Set<(m: Meta) => void>();
export function setMeta(m: Meta) {
  cache = m;
  subs.forEach((f) => f(m));
}

/** Stages, colleagues and currencies, read again each time a page opens. */
export function useMeta() {
  const [meta, set] = useState<Meta | null>(cache);
  const fb = useFeedback();
  useEffect(() => {
    subs.add(set);
    api<Meta>("admin/crm/meta").then(setMeta, (e) => fb.error(e));
    return () => {
      subs.delete(set);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return meta;
}

/* ------------------------------------------------------------------ small parts */

/** Column colours. Text on them is never needed: they are only used for lines and dots. */
export const DOT: Record<Tone, string> = { neutral: "bg-fg/35", green: "bg-emerald-500", red: "bg-brand", amber: "bg-amber-500", blue: "bg-sky-500", violet: "bg-violet-500" };

export function Owner({ name, photo, size = 24 }: { name: string | null; photo?: string | null; size?: number }) {
  if (!name)
    return (
      <span title={tr("Sans responsable")} style={{ width: size, height: size }} className="grid shrink-0 place-items-center rounded-full border border-dashed border-fg/25 text-fg/35">
        <Icon name="account" className="h-3 w-3" />
      </span>
    );
  return (
    <span title={name} className="shrink-0">
      <Avatar name={name} src={photo} size={size} />
    </span>
  );
}

/** "En retard de 3 j", "Aujourd’hui 10:00", "Dans 5 j". */
export function dueText(day: string, time = "") {
  const n = daysBetween(today(), day);
  const word = n < 0 ? tr("En retard de {n} j", { n: -n }) : n === 0 ? tr("Aujourd’hui") : n === 1 ? tr("Demain") : tr("Dans {n} j", { n });
  return time && n >= 0 ? `${word} ${time}` : word;
}
export const dueTone = (day: string): Tone => (day < today() ? "red" : day === today() ? "amber" : "neutral");

/** The next follow-up; an open deal without one is easily forgotten, so it says so. */
export function NextPill({ task, warn }: { task: NextTask; warn?: boolean }) {
  if (!task) return warn ? <span className="text-xs text-fg/40">{tr("Aucune relance")}</span> : null;
  return (
    <span title={task.title} className="inline-flex min-w-0">
      <Pill tone={dueTone(task.due_on)} dot={false}>
        <Icon name="bell" className="h-3 w-3" />
        {dueText(task.due_on, task.due_time)}
      </Pill>
    </span>
  );
}

export const dealMoney = (d: Pick<Deal, "amount" | "currency">) => money0(d.amount, d.currency);
export const dealsText = (n: number) => trn(n, "{n} affaire", "{n} affaires");

/** "Toute l’équipe" / "À moi" / one colleague. */
export function OwnerSelect({ meta, me, value, onChange, className }: { meta: Meta; me?: number; value: string; onChange: (v: string) => void; className?: string }) {
  return (
    <Select value={value} onChange={(e) => onChange(e.target.value)} className={cn("w-auto min-w-[160px]", className)} aria-label={tr("Responsable commercial")}>
      <option value="">{tr("Toute l’équipe")}</option>
      {meta.people.some((p) => p.id === me) && <option value={String(me)}>{tr("À moi")}</option>}
      {meta.people.filter((p) => p.id !== me).map((p) => (
        <option key={p.id} value={p.id}>
          {p.name}
        </option>
      ))}
      <option value="0">{tr("Sans responsable")}</option>
    </Select>
  );
}
export const ownedBy = (owner: string, id: number | null) => !owner || (id ?? 0) === Number(owner);

/** Every typed word is somewhere in the texts. */
export function matches(q: string, ...texts: (string | null | undefined)[]) {
  const all = texts.join(" ").toLowerCase();
  return q.trim().toLowerCase().split(/\s+/).every((w) => all.includes(w));
}

export const whatsappUrl = (phone: string) => `https://wa.me/${phone.replace(/\D/g, "").replace(/^0(?=[5-7]\d{8}$)/, "212")}`;
export const telUrl = (phone: string) => `tel:${phone.replace(/[^\d+]/g, "")}`;
