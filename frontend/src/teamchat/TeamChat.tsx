import { useEffect, useState, type ReactNode } from "react";
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from "react-router";
import { applyUiLang, tr, uiLang, uiLocale, useUiLang } from "../admin/i18n";
import { Icon } from "../admin/icons";
import { useTheme } from "../admin/theme";
import { FeedbackProvider, Spinner, useFeedback } from "../admin/ui";
import { Logo, LogoMark } from "../components/Logo";
import { ClearSearch } from "../components/ClearSearch";
import { phoneBarCls } from "../components/PhoneBar";
import { api } from "../lib/api";
import { inApp } from "../lib/app-mode";
import { appSignIn } from "../lib/sign-in";
import { useMyAdmin } from "../lib/my-admin";
import { useSplash } from "../lib/splash";
import { cn, menuLine } from "../lib/utils";
import { useWide } from "../suite/SuiteShell";
import { Conversation } from "./Conversation";
import { NewChannel, NewMessage, RoomInfo } from "./dialogs";
import { timeOf } from "./MessageRow";
import { Face, RoomIcon, isMe, nameOf, otherOf, personOf, plainText, roomName } from "./people";
import type { Room, Team } from "./types";
import { useTeam } from "./useTeam";

/** Chat of the team: channels, private conversations and threads. For admin users and mailboxes alike. */
export default function TeamChat() {
  const lang = useUiLang();
  useTheme();
  useEffect(() => {
    const html = document.documentElement;
    html.classList.add("admin-mode");
    applyUiLang();
    document.title = "PSIPROD Chat";
    return () => html.classList.remove("admin-mode");
  }, [lang]);
  return (
    <FeedbackProvider key={lang}>
      <Page />
    </FeedbackProvider>
  );
}

function Page() {
  const { pathname } = useLocation();
  const open = Number(/^\/chat\/(\d+)/.exec(pathname)?.[1] ?? 0);
  const [params, setParams] = useSearchParams();
  const thread = Number(params.get("thread")) || 0;
  const { team, load } = useTeam(open);
  const navigate = useNavigate();
  const wide = useWide();
  const fb = useFeedback();
  const [dialog, setDialog] = useState<"" | "message" | "channel" | "info">("");
  useSplash(team !== undefined);

  if (team === undefined)
    return (
      <Center>
        <Spinner />
      </Center>
    );
  if (inApp && (team === null || team === "shared")) return <Navigate to={appSignIn(team ? "admin" : "mail", pathname)} replace />;
  if (team === null || team === "shared") return <SignIn shared={team === "shared"} />;
  if (team === "error")
    return (
      <Center>
        <p className="text-sm text-fg/65">{tr("Connexion impossible. Vérifiez votre réseau.")}</p>
        <button type="button" onClick={() => void load()} className="mt-4 rounded-full bg-brand px-5 py-2.5 text-sm font-semibold text-white">
          {tr("Réessayer")}
        </button>
      </Center>
    );

  const go = (id: number) => {
    setDialog("");
    void navigate(id ? `/chat/${id}` : "/chat");
  };
  const direct = async (person: string) => {
    try {
      const { id } = await api<{ id: number }>("team-chat/direct", { method: "POST", json: { person } });
      await load();
      go(id);
    } catch (e) {
      fb.error(e);
    }
  };
  const room = team.rooms.find((r) => r.id === open);
  // Computers always show a conversation: the first channel when none is chosen.
  const shown = room ?? (wide && !open ? team.rooms.find((r) => r.name === "general") ?? team.rooms[0] : undefined);
  const list = { team, open: shown?.id ?? 0, onRoom: go, onPerson: (k: string) => void direct(k), onMessage: () => setDialog("message") };

  return (
    <div className="flex h-dvh overflow-hidden bg-canvas text-fg">
      {wide ? <SideList {...list} /> : <PhoneList {...list} hidden={!!room} />}
      {shown && (wide || room) ? (
        <Conversation
          key={shown.id}
          team={team}
          room={shown}
          thread={thread}
          wide={wide}
          onThread={(id) => (id ? setParams({ thread: String(id) }) : setParams({}, { replace: true }))}
          onBack={() => go(0)}
          onInfo={() => setDialog("info")}
          onGone={() => (void load(), go(0))}
          onRead={() => void load()}
        />
      ) : (
        wide && <Center>{tr("Cette conversation n'est plus disponible.")}</Center>
      )}
      {dialog === "message" && <NewMessage team={team} onClose={() => setDialog("")} onPerson={(k) => void direct(k)} onChannel={() => setDialog("channel")} />}
      {dialog === "channel" && <NewChannel team={team} onClose={() => setDialog("")} onMade={(id) => void load().then(() => go(id))} />}
      {dialog === "info" && shown && <RoomInfo key={shown.id} team={team} room={shown} onClose={() => setDialog("")} onChanged={load} onLeft={() => void load().then(() => go(0))} onPerson={(k) => void direct(k)} />}
    </div>
  );
}

const Center = ({ children }: { children: ReactNode }) => <div className="grid h-dvh flex-1 place-content-center justify-items-center bg-canvas p-6 text-center text-fg">{children}</div>;

function SignIn({ shared }: { shared: boolean }) {
  return (
    <Center>
      <LogoMark className="h-14 w-14" />
      <h1 className="mt-5 text-2xl font-bold">{tr("Chat de l'équipe")}</h1>
      <p className="mt-2 max-w-sm text-sm text-fg/65">{tr(shared ? "La boîte contact@ est partagée. Connectez-vous avec votre propre compte pour écrire à l'équipe." : "Connectez-vous avec votre compte pour écrire à l'équipe.")}</p>
      <div className="mt-6 flex flex-wrap justify-center gap-2">
        <Go to="/admin" className="inline-flex h-11 items-center rounded-full bg-brand px-6 text-sm font-semibold text-white">{tr("Administration")}</Go>
        <Go to={shared ? "/mail/settings" : "/mail"} className="inline-flex h-11 items-center rounded-full border border-fg/15 px-6 text-sm font-semibold">{tr("Boîte mail")}</Go>
      </div>
    </Center>
  );
}

/** Link to another part of PSIPROD. On the web, the admin is a page of its own. */
function Go({ to, className, title, children }: { to: string; className?: string; title?: string; children: ReactNode }) {
  return inApp || !to.startsWith("/admin") ? (
    <Link to={to} className={className} title={title} aria-label={title}>{children}</Link>
  ) : (
    <a href={to} className={className} title={title} aria-label={title}>{children}</a>
  );
}

type ListProps = { team: Team; open: number; onRoom: (id: number) => void; onPerson: (key: string) => void; onMessage: () => void };

/** Every conversation in one list, the latest first, then the colleagues never written to. */
function useLists(team: Team, q: string, filter: Filter) {
  const has = (...s: string[]) => s.join(" ").toLowerCase().includes(q.trim().toLowerCase());
  const known = new Set(team.rooms.filter((r) => r.kind === "direct").map((r) => personOf(team, otherOf(team, r))?.key));
  return {
    rooms: team.rooms
      .filter((r) => (filter === "all" || (filter === "unread" ? r.unread > 0 : r.kind !== "direct")) && has(roomName(team, r), r.about))
      .sort((a, b) => (b.last?.at ?? 0) - (a.last?.at ?? 0) || Number(b.name === "general") - Number(a.name === "general") || roomName(team, a).localeCompare(roomName(team, b))),
    people: filter === "all" ? team.people.filter((p) => !isMe(team, p.key) && !known.has(p.key) && has(p.name, p.email)) : [],
  };
}

type Filter = "all" | "unread" | "channels";
const FILTERS: [Filter, string][] = [
  ["all", "Toutes"],
  ["unread", "Non lues"],
  ["channels", "Canaux"],
];

function Filters({ team, value, onChange }: { team: Team; value: Filter; onChange: (f: Filter) => void }) {
  const unread = team.rooms.filter((r) => r.unread > 0).length;
  return (
    <div role="group" aria-label={tr("Conversations")} className="flex gap-2">
      {FILTERS.map(([key, label]) => (
        <button key={key} type="button" aria-pressed={value === key} onClick={() => onChange(key)} className={cn("h-8 rounded-full px-3.5 text-sm font-medium", value === key ? "bg-brand/15 text-brand-600" : "bg-fg/[0.07] text-fg/65")}>
          {tr(label)}
          {key === "unread" && unread > 0 && <span className="ms-1.5 tabular-nums">{unread}</span>}
        </button>
      ))}
    </div>
  );
}

/** The conversations as lines without frames, with a thin line that starts after the photo. */
function Chats({ team, open, onRoom, onPerson, q, filter }: { team: Team; open?: number; onRoom: (id: number) => void; onPerson: (key: string) => void; q: string; filter: Filter }) {
  const { rooms, people } = useLists(team, q, filter);
  const line = "group flex w-full items-center gap-3 px-4 text-start active:bg-fg/[0.06] lg:rounded-2xl lg:px-3 lg:hover:bg-fg/[0.05]";
  const text = "min-w-0 flex-1 border-b border-fg/[0.07] py-3 group-last:border-0 lg:border-0";
  if (!rooms.length && !people.length) return <p className="py-12 text-center text-sm text-fg/60">{tr(filter === "unread" && !q ? "Vous avez tout lu." : "Aucun résultat.")}</p>;
  return (
    <div>
      {rooms.map((r) => (
        <button key={r.id} type="button" aria-current={r.id === open ? "page" : undefined} onClick={() => onRoom(r.id)} className={cn(line, r.id === open && "bg-fg/[0.08]")}>
          <RoomIcon team={team} room={r} size={50} />
          <span className={text}>
            <span className="flex items-baseline gap-2">
              <bdi className="min-w-0 flex-1 truncate text-base font-semibold">{roomName(team, r)}</bdi>
              {r.last && <span className={cn("shrink-0 text-xs tabular-nums", r.unread && !r.muted ? "font-semibold text-brand-600" : "text-fg/55")}>{when(r.last.at)}</span>}
            </span>
            <span className="mt-0.5 flex h-5 items-center gap-2">
              <span className={cn("min-w-0 flex-1 truncate text-sm", r.unread ? "text-fg" : "text-fg/60")}>{preview(team, r)}</span>
              {r.muted && <Icon name="volumeOff" className="h-3.5 w-3.5 shrink-0 text-fg/45" />}
              <Count room={r} />
            </span>
          </span>
        </button>
      ))}
      {people.map((p) => (
        <button key={p.key} type="button" onClick={() => onPerson(p.key)} className={line}>
          <Face name={p.name} photo={p.photo} online={p.online} size={50} />
          <span className={text}>
            <bdi className="block truncate text-base font-semibold">{p.name}</bdi>
            <span className="mt-0.5 block truncate text-sm text-fg/60">{tr("Dites bonjour")} 👋</span>
          </span>
        </button>
      ))}
    </div>
  );
}

/** Long round search, as at the top of Mail (components/PhoneBar.tsx). */
function Search({ value, onChange, className }: { value: string; onChange: (v: string) => void; className: string }) {
  return (
    <label className={cn("flex min-w-0 flex-1 items-center rounded-full bg-fg/[0.08] ps-4 pe-1.5 text-fg/65 focus-within:ring-2 focus-within:ring-brand", className)}>
      <Icon name="search" className="h-[18px] w-[18px] shrink-0" />
      <input type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={tr("Rechercher")} aria-label={tr("Rechercher")} className="h-full min-w-0 flex-1 bg-transparent px-3 text-base text-fg outline-none placeholder:text-fg/65 lg:text-sm" />
      <ClearSearch value={value} onClear={() => onChange("")} lang={uiLang()} className="h-9 w-9" />
    </label>
  );
}

const newChatCls = "grid h-10 w-10 shrink-0 place-items-center rounded-full bg-brand text-white active:bg-brand-600";

function Count({ room }: { room: Room }) {
  if (!room.unread) return null;
  const loud = !room.muted || room.mentions > 0;
  return (
    <span className={cn("grid h-5 min-w-5 shrink-0 place-items-center rounded-full px-1.5 text-[11px] font-bold tabular-nums", loud ? "bg-brand text-white" : "bg-fg/15 text-fg")}>
      {room.mentions > 0 && room.kind !== "direct" && "@"}
      {room.unread > 99 ? "99+" : room.unread}
    </span>
  );
}

function preview(team: Team, r: Room) {
  if (!r.last) return r.about || tr("Aucun message pour l'instant");
  const what = plainText(team, r.last.body).replace(/\s+/g, " ") || (r.last.mime.startsWith("image/") ? tr("Photo") : r.last.mime.startsWith("audio/") ? tr("Message vocal") : r.last.file);
  const who = isMe(team, r.last.person) ? tr("Vous") : r.kind === "direct" ? "" : nameOf(team, r.last.person).split(" ")[0];
  return who ? `${who}${tr(" : ")}${what}` : what;
}
const when = (at: number) => (new Date(at).toDateString() === new Date().toDateString() ? timeOf(at) : new Date(at).toLocaleDateString(uiLocale(), { day: "numeric", month: "short" }));

/* ------------------------------------------------------------- computers */

function SideList({ team, open, onRoom, onPerson, onMessage }: ListProps) {
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const admin = !!useMyAdmin();
  const apps = [
    { to: "/mail", label: "Mail", icon: "mail" },
    { to: "/calendar", label: "Calendrier", icon: "calendar" },
    ...(admin ? [{ to: "/admin", label: "Admin", icon: "dashboard" }] : []),
  ];
  return (
    <aside className="flex w-[340px] shrink-0 flex-col border-e border-fg/[0.07] bg-surface">
      <div className="flex h-16 shrink-0 items-center px-5">
        <Logo className="h-9 w-auto text-fg" />
      </div>
      <nav aria-label={tr("Applications")} className="mx-3 mb-3 flex gap-1 rounded-full bg-fg/[0.05] p-1">
        <span aria-current="page" className={cn("flex h-8 flex-1 items-center justify-center gap-2 text-[13px] font-medium", menuLine(true))}>
          <Icon name="chat" className="h-4 w-4 text-brand-600" /> {tr("Chat")}
        </span>
        {apps.map((a) => (
          <Go key={a.to} to={a.to} title={tr(a.label)} className={cn("grid h-8 w-10 place-items-center", menuLine())}>
            <Icon name={a.icon} className="h-4 w-4" />
          </Go>
        ))}
      </nav>
      <div className="flex items-center gap-2 px-3 pb-3">
        <Search value={q} onChange={setQ} className="h-10" />
        <button type="button" onClick={onMessage} aria-label={tr("Nouveau message")} title={tr("Nouveau message")} className={newChatCls}>
          <Icon name="plus" className="h-5 w-5" />
        </button>
      </div>
      <div className="px-3 pb-2">
        <Filters team={team} value={filter} onChange={setFilter} />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-6">
        <Chats team={team} open={open} onRoom={onRoom} onPerson={onPerson} q={q} filter={filter} />
      </div>
    </aside>
  );
}

/* ---------------------------------------------------------------- phones */

function PhoneList({ team, onRoom, onPerson, onMessage, hidden }: ListProps & { hidden: boolean }) {
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  return (
    <div className="flex min-w-0 flex-1 flex-col" inert={hidden}>
      <header className="app-head app-bar-space shrink-0">
        <div className={cn(phoneBarCls, "gap-2 pe-3")}>
          {/* Without the tab bar of the app, the way to Mail and the admin. */}
          {!inApp && (
            <Go to={team.me[0] === "u" ? "/admin" : "/mail"} title="PSIPROD" className="grid h-10 w-10 shrink-0 place-items-center">
              <LogoMark className="h-7 w-7" />
            </Go>
          )}
          <Search value={q} onChange={setQ} className="h-12" />
          <button type="button" onClick={onMessage} aria-label={tr("Nouveau message")} className={cn(newChatCls, "h-12 w-12")}>
            <Icon name="plus" className="h-6 w-6" />
          </button>
        </div>
      </header>
      <main className="under-tabs under-tabs-scroll min-h-0 flex-1 overflow-y-auto pb-28 pt-4">
        <h1 className="px-4 text-[32px] font-bold leading-10 tracking-tight">{tr("Chat")}</h1>
        <div className="px-4 pb-2 pt-3">
          <Filters team={team} value={filter} onChange={setFilter} />
        </div>
        <Chats team={team} onRoom={onRoom} onPerson={onPerson} q={q} filter={filter} />
      </main>
    </div>
  );
}
