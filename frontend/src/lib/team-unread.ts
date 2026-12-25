import { useEffect } from "react";
import { ApiError, api } from "./api";
import { inApp } from "./app-mode";
import { setBadge, useBadges } from "./badges";

export const loadTeamUnread = () => api<{ unread: number }>("team-chat/summary").then((r) => setBadge("chat", r.unread));

/** Unread messages of the team chat, beside its link. In the app, the tab bar already asks for them (mobile/tab-counts.ts). */
export function useTeamUnread() {
  const n = useBadges().chat;
  useEffect(() => {
    if (inApp) return;
    let off = false;
    const load = () => {
      if (off || document.visibilityState !== "visible") return;
      loadTeamUnread().catch((e) => (off = e instanceof ApiError && [401, 403].includes(e.status)));
    };
    load();
    const timer = window.setInterval(load, 60_000);
    document.addEventListener("visibilitychange", load);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", load);
    };
  }, []);
  return n;
}
