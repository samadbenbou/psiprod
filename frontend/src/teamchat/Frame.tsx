import type { ReactNode } from "react";
import { tr } from "../admin/i18n";
import { IconButton } from "../admin/ui";
import { cn } from "../lib/utils";

/** Phones: over the whole screen, and as high as the keyboard leaves it (lib/keyboard.ts). */
export const FULL = "fixed inset-0 z-40 flex flex-col bg-canvas";
export const HEAD = "flex h-16 shrink-0 items-center gap-2 border-b border-fg/[0.07] bg-surface px-2 lg:bg-canvas";
export const BACK = "h-11 w-11 shrink-0 rounded-full [&_svg]:h-6 [&_svg]:w-6";

/** A page opened from a conversation: over it on phones, beside it on computers. */
export function Frame({ wide, title, sub, action, onBack, children }: { wide: boolean; title: string; sub?: string; action?: ReactNode; onBack: () => void; children: ReactNode }) {
  return (
    <aside aria-label={title} className={wide ? "flex w-[400px] shrink-0 flex-col border-s border-fg/[0.07] bg-canvas" : cn(FULL, "z-50")} data-fit="">
      <header className={HEAD}>
        <IconButton icon={wide ? "x" : "back"} label={tr(wide ? "Fermer" : "Retour")} onClick={onBack} className={BACK} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[17px] font-bold leading-6">{title}</span>
          {sub && <bdi className="block truncate text-[13px] text-fg/60">{sub}</bdi>}
        </span>
        {action}
      </header>
      {children}
    </aside>
  );
}
