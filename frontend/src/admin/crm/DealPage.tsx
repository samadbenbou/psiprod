/** One deal: its stage, amount, quote, contact and history. */
import { useState, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { api } from "../../lib/api";
import { useGoBack } from "../../lib/go-back";
import { cn } from "../../lib/utils";
import { dateFr, daysBetween, money, today } from "../biz/calc";
import { Menu, Pill, StatusPill } from "../biz/components";
import { useAdmin } from "../context";
import { tr } from "../i18n";
import { Button, Card, Icon, Loading, PageHeader, Select, useFeedback, useLoad } from "../ui";
import { ContactCard } from "./ContactPage";
import { DealModal, LostModal } from "./forms";
import { Timeline } from "./Timeline";
import { DOT, SOURCES, useMeta } from "./shared";
import type { Contact, Deal, Entry, Stage } from "./types";

export default function DealPage() {
  const { id } = useParams();
  const nav = useNavigate();
  const goBack = useGoBack();
  const fb = useFeedback();
  const { can } = useAdmin();
  const meta = useMeta();
  const { data, reload, error } = useLoad<{ item: Deal; contact: Contact | null; history: Entry[] }>(`admin/crm/deals/${id}`);
  const [edit, setEdit] = useState(false);
  const [lost, setLost] = useState<Stage | null>(null);
  const [busy, setBusy] = useState(false);

  if (error && !data) return <PageHeader title="Affaire introuvable" back="/admin/crm" />;
  if (!data || !meta) return <Loading />;
  const { item: d, contact, history } = data;
  const stage = meta.stages.find((s) => s.id === d.stage_id);
  const won = meta.stages.find((s) => s.kind === "won");
  const lostStage = meta.stages.find((s) => s.kind === "lost");
  const days = Math.max(0, daysBetween(d.stage_at.slice(0, 10), today()));

  const move = async (s: Stage, lost_reason?: string) => {
    if (s.id === d.stage_id) return;
    if (s.kind === "lost" && lost_reason === undefined) return setLost(s);
    try {
      await api(`admin/crm/deals/${d.id}`, { method: "PATCH", json: { stage_id: s.id, lost_reason } });
      if (s.kind === "won") fb.success("Affaire gagnée, bravo !");
      await reload();
    } catch (e) {
      fb.error(e);
    }
  };
  /** A quote needs a client file: it is made from the contact, or found by its address. */
  const quote = async () => {
    if (!contact) return fb.error(new Error("Ajoutez d’abord un contact à cette affaire."));
    setBusy(true);
    try {
      const { client_id } = await api<{ client_id: number }>(`admin/crm/contacts/${contact.id}/client`, { method: "POST" });
      nav(`/admin/sales/quotes/new?${new URLSearchParams({ client: String(client_id), deal: String(d.id), subject: d.service || d.title })}`);
    } catch (e) {
      fb.error(e);
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    if (!(await fb.confirm({ title: "Supprimer cette affaire ?", text: "Le contact et le devis sont conservés, l’historique de l’affaire est supprimé.", confirmLabel: "Supprimer", danger: true }))) return;
    try {
      await api(`admin/crm/deals/${d.id}`, { method: "DELETE" });
      fb.success("Affaire supprimée.");
      goBack("/admin/crm");
    } catch (e) {
      fb.error(e);
    }
  };

  return (
    <div>
      <PageHeader
        title={d.title}
        back="/admin/crm"
        actions={
          <>
            {d.kind === "open" && won && lostStage && (
              <>
                <Button icon="check" onClick={() => void move(won)} className="border-emerald-600/30! text-emerald-700 hover:bg-emerald-500/10!">
                  {tr("Gagné")}
                </Button>
                <Button icon="x" onClick={() => void move(lostStage)}>
                  {tr("Perdu")}
                </Button>
              </>
            )}
            {can("biz") && !d.quote_id && (
              <Button variant="primary" icon="quote" loading={busy} onClick={() => void quote()}>
                {tr("Créer un devis")}
              </Button>
            )}
            <Menu
              items={[
                { label: "Modifier", icon: "edit", onClick: () => setEdit(true) },
                { label: "Supprimer", icon: "trash", danger: true, onClick: () => void remove() },
              ]}
            />
          </>
        }
      />

      {/* Stages: a line of steps on a computer, a list on a phone. */}
      <Select value={d.stage_id} onChange={(e) => void move(meta.stages.find((s) => s.id === Number(e.target.value)) as Stage)} className="mb-5 md:hidden" aria-label={tr("Étape")}>
        {meta.stages.map((s) => (
          <option key={s.id} value={s.id}>
            {tr(s.name)}
          </option>
        ))}
      </Select>
      <ol className="mb-6 hidden gap-1.5 md:flex">
        {meta.stages.map((s) => {
          const now = s.id === d.stage_id;
          const passed = d.kind !== "lost" && s.kind === "open" && !!stage && s.sort < stage.sort;
          return (
            <li key={s.id} className="min-w-0 flex-1">
              <button type="button" aria-current={now ? "step" : undefined} title={tr(s.name)} onClick={() => void move(s)} className="group block w-full text-start">
                <span className={cn("block h-1.5 rounded-full transition-colors", now ? DOT[s.tone] : passed ? "bg-fg/40" : "bg-fg/10 group-hover:bg-brand/40")} />
                <span className={cn("mt-1.5 block truncate text-xs", now ? "font-semibold text-fg" : "text-fg/50 group-hover:text-fg")}>{tr(s.name)}</span>
              </button>
            </li>
          );
        })}
      </ol>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <aside className="space-y-4 xl:order-2">
          <Card>
            <p className="text-[26px] font-bold leading-tight tabular-nums">{d.amount ? money(d.amount, d.currency) : tr("Montant à définir")}</p>
            {d.currency !== "MAD" && d.amount > 0 && <p className="text-sm text-fg/50">≈ {money(d.amount_mad)}</p>}
            <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2.5 text-sm">
              <Info label="Étape">
                {stage && <Pill tone={stage.tone}>{tr(stage.name)}</Pill>} <span className="text-xs text-fg/45">{tr("depuis {n} j", { n: days })}</span>
              </Info>
              {d.kind === "lost" && d.lost_reason && <Info label="Raison">{tr(d.lost_reason)}</Info>}
              {d.quote_id && (
                <Info label="Devis (singulier)">
                  {can("biz") ? (
                    <Link to={`/admin/sales/quotes/${d.quote_id}`} className="font-medium text-brand-600">
                      <bdi>{d.quote_number}</bdi>
                    </Link>
                  ) : (
                    <bdi>{d.quote_number}</bdi>
                  )}{" "}
                  {d.quote_status_now && <StatusPill status={d.quote_status_now} type="quote" />}
                </Info>
              )}
              {d.kind === "open" && <Info label="Signature prévue">{dateFr(d.expected_on)}</Info>}
              {d.closed_at && <Info label="Terminée le">{dateFr(d.closed_at)}</Info>}
              {d.service && <Info label="Service">{d.service}</Info>}
              <Info label="Origine">{d.source ? tr(SOURCES[d.source] ?? d.source) : "—"}</Info>
              <Info label="Responsable commercial">{d.owner_name || "—"}</Info>
              <Info label="Créée le">{dateFr(d.created_at)}</Info>
            </dl>
            {d.description && (
              <p dir="auto" className="mt-4 whitespace-pre-line break-words border-t border-fg/[0.06] pt-4 text-sm text-fg/70">
                {d.description}
              </p>
            )}
            <Button size="sm" icon="edit" className="mt-4" onClick={() => setEdit(true)}>
              {tr("Modifier")}
            </Button>
          </Card>
          {contact ? (
            <ContactCard contact={contact} link />
          ) : (
            <button type="button" onClick={() => setEdit(true)} className="flex w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-fg/15 py-5 text-sm font-medium text-fg/55 hover:bg-brand/10 hover:text-fg">
              <Icon name="plus" className="h-4 w-4" /> {tr("Ajouter un contact")}
            </button>
          )}
        </aside>
        <div className="min-w-0 xl:order-1">
          <Timeline meta={meta} history={history} target={{ deal_id: d.id }} contact={contact} onChanged={() => void reload()} />
        </div>
      </div>

      {edit && (
        <DealModal
          meta={meta}
          deal={d}
          contact={contact}
          onClose={() => setEdit(false)}
          onSaved={() => {
            setEdit(false);
            void reload();
          }}
        />
      )}
      {lost && (
        <LostModal
          title={d.title}
          onClose={() => setLost(null)}
          onSave={async (reason) => {
            setLost(null);
            await move(lost, reason);
          }}
        />
      )}
    </div>
  );
}

function Info({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-fg/45">{tr(label)}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </>
  );
}
