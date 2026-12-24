import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { cn } from "../lib/utils";

/**
 * "Create" on phones: bottom of the screen, on the right (on the left in Arabic), above the tab bar of the app.
 * With a `menu`, the page behind is blurred while it is open. Drawn in the body, so that the blur covers the headers too.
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
  return createPortal(
    <>
      {open && <div className="create-blur fixed inset-0 z-[106] bg-canvas/50 backdrop-blur-md lg:hidden" onClick={close} aria-hidden="true" />}
      <div className={cn("create-button fixed bottom-[calc(var(--app-tabs,env(safe-area-inset-bottom,0px))+14px)] end-4 lg:hidden", open ? "z-[107]" : "z-20")}>
        {open && (
          <div role="menu" aria-label={title ?? label} className="create-menu absolute bottom-full end-0 mb-3 max-h-[60dvh] w-72 max-w-[calc(100vw-2rem)] overflow-y-auto rounded-2xl border border-fg/10 bg-surface p-1.5 text-fg shadow-xl">
            {menu?.(close)}
          </div>
        )}
        <button
          type="button"
          onClick={menu ? () => setOpen(!open) : onClick}
          aria-expanded={menu && open}
          aria-haspopup={menu && "menu"}
          title={title}
          className="flex h-12 items-center gap-2 rounded-full bg-brand pe-6 ps-5 text-[15px] font-semibold text-white shadow-lg shadow-ink/30 active:bg-brand-600"
        >
          <span className={cn("transition-transform duration-200", open && "rotate-45")}>{icon}</span>
          {label}
        </button>
      </div>
    </>,
    document.body,
  );
}
