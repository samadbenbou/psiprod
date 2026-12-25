/** Social networks: the posts, the month at a glance, the results and the connected accounts. */
import { useEffect, useMemo, useRef, useState, type FormEvent, type MouseEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { socialLabel } from "../../components/Icons";
import { ApiError, api } from "../../lib/api";
import { isNative, opensOutside } from "../../lib/app-mode";
import { cn, menuLine } from "../../lib/utils";
import { Alert, Tabs, Toolbar } from "../biz/components";
import { useAdmin } from "../context";
import { tr, trn, uiLocale } from "../i18n";
import { MediaThumb } from "../media";
import { useRowSelect } from "../select";
import { Button, Card, Empty, Icon, IconButton, Input, Loading, Modal, PageHeader, SearchInput, Select, formatDate, useFeedback, useLoad } from "../ui";
import { draftSaved } from "./autosave";
import { CHOOSE_TEXT, CHOOSE_TITLE, ChooseAccounts, keepAccounts } from "./ChooseAccounts";
import { ClientSwitch, clientName, useClient } from "./clients";
import { DirectApp } from "./DirectApp";
import { AccountPicture, CONNECTING, NetworkIcon, PostStatusPill, compact, dateOf, isVideo, whenText, type Account, type ClientId, type Overview, type Provider, type SocialPost, type Target, wayOf } from "./shared";

type Tab = "posts" | "calendar" | "results" | "accounts";
const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: "posts", label: "Publications", icon: "texts" },
  { id: "calendar", label: "Calendrier", icon: "calendar" },
  { id: "results", label: "Résultats", icon: "bars" },
  { id: "accounts", label: "Comptes", icon: "users" },
];

export default function SocialPage() {
  const [sp, setSp] = useSearchParams();
  const wanted = sp.get("tab");
  const tab = TABS.some((t) => t.id === wanted) ? (wanted as Tab) : "posts";
  const { data: all, loading, reload } = useLoad<Overview>("admin/social");
  const [client, setClient] = useClient(all?.clients);
  // One client at a time: accounts, posts and numbers of the others stay out of sight.
  const data = useMemo(() => all && { ...all, accounts: all.accounts.filter((a) => a.client_id === client), posts: all.posts.filter((p) => p.client_id === client) }, [all, client]);
  // The draft of the page that was just left may still be on its way.
  useEffect(() => {
    let here = true;
    void draftSaved().then(() => {
      if (here) void reload();
    });
    return () => {
      here = false;
    };
  }, [reload]);
  // What is leaving now changes by itself.
  const busy = !!all?.posts.some((p) => p.status === "publishing" || (p.status === "scheduled" && (p.scheduled_at ?? 0) < Date.now()));
  useEffect(() => {
    if (!busy) return;
    const t = window.setInterval(() => void reload(), 6000);
    return () => window.clearInterval(t);
  }, [busy, reload]);

  const lost = all?.accounts.filter((a) => a.status === "reconnect") ?? [];
  return (
    <>
      <PageHeader
        title="Réseaux sociaux"
        description="Écrivez une fois, publiez sur tous vos comptes, maintenant ou à l’heure choisie."
        actions={
          <Link to="/admin/social/new" className="inline-flex h-10 items-center gap-2 rounded-lg bg-brand px-4 text-sm font-medium text-white hover:bg-brand-600">
            <Icon name="plus" className="h-[18px] w-[18px]" /> {tr("Nouvelle publication")}
          </Link>
        }
      />
      {all && <ClientSwitch clients={all.clients} value={client} onChange={setClient} edit={all.connect} reload={reload} className="mb-4" />}
      <Tabs tabs={TABS} value={tab} onChange={(t) => setSp(t === "posts" ? {} : { tab: t }, { replace: true })} className="mb-6" />
      {tab !== "accounts" && lost.length > 0 && (
        <Alert tone="amber" title={tr("À reconnecter : {names}", { names: lost.map((a) => `${a.name} (${socialLabel(a.network)}${a.client_id === client ? "" : `, ${clientName(all!.clients, a.client_id)}`})`).join(", ") })}>
          {data?.connect ? "Ouvrez l’onglet Comptes." : "Demandez au directeur marketing ou à un administrateur."}
        </Alert>
      )}
      {!data ? loading && <Loading /> : tab === "posts" ? <Posts data={data} reload={reload} /> : tab === "calendar" ? <Month posts={data.posts} /> : tab === "results" ? <Results data={data} reload={reload} /> : <Accounts key={client ?? 0} data={data} client={client} reload={reload} />}
    </>
  );
}

/* ============================================================== posts */

const FILTERS: Record<string, { label: string; has: (p: SocialPost) => boolean }> = {
  all: { label: "Toutes", has: () => true },
  scheduled: { label: "Programmées", has: (p) => p.status === "scheduled" || p.status === "publishing" },
  out: { label: "Publiées", has: (p) => p.status === "done" || p.status === "partial" },
  draft: { label: "Brouillons", has: (p) => p.status === "draft" },
  failed: { label: "À vérifier", has: (p) => p.status === "failed" || p.status === "partial" },
};

function Posts({ data, reload }: { data: Overview; reload: () => Promise<void> }) {
  const navigate = useNavigate();
  const [filter, setFilter] = useState("all");
  const [q, setQ] = useState("");
  const drafts = data.posts.filter(FILTERS.draft.has).length;
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return data.posts.filter((p) => FILTERS[filter].has(p) && (!s || `${p.title} ${p.body} ${p.author_name}`.toLowerCase().includes(s)));
  }, [data, filter, q]);
  const sel = useRowSelect({ rows: list, path: (p) => `admin/social/posts/${p.id}`, text: "Ce qui est déjà publié reste sur les réseaux : supprimez-le là-bas aussi.", canPick: (p) => p.status !== "publishing", onDeleted: () => void reload(), swipe: true });
  return (
    <>
      {sel.bar}
      <Toolbar>
        <SearchInput value={q} onChange={setQ} className="flex-1" />
        <Select value={filter} onChange={(e) => setFilter(e.target.value)} className="w-auto" aria-label={tr("Statut")}>
          {Object.entries(FILTERS).map(([k, f]) => (
            <option key={k} value={k}>
              {tr(f.label)}
            </option>
          ))}
        </Select>
      </Toolbar>
      {filter === "all" && drafts > 0 && (
        <button type="button" onClick={() => setFilter("draft")} className="mb-4 flex w-full items-center gap-3 rounded-2xl border border-fg/[0.07] bg-surface px-4 py-3 text-start text-sm font-medium hover:border-brand/40">
          <Icon name="edit" className="h-[18px] w-[18px] text-brand" />
          <span className="flex-1">{trn(drafts, "{n} brouillon à terminer", "{n} brouillons à terminer")}</span>
          <Icon name="chevronRight" className="h-4 w-4 text-fg/40 rtl:rotate-180" />
        </button>
      )}
      {!list.length ? (
        <Empty icon="share" title={data.posts.length ? "Rien ici pour le moment" : "Aucune publication"} text={data.accounts.length ? undefined : "Commencez par connecter vos comptes dans l’onglet Comptes. Vous pouvez déjà préparer des brouillons."} />
      ) : (
        <ul className="overflow-hidden rounded-2xl border border-fg/[0.07] bg-surface">
          {list.map((p) => (
            <li key={p.id} {...sel.row(p)} className="border-b border-fg/[0.05] last:border-b-0">
              <button type="button" onClick={() => navigate(`/admin/social/${p.id}`)} className="flex w-full items-center gap-3.5 px-4 py-3 text-start hover:bg-brand/[0.06]">
                <Thumb post={p} className="h-14 w-14 rounded-xl" />
                <span className="min-w-0 flex-1">
                  <span className="line-clamp-2 text-sm font-medium">
                    <bdi>{p.title || p.body || tr("Sans texte")}</bdi>
                  </span>
                  <span className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-fg/50">
                    <Networks targets={p.targets} />
                    <span>{dateOf(p) ? whenText(dateOf(p)!) : p.author_name}</span>
                    <PostStatusPill post={p} />
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

const Thumb = ({ post, className }: { post: SocialPost; className: string }) =>
  post.media[0] ? (
    <span className={cn("relative shrink-0 overflow-hidden", className)}>
      <MediaThumb path={post.media[0].path} mime={post.media[0].mime} className="h-full w-full" />
      {isVideo(post.media[0]) && <Icon name="video" className="absolute bottom-1 end-1 h-4 w-4 text-white drop-shadow" />}
    </span>
  ) : (
    <span className={cn("grid shrink-0 place-items-center bg-fg/[0.05] text-fg/35", className)}>
      <Icon name="texts" className="h-5 w-5" />
    </span>
  );

const Networks = ({ targets }: { targets: Target[] }) =>
  targets.length ? (
    <span className="flex gap-1">
      {[...new Set(targets.map((t) => t.network))].map((n) => (
        <NetworkIcon key={n} network={n} className="h-5 w-5" />
      ))}
    </span>
  ) : null;

/* ============================================================== calendar */

const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

/** Computers: the month as a grid. Phones: the same days one under the other, without the empty ones. */
function Month({ posts }: { posts: SocialPost[] }) {
  const navigate = useNavigate();
  const [month, setMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const byDay = useMemo(() => {
    const map = new Map<string, SocialPost[]>();
    for (const p of [...posts].sort((a, b) => (dateOf(a) ?? 0) - (dateOf(b) ?? 0))) {
      const at = dateOf(p);
      if (!at || p.status === "draft") continue;
      const k = dayKey(new Date(at));
      map.set(k, [...(map.get(k) ?? []), p]);
    }
    return map;
  }, [posts]);
  const first = new Date(month);
  first.setDate(1 - ((month.getDay() + 6) % 7)); // weeks start on Monday
  const last = new Date(month.getFullYear(), month.getMonth() + 1, 0);
  const cells = Math.ceil((((month.getDay() + 6) % 7) + last.getDate()) / 7) * 7;
  const days = Array.from({ length: cells }, (_, i) => new Date(first.getFullYear(), first.getMonth(), first.getDate() + i));
  const today = dayKey(new Date());
  const move = (n: number) => setMonth((m) => new Date(m.getFullYear(), m.getMonth() + n, 1));
  const hour = (p: SocialPost) => new Date(dateOf(p)!).toLocaleTimeString(uiLocale(), { hour: "2-digit", minute: "2-digit" });
  const filled = days.filter((d) => d.getMonth() === month.getMonth() && byDay.has(dayKey(d)));
  return (
    <Card padded={false}>
      <div className="flex items-center gap-1 px-4 py-3">
        <h2 className="flex-1 font-semibold first-letter:uppercase">{month.toLocaleDateString(uiLocale(), { month: "long", year: "numeric" })}</h2>
        <IconButton icon="back" label="Mois précédent" onClick={() => move(-1)} className="rtl:rotate-180" />
        <IconButton icon="back" label="Mois suivant" onClick={() => move(1)} className="rotate-180 rtl:rotate-0" />
      </div>
      <div className="hidden grid-cols-7 border-t border-fg/[0.07] text-xs md:grid">
        {days.slice(0, 7).map((d) => (
          <div key={d.getDay()} className="border-b border-fg/[0.07] px-2 py-2 font-medium text-fg/45">
            {d.toLocaleDateString(uiLocale(), { weekday: "short" })}
          </div>
        ))}
        {days.map((d) => (
          <div key={dayKey(d)} className={cn("min-h-28 min-w-0 space-y-1 border-b border-e border-fg/[0.05] p-1.5", d.getMonth() !== month.getMonth() && "bg-fg/[0.02] text-fg/35")}>
            <span className={cn("grid h-6 w-6 place-items-center rounded-full tabular-nums", dayKey(d) === today && "bg-brand font-semibold text-white")}>{d.getDate()}</span>
            {(byDay.get(dayKey(d)) ?? []).map((p) => (
              <button key={p.id} type="button" onClick={() => navigate(`/admin/social/${p.id}`)} title={p.title || p.body} className="flex w-full min-w-0 items-center gap-1.5 rounded-md bg-fg/[0.05] px-1.5 py-1 text-start hover:bg-brand/10">
                {p.targets[0] && <NetworkIcon network={p.targets[0].network} className="h-4 w-4" />}
                <span className="shrink-0 tabular-nums text-fg/55">{hour(p)}</span>
                <span className="truncate">
                  <bdi>{p.title || p.body}</bdi>
                </span>
              </button>
            ))}
          </div>
        ))}
      </div>
      <div className="border-t border-fg/[0.07] md:hidden">
        {!filled.length && <p className="px-4 py-10 text-center text-sm text-fg/50">{tr("Rien de prévu ce mois-ci.")}</p>}
        {filled.map((d) => (
          <section key={dayKey(d)} className="border-b border-fg/[0.05] px-4 py-3 last:border-b-0">
            <h3 className="mb-1 text-xs font-semibold text-fg/50 first-letter:uppercase">{d.toLocaleDateString(uiLocale(), { weekday: "long", day: "numeric", month: "long" })}</h3>
            {byDay.get(dayKey(d))!.map((p) => (
              <button key={p.id} type="button" onClick={() => navigate(`/admin/social/${p.id}`)} className="flex w-full items-center gap-3 py-2 text-start text-sm">
                <span className="tabular-nums text-fg/55">{hour(p)}</span>
                <span className="min-w-0 flex-1 truncate">
                  <bdi>{p.title || p.body || tr("Sans texte")}</bdi>
                </span>
                <Networks targets={p.targets} />
              </button>
            ))}
          </section>
        ))}
      </div>
    </Card>
  );
}

/* ============================================================== results */

const COUNTS = [
  ["views", "Vues", "eye"],
  ["likes", "J’aime", "star"],
  ["comments", "Commentaires", "chat"],
  ["shares", "Partages", "share"],
] as const;

function Results({ data, reload }: { data: Overview; reload: () => Promise<void> }) {
  const [reading, setReading] = useState(true);
  useEffect(() => {
    // The numbers kept here show at once; the networks are asked again when these are more than an hour old.
    let alive = true;
    api("admin/social/results")
      .then(() => (alive ? reload() : undefined))
      .catch(() => {})
      .finally(() => alive && setReading(false));
    return () => {
      alive = false;
    };
  }, [reload]);

  const out = data.posts.flatMap((p) => p.targets.filter((t) => t.status === "published").map((t) => ({ post: p, t })));
  const sum = (list: Target[], k: (typeof COUNTS)[number][0]) => (list.some((t) => t[k] !== null) ? list.reduce((n, t) => n + (t[k] ?? 0), 0) : null);
  return (
    <div className="space-y-6">
      <p className="flex min-h-5 items-center gap-2 text-xs text-fg/50">
        {reading && <Icon name="refresh" className="h-3.5 w-3.5 animate-spin" />}
        {tr(reading ? "Lecture des chiffres sur les réseaux…" : !data.accounts.some((a) => a.direct) ? "Publications faites depuis PSIPROD. Les premiers chiffres arrivent quelques heures après la publication." : "Publications faites depuis PSIPROD. Connectés directement, LinkedIn et TikTok ne donnent pas ces chiffres.")}
      </p>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {data.accounts.map((a) => {
          const mine = out.filter((x) => x.t.account_id === a.id).map((x) => x.t);
          return (
            <Card key={a.id}>
              <div className="flex items-center gap-3">
                <AccountPicture account={a} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold"><bdi>{a.name}</bdi></p>
                  <p className="text-xs text-fg/50">{a.followers === null ? socialLabel(a.network) : tr("{n} abonnés", { n: compact(a.followers) })}</p>
                </div>
                <p className="text-end text-xs text-fg/50">
                  <span className="block text-lg font-bold leading-tight text-fg">{mine.length}</span>
                  {tr("publications")}
                </p>
              </div>
              <dl className="mt-4 grid grid-cols-4 gap-2 text-center">
                {COUNTS.map(([k, label]) => (
                  <div key={k} className="min-w-0">
                    <dd className="font-semibold tabular-nums">{compact(sum(mine, k))}</dd>
                    <dt className="truncate text-[11px] text-fg/50">{tr(label)}</dt>
                  </div>
                ))}
              </dl>
            </Card>
          );
        })}
      </div>
      {!out.length ? (
        <Empty icon="bars" title="Pas encore de résultats" text="Les vues, j’aime et commentaires de vos publications s’afficheront ici." />
      ) : (
        <Card title="Par publication" padded={false}>
          <ul>
            {[...out].sort((x, y) => (dateOf(y.post) ?? 0) - (dateOf(x.post) ?? 0)).map(({ post, t }) => (
              <li key={t.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-fg/[0.05] px-5 py-3 last:border-b-0">
                <NetworkIcon network={t.network} />
                <Link to={`/admin/social/${post.id}`} className="min-w-0 flex-1 basis-48 hover:text-brand">
                  <span className="block truncate text-sm font-medium">
                    <bdi>{post.title || post.body || tr("Sans texte")}</bdi>
                  </span>
                  <span className="block truncate text-xs text-fg/50">
                    {whenText(dateOf(post)!)} · {t.name}
                  </span>
                </Link>
                <span className="flex gap-4 text-xs text-fg/60">
                  {COUNTS.map(([k, label, icon]) => (
                    <span key={k} className="inline-flex items-center gap-1 tabular-nums" title={tr(label)}>
                      <Icon name={icon} className="h-3.5 w-3.5" /> {compact(t[k])}
                    </span>
                  ))}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}

/* ============================================================== accounts */

const CONNECT: Record<string, { label: string; text: string }> = {
  facebook: { label: "Facebook", text: "Vos pages. Connectez-vous avec le compte qui les gère." },
  instagram: { label: "Instagram", text: "Le compte doit être professionnel : c’est gratuit, dans les réglages d’Instagram." },
  youtube: { label: "YouTube", text: "Votre chaîne. Connectez-vous avec son compte Google." },
  linkedin: { label: "LinkedIn", text: "La page de l’entreprise ou votre profil, au choix." },
  tiktok: { label: "TikTok", text: "Votre compte : les vidéos et photos y sont publiées directement." },
};
/** Networks connected with an app of PSIPROD's own (docs/VERCEL-SETUP.md). */
const CONNECT_OWN: typeof CONNECT = {
  meta: { label: "Facebook et Instagram", text: "Vos pages Facebook et les comptes Instagram professionnels liés à ces pages." },
  youtube: CONNECT.youtube,
  linkedin: { label: "LinkedIn", text: "Le profil de la personne qui se connecte. La page entreprise demande d’abord l’accord de LinkedIn." },
  tiktok: { label: "TikTok", text: "Les vidéos et photos arrivent en brouillon dans l’application TikTok, où vous les publiez." },
};

/** Zernio is what lets the team sign in with its accounts, without creating an app at each network: its key is pasted here once. */
function ZernioKey({ onSaved }: { onSaved: () => Promise<void> }) {
  const fb = useFeedback();
  const [key, setKey] = useState("");
  const [saving, setSaving] = useState(false);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api("admin/social/connect/key", { method: "POST", json: { key } });
      setKey("");
      fb.success("C’est prêt : connectez vos réseaux");
      await onSaved();
    } catch (err) {
      fb.error(err);
    }
    setSaving(false);
  };
  const link = (href: string, text: string) => (
    <a href={href} target="_blank" rel="noreferrer" className="font-semibold text-brand underline">
      {text}
    </a>
  );
  const steps = [
    <>
      {tr("Créez un compte sur")} {link("https://zernio.com", "zernio.com")} {tr("(gratuit pour 2 comptes, sans carte bancaire).")}
    </>,
    <>
      {tr("Ouvrez")} {link("https://zernio.com/dashboard/api-keys", tr("la page des clés"))}{tr(", appuyez sur « Create API key » et copiez la clé.")}
    </>,
    tr("Collez-la ici :"),
  ];
  return (
    <div className="border-b border-fg/[0.06] px-5 py-4 last:border-b-0">
      <p className="text-sm text-fg/70">{tr("À faire une seule fois. Ensuite, chaque réseau se connecte d’un clic, avec son compte habituel.")}</p>
      <ol className="mt-3 space-y-2.5">
        {steps.map((s, i) => (
          <li key={i} className="flex gap-3 text-sm">
            <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-brand/10 text-xs font-bold text-brand">{i + 1}</span>
            <span className="min-w-0 pt-0.5">{s}</span>
          </li>
        ))}
      </ol>
      <form onSubmit={(e) => void save(e)} className="mt-3 flex gap-2 ps-9">
        <Input type="password" dir="ltr" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} placeholder="sk_…" aria-label={tr("Clé Zernio")} className="min-w-0 flex-1" />
        <Button type="submit" variant="primary" loading={saving} disabled={!key.trim()}>
          {tr("Enregistrer")}
        </Button>
      </form>
      <p className="mt-3 text-xs text-fg/50">
        {tr("La clé est gardée chiffrée et ne s’affiche plus.")} {tr("Au-delà de 2 comptes, Zernio demande 6 $ par compte et par mois.")}
      </p>
    </div>
  );
}

/** Which account each network connects, told before the sign-in: some take the one already open in the browser. */
const WHICH: Record<string, string> = {
  "direct.meta": "Connectez-vous avec le compte Facebook qui gère les pages, puis cochez les pages et les comptes Instagram à ouvrir à PSIPROD.",
  "direct.youtube": "Google vous demande quel compte, puis quelle chaîne utiliser : choisissez ceux de l’entreprise.",
  "direct.linkedin": "LinkedIn prend le profil ouvert dans votre navigateur.",
  "direct.tiktok": "TikTok prend le compte déjà ouvert dans votre navigateur. Si c’est un compte personnel, ouvrez d’abord TikTok et passez au compte de l’entreprise.",
  facebook: "Connectez-vous avec le compte qui gère vos pages : la liste de ces pages s’affiche et vous choisissez laquelle connecter.",
  instagram: "Comment voulez-vous choisir le compte Instagram ?",
  youtube: "Google vous demande quel compte, puis quelle chaîne utiliser : choisissez ceux de l’entreprise.",
  linkedin: "Connectez-vous, puis choisissez la page de l’entreprise ou votre profil.",
  tiktok: "TikTok prend le compte déjà ouvert dans votre navigateur. Si c’est un compte personnel, ouvrez d’abord TikTok et passez au compte de l’entreprise.",
};

/** The browser of the phone, not the network's own app, which a plain link could open. */
const openOutside = (e: MouseEvent, url: string, onError: (e: unknown) => void) => {
  if (!isNative) return;
  e.preventDefault();
  void import("@capacitor/browser").then(({ Browser }) => Browser.open({ url })).catch(onError);
};

/** How the account is chosen. Instagram lists those linked to the Facebook pages, or asks for one by its name and password. */
function WhichAccount({ way: id, name, busy, onGo, onClose }: { way: string; name: string; busy: string; onGo: (pages: boolean) => void; onClose: () => void }) {
  const fb = useFeedback();
  const [pages, setPages] = useState(false);
  const network = tr(name);
  const go = (p: boolean) => {
    setPages(p);
    onGo(p);
  };
  const choice = (p: boolean, title: string, text: string) => (
    <button type="button" disabled={!!busy} onClick={() => go(p)} className="flex w-full items-center gap-3 rounded-xl border border-fg/10 p-3.5 text-start hover:border-brand/40 hover:bg-brand/5 disabled:opacity-60">
      <NetworkIcon network={p ? "facebook" : "instagram"} className="h-9 w-9 shrink-0" />
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold">{tr(title)}</span>
        <span className="mt-0.5 block text-xs leading-relaxed text-fg/55">{tr(text)}</span>
      </span>
      {busy && pages === p && <Icon name="refresh" className="h-4 w-4 shrink-0 animate-spin" />}
    </button>
  );
  return (
    <Modal open center title={tr("Connecter {network}", { network })} onClose={onClose}>
      <p className="text-sm text-fg/70">{tr(WHICH[id])}</p>
      {id === "instagram" ? (
        <div className="mt-4 space-y-2">
          {choice(true, "Choisir dans la liste", "Les comptes Instagram professionnels liés à vos pages Facebook s’affichent, et vous cochez le bon.")}
          {choice(false, "Entrer un compte précis", "Instagram demande le nom et le mot de passe : ceux du compte de l’entreprise, pas du personnel.")}
        </div>
      ) : (
        <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
          {id.endsWith("tiktok") && (
            <a href="https://www.tiktok.com/" target="_blank" rel="noreferrer" onClick={(e) => openOutside(e, "https://www.tiktok.com/", fb.error)} className="px-2 py-2 text-sm font-medium text-brand hover:underline">
              {tr("Changer de compte TikTok")}
            </a>
          )}
          <Button variant="primary" loading={!!busy} onClick={() => go(false)}>
            {tr("Continuer")}
          </Button>
        </div>
      )}
      <p className="mt-4 text-xs text-fg/50">{tr("Rien n’est connecté tout de suite : vous verrez d’abord le nom et la photo du compte pour confirmer.")}</p>
    </Modal>
  );
}

type Beside = { way: string; network: string; url: string; state: string };

/** In the phone and Mac apps, the network's sign-in opens in the browser: this window waits for it, then the accounts show here. */
function ConnectBeside({ to, onClose, onDone, onAgain }: { to: Beside; onClose: () => void; onDone: () => void; onAgain: () => void }) {
  const fb = useFeedback();
  const [opened, setOpened] = useState(!to.url); // without an address, the account is already back
  const [found, setFound] = useState<Account[] | null>(null);
  const done = useRef(onDone);
  done.current = onDone;
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (!opened) return;
    let asking = false;
    let over = false;
    const ask = async () => {
      if (asking || over || document.visibilityState !== "visible") return;
      asking = true;
      try {
        const r = await api<{ pending?: boolean; accounts?: Account[] }>("admin/social/connect/finish", { method: "POST", json: { state: to.state, wait: true } });
        if (!r.pending && !over) {
          over = true;
          window.clearInterval(t);
          if (r.accounts?.some((a) => a.is_new)) setFound(r.accounts);
          else {
            fb.success("Comptes connectés");
            done.current();
          }
        }
      } catch (e) {
        // Without network for a moment, the window keeps waiting.
        if (e instanceof ApiError && !over) {
          over = true;
          fb.error(e);
          close.current();
        }
      }
      asking = false;
    };
    const t = window.setInterval(() => void ask(), 4000);
    void ask();
    const back = () => void ask();
    document.addEventListener("visibilitychange", back);
    return () => {
      over = true;
      window.clearInterval(t);
      document.removeEventListener("visibilitychange", back);
    };
  }, [opened, to.state, fb]);
  const open = (e: MouseEvent) => {
    setOpened(true);
    openOutside(e, to.url, fb.error);
  };
  if (found) {
    // Closed without an answer: nothing is connected.
    const none = () => {
      void keepAccounts([]).catch(() => {});
      onClose();
    };
    return (
      <Modal open center title={tr(CHOOSE_TITLE)} onClose={none}>
        <p className="mb-3 text-sm text-fg/70">{tr(CHOOSE_TEXT)}</p>
        <ChooseAccounts found={found} onDone={onDone} onNone={(again) => (again ? onAgain() : onClose())} />
      </Modal>
    );
  }
  return (
    <Modal open center title={tr("Connecter {network}", { network: to.network })} onClose={onClose}>
      <p className="text-sm text-fg/70">{tr("La connexion s’ouvre dans votre navigateur. Une fois terminée, revenez ici pour confirmer le compte.")}</p>
      {to.url && (
        <a href={to.url} target="_blank" rel="noreferrer" onClick={open} className="mt-4 flex h-11 items-center justify-center rounded-xl bg-brand px-4 text-sm font-semibold text-white">
          {tr("Ouvrir {network}", { network: to.network })}
        </a>
      )}
      {opened && (
        <p role="status" className="mt-4 flex items-center justify-center gap-2 text-sm text-fg/55">
          <Icon name="refresh" className="h-4 w-4 animate-spin" /> {tr("En attente de la connexion…")}
        </p>
      )}
    </Modal>
  );
}

/** One network to connect, or whose app is still to be prepared by an administrator. */
function Way({ provider: p, text, onConnect, onSetup }: { provider: Provider; text: { label: string; text: string }; onConnect: () => void; onSetup?: () => void }) {
  return (
    <li className="flex items-center gap-3 border-b border-fg/[0.05] px-5 py-4 last:border-b-0">
      <span className="flex shrink-0 -space-x-2 rtl:space-x-reverse">
        {p.networks.map((n) => (
          <NetworkIcon key={n} network={n} className="h-9 w-9 ring-2 ring-surface" />
        ))}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">{tr(text.label)}</p>
        <p className="text-xs leading-relaxed text-fg/50">{tr(text.text)}</p>
        {p.ready && onSetup && (
          <button type="button" onClick={onSetup} className="mt-1 text-xs font-medium text-fg/55 hover:text-brand">
            {tr("Réglages de l’application")}
          </button>
        )}
      </div>
      {p.ready ? (
        <Button variant="primary" size="sm" onClick={onConnect}>
          {tr("Connecter")}
        </Button>
      ) : (
        <Button size="sm" onClick={onSetup}>
          {tr("Préparer")}
        </Button>
      )}
    </li>
  );
}

function Accounts({ data, client, reload }: { data: Overview; client: ClientId; reload: () => Promise<void> }) {
  const fb = useFeedback();
  const { can } = useAdmin();
  const [busy, setBusy] = useState("");
  const [newKey, setNewKey] = useState(false);
  const [beside, setBeside] = useState<Beside | null>(null);
  // "Another account" on the page where the network sends the person back asks for the same network again.
  const [sp, setSp] = useSearchParams();
  const asked = sp.get("connect") ?? "";
  const ways = data.providers.filter((p) => p.ready);
  const which = data.connect ? ways.find((p) => wayOf(p) === asked) : undefined;
  const [app, setApp] = useState("");
  const setWhich = (id: string) =>
    setSp(
      (p) => {
        const next = new URLSearchParams(p);
        if (id) next.set("connect", id);
        else next.delete("connect");
        return next;
      },
      { replace: true },
    );
  const texts = (p: Provider) => (p.direct ? CONNECT_OWN : CONNECT)[p.id];
  const connect = async (p: Provider, pages = false) => {
    setBusy(wayOf(p));
    try {
      const { url, state } = await api<{ url: string; state?: string }>(`admin/social/connect/${p.id}`, { method: "POST", json: { direct: p.direct, app: opensOutside, pages, client_id: client } });
      if (opensOutside && state) {
        setWhich("");
        setBeside({ way: wayOf(p), network: tr(texts(p).label), url, state });
        setBusy("");
        return;
      }
      if (state) sessionStorage.setItem(CONNECTING, state);
      else sessionStorage.removeItem(CONNECTING);
      window.location.href = url;
    } catch (e) {
      fb.error(e);
      setBusy("");
    }
  };
  const remove = async (a: Account) => {
    if (!(await fb.confirm({ title: tr("Retirer {name} ?", { name: a.name }), text: "Les publications programmées sur ce compte ne partiront pas. Rien n’est supprimé sur le réseau.", confirmLabel: "Retirer", danger: true }))) return;
    try {
      await api(`admin/social/accounts/${a.id}`, { method: "DELETE" });
      fb.success("Compte retiré");
      void reload();
    } catch (e) {
      fb.error(e);
    }
  };
  const providerOf = (a: Account) => ways.find((p) => p.direct === !!a.direct && p.networks.includes(a.network)) ?? ways.find((p) => p.networks.includes(a.network));
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 lg:items-start">
      {beside && (
        <ConnectBeside
          to={beside}
          onClose={() => setBeside(null)}
          onDone={() => {
            setBeside(null);
            void reload();
          }}
          onAgain={() => {
            setBeside(null);
            setWhich(beside.way);
          }}
        />
      )}
      {which && <WhichAccount key={asked} way={asked} name={texts(which).label} busy={busy} onGo={(pages) => void connect(which, pages)} onClose={() => setWhich("")} />}
      <Card title="Comptes connectés" padded={false}>
        {!data.accounts.length ? (
          <p className="px-5 py-10 text-center text-sm text-fg/50">{tr("Aucun compte connecté.")}</p>
        ) : (
          <ul className="p-2">
            {data.accounts.map((a) => (
              <li key={a.id} className={cn("flex items-center gap-3 px-3 py-2.5", menuLine())}>
                <AccountPicture account={a} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-fg"><bdi>{a.name}</bdi></p>
                  <p className="truncate text-xs text-fg/50">
                    {[socialLabel(a.network), a.handle && `@${a.handle}`, a.followers !== null && tr("{n} abonnés", { n: compact(a.followers) })].filter(Boolean).join(" · ")}
                  </p>
                  {a.status === "reconnect" ? (
                    <p className="text-xs font-medium text-brand-600">{tr("L’accès a expiré : reconnectez ce compte.")}</p>
                  ) : (
                    a.ends_at && <p className="text-xs text-fg/50">{tr("À reconnecter avant le {date}", { date: formatDate(new Date(a.ends_at).toISOString(), false) })}</p>
                  )}
                </div>
                {data.connect && a.status === "reconnect" && providerOf(a) && (
                  <Button size="sm" onClick={() => setWhich(wayOf(providerOf(a)!))}>
                    {tr("Reconnecter")}
                  </Button>
                )}
                {data.connect && <IconButton icon="trash" label="Retirer" onClick={() => void remove(a)} className="hover:text-brand" />}
              </li>
            ))}
          </ul>
        )}
      </Card>
      {data.connect ? (
        <div className="space-y-6">
          <Card title="Connexion directe" description="Avec l’application de PSIPROD : gratuit, sans limite de comptes." padded={false}>
            <ul>
              {data.providers
                .filter((p) => p.direct && (p.ready || can("users")))
                .map((p) => (
                  <Way key={p.id} provider={p} text={texts(p)} onSetup={can("users") ? () => setApp(p.id) : undefined} onConnect={() => setWhich(wayOf(p))} />
                ))}
            </ul>
            {!can("users") && !data.providers.some((p) => p.direct && p.ready) && <p className="px-5 py-4 text-sm text-fg/60">{tr("Un administrateur doit d’abord préparer la connexion. Vous pouvez déjà écrire des brouillons.")}</p>}
          </Card>
          {/* Only for the accounts already connected this way. */}
          {data.accounts.some((a) => !a.direct) && (
            <Card title="Par Zernio" description="Sans application à créer : 2 comptes gratuits, puis 6 $ par compte et par mois." padded={false}>
              {(!data.zernio || newKey) && can("users") && (
                <ZernioKey
                  onSaved={async () => {
                    await reload();
                    setNewKey(false);
                  }}
                />
              )}
              <ul>
                {data.providers
                  .filter((p) => !p.direct)
                  .map((p) => (
                    <Way key={p.id} provider={p} text={texts(p)} onConnect={() => setWhich(wayOf(p))} />
                  ))}
              </ul>
              {data.zernio && !newKey && can("users") && (
                <div className="border-t border-fg/[0.06] px-5 py-3">
                  <button type="button" onClick={() => setNewKey(true)} className="text-xs font-medium text-fg/55 hover:text-brand">
                    {tr("Changer la clé Zernio")}
                  </button>
                </div>
              )}
            </Card>
          )}
          {app && (
            <DirectApp
              provider={app}
              redirect={data.redirect}
              onClose={() => setApp("")}
              onSaved={async () => {
                await reload();
                setApp("");
              }}
            />
          )}
        </div>
      ) : (
        <p className="text-sm text-fg/55">{tr("Seuls le directeur marketing et les administrateurs connectent ou retirent des comptes.")}</p>
      )}
    </div>
  );
}
