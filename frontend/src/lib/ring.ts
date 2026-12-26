import { useSyncExternalStore } from "react";
import { api } from "./api";
import { inApp } from "./app-mode";

/** A colleague is calling (api/_lib/team-calls.js). `channel`: "" between two people. `until`: when it stops ringing. */
export type Ring = { id: number; room: number; channel: string; video: boolean; name: string; photo: string; until: number };

let now: Ring | null = null;
/** Answered or refused here: the news of a moment ago must not make it ring again. */
let done = 0;
const readers = new Set<() => void>();

/** What the server says each time it is asked for news of the chat. */
export function setRing(ring: Ring | null | undefined) {
  const next = ring && ring.id !== done ? ring : null;
  if (now?.id === next?.id) return;
  now = next;
  readers.forEach((f) => f());
}
export function endRing(id: number) {
  done = id;
  if (now?.id === id) setRing(null);
}
export const useRing = () =>
  useSyncExternalStore(
    (f) => {
      readers.add(f);
      return () => void readers.delete(f);
    },
    () => now,
  );

/** Something new in the chat, told by a notification: ask the server now. */
export const TEAM_NEWS = "team-chat-news";

/** The page of a call. It has its own router, so it is loaded. `tab`: opened during the click, for a page that must not be left. */
export function openCall(code: string, video: boolean, room: number, tab?: Window | null) {
  const url = `/meet/${code}?${video ? "" : "audio=1&"}back=${encodeURIComponent(`/chat/${room}`)}`;
  if (tab) tab.location.href = url;
  else window.location.assign(url);
}

export async function answerRing(ring: Ring) {
  // A mail being written in the browser is kept: the call has its own tab.
  const tab = inApp || window.location.pathname.startsWith("/chat") ? null : window.open("", "_blank");
  try {
    const { code, video } = await api<{ code: string; video: boolean }>(`team-chat/calls/${ring.id}/answer`, { method: "POST", json: { accept: true } });
    endRing(ring.id);
    openCall(code, video, ring.room, tab);
  } catch (e) {
    tab?.close();
    throw e;
  }
}
export function refuseRing(ring: Ring) {
  endRing(ring.id);
  return api(`team-chat/calls/${ring.id}/answer`, { method: "POST", json: { accept: false } }).catch(() => {});
}
