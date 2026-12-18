/**
 * Tableau de bord — the admin home. Role-aware: each block only loads for the sections the signed-in
 * user can open (billing, analytics, careers, inbox/live chat, content), so a finance user, an HR
 * recruiter and a content writer each get a dashboard that fits their job.
 */
import { useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { api } from "../lib/api";
import { cn } from "../lib/utils";
import { DOC_META, dateFr, docPath, money, money0 } from "./biz/calc";
import type { DocType } from "./biz/types";
import { ChartCard, ColumnChart, Legend, LineChart, SERIES, StatTile, pctChange } from "./charts";
import { useAdmin } from "./context";
import type { Section } from "./roles";
import { Badge, Card, Empty, Icon, PageHeader, formatDate } from "./ui";

type DocSlim = { id: number; type: DocType; number: string; party_name: string; date: string; due_date: string | null; total: number; currency: string; remaining: number; days_overdue: number; effective_status: string };
type Overview = {
  revenue: number;
  revenue_ht: number;
  expenses: number;
  profit: number;
  collected: number;
  unpaid: { count: number; amount: number };
  remaining: number;
  partial_remaining: number;
  overdue: { count: number; amount: number; items: DocSlim[] };
  due_soon: DocSlim[];
  quotes: { count: number; amount: number };
  purchases_due: number;
  expenses_due: number;
  stock: { out: number; critical: number; alerts: { id: number; name: string; ref: string; stock: number; stock_min: number; unit: string }[] };
  series: { month: string; revenue: number; collected: number; expenses: number }[];
  recent: DocSlim[];
};
type Traffic = { visitors30: number; pageviews30: number; prevVisitors30: number; prevPageviews30: number; conversions30: number; conversions?: { contact: number; apply: number; newsletter: number }; daily: { date: string; visitors: number; pageviews: number }[]; realtime?: number };
type Careers = { total: number; new: number; last30: number; open_jobs: number; recent: { id: number; name: string; job_title: string; status: string; rating: number; created_at: string }[] };
type Chat = { open: number; needs_reply: number; today: number; unanswered_7d: number };
type Stats = { projects: number; services: number; clients: number; unread: number; media: number; recent: { id: number; name: string; email: string; message: string; is_read: boolean; created_at: string }[] };
type Activity = { id: number; user_name: string | null; action: string; entity: string; entity_id: number | null; label: string; created_at: string };

/** Load a JSON endpoint once, only when allowed; errors just hide the block. */
function useBlock<T>(path: string, enabled: boolean) {
  const [data, setData] = useState<T | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    api<T>(path)
      .then((d) => live && setData(d))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [path, enabled]);
  return { data, failed, loading: enabled && !data && !failed };
}

export function Dashboard() {
  const { user, can, has } = useAdmin();
  const allow = (s: Section, feature?: string) => can(s) && has(feature);
  const showBiz = allow("biz", "biz");
  const showTraffic = allow("analytics", "analytics");
  const showCareers = allow("careers", "careers");
  const showChat = allow("inbox", "chat");
  const showInbox = can("inbox");
  const showContent = can("content");

  const biz = useBlock<Overview>("admin/biz/overview", showBiz);
  const traffic = useBlock<Traffic>("admin/analytics/summary", showTraffic);
  const careers = useBlock<Careers>("admin/applications/summary", showCareers);
  const chat = useBlock<Chat>("admin/chat/summary", showChat);
  const stats = useBlock<Stats>("admin/stats", true);
  const activity = useBlock<{ items: Activity[] }>("admin/activity", true);

  const hour = new Date().getHours();
  const hello = hour < 12 ? "Bonjour" : hour < 18 ? "Bon après-midi" : "Bonsoir";
  const year = new Date().getFullYear();
  const months = (biz.data?.series || []).map((s) => new Date(`${s.month}-01T12:00:00`).toLocaleDateString("fr-FR", { month: "short" }));

  const quick = [
    showBiz && { label: "Nouvelle facture", to: "/admin/sales/invoices/new", icon: "invoice" },
    showBiz && { label: "Nouveau devis", to: "/admin/sales/quotes/new", icon: "quote" },
    showBiz && { label: "Encaissement", to: "/admin/sales/payments?new=1", icon: "wallet" },
    showBiz && { label: "Dépense", to: "/admin/purchases/expenses?new=1", icon: "receipt" },
    showContent && { label: "Nouveau projet", to: "/admin/projects/new", icon: "projects" },
    can("blog") && { label: "Nouvel article", to: "/admin/posts/new", icon: "texts" },
    showCareers && { label: "Nouvelle offre", to: "/admin/jobs/new", icon: "briefcase" },
    can("media") && { label: "Médias", to: "/admin/media", icon: "upload" },
  ].filter(Boolean) as { label: string; to: string; icon: string }[];

  return (
    <>
      <PageHeader
        title={`${hello}, ${user?.name?.split(" ")[0] || ""}`}
        description={`${new Date().toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" })} — voici l’essentiel de PSIPROD.`}
        actions={
          <a href="/" target="_blank" rel="noreferrer" className="inline-flex h-10 items-center gap-2 rounded-lg border border-fg/10 bg-surface px-4 text-sm font-medium hover:bg-fg/[0.03]">
            <Icon name="external" className="h-4 w-4" /> Voir le site
          </a>
        }
      />

      {quick.length > 0 && (
        <nav aria-label="Actions rapides" className="-mt-2 mb-6 flex gap-2 overflow-x-auto pb-1">
          {quick.map((q) => (
            <Link key={q.to} to={q.to} className="inline-flex h-9 shrink-0 items-center gap-2 rounded-full border border-fg/10 bg-surface px-3.5 text-[13px] font-medium hover:border-fg/25 hover:shadow-sm">
              <Icon name={q.icon} className="h-4 w-4 text-brand-600" />
              {q.label}
            </Link>
          ))}
        </nav>
      )}

      {/* ---------------------------------------------------------------- alerts */}
      <div className="space-y-3 empty:hidden">
        {biz.data && biz.data.overdue.count > 0 && (
          <AlertRow tone="red" icon="alert" to="/admin/sales/payments?tab=open" text={`${biz.data.overdue.count} facture(s) en retard de paiement`} value={money0(biz.data.overdue.amount)} />
        )}
        {chat.data && chat.data.needs_reply > 0 && <AlertRow tone="blue" icon="messages" to="/admin/chat" text={`${chat.data.needs_reply} conversation(s) de live chat attendent une réponse`} />}
        {biz.data && biz.data.stock.out + biz.data.stock.critical > 0 && (
          <AlertRow tone="amber" icon="box" to="/admin/stock?tab=critical" text={`${biz.data.stock.out} article(s) en rupture · ${biz.data.stock.critical} en stock critique`} />
        )}
        {careers.data && careers.data.new > 0 && <AlertRow tone="green" icon="userCheck" to="/admin/applications?status=new" text={`${careers.data.new} nouvelle(s) candidature(s) à examiner`} />}
      </div>

      {/* ---------------------------------------------------------------- billing */}
      {showBiz && (
        <section aria-labelledby="dash-biz" className="mt-6">
          <SectionTitle id="dash-biz" title={`Activité commerciale ${year}`} to="/admin/statistics" link="Statistiques" />
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
            <StatTile label="Revenu total (TTC)" value={biz.data ? money0(biz.data.revenue) : "…"} icon="trendUp" tone="brand" trend={biz.data?.series.map((s) => s.revenue)} sub={biz.data ? `${money0(biz.data.revenue_ht)} HT` : undefined} to="/admin/sales/invoices" />
            <StatTile label="Dépenses" value={biz.data ? money0(biz.data.expenses) : "…"} icon="receipt" sub={biz.data ? `Résultat HT : ${money0(biz.data.profit)}` : undefined} to="/admin/purchases/expenses" />
            <StatTile label="Factures impayées" value={biz.data ? String(biz.data.unpaid.count) : "…"} icon="invoice" tone="warning" sub={biz.data ? money0(biz.data.unpaid.amount) : undefined} to="/admin/sales/payments?tab=open" />
            <StatTile label="Total encaissé" value={biz.data ? money0(biz.data.collected) : "…"} icon="wallet" tone="success" trend={biz.data?.series.map((s) => s.collected)} to="/admin/sales/payments" />
            <StatTile label="Reste à recouvrer" value={biz.data ? money0(biz.data.remaining) : "…"} icon="coins" tone={biz.data && biz.data.overdue.count ? "danger" : "default"} sub={biz.data ? `dont partiel : ${money0(biz.data.partial_remaining)}` : undefined} to="/admin/sales/payments?tab=open" />
          </div>

          <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
            <ChartCard
              title="12 derniers mois"
              description="Facturé (avoirs déduits), encaissé et dépensé — en MAD TTC."
              legend={
                <Legend
                  items={[
                    { name: "Facturé", color: SERIES[0] },
                    { name: "Encaissé", color: SERIES[2] },
                    { name: "Dépenses", color: SERIES[1] },
                  ]}
                />
              }
              table={biz.data ? { head: ["Mois", "Facturé", "Encaissé", "Dépenses"], rows: biz.data.series.map((s, i) => [months[i], money0(s.revenue), money0(s.collected), money0(s.expenses)]) } : undefined}
            >
              {biz.data ? (
                <ColumnChart
                  labels={months}
                  format={money0}
                  series={[
                    { name: "Facturé", values: biz.data.series.map((s) => s.revenue), color: SERIES[0] },
                    { name: "Encaissé", values: biz.data.series.map((s) => s.collected), color: SERIES[2] },
                    { name: "Dépenses", values: biz.data.series.map((s) => s.expenses), color: SERIES[1] },
                  ]}
                />
              ) : (
                <div className="h-[260px] animate-pulse rounded-xl bg-fg/[0.04]" />
              )}
            </ChartCard>
            <div className="grid content-start gap-6">
              <DocListCard title="Factures en retard" empty="Aucune facture en retard. 👌" items={biz.data?.overdue.items} loading={biz.loading} to="/admin/sales/payments?tab=open" overdue />
              <DocListCard title="Échéances à venir (15 j)" empty="Rien à encaisser dans les 15 prochains jours." items={biz.data?.due_soon} loading={biz.loading} to="/admin/sales/payments?tab=open" />
            </div>
          </div>

          <div className="mt-6 grid gap-4 sm:grid-cols-3">
            <MiniStat icon="quote" label="Devis en attente" value={biz.data ? String(biz.data.quotes.count) : "…"} sub={biz.data ? money0(biz.data.quotes.amount) : ""} to="/admin/sales/quotes?tab=open" />
            <MiniStat icon="cart" label="Fournisseurs à payer" value={biz.data ? money0(biz.data.purchases_due) : "…"} sub="Bons de commande ouverts" to="/admin/purchases/suppliers?tab=credit" />
            <MiniStat icon="receipt" label="Dépenses à payer" value={biz.data ? money0(biz.data.expenses_due) : "…"} sub="Charges non soldées" to="/admin/purchases/expenses" />
          </div>
        </section>
      )}

      {/* ---------------------------------------------------------------- website + people */}
      {(showTraffic || showCareers || showChat) && (
        <section aria-labelledby="dash-web" className="mt-8">
          <SectionTitle id="dash-web" title="Site web & candidats" />
          <div className="grid gap-6 xl:grid-cols-3">
            {showTraffic && (
              <ChartCard
                title="Visiteurs (30 jours)"
                description="Statistiques du site, sans cookies."
                actions={
                  <Link to="/admin/analytics" className="text-sm font-medium text-brand-600 hover:underline">
                    Analytics
                  </Link>
                }
                table={traffic.data ? { head: ["Jour", "Visiteurs", "Pages vues"], rows: traffic.data.daily.map((d) => [dateFr(d.date), d.visitors, d.pageviews]) } : undefined}
                className="xl:col-span-2"
              >
                {traffic.failed ? (
                  <Empty icon="chart" title="Analytics indisponibles" />
                ) : !traffic.data ? (
                  <div className="h-[220px] animate-pulse rounded-xl bg-fg/[0.04]" />
                ) : (
                  <>
                    <dl className="mb-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
                      <Kv label="Visiteurs" value={traffic.data.visitors30.toLocaleString("fr-FR")} delta={pctChange(traffic.data.visitors30, traffic.data.prevVisitors30)} />
                      <Kv label="Pages vues" value={traffic.data.pageviews30.toLocaleString("fr-FR")} delta={pctChange(traffic.data.pageviews30, traffic.data.prevPageviews30)} />
                      <Kv label="Conversions" value={String(traffic.data.conversions30)} sub={traffic.data.conversions ? `${traffic.data.conversions.contact} contact · ${traffic.data.conversions.apply} candid. · ${traffic.data.conversions.newsletter} news.` : undefined} />
                      <Kv label="En ce moment" value={String(traffic.data.realtime ?? 0)} sub="visiteurs actifs" live />
                    </dl>
                    <LineChart labels={traffic.data.daily.map((d) => dateFr(d.date).slice(0, 5))} tooltipLabels={traffic.data.daily.map((d) => dateFr(d.date))} height={200} series={[{ name: "Visiteurs", values: traffic.data.daily.map((d) => d.visitors), color: SERIES[0] }]} />
                  </>
                )}
              </ChartCard>
            )}
            <div className="grid content-start gap-6">
              {showChat && (
                <Card title="Live chat" actions={<CardLink to="/admin/chat">Ouvrir</CardLink>}>
                  {chat.data ? (
                    <dl className="grid grid-cols-2 gap-3">
                      <Kv label="À répondre" value={String(chat.data.needs_reply)} accent={chat.data.needs_reply > 0} />
                      <Kv label="Ouvertes" value={String(chat.data.open)} />
                      <Kv label="Aujourd’hui" value={String(chat.data.today)} />
                      <Kv label="Sans réponse FAQ (7 j)" value={String(chat.data.unanswered_7d)} sub={chat.data.unanswered_7d ? "→ enrichir la FAQ" : undefined} />
                    </dl>
                  ) : (
                    <p className="text-sm text-fg/45">{chat.failed ? "Indisponible." : "Chargement…"}</p>
                  )}
                </Card>
              )}
              {showCareers && (
                <Card title="Recrutement" actions={<CardLink to="/admin/applications">Candidatures</CardLink>} padded={false}>
                  {careers.data ? (
                    <>
                      <dl className="grid grid-cols-3 gap-3 px-5 pb-3 pt-1">
                        <Kv label="Nouvelles" value={String(careers.data.new)} accent={careers.data.new > 0} />
                        <Kv label="30 jours" value={String(careers.data.last30)} />
                        <Kv label="Offres actives" value={String(careers.data.open_jobs)} />
                      </dl>
                      <ul className="border-t border-fg/[0.06]">
                        {careers.data.recent.slice(0, 4).map((a) => (
                          <li key={a.id}>
                            <Link to={`/admin/applications?id=${a.id}`} className="flex items-center gap-3 px-5 py-2.5 hover:bg-fg/[0.02]">
                              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-fg/[0.06] text-xs font-semibold uppercase">{a.name.slice(0, 1)}</span>
                              <span className="min-w-0 flex-1">
                                <span className="block truncate text-sm font-medium">{a.name}</span>
                                <span className="block truncate text-xs text-fg/45">{a.job_title || "Candidature spontanée"}</span>
                              </span>
                              {a.status === "new" && <Badge tone="red">New</Badge>}
                            </Link>
                          </li>
                        ))}
                        {!careers.data.recent.length && <li className="px-5 py-4 text-sm text-fg/45">Aucune candidature pour l’instant.</li>}
                      </ul>
                    </>
                  ) : (
                    <p className="px-5 pb-5 text-sm text-fg/45">{careers.failed ? "Indisponible." : "Chargement…"}</p>
                  )}
                </Card>
              )}
            </div>
          </div>
        </section>
      )}

      {/* ---------------------------------------------------------------- inbox, content, activity */}
      <section aria-labelledby="dash-more" className="mt-8">
        <SectionTitle id="dash-more" title={showInbox ? "Messages & activité" : "Activité"} />
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_400px]">
          <div className="grid content-start gap-6">
            {showContent && (
              <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                <MiniStat icon="projects" label="Projets" value={stats.data ? String(stats.data.projects) : "…"} to="/admin/projects" />
                <MiniStat icon="services" label="Services" value={stats.data ? String(stats.data.services) : "…"} to="/admin/services" />
                <MiniStat icon="clients" label="Logos clients" value={stats.data ? String(stats.data.clients) : "…"} to="/admin/clients" />
                <MiniStat icon="media" label="Médias" value={stats.data ? String(stats.data.media) : "…"} to="/admin/media" />
              </div>
            )}
            {showInbox && (
              <Card title="Derniers messages" actions={<CardLink to="/admin/messages">Boîte de réception</CardLink>} padded={false}>
                {!stats.data ? (
                  <p className="px-5 pb-5 text-sm text-fg/45">Chargement…</p>
                ) : stats.data.recent.length === 0 ? (
                  <div className="p-6">
                    <Empty icon="messages" title="Aucun message" text="Les messages du formulaire de contact apparaîtront ici." />
                  </div>
                ) : (
                  <ul>
                    {stats.data.recent.map((m) => (
                      <li key={m.id} className="border-b border-fg/[0.06] last:border-0">
                        <Link to={`/admin/messages?id=${m.id}`} className="flex items-start gap-4 px-5 py-3.5 hover:bg-fg/[0.02]">
                          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-ink text-sm font-semibold uppercase text-white">{m.name.slice(0, 1)}</span>
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center gap-2">
                              <span className={cn("truncate", !m.is_read && "font-semibold")}>{m.name}</span>
                              {!m.is_read && <Badge tone="red">New</Badge>}
                              <span className="ms-auto shrink-0 text-xs text-fg/40">{formatDate(m.created_at)}</span>
                            </span>
                            <span className="mt-0.5 block truncate text-sm text-fg/50">{m.message}</span>
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            )}
            {showBiz && biz.data && biz.data.recent.length > 0 && (
              <Card title="Derniers documents" actions={<CardLink to="/admin/sales/invoices">Factures</CardLink>} padded={false}>
                <ul>
                  {biz.data.recent.slice(0, 6).map((d) => (
                    <li key={d.id} className="border-b border-fg/[0.06] last:border-0">
                      <Link to={docPath(d)} className="flex items-center gap-3 px-5 py-3 hover:bg-fg/[0.02]">
                        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-fg/[0.05] text-fg/60">
                          <Icon name={DOC_META[d.type].icon} className="h-4 w-4" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium">
                            {d.number} <span className="font-normal text-fg/45">· {d.party_name}</span>
                          </span>
                          <span className="block text-xs text-fg/45">
                            {DOC_META[d.type].label} · {dateFr(d.date)}
                          </span>
                        </span>
                        <span className="shrink-0 text-sm font-semibold tabular-nums">{money(d.total, d.currency)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </Card>
            )}
          </div>
          <Card title="Activité récente" description="Qui a fait quoi, et quand." padded={false}>
            {!activity.data ? (
              <p className="px-5 pb-5 text-sm text-fg/45">{activity.failed ? "Indisponible." : "Chargement…"}</p>
            ) : activity.data.items.length === 0 ? (
              <div className="p-6">
                <Empty icon="activity" title="Aucune activité" text="Les créations, paiements et changements de statut s’afficheront ici." />
              </div>
            ) : (
              <ol className="relative px-5 pb-4">
                {activity.data.items.slice(0, 14).map((a) => {
                  const to = activityLink(a);
                  const body = (
                    <>
                      <span className="absolute left-0 top-3 grid h-7 w-7 place-items-center rounded-full bg-surface ring-1 ring-fg/10">
                        <Icon name={ACTION_ICON[a.action] || "activity"} className="h-3.5 w-3.5 text-fg/55" />
                      </span>
                      <span className="block text-sm">
                        <span className="font-medium">{a.user_name || "Site web"}</span> <span className="text-fg/55">{ACTION_LABEL[a.action] || a.action}</span> <span className="font-medium">{ENTITY_LABEL[a.entity] ?? a.entity}</span>
                      </span>
                      <span className="block truncate text-[13px] text-fg/60">{a.label}</span>
                      <span className="block text-[11px] text-fg/40">{formatDate(a.created_at)}</span>
                    </>
                  );
                  return (
                    <li key={a.id} className="relative border-l border-fg/[0.08] pl-0 last:border-transparent">
                      {to ? (
                        <Link to={to} className="relative -ml-px block rounded-lg py-2.5 pl-10 pr-2 hover:bg-fg/[0.02]">
                          {body}
                        </Link>
                      ) : (
                        <div className="relative -ml-px py-2.5 pl-10 pr-2">{body}</div>
                      )}
                    </li>
                  );
                })}
              </ol>
            )}
          </Card>
        </div>
      </section>
    </>
  );
}

/* ------------------------------------------------------------------ bits */

const ACTION_LABEL: Record<string, string> = { created: "a créé", updated: "a modifié", deleted: "a supprimé", paid: "a enregistré un paiement", converted: "a converti", sent: "a envoyé", shared: "a partagé", status: "a changé le statut de", role: "a changé le rôle de" };
const ACTION_ICON: Record<string, string> = { created: "plus", updated: "edit", deleted: "trash", paid: "wallet", converted: "convert", sent: "mail", shared: "share", status: "check", role: "shield" };
const ENTITY_LABEL: Record<string, string> = {
  invoice: "une facture",
  quote: "un devis",
  credit: "un avoir",
  delivery: "un bon de livraison",
  purchase: "un bon de commande",
  payment: "",
  expense: "une dépense",
  client: "un client",
  supplier: "un fournisseur",
  item: "un article",
  stock: "le stock",
  staff: "un membre du personnel",
  job: "une offre d’emploi",
  application: "une candidature",
  biz_settings: "les paramètres",
  user: "un utilisateur",
};

function activityLink(a: Activity): string | null {
  if (a.entity in DOC_META && a.entity_id && a.action !== "deleted") return docPath({ type: a.entity as DocType, id: a.entity_id });
  if (a.action === "deleted") return null;
  switch (a.entity) {
    case "payment":
      return "/admin/sales/payments";
    case "client":
      return a.entity_id ? `/admin/sales/clients/${a.entity_id}` : null;
    case "supplier":
      return a.entity_id ? `/admin/purchases/suppliers/${a.entity_id}` : null;
    case "item":
      return "/admin/catalog";
    case "stock":
      return "/admin/stock";
    case "expense":
      return "/admin/purchases/expenses";
    case "staff":
      return "/admin/staff";
    case "application":
      return a.entity_id ? `/admin/applications?id=${a.entity_id}` : "/admin/applications";
    case "biz_settings":
      return "/admin/business-settings";
    case "user":
      return "/admin/users";
    default:
      return null;
  }
}

function SectionTitle({ id, title, to, link }: { id: string; title: string; to?: string; link?: string }) {
  return (
    <div className="mb-4 flex items-end justify-between gap-3">
      <h2 id={id} className="text-[13px] font-semibold uppercase tracking-[0.08em] text-fg/45">
        {title}
      </h2>
      {to && (
        <Link to={to} className="inline-flex items-center gap-1 text-sm font-medium text-brand-600 hover:underline">
          {link} <Icon name="chevronRight" className="h-4 w-4" />
        </Link>
      )}
    </div>
  );
}

function CardLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link to={to} className="text-sm font-medium text-brand-600 hover:underline">
      {children}
    </Link>
  );
}

function AlertRow({ tone, icon, text, value, to }: { tone: "red" | "amber" | "blue" | "green"; icon: string; text: string; value?: string; to: string }) {
  const tones = {
    red: "border-brand/25 bg-brand/[0.06] text-brand-700 dark:text-brand-300",
    amber: "border-amber-500/25 bg-amber-500/[0.08] text-amber-800 dark:text-amber-300",
    blue: "border-sky-500/25 bg-sky-500/[0.07] text-sky-800 dark:text-sky-300",
    green: "border-emerald-500/25 bg-emerald-500/[0.07] text-emerald-800 dark:text-emerald-300",
  };
  return (
    <Link to={to} className={cn("flex items-center gap-3 rounded-xl border px-4 py-3 text-sm transition-shadow hover:shadow-sm", tones[tone])}>
      <Icon name={icon} className="h-[18px] w-[18px] shrink-0" />
      <span className="flex-1 font-medium">{text}</span>
      {value && <span className="font-bold tabular-nums">{value}</span>}
      <Icon name="chevronRight" className="h-4 w-4 opacity-60" />
    </Link>
  );
}

function MiniStat({ icon, label, value, sub, to }: { icon: string; label: string; value: string; sub?: string; to: string }) {
  return (
    <Link to={to} className="flex items-center gap-3 rounded-2xl border border-fg/[0.07] bg-surface p-4 transition-shadow hover:shadow-md">
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-fg/[0.05] text-fg/60">
        <Icon name={icon} />
      </span>
      <span className="min-w-0">
        <span className="block truncate text-lg font-bold tabular-nums">{value}</span>
        <span className="block truncate text-xs text-fg/50">
          {label}
          {sub ? ` · ${sub}` : ""}
        </span>
      </span>
    </Link>
  );
}

function Kv({ label, value, sub, delta, accent, live }: { label: string; value: string; sub?: string; delta?: number | null; accent?: boolean; live?: boolean }) {
  return (
    <div>
      <dt className="flex items-center gap-1.5 text-xs text-fg/50">
        {live && <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />}
        {label}
      </dt>
      <dd className={cn("mt-1 text-xl font-bold tabular-nums", accent && "text-brand-600")}>
        {value}
        {delta != null && Number.isFinite(delta) && (
          <span className={cn("ml-1.5 text-xs font-semibold", delta >= 0 ? "text-emerald-700 dark:text-emerald-400" : "text-brand-600")}>
            {delta > 0 ? "+" : ""}
            {Math.round(delta)}%
          </span>
        )}
      </dd>
      {sub && <dd className="truncate text-[11px] text-fg/45">{sub}</dd>}
    </div>
  );
}

function DocListCard({ title, items, loading, empty, to, overdue }: { title: string; items?: DocSlim[]; loading: boolean; empty: string; to: string; overdue?: boolean }) {
  return (
    <Card title={title} actions={<CardLink to={to}>Tout voir</CardLink>} padded={false}>
      {loading || !items ? (
        <p className="px-5 pb-5 text-sm text-fg/45">Chargement…</p>
      ) : !items.length ? (
        <p className="px-5 pb-5 text-sm text-fg/45">{empty}</p>
      ) : (
        <ul>
          {items.slice(0, 5).map((d) => (
            <li key={d.id} className="border-t border-fg/[0.06]">
              <Link to={docPath(d)} className="flex items-center gap-3 px-5 py-2.5 hover:bg-fg/[0.02]">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{d.party_name}</span>
                  <span className="block text-xs text-fg/45">
                    {d.number} · {overdue ? <span className="font-medium text-brand-600">+{d.days_overdue} j</span> : `éch. ${dateFr(d.due_date)}`}
                  </span>
                </span>
                <span className="shrink-0 text-sm font-semibold tabular-nums">{money(d.remaining, d.currency)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

