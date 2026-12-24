import type { ReactNode } from "react";
import { setAssistantOpen, shortcutLabel, useAssistant } from "../admin/assistant/store";
import { cn } from "../lib/utils";
import { Sparkles } from "./Sparkles";

/** Class of the top bar on phones: the color of the page, so that only the search stands out. */
export const phoneBarCls = "app-bar app-bar-plain flex h-16 items-center gap-0.5 bg-canvas ps-3 pe-2 text-fg";

/**
 * Top bar of phones: one long search with the menu (`start`) and the picture (`account`) inside it,
 * then the bell and the assistant beside it.
 */
export function PhoneBar({ start, search, onSearch, account, bell, assistant }: { start: ReactNode; search: string; onSearch?: () => void; account: ReactNode; bell?: ReactNode; assistant?: ReactNode }) {
  return (
    <>
      <div className="me-1 flex h-12 min-w-0 flex-1 items-center rounded-full bg-fg/[0.08] px-1.5">
        {start}
        {onSearch ? (
          <button type="button" onClick={onSearch} className="h-full min-w-0 flex-1 truncate px-2 text-start text-base text-fg/65">
            {search}
          </button>
        ) : (
          <span className="flex-1" />
        )}
        {account}
      </div>
      {bell}
      {assistant}
    </>
  );
}

/** Opens PSI Assistant. `bar`: in the top bar of computers, a square like the buttons beside it. */
export function AssistantButton({ bar }: { bar?: boolean }) {
  const { enabled } = useAssistant();
  if (!enabled) return null;
  return (
    <button type="button" onClick={() => setAssistantOpen(true)} aria-label="PSI Assistant" title={bar ? `PSI Assistant (${shortcutLabel()})` : "PSI Assistant"} data-assistant-button="" className={cn("grid h-10 w-10 shrink-0 place-items-center text-brand-600", bar ? "rounded-xl border border-fg/10 bg-surface hover:border-fg/20" : "rounded-full active:bg-brand/10")}>
      <Sparkles still className={bar ? "h-6 w-6" : "h-7 w-7"} />
    </button>
  );
}
