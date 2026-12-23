import { useEffect, useRef, useState, type MouseEvent, type PointerEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { ApiError, api } from "../lib/api";
import { tr, trn } from "./i18n";
import { Icon, errorMessage, useFeedback } from "./ui";

/** Props to spread on a row (<tr>, <li>, card…); its look comes from [data-pick] in styles.css. */
export type RowProps = {
  "data-pick"?: "off" | "on";
  "data-picking"?: "";
  onPointerDown?: (e: PointerEvent) => void;
  onPointerMove?: (e: PointerEvent) => void;
  onPointerUp?: () => void;
  onPointerCancel?: () => void;
  onPointerLeave?: () => void;
  onContextMenu?: (e: MouseEvent) => void;
  onClickCapture?: (e: MouseEvent) => void;
};

const HOLD_MS = 450;
const MOVE_PX = 10;
/** Requests sent at the same time while deleting. */
const LANES = 4;

/**
 * Long press on a row of a list starts a selection; a tap then adds or removes rows, and the bar at the bottom deletes
 * them after a confirmation. Only rows on screen count: a row hidden by a filter is never deleted by surprise.
 */
export function useRowSelect<T extends { id?: number | string | null }>({
  rows,
  path,
  text = "Cette action est définitive.",
  canPick,
  onStart,
  onDeleted,
}: {
  rows: T[];
  /** DELETE route of a row. */
  path: (row: T) => string;
  /** What deleting means for this list, shown in the confirmation. */
  text?: string;
  canPick?: (row: T) => boolean;
  onStart?: () => void;
  onDeleted: (ids: Set<T["id"]>) => void;
}): { row: (row: T) => RowProps; bar: ReactNode } {
  const fb = useFeedback();
  const [picked, setPicked] = useState<Set<T["id"]>>(new Set());
  const [busy, setBusy] = useState(false);
  const hold = useRef<{ timer: number; x: number; y: number } | null>(null);
  const swallow = useRef(false);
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

  const row = (r: T): RowProps => {
    if (r.id == null || (canPick && !canPick(r))) return active ? { "data-picking": "", onClickCapture: stop } : {};
    const id = r.id;
    return {
      "data-pick": picked.has(id) ? "on" : "off",
      ...(active ? { "data-picking": "" as const } : {}),
      onPointerDown: (e) => {
        swallow.current = false;
        release();
        if (active || busy || e.button !== 0 || (e.target as Element).closest("input, select, textarea, [contenteditable], .touch-none")) return;
        const timer = window.setTimeout(() => {
          hold.current = null;
          swallow.current = true;
          window.getSelection()?.removeAllRanges();
          navigator.vibrate?.(15);
          onStart?.();
          setPicked(new Set([id]));
        }, HOLD_MS);
        hold.current = { timer, x: e.clientX, y: e.clientY };
      },
      onPointerMove: (e) => {
        if (hold.current && Math.hypot(e.clientX - hold.current.x, e.clientY - hold.current.y) > MOVE_PX) release();
      },
      onPointerUp: release,
      onPointerCancel: release,
      onPointerLeave: release,
      // Android opens the link menu on a long press.
      onContextMenu: (e) => {
        if (hold.current || swallow.current) e.preventDefault();
      },
      onClickCapture: (e) => {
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

  const remove = async () => {
    const n = chosen.length;
    if (!(await fb.confirm({ title: trn(n, "Supprimer {n} élément ?", "Supprimer {n} éléments ?"), text, confirmLabel: "Supprimer", danger: true }))) return;
    setBusy(true);
    const queue = [...chosen];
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
    setPicked(new Set(chosen.filter((r) => !done.has(r.id)).map((r) => r.id)));
    if (done.size) onDeleted(done);
    if (failure) fb.error(new Error(tr("{done} sur {n} supprimés. {reason}", { done: done.size, n, reason: errorMessage(failure) })));
    else fb.success(trn(n, "{n} élément supprimé.", "{n} éléments supprimés."));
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
          <button type="button" onClick={clear} disabled={busy} aria-label={tr("Annuler")} title={tr("Annuler")} className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-white/70 hover:bg-white/10 hover:text-white">
            <Icon name="x" className="h-5 w-5" />
          </button>
          <span className="min-w-0 flex-1 truncate text-sm" role="status">
            <b className="tabular-nums">{chosen.length}</b> <span className="max-sm:sr-only">{chosen.length > 1 ? tr("sélectionnés") : tr("sélectionné")}</span>
          </span>
          <button type="button" onClick={() => (all ? clear() : setPicked(new Set(allowed.map((r) => r.id))))} disabled={busy} className="h-11 shrink-0 rounded-xl px-3 text-sm font-medium text-white/80 hover:bg-white/10 hover:text-white">
            {all ? tr("Tout désélectionner") : tr("Tout sélectionner")}
          </button>
          <button type="button" onClick={() => void remove()} disabled={busy} className="inline-flex h-11 shrink-0 items-center gap-2 rounded-xl bg-brand px-4 text-sm font-semibold text-white hover:bg-brand-600 disabled:opacity-60">
            <Icon name="trash" className="h-4 w-4" /> {tr("Supprimer")}
          </button>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );

  return { row, bar };
}

function stop(e: MouseEvent) {
  e.preventDefault();
  e.stopPropagation();
}
