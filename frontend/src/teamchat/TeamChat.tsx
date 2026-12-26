import { useEffect, useState, type ReactNode } from "react";
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from "react-router";
import { applyUiLang, tr, uiLocale, useUiLang } from "../admin/i18n";
import { Icon } from "../admin/icons";
import { useTheme } from "../admin/theme";
import { FeedbackProvider, IconButton, SearchInput, Spinner, useFeedback } from "../admin/ui";
import { CreateButton } from "../components/CreateButton";
import { Logo, LogoMark } from "../components/Logo";
import { AssistantButton, PhoneBar, phoneBarCls } from "../components/PhoneBar";
import { api } from "../lib/api";
import { inApp } from "../lib/app-mode";
import { appSignIn } from "../lib/sign-in";
import { useMyAdmin } from "../lib/my-admin";
import { useSplash } from "../lib/splash";
import { cn, menuLine } from "../lib/utils";
import { AdminBell } from "../mobile/AdminBell";
import { useWide } from "../suite/SuiteShell";
import { Conversation } from "./Conversation";
import { NewChannel, NewMessage, RoomInfo } from "./dialogs";
import { timeOf } from "./MessageRow";
import { Crew, Face, RoomIcon, isMe, nameOf, otherOf, personOf, plainText, roomName } from "./people";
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
  const list = { team, open: shown?.id ?? 0, onRoom: go, onPerson: (k: string) => void direct(k), onChannel: () => setDialog("channel") };

  return (
    <div className="flex h-dvh overflow-hidden bg-canvas text-fg">
      {wide ? <SideList {...list} onMessage={() => setDialog("message")} /> : <PhoneList {...list} onMessage={() => setDialog("message")} hidden={!!room} />}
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
      {dialog === "message" && <NewMessage team={team} onClose={() => setDialog("")} onPerson={(k) => void direct(k)} />}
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

type ListProps = { team: Team; open: number; onRoom: (id: number) => void; onPerson: (key: string) => void; onChannel: () => void; onMessage: () => void };

/** Channels in the order of their names, then the conversations, the latest first, then the colleagues never written to. */
function useLists(team: Team, q: string) {
  const has = (...s: string[]) => s.join(" ").toLowerCase().includes(q.trim().toLowerCase());
  const channels = team.rooms
    .filter((r) => r.kind !== "direct" && has(roomName(team, r), r.about))
    .sort((a, b) => Number(b.name === "general") - Number(a.name === "general") || roomName(team, a).localeCompare(roomName(team, b)));
  const directs = team.rooms.filter((r) => r.kind === "direct");
  const known = new Set(directs.map((r) => personOf(team, otherOf(team, r))?.key));
  return {
    channels,
    directs: directs.filter((r) => has(roomName(team, r))),
    people: team.people.filter((p) => !isMe(team, p.key) && !known.has(p.key) && has(p.name, p.email)),
  };
}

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

function SideList({ team, open, onRoom, onPerson, onChannel, onMessage }: ListProps) {
  const [q, setQ] = useState("");
  const { channels, directs, people } = useLists(team, q);
  const admin = !!useMyAdmin();
  const apps = [
    { to: "/mail", label: "Mail", icon: "mail" },
    { to: "/calendar", label: "Calendrier", icon: "calendar" },
    ...(admin ? [{ to: "/admin", label: "Admin", icon: "dashboard" }] : []),
  ];
  const row = (on: boolean) => cn("flex h-10 w-full items-center gap-3 px-2.5 text-start text-sm", menuLine(on));
  return (
    <aside className="flex w-72 shrink-0 flex-col border-e border-fg/[0.07] bg-surface">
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
      <div className="px-3 pb-2">
        <SearchInput value={q} onChange={setQ} placeholder={tr("Rechercher…")} aria-label={tr("Rechercher")} />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-6">
        <SideTitle label={tr("Canaux")} add={tr("Nouveau canal")} onAdd={onChannel} />
        <ul className="space-y-0.5">
          {channels.map((r) => (
            <li key={r.id}>
              <button type="button" aria-current={r.id === open ? "page" : undefined} onClick={() => onRoom(r.id)} className={row(r.id === open)}>
                <Icon name={r.kind === "private" ? "lock" : "hash"} className={cn("h-[18px] w-[18px] shrink-0", r.id === open ? "text-brand-600" : "text-fg/55")} />
                <bdi className={cn("min-w-0 flex-1 truncate", r.unread > 0 && !r.muted && "font-semibold")}>{roomName(team, r)}</bdi>
                {r.muted && <Icon name="volumeOff" className="h-3.5 w-3.5 shrink-0 text-fg/45" />}
                <Count room={r} />
              </button>
            </li>
          ))}
        </ul>
        <SideTitle label={tr("Messages directs")} add={tr("Nouveau message")} onAdd={onMessage} />
        <ul className="space-y-0.5">
          {directs.map((r) => (
            <li key={r.id}>
              <button type="button" aria-current={r.id === open ? "page" : undefined} onClick={() => onRoom(r.id)} className={row(r.id === open)}>
                <RoomIcon team={team} room={r} size={26} />
                <bdi className={cn("min-w-0 flex-1 truncate", r.unread > 0 && "font-semibold")}>{roomName(team, r)}</bdi>
                {r.muted && <Icon name="volumeOff" className="h-3.5 w-3.5 shrink-0 text-fg/45" />}
                <Count room={r} />
              </button>
            </li>
          ))}
          {people.map((p) => (
            <li key={p.key}>
              <button type="button" onClick={() => onPerson(p.key)} className={row(false)}>
                <Face name={p.name} photo={p.photo} online={p.online} size={26} />
                <bdi className="min-w-0 flex-1 truncate text-fg/75">{p.name}</bdi>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </aside>
  );
}

function SideTitle({ label, add, onAdd }: { label: string; add: string; onAdd: () => void }) {
  return (
    <div className="mb-1 mt-4 flex items-center justify-between ps-3">
      <h2 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-fg/50 rtl:text-xs rtl:tracking-normal">{label}</h2>
      <IconButton icon="plus" label={add} onClick={onAdd} />
    </div>
  );
}

/* ---------------------------------------------------------------- phones */

function PhoneList({ team, onRoom, onPerson, onChannel, onMessage, hidden }: ListProps & { hidden: boolean }) {
  const [q, setQ] = useState("");
  const [searching, setSearching] = useState(false);
  const { channels, directs, people } = useLists(team, searching ? q : "");
  const me = personOf(team, team.me);
  const admin = useMyAdmin();
  const crew = team.people.filter((p) => !isMe(team, p.key)).sort((a, b) => Number(b.online) - Number(a.online));
  const card = "divide-y divide-fg/[0.06] overflow-hidden rounded-2xl border border-fg/[0.07] bg-surface";
  return (
    <div className="flex min-w-0 flex-1 flex-col" inert={hidden}>
      <header className="app-head app-bar-space shrink-0">
        <div className={phoneBarCls}>
          {searching ? (
            <>
              <IconButton icon="back" label={tr("Retour")} onClick={() => (setSearching(false), setQ(""))} className="h-10 w-10 shrink-0 [&_svg]:h-5 [&_svg]:w-5 rtl:[&_svg]:rotate-180" />
              <SearchInput autoFocus value={q} onChange={setQ} placeholder={tr("Rechercher…")} aria-label={tr("Rechercher")} className="flex-1" />
            </>
          ) : (
            <PhoneBar
              start={
                <Go to={team.me[0] === "u" ? "/admin" : "/mail"} title="PSIPROD" className="grid h-10 w-10 shrink-0 place-items-center">
                  <LogoMark className="h-7 w-7" />
                </Go>
              }
              search={tr("Rechercher")}
              onSearch={() => setSearching(true)}
              account={
                <Go to={team.me[0] === "u" ? "/admin/account" : "/mail/settings"} title={tr("Compte")} className="grid h-10 w-10 shrink-0 place-items-center rounded-full">
                  <Face name={me?.name ?? "?"} photo={me?.photo} size={32} />
                </Go>
              }
              bell={admin && <AdminBell me={admin} />}
              assistant={admin?.features.includes("assistant") && <AssistantButton />}
            />
          )}
        </div>
      </header>
      <main className="under-tabs under-tabs-scroll min-h-0 flex-1 overflow-y-auto px-4 pb-28 pt-4">
        <h1 className="text-[32px] font-bold leading-10 tracking-tight">{tr("Chat")}</h1>
        {!searching && crew.length > 0 && <Crew people={crew} onPerson={onPerson} className="mt-4" />}
        {channels.length > 0 && <h2 className="mb-2 mt-6 font-semibold">{tr("Canaux")}</h2>}
        <div className={channels.length ? card : ""}>
          {channels.map((r) => (
            <PhoneRow key={r.id} team={team} r={r} onRoom={onRoom} />
          ))}
        </div>
        {(directs.length > 0 || people.length > 0) && <h2 className="mb-2 mt-6 font-semibold">{tr("Messages directs")}</h2>}
        <div className={directs.length || people.length ? card : ""}>
          {directs.map((r) => (
            <PhoneRow key={r.id} team={team} r={r} onRoom={onRoom} />
          ))}
          {people.map((p) => (
            <button key={p.key} type="button" onClick={() => onPerson(p.key)} className="flex w-full items-center gap-3 px-4 py-3 text-start active:bg-fg/[0.05]">
              <Face name={p.name} photo={p.photo} online={p.online} size={44} />
              <span className="min-w-0">
                <bdi className="block truncate text-[15px] font-semibold">{p.name}</bdi>
                <span className="block truncate text-sm text-fg/60">{tr("Dites bonjour")} 👋</span>
              </span>
            </button>
          ))}
        </div>
        {!channels.length && !directs.length && !people.length && <p className="py-12 text-center text-sm text-fg/60">{tr("Aucun résultat.")}</p>}
      </main>
      {!hidden && (
        <CreateButton
          icon={<Icon name="plus" className="h-5 w-5" />}
          label={tr("Créer")}
          menu={(close) =>
            [
              { icon: "chat", label: "Nouveau message", run: onMessage },
              { icon: "hash", label: "Nouveau canal", run: onChannel },
            ].map((m) => (
              <button key={m.label} type="button" role="menuitem" onClick={() => (close(), m.run())} className="flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-start hover:bg-brand/10">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-brand/10 text-brand-600">
                  <Icon name={m.icon} />
                </span>
                <span className="text-[17px] font-medium">{tr(m.label)}</span>
              </button>
            ))
          }
        />
      )}
    </div>
  );
}

function PhoneRow({ team, r, onRoom }: { team: Team; r: Room; onRoom: (id: number) => void }) {
  return (
    <button type="button" onClick={() => onRoom(r.id)} className="flex w-full items-center gap-3 px-4 py-3 text-start active:bg-fg/[0.05]">
      <RoomIcon team={team} room={r} size={44} />
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline gap-2">
          <bdi className="min-w-0 flex-1 truncate text-[15px] font-semibold">{roomName(team, r)}</bdi>
          {r.last && <span className="shrink-0 text-xs tabular-nums text-fg/55">{when(r.last.at)}</span>}
        </span>
        <span className="flex items-center gap-2">
          <span className={cn("min-w-0 flex-1 truncate text-sm", r.unread ? "font-medium text-fg" : "text-fg/60")}>{preview(team, r)}</span>
          {r.muted && <Icon name="volumeOff" className="h-3.5 w-3.5 shrink-0 text-fg/45" />}
          <Count room={r} />
        </span>
      </span>
    </button>
  );
}
