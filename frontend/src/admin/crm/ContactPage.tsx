/** One contact: how to reach them, their deals and everything that happened with them. */
import { useState } from "react";
import { Link, useParams } from "react-router";
import { api } from "../../lib/api";
import { useGoBack } from "../../lib/go-back";
import { Menu, Pill } from "../biz/components";
import { useAdmin } from "../context";
import { tr } from "../i18n";
import { Avatar } from "../security-ui";
import { Button, Card, Icon, Loading, PageHeader, useFeedback, useLoad } from "../ui";
import { DealCard } from "./PipelinePage";
import { Timeline } from "./Timeline";
import { ContactModal, DealModal } from "./forms";
import { CONTACT_STATUS, SOURCES, contactLabel, telUrl, useMeta, whatsappUrl } from "./shared";
import type { Contact, Deal, Entry } from "./types";

export default function ContactPage() {
  const { id } = useParams();
  const goBack = useGoBack();
  const fb = useFeedback();
  const { can } = useAdmin();
  const meta = useMeta();
  const { data, reload, error } = useLoad<{ item: Contact; deals: Deal[]; history: Entry[] }>(`admin/crm/contacts/${id}`);
  const [edit, setEdit] = useState(false);
  const [adding, setAdding] = useState(false);
  if (error && !data) return <PageHeader title="Contact introuvable" back="/admin/crm/contacts" />;
  if (!data || !meta) return <Loading />;
  const { item: c, deals, history } = data;

  const remove = async () => {
    if (!(await fb.confirm({ title: "Supprimer ce contact ?", text: "Son historique est supprimé. Ses affaires, sa fiche client et ses devis sont conservés.", confirmLabel: "Supprimer", danger: true }))) return;
    try {
      await api(`admin/crm/contacts/${c.id}`, { method: "DELETE" });
      fb.success("Contact supprimé.");
      goBack("/admin/crm/contacts");
    } catch (e) {
      fb.error(e);
    }
  };
  const makeClient = async () => {
    try {
      await api(`admin/crm/contacts/${c.id}/client`, { method: "POST" });
      fb.success("Fiche client prête.");
      void reload();
    } catch (e) {
      fb.error(e);
    }
  };

  return (
    <div>
      <PageHeader
        title={contactLabel(c)}
        description={[c.job_title, c.company].filter(Boolean).join(" · ")}
        back="/admin/crm/contacts"
        actions={
          <>
            <Button icon="edit" onClick={() => setEdit(true)}>
              {tr("Modifier")}
            </Button>
            <Button variant="primary" icon="plus" onClick={() => setAdding(true)}>
              {tr("Nouvelle affaire")}
            </Button>
            <Menu
              items={[
                ...(can("biz") && !c.client_id ? [{ label: "Créer la fiche client", icon: "clients", onClick: () => void makeClient() }] : []),
                { label: "Supprimer", icon: "trash", danger: true, onClick: () => void remove() },
              ]}
            />
          </>
        }
      />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <aside className="space-y-4 xl:order-2">
          <ContactCard contact={c} />
          {deals.length > 0 && (
            <section>
              <h2 className="mb-2 text-sm font-semibold">{tr("Affaires")}</h2>
              <div className="space-y-2.5">
                {deals.map((d) => {
                  const s = meta.stages.find((x) => x.id === d.stage_id);
                  return (
                    <DealCard key={d.id} deal={d}>
                      {s && (
                        <div className="mt-2.5 border-t border-fg/[0.06] pt-2.5">
                          <Pill tone={s.tone}>{tr(s.name)}</Pill>
                        </div>
                      )}
                    </DealCard>
                  );
                })}
              </div>
            </section>
          )}
        </aside>
        <div className="min-w-0 xl:order-1">
          <Timeline meta={meta} history={history} target={{ contact_id: c.id }} contact={c} onChanged={() => void reload()} />
        </div>
      </div>
      {edit && (
        <ContactModal
          meta={meta}
          initial={c}
          onClose={() => setEdit(false)}
          onSaved={() => {
            setEdit(false);
            void reload();
          }}
        />
      )}
      {adding && (
        <DealModal
          meta={meta}
          contact={c}
          onClose={() => setAdding(false)}
          onSaved={() => {
            setAdding(false);
            void reload();
          }}
        />
      )}
    </div>
  );
}

/** Name, ways to reach the person and what we know. `link`: the name opens the contact. */
export function ContactCard({ contact: c, link }: { contact: Contact; link?: boolean }) {
  const { can } = useAdmin();
  const name = contactLabel(c);
  const status = CONTACT_STATUS[c.status];
  return (
    <Card>
      <div className="flex items-center gap-3">
        <Avatar name={name} size={44} />
        <div className="min-w-0 flex-1">
          {link ? (
            <Link to={`/admin/crm/contacts/${c.id}`} className="block truncate font-semibold hover:text-brand-600">
              {name}
            </Link>
          ) : (
            <p className="truncate font-semibold">{name}</p>
          )}
          <Pill tone={status.tone}>{tr(status.label)}</Pill>
        </div>
      </div>
      {(c.phone || c.email) && (
        <div className="mt-4 flex gap-2">
          {c.phone && <Reach href={telUrl(c.phone)} icon="phone" label="Appeler" />}
          {c.phone && <Reach href={whatsappUrl(c.phone)} icon="whatsapp" label="WhatsApp" outside />}
          {c.email && <Reach href={`mailto:${c.email}`} icon="mail" label="E-mail" />}
        </div>
      )}
      <dl className="mt-4 space-y-2.5 text-sm">
        {c.email && <Line icon="mail" v={<bdi className="break-all">{c.email}</bdi>} />}
        {c.phone && <Line icon="phone" v={<bdi dir="ltr">{c.phone}</bdi>} />}
        {(c.company || c.client_name) && <Line icon="briefcase" v={c.company || c.client_name} />}
        {c.city && <Line icon="pin" v={c.city} />}
        {c.source && <Line icon="share" v={tr(SOURCES[c.source] ?? c.source)} />}
        {c.owner_name && <Line icon="account" v={c.owner_name} />}
        {c.client_id && can("biz") && (
          <Line
            icon="clients"
            v={
              <Link to={`/admin/sales/clients/${c.client_id}`} className="font-medium text-brand-600">
                {tr("Voir la fiche client")}
              </Link>
            }
          />
        )}
      </dl>
      {c.notes && (
        <p dir="auto" className="mt-4 whitespace-pre-line break-words border-t border-fg/[0.06] pt-4 text-sm text-fg/70">
          {c.notes}
        </p>
      )}
    </Card>
  );
}

function Reach({ href, icon, label, outside }: { href: string; icon: string; label: string; outside?: boolean }) {
  return (
    <a href={href} {...(outside ? { target: "_blank", rel: "noreferrer" } : {})} className="flex min-w-0 flex-1 flex-col items-center gap-1 rounded-xl border border-fg/[0.08] py-2.5 text-xs font-medium hover:border-brand/30 hover:bg-brand/10">
      <Icon name={icon} className="h-[18px] w-[18px]" /> <span className="max-w-full truncate px-1">{tr(label)}</span>
    </a>
  );
}

function Line({ icon, v }: { icon: string; v: React.ReactNode }) {
  return (
    <div className="flex items-start gap-2.5">
      <Icon name={icon} className="mt-0.5 h-4 w-4 shrink-0 text-fg/40" />
      <span className="min-w-0 break-words">{v}</span>
    </div>
  );
}
