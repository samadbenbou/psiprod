import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { tr, uiLocale } from "../admin/i18n";
import { Icon } from "../admin/icons";
import { IconButton, Spinner, useFeedback } from "../admin/ui";
import { ApiError, api } from "../lib/api";
import { cn } from "../lib/utils";
import { Composer } from "./Composer";
import { MessageRow, bubbleCls, timeOf, type RowActions } from "./MessageRow";
import { RoomIcon, isMe, nameOf, otherOf, personOf, plainText, roomName } from "./people";
import type { Message, Outgoing, Room, Team } from "./types";
import { usePoll, waitFor } from "./useTeam";

/** The same person goes on within this time: one photo for all. */
const JOIN_MS = 5 * 60_000;
/** Changes asked again each time: two of them may have been written in the other order. */
const OVERLAP = 4;

type Reads = [person: string, last: number][];
type Page = { items: Message[]; more: boolean; rev: number; last: number; reads: Reads };
type Waiting = { id: number; parent: number | null; body: string; file: string };

/** Phones: over the whole screen, and as high as the keyboard leaves it (lib/keyboard.ts). */
const FULL = "fixed inset-0 z-40 flex flex-col bg-canvas";

export function Conversation({ team, room, thread, wide, onThread, onBack, onInfo, onGone, onRead }: { team: Team; room: Room; thread: number; wide: boolean; onThread: (id: number) => void; onBack: () => void; onInfo: () => void; onGone: () => void; onRead: () => void }) {
  const fb = useFeedback();
  const base = `team-chat/rooms/${room.id}`;
  const [all, setAll] = useState<Map<number, Message>>(new Map());
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [more, setMore] = useState(false);
  const [reads, setReads] = useState<Reads>([]);
  const [waiting, setWaiting] = useState<Waiting[]>([]);
  const [image, setImage] = useState<Message | null>(null);
  /** The first messages not read yet, marked by a line that stays while the room is open. */
  const [fresh] = useState(room.unread);
  const told = useRef({ onGone, onRead });
  told.current = { onGone, onRead };
  const at = useRef({ rev: 0, last: 0, read: 0, oldest: 0, news: Date.now() });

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

  /** Tells the server how far this person has read. */
  const read = useCallback(() => {
    const s = at.current;
    if (document.visibilityState !== "visible" || s.last <= s.read) return;
    s.read = s.last;
    api(`${base}/read`, { method: "POST", json: { id: s.last } }).then(() => told.current.onRead(), () => (s.read = 0));
  }, [base]);

  const first = useCallback(async () => {
    try {
      const p = await api<Page>(`${base}/messages`);
      Object.assign(at.current, { rev: p.rev, last: p.last, oldest: p.items[0]?.id ?? 0 });
      add(p.items);
      setMore(p.more);
      setReads(p.reads);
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
      const p = await api<{ items: Message[]; reads: Reads }>(`${base}/messages?since=${Math.max(0, at.current.rev - OVERLAP)}`).catch((e) => {
        if (e instanceof ApiError && [401, 404].includes(e.status)) onGone();
        throw e;
      });
      const s = at.current;
      const rev = Math.max(s.rev, ...p.items.map((m) => m.rev));
      if (rev > s.rev) s.news = Date.now();
      s.rev = rev;
      s.last = Math.max(s.last, ...p.items.map((m) => m.id));
      add(p.items);
      setReads(p.reads);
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
  const main = list.filter((m) => !m.parent && m.id >= at.current.oldest && (!m.deleted || m.answers.length > 0));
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
  const box = useRef<HTMLDivElement>(null);
  const loading = useRef(false);
  const keep = useRef(0);

  const send = async (m: Outgoing, parent: number | null) => {
    const id = -Date.now();
    at.current.news = Date.now();
    setWaiting((w) => [...w, { id, parent, body: m.body, file: m.file?.name ?? "" }]);
    try {
      const { item } = await api<{ item: Message }>(`${base}/messages`, { method: "POST", json: { ...m, parent } });
      add([item]);
      return true;
    } catch (e) {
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
  const actions: RowActions = {
    onReact: (m, emoji) => void change(m, "/react", { method: "POST", json: { emoji } }).catch(fb.error),
    onThread: (m) => onThread(m.id),
    onEdit: (m, body) =>
      change(m, "", { method: "PATCH", json: { body } }).catch((e) => {
        fb.error(e);
        throw e;
      }),
    onDelete: (m) => void fb.confirm({ title: "Supprimer ce message ?", text: "Il disparaît pour toute l'équipe.", confirmLabel: "Supprimer", danger: true }).then((ok) => (ok ? change(m, "", { method: "DELETE" }).catch(fb.error) : undefined)),
    onImage: setImage,
    onLoaded: () => window.dispatchEvent(new Event("team-chat-grown")),
  };

  const name = roomName(team, room);
  const other = room.kind === "direct" ? personOf(team, otherOf(team, room)) : undefined;
  const crowd = room.kind === "public" ? team.people.length : room.members.length;
  const sub = room.kind === "direct" ? (other?.online ? tr("En ligne") : other?.email) : room.about || tr("{n} membres", { n: crowd });

  // Read by everybody who follows the conversation.
  const readers = reads.filter(([p]) => !isMe(team, p));
  const seen = (m: Message) => readers.length > 0 && readers.every(([, n]) => n >= m.id);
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
            <p dir="auto" className="whitespace-pre-wrap break-words [overflow-wrap:anywhere]">{plainText(team, w.body) || w.file}</p>
            <span className="block text-end text-[11px]">{tr("Envoi…")}</span>
          </div>
        </div>
      ));

  return (
    <>
      <section aria-label={name} className={wide ? "flex min-w-0 flex-1 flex-col" : FULL} data-fit="" inert={!wide && !!thread}>
        <header className="flex h-16 shrink-0 items-center gap-2 border-b border-fg/[0.07] bg-surface px-2 lg:gap-3 lg:bg-canvas lg:px-6">
          {!wide && <IconButton icon="back" label={tr("Retour")} onClick={onBack} className="h-11 w-11 shrink-0 rounded-full [&_svg]:h-6 [&_svg]:w-6 rtl:[&_svg]:rotate-180" />}
          <button type="button" onClick={onInfo} className="flex min-w-0 flex-1 items-center gap-3 rounded-2xl p-1 text-start lg:-ms-1">
            <RoomIcon team={team} room={room} size={40} />
            <span className="min-w-0">
              <bdi className="block truncate text-[17px] font-bold leading-6">{name}</bdi>
              <span className="block truncate text-[13px] text-fg/60">{sub}</span>
            </span>
          </button>
          {room.muted && <Icon name="volumeOff" className="h-4 w-4 shrink-0 text-fg/50" />}
          <IconButton icon="more" label={tr("Détails")} onClick={onInfo} className="h-11 w-11 shrink-0 rounded-full" />
        </header>
        <Scroller box={box} keep={keep} count={main.length + waiting.length} onTop={more ? () => void older() : undefined}>
          {!ready ? (
            <div className="grid h-full place-items-center">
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
                    <MessageRow team={team} m={m} direct={room.kind === "direct"} seen={seen(m)} joined={!day && !unread && !!prev && prev.person === m.person && m.at - prev.at < JOIN_MS} actions={actions} />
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
        <Composer key={room.id} team={team} room={room} slot={String(room.id)} placeholder={tr("Message à {name}", { name })} onSend={(m) => send(m, null)} />
      </section>

      {thread > 0 && (
        <aside aria-label={tr("Fil")} className={wide ? "flex w-[380px] shrink-0 flex-col border-s border-fg/[0.07]" : cn(FULL, "z-50")} data-fit="">
          <header className="flex h-16 shrink-0 items-center gap-2 border-b border-fg/[0.07] bg-surface px-2 lg:bg-canvas lg:ps-5">
            {!wide && <IconButton icon="back" label={tr("Retour")} onClick={() => onThread(0)} className="h-11 w-11 rounded-full [&_svg]:h-6 [&_svg]:w-6 rtl:[&_svg]:rotate-180" />}
            <span className="min-w-0 flex-1">
              <span className="block text-[17px] font-bold leading-6">{tr("Fil")}</span>
              <bdi className="block truncate text-[13px] text-fg/60">{name}</bdi>
            </span>
            {wide && <IconButton icon="x" label={tr("Fermer")} onClick={() => onThread(0)} />}
          </header>
          <Scroller key={thread} count={answers.length + waiting.length}>
            {root ? (
              <>
                <MessageRow team={team} m={root} direct={room.kind === "direct"} seen={seen(root)} threaded actions={actions} />
                <div className="mx-4 my-3 h-px bg-fg/[0.08] lg:mx-6" />
                {answers.map((m, i) => (
                  <MessageRow key={m.id} team={team} m={m} direct={room.kind === "direct"} seen={seen(m)} threaded joined={i > 0 && answers[i - 1].person === m.person && m.at - answers[i - 1].at < JOIN_MS} actions={actions} />
                ))}
                {pending(thread)}
              </>
            ) : (
              <div className="grid h-full place-items-center">
                <Spinner />
              </div>
            )}
          </Scroller>
          <Composer key={thread} team={team} room={room} slot={`${room.id}-${thread}`} placeholder={tr("Répondre…")} onSend={(m) => send(m, thread)} />
        </aside>
      )}
      {image?.file && <Picture m={image} by={nameOf(team, image.person)} onClose={() => setImage(null)} />}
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
    window.addEventListener("team-chat-grown", stay);
    return () => {
      size.disconnect();
      window.removeEventListener("team-chat-grown", stay);
    };
  }, [ref]);
  return (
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
      {children}
    </div>
  );
}

function Picture({ m, by, onClose }: { m: Message; by: string; onClose: () => void }) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);
  const src = `/api/team-chat/files/${m.file!.id}`;
  const btn = "grid h-11 w-11 place-items-center rounded-full bg-white/15 text-white hover:bg-white/25";
  return (
    <div role="dialog" aria-modal="true" aria-label={m.file!.name} className="fixed inset-0 z-[120] flex flex-col bg-black">
      <div className="flex items-center gap-2 p-3 text-white">
        <span className="min-w-0 flex-1 px-2">
          <bdi className="block truncate font-semibold">{by}</bdi>
          <span className="block text-xs text-white/70">{timeOf(m.at)}</span>
        </span>
        <a href={`${src}?download=1`} download={m.file!.name} aria-label={tr("Télécharger")} className={btn}>
          <Icon name="download" />
        </a>
        <button type="button" autoFocus onClick={onClose} aria-label={tr("Fermer")} className={btn}>
          <Icon name="x" />
        </button>
      </div>
      <button type="button" tabIndex={-1} aria-hidden="true" onClick={onClose} className="grid min-h-0 flex-1 place-items-center p-3">
        <img src={src} alt={m.file!.name} className="max-h-full max-w-full object-contain" />
      </button>
    </div>
  );
}
