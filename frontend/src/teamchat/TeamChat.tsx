import { useEffect, useState, type ReactNode } from "react";
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from "react-router";
import { applyUiLang, tr, uiLang, uiLocale, useUiLang } from "../admin/i18n";
import { Icon } from "../admin/icons";
import { useTheme } from "../admin/theme";
import { FeedbackProvider, IconButton, Spinner, useFeedback } from "../admin/ui";
import { Logo, LogoMark } from "../components/Logo";
import { ClearSearch } from "../components/ClearSearch";
import { phoneBarCls } from "../components/PhoneBar";
import { ApiError, api } from "../lib/api";
import { inApp } from "../lib/app-mode";
import { useGoBack } from "../lib/go-back";
import { appSignIn } from "../lib/sign-in";
import { useMyAdmin } from "../lib/my-admin";
import { useSplash } from "../lib/splash";
import { cn, menuLine } from "../lib/utils";
import { openCall } from "../lib/ring";
import { useWide } from "../suite/SuiteShell";
import { Conversation } from "./Conversation";
import { Details, Found, SearchIn, Shared, Stars, useFound } from "./Details";
import { NewChannel, NewMessage } from "./dialogs";
import { Forward } from "./Forward";
import { Frame } from "./Frame";
import { useHold } from "./hold";
import { Menu, type Spot } from "./Menu";
import { timeOf } from "./MessageRow";
import { Face, RoomIcon, callWord, fileWord, isMe, nameOf, otherOf, personOf, glance, roomName, titleOf } from "./people";
import type { Message, Room, Team } from "./types";
import { useTeam } from "./useTeam";
import { Viewer } from "./Viewer";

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

/** Pages of a conversation, over it on phones and beside it on computers: /chat/12/info, /chat/12/info/u5, /chat/12/media… */
const VIEWS = ["info", "media", "stars", "search"];

function Page() {
  const { pathname } = useLocation();
  const [, , first = "", view = "", who = ""] = pathname.split("/");
  const open = /^\d+$/.test(first) ? Number(first) : 0;
  /** All the stars, or the archived conversations. */
  const shelf = first === "stars" || first === "archived" ? first : "";
  const [params, setParams] = useSearchParams();
  const thread = Number(params.get("thread")) || 0;
  const { team, load } = useTeam(open);
  const [goal, setGoal] = useState(0);
  const [forward, setForward] = useState<{ items: Message[]; done: () => void } | null>(null);
  /** An emptied conversation is read again from the server. */
  const [cleared, setCleared] = useState(0);
  const [seen, setSeen] = useState<{ list: Message[]; id: number } | null>(null);
  const navigate = useNavigate();
  const goBack = useGoBack();
  const wide = useWide();
  const fb = useFeedback();
  const [dialog, setDialog] = useState<"" | "message" | "channel">("");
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

  // On computers only a column changes: the page does not slide.
  const visit = (path: string) => void navigate(path, wide ? { viewTransition: false } : undefined);
  const go = (id: number) => {
    setDialog("");
    visit(id ? `/chat/${id}` : "/chat");
  };
  const roomWith = async (person: string) => (await api<{ id: number }>("team-chat/direct", { method: "POST", json: { person } })).id;
  /** `who`: the conversation, or a colleague. */
  const call = async (who: Room | string, video: boolean) => {
    if (typeof who !== "string" && who.kind !== "direct") {
      const n = who.kind === "public" ? team.people.length : who.members.length;
      if (!(await fb.confirm({ title: tr("Appeler #{name} ?", { name: roomName(team, who) }), text: tr("Le téléphone de {n} membres va sonner.", { n: n - 1 }), confirmLabel: "Appeler" }))) return;
    }
    try {
      const id = typeof who === "string" ? await roomWith(who) : who.id;
      const { code } = await api<{ code: string }>(`team-chat/rooms/${id}/call`, { method: "POST", json: { video } });
      openCall(code, video, id);
    } catch (e) {
      fb.error(e instanceof ApiError && e.status === 409 ? new Error("Personne à appeler ici.") : e);
    }
  };
  const direct = async (person: string) => {
    try {
      const id = await roomWith(person);
      await load();
      go(id);
    } catch (e) {
      fb.error(e);
    }
  };
  /** Opens a message where it was written. */
  const toMessage = (m: Message) => {
    setSeen(null);
    setGoal(m.id);
    visit(`/chat/${m.room}`);
  };
  const change = (r: Room, json: unknown) => void api(`team-chat/rooms/${r.id}`, { method: "PATCH", json }).then(load, fb.error);
  const clear = (r: Room) => {
    const own = r.kind === "direct";
    void fb
      .confirm({ title: own ? "Supprimer la discussion ?" : "Vider la discussion ?", text: own ? "Ses messages disparaissent chez vous seulement. Si on vous écrit, elle revient vide." : "Ses messages disparaissent chez vous seulement.", confirmLabel: own ? "Supprimer" : "Vider", danger: true })
      .then(async (ok) => {
        if (!ok) return;
        await api(`team-chat/rooms/${r.id}/clear`, { method: "POST", json: {} }).then(async () => {
          await load();
          setCleared((n) => n + 1);
          if (r.id === open) void navigate("/chat", { replace: true });
        }, fb.error);
      });
  };
  const room = team.rooms.find((r) => r.id === open);
  // Computers always show a conversation: the first channel when none is chosen.
  const shown = room ?? (wide && !open ? team.rooms.find((r) => r.name === "general") ?? team.rooms[0] : undefined);
  const back = () => void goBack(shown ? `/chat/${shown.id}` : "/chat");
  const list = { onChange: change, onClear: clear, onFound: toMessage, onShelf: (s: string) => visit(`/chat/${s}`), team, open: shown?.id ?? 0, onRoom: go, onPerson: (k: string) => void direct(k), onMessage: () => setDialog("message") };

  return (
    <div className="team-chat flex h-dvh overflow-hidden bg-canvas text-fg">
      {wide ? <SideList {...list} /> : <PhoneList {...list} hidden={!!room} />}
      {shown && (wide || room) ? (
        <Conversation
          key={`${shown.id}-${cleared}`}
          team={team}
          room={shown}
          thread={view ? 0 : thread}
          wide={wide}
          goal={goal}
          onGoal={setGoal}
          onThread={(id) => (id ? setParams({ thread: String(id) }) : setParams({}, { replace: true }))}
          onBack={() => go(0)}
          onCall={(video) => void call(shown, video)}
          onView={(v) => visit(`/chat/${shown.id}/${v}`)}
          onPerson={(k) => visit(`/chat/${shown.id}/info/${personOf(team, k)?.key ?? k}`)}
          onForward={(items, done) => setForward({ items, done })}
          onClear={clear}
          onChanged={load}
          onGone={() => (void load(), go(0))}
          onRead={() => void load()}
        />
      ) : (
        wide && !shelf && <Center>{tr("Cette conversation n'est plus disponible.")}</Center>
      )}
      {shown && VIEWS.includes(view) && (
        <Side key={`${shown.id}-${view}-${who}`} view={view} {...{ team, room: shown, wide }} onBack={back} onGo={toMessage} onOpen={(items, id) => setSeen({ list: items, id })}>
          <Details
            {...{ team, room: shown, wide }}
            person={who ? personOf(team, who) : undefined}
            onView={(v) => visit(`/chat/${shown.id}/${v}`)}
            onBack={back}
            onPerson={(k) => visit(`/chat/${shown.id}/info/${k}`)}
            onMessage={(k) => void direct(k)}
            onCall={(k, video) => void call(k || shown, video)}
            onRoom={go}
            onChanged={load}
            onClear={clear}
            onLeft={() => void load().then(() => navigate("/chat", { replace: true }))}
          />
        </Side>
      )}
      {shelf === "stars" && <Stars team={team} wide={wide} onBack={back} onGo={toMessage} />}
      {shelf === "archived" && !wide && <Archived {...list} onBack={back} />}
      {seen && <Viewer team={team} list={seen.list} start={seen.id} onClose={() => setSeen(null)} onShow={toMessage} onForward={(m) => (setSeen(null), setForward({ items: [m], done: () => {} }))} />}
      {forward && (
        <Forward
          team={team}
          items={forward.items}
          onClose={() => setForward(null)}
          onDone={(id) => {
            forward.done();
            setForward(null);
            void load().then(() => id && id !== shown?.id && go(id));
          }}
        />
      )}
      {dialog === "message" && <NewMessage team={team} onClose={() => setDialog("")} onPerson={(k) => void direct(k)} onChannel={() => setDialog("channel")} />}
      {dialog === "channel" && <NewChannel team={team} onClose={() => setDialog("")} onMade={(id) => void load().then(() => go(id))} />}
    </div>
  );
}

type SideProps = { view: string; team: Team; room: Room; wide: boolean; onBack: () => void; onGo: (m: Message) => void; onOpen: (list: Message[], id: number) => void; children: ReactNode };
function Side({ view, onOpen, children, ...rest }: SideProps) {
  return view === "media" ? <Shared {...rest} onOpen={onOpen} /> : view === "stars" ? <Stars {...rest} /> : view === "search" ? <SearchIn {...rest} /> : children;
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

type ListProps = {
  team: Team;
  open: number;
  onRoom: (id: number) => void;
  onPerson: (key: string) => void;
  onMessage: () => void;
  onChange: (r: Room, json: unknown) => void;
  onClear: (r: Room) => void;
  onFound: (m: Message) => void;
  onShelf: (name: "stars" | "archived") => void;
};

/** Every conversation in one list, the latest first, then the colleagues never written to. */
function useLists(team: Team, q: string, filter: Filter) {
  const has = (...s: string[]) => s.join(" ").toLowerCase().includes(q.trim().toLowerCase());
  const known = new Set(team.rooms.filter((r) => r.kind === "direct" && !r.gone).map((r) => personOf(team, otherOf(team, r))?.key));
  return {
    rooms: team.rooms
      .filter((r) => !r.gone && (filter === "archived" ? r.archived : !r.archived || !!q.trim()))
      .filter((r) => (filter === "all" || filter === "archived" || (filter === "unread" ? r.unread > 0 : r.kind !== "direct")) && has(roomName(team, r), r.about))
      .sort((a, b) => b.pinned - a.pinned || (b.last?.at ?? 0) - (a.last?.at ?? 0) || Number(b.name === "general") - Number(a.name === "general") || roomName(team, a).localeCompare(roomName(team, b))),
    people: filter === "all" ? team.people.filter((p) => !isMe(team, p.key) && !known.has(p.key) && has(p.name, p.email)) : [],
  };
}

type Filter = "all" | "unread" | "channels" | "archived";
const FILTERS: [Filter, string][] = [
  ["all", "Toutes"],
  ["unread", "Non lues"],
  ["channels", "Canaux"],
];

function Filters({ team, value, onChange }: { team: Team; value: Filter; onChange: (f: Filter) => void }) {
  const unread = team.rooms.filter((r) => r.unread > 0 && !r.archived).length;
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
function Chats({ team, open, onRoom, onPerson, onChange, onClear, onFound, onShelf, q, filter }: Omit<ListProps, "onMessage"> & { q: string; filter: Filter }) {
  const { rooms, people } = useLists(team, q, filter);
  const found = useFound(filter === "all" ? q : "");
  const [menu, setMenu] = useState<{ room: Room; at: Spot } | null>(null);
  const archived = team.rooms.filter((r) => r.archived && !r.gone);
  const line = "group flex w-full items-center gap-3 px-4 text-start active:bg-fg/[0.06] lg:rounded-2xl lg:px-3 lg:hover:bg-fg/[0.05]";
  const text = "min-w-0 flex-1 border-b border-fg/[0.07] py-3 group-last:border-0 lg:border-0";
  const messages = found?.items ?? [];
  const nothing = !rooms.length && !people.length && !messages.length;
  const r = menu?.room;
  return (
    <div>
      {filter === "all" && !q && archived.length > 0 && (
        <button type="button" onClick={() => onShelf("archived")} className={line}>
          <span className="grid w-[50px] shrink-0 place-items-center text-fg/60">
            <Icon name="archive" className="h-5 w-5" />
          </span>
          <span className={cn(text, "flex items-center gap-2")}>
            <span className="flex-1 text-[15px] font-semibold">{tr("Archivées")}</span>
            <span className="text-xs tabular-nums text-fg/60">{archived.length}</span>
          </span>
        </button>
      )}
      {nothing && <p className="px-6 py-12 text-center text-sm text-fg/60">{tr(filter === "unread" && !q ? "Vous avez tout lu." : filter === "archived" && !q ? "Aucune conversation archivée." : "Aucun résultat.")}</p>}
      {rooms.map((x) => (
        <Line key={x.id} current={x.id === open} onOpen={() => onRoom(x.id)} onMenu={(at) => setMenu({ room: x, at })} className={cn(line, x.id === open && "bg-fg/[0.08]")}>
          <RoomIcon team={team} room={x} size={50} />
          <span className={text}>
            <span className="flex items-baseline gap-2">
              <bdi className="min-w-0 flex-1 truncate text-base font-semibold">{roomName(team, x)}</bdi>
              {x.last && <span className={cn("shrink-0 text-xs tabular-nums", x.unread && !x.muted ? "font-semibold text-brand-600" : "text-fg/55")}>{when(x.last.at)}</span>}
            </span>
            <span className="mt-0.5 flex h-5 items-center gap-2">
              <span className={cn("min-w-0 flex-1 truncate text-sm", x.unread ? "text-fg" : "text-fg/60", x.last?.deleted && "italic")}>{preview(team, x)}</span>
              {x.muted && <Icon name="volumeOff" className="h-3.5 w-3.5 shrink-0 text-fg/45" />}
              {x.pinned > 0 && <Icon name="pushpin" className="h-3.5 w-3.5 shrink-0 text-fg/45" />}
              <Count room={x} />
            </span>
          </span>
        </Line>
      ))}
      {people.map((p) => (
        <button key={p.key} type="button" onClick={() => onPerson(p.key)} className={line}>
          <Face name={p.name} photo={p.photo} online={p.online} size={50} />
          <span className={text}>
            <bdi className="block truncate text-base font-semibold">{p.name}</bdi>
            <span className="mt-0.5 block truncate text-sm text-fg/60">{titleOf(p) || `${tr("Dites bonjour")} 👋`}</span>
          </span>
        </button>
      ))}
      {messages.length > 0 && (
        <section>
          <h2 className="px-4 pb-1 pt-5 text-sm font-semibold text-fg/65 lg:px-3">{tr("Messages")}</h2>
          {messages.map((m) => (
            <Found key={m.id} team={team} m={m} q={found?.q} room={team.rooms.find((x) => x.id === m.room)} onClick={() => onFound(m)} />
          ))}
        </section>
      )}
      {menu && r && (
        <Menu
          at={menu.at}
          onClose={() => setMenu(null)}
          items={[
            { icon: "pushpin", label: tr(r.pinned ? "Désépingler" : "Épingler"), run: () => onChange(r, { pinned: !r.pinned }) },
            ...(r.unread ? [] : [{ icon: "chat", label: tr("Marquer comme non lue"), run: () => onChange(r, { unread: true }) }]),
            { icon: r.muted ? "bell" : "volumeOff", label: tr(r.muted ? "Réactiver les notifications" : "Couper les notifications"), run: () => onChange(r, { muted: !r.muted }) },
            { icon: "archive", label: tr(r.archived ? "Désarchiver" : "Archiver"), run: () => onChange(r, { archived: !r.archived }) },
            { icon: "trash", red: true, label: tr(r.kind === "direct" ? "Supprimer la discussion" : "Vider la discussion"), run: () => onClear(r) },
          ]}
        />
      )}
    </div>
  );
}

/** A conversation of the list: a press opens it, a longer one (or the right button of the mouse) shows its menu. */
function Line({ current, onOpen, onMenu, className, children }: { current: boolean; onOpen: () => void; onMenu: (at: Spot) => void; className: string; children: ReactNode }) {
  const hold = useHold(onMenu);
  return (
    <button type="button" {...hold} aria-current={current ? "page" : undefined} onClick={onOpen} className={cn(className, "select-none [-webkit-touch-callout:none]")}>
      {children}
    </button>
  );
}

/** Archived conversations, on phones. */
function Archived({ onBack, onMessage: _, ...list }: ListProps & { onBack: () => void }) {
  return (
    <Frame wide={false} title={tr("Archivées")} onBack={onBack}>
      <div className="min-h-0 flex-1 overflow-y-auto pb-8 pt-2">
        <Chats {...list} q="" filter="archived" />
      </div>
    </Frame>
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
  const c = r.last.call;
  if (c) return `${c.video ? "🎥" : "📞"} ${callWord(c, isMe(team, r.last.person)).title}`;
  const what = r.last.deleted ? tr("Message supprimé") : glance(team, r.last.body) || fileWord({ name: r.last.file, mime: r.last.mime });
  const who = isMe(team, r.last.person) ? tr("Vous") : r.kind === "direct" ? "" : nameOf(team, r.last.person).split(" ")[0];
  return who ? `${who}${tr(" : ")}${what}` : what;
}
const when = (at: number) => (new Date(at).toDateString() === new Date().toDateString() ? timeOf(at) : new Date(at).toLocaleDateString(uiLocale(), { day: "numeric", month: "short" }));

/* ------------------------------------------------------------- computers */

function SideList(list: ListProps) {
  const { team, onMessage, onShelf } = list;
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
        <IconButton icon="star" label={tr("Messages importants")} onClick={() => onShelf("stars")} className="ms-auto h-10 w-10 rounded-full" />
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
        {filter === "archived" ? (
          <button type="button" onClick={() => setFilter("all")} className="flex h-8 items-center gap-2 rounded-full px-2 text-sm font-semibold hover:bg-fg/[0.06]">
            <Icon name="back" className="h-4 w-4" /> {tr("Archivées")}
          </button>
        ) : (
          <Filters team={team} value={filter} onChange={setFilter} />
        )}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-6">
        <Chats {...list} onShelf={(name) => (name === "archived" ? setFilter("archived") : onShelf(name))} q={q} filter={filter} />
      </div>
    </aside>
  );
}

/* ---------------------------------------------------------------- phones */

function PhoneList({ hidden, ...list }: ListProps & { hidden: boolean }) {
  const { team, onMessage, onShelf } = list;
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
        <div className="flex items-center ps-4 pe-2">
          <h1 className="flex-1 text-[32px] font-bold leading-10 tracking-tight">{tr("Chat")}</h1>
          <IconButton icon="star" label={tr("Messages importants")} onClick={() => onShelf("stars")} className="h-11 w-11 rounded-full [&_svg]:h-[22px] [&_svg]:w-[22px]" />
        </div>
        <div className="px-4 pb-2 pt-3">
          <Filters team={team} value={filter} onChange={setFilter} />
        </div>
        <Chats {...list} q={q} filter={filter} />
      </main>
    </div>
  );
}
