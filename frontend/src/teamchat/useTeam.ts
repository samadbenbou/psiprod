import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, api } from "../lib/api";
import { setBadge } from "../lib/badges";
import { TEAM_NEWS, setRing } from "../lib/ring";
import type { Team } from "./types";

/** Between two questions to the server: often while people write, then less and less. `idle`: time since the last news. */
export const waitFor = (idle: number) => (idle < 60_000 ? 3000 : idle < 300_000 ? 8000 : 20_000);

/** Calls `ask` again and again while the page is visible, and at once when a notification of the chat arrives. */
export function usePoll(ask: () => Promise<unknown>, wait: () => number) {
  const fn = useRef({ ask, wait });
  fn.current = { ask, wait };
  useEffect(() => {
    let timer = 0;
    let alive = true;
    let busy = false;
    let again = false;
    const run = async () => {
      window.clearTimeout(timer);
      if (document.visibilityState !== "visible") return;
      if (busy) return void (again = true);
      busy = true;
      await fn.current.ask().catch(() => {});
      busy = false;
      if (!alive) return;
      if (again) {
        again = false;
        return void run();
      }
      timer = window.setTimeout(() => void run(), fn.current.wait());
    };
    const news = (e: MessageEvent<{ teamChat?: boolean }>) => e.data?.teamChat && void run();
    const back = () => void run();
    timer = window.setTimeout(back, fn.current.wait());
    document.addEventListener("visibilitychange", back);
    navigator.serviceWorker?.addEventListener("message", news);
    window.addEventListener(TEAM_NEWS, back);
    return () => {
      alive = false;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", back);
      navigator.serviceWorker?.removeEventListener("message", news);
      window.removeEventListener(TEAM_NEWS, back);
    };
  }, []);
}

/** People and rooms. `null`: not signed in. `"shared"`: only the mailbox of the agency is open. `"error"`: no network. */
export function useTeam(room: number) {
  const [team, setTeam] = useState<Team | null | "shared" | "error" | undefined>();
  const open = useRef(room);
  open.current = room;
  const load = useCallback(
    () =>
      api<Team>(`team-chat${open.current ? `?room=${open.current}` : ""}`).then(
        (t) => {
          setTeam(t);
          setRing(t.ring);
          setBadge("chat", t.rooms.reduce((n, r) => n + (r.muted || r.id === open.current ? 0 : r.unread), 0));
        },
        (e) => setTeam((old) => (e instanceof ApiError && e.status === 401 ? null : e instanceof ApiError && e.status === 403 ? "shared" : old || "error")),
      ),
    [],
  );
  useEffect(() => void load(), [load]);
  usePoll(load, () => 15_000);
  return { team, load };
}
