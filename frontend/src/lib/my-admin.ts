import { useEffect, useSyncExternalStore } from "react";
import type { AdminUser } from "../admin/context";
import { ApiError, api } from "./api";
import { CHANGED } from "./my-photo";

export type MyAdmin = { user: AdminUser; features: string[] };

/** The admin account signed in on this device: Mail and Calendar show its picture, and the app its assistant. `null`: none. */
let admin: MyAdmin | null = null;
let asked = false;
const listeners = new Set<() => void>();

export function setMyAdmin(next: MyAdmin | null) {
  asked = true;
  if (admin === next || (admin && next && admin.user === next.user && admin.features === next.features)) return;
  admin = next;
  listeners.forEach((l) => l());
}

window.addEventListener(CHANGED, () => {
  // The admin may show another account than the one of Mail: asked again.
  if (!admin) return;
  api<{ user: AdminUser; features?: string[] }>("auth/me").then((r) => setMyAdmin({ user: r.user, features: r.features ?? [] }), () => {});
});

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

export function useMyAdmin() {
  useEffect(() => {
    if (asked) return;
    asked = true;
    api<{ user: AdminUser; features?: string[] }>("auth/me").then(
      (r) => setMyAdmin({ user: r.user, features: r.features ?? [] }),
      // Not signed in to the admin; after a network error, the next page asks again.
      (e) => void (asked = e instanceof ApiError && e.status === 401),
    );
  }, []);
  return useSyncExternalStore(subscribe, () => admin);
}

export const useMyPhoto = () => useMyAdmin()?.user.avatar ?? "";
