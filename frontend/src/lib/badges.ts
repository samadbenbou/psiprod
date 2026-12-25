import { useSyncExternalStore } from "react";

/**
 * Red circles of the mobile app's tab bar: unread mail, what colleagues added to the calendar or to the tasks since
 * the tab was last opened, and who is waiting in the admin. Each app writes its count here as soon as it knows it.
 */
export type BadgeTab = "mail" | "chat" | "calendar" | "tasks" | "admin";
export type TabNotice = { id: number; kind: string; unseen: boolean };

let counts: Record<BadgeTab, number> = { mail: 0, chat: 0, calendar: 0, tasks: 0, admin: 0 };
const listeners = new Set<() => void>();

export function setBadge(tab: BadgeTab, n: number) {
  if (counts[tab] === n) return;
  counts = { ...counts, [tab]: n };
  listeners.forEach((l) => l());
}

export const useBadges = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => void listeners.delete(l);
    },
    () => counts,
  );

let notices: TabNotice[] = [];
let openTab = "";
const SEEN = "psi_tab_seen_";
const tabOf = (n: TabNotice) => (n.kind === "task" ? "tasks" : "calendar");

function countNotices() {
  for (const tab of ["calendar", "tasks"] as const) {
    const mine = notices.filter((n) => tabOf(n) === tab);
    let seen = 0;
    try {
      seen = Number(localStorage.getItem(SEEN + tab)) || 0;
      if (openTab === tab && mine[0] && mine[0].id > seen) localStorage.setItem(SEEN + tab, String(mine[0].id));
    } catch {
      /* private browsing */
    }
    setBadge(tab, openTab === tab ? 0 : mine.filter((n) => n.unseen && n.id > seen).length);
  }
}

/** Newest first, as the bell of Mail and Calendar receives them. */
export function setNotices(list: TabNotice[]) {
  notices = list;
  countNotices();
}

/** Opening Calendar or Tasks takes its circle away; the bell keeps its own count. */
export function setOpenTab(tab: string) {
  openTab = tab;
  countNotices();
}
