import type { CSSProperties } from "react";
import { cn } from "../lib/utils";

/** Two or three choices of the same width. The red frame slides to the one that is touched, as in the tab bar of the app. */
export function SlideTabs<T extends string>({ label, tabs, value, onChange, className }: { label: string; tabs: readonly (readonly [T, string])[]; value: T; onChange: (v: T) => void; className?: string }) {
  const at = Math.max(0, tabs.findIndex(([id]) => id === value));
  return (
    <div role="group" aria-label={label} className={cn("relative grid auto-cols-fr grid-flow-col rounded-full bg-fg/[0.06] p-1", className)}>
      <span
        aria-hidden="true"
        style={{ width: `calc((100% - 0.5rem) / ${tabs.length})`, "--at": `${at * 100}%` } as CSSProperties}
        className="absolute inset-y-1 start-1 translate-x-(--at) rounded-full border border-brand/40 bg-brand/15 transition-transform duration-[420ms] ease-[cubic-bezier(0.34,1.3,0.64,1)] motion-reduce:transition-none rtl:-translate-x-(--at) dark:border-brand/75 dark:bg-brand/40"
      />
      {tabs.map(([id, text]) => (
        <button key={id} type="button" aria-pressed={value === id} onClick={() => onChange(id)} className={cn("relative min-w-0 truncate rounded-full px-4 font-medium transition-colors duration-200", value === id ? "text-fg" : "text-fg/65 hover:text-fg")}>
          {text}
        </button>
      ))}
    </div>
  );
}
