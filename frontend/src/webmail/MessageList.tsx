import { Suspense, lazy, useEffect, useRef, useState, type MouseEvent, type PointerEvent } from "react";
import { inApp } from "../lib/app-mode";
import { edgeX } from "../lib/edge";
import { TOUCH_APP, useSwipeFrames, type SwipeAction } from "../lib/swipe";
import { cn } from "../lib/utils";
import { CATEGORIES, FOLDER_COLOR } from "./colors";
import { I } from "../suite/icons";
import { LOCALES, useLang } from "../suite/lang";
import { useWide } from "../suite/SuiteShell";
import { Avatar, Button, IconButton, Spinner } from "../suite/ui";
import { formatFull, formatTime, splitList } from "./format";
import { Menu, SelectionActions } from "./Selection";
import { useT } from "./strings";
import type { Category, EmailRow, Filter, Folder, ListState, MailAction, Place } from "./types";

const AppNotices = lazy(() => import("../mobile/AppNotices"));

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
  return [...base, f === "archive" || f === "custom" ? ["inbox", "inbox", "Move to inbox"] : ["archive", "archive", "Move to archive"], ["spam", "spam", "Report spam"], ["trash", "trash", "Move to trash"]];
}

/** An action has the colour of the folder where it puts the message. */
export const ACTION_COLOR: Partial<Record<MailAction, string>> = { archive: FOLDER_COLOR.archive, spam: FOLDER_COLOR.spam, trash: FOLDER_COLOR.trash, delete: FOLDER_COLOR.trash, inbox: FOLDER_COLOR.inbox };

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
  const reading = !["drafts", "scheduled"].includes(place.folder);
  const wide = useWide();
  const tab = CATEGORIES.find((c) => c.id === category);
  const latest = category === "primary" && filter === "all" && data?.page === 1 ? data.latest ?? [] : [];
  return (
    <>
      {place.folder === "trash" && messages.length > 0 && !some && (
        <div className="mb-3 flex shrink-0 flex-wrap items-center justify-center gap-x-3 gap-y-1 rounded-2xl bg-brand/[0.06] px-4 py-2 text-center text-[13px]">
          <span className="text-fg/75">{t("Messages stay in the trash until you delete them.")}</span>
          <button type="button" className="h-8 rounded-full px-3 font-semibold text-brand-600 hover:bg-brand/10" onClick={onEmptyTrash}>{t("Empty trash now")}</button>
        </div>
      )}
      {/* Under the title: what the list shows. On computers the selection is here too; on phones it takes the top bar. */}
      <div className="app-fold flex h-10 shrink-0 items-center gap-1 pb-2 ps-1">
        {wide && <input ref={master} type="checkbox" checked={all} disabled={!messages.length} onChange={() => onCheck(new Set(all || some ? [] : messages.map((m) => m.id)))} aria-label={t("Select all messages on this page")} title={t("Select all")} className="me-2 ms-2 h-[18px] w-[18px] shrink-0 cursor-pointer accent-brand" />}
        {wide && some ? (
          <>
            <span className="me-auto truncate text-sm font-semibold" role="status">{compact ? everything ?? checked.size : t("{n} selected", { n: everything ?? checked.size })}</span>
            <SelectionActions rows={messages.filter((m) => checked.has(m.id))} place={place} category={category} folders={data?.folders ?? []} onAction={onAction} />
          </>
        ) : (
          <>
            {tab && tab.id !== "primary" && <IconButton icon="chevronLeft" label={t("Back to Primary")} onClick={() => onCategory("primary")} className="-ms-1 rtl:rotate-180" />}
            <h2 className="me-auto truncate text-sm font-medium text-fg/70">
              {t(tab ? tab.label : "Messages")}
              {filter !== "all" && ` · ${t(FILTERS.find(([id]) => id === filter)![1])}`}
            </h2>
            <Menu
              icon="filter"
              label={t("Filter and order")}
              active={filter !== "all" || sort === "asc"}
              items={[
                ...(reading ? FILTERS.map(([id, label]) => ({ key: id, label: t(label), on: filter === id, run: () => onFilter(id) })) : []),
                { key: "desc", label: t("Newest first"), on: sort === "desc", line: reading, run: () => sort === "asc" && onSort() },
                { key: "asc", label: t("Oldest first"), on: sort === "asc", run: () => sort === "desc" && onSort() },
              ]}
            />
          </>
        )}
        {data && data.pages > 1 && !(compact && some) && (
          <div className="flex shrink-0 items-center">
            <IconButton icon="chevronLeft" label={t("Previous page")} disabled={data.page <= 1} onClick={() => onPage(data.page - 1)} className="max-lg:w-7 rtl:rotate-180" />
            <span className="min-w-8 text-center text-xs tabular-nums text-fg/65" dir="ltr">{`${data.page}/${data.pages}`}</span>
            <IconButton icon="chevronRight" label={t("Next page")} disabled={data.page >= data.pages} onClick={() => onPage(data.page + 1)} className="max-lg:w-7 rtl:rotate-180" />
          </div>
        )}
      </div>

      {all && data && data.pages > 1 && (
        <div className="mb-2 shrink-0 rounded-2xl bg-brand/[0.06] px-4 py-2 text-center text-[13px]">
          {everything !== null ? (
            <>{t("All {n} messages are selected.", { n: everything })} <button type="button" className="font-semibold text-brand-600 hover:underline" onClick={() => onCheck(new Set())}>{t("Clear selection")}</button></>
          ) : (
            <>{t("All messages on this page are selected.")} <button type="button" className="font-semibold text-brand-600 hover:underline" onClick={onEverything}>{t("Select all {n} messages", { n: data.total })}</button></>
          )}
        </div>
      )}

      <div className="under-tabs-scroll min-h-0 flex-1 overflow-y-auto pb-24">
        {inApp && place.folder === "inbox" && (
          <Suspense>
            <AppNotices />
          </Suspense>
        )}
        {error ? (
          <div className="px-5 py-12 text-center text-sm text-fg/70">
            <p className="mb-3">{error}</p>
            <Button onClick={onRetry}>{t("Try again")}</Button>
          </div>
        ) : !data ? (
          <div className="flex justify-center py-14"><Spinner /></div>
        ) : !messages.length && !latest.length ? (
          <div className="px-5 py-16 text-center">
            <p className="text-sm font-semibold">{t(searching || filter !== "all" ? "No messages match" : "Nothing here yet")}</p>
            <p className="mt-1 text-sm text-fg/60">{t(searching || filter !== "all" ? "Try other words or remove a filter." : EMPTY[category && category !== "primary" ? category : place.folder] || "Messages you move here will appear in this folder.")}</p>
          </div>
        ) : (
          <ul className="space-y-[3px]">
            {CATEGORIES.map((c) => {
              const last = latest.find((x) => x.category === c.id);
              return last && <TabRow key={c.id} tab={c} last={last} news={data.counts[c.id as "promotions" | "social"]} onOpen={() => onCategory(c.id)} />;
            })}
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
      // The side of the screen opens the menu.
      if (!edgeX(e.clientX)) from.current = { x: e.clientX, y: e.clientY };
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
  const failed = m.send_error && <span className="shrink-0 rounded bg-danger/15 px-1.5 text-xs font-medium text-danger">{t("Not delivered")}</span>;
  const person = m.direction === "inbound" ? m.from_address : splitList(m.to_addresses)[0] ?? "";
  const file = m.file && (
    <span className="flex items-center gap-2 text-xs text-fg/65">
      <span className="flex h-8 min-w-0 max-w-[230px] items-center gap-2 rounded-lg border border-fg/20 px-2">
        {m.file.type === "application/pdf" ? <span className="rounded-[3px] bg-brand px-0.5 text-[8px] font-bold leading-4 text-white">PDF</span> : <I n={m.file.type.startsWith("image/") ? "image" : "file"} className="h-4 w-4 shrink-0 text-brand-600" />}
        <span className="truncate" dir="auto">{m.file.name}</span>
      </span>
      {m.file.count > 1 && <span dir="ltr">+{m.file.count - 1}</span>}
    </span>
  );
  const star = (cls: string) => (
    <button type="button" onClick={onStar} aria-label={t(m.is_starred ? "Remove star" : "Add star")} aria-pressed={m.is_starred} className={cn("h-9 w-9 shrink-0 place-items-center", m.is_starred ? "text-amber-400" : "text-fg/45 hover:text-fg", cls)}>
      <I n="star" className="h-[18px] w-[18px]" fill={m.is_starred ? "currentColor" : "none"} />
    </button>
  );
  const narrow = compact ? "" : "lg:hidden";
  return (
    <li className={cn("relative overflow-hidden bg-surface", checked ? "rounded-3xl" : rowShape)}>
      {swipe && (
        <span aria-hidden="true" className={cn("absolute inset-0 flex items-center gap-2 px-5 text-sm font-semibold text-white", side === "left" ? "justify-end bg-brand" : "bg-emerald-600")} dir="ltr">
          <I n={swipe[1]} className="h-5 w-5" />
          {t(swipe[2] === "Move to trash" ? "Delete" : swipe[2])}
        </span>
      )}
      <div ref={card} {...(TOUCH_APP ? frames.row({ left: frame("left"), right: frame("right") }, picking) : {})} className="relative bg-surface">
        <div className={cn("relative flex items-start transition-colors", checked ? "bg-brand/15 dark:bg-brand/30" : selected ? "bg-fg/[0.08]" : "hover:bg-fg/[0.04]")}>
          {/* The picture of the sender selects the message. */}
          <button type="button" role="checkbox" aria-checked={checked} onClick={onCheck} aria-label={t("Select: {subject}", { subject })} title={t("Select")} className={cn("group/pick shrink-0 py-3 pe-3 ps-3.5", !compact && "lg:py-2 lg:pe-1")}>
            <span className={cn("relative grid h-10 w-10 place-items-center", !compact && "lg:h-8 lg:w-8")}>
              {checked ? (
                <span className="grid h-full w-full place-items-center rounded-full bg-brand text-white"><I n="check" className="h-5 w-5" /></span>
              ) : (
                <>
                  <Avatar email={person} name={m.direction === "inbound" ? m.from_name : undefined} plain={place.folder === "spam"} className={cn("h-10 w-10 text-lg", !compact && "lg:h-8 lg:w-8 lg:text-sm")} />
                  <span className="absolute inset-0 hidden place-items-center rounded-full bg-black/55 text-white [@media(hover:hover)]:group-hover/pick:grid"><I n="check" className="h-4 w-4" /></span>
                </>
              )}
            </span>
          </button>
          {!compact && star("hidden lg:mt-1.5 lg:grid")}
          <button type="button" onClick={onOpen} {...on} className="min-w-0 flex-1 touch-pan-y pe-3.5 text-start touch:select-none touch:[-webkit-touch-callout:none]">
            <span className={cn("block py-3 leading-5", narrow)}>
              <span className="flex items-baseline gap-2">
                <span className={cn("flex min-w-0 flex-1 text-[15px]", unread ? "font-bold" : "text-fg/80")}><span className="truncate">{who}</span>{count}</span>
                <span className={cn("shrink-0 text-xs", unread ? "font-bold" : "text-fg/65")}>{when}</span>
              </span>
              <span className="flex items-center gap-2 text-sm">
                <span className={cn("min-w-0 flex-1 truncate rtl:text-right", unread ? "font-bold" : "text-fg/75")} dir="auto">{subject}</span>
                {failed}
              </span>
              <span className="block pe-8"><span className="block truncate text-sm text-fg/60 rtl:text-right" dir="auto">{m.preview || "\u00a0"}</span></span>
              {file && <span className="block pt-2">{file}</span>}
            </span>
            {!compact && (
              <span className="hidden lg:block">
                <span className="flex h-12 items-center gap-3 text-sm">
                  <span className={cn("flex w-52 shrink-0 xl:w-64", unread ? "font-bold" : "text-fg/75")}><span className="truncate">{who}</span>{count}</span>
                  <span className="min-w-0 flex-1 truncate rtl:text-right" dir="auto">
                    <span className={unread ? "font-bold" : "text-fg/80"}>{subject}</span>
                    <span className="text-fg/55">{m.preview && `  ${m.preview}`}</span>
                  </span>
                  {failed}
                  <span className={cn("shrink-0 text-[13px]", unread ? "font-bold" : "text-fg/65")}>{when}</span>
                </span>
                {file && <span className="block pb-2.5 ps-[220px] xl:ps-[268px]">{file}</span>}
              </span>
            )}
            {unread && <span className="sr-only">{t("Unread")}</span>}
          </button>
          {star(cn("absolute end-1.5 top-[45px] grid", narrow))}
        </div>
      </div>
      {frames.frames}
    </li>
  );
}

/** The lines of a list are one block: only its ends are round, and a selected line. */
const rowShape = "rounded-md first:rounded-t-3xl last:rounded-b-3xl";

/** Promotions and Social, as lines above the primary messages. */
function TabRow({ tab, last, news, onOpen }: { tab: (typeof CATEGORIES)[number]; last: NonNullable<ListState["latest"]>[number]; news: number; onOpen: () => void }) {
  const t = useT();
  return (
    <li className={cn("overflow-hidden bg-surface", rowShape)}>
      <button type="button" onClick={onOpen} className="flex w-full items-center gap-3 px-3.5 py-3 text-start transition-colors hover:bg-fg/[0.04]">
        <span className={cn("grid h-10 w-10 shrink-0 place-items-center", tab.color)}><I n={tab.icon} className="h-6 w-6" /></span>
        <span className={cn("min-w-0 flex-1 leading-5", news > 0 && "font-bold")}>
          <span className="block truncate text-[15px]">{t(tab.label)}</span>
          <span className={cn("block truncate text-sm rtl:text-right", !news && "text-fg/60")} dir="auto">{`${last.from_name || last.from_address} – ${last.subject || t("(no subject)")}`}</span>
        </span>
        {news > 0 && (
          <span className={cn("relative shrink-0 overflow-hidden rounded-full px-2.5 py-1 text-xs font-medium", tab.color)}>
            <span aria-hidden="true" className="absolute inset-0 bg-current opacity-15" />
            {news === 1 ? t("1 new") : t("{n} new", { n: news > 99 ? "99+" : news })}
          </span>
        )}
      </button>
    </li>
  );
}
