/** Pipeline: the deals in columns, from the first contact to won or lost. */
import { useEffect, useMemo, useRef, useState, type DragEvent, type ReactNode } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { api } from "../../lib/api";
import { useMedia } from "../../lib/media";
import { TOUCH_APP } from "../../lib/swipe";
import { cn } from "../../lib/utils";
import { dateFr, money0, today } from "../biz/calc";
import { Menu, Pill, TableWrap, Tabs, Td, Th, Toolbar, useSort, type MenuItem } from "../biz/components";
import { StatTile } from "../charts";
import { useAdmin } from "../context";
import { tr, trn } from "../i18n";
import { useRowSelect, type RowProps } from "../select";
import { useStoredState } from "../theme";
import { Button, Empty, Icon, Loading, PageHeader, SearchInput, useFeedback, useLoad } from "../ui";
import { DealModal, FollowupModal, LostModal, StagesModal } from "./forms";
import { DOT, NextPill, Owner, OwnerSelect, dealMoney, dealsText, matches, ownedBy, useMeta } from "./shared";
import type { Deal, Stage } from "./types";

const DELETE_TEXT = "Le contact et le devis sont conservés, l’historique de l’affaire est supprimé.";

export default function PipelinePage() {
  const fb = useFeedback();
  const nav = useNavigate();
  const { user } = useAdmin();
  const meta = useMeta();
  const [sp, setSp] = useSearchParams();
  const { data, setData, reload } = useLoad<{ items: Deal[] }>("admin/crm/deals");
  const [q, setQ] = useState("");
  const [owner, setOwner] = useState("");
  const [view, setView] = useStoredState("psi_crm_view", "board");
  const [tab, setTab] = useState("");
  const [form, setForm] = useState<{ deal?: Deal; stage?: number } | null>(null);
  const [lost, setLost] = useState<{ deal: Deal; stage: Stage } | null>(null);
  const [followup, setFollowup] = useState<Deal | null>(null);
  const [stagesOpen, setStagesOpen] = useState(false);
  const phone = useMedia("(max-width: 767px)");

  // "Créer" opens the form on this page.
  const asked = sp.get("new") === "1";
  useEffect(() => {
    if (!asked || !meta) return;
    setForm({});
    setSp({}, { replace: true });
  }, [asked, meta, setSp]);

  const items = useMemo(() => (data?.items ?? []).filter((d) => ownedBy(owner, d.owner_id) && matches(q, d.title, d.contact_name, d.company, d.service, d.quote_number)), [data, owner, q]);

  if (!data || !meta) return <Loading />;

  const { stages } = meta;
  const open = items.filter((d) => d.kind === "open");
  const sum = (l: Deal[]) => l.reduce((a, d) => a + d.amount_mad, 0);
  const month = today().slice(0, 7);
  const won = items.filter((d) => d.kind === "won" && d.closed_at?.startsWith(month));
  const forgotten = open.filter((d) => !d.next_task).length;

  const replace = (d: Deal) => setData((now) => now && { ...now, items: now.items.map((x) => (x.id === d.id ? d : x)) });
  const move = async (d: Deal, stage: Stage, lost_reason?: string) => {
    if (stage.id === d.stage_id) return;
    if (stage.kind === "lost" && lost_reason === undefined) return setLost({ deal: d, stage });
    // Shown at once; the server's answer or the old place follows.
    replace({ ...d, stage_id: stage.id, kind: stage.kind });
    try {
      replace((await api<{ item: Deal }>(`admin/crm/deals/${d.id}`, { method: "PATCH", json: { stage_id: stage.id, lost_reason } })).item);
      if (stage.kind === "won") fb.success("Affaire gagnée, bravo !");
    } catch (e) {
      replace(d);
      fb.error(e);
    }
  };
  const remove = async (d: Deal) => {
    if (!(await fb.confirm({ title: "Supprimer cette affaire ?", text: DELETE_TEXT, confirmLabel: "Supprimer", danger: true }))) return;
    try {
      await api(`admin/crm/deals/${d.id}`, { method: "DELETE" });
      fb.success("Affaire supprimée.");
      void reload();
    } catch (e) {
      fb.error(e);
    }
  };
  const menu = (d: Deal): MenuItem[] => [
    ...stages.filter((s) => s.id !== d.stage_id).map((s) => ({ label: tr("Déplacer vers « {stage} »", { stage: tr(s.name) }), icon: s.kind === "won" ? "check" : s.kind === "lost" ? "x" : "columns", onClick: () => void move(d, s) })),
    { label: "", divider: true },
    { label: "Nouvelle relance", icon: "bell", onClick: () => setFollowup(d) },
    { label: "Modifier", icon: "edit", onClick: () => setForm({ deal: d }) },
    { label: "Supprimer", icon: "trash", danger: true, onClick: () => void remove(d) },
  ];

  const shown = phone && !stages.some((s) => String(s.id) === tab) ? String((stages.find((s) => items.some((d) => d.stage_id === s.id)) ?? stages[0]).id) : tab;
  return (
    <div>
      <PageHeader
        title="Pipeline"
        description="Vos affaires, du premier contact à la signature. Les demandes du site, les réservations et les devis arrivent ici tout seuls."
        actions={
          <>
            {meta.can_edit_stages && (
              <Button icon="settings" onClick={() => setStagesOpen(true)}>
                {tr("Étapes")}
              </Button>
            )}
            <Button variant="primary" icon="plus" onClick={() => setForm({})}>
              {tr("Nouvelle affaire")}
            </Button>
          </>
        }
      />
      <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatTile label="Affaires en cours" value={money0(sum(open))} icon="coins" sub={dealsText(open.length)} />
        <StatTile label="Prévision" value={money0(open.reduce((a, d) => a + (d.amount_mad * d.probability) / 100, 0))} icon="trendUp" sub={tr("Montants selon la probabilité")} />
        <StatTile label="Gagné ce mois-ci" value={money0(sum(won))} icon="check" tone="success" sub={dealsText(won.length)} />
        <StatTile label="Sans relance prévue" value={String(forgotten)} icon="bell" tone={forgotten ? "warning" : "default"} sub={trn(forgotten, "{n} affaire à ne pas oublier", "{n} affaires à ne pas oublier")} />
      </div>
      <Toolbar>
        <SearchInput value={q} onChange={setQ} placeholder={tr("Affaire, contact, société, devis…")} className="w-full sm:w-72" />
        <OwnerSelect meta={meta} me={user?.id} value={owner} onChange={setOwner} className="max-sm:flex-1" />
        {!phone && (
          <Tabs
            className="ms-auto"
            value={view}
            onChange={setView}
            tabs={[
              { id: "board", label: "Colonnes", icon: "columns" },
              { id: "list", label: "Liste", icon: "table" },
            ]}
          />
        )}
      </Toolbar>

      {!data.items.length ? (
        <Empty
          icon="coins"
          title="Aucune affaire pour le moment"
          text="Ajoutez votre première affaire. Les demandes de devis du site apparaîtront aussi ici."
          action={
            <Button variant="primary" icon="plus" onClick={() => setForm({})}>
              {tr("Nouvelle affaire")}
            </Button>
          }
        />
      ) : phone ? (
        <>
          <Tabs className="mb-4" value={shown} onChange={setTab} tabs={stages.map((s) => ({ id: String(s.id), label: s.name, count: items.filter((d) => d.stage_id === s.id).length }))} />
          <PhoneList deals={items.filter((d) => String(d.stage_id) === shown)} menu={menu} onEdit={(deal) => setForm({ deal })} onDeleted={() => void reload()} />
        </>
      ) : view === "list" ? (
        <DealTable deals={items} stages={stages} menu={menu} onDeleted={() => void reload()} />
      ) : (
        <Board stages={stages} deals={items} menu={menu} onMove={move} onAdd={(stage) => setForm({ stage })} />
      )}

      {form && (
        <DealModal
          meta={meta}
          deal={form.deal}
          stage={form.stage}
          onClose={() => setForm(null)}
          onSaved={(d) => {
            setForm(null);
            if (form.deal) void reload();
            else nav(`/admin/crm/deals/${d.id}`);
          }}
        />
      )}
      {lost && (
        <LostModal
          title={lost.deal.title}
          onClose={() => setLost(null)}
          onSave={async (reason) => {
            setLost(null);
            await move(lost.deal, lost.stage, reason);
          }}
        />
      )}
      {followup && (
        <FollowupModal
          meta={meta}
          target={{ deal_id: followup.id }}
          onClose={() => setFollowup(null)}
          onSaved={() => {
            setFollowup(null);
            void reload();
          }}
        />
      )}
      {stagesOpen && (
        <StagesModal
          meta={meta}
          onClose={() => setStagesOpen(false)}
          onSaved={() => {
            setStagesOpen(false);
            void reload();
          }}
        />
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ cards */

export function DealCard({ deal: d, action, className, children, ...rest }: { deal: Deal; action?: ReactNode; className?: string; children?: ReactNode } & Partial<RowProps> & { draggable?: boolean; onDragStart?: (e: DragEvent) => void; onDragEnd?: () => void }) {
  return (
    <div {...rest} className={cn("rounded-xl border border-fg/[0.07] bg-surface p-3.5 shadow-[0_1px_2px_rgba(0,0,0,0.04)]", className)}>
      <div className="flex items-start gap-1">
        <Link to={`/admin/crm/deals/${d.id}`} draggable={false} className="min-w-0 flex-1 break-words text-sm font-semibold leading-snug hover:text-brand-600">
          {d.title}
        </Link>
        {action && <span className="-me-1.5 -mt-1.5">{action}</span>}
      </div>
      {(d.contact_name || d.company) && <p className="mt-1 truncate text-[13px] text-fg/55">{[d.contact_name, d.company].filter(Boolean).join(" · ")}</p>}
      <div className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="font-bold tabular-nums">{d.amount ? dealMoney(d) : <span className="text-[13px] font-normal text-fg/40">{tr("Montant à définir")}</span>}</span>
        {d.quote_number && (
          <span className="inline-flex items-center gap-1 text-xs text-fg/45">
            <Icon name="quote" className="h-3.5 w-3.5" /> <bdi>{d.quote_number}</bdi>
          </span>
        )}
      </div>
      <div className="mt-2.5 flex items-center gap-2">
        <div className="min-w-0 flex-1">
          {d.kind === "open" ? <NextPill task={d.next_task} warn /> : <span className="text-xs text-fg/45">{[dateFr(d.closed_at), d.lost_reason && tr(d.lost_reason)].filter(Boolean).join(" · ")}</span>}
        </div>
        <Owner name={d.owner_name} photo={d.owner_photo} />
      </div>
      {children}
    </div>
  );
}

function Board({ stages, deals, menu, onMove, onAdd }: { stages: Stage[]; deals: Deal[]; menu: (d: Deal) => MenuItem[]; onMove: (d: Deal, s: Stage) => void; onAdd: (stage: number) => void }) {
  const [held, setHeld] = useState<Deal | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const box = useRef<HTMLDivElement>(null);
  /** The board follows a card held near its side. */
  const follow = (e: DragEvent) => {
    const r = box.current?.getBoundingClientRect();
    if (!r || !box.current) return;
    if (e.clientX > r.right - 70) box.current.scrollLeft += 14;
    else if (e.clientX < r.left + 70) box.current.scrollLeft -= 14;
  };
  return (
    <div ref={box} onDragOver={follow} className="flex items-start gap-3 overflow-x-auto pb-4">
      {stages.map((s) => {
        const list = deals.filter((d) => d.stage_id === s.id);
        return (
          <section
            key={s.id}
            aria-label={tr(s.name)}
            onDragOver={(e) => {
              if (!held) return;
              e.preventDefault();
              setOver(s.id);
            }}
            onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setOver(null)}
            onDrop={(e) => {
              e.preventDefault();
              if (held) onMove(held, s);
              setHeld(null);
              setOver(null);
            }}
            className={cn("flex w-[272px] shrink-0 flex-col rounded-2xl border border-transparent bg-fg/[0.035] p-2 transition-colors", held && over === s.id && held.stage_id !== s.id && "border-brand/40 bg-brand/[0.07]")}
          >
            <header className="flex items-center gap-2 px-1.5 py-1.5">
              <span className={cn("h-2 w-2 shrink-0 rounded-full", DOT[s.tone])} />
              <h2 className="min-w-0 flex-1 truncate text-sm font-semibold">{tr(s.name)}</h2>
              <span className="rounded-full bg-fg/[0.07] px-2 text-xs font-semibold tabular-nums text-fg/60">{list.length}</span>
            </header>
            <p className="px-1.5 pb-2 text-xs tabular-nums text-fg/50">{money0(list.reduce((a, d) => a + d.amount_mad, 0))}</p>
            <div className="flex max-h-[calc(100dvh-240px)] min-h-24 flex-col gap-2 overflow-y-auto">
              {list.map((d) => (
                <DealCard
                  key={d.id}
                  deal={d}
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.effectAllowed = "move";
                    e.dataTransfer.setData("text/plain", d.title);
                    setHeld(d);
                  }}
                  onDragEnd={() => {
                    setHeld(null);
                    setOver(null);
                  }}
                  action={<Menu items={menu(d)} />}
                  className={cn("cursor-grab active:cursor-grabbing", held?.id === d.id && "opacity-40")}
                />
              ))}
              {s.kind === "open" && (
                <button type="button" onClick={() => onAdd(s.id)} className="flex items-center justify-center gap-1.5 rounded-xl py-2 text-[13px] font-medium text-fg/45 hover:bg-brand/10 hover:text-fg">
                  <Icon name="plus" className="h-4 w-4" /> {tr("Ajouter")}
                </button>
              )}
            </div>
          </section>
        );
      })}
    </div>
  );
}

function PhoneList({ deals, menu, onEdit, onDeleted }: { deals: Deal[]; menu: (d: Deal) => MenuItem[]; onEdit: (d: Deal) => void; onDeleted: () => void }) {
  const sel = useRowSelect({ rows: deals, path: (d) => `admin/crm/deals/${d.id}`, text: DELETE_TEXT, onDeleted, swipe: TOUCH_APP, edit: onEdit });
  return (
    <>
      {sel.bar}
      {deals.length ? (
        <div className="space-y-2.5">
          {deals.map((d) => (
            <DealCard key={d.id} {...sel.row(d)} deal={d} action={<Menu items={menu(d)} />} />
          ))}
        </div>
      ) : (
        <Empty icon="coins" title="Aucune affaire à cette étape" />
      )}
    </>
  );
}

function DealTable({ deals, stages, menu, onDeleted }: { deals: Deal[]; stages: Stage[]; menu: (d: Deal) => MenuItem[]; onDeleted: () => void }) {
  const order = new Map(stages.map((s) => [s.id, s]));
  const { sorted, by } = useSort(deals, { key: "stage", dir: "asc" }, (d, k) => (k === "amount" ? d.amount_mad : k === "stage" ? (order.get(d.stage_id)?.sort ?? 0) : k === "expected" ? d.expected_on || "9" : k === "next" ? d.next_task?.due_on || "9" : d.title));
  const sel = useRowSelect({ rows: sorted, path: (d) => `admin/crm/deals/${d.id}`, text: DELETE_TEXT, onDeleted });
  if (!deals.length) return <Empty icon="search" title="Aucun résultat" />;
  return (
    <>
      {sel.bar}
      <TableWrap minWidth={900}>
        <thead>
          <tr>
            <Th {...by("title")}>Affaire</Th>
            <Th {...by("stage")}>Étape</Th>
            <Th align="right" {...by("amount")}>
              Montant
            </Th>
            <Th {...by("expected")}>Signature prévue</Th>
            <Th {...by("next")}>Relance</Th>
            <Th>Équipe</Th>
            <Th />
          </tr>
        </thead>
        <tbody>
          {sorted.map((d) => {
            const s = order.get(d.stage_id);
            return (
              <tr key={d.id} {...sel.row(d)} className="hover:bg-fg/[0.015]">
                <Td className="max-w-[320px]">
                  <Link to={`/admin/crm/deals/${d.id}`} className="block truncate font-semibold hover:text-brand-600">
                    {d.title}
                  </Link>
                  <span className="block truncate text-xs text-fg/45">{[d.contact_name, d.company].filter(Boolean).join(" · ")}</span>
                </Td>
                <Td>{s && <Pill tone={s.tone}>{tr(s.name)}</Pill>}</Td>
                <Td align="right" className="font-semibold">
                  {d.amount ? dealMoney(d) : "—"}
                </Td>
                <Td className="tabular-nums text-fg/60">{dateFr(d.expected_on)}</Td>
                <Td>{d.kind === "open" ? <NextPill task={d.next_task} warn /> : "—"}</Td>
                <Td>
                  <Owner name={d.owner_name} photo={d.owner_photo} />
                </Td>
                <Td align="right">
                  <Menu items={menu(d)} />
                </Td>
              </tr>
            );
          })}
        </tbody>
      </TableWrap>
    </>
  );
}
