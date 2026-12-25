import type { Lang } from "../lib/types";
import { cn } from "../lib/utils";

const LABEL: Record<Lang, string> = { fr: "Effacer la recherche", en: "Clear search", ar: "مسح البحث" };

/** The × at the end of a search field: empties it at once and leaves the cursor there. Goes in the same div or label as the input. */
export function ClearSearch({ value, onClear, lang, className }: { value: string; onClear: () => void; lang: Lang; className?: string }) {
  if (!value) return null;
  return (
    <button
      type="button"
      onMouseDown={(e) => e.preventDefault()} // the keyboard of the phone stays open
      onClick={(e) => {
        e.preventDefault(); // some fields are inside a label
        const field = e.currentTarget.closest("div, label")?.querySelector("input");
        onClear();
        field?.focus();
      }}
      title={LABEL[lang]}
      aria-label={LABEL[lang]}
      className={cn("grid shrink-0 place-items-center rounded-lg opacity-60 transition-opacity hover:opacity-100", className)}
    >
      <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
        <path d="M18 6 6 18M6 6l12 12" />
      </svg>
    </button>
  );
}
