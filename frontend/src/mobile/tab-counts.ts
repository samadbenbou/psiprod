import { useEffect } from "react";
import { waiting, type NavBadge } from "../admin/nav";
import { api, ApiError } from "../lib/api";
import { loadTeamUnread } from "../lib/team-unread";
import { setBadge, setNotices, setOpenTab, type TabNotice } from "../lib/badges";

const EVERY = 60_000;

/** `tab`: this tab counts by itself while it is open. */
const SOURCES: { load: () => Promise<void>; clear: () => void; tab?: string }[] = [
  {
    load: () => api<{ counts: { inbox: number } }>("mail/folders").then((r) => setBadge("mail", r.counts.inbox)),
    clear: () => setBadge("mail", 0),
  },
  {
    load: () => api<{ items: TabNotice[] }>("calendar/notices").then((r) => setNotices(r.items)),
    clear: () => setNotices([]),
  },
  {
    load: () => api<{ counts: Partial<Record<NavBadge, number>> }>("admin/notifications").then((r) => setBadge("admin", waiting(r.counts))),
    clear: () => setBadge("admin", 0),
  },
  { load: loadTeamUnread, clear: () => setBadge("chat", 0), tab: "chat" },
];

/** Keeps the red circles of the tab bar up to date, whichever tab is open. */
export function useTabCounts(tab: string) {
  useEffect(() => {
    setOpenTab(tab);
    // An account that is not signed in is asked again when another tab is opened.
    const off = new Set<number>();
    const load = () => {
      if (document.visibilityState !== "visible") return;
      SOURCES.forEach((s, i) => {
        if (off.has(i) || s.tab === tab) return;
        s.load().catch((e) => {
          if (!(e instanceof ApiError) || ![401, 403].includes(e.status)) return;
          off.add(i);
          s.clear();
        });
      });
    };
    load();
    const timer = window.setInterval(load, EVERY);
    document.addEventListener("visibilitychange", load);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", load);
    };
  }, [tab]);
}
