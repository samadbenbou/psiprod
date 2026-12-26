import { useEffect, useRef, useState, type ReactNode, type TouchEvent } from "react";
import { createPortal } from "react-dom";
import { useMove } from "../lib/motion";
import { cn } from "../lib/utils";

/**
 * "Create", on phones and computers: bottom of the screen, on the right (on the left in Arabic), above the tab bar of the app.
 * With a `menu`, the page behind is blurred while it is open. Drawn in the body, so that the blur covers the headers too.
 * The finger can also slide from the button to the menu, or over the menu: the line under it is marked, and lifting the finger opens it.
 */
export function CreateButton({ icon, label, title, onClick, menu }: { icon: ReactNode; label: string; title?: string; onClick?: () => void; menu?: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [open]);
  const slide = useSlide(!!menu, open, () => setOpen(true));
  return createPortal(
    <>
      {open && <Blur className="fixed inset-0 z-[106] bg-canvas/50 backdrop-blur-md" onClick={close} />}
      <div {...slide} className={cn("create-button touch-none select-none [-webkit-touch-callout:none] fixed bottom-[calc(var(--app-tabs,env(safe-area-inset-bottom,0px))+14px)] end-4 lg:bottom-[calc(var(--app-tabs,0px)+24px)] lg:end-10", open ? "z-[107]" : "z-20")}>
        {open && (
          <Menu label={title ?? label} className="create-menu absolute bottom-full end-0 mb-3 origin-bottom-right rtl:origin-bottom-left max-h-[calc(100dvh-13rem)] w-[19rem] max-w-[calc(100vw-2rem)] overflow-y-auto rounded-3xl border border-fg/10 bg-surface p-3 text-fg shadow-xl">
            {menu?.(close)}
          </Menu>
        )}
        <button
          type="button"
          onClick={menu ? () => setOpen(!open) : onClick}
          aria-expanded={menu && open}
          aria-haspopup={menu && "menu"}
          title={title}
          className="create-pill flex h-12 items-center rounded-full bg-brand pe-6 ps-5 text-[17px] font-semibold text-white shadow-lg shadow-ink/30 active:bg-brand-600"
        >
          <span className={cn("transition-transform duration-200", open && "rotate-45")}>{icon}</span>
          {/* Folded while a list is scrolled in the app (mobile/scroll-away.ts). */}
          <span className="create-label grid grid-cols-[1fr]">
            <span className="min-w-0 overflow-hidden whitespace-nowrap">
              <span className="ps-2">{label}</span>
            </span>
          </span>
        </button>
      </div>
    </>,
    document.body,
  );
}

/** Held this long, the button opens its menu without being released. */
const HOLD_MS = 280;
const LINE = "[role=menuitem]";

function useSlide(on: boolean, open: boolean, show: () => void) {
  const touch = useRef<{ x: number; y: number; menu: boolean; sliding: boolean; timer: number; line: HTMLElement | null } | null>(null);
  const mark = (line: HTMLElement | null) => {
    const t = touch.current;
    if (!t || t.line === line) return;
    t.line?.removeAttribute("data-over");
    line?.setAttribute("data-over", "");
    line?.scrollIntoView({ block: "nearest" });
    if (line) navigator.vibrate?.(5);
    t.line = line;
  };
  const stop = () => {
    window.clearTimeout(touch.current?.timer);
    mark(null);
    touch.current = null;
  };
  useEffect(() => () => window.clearTimeout(touch.current?.timer), []);
  if (!on) return {};
  return {
    onTouchStart: (e: TouchEvent<HTMLElement>) => {
      if (e.touches.length > 1) return stop();
      const line = (e.target as Element).closest<HTMLElement>(LINE);
      const { clientX: x, clientY: y } = e.touches[0];
      const menu = !!(e.target as Element).closest(".create-menu");
      touch.current = { x, y, menu, sliding: menu, timer: 0, line: null };
      if (menu) mark(line);
      else if (!open)
        touch.current.timer = window.setTimeout(() => {
          if (touch.current) touch.current.sliding = true;
          show();
        }, HOLD_MS);
    },
    onTouchMove: (e: TouchEvent<HTMLElement>) => {
      const t = touch.current;
      if (!t) return;
      const { clientX: x, clientY: y } = e.touches[0];
      if (!t.sliding) {
        if (Math.hypot(x - t.x, y - t.y) < 10) return;
        window.clearTimeout(t.timer);
        t.sliding = true;
        if (!open) show();
      }
      mark(document.elementFromPoint(x, y)?.closest<HTMLElement>(`.create-menu ${LINE}`) ?? null);
    },
    onTouchEnd: (e: TouchEvent<HTMLElement>) => {
      const t = touch.current;
      if (!t) return;
      const { line, sliding } = t;
      stop();
      // A plain touch of the button goes on as a click.
      if (!sliding) return;
      e.preventDefault();
      line?.click();
    },
    onTouchCancel: stop,
  };
}

const Blur = (p: { className: string; onClick: () => void }) => <div ref={useMove<HTMLDivElement>()} data-move="fade" aria-hidden="true" {...p} />;

function Menu({ label, className, children }: { label: string; className: string; children: ReactNode }) {
  return (
    <div ref={useMove<HTMLDivElement>()} data-move="pop" role="menu" aria-label={label} className={className}>
      {children}
    </div>
  );
}
