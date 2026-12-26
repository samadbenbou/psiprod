import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router";
import { money0 } from "../admin/biz/calc";
import { AdminCtx, type AdminCtxValue, type AdminUser } from "../admin/context";
import { Icon } from "../admin/icons";
import { applyUiLang, tr, trn, uiLocale } from "../admin/i18n";
import { can, type Section } from "../admin/roles";
import { passkeyCancelled, passkeyHere, passkeySignIn, passkeysSupported, type SignInTo } from "../admin/webauthn";
import { NotificationBell, NotificationsProvider } from "../admin/notifications";
import { Avatar } from "../admin/security-ui";
import { CommandPalette, CreateMenu } from "../admin/shell-parts";
import { Card } from "../admin/ui";
import { DAY, browserZone, dateText, fmt, fromWall, hm, parseWall, startOfDay, toWall } from "../calendar/time";
import type { CalItem, Me, Person } from "../calendar/types";
import { Logo, LogoMark } from "../components/Logo";
import { AssistantButton, PhoneBar, phoneBarCls } from "../components/PhoneBar";
import { ApiError, api } from "../lib/api";
import { setMyAdmin } from "../lib/my-admin";
import { syncPush } from "../lib/push";
import { Crew, isMe } from "../teamchat/people";
import type { Team } from "../teamchat/types";
import { TodayTasks } from "./TodayTasks";
import { NotificationsPrompt } from "./NotificationsCard";
import { useSplash } from "../lib/splash";
import { cn } from "../lib/utils";
import type { ListState } from "../webmail/types";
import "./ionic";
import { FaceIdCard } from "./FaceIdCard";
import { Onboarding, onboardingSeen } from "./Onboarding";
import { openUpdate, useUpdate } from "./update";

type Overview = { unpaid: { count: number; amount: number }; overdue: { count: number; amount: number } };
type Business = { user: AdminUser; features: string[]; overview: Overview | null; unread: number | null; chats: number | null; applications: number | null };
type Office = { mail: ListState; events: CalItem[]; people: Person[]; tz: string; name: string };
/** `null`: signed out. `"error"`: the server could not be reached. */
type Loaded<T> = T | null | "error" | undefined;

const EVENT_DAYS = 7;
const failed = (e: unknown) => (e instanceof ApiError && e.status === 401 ? null : "error");
const orNull = <T,>(p: Promise<T>): Promise<T | null> => p.catch(() => null);

async function loadBusiness(): Promise<Business> {
  const { user, features = [] } = await api<{ user: AdminUser; features?: string[] }>("auth/me");
  const allow = (s: Section, feature?: string) => can(user.role, s) && (!feature || features.includes(feature));
  const [overview, stats, chat, careers] = await Promise.all([
    allow("biz", "biz") ? orNull(api<Overview>("admin/biz/overview")) : null,
    allow("inbox") ? orNull(api<{ unread: number }>("admin/stats")) : null,
    allow("inbox", "chat") ? orNull(api<{ needs_reply: number }>("admin/chat/summary")) : null,
    allow("careers", "careers") ? orNull(api<{ new: number }>("admin/applications/summary")) : null,
  ]);
  return { user, features, overview, unread: stats?.unread ?? null, chats: chat?.needs_reply ?? null, applications: careers?.new ?? null };
}

async function loadOffice(): Promise<Office> {
  const [mail, me] = await Promise.all([api<ListState>("mail/messages?folder=inbox&threads=1"), api<Me>("calendar/me")]);
  const tz = me.settings.timezone;
  const from = Date.now();
  const to = fromWall(startOfDay(toWall(from, tz)) + EVENT_DAYS * DAY, tz);
  const visible = new Set(me.calendars.filter((c) => c.visible).map((c) => c.id));
  const { items } = await api<{ items: CalItem[] }>(`calendar/events?${new URLSearchParams({ from: new Date(from).toISOString(), to: new Date(to).toISOString() })}`);
  const events = items.filter((e) => visible.has(e.calendar_id) && !e.done).sort((a, b) => startOf(a, tz) - startOf(b, tz));
  return { mail, events, people: me.people, tz, name: me.user.display_name || me.user.email };
}

/** Start in the time shown by the calendar; all-day events only have a date. */
const startOf = (e: CalItem, tz: string) => (e.all_day ? parseWall(e.start) : toWall(Date.parse(e.start), tz));

/** Home of the mobile app: next events, new mail and what waits in the admin. */
export default function Home() {
  const [business, setBusiness] = useState<Loaded<Business>>();
  const [office, setOffice] = useState<Loaded<Office>>();
  const [team, setTeam] = useState<Team | null>(null);
  const [intro, setIntro] = useState(() => !onboardingSeen());

  const load = useCallback(
    () =>
      Promise.all([
        // After a network error, what was already loaded stays on the screen.
        loadBusiness().then(setBusiness, (e) => setBusiness((old) => failed(e) && (old || "error"))),
        api<Team>("team-chat").then(setTeam, () => {}),
        loadOffice().then(setOffice, (e) => setOffice((old) => failed(e) && (old || "error"))),
      ]),
    [],
  );

  useEffect(() => {
    const html = document.documentElement;
    html.classList.add("admin-mode");
    applyUiLang();
    document.title = "PSIPROD";
    void load();
    const again = () => document.visibilityState === "visible" && void load();
    document.addEventListener("visibilitychange", again);
    return () => {
      html.classList.remove("admin-mode");
      document.removeEventListener("visibilitychange", again);
    };
  }, [load]);

  useEffect(() => {
    if (business === null) setMyAdmin(null);
    else if (business && business !== "error") setMyAdmin(business);
  }, [business]);

  useSplash(intro || (business !== undefined && office !== undefined));

  const navigate = useNavigate();
  const hour = new Date().getHours();
  const hello = tr(hour < 12 ? "Bonjour" : hour < 18 ? "Bon après-midi" : "Bonsoir");
  const admin = business && business !== "error" ? business : null;
  const suite = office && office !== "error" ? office : null;
  const name = admin?.user.name.split(" ")[0];
  const crew = team ? team.people.filter((p) => !isMe(team, p.key)).sort((a, b) => Number(b.online) - Number(a.online)) : [];
  const write = (person: string) =>
    void api<{ id: number }>("team-chat/direct", { method: "POST", json: { person } }).then(
      (r) => navigate(`/chat/${r.id}`),
      () => navigate("/chat"),
    );
  const today = suite ? startOfDay(toWall(Date.now(), suite.tz)) : 0;
  const isToday = (e: CalItem) => startOfDay(startOf(e, suite?.tz ?? "UTC")) <= today;
  const tasks = suite?.events.filter((e) => e.kind === "task" && isToday(e)) ?? [];
  const events = suite?.events.filter((e) => !tasks.includes(e)) ?? [];

  return (
    <div className="app-home app-bar-space flex flex-col bg-canvas text-fg">
      {admin ? (
        <AdminFrame b={admin} />
      ) : (
        <Bar>{suite ? <Shortcuts to="/mail/settings" name={suite.name} onSearch={() => void navigate("/mail", { state: { search: true } })} /> : undefined}</Bar>
      )}
      <ion-content class="flex-1" scroll-events="true">
        <ion-refresher slot="fixed" onionRefresh={(e) => void load().finally(() => e.detail.complete())}>
          <ion-refresher-content />
        </ion-refresher>
        <main className="mx-auto flex max-w-2xl flex-col gap-5 px-4 pb-24 pt-4">
          <div>
            <h1 className="text-[32px] font-bold leading-10 tracking-tight">{name ? tr("{hello}, {name}", { hello, name }) : hello}</h1>
            <p className="mt-1 text-sm text-fg/55 first-letter:uppercase">{new Date().toLocaleDateString(uiLocale(), { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</p>
          </div>

          <UpdateNotice />
          {crew.length > 0 && (
            <section>
              <Title title="L'équipe" to="/chat" />
              <Card padded={false}>
                <Crew people={crew} onPerson={write} className="!mx-0 !px-2 py-2" />
              </Card>
            </section>
          )}
          {(suite || admin) && <NotificationsPrompt />}
          <FaceIdCard accounts={[...(suite ? ["mail" as const] : []), ...(admin ? ["admin" as const] : [])]} />

          {(business === "error" || office === "error") && (
            <div role="alert" className="flex items-center justify-between gap-3 rounded-2xl border border-fg/[0.07] bg-surface p-4 text-sm">
              {tr("Connexion impossible. Vérifiez votre réseau.")}
              <button type="button" onClick={() => void load()} className="shrink-0 font-semibold text-brand-600">
                {tr("Réessayer")}
              </button>
            </div>
          )}

          {office === null && <SignIn to="/mail" account="mail" onDone={load} icon="mail" title="Boîte mail et calendrier" text="Connectez-vous avec votre adresse @psiprod.com pour voir vos e-mails et vos rendez-vous." />}
          {business === null && <SignIn to="/admin" account="admin" onDone={load} icon="dashboard" title="Administration" text="Connectez-vous à l'admin pour voir les ventes, les messages et les candidatures." />}

          {office === undefined && <Skeleton />}
          {suite && (
            <>
              {tasks.length > 0 && (
                <section>
                  <Title title="Tâches du jour" to="/calendar?view=tasks" count={tasks.length} />
                  <TodayTasks tasks={tasks} people={suite.people} tz={suite.tz} />
                </section>
              )}
              <Section title="Prochains rendez-vous" to="/calendar">
                {events.length === 0 && <Nothing>{tr("Rien de prévu dans les 7 prochains jours.")}</Nothing>}
                {events.slice(0, 4).map((e) => (
                  <EventRow key={e.key} e={e} tz={suite.tz} />
                ))}
              </Section>
              <Section title="Boîte de réception" to="/mail" count={suite.mail.counts.inbox}>
                {suite.mail.messages.length === 0 && <Nothing>{tr("Aucun message.")}</Nothing>}
                {suite.mail.messages.slice(0, 3).map((m) => (
                  <Link key={m.id} to="/mail" className="flex items-start gap-3 px-4 py-3">
                    <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${m.thread_unread ?? !m.is_read ? "bg-brand" : "bg-transparent"}`} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline justify-between gap-3">
                        <span className="truncate text-sm font-semibold">{m.from_name || m.from_address}</span>
                        <span className="shrink-0 text-xs text-fg/50">{mailDate(m.created_at)}</span>
                      </span>
                      <span className="block truncate text-sm text-fg/65">{m.subject || tr("(sans objet)")}</span>
                    </span>
                  </Link>
                ))}
              </Section>
            </>
          )}

          {business === undefined && <Skeleton />}
          {admin && <AdminTiles b={admin} />}
        </main>
      </ion-content>
      {intro && <Onboarding onDone={() => setIntro(false)} />}
    </div>
  );
}

function Bar({ children }: { children?: ReactNode }) {
  return <header className={cn(phoneBarCls, "relative z-30 shrink-0")}>{children ?? <Logo className="ms-1 h-8 w-auto" />}</header>;
}

/** The same bar as in Mail, Calendar and the admin; this page has no menu, so the logo takes its place. */
function Shortcuts({ to, name, src, onSearch, bell, assistant }: { to: string; name: string; src?: string; onSearch: () => void; bell?: ReactNode; assistant?: ReactNode }) {
  return (
    <PhoneBar
      start={
        <span className="grid h-10 w-10 shrink-0 place-items-center">
          <LogoMark className="h-7 w-7" />
        </span>
      }
      search={tr("Rechercher")}
      onSearch={onSearch}
      account={
        <Link to={to} aria-label={tr("Compte")} className="grid h-10 w-10 shrink-0 place-items-center rounded-full">
          <Avatar name={name} src={src} size={32} />
        </Link>
      }
      bell={bell}
      assistant={assistant}
    />
  );
}

/** The search, the bell and "Create" of the admin, on the home page. */
function AdminFrame({ b }: { b: Business }) {
  const [searching, setSearching] = useState(false);
  const ctx = useMemo<AdminCtxValue>(
    () => ({
      user: b.user,
      setUser: () => {},
      unread: b.unread ?? 0,
      refreshStats: () => {},
      logout: async () => {},
      features: b.features,
      can: (s) => can(b.user.role, s),
      has: (f) => !f || b.features.includes(f),
    }),
    [b],
  );
  return (
    <AdminCtx.Provider value={ctx}>
      <NotificationsProvider>
        <Bar>
          <Shortcuts to="/admin/account" name={b.user.name} src={b.user.avatar} onSearch={() => setSearching(true)} bell={<NotificationBell compact />} assistant={b.features.includes("assistant") && <AssistantButton />} />
        </Bar>
        <CommandPalette open={searching} onClose={() => setSearching(false)} />
        <CreateMenu />
      </NotificationsProvider>
    </AdminCtx.Provider>
  );
}

/** A newer version of the installed app: reopens the popup (UpdatePopup.tsx). */
function UpdateNotice() {
  const update = useUpdate();
  if (!update) return null;
  return (
    <button type="button" onClick={openUpdate} className="flex items-center gap-4 rounded-2xl bg-brand p-4 text-start text-white">
      <Icon name="download" className="h-5 w-5 shrink-0" />
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">{tr("Nouvelle version {v} disponible", { v: update.version })}</span>
        <span className="block text-sm text-white/85">{tr("Touchez pour l'installer. Vous restez connecté.")}</span>
      </span>
    </button>
  );
}

function AdminTiles({ b }: { b: Business }) {
  const tiles = [
    b.overview && { to: "/admin/sales/payments?tab=open", icon: "invoice", label: "Factures impayées", value: String(b.overview.unpaid.count), sub: money0(b.overview.unpaid.amount) },
    b.overview && { to: "/admin/sales/payments?tab=open", icon: "alert", label: "En retard", value: String(b.overview.overdue.count), sub: money0(b.overview.overdue.amount) },
    b.unread !== null && { to: "/admin/messages", icon: "messages", label: "Messages du site", value: String(b.unread), sub: trn(b.unread, "non lu", "non lus") },
    b.chats !== null && { to: "/admin/chat", icon: "chat", label: "Live chat", value: String(b.chats), sub: tr("à répondre") },
    b.applications !== null && { to: "/admin/applications?status=new", icon: "userCheck", label: "Candidatures", value: String(b.applications), sub: trn(b.applications, "nouvelle", "nouvelles") },
  ].filter((t) => !!t);
  return (
    <section>
      <Title title="Administration" to="/admin" />
      <div className="grid grid-cols-2 gap-3">
        {tiles.map((t) => (
          <Link key={t.label} to={t.to} className="rounded-2xl border border-fg/[0.07] bg-surface p-4 last:odd:col-span-2">
            <span className="flex items-center gap-2 text-[13px] text-fg/60">
              <Icon name={t.icon} className="h-4 w-4 shrink-0 text-brand-600" /> <span className="min-w-0 leading-tight">{tr(t.label)}</span>
            </span>
            <span className="mt-2 block text-2xl font-bold tabular-nums">{t.value}</span>
            <span className="block truncate text-xs text-fg/50">{t.sub}</span>
          </Link>
        ))}
      </div>
    </section>
  );
}

function EventRow({ e, tz }: { e: CalItem; tz: string }) {
  const start = startOf(e, tz);
  const today = startOfDay(toWall(Date.now(), tz));
  const days = Math.max(0, Math.round((startOfDay(start) - today) / DAY));
  const day = days === 0 ? tr("Aujourd'hui") : days === 1 ? tr("Demain") : fmt(start, uiLocale(), { weekday: "short", day: "numeric", month: "short" });
  const to = e.id ? `/calendar?event=${e.id}` : `/calendar?view=month&date=${dateText(start)}`;
  return (
    <div className="flex items-center gap-3 px-4 py-3">
      <Link to={to} className="flex min-w-0 flex-1 items-center gap-3">
        <span className="h-9 w-1 shrink-0 rounded-full bg-brand" style={e.color ? { backgroundColor: e.color } : undefined} />
        <span className="min-w-0">
          <span className="block truncate text-sm font-semibold">{e.title || tr("Occupé")}</span>
          <span className="block truncate text-xs text-fg/55">
            {day} · {e.all_day ? tr("Toute la journée") : <bdi>{`${hm(start)} – ${hm(toWall(Date.parse(e.end), tz))}`}</bdi>}
          </span>
        </span>
      </Link>
      {e.video_url && (
        <a href={e.video_url} target="_blank" rel="noreferrer" className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-brand px-3 text-[13px] font-semibold text-white">
          <Icon name="video" className="h-4 w-4" /> {tr("Rejoindre")}
        </a>
      )}
    </div>
  );
}

/** Time for today's messages, day otherwise. `created_at` has no zone: it is UTC, as in the mail app. */
function mailDate(at: string) {
  const tz = browserZone();
  const wall = toWall(Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(at) ? at : `${at.replace(" ", "T")}Z`), tz);
  return startOfDay(wall) === startOfDay(toWall(Date.now(), tz)) ? hm(wall) : fmt(wall, uiLocale(), { day: "numeric", month: "short" });
}

function Title({ title, to, count }: { title: string; to: string; count?: number }) {
  return (
    <div className="mb-2 flex items-center justify-between">
      <h2 className="flex items-center gap-2 font-semibold">
        {tr(title)}
        {!!count && <span className="grid h-5 min-w-5 place-items-center rounded-full bg-brand px-1.5 text-[11px] font-bold text-white">{count > 99 ? "99+" : count}</span>}
      </h2>
      <Link to={to} className="py-1 text-[13px] font-semibold text-brand-600">
        {tr("Ouvrir")}
      </Link>
    </div>
  );
}

function Section({ title, to, count, children }: { title: string; to: string; count?: number; children: ReactNode }) {
  return (
    <section>
      <Title title={title} to={to} count={count} />
      <Card padded={false}>
        <div className="divide-y divide-fg/[0.06]">{children}</div>
      </Card>
    </section>
  );
}

const Nothing = ({ children }: { children: ReactNode }) => <p className="px-4 py-6 text-center text-sm text-fg/50">{children}</p>;
const Skeleton = () => <div className="h-36 animate-pulse rounded-2xl bg-fg/[0.05]" />;

function SignIn({ to, account, icon, title, text, onDone }: { to: string; account: SignInTo; icon: string; title: string; text: string; onDone: () => Promise<unknown> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const faceId = async () => {
    setBusy(true);
    setError("");
    try {
      await passkeySignIn(account);
      void syncPush().catch(() => {});
      await onDone();
    } catch (e) {
      if (passkeyCancelled(e) && passkeyHere(account)) return;
      setError(tr(passkeyCancelled(e) ? "Face ID ou l'empreinte n'a pas abouti. Si vous ne l'avez pas encore activé sur cet appareil, connectez-vous avec votre mot de passe puis activez-le." : "La connexion n'a pas abouti. Réessayez ou utilisez votre mot de passe."));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card>
      <div className="flex items-start gap-4">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-brand/10 text-brand-600">
          <Icon name={icon} />
        </span>
        <div className="min-w-0">
          <h2 className="font-semibold">{tr(title)}</h2>
          <p className="mt-1 text-sm text-fg/55">{tr(text)}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            {passkeysSupported() && (
              <button type="button" disabled={busy} onClick={() => void faceId()} className={`inline-flex h-10 items-center gap-2 rounded-lg px-4 text-sm font-semibold disabled:opacity-60 ${passkeyHere(account) ? "bg-brand text-white" : "order-1 border border-fg/10"}`}>
                <Icon name="faceid" className="h-5 w-5" /> {tr("Face ID ou empreinte")}
              </button>
            )}
            <Link to={to} className={`inline-flex h-10 items-center rounded-lg px-4 text-sm font-semibold ${passkeyHere(account) ? "border border-fg/10" : "bg-brand text-white"}`}>
              {tr("Se connecter")}
            </Link>
          </div>
          {error && (
            <p role="alert" className="mt-3 text-[13px] text-brand-600">
              {error}
            </p>
          )}
        </div>
      </div>
    </Card>
  );
}
