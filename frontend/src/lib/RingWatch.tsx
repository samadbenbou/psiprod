import { lazy, Suspense, useEffect } from "react";
import { TEAM_NEWS, useRing } from "./ring";
import { loadTeamUnread } from "./team-unread";

const Ringing = lazy(() => import("../teamchat/Ringing"));

/** Beside every page of the team: shows the call of a colleague, whatever is open. */
export function RingWatch() {
  const ring = useRing();
  useEffect(() => {
    const ask = () => void loadTeamUnread().catch(() => {});
    const news = (e: MessageEvent<{ teamChat?: boolean }>) => e.data?.teamChat && ask();
    navigator.serviceWorker?.addEventListener("message", news);
    window.addEventListener(TEAM_NEWS, ask);
    return () => {
      navigator.serviceWorker?.removeEventListener("message", news);
      window.removeEventListener(TEAM_NEWS, ask);
    };
  }, []);
  return ring && <Suspense fallback={null}><Ringing key={ring.id} ring={ring} /></Suspense>;
}
