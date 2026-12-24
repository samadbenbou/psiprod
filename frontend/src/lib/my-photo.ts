import { useEffect, useSyncExternalStore } from "react";
import { api } from "./api";

/** Picture of the admin account signed in on this device: Mail and Calendar show it too, as mailboxes have none. */
let photo = "";
let asked = false;
const listeners = new Set<() => void>();

export function setMyPhoto(url: string | undefined) {
  asked = true;
  if (photo === (url ?? "")) return;
  photo = url ?? "";
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

export function useMyPhoto() {
  useEffect(() => {
    if (asked) return;
    asked = true;
    // Not signed in to the admin: the initials stay.
    api<{ user: { avatar?: string } }>("auth/me").then((r) => setMyPhoto(r.user.avatar), () => {});
  }, []);
  return useSyncExternalStore(subscribe, () => photo);
}
