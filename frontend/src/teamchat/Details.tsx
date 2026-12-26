import { useEffect, useState, type ReactNode } from "react";
import { useNavigate } from "react-router";
import { tr, trn, uiLang, uiLocale } from "../admin/i18n";
import { Icon } from "../admin/icons";
import { Button, Field, IconButton, Input, Modal, Spinner, Textarea, formatBytes, useFeedback } from "../admin/ui";
import { ClearSearch } from "../components/ClearSearch";
import { Photo } from "../components/Photo";
import { SlideTabs } from "../components/SlideTabs";
import { api } from "../lib/api";
import { cn } from "../lib/utils";
import { Frame } from "./Frame";
import { FileBadge, saveFile, timeOf } from "./MessageRow";
import { Picker, toggled } from "./dialogs";
import { Face, RoomIcon, fileWord, isMe, nameOf, otherOf, personOf, glance, presence, roomName, titleOf } from "./people";
import type { Message, Person, Room, Team } from "./types";

const LINK = /https?:\/\/[^\s<>"]+[^\s<>".,;:!?)\]]/g;
export const isMedia = (m: Message) => /^(image|video)\//.test(m.file?.mime ?? "");
const isDoc = (m: Message) => !!m.file && !isMedia(m);
const linksOf = (m: Message) => m.body.match(LINK) ?? [];

/** Messages from the server, once. `undefined` while they load. */
function useItems(path: string | null) {
  const fb = useFeedback();
  const [items, setItems] = useState<Message[] | undefined>();
  useEffect(() => {
    let alive = true;
    setItems(undefined);
    if (path) api<{ items: Message[] }>(path).then((r) => alive && setItems(r.items), (e) => alive && (fb.error(e), setItems([])));
    return () => void (alive = false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path]);
  return [items, setItems] as const;
}

const Center = ({ children }: { children: ReactNode }) => <div className="grid min-h-40 place-items-center p-8 text-center text-sm text-fg/60">{children}</div>;
const Card = ({ children }: { children: ReactNode }) => <div className="divide-y divide-fg/[0.07] overflow-hidden rounded-2xl bg-surface">{children}</div>;

const lineCls = "flex min-h-13 w-full items-center gap-3.5 px-4 py-2.5 text-start";
function Row({ icon, label, note, end, red, onClick, href }: { icon: string; label: ReactNode; note?: ReactNode; end?: ReactNode; red?: boolean; onClick?: () => void; href?: string }) {
  const body = (
    <>
      <Icon name={icon} className={cn("h-5 w-5 shrink-0", !red && "text-fg/60")} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px]">{label}</span>
        {note && <span className="block truncate text-xs text-fg/60">{note}</span>}
      </span>
      {end ?? (onClick && !red && <Icon name="chevronRight" className="h-4 w-4 shrink-0 text-fg/40" />)}
    </>
  );
  const cls = cn(lineCls, red && "text-brand-600", (onClick || href) && "hover:bg-fg/[0.04] active:bg-fg/[0.06]");
  return href ? <a href={href} className={cls}>{body}</a> : onClick ? <button type="button" onClick={onClick} className={cls}>{body}</button> : <div className={cls}>{body}</div>;
}

function SwitchRow({ icon, label, on, onChange }: { icon: string; label: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={() => onChange(!on)} className={cn(lineCls, "hover:bg-fg/[0.04]")}>
      <Icon name={icon} className="h-5 w-5 shrink-0 text-fg/60" />
      <span className="min-w-0 flex-1 truncate text-[15px]">{label}</span>
      <span className={cn("relative h-7 w-12 shrink-0 rounded-full transition-colors", on ? "bg-brand" : "bg-fg/20")}>
        <span className={cn("absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-[inset-inline-start]", on ? "start-[22px]" : "start-0.5")} />
      </span>
    </button>
  );
}

function Act({ icon, label, onClick }: { icon: string; label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex min-w-0 flex-1 flex-col items-center gap-1.5 rounded-2xl bg-surface px-1 py-3 text-[13px] font-medium hover:bg-fg/[0.05] active:bg-fg/[0.08]">
      <Icon name={icon} className="h-[22px] w-[22px] text-brand-600" />
      <span className="w-full truncate text-center">{label}</span>
    </button>
  );
}

/** Photo over the whole screen. */
function BigPhoto({ name, src, onClose }: { name: string; src: string; onClose: () => void }) {
  return (
    <Modal open center size="sm" title={name} onClose={onClose}>
      <Photo src={src} alt={name} fallback={null} className="mx-auto aspect-square w-full rounded-xl object-cover" />
    </Modal>
  );
}

/** How to reach a colleague. */
function Contact({ p, onMail }: { p: Person; onMail: () => void }) {
  return (
    <Card>
      {titleOf(p) && <Row icon="briefcase" label={<bdi>{titleOf(p)}</bdi>} note={tr("Fonction")} />}
      {p.phone && <Row icon="phone" label={<bdi dir="ltr">{p.phone}</bdi>} note={tr("Téléphone")} href={`tel:${p.phone.replace(/[^+\d]/g, "")}`} />}
      <Row icon="mail" label={<bdi dir="ltr">{p.email}</bdi>} note={tr("E-mail")} onClick={onMail} />
    </Card>
  );
}

type RoomActions = {
  /** Another page of this conversation. */
  onView: (view: string) => void;
  onBack: () => void;
  onPerson: (key: string) => void;
  onMessage: (key: string) => void;
  /** A colleague of the channel, or "" for the conversation itself. */
  onCall: (key: string, video: boolean) => void;
  onRoom: (id: number) => void;
  onChanged: () => Promise<unknown>;
  onClear: (room: Room) => void;
  onLeft: () => void;
};

/** Profile of a colleague, or what a channel is: the way to everything that was shared there. */
export function Details({ team, room, person, wide, ...on }: { team: Team; room: Room; /** Somebody of the channel, not the channel itself. */ person?: Person; wide: boolean } & RoomActions) {
  const fb = useFeedback();
  const navigate = useNavigate();
  const [dialog, setDialog] = useState<"" | "edit" | "add" | "photo">("");
  const direct = room.kind === "direct";
  const p = person ?? (direct ? personOf(team, otherOf(team, room)) : undefined);
  const [shared] = useItems(person ? null : `team-chat/rooms/${room.id}/media`);
  const media = shared?.filter(isMedia) ?? [];
  const me = !!p && isMe(team, p.key);
  const members = room.kind === "public" ? team.people : room.members.map((k) => personOf(team, k)).filter((x) => !!x);
  const common = p ? team.rooms.filter((r) => r.kind !== "direct" && (r.kind === "public" || r.members.some((k) => p.keys.includes(k)))) : [];
  const change = (json: unknown) => api(`team-chat/rooms/${room.id}`, { method: "PATCH", json }).then(on.onChanged, fb.error);
  const name = p?.name ?? roomName(team, room);
  // From their PSIPROD mailbox when they have one, else with the mail app of the device.
  const boxed = personOf(team, team.me)?.keys.some((k) => k[0] === "m");
  const mail = p && (boxed ? `/mail?write=${encodeURIComponent(p.email)}` : `mailto:${p.email}`);
  const write = () => void (mail && (boxed ? navigate(mail) : (window.location.href = mail)));

  const leave = () =>
    void fb.confirm({ title: "Quitter ce canal ?", text: "Un membre devra vous y ajouter pour revenir.", confirmLabel: "Quitter", danger: true }).then(async (ok) => {
      if (ok) await api(`team-chat/rooms/${room.id}`, { method: "PATCH", json: { remove: team.me } }).then(on.onLeft, fb.error);
    });
  const drop = () =>
    void fb.confirm({ title: "Supprimer ce canal ?", text: "Ses messages et ses fichiers sont supprimés pour toute l'équipe. C'est définitif.", confirmLabel: "Supprimer", danger: true }).then(async (ok) => {
      if (ok) await api(`team-chat/rooms/${room.id}`, { method: "DELETE" }).then(on.onLeft, fb.error);
    });
  const takeOut = (x: Person) =>
    void fb.confirm({ title: tr("Retirer {name} ?", { name: x.name }), confirmLabel: "Retirer", danger: true }).then((ok) => ok && change({ remove: x.key }));

  return (
    <Frame wide={wide} title={tr(p ? "Profil" : "Infos du canal")} onBack={on.onBack} action={!p && room.mine && <IconButton icon="edit" label={tr("Modifier")} onClick={() => setDialog("edit")} className="h-11 w-11 shrink-0 rounded-full" />}>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overflow-x-hidden overscroll-contain p-4 pb-[calc(2rem+env(safe-area-inset-bottom))]">
        <div className="flex flex-col items-center pt-3 text-center">
          {p ? (
            <button type="button" disabled={!p.photo} onClick={() => setDialog("photo")} aria-label={tr("Voir la photo")} className="rounded-full">
              <Face name={p.name} photo={p.photo} size={116} />
            </button>
          ) : (
            <RoomIcon team={team} room={room} size={104} />
          )}
          <h2 className="mt-4 max-w-full text-2xl font-bold leading-8 [overflow-wrap:anywhere]">
            <bdi>{name}</bdi>
          </h2>
          <p className={cn("mt-0.5 text-sm", p?.online ? "font-medium text-brand-600" : "text-fg/60")}>
            {p ? (me ? tr("Vous") : presence(p) || tr("Jamais connecté au chat")) : `${tr(room.kind === "private" ? "Canal privé" : "Ouvert à toute l'équipe")} · ${tr("{n} membres", { n: members.length })}`}
          </p>
          {!p && room.about && <p className="mt-2 max-w-sm whitespace-pre-wrap text-[15px]"><bdi>{room.about}</bdi></p>}
        </div>

        <div className="flex gap-2">
          {person && !me && <Act icon="chat" label={tr("Message")} onClick={() => on.onMessage(person.key)} />}
          {!me && <Act icon="phone" label={tr("Appeler")} onClick={() => on.onCall(person?.key ?? "", false)} />}
          {!me && <Act icon="video" label={tr("Vidéo")} onClick={() => on.onCall(person?.key ?? "", true)} />}
          {!person && <Act icon="search" label={tr("Rechercher")} onClick={() => on.onView("search")} />}
          {p && !me && <Act icon="mail" label={tr("E-mail")} onClick={write} />}
        </div>

        {p && <Contact p={p} onMail={write} />}

        {!person && (
          <Card>
            <div>
              <Row icon="media" label={tr("Médias, documents et liens")} end={<span className="flex items-center gap-1.5 text-sm text-fg/60">{shared?.length ?? ""}<Icon name="chevronRight" className="h-4 w-4 text-fg/40" /></span>} onClick={() => on.onView("media")} />
              {media.length > 0 && (
                <div className="grid grid-cols-4 gap-1.5 px-4 pb-3">
                  {media.slice(0, 4).map((m) => (
                    <Thumb key={m.id} m={m} onClick={() => on.onView("media")} />
                  ))}
                </div>
              )}
            </div>
            <Row icon="star" label={tr("Messages importants")} onClick={() => on.onView("stars")} />
          </Card>
        )}

        {!person && (
          <Card>
            <SwitchRow icon="bell" label={tr("Notifications")} on={!room.muted} onChange={(v) => void change({ muted: !v })} />
            <SwitchRow icon="pushpin" label={tr("Épingler en haut")} on={room.pinned > 0} onChange={(v) => void change({ pinned: v })} />
            <SwitchRow icon="archive" label={tr("Archiver")} on={room.archived} onChange={(v) => void change({ archived: v })} />
          </Card>
        )}

        {!p && (
          <section>
            <h3 className="px-1 pb-2 text-sm font-semibold text-fg/65">{tr("{n} membres", { n: members.length })}</h3>
            <Card>
              {room.kind === "private" && <Row icon="plus" label={tr("Ajouter des membres")} end={<span />} onClick={() => setDialog("add")} />}
              {members.map((x) => (
                <div key={x.key} className="flex items-center">
                  <button type="button" onClick={() => on.onPerson(x.key)} className={cn(lineCls, "min-w-0 flex-1 hover:bg-fg/[0.04]")}>
                    <Face name={x.name} photo={x.photo} online={x.online} size={40} />
                    <span className="min-w-0 flex-1">
                      <bdi className="block truncate text-[15px] font-medium">{x.name}</bdi>
                      <span className="block truncate text-xs text-fg/60">{isMe(team, x.key) ? tr("Vous") : titleOf(x) || x.email}</span>
                    </span>
                  </button>
                  {room.kind === "private" && room.mine && !isMe(team, x.key) && <IconButton icon="x" label={tr("Retirer {name}", { name: x.name })} onClick={() => takeOut(x)} className="me-2 h-10 w-10 shrink-0 rounded-full" />}
                </div>
              ))}
            </Card>
          </section>
        )}

        {p && !me && common.length > 0 && (
          <section>
            <h3 className="px-1 pb-2 text-sm font-semibold text-fg/65">{trn(common.length, "{n} canal en commun", "{n} canaux en commun")}</h3>
            <Card>
              {common.map((r) => (
                <button key={r.id} type="button" onClick={() => on.onRoom(r.id)} className={cn(lineCls, "hover:bg-fg/[0.04]")}>
                  <RoomIcon team={team} room={r} size={40} />
                  <bdi className="min-w-0 flex-1 truncate text-[15px] font-medium">{roomName(team, r)}</bdi>
                  <Icon name="chevronRight" className="h-4 w-4 text-fg/40" />
                </button>
              ))}
            </Card>
          </section>
        )}

        {!person && (
          <Card>
            <Row icon="trash" red label={tr(direct ? "Supprimer la discussion" : "Vider la discussion")} onClick={() => on.onClear(room)} />
            {room.kind === "private" && <Row icon="logout" red label={tr("Quitter le canal")} onClick={leave} />}
            {!direct && room.mine && room.name !== "general" && <Row icon="trash" red label={tr("Supprimer le canal")} onClick={drop} />}
          </Card>
        )}
      </div>
      {dialog === "photo" && p && <BigPhoto name={p.name} src={p.photo} onClose={() => setDialog("")} />}
      {dialog === "edit" && <EditRoom room={room} onClose={() => setDialog("")} onSave={(json) => change(json).then(() => setDialog(""))} />}
      {dialog === "add" && <AddPeople team={team} room={room} onClose={() => setDialog("")} onSave={(add) => change({ add }).then(() => setDialog(""))} />}
    </Frame>
  );
}

function EditRoom({ room, onClose, onSave }: { room: Room; onClose: () => void; onSave: (json: { name: string; about: string }) => Promise<unknown> }) {
  const [name, setName] = useState(room.name);
  const [about, setAbout] = useState(room.about);
  const [busy, setBusy] = useState(false);
  return (
    <Modal
      open
      onClose={onClose}
      title={tr("Modifier le canal")}
      size="sm"
      footer={
        <Button variant="primary" loading={busy} disabled={!name.trim()} onClick={() => (setBusy(true), void onSave({ name, about }).finally(() => setBusy(false)))}>
          {tr("Enregistrer")}
        </Button>
      }
    >
      <div className="space-y-4">
        {room.name !== "general" && (
          <Field label={tr("Nom du canal")} htmlFor="room-name">
            <Input id="room-name" value={name} maxLength={60} dir="auto" onChange={(e) => setName(e.target.value)} />
          </Field>
        )}
        <Field label={tr("Sujet (facultatif)")} htmlFor="room-about">
          <Textarea id="room-about" rows={3} value={about} maxLength={200} dir="auto" onChange={(e) => setAbout(e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}

function AddPeople({ team, room, onClose, onSave }: { team: Team; room: Room; onClose: () => void; onSave: (add: string[]) => Promise<unknown> }) {
  const [add, setAdd] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  return (
    <Modal
      open
      onClose={onClose}
      title={tr("Ajouter des membres")}
      size="sm"
      footer={
        <Button variant="primary" loading={busy} disabled={!add.length} onClick={() => (setBusy(true), void onSave(add).finally(() => setBusy(false)))}>
          {tr("Ajouter")}
        </Button>
      }
    >
      <Picker people={team.people.filter((p) => !p.keys.some((k) => room.members.includes(k)))} chosen={add} onPick={(p) => setAdd((l) => toggled(l, p.key))} />
    </Modal>
  );
}

/* ------------------------------------------------------- media, documents, links */

function Thumb({ m, onClick }: { m: Message; onClick: () => void }) {
  const src = `/api/team-chat/files/${m.file!.id}`;
  const video = m.file!.mime.startsWith("video/");
  return (
    <button type="button" onClick={onClick} aria-label={m.file!.name} className="relative aspect-square overflow-hidden rounded-lg bg-fg/[0.08]">
      {video ? <video src={`${src}#t=0.1`} preload="metadata" muted playsInline className="pointer-events-none h-full w-full object-cover" /> : <img src={src} alt="" loading="lazy" className="h-full w-full object-cover" />}
      {video && (
        <span className="absolute bottom-1.5 start-1.5 grid h-6 w-6 place-items-center rounded-full bg-ink/65 text-white">
          <svg viewBox="0 0 24 24" className="h-3 w-3" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z" /></svg>
        </span>
      )}
    </button>
  );
}

const monthOf = (at: number) => new Date(at).toLocaleDateString(uiLocale(), { month: "long", year: "numeric" });
type Tab = "media" | "docs" | "links";

export function Shared({ team, room, wide, onBack, onOpen, onGo }: { team: Team; room: Room; wide: boolean; onBack: () => void; onOpen: (list: Message[], id: number) => void; onGo: (m: Message) => void }) {
  const [items] = useItems(`team-chat/rooms/${room.id}/media`);
  const [tab, setTab] = useState<Tab>("media");
  const list = (items ?? []).filter(tab === "media" ? isMedia : tab === "docs" ? isDoc : (m) => linksOf(m).length > 0);
  const months = [...new Set(list.map((m) => monthOf(m.at)))];
  const empty = { media: "Aucune photo ni vidéo.", docs: "Aucun document.", links: "Aucun lien." }[tab];
  return (
    <Frame wide={wide} title={tr("Médias, documents et liens")} sub={roomName(team, room)} onBack={onBack}>
      <div className="shrink-0 px-4 pt-3">
        <SlideTabs label={tr("Médias, documents et liens")} value={tab} onChange={setTab} tabs={[["media", tr("Médias")], ["docs", tr("Documents")], ["links", tr("Liens")]]} className="h-11 text-sm" />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain p-4 pb-[calc(2rem+env(safe-area-inset-bottom))]">
        {!items ? (
          <Center><Spinner /></Center>
        ) : !list.length ? (
          <Center>{tr(empty)}</Center>
        ) : (
          months.map((month) => (
            <section key={month} className="mb-5">
              <h3 className="pb-2 text-sm font-semibold text-fg/65 first-letter:uppercase">{month}</h3>
              {tab === "media" ? (
                <div className="grid grid-cols-3 gap-1.5">
                  {list.filter((m) => monthOf(m.at) === month).map((m) => (
                    <Thumb key={m.id} m={m} onClick={() => onOpen([...list].reverse(), m.id)} />
                  ))}
                </div>
              ) : (
                <Card>
                  {list
                    .filter((m) => monthOf(m.at) === month)
                    .flatMap((m) =>
                      tab === "docs"
                        ? [
                            <div key={m.id} className="flex items-center gap-3 px-3 py-2.5">
                              <button type="button" onClick={() => saveFile(m.file!)} className="flex min-w-0 flex-1 items-center gap-3 text-start">
                                <FileBadge name={m.file!.name} />
                                <span className="min-w-0 flex-1">
                                  <bdi className="block truncate text-[15px] font-medium">{m.file!.name}</bdi>
                                  <span className="block truncate text-xs text-fg/60">{formatBytes(m.file!.size)} · {isMe(team, m.person) ? tr("Vous") : nameOf(team, m.person)}</span>
                                </span>
                              </button>
                              <IconButton icon="chat" label={tr("Voir dans la conversation")} onClick={() => onGo(m)} className="h-10 w-10 shrink-0 rounded-full" />
                            </div>,
                          ]
                        : linksOf(m).map((url, i) => (
                            <div key={`${m.id}-${i}`} className="flex items-center gap-3 px-3 py-2.5">
                              <a href={url} target="_blank" rel="noreferrer noopener" className="flex min-w-0 flex-1 items-center gap-3">
                                <span className="grid h-11 w-10 shrink-0 place-items-center rounded-lg bg-brand/12 text-brand-600"><Icon name="link" className="h-5 w-5" /></span>
                                <span className="min-w-0 flex-1" dir="ltr">
                                  <span className="block truncate text-[15px] font-medium">{url.split("/")[2]}</span>
                                  <span className="block truncate text-xs text-fg/60">{url}</span>
                                </span>
                              </a>
                              <IconButton icon="chat" label={tr("Voir dans la conversation")} onClick={() => onGo(m)} className="h-10 w-10 shrink-0 rounded-full" />
                            </div>
                          )),
                    )}
                </Card>
              )}
            </section>
          ))
        )}
      </div>
    </Frame>
  );
}

/* ------------------------------------------------------- search, important messages */

/** A message found somewhere: who, when, and what it says around the word. */
export function Found({ team, m, q, room, onClick }: { team: Team; m: Message; q?: string; /** Named when messages of several conversations are mixed. */ room?: Room; onClick: () => void }) {
  const p = personOf(team, m.person);
  const who = isMe(team, m.person) ? tr("Vous") : nameOf(team, m.person);
  const text = glance(team, m.body) || (m.file ? fileWord(m.file) : "");
  const at = q ? text.toLowerCase().indexOf(q.toLowerCase()) : -1;
  const cut = at > 30 ? at - 20 : 0;
  const day = new Date(m.at);
  return (
    <button type="button" onClick={onClick} className="flex w-full items-start gap-3 px-4 py-3 text-start hover:bg-fg/[0.04] active:bg-fg/[0.06] lg:rounded-2xl lg:px-3">
      {room ? <RoomIcon team={team} room={room} size={42} /> : <Face name={nameOf(team, m.person)} photo={p?.photo} size={42} />}
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline gap-2">
          <bdi className="min-w-0 flex-1 truncate text-[15px] font-semibold">{room ? roomName(team, room) : who}</bdi>
          <span className="shrink-0 text-xs tabular-nums text-fg/60">{day.toDateString() === new Date().toDateString() ? timeOf(m.at) : day.toLocaleDateString(uiLocale(), { day: "numeric", month: "short", year: day.getFullYear() === new Date().getFullYear() ? undefined : "numeric" })}</span>
        </span>
        <span dir="auto" className="mt-0.5 line-clamp-2 text-sm text-fg/65 [overflow-wrap:anywhere]">
          {room && room.kind !== "direct" && `${who}${tr(" : ")}`}
          {at < 0 ? (
            text
          ) : (
            <>
              {cut > 0 && "…"}
              {text.slice(cut, at)}
              <mark className="rounded bg-brand/20 text-fg">{text.slice(at, at + q!.length)}</mark>
              {text.slice(at + q!.length)}
            </>
          )}
        </span>
      </span>
    </button>
  );
}

/** Messages that hold these words, a moment after the last letter. `null`: nothing to search for yet. */
export function useFound(q: string, room?: number) {
  const words = q.trim();
  const [found, setFound] = useState<{ q: string; items: Message[] } | null>(null);
  useEffect(() => {
    if (words.length < 2) return setFound(null);
    let alive = true;
    const timer = window.setTimeout(() => {
      api<{ items: Message[] }>(`team-chat/search?q=${encodeURIComponent(words)}${room ? `&room=${room}` : ""}`).then(
        (r) => alive && setFound({ q: words, items: r.items }),
        () => alive && setFound({ q: words, items: [] }),
      );
    }, 250);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [words, room]);
  return found;
}

export function SearchIn({ team, room, wide, onBack, onGo }: { team: Team; room: Room; wide: boolean; onBack: () => void; onGo: (m: Message) => void }) {
  const [q, setQ] = useState("");
  const found = useFound(q, room.id);
  return (
    <Frame wide={wide} title={tr("Rechercher")} sub={roomName(team, room)} onBack={onBack}>
      <label className="mx-4 mt-3 flex h-12 shrink-0 items-center rounded-full bg-fg/[0.08] ps-4 pe-1.5 text-fg/65 focus-within:ring-2 focus-within:ring-brand">
        <Icon name="search" className="h-[18px] w-[18px] shrink-0" />
        <input type="search" autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={tr("Mot ou nom de fichier")} aria-label={tr("Rechercher")} className="h-full min-w-0 flex-1 bg-transparent px-3 text-base text-fg outline-none placeholder:text-fg/65" />
        <ClearSearch value={q} onClear={() => setQ("")} lang={uiLang()} className="h-9 w-9" />
      </label>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-8 pt-2 lg:px-2">
        {q.trim().length < 2 ? (
          <Center>{tr("Cherchez dans les messages et les fichiers de cette conversation.")}</Center>
        ) : !found ? (
          <Center><Spinner /></Center>
        ) : !found.items.length ? (
          <Center>{tr("Aucun résultat.")}</Center>
        ) : (
          found.items.map((m) => <Found key={m.id} team={team} m={m} q={found.q} onClick={() => onGo(m)} />)
        )}
      </div>
    </Frame>
  );
}

/** Messages kept with a star, of one conversation or of all. */
export function Stars({ team, room, wide, onBack, onGo }: { team: Team; room?: Room; wide: boolean; onBack: () => void; onGo: (m: Message) => void }) {
  const fb = useFeedback();
  const [items, setItems] = useItems(`team-chat/starred${room ? `?room=${room.id}` : ""}`);
  const drop = (m: Message) => api(`team-chat/messages/${m.id}/star`, { method: "POST", json: {} }).then(() => setItems((l) => l?.filter((x) => x.id !== m.id)), fb.error);
  return (
    <Frame wide={wide} title={tr("Messages importants")} sub={room && roomName(team, room)} onBack={onBack}>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-8 pt-2 lg:px-2">
        {!items ? (
          <Center><Spinner /></Center>
        ) : !items.length ? (
          <Center>{tr("Gardez un message ici : restez appuyé dessus, puis « Marquer comme important ».")}</Center>
        ) : (
          items.map((m) => (
            <div key={m.id} className="flex items-center">
              <div className="min-w-0 flex-1">
                <Found team={team} m={m} room={room ? undefined : team.rooms.find((r) => r.id === m.room)} onClick={() => onGo(m)} />
              </div>
              <IconButton icon="star" label={tr("Retirer des importants")} onClick={() => void drop(m)} className="me-2 h-10 w-10 shrink-0 rounded-full text-brand-600" />
            </div>
          ))
        )}
      </div>
    </Frame>
  );
}
