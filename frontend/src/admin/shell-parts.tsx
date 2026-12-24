/** Parts of the admin's frame that the home page of the mobile app shows too: search and "Create". */
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "react-router";
import { cn, createPill, createPlace, menuLine } from "../lib/utils";
import { useAdmin } from "./context";
import { tr } from "./i18n";
import { NAV, QUICK_CREATE, searchNav } from "./nav";
import { Button, Icon } from "./ui";

/** Nav groups filtered by role and by the modules the API implements. */
export function useVisibleNav() {
  const { can, has } = useAdmin();
  return useMemo(
    () => NAV.map((g) => ({ ...g, items: g.items.filter((it) => can(it.section) && has(it.feature)) })).filter((g) => g.items.length > 0),
    [can, has],
  );
}

/** Every page and "+ New" action the signed-in user can open, for the searches. `group` is a source string. */
export function useSearchEntries() {
  const groups = useVisibleNav();
  const { can, has } = useAdmin();
  return useMemo(
    () => ({
      pages: groups.flatMap((g) => g.items.map((it) => ({ ...it, group: g.title || "Général" }))),
      actions: QUICK_CREATE.filter((a) => can(a.section) && has(a.feature)).map((a) => ({ ...a, group: "Créer" })),
    }),
    [groups, can, has],
  );
}

/* ====================================================== command palette */

export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { pages, actions } = useSearchEntries();
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const [index, setIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const entries = useMemo(() => searchNav([...actions, ...pages], q), [actions, pages, q]);

  useEffect(() => {
    if (open) {
      setQ("");
      setIndex(0);
      window.setTimeout(() => inputRef.current?.focus(), 30);
    }
  }, [open]);
  useEffect(() => setIndex(0), [q]);

  const go = (to: string) => {
    onClose();
    navigate(to);
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-[150] flex items-start justify-center px-4 pt-[12vh]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <div className="absolute inset-0 bg-ink/50 backdrop-blur-[2px]" onClick={onClose} />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={tr("Search the admin")}
            initial={{ y: -12, scale: 0.98 }}
            animate={{ y: 0, scale: 1 }}
            exit={{ y: -12, scale: 0.98 }}
            className="relative w-full max-w-xl overflow-hidden rounded-2xl border border-fg/10 bg-surface shadow-2xl"
          >
            <div className="flex items-center gap-3 border-b border-fg/[0.08] px-4">
              <Icon name="search" className="h-4 w-4 text-fg/40" />
              <input
                ref={inputRef}
                autoFocus // in the same tap: iPhones only open the keyboard then
                value={q}
                onChange={(e) => setQ(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "ArrowDown") {
                    e.preventDefault();
                    setIndex((i) => Math.min(entries.length - 1, i + 1));
                  } else if (e.key === "ArrowUp") {
                    e.preventDefault();
                    setIndex((i) => Math.max(0, i - 1));
                  } else if (e.key === "Enter" && entries[index]) {
                    go(entries[index].to);
                  } else if (e.key === "Escape") onClose();
                }}
                placeholder={tr("Rechercher une page ou une action… (factures, SEO, candidatures)")}
                className="h-14 w-full bg-transparent text-[15px] outline-none placeholder:text-fg/35"
              />
              <kbd className="rounded border border-fg/15 px-1.5 py-0.5 text-[10px] text-fg/45">{tr("ESC")}</kbd>
            </div>
            <ul className="max-h-[50vh] overflow-y-auto p-2">
              {entries.length === 0 && <li className="px-3 py-8 text-center text-sm text-fg/45">{tr("Aucun résultat.")}</li>}
              {entries.map((e, i) => (
                <li key={`${e.group}-${e.to}`}>
                  <button
                    type="button"
                    onMouseEnter={() => setIndex(i)}
                    onClick={() => go(e.to)}
                    className={cn("flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-start text-sm", i === index ? "bg-brand/10 text-fg" : "text-fg/75")}
                  >
                    <span className={cn("grid h-8 w-8 shrink-0 place-items-center rounded-lg", i === index ? "bg-brand text-white" : "bg-fg/[0.05] text-fg/55")}>
                      <Icon name={e.icon} className="h-4 w-4" />
                    </span>
                    <span className="flex-1 truncate font-medium">{tr(e.label)}</span>
                    <span className="text-xs text-fg/40">{tr(e.group)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function Dropdown({ button, children, align = "end", up }: { button: (open: boolean, toggle: () => void) => ReactNode; children: (close: () => void) => ReactNode; align?: "start" | "end" | "center"; /** Opens above the button. */ up?: boolean }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const k = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", h);
    document.addEventListener("keydown", k);
    return () => {
      document.removeEventListener("mousedown", h);
      document.removeEventListener("keydown", k);
    };
  }, [open]);
  return (
    <div ref={ref} className="relative">
      {button(open, () => setOpen((o) => !o))}
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.15 }}
            className={cn("absolute z-50 min-w-[230px] overflow-hidden rounded-xl border border-fg/10 bg-surface p-1.5 shadow-xl", up ? "bottom-full mb-2" : "top-full mt-2", align === "center" ? "inset-x-1/2 -ms-[125px] w-[250px]" : align === "end" ? "end-0" : "start-0")}
          >
            {children(() => setOpen(false))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** "+ Nouveau": what the signed-in user can create. `floating`: the button at the bottom of the screen, on phones. */
export function CreateMenu({ floating }: { floating?: boolean }) {
  const { can, has } = useAdmin();
  const navigate = useNavigate();
  const creates = QUICK_CREATE.filter((a) => can(a.section) && has(a.feature));
  if (!creates.length) return null;
  const menu = (
    <Dropdown
      up={floating}
      align={floating ? "center" : "end"}
      button={(open, toggle) =>
        floating ? (
          <button type="button" onClick={toggle} aria-expanded={open} className={createPill}>
            <Icon name="plus" className="h-5 w-5" /> {tr("Créer")}
          </button>
        ) : (
          <Button variant="primary" icon="plus" onClick={toggle} aria-expanded={open}>
            {tr("Nouveau")}
          </Button>
        )
      }
    >
      {(close) =>
        creates.map((c) => (
          <button
            key={c.to}
            type="button"
            onClick={() => {
              close();
              navigate(c.to);
            }}
            className={cn("flex w-full items-center gap-3 px-3 py-2 text-start text-sm", floating && "py-2.5", menuLine())}
          >
            <Icon name={c.icon} className="h-4 w-4 text-fg/50" /> {tr(c.label)}
          </button>
        ))
      }
    </Dropdown>
  );
  return floating ? <div className={createPlace}>{menu}</div> : menu;
}
