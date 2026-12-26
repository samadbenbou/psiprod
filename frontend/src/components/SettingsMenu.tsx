import type { ReactNode } from "react";
import { Link } from "react-router";
import { cn, menuLine } from "../lib/utils";
import { I } from "../suite/icons";

export type SettingsGroup = {
  title: string;
  items: { key: string; /** Nothing: a button, for `onClick`. */ to?: string; danger?: boolean; title: string; icon: string; /** Second line: what is chosen now, or what is inside. */ hint?: ReactNode; /** In place of the icon. */ picture?: ReactNode; onClick?: () => void }[];
};

/**
 * The menu of every settings page: groups with a title, and a white icon on dark grey for each line.
 * Phones show it alone, as large lines; `side` is the one of computers, beside the open section.
 */
export function SettingsMenu({ groups, label, current, side, className }: { groups: SettingsGroup[]; label: string; current?: string | null; side?: boolean; className?: string }) {
  return (
    <nav aria-label={label} className={cn(side ? "space-y-4" : "space-y-7", className)}>
      {groups.filter((g) => g.items.length).map((g) => (
        <section key={g.title || g.items[0].key}>
          {g.title && <h2 className={cn("font-semibold text-fg/55", side ? "mb-1 px-3 text-xs" : "mb-2 px-5 text-[15px]")}>{g.title}</h2>}
          <ul className={side ? "space-y-0.5" : "overflow-hidden rounded-3xl bg-surface"}>
            {g.items.map((x, i) => {
              const cls = cn("flex w-full items-center text-start", side ? cn("gap-3 px-3 py-1.5", menuLine(current === x.key)) : "gap-4 ps-5 active:bg-brand/10");
              const line = (
                <>
                  {x.picture ?? (
                    <span className={cn("grid shrink-0 place-items-center rounded-full bg-[#3a3d45] text-white", side ? "h-7 w-7" : "h-9 w-9")}>
                      <I n={x.icon} className={side ? "h-4 w-4" : "h-5 w-5"} />
                    </span>
                  )}
                  <span className={cn("flex min-w-0 flex-1 items-center gap-2", !side && "min-h-[68px] py-2.5 pe-4", !side && i > 0 && "border-t border-fg/[0.08]")}>
                    <span className="min-w-0 flex-1">
                      <span className={cn("block", side ? "text-sm" : "text-base font-medium", x.danger && "text-brand-600")}>{x.title}</span>
                      {x.hint && <span className={cn("block truncate text-fg/55", side ? "text-xs" : "mt-0.5 text-sm")}>{x.hint}</span>}
                    </span>
                    {!side && x.to && <I n="chevronRight" className="h-4 w-4 shrink-0 text-fg/40 rtl:rotate-180" />}
                  </span>
                </>
              );
              return (
                <li key={x.key}>
                  {x.to ? (
                    <Link to={x.to} onClick={x.onClick} aria-current={current === x.key ? "page" : undefined} className={cls}>
                      {line}
                    </Link>
                  ) : (
                    <button type="button" onClick={x.onClick} className={cls}>
                      {line}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </nav>
  );
}
