import type { ReactNode } from "react";
import { Link } from "react-router";
import { cn, menuLine } from "../lib/utils";
import { I } from "../suite/icons";

/** See-through tile behind the icons of a group. The icons are white, and dark on the light theme, where white would not show. */
const TONES = {
  red: "bg-brand/25",
  orange: "bg-[#d06a1f]/25",
  green: "bg-[#2f8547]/30",
  blue: "bg-[#3568cf]/30",
  violet: "bg-[#7a4bc9]/30",
  grey: "bg-[#5b606b]/30",
};

export type SettingsGroup = {
  title: string;
  tone: keyof typeof TONES;
  items: { key: string; to: string; title: string; icon: string; /** Second line: what is chosen now, or what is inside. */ hint?: ReactNode; /** In place of the icon. */ picture?: ReactNode; onClick?: () => void }[];
};

/**
 * The menu of every settings page: groups with a title, and a colored icon for each line.
 * Phones show it alone, as large lines; `side` is the one of computers, beside the open section.
 */
export function SettingsMenu({ groups, label, current, side, className }: { groups: SettingsGroup[]; label: string; current?: string | null; side?: boolean; className?: string }) {
  return (
    <nav aria-label={label} className={cn(side ? "space-y-4" : "space-y-7", className)}>
      {groups.filter((g) => g.items.length).map((g) => (
        <section key={g.title}>
          <h2 className={cn("font-semibold text-fg/55", side ? "mb-1 px-3 text-xs" : "mb-2 px-5 text-[15px]")}>{g.title}</h2>
          <ul className={side ? "space-y-0.5" : "overflow-hidden rounded-3xl bg-surface"}>
            {g.items.map((x, i) => (
              <li key={x.key}>
                <Link to={x.to} onClick={x.onClick} aria-current={current === x.key ? "page" : undefined} className={cn("flex items-center text-start", side ? cn("gap-3 px-3 py-1.5", menuLine(current === x.key)) : "gap-4 ps-5 active:bg-brand/10")}>
                  {x.picture ?? (
                    <span className={cn("grid shrink-0 place-items-center text-fg dark:text-white", TONES[g.tone], side ? "h-7 w-7 rounded-lg" : "h-9 w-9 rounded-[10px]")}>
                      <I n={x.icon} className={side ? "h-4 w-4" : "h-5 w-5"} />
                    </span>
                  )}
                  <span className={cn("flex min-w-0 flex-1 items-center gap-2", !side && "min-h-[68px] py-2.5 pe-4", !side && i > 0 && "border-t border-fg/[0.08]")}>
                    <span className="min-w-0 flex-1">
                      <span className={cn("block", side ? "text-sm" : "text-base font-medium")}>{x.title}</span>
                      {x.hint && <span className={cn("block truncate text-fg/55", side ? "text-xs" : "mt-0.5 text-sm")}>{x.hint}</span>}
                    </span>
                    {!side && <I n="chevronRight" className="h-4 w-4 shrink-0 text-fg/40 rtl:rotate-180" />}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </nav>
  );
}
