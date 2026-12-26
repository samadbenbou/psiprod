import { useState } from "react";
import { phoneBarCls } from "../components/PhoneBar";
import { cn } from "../lib/utils";
import { I } from "../suite/icons";
import { IconButton, useDismiss } from "../suite/ui";
import { CATEGORIES, labelColor } from "./colors";
import { ACTION_COLOR, actionsFor, unreadOf } from "./MessageList";
import { useT } from "./strings";
import type { Category, EmailRow, Folder, MailAction, Place } from "./types";

type Item = { key: string; label: string; run: () => void; icon?: string; color?: string; /** Ticked or not, for a choice. */ on?: boolean; /** A line above it. */ line?: boolean };

/** A round button that opens a short menu. */
export function Menu({ icon, label, items, active }: { icon: string; label: string; items: Item[]; active?: boolean }) {
  const [open, setOpen] = useState(false);
  const ref = useDismiss<HTMLDivElement>(open, () => setOpen(false));
  return (
    <div ref={ref} className="relative shrink-0">
      <IconButton icon={icon} label={label} active={active} aria-expanded={open} onClick={() => setOpen(!open)} />
      {open && (
        <div className="absolute end-0 top-full z-30 mt-2 max-h-[60vh] w-60 overflow-y-auto overflow-x-hidden rounded-2xl border border-fg/10 bg-raised p-1.5 text-fg shadow-xl">
          {items.map((x) => (
            <button key={x.key} type="button" aria-pressed={x.on} onClick={() => (setOpen(false), x.run())} className={cn("flex h-11 w-full items-center gap-3 rounded-xl px-3 text-start text-sm hover:bg-brand/10 lg:h-9", x.on && "font-semibold", x.line && "mt-1.5 border-t border-fg/10")}>
              {x.icon && <I n={x.icon} className={cn("h-[18px] w-[18px] shrink-0", x.color ?? "text-fg/65")} />}
              <span className="min-w-0 flex-1 truncate">{x.label}</span>
              {x.on && <I n="check" className="h-4 w-4 shrink-0 text-brand-600" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

type Selected = { rows: EmailRow[]; place: Place; /** Tab on screen, in the inbox only. */ category?: Category; folders: Folder[]; onAction: (action: MailAction, folderId?: number) => void };

/** Put away, delete, read or unread; the other actions and the folders are in the menu. */
export function SelectionActions({ rows, place, category, folders, onAction, without }: Selected & { /** An action that is not offered. */ without?: MailAction }) {
  const t = useT();
  const skip = rows.some(unreadOf) ? "unread" : "read";
  const actions = actionsFor(place).filter(([a]) => a !== skip && a !== without);
  const icons = [["archive", "inbox", "not_spam", "restore"], ["trash", "delete"], ["read", "unread"]].flatMap((names) => actions.filter(([a]) => names.includes(a)));
  const movable = !["drafts", "scheduled", "trash", "spam"].includes(place.folder);
  const more: Item[] = [
    ...actions.filter((x) => !icons.includes(x)).map(([a, icon, label]) => ({ key: a, icon, label: t(label), color: ACTION_COLOR[a], run: () => onAction(a) })),
    ...(movable && category ? CATEGORIES.filter((c) => c.id !== category).map((c) => ({ key: c.id, icon: c.icon, label: t(c.label), color: c.color, run: () => onAction(c.id) })) : []),
    ...(movable ? folders.filter((f) => f.id !== place.id).map((f) => ({ key: `f${f.id}`, icon: "folder", label: f.name, color: labelColor(f.id), run: () => onAction("move", f.id) })) : []),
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

/** Above an open message, as in Gmail: the way back on one side; put away, delete, unread and the menu on the other. */
export function ReaderTools({ onBack, ...actions }: Selected & { onBack?: () => void }) {
  const t = useT();
  return (
    <>
      {onBack && <IconButton icon="back" data-back label={t("Back to messages")} onClick={onBack} className="max-lg:h-12 max-lg:w-12 max-lg:bg-fg/[0.08] max-lg:text-fg" />}
      <div className="ms-auto flex items-center max-lg:h-12 max-lg:rounded-full max-lg:bg-fg/[0.08] max-lg:px-2.5">
        {/* Spam is sorted on arrival; what it misses is reported from the list, by selecting the message. */}
        <SelectionActions {...actions} without="spam" />
      </div>
    </>
  );
}
