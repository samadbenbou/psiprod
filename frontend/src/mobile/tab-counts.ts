import { useEffect } from "react";
import { waiting, type NavBadge } from "../admin/nav";
import { api, ApiError } from "../lib/api";
import { TEAM_EVERY, loadTeamUnread } from "../lib/team-unread";
import { setBadge, setNotices, setOpenTab, type TabNotice } from "../lib/badges";

const EVERY = 60_000;

/** `tab`: this tab counts by itself while it is open. */
const SOURCES: { load: () => Promise<void>; clear: () => void; tab?: string; every?: number }[] = [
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
  { load: loadTeamUnread, clear: () => setBadge("chat", 0), tab: "chat", every: TEAM_EVERY },
];

/** Keeps the red circles of the tab bar up to date, whichever tab is open. */
export function useTabCounts(tab: string) {
  useEffect(() => {
    setOpenTab(tab);
    // An account that is not signed in is asked again when another tab is opened.
    const off = new Set<number>();
    const load = (every?: number) => {
      if (document.visibilityState !== "visible") return;
      SOURCES.forEach((s, i) => {
        if (off.has(i) || s.tab === tab || (every && s.every !== every)) return;
        s.load().catch((e) => {
          if (!(e instanceof ApiError) || ![401, 403].includes(e.status)) return;
          off.add(i);
          s.clear();
        });
      });
    };
    const all = () => load();
    load();
    const timer = window.setInterval(all, EVERY);
    const often = window.setInterval(() => load(TEAM_EVERY), TEAM_EVERY);
    document.addEventListener("visibilitychange", all);
    return () => {
      window.clearInterval(timer);
      window.clearInterval(often);
      document.removeEventListener("visibilitychange", all);
    };
  }, [tab]);
}
