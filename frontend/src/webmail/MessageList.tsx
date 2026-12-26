import { useEffect, useRef, useState, type MouseEvent, type PointerEvent } from "react";
import { TOUCH_APP, useSwipeFrames, type SwipeAction } from "../lib/swipe";
import { cn, menuLine } from "../lib/utils";
import { CATEGORIES, FOLDER_COLOR } from "./colors";
import { I } from "../suite/icons";
import { LOCALES, useLang } from "../suite/lang";
import { Button, IconButton, Spinner } from "../suite/ui";
import { formatFull, formatTime } from "./format";
import { useT } from "./strings";
import type { Category, EmailRow, Filter, Folder, ListState, MailAction, Place } from "./types";

export const FILTERS: [Filter, string][] = [["all", "All mail"], ["unread", "Unread"], ["read", "Read"], ["starred", "Starred"]];
export const unreadOf = (m: EmailRow) => m.thread_unread ?? !m.is_read;

/** Actions offered for a selection, depending on the folder. */
export function actionsFor(place: Place): [MailAction, string, string][] {
  const f = place.folder;
  if (f === "trash") return [["restore", "restore", "Restore"], ["delete", "trash", "Delete forever"]];
  if (f === "drafts") return [["trash", "trash", "Move to trash"]];
  if (f === "scheduled") return [["trash", "trash", "Cancel sending and move to trash"]];
  const base: [MailAction, string, string][] = [["read", "mailOpen", "Mark as read"], ["unread", "mail", "Mark as unread"]];
  if (f === "spam") return [...base, ["not_spam", "shield", "Not spam"], ["trash", "trash", "Move to trash"]];
  if (f === "sent") return [["trash", "trash", "Move to trash"]];
  return [...base, f === "archive" || f === "custom" ? ["inbox", "inbox", "Move to inbox"] : ["archive", "archive", "Archive"], ["spam", "spam", "Report spam"], ["trash", "trash", "Move to trash"]];
}

/** An action has the colour of the folder where it puts the message. */
const ACTION_COLOR: Partial<Record<MailAction, string>> = { archive: FOLDER_COLOR.archive, spam: FOLDER_COLOR.spam, trash: FOLDER_COLOR.trash, delete: FOLDER_COLOR.trash, inbox: FOLDER_COLOR.inbox };

/** The actions as icons. Those in `named` are also written out, so that they are easy to find. */
export function ActionButtons({ actions, onAction, named = ["spam", "not_spam"] }: { actions: [MailAction, string, string][]; onAction: (a: MailAction) => void; named?: MailAction[] }) {
  const t = useT();
  return actions.map(([a, icon, label]) =>
    named.includes(a) ? (
      <Button key={a} variant="ghost" className="h-9 gap-1.5 px-2.5 text-[13px]" onClick={() => onAction(a)}><I n={icon} className={cn("h-[18px] w-[18px]", ACTION_COLOR[a])} />{t(a === "trash" && label === "Move to trash" ? "Delete" : label)}</Button>
    ) : (
      <IconButton key={a} icon={icon} label={t(label)} className={ACTION_COLOR[a]} onClick={() => onAction(a)} />
    ),
  );
}

/** Moves to a folder or, in the inbox, to another tab. */
export function MoveSelect({ folders, category, onMove, onCategory }: { folders: Folder[]; category?: Category; onMove: (id: number) => void; onCategory: (c: Category) => void }) {
  const t = useT();
  const tabs = category ? CATEGORIES.filter((c) => c.id !== category) : [];
  if (!folders.length && !tabs.length) return null;
  return (
    <span className="relative grid h-9 w-9 place-items-center rounded-full text-fg/65 hover:bg-brand/10 hover:text-fg" title={t("Move to folder")}>
      <I n="folder" />
      <select aria-label={t("Move to folder")} value="" onChange={(e) => (Number(e.target.value) ? onMove(Number(e.target.value)) : e.target.value && onCategory(e.target.value as Category))} className="absolute inset-0 cursor-pointer bg-raised opacity-0">
        <option value="">{t("Move to folder")}</option>
        {tabs.map((c) => <option key={c.id} value={c.id}>{t(c.label)}</option>)}
        {folders.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
      </select>
    </span>
  );
}

export function MessageList({
  data, place, category, onCategory, error, compact, selectedId, checked, filter, sort, searching,
  everything, onEverything, onFilter, onSort, onPage, onCheck, onOpen, onStar, onAction, onSwipe, onRetry, onEmptyTrash,
}: {
  data: ListState | null;
  place: Place;
  /** Tab on screen, in the inbox only. */
  category?: Category;
  onCategory: (c: Category) => void;
  error: string;
  /** Column layout: narrow list next to the message. */
  compact: boolean;
  selectedId: number | null;
  checked: Set<number>;
  filter: Filter;
  sort: "desc" | "asc";
  searching: boolean;
  /** Number of conversations when all pages are selected. */
  everything: number | null;
  onEverything: () => void;
  onFilter: (f: Filter) => void;
  onSort: () => void;
  onPage: (p: number) => void;
  onCheck: (ids: Set<number>) => void;
  onOpen: (m: EmailRow) => void;
  onStar: (m: EmailRow) => void;
  onAction: (action: MailAction, folderId?: number) => void;
  onSwipe: (m: EmailRow, action: MailAction) => Promise<unknown>;
  onRetry: () => void;
  onEmptyTrash: () => void;
}) {
  const t = useT();
  const messages = data?.messages ?? [];
  const all = messages.length > 0 && messages.every((m) => checked.has(m.id));
  const some = checked.size > 0;
  const master = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (master.current) master.current.indeterminate = some && !all;
  }, [some, all]);
  const pick = (which: string) => {
    const test: Record<string, (m: EmailRow) => boolean> = { all: () => true, none: () => false, read: (m) => !unreadOf(m), unread: unreadOf, starred: (m) => m.is_starred, unstarred: (m) => !m.is_starred };
    if (test[which]) onCheck(new Set(messages.filter(test[which]).map((m) => m.id)));
  };
  const reading = !["drafts", "scheduled"].includes(place.folder);

  const counts = data?.counts;
  const inTab = (c: Category) => (!counts ? 0 : c === "primary" ? counts.inbox - counts.promotions - counts.social : counts[c]);
  /** Shown on the "Unread" button; the archive, sent messages and the trash have no count. */
  const unread = category ? inTab(category) : place.folder === "custom" ? data?.folders.find((f) => f.id === place.id)?.unread ?? 0 : place.folder === "spam" ? counts?.spam ?? 0 : 0;
  const onePage = !data || data.pages <= 1;
  return (
    <>
      {category && (
        <div role="group" aria-label={t("Inbox")} className="flex shrink-0 gap-1 max-lg:mb-3">
          {CATEGORIES.map((c) => {
            const n = inTab(c.id);
            return (
              <button key={c.id} type="button" aria-pressed={category === c.id} onClick={() => onCategory(c.id)} className={cn("flex h-10 min-w-0 flex-auto items-center justify-center gap-1.5 px-1.5 text-[13px] font-medium", !compact && "md:max-w-52", menuLine(category === c.id))}>
                <I n={c.icon} className={cn("h-[18px] w-[18px] shrink-0", compact && "md:max-xl:hidden", c.color)} />
                <span className="truncate">{t(c.label)}</span>
                {n > 0 && <span className={cn("shrink-0 text-xs font-bold tabular-nums", c.color)}>{n > 99 ? "99+" : n}</span>}
              </button>
            );
          })}
        </div>
      )}
      {place.folder === "trash" && messages.length > 0 && !some && (
        <div className="flex shrink-0 flex-wrap items-center justify-center gap-x-3 gap-y-1 rounded-2xl bg-brand/[0.06] px-4 py-2 text-center text-[13px]">
          <span className="text-fg/75">{t("Messages stay in the trash until you delete them.")}</span>
          <button type="button" className="h-8 rounded-full px-3 font-semibold text-brand-600 hover:bg-brand/10" onClick={onEmptyTrash}>{t("Empty trash now")}</button>
        </div>
      )}
      {/* One line: selection, order, filters, pages. On phones it is right under the title. */}
      <div className="flex shrink-0 flex-wrap items-center gap-x-1 gap-y-1 max-lg:order-first max-lg:pb-3 max-lg:pe-1 max-lg:ps-[13px] md:max-lg:ps-[21px] lg:gap-x-2 lg:px-[21px] lg:py-2">
        <span className="flex items-center">
          <input ref={master} type="checkbox" checked={all} disabled={!messages.length} onChange={() => pick(all || some ? "none" : "all")} aria-label={t("Select all messages on this page")} className="h-[18px] w-[18px] cursor-pointer accent-brand" />
          {!some && !compact && <button type="button" disabled={!messages.length} onClick={() => pick("all")} className="h-8 ps-2 text-[13px] font-medium text-fg/70 hover:text-fg disabled:opacity-40 max-lg:hidden">{t("Select all")}</button>}
          <span className="relative grid h-8 w-6 place-items-center text-fg/65">
            <I n="chevronDown" className="h-4 w-4" />
            <select aria-label={t("Select")} value="" onChange={(e) => pick(e.target.value)} className="absolute inset-0 cursor-pointer bg-raised opacity-0">
              <option value="">{t("Select")}</option>
              {[["all", "All"], ["none", "None"], ["read", "Read"], ["unread", "Unread"], ["starred", "Starred"], ["unstarred", "Not starred"]].map(([v, l]) => <option key={v} value={v}>{t(l)}</option>)}
            </select>
          </span>
        </span>
        <IconButton icon="sort" label={t(sort === "desc" ? "Newest first. Show oldest first" : "Oldest first. Show newest first")} active={sort === "asc"} onClick={onSort} className="max-lg:w-8" />
        {some ? (
          <div className={cn("order-last flex min-w-0 flex-1 basis-full flex-wrap items-center", !compact && "md:order-none md:basis-0")}>
            <span className="me-2 whitespace-nowrap text-sm font-semibold" role="status">{t("{n} selected", { n: everything ?? checked.size })}</span>
            <ActionButtons actions={actionsFor(place)} onAction={onAction} named={["spam", "not_spam", "trash", "delete"]} />
            {reading && place.folder !== "trash" && place.folder !== "spam" && <MoveSelect folders={(data?.folders ?? []).filter((f) => f.id !== place.id)} category={category} onMove={(id) => onAction("move", id)} onCategory={onAction} />}
          </div>
        ) : (
          <div className={cn("flex min-w-0 flex-1 overflow-x-auto rounded-full [scrollbar-width:none]", compact && "md:order-last md:basis-full")}>
            {reading && (
              <div role="group" aria-label={t("Messages")} className="inline-flex shrink-0 gap-0.5 rounded-full bg-fg/[0.05] p-1">
                {FILTERS.map(([id, label]) => (
                  <button key={id} type="button" aria-pressed={filter === id} onClick={() => onFilter(id)} className={cn("flex h-8 shrink-0 items-center gap-1 whitespace-nowrap px-2 text-[13px] font-medium md:px-3 lg:h-7", menuLine(filter === id))}>
                    {t(label)}
                    {id === "unread" && unread > 0 && <span className="grid h-[18px] min-w-[18px] place-items-center rounded-full bg-brand px-1 text-[11px] font-bold tabular-nums text-white">{unread > 99 ? "99+" : unread}</span>}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        <div className="ms-auto flex shrink-0 items-center">
          <IconButton icon="chevronLeft" label={t("Previous page")} disabled={!data || data.page <= 1} onClick={() => data && onPage(data.page - 1)} className={cn("max-lg:w-7 rtl:rotate-180", onePage && "max-lg:hidden")} />
          <span className="min-w-8 text-center text-xs tabular-nums text-fg/65" dir="ltr">{data ? `${data.page}/${data.pages}` : "–"}</span>
          <IconButton icon="chevronRight" label={t("Next page")} disabled={!data || data.page >= data.pages} onClick={() => data && onPage(data.page + 1)} className={cn("max-lg:w-7 rtl:rotate-180", onePage && "max-lg:hidden")} />
        </div>
      </div>

      {all && data && data.pages > 1 && (
        <div className="mb-2 shrink-0 rounded-2xl bg-brand/[0.06] px-4 py-2 text-center text-[13px]">
          {everything !== null ? (
            <>{t("All {n} messages are selected.", { n: everything })} <button type="button" className="font-semibold text-brand-600 hover:underline" onClick={() => pick("none")}>{t("Clear selection")}</button></>
          ) : (
            <>{t("All messages on this page are selected.")} <button type="button" className="font-semibold text-brand-600 hover:underline" onClick={onEverything}>{t("Select all {n} messages", { n: data.total })}</button></>
          )}
        </div>
      )}

      <div className="under-tabs-scroll min-h-0 flex-1 overflow-y-auto pb-24">
        {error ? (
          <div className="px-5 py-12 text-center text-sm text-fg/70">
            <p className="mb-3">{error}</p>
            <Button onClick={onRetry}>{t("Try again")}</Button>
          </div>
        ) : !data ? (
          <div className="flex justify-center py-14"><Spinner /></div>
        ) : !messages.length ? (
          <div className="px-5 py-16 text-center">
            <p className="text-sm font-semibold">{t(searching || filter !== "all" ? "No messages match" : "Nothing here yet")}</p>
            <p className="mt-1 text-sm text-fg/60">{t(searching || filter !== "all" ? "Try other words or remove a filter." : EMPTY[category && category !== "primary" ? category : place.folder] || "Messages you move here will appear in this folder.")}</p>
          </div>
        ) : (
          <ul className="space-y-2">
            {messages.map((m) => (
              <Row key={m.id} m={m} compact={compact} place={place} selected={selectedId === m.id} checked={checked.has(m.id)} picking={some} onSwipe={(a) => onSwipe(m, a)} onOpen={() => onOpen(m)} onStar={() => onStar(m)}
                onCheck={() => {
                  const next = new Set(checked);
                  if (!next.delete(m.id)) next.add(m.id);
                  onCheck(next);
                }}
              />
            ))}
          </ul>
        )}
      </div>
    </>
  );
}

const EMPTY: Record<string, string> = {
  promotions: "Newsletters and offers will appear here.",
  social: "Messages from social networks will appear here.",
  inbox: "Messages sent to your address will appear here.",
  starred: "Click the star on a message to find it here.",
  sent: "Messages you send will be saved here.",
  drafts: "Messages you start writing are saved here.",
  archive: "Archived messages will appear here.",
  scheduled: "Messages scheduled to send later will appear here.",
  spam: "Unwanted messages will appear here.",
  trash: "Deleted messages will appear here.",
};

const HOLD_MS = 450;
const MOVE_PX = 10;

/** Finger travel after which letting go acts on the message. */
const SWIPE_PX = 96;

/** What a swipe does in a folder: to the left it deletes, to the right it puts the message away (or back). */
function swipesFor(place: Place): { left?: [MailAction, string, string]; right?: [MailAction, string, string] } {
  const actions = actionsFor(place);
  const find = (names: MailAction[]) => actions.find(([a]) => names.includes(a));
  return { left: find(["trash", "delete"]), right: find(["archive", "not_spam", "inbox", "restore"]) };
}

/**
 * Touch gestures of a row. A long press ticks the message, and while some are ticked a tap ticks or unticks.
 * A swipe moves `card` aside and calls `onSwipe`. A mouse click still opens.
 */
function useRowTouch(picking: boolean, onPick: () => void, can: { left: boolean; right: boolean }, onSwipe: (side: "left" | "right") => Promise<unknown>, /** The app moves the card itself (lib/swipe.tsx). */ frames?: { cancel: () => void }) {
  const card = useRef<HTMLDivElement>(null);
  const [side, setSide] = useState<"left" | "right" | null>(null);
  const from = useRef<{ x: number; y: number } | null>(null);
  const swiping = useRef(false);
  const busy = useRef(false);
  const slide = (x: number, animate: boolean) => {
    if (!card.current) return;
    card.current.style.transition = animate ? "transform 200ms ease-out" : "none";
    card.current.style.transform = x ? `translateX(${x}px)` : "";
  };
  const back = () => {
    slide(0, true);
    window.setTimeout(() => !swiping.current && setSide(null), 200);
  };
  const drop = async (x: number) => {
    swiping.current = false;
    if (Math.abs(x) < SWIPE_PX) return back();
    busy.current = true;
    slide(Math.sign(x) * (card.current?.offsetWidth ?? 400), true);
    await onSwipe(x < 0 ? "left" : "right");
    busy.current = false;
    back(); // still there when the action was refused or has to be confirmed
  };
  const hold = useRef<{ timer: number; x: number; y: number } | null>(null);
  const touch = useRef(false);
  const swallow = useRef(false);
  const pick = useRef(onPick);
  pick.current = onPick;
  const release = () => {
    if (hold.current) window.clearTimeout(hold.current.timer);
    hold.current = null;
  };
  useEffect(() => release, []);
  const stop = (e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };
  const travel = (e: PointerEvent) => {
    const x = from.current ? e.clientX - from.current.x : 0;
    return (x < 0 ? can.left : can.right) ? x : 0;
  };
  const on = {
    onPointerDown: (e: PointerEvent) => {
      release();
      swallow.current = false;
      touch.current = e.pointerType === "touch";
      from.current = null;
      if (!touch.current || picking || busy.current || !e.isPrimary) return;
      from.current = { x: e.clientX, y: e.clientY };
      const timer = window.setTimeout(() => {
        hold.current = null;
        swallow.current = true;
        frames?.cancel();
        navigator.vibrate?.(15);
        pick.current();
      }, HOLD_MS);
      hold.current = { timer, x: e.clientX, y: e.clientY };
    },
    onPointerMove: (e: PointerEvent) => {
      if (hold.current && Math.hypot(e.clientX - hold.current.x, e.clientY - hold.current.y) > MOVE_PX) release();
      const start = from.current;
      if (frames || !start || (swallow.current && !swiping.current)) return;
      if (!swiping.current) {
        // Mostly sideways is a swipe; up and down stays the scrolling of the page (touch-action: pan-y).
        const dx = Math.abs(e.clientX - start.x);
        if (dx < MOVE_PX) return;
        if (dx < Math.abs(e.clientY - start.y) * 1.5) return void (from.current = null);
        swiping.current = true;
        swallow.current = true;
        e.currentTarget.setPointerCapture(e.pointerId);
      }
      const x = travel(e);
      setSide(x ? (x < 0 ? "left" : "right") : null);
      slide(x, false);
    },
    onPointerUp: (e: PointerEvent) => {
      release();
      if (swiping.current) void drop(travel(e));
      from.current = null;
    },
    onPointerCancel: () => {
      release();
      from.current = null;
      if (swiping.current) (swiping.current = false), back();
    },
    // Android opens a menu on a long press.
    onContextMenu: (e: MouseEvent) => {
      if (hold.current || swallow.current) e.preventDefault();
    },
    onClickCapture: (e: MouseEvent) => {
      if (swallow.current) {
        // The click that ends the long press itself.
        swallow.current = false;
        stop(e);
      } else if (touch.current && picking && e.detail > 0) {
        stop(e);
        pick.current();
      }
    },
  };
  return { on, card, side };
}

function Row({ m, compact, place, selected, checked, picking, onOpen, onStar, onCheck, onSwipe }: { m: EmailRow; compact: boolean; place: Place; selected: boolean; checked: boolean; picking: boolean; onOpen: () => void; onStar: () => void; onCheck: () => void; onSwipe: (a: MailAction) => Promise<unknown> }) {
  const t = useT();
  const locale = LOCALES[useLang()];
  const swipes = swipesFor(place);
  const frames = useSwipeFrames();
  const { on, card, side } = useRowTouch(picking, onCheck, { left: !!swipes.left, right: !!swipes.right }, (s) => onSwipe(swipes[s]![0]), TOUCH_APP ? frames : undefined);
  const frame = (way: "left" | "right"): SwipeAction[] => {
    const [action, icon, label] = swipes[way] ?? [];
    return action ? [{ key: action, label: t(way === "left" ? "Delete" : action === "inbox" ? "Inbox" : label!), icon: <I n={icon!} className="h-5 w-5" />, tone: way === "left" ? "red" : "green", run: () => void onSwipe(action) }] : [];
  };
  const swipe = side && swipes[side];
  const unread = unreadOf(m);
  const who = m.direction === "inbound" ? m.from_name || m.from_address : t("To: {name}", { name: m.to_addresses || "…" });
  const subject = m.subject || t("(no subject)");
  const when = place.folder === "scheduled" && m.scheduled_send_at ? formatFull(m.scheduled_send_at, locale) : formatTime(m.created_at, locale);
  const count = (m.thread_count ?? 1) > 1 && <span className="ms-1.5 shrink-0 text-xs font-normal text-fg/60">{m.thread_count}</span>;
  const extras = (
    <>
      {m.send_error && <span className="shrink-0 rounded bg-danger/15 px-1.5 text-xs font-medium text-danger">{t("Not delivered")}</span>}
      {m.has_attachments && <I n="paperclip" className="h-3.5 w-3.5 shrink-0 text-fg/55" />}
    </>
  );
  const stacked = (
    <span className="block min-w-0 flex-1 py-2.5">
      <span className="flex items-baseline gap-2">
        <span className={cn("flex min-w-0 flex-1 text-sm", unread ? "font-semibold" : "text-fg/75")}><span className="truncate">{who}</span>{count}</span>
        <span className="shrink-0 text-xs text-fg/60">{when}</span>
      </span>
      <span className="mt-0.5 flex items-center gap-2 text-[13px]">
        <span className={cn("min-w-0 flex-1 truncate", "rtl:text-right", unread ? "font-medium" : "text-fg/70")} dir="auto">{subject}</span>
        {extras}
        {unread && <Dot label={t("Unread")} />}
      </span>
      <span className="mt-0.5 block truncate text-xs text-fg/55 rtl:text-right" dir="auto">{m.preview || "\u00a0"}</span>
    </span>
  );
  return (
    <li className="relative overflow-hidden rounded-2xl border border-fg/[0.07] bg-surface">
      {swipe && (
        <span aria-hidden="true" className={cn("absolute inset-0 flex items-center gap-2 px-5 text-sm font-semibold text-white", side === "left" ? "justify-end bg-brand" : "bg-emerald-600")} dir="ltr">
          <I n={swipe[1]} className="h-5 w-5" />
          {t(swipe[2] === "Move to trash" ? "Delete" : swipe[2])}
        </span>
      )}
      <div ref={card} {...(TOUCH_APP ? frames.row({ left: frame("left"), right: frame("right") }, picking) : {})} className="relative bg-surface">
        <div className={cn("flex items-center gap-2 px-3 transition-colors hover:bg-fg/[0.04] md:px-5", selected && "bg-fg/[0.08]", checked && "bg-brand/10")}>
          <input type="checkbox" checked={checked} onChange={onCheck} aria-label={t("Select: {subject}", { subject })} className="h-[18px] w-[18px] shrink-0 cursor-pointer accent-brand" />
          <button type="button" onClick={onStar} aria-label={t(m.is_starred ? "Remove star" : "Add star")} aria-pressed={m.is_starred} className={cn("grid h-8 w-7 shrink-0 place-items-center", m.is_starred ? "text-amber-400" : "text-fg/45 hover:text-fg")}>
            <I n="star" className="h-4 w-4" fill={m.is_starred ? "currentColor" : "none"} />
          </button>
          <button type="button" onClick={onOpen} {...on} className="flex min-w-0 flex-1 touch-pan-y text-start touch:select-none touch:[-webkit-touch-callout:none]">
            <span className={cn("flex min-w-0 flex-1", !compact && "lg:hidden")}>{stacked}</span>
            {!compact && (
              <span className="hidden h-12 min-w-0 flex-1 items-center gap-3 text-sm lg:flex">
                <span className={cn("flex w-52 shrink-0 xl:w-64", unread ? "font-semibold" : "text-fg/70")}><span className="truncate">{who}</span>{count}</span>
                <span className="grid w-3 shrink-0 place-items-center">{unread && <Dot label={t("Unread")} />}</span>
                <span className="min-w-0 flex-1 truncate rtl:text-right" dir="auto">
                  <span className={unread ? "font-semibold" : "text-fg/75"}>{subject}</span>
                  <span className="text-fg/50">{m.preview && `  ${m.preview}`}</span>
                </span>
                {extras}
                <span className="shrink-0 text-[13px] text-fg/60">{when}</span>
              </span>
            )}
          </button>
        </div>
      </div>
      {frames.frames}
    </li>
  );
}

const Dot = ({ label }: { label: string }) => <span role="img" aria-label={label} className="h-2 w-2 shrink-0 rounded-full bg-brand" />;
