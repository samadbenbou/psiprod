import { useEffect, useState, type CSSProperties } from "react";
import { tr } from "../admin/i18n";
import { useBadges, type BadgeTab } from "../lib/badges";

/** Drawn twice: as lines, and filled (`lines` cut out of `body`) for the open tab. */
const TABS = [
  { id: "app", root: "/app", label: "Accueil", body: "M3 11 12 3l9 8v10H3z", lines: "M9.5 21v-6h5v6" },
  { id: "mail", root: "/mail", label: "Mail", body: "M3 5h18v14H3z", lines: "M3 7l9 6 9-6" },
  { id: "chat", root: "/chat", label: "Chat", body: "M21 11.5a8.5 8.500 0 0 1-12.300 7.600L3 21l1.900-5.700A8.500 8.500 0 1 1 21 11.500z", lines: "M8.500 11.500h.01M12.500 11.500h.01M16.500 11.500h.01" },
  { id: "calendar", root: "/calendar", label: "Calendrier", body: "M3 5h18v16H3z", lines: "M3 10h18", over: "M16 3v4M8 3v4" },
  { id: "tasks", root: "/calendar?view=tasks", label: "Tâches", body: "M3 3h18v18H3z", lines: "M7 8.5l1.2 1.2L10.5 7.300M13 8.5h4M7 15.5l1.2 1.2 2.3-2.4M13 15.5h4" },
  { id: "admin", root: "/admin", label: "Admin", body: "M3 3h7v9H3zM14 3h7v5h-7zM14 12h7v9h-7zM3 16h7v5H3z", lines: "" },
];
export type Tab = (typeof TABS)[number];

/** Tab bar of the app: white or black glass above the bottom of the screen; the red frame slides to the tab that is touched. */
export function TabBar({ current, onOpen }: { current: string; onOpen: (tab: Tab) => void }) {
  const badges = useBadges();
  // The frame leaves at once, without waiting for the page to be loaded.
  const [touched, setTouched] = useState("");
  useEffect(() => setTouched(""), [current]);
  const open = touched || current;
  const at = TABS.findIndex((t) => t.id === open);
  return (
    <nav className="app-tabs" aria-label={tr("Navigation")} data-assistant-avoid="">
      <span className="app-tab-frame" aria-hidden="true" style={{ "--at": Math.max(0, at), opacity: at < 0 ? 0 : 1 } as CSSProperties} />
      {TABS.map((t) => {
        const n = badges[t.id as BadgeTab] ?? 0;
        return (
          <button
            key={t.id}
            type="button"
            className="app-tab"
            data-on={t.id === open ? "" : undefined}
            aria-current={t.id === current ? "page" : undefined}
            onClick={() => {
              if (t.id !== current) setTouched(t.id);
              onOpen(t);
            }}
          >
            <span className="relative">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d={t.body} />
                <path d={t.lines} className="app-tab-lines" />
                <path d={t.body} fill="currentColor" className="app-tab-fill" />
                <path d={t.lines} className="app-tab-cut" />
                {t.over && <path d={t.over} />}
              </svg>
              {n > 0 && (
                <span className="app-tab-count">
                  <span aria-hidden="true">{n > 99 ? "99+" : n}</span>
                  <span className="sr-only">{tr("{n} à voir", { n })}</span>
                </span>
              )}
            </span>
            <span className="sr-only">{tr(t.label)}</span>
          </button>
        );
      })}
    </nav>
  );
}
