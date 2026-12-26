import { useState } from "react";
import { phoneBarCls } from "../components/PhoneBar";
import { cn } from "../lib/utils";
import { I } from "../suite/icons";
import type { Translate } from "../suite/lang";
import { IconButton, useDismiss } from "../suite/ui";
import { CATEGORIES, labelColor } from "./colors";
import { ACTION_COLOR, actionsFor, unreadOf } from "./MessageList";
import { useT } from "./strings";
import type { Category, EmailFull, EmailRow, Folder, MailAction, Place } from "./types";

export type Item = { key: string; label: string; run?: () => void; icon?: string; color?: string; /** Ticked or not, for a choice. */ on?: boolean; /** A line above it. */ line?: boolean; danger?: boolean; /** Opens this list in the same menu. */ items?: Item[] };

/** A round button that opens a short menu. */
export function Menu({ icon, label, items, active }: { icon: string; label: string; items: Item[]; active?: boolean }) {
  const [open, setOpen] = useState(false);
  const [inside, setInside] = useState<Item | null>(null);
  const ref = useDismiss<HTMLDivElement>(open, () => setOpen(false));
  return (
    <div ref={ref} className="relative shrink-0">
      <IconButton icon={icon} label={label} active={active} aria-expanded={open} onClick={() => (setInside(null), setOpen(!open))} />
      {open && (
        <div className="absolute end-0 top-full z-30 mt-2 max-h-[60vh] w-60 overflow-y-auto overflow-x-hidden rounded-2xl border border-fg/10 bg-raised p-1.5 text-fg shadow-xl">
          {inside && (
            <button type="button" onClick={() => setInside(null)} className="mb-1.5 flex h-11 w-full items-center gap-3 rounded-xl border-b border-fg/10 px-3 text-start text-sm font-semibold hover:bg-brand/10 lg:h-9">
              <I n="back" className="h-[18px] w-[18px] shrink-0" />
              <span className="min-w-0 flex-1 truncate">{inside.label}</span>
            </button>
          )}
          {(inside?.items ?? items).map((x) => (
            <button key={x.key} type="button" aria-pressed={x.on} onClick={() => (x.items ? setInside(x) : (setOpen(false), x.run?.()))} className={cn("flex h-11 w-full items-center gap-3 rounded-xl px-3 text-start text-sm hover:bg-brand/10 lg:h-9", x.on && "font-semibold", x.danger && "text-danger", x.line && "mt-1.5 border-t border-fg/10")}>
              {x.icon && <I n={x.icon} className={cn("h-[18px] w-[18px] shrink-0", x.danger ? "text-danger" : x.color ?? "text-fg/65")} />}
              <span className="min-w-0 flex-1 truncate">{x.label}</span>
              {x.items && <I n="chevronRight" className="h-4 w-4 shrink-0 text-fg/50 rtl:rotate-180" />}
              {x.on && <I n="check" className="h-4 w-4 shrink-0 text-brand-600" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

type Selected = { rows: EmailRow[]; place: Place; /** Tab on screen, in the inbox only. */ category?: Category; folders: Folder[]; onAction: (action: MailAction, folderId?: number) => void };

/** The other tabs of the inbox and the folders. */
const placesOf = (t: Translate, place: Place, category: Category | undefined, folders: Folder[], onAction: Selected["onAction"]): Item[] => [
  ...(category ? CATEGORIES.filter((c) => c.id !== category).map((c) => ({ key: c.id, icon: c.icon, label: t(c.label), color: c.color, run: () => onAction(c.id) })) : []),
  ...folders.filter((f) => f.id !== place.id).map((f) => ({ key: `f${f.id}`, icon: "folder", label: f.name, color: labelColor(f.id), run: () => onAction("move", f.id) })),
];

/** Put away, delete, read or unread; the other actions and the folders are in the menu. */
export function SelectionActions({ rows, place, category, folders, onAction, menu }: Selected & { /** Instead of the usual menu. */ menu?: Item[] }) {
  const t = useT();
  const skip = rows.some(unreadOf) ? "unread" : "read";
  const actions = actionsFor(place).filter(([a]) => a !== skip);
  const icons = [["archive", "inbox", "not_spam", "restore"], ["trash", "delete"], ["read", "unread"]].flatMap((names) => actions.filter(([a]) => names.includes(a)));
  const movable = !["drafts", "scheduled", "trash", "spam"].includes(place.folder);
  const more: Item[] = menu ?? [
    ...actions.filter((x) => !icons.includes(x)).map(([a, icon, label]) => ({ key: a, icon, label: t(label), color: ACTION_COLOR[a], run: () => onAction(a) })),
    ...(movable ? placesOf(t, place, category, folders, onAction) : []),
  ];
  return (
    <div className="flex shrink-0 items-center gap-1 max-lg:gap-2">
      {icons.map(([a, icon, label]) => <IconButton key={a} icon={icon} label={t(label)} onClick={() => onAction(a)} className="text-fg/80" />)}
      {more.length > 0 && <Menu icon="more" label={t("More actions")} items={more} />}
    </div>
  );
}

/** Phones: while messages are selected, their actions take the place of the search, and "Select all" the one of the title. */
export function PhoneSelection({ count, all, onAll, onClose, ...actions }: Selected & { count: number; all: boolean; onAll: () => void; onClose: () => void }) {
  const t = useT();
  return (
    <header className="app-bar-space shrink-0">
      <div className={cn(phoneBarCls, "justify-between")}>
        <div className="flex h-12 items-center rounded-full bg-fg/[0.08] pe-5 ps-1.5">
          <IconButton icon="back" label={t("Clear selection")} onClick={onClose} className="h-10 w-10" />
          <span role="status" aria-label={t("{n} selected", { n: count })} className="min-w-6 text-center text-base font-semibold tabular-nums">{count}</span>
        </div>
        <div className="flex h-12 items-center rounded-full bg-fg/[0.08] px-2.5"><SelectionActions {...actions} /></div>
      </div>
      {/* As high as the title, so that the list stays in its place. */}
      <div className="px-4 pb-3 pt-4">
        <button type="button" role="checkbox" aria-checked={all} onClick={onAll} className="flex h-10 items-center gap-3 rounded-full border border-fg/10 bg-surface pe-5 ps-3.5 text-[15px] font-medium">
          <span className={cn("grid h-5 w-5 place-items-center rounded border-2", all ? "border-brand bg-brand text-white" : "border-fg/50")}>{all && <I n="check" className="h-3.5 w-3.5" />}</span>
          {t("Select all")}
        </button>
      </div>
    </header>
  );
}

type Reader = Selected & {
  /** null while it loads. */
  email: EmailFull | null;
  onBack?: () => void;
  onStar: () => void;
  onSnooze: () => void;
  onTask: () => void;
  onUnsubscribe: () => void;
  /** Only where a page can be printed. */
  onPrint?: () => void;
  /** Colors of the message in dark mode. */
  original: boolean;
  onOriginal?: () => void;
};

/** Above an open message, as in Gmail: the way back on one side; put away, delete, unread and the menu on the other. */
export function ReaderTools({ email, onBack, onStar, onSnooze, onTask, onUnsubscribe, onPrint, original, onOriginal, ...actions }: Reader) {
  const t = useT();
  const { place, category, folders, onAction } = actions;
  const inbound = email?.direction === "inbound";
  const kept = !["drafts", "scheduled", "trash", "spam"].includes(place.folder);
  const places = kept ? placesOf(t, place, category, folders, onAction) : [];
  // Each group starts with a line.
  const groups: (Item | false | undefined)[][] = [
    [
      places.length > 0 && { key: "move", icon: "moveTo", label: t("Move to"), items: places },
      kept && { key: "star", icon: "star", label: t(email?.is_starred ? "Remove star" : "Add star"), run: onStar },
    ],
    [
      place.folder === "inbox" && inbound && { key: "snooze", icon: "snooze", label: t("Snooze"), run: onSnooze },
      { key: "task", icon: "taskAdd", label: t("Add to tasks"), run: onTask },
    ],
    [
      kept && inbound && { key: "mute", icon: email.muted ? "bell" : "mute", label: t(email.muted ? "Unmute" : "Mute"), run: () => onAction(email.muted ? "unmute" : "mute") },
      inbound && email.can_unsubscribe && { key: "unsubscribe", icon: "unsubscribe", label: t("Unsubscribe"), run: onUnsubscribe },
      onOriginal && { key: "theme", icon: original ? "moon" : "sun", label: t(original ? "View in dark theme" : "View in light theme"), run: onOriginal },
      onPrint && { key: "print", icon: "printer", label: t("Print"), run: onPrint },
    ],
    [kept && inbound && { key: "spam", icon: "spam", label: t("Report spam"), danger: true, run: () => onAction("spam") }],
  ];
  const menu = email ? groups.map((g) => g.filter((x) => !!x)).filter((g) => g.length).flatMap((g, i) => g.map((x, j) => ({ ...x, line: i > 0 && j === 0 }))) : [];
  return (
    <>
      {onBack && <IconButton icon="back" data-back label={t("Back to messages")} onClick={onBack} className="max-lg:h-12 max-lg:w-12 max-lg:bg-fg/[0.08] max-lg:text-fg" />}
      <div className="ms-auto flex items-center max-lg:h-12 max-lg:rounded-full max-lg:bg-fg/[0.08] max-lg:px-2.5">
        <SelectionActions {...actions} menu={menu} />
      </div>
    </>
  );
}
