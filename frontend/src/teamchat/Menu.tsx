import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Icon } from "../admin/icons";
import { useMove } from "../lib/motion";
import { cn } from "../lib/utils";

export type MenuItem = { icon: string; label: string; red?: boolean; run: () => void };
/** Where a menu was asked for: the finger or the mouse, or the button that was pressed. */
export type Spot = { x: number; y: number; /** Over this point, not under it. */ up?: boolean };

export const under = (el: Element): Spot => {
  const r = el.getBoundingClientRect();
  return { x: document.documentElement.dir === "rtl" ? r.left : r.right, y: r.bottom + 4 };
};

export function MenuLines({ items, onClose }: { items: MenuItem[]; onClose: () => void }) {
  return items.map((i) => (
    <button
      key={i.label}
      type="button"
      role="menuitem"
      onClick={() => {
        onClose();
        i.run();
      }}
      className={cn("flex h-11 w-full items-center gap-3 rounded-xl px-3 text-start text-[15px] font-medium hover:bg-fg/[0.06] active:bg-fg/[0.08] lg:h-10 lg:text-sm", i.red && "text-brand-600")}
    >
      <Icon name={i.icon} className="h-5 w-5 shrink-0" />
      <span className="min-w-0 flex-1 truncate">{i.label}</span>
    </button>
  ));
}

/** Small menu at a point of the screen, moved so that all of it is seen. */
export function Menu({ at, items, head, onClose }: { at: Spot; items: MenuItem[]; head?: ReactNode; onClose: () => void }) {
  const root = useMove<HTMLDivElement>();
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const { offsetWidth: w, offsetHeight: h } = el;
    const rtl = document.documentElement.dir === "rtl";
    const left = (rtl ? at.x : at.x - w) < 8 || (rtl ? at.x + w : at.x) > window.innerWidth - 8 ? (rtl ? at.x - w : at.x) : rtl ? at.x : at.x - w;
    el.style.left = `${Math.max(8, Math.min(window.innerWidth - w - 8, left))}px`;
    el.style.top = `${Math.max(8, Math.min(window.innerHeight - h - 12, at.up ? at.y - h : at.y))}px`;
  }, [at]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    window.addEventListener("resize", onClose);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("resize", onClose);
    };
  }, [onClose]);
  return createPortal(
    <div ref={root} className="fixed inset-0 z-[110]" onContextMenu={(e) => e.preventDefault()}>
      <div className="absolute inset-0" onClick={onClose} />
      <div ref={box} data-move="pop" role="menu" className="absolute max-h-[calc(100dvh-1.5rem)] w-64 overflow-y-auto rounded-2xl border border-fg/10 bg-surface p-1.5 text-fg shadow-2xl">
        {head}
        <MenuLines items={items} onClose={onClose} />
      </div>
    </div>,
    document.body,
  );
}
