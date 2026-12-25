import { useEffect, useRef, useState, type MouseEvent, type PointerEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { ApiError, api } from "../lib/api";
import { TOUCH_APP, useSwipeFrames, type SwipeActions } from "../lib/swipe";
import { tr, trn } from "./i18n";
import { Icon, errorMessage, useFeedback } from "./ui";

/** Props to spread on a row (<tr>, <li>, card…); its look comes from [data-pick] in styles.css. */
export type RowProps = {
  "data-pick"?: "off" | "on";
  "data-picking"?: "";
  /** In the app: rows that open on small frames (lib/swipe.tsx). */
  "data-swipe"?: "";
  /** On the website: rows that can be swiped, with the words shown behind them. */
  "data-swipe-left"?: string;
  "data-swipe-right"?: string;
  onPointerDown?: (e: PointerEvent) => void;
  onPointerMove?: (e: PointerEvent) => void;
  onPointerUp?: (e: PointerEvent) => void;
  onPointerCancel?: () => void;
  onPointerLeave?: () => void;
  onContextMenu?: (e: MouseEvent) => void;
  onClickCapture?: (e: MouseEvent) => void;
};

const HOLD_MS = 450;
const MOVE_PX = 10;
/** A swipe acts once the row has moved this far. */
const SWIPE_PX = 96;
/** Starting closer than this to the side of the screen is the phone's own "back" gesture. */
const EDGE_PX = 20;
/** Requests sent at the same time while deleting. */
const LANES = 4;

/**
 * Long press on a row of a list starts a selection; a tap then adds or removes rows, and the bar at the bottom deletes
 * them after a confirmation. Only rows on screen count: a row hidden by a filter is never deleted by surprise.
 * With `swipe`, a finger moving the row to the left deletes it (same confirmation) and to the right archives it; in the
 * app it only uncovers small frames to touch, with one to edit when `edit` is given. Leave it off for tables and
 * boards, which scroll sideways.
 */
export function useRowSelect<T extends { id?: number | string | null }>({
  rows,
  path,
  text = "Cette action est définitive.",
  canPick,
  onStart,
  onDeleted,
  swipe = false,
  edit,
  archive,
}: {
  rows: T[];
  /** DELETE route of a row. */
  path: (row: T) => string;
  /** What deleting means for this list, shown in the confirmation. */
  text?: string;
  canPick?: (row: T) => boolean;
  onStart?: () => void;
  onDeleted: (ids: Set<T["id"]>) => void;
  swipe?: boolean;
  /** Opens the form of a row. */
  edit?: (row: T) => void;
  /** Lists with an archive: how to know a row is in it, and how to move rows in (true) or out. */
  archive?: { has: (row: T) => boolean; set: (rows: T[], on: boolean) => Promise<unknown> };
}): { row: (row: T) => RowProps; bar: ReactNode } {
  const fb = useFeedback();
  const frames = useSwipeFrames();
  const [picked, setPicked] = useState<Set<T["id"]>>(new Set());
  const [busy, setBusy] = useState(false);
  const hold = useRef<{ timer: number; x: number; y: number } | null>(null);
  const swallow = useRef(false);
  const drag = useRef<{ el: HTMLElement; x: number; y: number; dx: number; on: boolean } | null>(null);
  const allowed = rows.filter((r) => r.id != null && (!canPick || canPick(r)));
  const chosen = allowed.filter((r) => picked.has(r.id));
  const active = chosen.length > 0;

  const release = () => {
    if (hold.current) window.clearTimeout(hold.current.timer);
    hold.current = null;
  };
  useEffect(() => release, []);
  const clear = () => setPicked(new Set());
  useEffect(() => {
    if (!active || busy) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.querySelector("[role=dialog]")) clear();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, busy]);

  const toggle = (id: T["id"]) => {
    // Start from the rows on screen, so that a row filtered out does not come back later.
    const next = new Set(chosen.map((r) => r.id));
    if (!next.delete(id)) next.add(id);
    setPicked(next);
  };

  const framesOf = (r: T): SwipeActions => ({
    left: [
      ...(edit ? [{ key: "edit", label: tr("Modifier"), icon: <Icon name="edit" className="h-5 w-5" />, tone: "grey" as const, run: () => edit(r) }] : []),
      { key: "delete", label: tr("Supprimer"), icon: <Icon name="trash" className="h-5 w-5" />, tone: "red", run: () => void removeRows([r]) },
    ],
    right: archive && [{ key: "archive", label: archive.has(r) ? tr("Désarchiver") : tr("Archiver"), icon: <ArchiveIcon />, tone: "green", run: () => void archiveRows([r]) }],
  });

  const row = (r: T): RowProps => {
    if (r.id == null || (canPick && !canPick(r))) return active ? { "data-picking": "", onClickCapture: stop } : {};
    const id = r.id;
    const aside = swipe && TOUCH_APP ? frames.row(framesOf(r), active || busy) : null;
    return {
      "data-pick": picked.has(id) ? "on" : "off",
      ...(active ? { "data-picking": "" as const } : {}),
      ...(aside ? { "data-swipe": aside["data-swipe"] } : swipe ? { "data-swipe-left": tr("Supprimer"), "data-swipe-right": archive ? (archive.has(r) ? tr("Désarchiver") : tr("Archiver")) : "" } : {}),
      onPointerDown: (e) => {
        swallow.current = false;
        release();
        aside?.onPointerDown(e);
        if (active || busy || e.button !== 0 || (e.target as Element).closest("input, select, textarea, [contenteditable], .touch-none")) return;
        const timer = window.setTimeout(() => {
          hold.current = null;
          drag.current = null;
          frames.cancel();
          swallow.current = true;
          window.getSelection()?.removeAllRanges();
          navigator.vibrate?.(15);
          onStart?.();
          setPicked(new Set([id]));
        }, HOLD_MS);
        hold.current = { timer, x: e.clientX, y: e.clientY };
        const free = e.clientX > EDGE_PX && e.clientX < window.innerWidth - EDGE_PX;
        if (swipe && !aside && free && e.pointerType !== "mouse" && !drag.current) drag.current = { el: e.currentTarget as HTMLElement, x: e.clientX, y: e.clientY, dx: 0, on: false };
      },
      onPointerMove: (e) => {
        if (hold.current && Math.hypot(e.clientX - hold.current.x, e.clientY - hold.current.y) > MOVE_PX) release();
        slide(e);
        aside?.onPointerMove(e);
      },
      onPointerUp: () => {
        release();
        aside?.onPointerUp();
        drop(r);
      },
      onPointerCancel: () => {
        release();
        aside?.onPointerCancel();
        drop(null);
      },
      onPointerLeave: release,
      // Android opens the link menu on a long press.
      onContextMenu: (e) => {
        if (hold.current || swallow.current) e.preventDefault();
      },
      onClickCapture: (e) => {
        aside?.onClickCapture(e);
        if (e.isPropagationStopped()) return;
        if (swallow.current) {
          // The click that ends the long press itself.
          swallow.current = false;
          stop(e);
        } else if (active) {
          stop(e);
          if (!busy) toggle(id);
        }
      },
    };
  };

  const removeRows = async (targets: T[]) => {
    const n = targets.length;
    if (!(await fb.confirm({ title: trn(n, "Supprimer {n} élément ?", "Supprimer {n} éléments ?"), text, confirmLabel: "Supprimer", danger: true }))) return;
    setBusy(true);
    const queue = [...targets];
    const done = new Set<T["id"]>();
    let failure: unknown;
    const lane = async () => {
      for (let r = queue.shift(); r; r = queue.shift()) {
        try {
          await api(path(r), { method: "DELETE" });
          done.add(r.id);
        } catch (e) {
          // Already deleted by a colleague.
          if (e instanceof ApiError && e.status === 404) done.add(r.id);
          else failure ??= e;
        }
      }
    };
    await Promise.all(Array.from({ length: LANES }, lane));
    setBusy(false);
    // What could not be deleted stays selected.
    if (active) setPicked(new Set(targets.filter((r) => !done.has(r.id)).map((r) => r.id)));
    if (done.size) onDeleted(done);
    if (failure) fb.error(new Error(tr("{done} sur {n} supprimés. {reason}", { done: done.size, n, reason: errorMessage(failure) })));
    else fb.success(trn(n, "{n} élément supprimé.", "{n} éléments supprimés."));
  };

  const archiveRows = async (targets: T[]) => {
    if (!archive) return;
    const on = !targets.every(archive.has);
    setBusy(true);
    try {
      await archive.set(targets, on);
      clear();
      const n = targets.length;
      fb.success(on ? trn(n, "{n} élément archivé.", "{n} éléments archivés.") : trn(n, "{n} élément sorti des archives.", "{n} éléments sortis des archives."));
    } catch (e) {
      fb.error(e);
    } finally {
      setBusy(false);
    }
  };

  /** Follow the finger; the words behind the row are its ::before and ::after. */
  const slide = (e: PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x;
    if (!d.on) {
      if (Math.abs(dx) < MOVE_PX || Math.abs(dx) < Math.abs(e.clientY - d.y)) return;
      d.on = true;
      swallow.current = true;
      d.el.dataset.swiping = "";
    }
    d.dx = dx > 0 && !archive ? Math.min(dx / 5, 16) : dx;
    d.el.style.translate = `${d.dx}px`;
    d.el.toggleAttribute("data-armed", Math.abs(d.dx) >= SWIPE_PX);
  };
  const drop = (r: T | null) => {
    const d = drag.current;
    drag.current = null;
    if (!d?.on) return;
    d.el.style.transition = "translate 0.22s ease-out";
    d.el.style.translate = "0px";
    d.el.removeAttribute("data-armed");
    window.setTimeout(() => {
      d.el.style.transition = d.el.style.translate = "";
      delete d.el.dataset.swiping;
    }, 240);
    if (!r || Math.abs(d.dx) < SWIPE_PX) return;
    if (d.dx < 0) void removeRows([r]);
    else void archiveRows([r]);
  };

  const all = chosen.length === allowed.length;
  const bar = createPortal(
    <AnimatePresence>
      {active && (
        <motion.div
          data-assistant-avoid
          role="toolbar"
          aria-label={tr("Sélection")}
          initial={{ y: 80, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 80, opacity: 0 }}
          className="fixed inset-x-3 bottom-[calc(env(safe-area-inset-bottom,0px)+12px)] z-[60] mx-auto flex max-w-xl items-center gap-1 rounded-2xl bg-ink p-2 text-white shadow-2xl"
        >
          <button type="button" onClick={clear} disabled={busy} aria-label={tr("Annuler")} title={tr("Annuler")} className="grid h-11 w-9 shrink-0 place-items-center rounded-xl text-white/70 hover:bg-white/10 hover:text-white">
            <Icon name="x" className="h-5 w-5" />
          </button>
          <span className="min-w-0 flex-1 truncate text-sm" role="status">
            <b className="tabular-nums">{chosen.length}</b> <span className="max-sm:sr-only">{chosen.length > 1 ? tr("sélectionnés") : tr("sélectionné")}</span>
          </span>
          <button type="button" onClick={() => (all ? clear() : setPicked(new Set(allowed.map((r) => r.id))))} disabled={busy} className="h-11 shrink-0 rounded-xl px-2 text-sm font-medium text-white/80 sm:px-3 hover:bg-white/10 hover:text-white">
            {all ? tr("Tout désélectionner") : tr("Tout sélectionner")}
          </button>
          {archive && (
            <button type="button" onClick={() => void archiveRows(chosen)} disabled={busy} aria-label={chosen.every(archive.has) ? tr("Désarchiver") : tr("Archiver")} title={chosen.every(archive.has) ? tr("Désarchiver") : tr("Archiver")} className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-white/80 hover:bg-white/10 hover:text-white">
              <ArchiveIcon />
            </button>
          )}
          <button type="button" onClick={() => void removeRows(chosen)} disabled={busy} className="inline-flex h-11 shrink-0 items-center gap-2 rounded-xl bg-brand px-3 text-sm sm:px-4 font-semibold text-white hover:bg-brand-600 disabled:opacity-60">
            <Icon name="trash" className="h-4 w-4" /> <span className={archive && "max-[400px]:sr-only"}>{tr("Supprimer")}</span>
          </button>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );

  return {
    row,
    bar: (
      <>
        {bar}
        {frames.frames}
      </>
    ),
  };
}

const ArchiveIcon = () => (
  <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M3.5 4.5h17v4h-17zM5 8.5v11h14v-11M10 12.5h4" />
  </svg>
);

function stop(e: MouseEvent) {
  e.preventDefault();
  e.stopPropagation();
}
