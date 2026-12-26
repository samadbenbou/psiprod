import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { tr, trn, uiLocale } from "../admin/i18n";
import { Icon } from "../admin/icons";
import { Button, IconButton, Modal, Spinner, useFeedback } from "../admin/ui";
import { ToLatest } from "../components/ToLatest";
import { ApiError, api } from "../lib/api";
import { cn } from "../lib/utils";
import { Composer } from "./Composer";
import { isMedia } from "./Details";
import { BACK, FULL, HEAD } from "./Frame";
import { Menu, under, type Spot } from "./Menu";
import { MessageRow, Ticks, bubbleCls, type RowActions, type Way } from "./MessageRow";
import { Face, RoomIcon, fileWord, glance, isMe, nameOf, otherOf, personOf, plainText, presence, roomName, titleOf } from "./people";
import type { Message, Outgoing, Person, Room, Team } from "./types";
import { usePoll, waitFor } from "./useTeam";
import { Viewer } from "./Viewer";

const CALL = "h-11 w-10 shrink-0 rounded-full lg:w-11 [&_svg]:h-[21px] [&_svg]:w-[21px]";
/** The same person goes on within this time: one photo for all. */
const JOIN_MS = 5 * 60_000;
/** Changes asked again each time: two of them may have been written in the other order. */
const OVERLAP = 4;

type Reads = [person: string, last: number][];
type Page = { items: Message[]; more: boolean; rev: number; last: number; reads: Reads; pins: Message[]; typing: string[] };
type Waiting = { id: number; parent: number | null; body: string; file: string; url?: string; /** Part of a large file that has left, in percent. */ done?: number };

type Props = {
  team: Team;
  room: Room;
  thread: number;
  wide: boolean;
  /** A message to show, wherever it is in the conversation. */
  goal: number;
  onGoal: (id: number) => void;
  onThread: (id: number) => void;
  onBack: () => void;
  onView: (view: string) => void;
  onCall: (video: boolean) => void;
  onPerson: (key: string) => void;
  onForward: (items: Message[], done: () => void) => void;
  onClear: (room: Room) => void;
  onChanged: () => Promise<unknown>;
  onGone: () => void;
  onRead: () => void;
};

export function Conversation({ team, room, thread, wide, goal, onGoal, onThread, onBack, onView, onCall, onPerson, onForward, onClear, onChanged, onGone, onRead }: Props) {
  const fb = useFeedback();
  const base = `team-chat/rooms/${room.id}`;
  const [all, setAll] = useState<Map<number, Message>>(new Map());
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [more, setMore] = useState(false);
  const [reads, setReads] = useState<Reads>([]);
  const [waiting, setWaiting] = useState<Waiting[]>([]);
  const [open, setOpen] = useState(0);
  const [typing, setTyping] = useState<string[]>([]);
  const [quote, setQuote] = useState<Message | null>(null);
  const [chosen, setChosen] = useState<Set<number> | null>(null);
  const [deleting, setDeleting] = useState<Message[] | null>(null);
  const [info, setInfo] = useState(0);
  const [menu, setMenu] = useState<Spot | null>(null);
  const [over, setOver] = useState(false);
  const drop = useRef<((files: File[]) => void) | null>(null);
  /** The first messages not read yet, marked by a line that stays while the room is open. */
  const [fresh] = useState(room.unread);
  const told = useRef({ onGone, onRead });
  told.current = { onGone, onRead };
  const at = useRef({ rev: 0, last: 0, read: 0, oldest: 0, news: Date.now(), /** Opening it is enough for "read", also when it was put back to "unread" by hand. */ opened: false });

  const add = useCallback((items: Message[]) => {
    if (!items.length) return;
    setAll((old) => {
      const next = new Map(old);
      let changed = false;
      for (const m of items) {
        if ((next.get(m.id)?.rev ?? -1) >= m.rev) continue;
        next.set(m.id, m);
        changed = true;
      }
      return changed ? next : old;
    });
  }, []);

  /** Messages this person no longer sees. */
  const forget = (ids: number[]) =>
    setAll((old) => {
      const next = new Map(old);
      for (const id of ids) next.delete(id);
      return next;
    });

  /** Tells the server how far this person has read. */
  const read = useCallback(() => {
    const s = at.current;
    if (document.visibilityState !== "visible" || (s.last <= s.read && s.opened)) return;
    s.opened = true;
    s.read = s.last;
    api(`${base}/read`, { method: "POST", json: { id: s.last } }).then(() => told.current.onRead(), () => (s.read = 0));
  }, [base]);

  const first = useCallback(async () => {
    try {
      const p = await api<Page>(`${base}/messages`);
      Object.assign(at.current, { rev: p.rev, last: p.last, oldest: p.items[0]?.id ?? 0 });
      add([...p.pins, ...p.items]);
      setMore(p.more);
      setReads(p.reads);
      setTyping(p.typing);
      setReady(true);
      setFailed(false);
      read();
    } catch (e) {
      if (e instanceof ApiError && [401, 403, 404].includes(e.status)) return told.current.onGone();
      setFailed(true);
    }
  }, [add, base, read]);
  useEffect(() => void first(), [first]);

  usePoll(
    async () => {
      if (!ready) return first();
      const p = await api<{ items: Message[]; reads: Reads; typing: string[] }>(`${base}/messages?since=${Math.max(0, at.current.rev - OVERLAP)}`).catch((e) => {
        if (e instanceof ApiError && [401, 404].includes(e.status)) onGone();
        throw e;
      });
      const s = at.current;
      const rev = Math.max(s.rev, ...p.items.map((m) => m.rev));
      if (rev > s.rev || p.typing.length) s.news = Date.now();
      s.rev = rev;
      s.last = Math.max(s.last, ...p.items.map((m) => m.id));
      add(p.items);
      setReads(p.reads);
      setTyping(p.typing);
      read();
    },
    () => waitFor(Date.now() - at.current.news),
  );

  useEffect(() => {
    if (!thread) return;
    api<{ items: Message[] }>(`${base}/messages?thread=${thread}`).then((r) => add(r.items), () => {});
  }, [add, base, thread]);

  const list = useMemo(() => [...all.values()].sort((a, b) => a.id - b.id), [all]);
  // A change to an old message arrives before the messages around it are loaded: it waits for them.
  const main = list.filter((m) => !m.parent && m.id >= at.current.oldest);
  const pins = list.filter((m) => m.pinned > 0).sort((a, b) => a.pinned - b.pinned);
  const root = all.get(thread);
  const answers = thread ? list.filter((m) => m.parent === thread && !m.deleted) : [];

  /* Scrolling: stays at the end while messages arrive, and in place when older ones are added. */
  const older = async () => {
    const el = box.current;
    if (!el || loading.current) return;
    loading.current = true;
    try {
      const p = await api<Page>(`${base}/messages?before=${at.current.oldest}`);
      keep.current = el.scrollHeight - el.scrollTop;
      if (p.items[0]) at.current.oldest = p.items[0].id;
      add(p.items);
      setMore(p.more);
    } catch (e) {
      fb.error(e);
    }
    loading.current = false;
  };
  /* To a message: loaded first when it is older than those on the screen, then lit for a moment. */
  const toGoal = useRef(onGoal);
  toGoal.current = onGoal;
  useEffect(() => {
    if (!goal || !ready) return;
    const m = all.get(goal);
    if (m?.parent) {
      toGoal.current(0);
      return onThread(m.parent);
    }
    if (m && m.id >= at.current.oldest) {
      const show = (smooth: boolean) => document.getElementById(`m-${goal}`)?.scrollIntoView({ block: "center", behavior: smooth ? "smooth" : "auto" });
      show(false);
      // Pictures above it may still arrive.
      window.setTimeout(() => show(true), 450);
      document.getElementById(`m-${goal}`)?.animate([{ backgroundColor: "color-mix(in oklab, var(--color-brand) 28%, transparent)" }, { backgroundColor: "transparent" }], { duration: 2200, easing: "ease-in" });
      return toGoal.current(0);
    }
    if (loading.current) return;
    loading.current = true;
    void (async () => {
      try {
        const p = await api<Page>(`${base}/messages?before=${at.current.oldest}&from=${goal}`);
        if (p.items[0]) at.current.oldest = p.items[0].id;
        add(p.items);
        setMore(p.more);
        if (!p.items.some((x) => x.id === goal)) {
          // An answer inside a thread, or a message that is gone.
          const found = m ?? (await api<{ items: Message[] }>(`${base}/messages?thread=${goal}`)).items[0];
          toGoal.current(0);
          if (found?.parent) onThread(found.parent);
          else fb.error(new Error("Ce message n'est plus disponible."));
        }
      } catch (e) {
        toGoal.current(0);
        fb.error(e);
      }
      loading.current = false;
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [goal, ready, all]);

  const box = useRef<HTMLDivElement>(null);
  const loading = useRef(false);
  const keep = useRef(0);

  const send = async (m: Outgoing, parent: number | null) => {
    const id = -Date.now();
    at.current.news = Date.now();
    const { url, blob, ...file } = m.file ?? { name: "", mime: "" };
    const answered = parent ? null : quote;
    setWaiting((w) => [...w, { id, parent, body: m.body, file: file.name, url: file.mime.startsWith("image/") ? url : undefined }]);
    if (!parent) setQuote(null);
    try {
      const key = blob && (await store(`${base}/upload`, file.name, blob, (done) => setWaiting((w) => w.map((x) => (x.id === id ? { ...x, done } : x)))));
      const { item } = await api<{ item: Message }>(`${base}/messages`, { method: "POST", json: { body: m.body, parent, quote: answered?.id, file: m.file && { ...file, key } } });
      add([item]);
      return true;
    } catch (e) {
      if (answered) setQuote((q) => q ?? answered);
      fb.error(e instanceof ApiError && e.status === 429 ? new Error("Trop de messages à la fois. Attendez un instant.") : e);
      return false;
    } finally {
      setWaiting((w) => w.filter((x) => x.id !== id));
    }
  };
  const change = (m: Message, path: string, options: { method: string; json?: unknown }) => {
    at.current.news = Date.now();
    return api<{ item: Message }>(`team-chat/messages/${m.id}${path}`, options).then((r) => add([r.item]));
  };
  /** Stars are mine alone: the number of the message does not change. */
  const star = (m: Message) =>
    api<{ item: Message }>(`team-chat/messages/${m.id}/star`, { method: "POST", json: {} }).then((r) => setAll((old) => new Map(old).set(m.id, r.item)), fb.error);
  const toggle = (m: Message) =>
    setChosen((old) => {
      const next = new Set(old);
      if (!next.delete(m.id)) next.add(m.id);
      return next.size ? next : null;
    });
  const drown = async (items: Message[], everybody: boolean) => {
    setDeleting(null);
    setChosen(null);
    try {
      if (everybody) for (const m of items) await change(m, "", { method: "DELETE" });
      else {
        const ids = items.map((m) => m.id);
        await api("team-chat/hide", { method: "POST", json: { ids } });
        forget(ids);
      }
      onRead();
    } catch (e) {
      fb.error(e);
    }
  };
  const actions: RowActions = {
    onReact: (m, emoji) => void change(m, "/react", { method: "POST", json: { emoji } }).catch(fb.error),
    onThread: (m) => onThread(m.id),
    onEdit: (m, body) =>
      change(m, "", { method: "PATCH", json: { body } }).catch((e) => {
        fb.error(e);
        throw e;
      }),
    onQuote: setQuote,
    onForward: (m) => onForward([m], () => {}),
    onStar: (m) => void star(m),
    onPin: (m) => void change(m, "/pin", { method: "POST", json: {} }).catch(fb.error),
    onInfo: (m) => setInfo(m.id),
    onSelect: toggle,
    onDelete: (m) => setDeleting([m]),
    onOpen: (m) => setOpen(m.id),
    onPerson,
    onCall,
    onGo: onGoal,
    onLoaded: () => window.dispatchEvent(new Event("team-chat-grown")),
  };

  const inThread: RowActions = { ...actions, onQuote: undefined, onPin: undefined, onSelect: undefined, onThread: undefined };
  const picked = chosen ? main.filter((m) => chosen.has(m.id)) : [];
  const shown = list.filter(isMedia);

  const name = roomName(team, room);
  const other = room.kind === "direct" ? personOf(team, otherOf(team, room)) : undefined;
  const crowd = room.kind === "public" ? team.people.length : room.members.length;
  const writing = typing.filter((k) => !isMe(team, k));
  const sub = writing.length
    ? room.kind === "direct"
      ? tr("écrit…")
      : tr("{name} écrit…", { name: nameOf(team, writing[0]).split(" ")[0] })
    : room.kind === "direct"
      ? (other && (presence(other) || titleOf(other) || other.email)) || ""
      : room.about || tr("{n} membres", { n: crowd });

  // Read by everybody who follows the conversation.
  const readers = reads.filter(([p]) => !isMe(team, p));
  const crowdOf = team.people.filter((p) => !isMe(team, p.key) && (room.kind === "public" || p.keys.some((k) => room.members.includes(k))));
  const wayOf = (m: Message): Way => (readers.length > 0 && readers.every(([, n]) => n >= m.id) ? "read" : crowdOf.length > 0 && crowdOf.every((p) => p.seen >= m.at || readers.some(([k, n]) => p.keys.includes(k) && n >= m.id)) ? "there" : "sent");
  // In a channel, who has read my last message.
  const lastMine = [...main].reverse().find((m) => isMe(team, m.person));
  const seenBy = lastMine && main[main.length - 1] === lastMine ? reads.filter(([p, n]) => !isMe(team, p) && n >= lastMine.id).map(([p]) => nameOf(team, p)) : [];

  const others = main.filter((m) => !isMe(team, m.person));
  const line = fresh > 0 && others.length ? others[Math.max(0, others.length - fresh)].id : 0;
  const [mark, setMark] = useState(0);
  useEffect(() => {
    if (ready) setMark((old) => old || line);
    // Only once, with what was not read when the room was opened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  const pending = (parent: number | null) =>
    waiting
      .filter((w) => w.parent === parent)
      .map((w) => (
        <div key={w.id} className="mt-0.5 flex justify-end px-3 opacity-60 lg:px-8">
          <div className={cn(bubbleCls(true), "max-w-[82%] text-[15px] lg:max-w-[65%]")}>
            {w.url && <img src={w.url} alt="" className="mb-1 max-h-72 rounded-xl" />}
            {(w.body || !w.url) && <p dir="auto" className="whitespace-pre-wrap break-words [overflow-wrap:anywhere]">{plainText(team, w.body) || w.file}</p>}
            <span className="block text-end text-[11px] tabular-nums">{tr("Envoi…")}{w.done !== undefined && ` ${w.done} %`}</span>
          </div>
        </div>
      ));

  return (
    <>
      <section
        aria-label={name}
        className={wide ? "relative flex min-w-0 flex-1 flex-col" : FULL}
        data-fit=""
        inert={!wide && !!thread}
        onDragOver={(e) => e.dataTransfer.types.includes("Files") && (e.preventDefault(), setOver(true))}
        onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setOver(false)}
        onDrop={(e) => {
          if (!e.dataTransfer.files.length) return;
          e.preventDefault();
          setOver(false);
          drop.current?.([...e.dataTransfer.files]);
        }}
      >
        {over && <div className="pointer-events-none absolute inset-3 z-20 grid place-items-center rounded-3xl border-2 border-dashed border-brand bg-canvas/90 text-lg font-semibold text-brand-600">{tr("Déposez vos fichiers ici")}</div>}
        {chosen ? (
          <header className={cn(HEAD, "lg:px-6")}>
            <IconButton icon="x" label={tr("Annuler")} onClick={() => setChosen(null)} className={BACK} />
            <span className="text-[17px] font-bold">{trn(chosen.size, "{n} sélectionné", "{n} sélectionnés")}</span>
          </header>
        ) : (
          <header className={cn(HEAD, "lg:gap-3 lg:px-6")}>
            {!wide && <IconButton icon="back" label={tr("Retour")} onClick={onBack} className={BACK} />}
            <button type="button" onClick={() => onView("info")} className="flex min-w-0 flex-1 items-center gap-3 rounded-2xl p-1 text-start lg:-ms-1">
              <RoomIcon team={team} room={room} size={40} />
              <span className="min-w-0">
                <bdi className="block truncate text-[17px] font-bold leading-6">{name}</bdi>
                <span className={cn("block truncate text-[13px]", writing.length ? "font-medium text-brand-600" : "text-fg/60")}>{sub}</span>
              </span>
            </button>
            {room.muted && <Icon name="volumeOff" className="h-4 w-4 shrink-0 text-fg/50 max-sm:hidden" />}
            <IconButton icon="phone" label={tr("Appel audio")} onClick={() => onCall(false)} className={CALL} />
            <IconButton icon="video" label={tr("Appel vidéo")} onClick={() => onCall(true)} className={CALL} />
            {wide && <IconButton icon="search" label={tr("Rechercher")} onClick={() => onView("search")} className="h-11 w-11 shrink-0 rounded-full" />}
            <IconButton icon="more" label={tr("Plus")} aria-haspopup="menu" onClick={(e) => setMenu(under(e.currentTarget))} className="h-11 w-9 shrink-0 rounded-full lg:w-11" />
          </header>
        )}
        {menu && (
          <Menu
            at={menu}
            onClose={() => setMenu(null)}
            items={[
              { icon: room.kind === "direct" ? "team" : "info", label: tr(room.kind === "direct" ? "Voir le profil" : "Infos du canal"), run: () => onView("info") },
              { icon: "search", label: tr("Rechercher"), run: () => onView("search") },
              { icon: "media", label: tr("Médias, documents et liens"), run: () => onView("media") },
              { icon: "star", label: tr("Messages importants"), run: () => onView("stars") },
              { icon: "checkCircle", label: tr("Sélectionner des messages"), run: () => setChosen(new Set()) },
              { icon: room.muted ? "bell" : "volumeOff", label: tr(room.muted ? "Réactiver les notifications" : "Couper les notifications"), run: () => void api(`team-chat/rooms/${room.id}`, { method: "PATCH", json: { muted: !room.muted } }).then(onChanged, fb.error) },
              { icon: "trash", red: true, label: tr(room.kind === "direct" ? "Supprimer la discussion" : "Vider la discussion"), run: () => onClear(room) },
            ]}
          />
        )}
        {pins.length > 0 && <Pins team={team} pins={pins} onGo={onGoal} />}
        <Scroller box={box} keep={keep} count={main.length + waiting.length} onTop={more ? () => void older() : undefined}>
          {!ready ? (
            <div className="grid min-h-60 place-items-center">
              {failed ? (
                <button type="button" onClick={() => void first()} className="rounded-full bg-brand px-5 py-2.5 text-sm font-semibold text-white">
                  {tr("Réessayer")}
                </button>
              ) : (
                <Spinner />
              )}
            </div>
          ) : (
            <>
              {more ? (
                <button type="button" onClick={() => void older()} className="mx-auto block rounded-full px-4 py-2 text-[13px] font-semibold text-brand-600">
                  {tr("Messages précédents")}
                </button>
              ) : (
                <div className="px-4 pb-2 pt-8 lg:px-6">
                  <RoomIcon team={team} room={room} size={56} />
                  <h2 className="mt-3 text-xl font-bold">
                    <bdi>{name}</bdi>
                  </h2>
                  <p className="mt-1 text-sm text-fg/60">{room.kind === "direct" ? tr("Cette conversation n'est visible que par vous deux.") : room.kind === "private" ? tr("Canal privé : seuls ses membres le voient.") : tr("Toute l'équipe peut lire et écrire ici.")}</p>
                </div>
              )}
              {main.map((m, i) => {
                const prev = main[i - 1];
                const day = !prev || new Date(prev.at).toDateString() !== new Date(m.at).toDateString();
                const unread = m.id === mark;
                return (
                  <div key={m.id}>
                    {day && (
                      <p className="mt-4 text-center">
                        <span className="inline-block rounded-full bg-surface px-3 py-1 text-xs font-medium text-fg/65 shadow-sm first-letter:uppercase">{dayName(m.at)}</span>
                      </p>
                    )}
                    {unread && (
                      <p className="mt-3 text-center">
                        <span className="inline-block rounded-full bg-brand px-3 py-1 text-xs font-semibold text-white">{tr("Nouveaux")}</span>
                      </p>
                    )}
                    <MessageRow team={team} m={m} direct={room.kind === "direct"} way={wayOf(m)} joined={!day && !unread && !!prev && prev.person === m.person && m.at - prev.at < JOIN_MS} chosen={chosen ? chosen.has(m.id) : undefined} actions={actions} />
                  </div>
                );
              })}
              {pending(null)}
              {room.kind !== "direct" && seenBy.length > 0 && (
                <p className="truncate px-4 pt-1 text-end text-xs text-fg/55 lg:px-6">
                  {tr("Vu par {names}", { names: seenBy.slice(0, 3).join(", ") + (seenBy.length > 3 ? ` +${seenBy.length - 3}` : "") })}
                </p>
              )}
            </>
          )}
        </Scroller>
        {chosen ? (
          <div className="flex shrink-0 items-center justify-around border-t border-fg/[0.07] bg-surface px-3 py-2.5">
            {(
              [
                ["trash", "Supprimer", () => setDeleting(picked)],
                ["star", "Marquer comme important", () => (setChosen(null), void Promise.all(picked.filter((m) => !m.starred && !m.deleted && !m.call).map(star)))],
                ["copy", "Copier le texte", () => (setChosen(null), void navigator.clipboard?.writeText(picked.map((m) => plainText(team, m.body)).filter(Boolean).join("\n")))],
                ["forward", "Transférer", () => onForward(picked.filter((m) => !m.deleted && !m.call), () => setChosen(null))],
              ] as const
            ).map(([icon, label, run]) => (
              <IconButton key={icon} icon={icon} label={tr(label)} disabled={!picked.length || (icon !== "trash" && picked.every((m) => m.deleted || m.call))} onClick={run} className="h-12 w-12 rounded-full disabled:opacity-40 [&_svg]:h-6 [&_svg]:w-6" />
            ))}
          </div>
        ) : (
          <Composer key={room.id} team={team} room={room} slot={String(room.id)} placeholder={wide ? tr("Message à {name}", { name }) : tr("Message")} quote={quote} onQuoteEnd={() => setQuote(null)} onTyping={() => void api(`${base}/typing`, { method: "POST", json: {} }).catch(() => {})} onSend={(m) => send(m, null)} drop={drop} />
        )}
      </section>

      {thread > 0 && (
        <aside aria-label={tr("Fil")} className={wide ? "flex w-[380px] shrink-0 flex-col border-s border-fg/[0.07]" : cn(FULL, "z-50")} data-fit="">
          <header className="flex h-16 shrink-0 items-center gap-2 border-b border-fg/[0.07] bg-surface px-2 lg:bg-canvas lg:ps-5">
            {!wide && <IconButton icon="back" label={tr("Retour")} onClick={() => onThread(0)} className={BACK} />}
            <span className="min-w-0 flex-1">
              <span className="block text-[17px] font-bold leading-6">{tr("Fil")}</span>
              <bdi className="block truncate text-[13px] text-fg/60">{name}</bdi>
            </span>
            {wide && <IconButton icon="x" label={tr("Fermer")} onClick={() => onThread(0)} />}
          </header>
          <Scroller key={thread} count={answers.length + waiting.length}>
            {root ? (
              <>
                <MessageRow team={team} m={root} direct={room.kind === "direct"} way={wayOf(root)} threaded actions={inThread} />
                <div className="mx-4 my-3 h-px bg-fg/[0.08] lg:mx-6" />
                {answers.map((m, i) => (
                  <MessageRow key={m.id} team={team} m={m} direct={room.kind === "direct"} way={wayOf(m)} threaded joined={i > 0 && answers[i - 1].person === m.person && m.at - answers[i - 1].at < JOIN_MS} actions={inThread} />
                ))}
                {pending(thread)}
              </>
            ) : (
              <div className="grid min-h-60 place-items-center">
                <Spinner />
              </div>
            )}
          </Scroller>
          <Composer key={thread} team={team} room={room} slot={`${room.id}-${thread}`} placeholder={tr("Répondre…")} onSend={(m) => send(m, thread)} />
        </aside>
      )}
      {open > 0 && <Viewer team={team} list={shown} start={open} onClose={() => setOpen(0)} onForward={(m) => (setOpen(0), onForward([m], () => {}))} />}
      {info > 0 && all.has(info) && <Readers team={team} m={all.get(info)!} people={crowdOf} read={(p) => reads.some(([k, n]) => p.keys.includes(k) && n >= info)} onClose={() => setInfo(0)} />}
      {deleting && (
        <Modal open center size="sm" title={trn(deleting.length, "Supprimer {n} message ?", "Supprimer {n} messages ?")} onClose={() => setDeleting(null)}>
          <div className="space-y-2">
            {deleting.every((m) => !m.deleted && (team.admin || isMe(team, m.person))) && (
              <Button variant="danger" className="w-full" onClick={() => void drown(deleting, true)}>{tr("Supprimer pour tout le monde")}</Button>
            )}
            <Button variant="danger" className="w-full" onClick={() => void drown(deleting, false)}>{tr("Supprimer pour moi")}</Button>
            <Button className="w-full" onClick={() => setDeleting(null)}>{tr("Annuler")}</Button>
          </div>
        </Modal>
      )}
    </>
  );
}

function dayName(at: number) {
  const day = (t: number) => new Date(t).setHours(0, 0, 0, 0);
  const ago = Math.round((day(Date.now()) - day(at)) / 86_400_000);
  return ago === 0 ? tr("Aujourd'hui") : ago === 1 ? tr("Hier") : new Date(at).toLocaleDateString(uiLocale(), { weekday: "long", day: "numeric", month: "long" });
}

/** The messages: at the end while new ones arrive, unless something older is being read. */
function Scroller({ box, keep, count, onTop, children }: { box?: React.RefObject<HTMLDivElement | null>; keep?: React.RefObject<number>; count: number; onTop?: () => void; children: ReactNode }) {
  const own = useRef<HTMLDivElement>(null);
  const ref = box ?? own;
  const inner = useRef<HTMLDivElement>(null);
  const atEnd = useRef(true);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (keep?.current) {
      el.scrollTop = el.scrollHeight - keep.current;
      keep.current = 0;
    } else if (atEnd.current) el.scrollTop = el.scrollHeight;
  }, [ref, keep, count]);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const stay = () => atEnd.current && (el.scrollTop = el.scrollHeight);
    // The keyboard opens, a picture has arrived.
    const size = new ResizeObserver(stay);
    size.observe(el);
    // What it holds grows too: a message takes more room than its "sending" bubble, a picture arrives.
    if (inner.current) size.observe(inner.current);
    window.addEventListener("team-chat-grown", stay);
    return () => {
      size.disconnect();
      window.removeEventListener("team-chat-grown", stay);
    };
  }, [ref]);
  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <div
        ref={ref}
        role="log"
        onScroll={(e) => {
          const el = e.currentTarget;
          atEnd.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
          if (el.scrollTop < 60) onTop?.();
        }}
        className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain pb-4"
      >
        <div ref={inner} className="min-h-full">{children}</div>
      </div>
      <ToLatest list={ref} label={tr("Derniers messages")} />
    </div>
  );
}

/** Messages everybody keeps at hand: the last one, then the one before at each press. */
function Pins({ team, pins, onGo }: { team: Team; pins: Message[]; onGo: (id: number) => void }) {
  const [back, setBack] = useState(0);
  const m = pins[pins.length - 1 - (back % pins.length)];
  return (
    <button type="button" onClick={() => (onGo(m.id), setBack((n) => n + 1))} className="flex h-12 shrink-0 items-center gap-3 border-b border-fg/[0.07] bg-surface px-4 text-start lg:px-8">
      <Icon name="pushpin" className="h-[18px] w-[18px] shrink-0 text-brand-600" />
      <span dir="auto" className="min-w-0 flex-1 truncate text-sm">{glance(team, m.body) || (m.file && fileWord(m.file))}</span>
      {pins.length > 1 && <span className="shrink-0 text-xs tabular-nums text-fg/60">{pins.length - (back % pins.length)}/{pins.length}</span>}
    </button>
  );
}

/** Who has read a message, and who has not yet. */
function Readers({ team, m, people, read, onClose }: { team: Team; m: Message; people: Person[]; read: (p: Person) => boolean; onClose: () => void }) {
  const groups: [string, Way, Person[]][] = [
    ["Lu par", "read", people.filter(read)],
    ["Distribué à", "there", people.filter((p) => !read(p) && p.seen >= m.at)],
    ["Pas encore reçu", "sent", people.filter((p) => !read(p) && p.seen < m.at)],
  ];
  return (
    <Modal open onClose={onClose} title={tr("Qui l'a lu")} size="sm">
      <p dir="auto" className="line-clamp-3 rounded-xl bg-fg/[0.05] px-3 py-2 text-sm">{plainText(team, m.body) || (m.file && fileWord(m.file))}</p>
      {groups.map(([label, way, list]) =>
        list.length ? (
          <section key={way} className="mt-4">
            <h4 className="flex items-center gap-2 text-sm font-semibold text-fg/65"><Ticks way={way} /> {tr(label)}</h4>
            <ul className="mt-1.5">
              {list.map((p) => (
                <li key={p.key} className="flex items-center gap-3 py-1.5">
                  <Face name={p.name} photo={p.photo} size={36} />
                  <bdi className="min-w-0 flex-1 truncate text-[15px]">{p.name}</bdi>
                </li>
              ))}
            </ul>
          </section>
        ) : null,
      )}
    </Modal>
  );
}

/** Sends a large file to the storage and gives its key. */
async function store(path: string, name: string, blob: Blob, onPart: (percent: number) => void) {
  const slot = await api<{ key: string; url: string; headers: Record<string, string> }>(path, { method: "POST", json: { name, mime: blob.type, size: blob.size } });
  // fetch() does not tell how much has left.
  await new Promise<void>((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open("PUT", slot.url);
    for (const [k, v] of Object.entries(slot.headers)) x.setRequestHeader(k, v);
    x.upload.onprogress = (e) => e.lengthComputable && onPart(Math.min(99, Math.round((e.loaded / e.total) * 100)));
    x.onload = () => (x.status < 300 ? resolve() : reject(new Error("L'envoi du fichier a échoué. Réessayez.")));
    x.onerror = () => reject(new Error("L'envoi du fichier a échoué. Réessayez."));
    x.send(blob);
  });
  return slot.key;
}
