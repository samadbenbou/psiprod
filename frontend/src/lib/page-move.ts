import { flushSync } from "react-dom";
import type { DataRouter } from "react-router";
import { isPhoneSettings } from "./phone-settings";
import { surfaceOf } from "./surface";

/** Where the new screen comes from: the side the reading goes to, or the other one on the way back. The pictures of the screens are moved in styles.css. */
type Way = "forward" | "back" | "none";
type Place = { pathname: string; search: string };

/** The tabs of the app, in their order (mobile/TabBar.tsx). */
const TABS = ["app", "mail", "chat", "calendar", "tasks", "admin"];
const tabOf = ({ pathname, search }: Place) => {
  const app = surfaceOf(window.location.hostname, pathname);
  return TABS.indexOf(app === "calendar" && new URLSearchParams(search).get("view") === "tasks" ? "tasks" : app);
};
const depth = ({ pathname, search }: Place) => pathname.split("/").filter(Boolean).length + (new URLSearchParams(search).has("s") ? 1 : 0);

export function wayOf(from: Place, to: Place): Way {
  const settings = [from, to].map((x) => isPhoneSettings(x.pathname));
  if (settings[0] !== settings[1]) return settings[1] ? "forward" : "back";
  const tabs = [tabOf(from), tabOf(to)];
  if (tabs[0] !== tabs[1]) return tabs[1] > tabs[0] ? "forward" : "back";
  // Same page with other words, filters or dates.
  if (from.pathname === to.pathname && depth(from) === depth(to)) return "none";
  return depth(to) < depth(from) ? "back" : "forward";
}

const set = (way: Way) => void (document.documentElement.dataset.nav = way);

/** Every change of page of this router is seen: the new screen comes in, the old one leaves. */
export function movePages(create: () => DataRouter) {
  let at = (window.history.state as { idx?: number } | null)?.idx ?? 0;
  // Before the router's own listener.
  window.addEventListener("popstate", (e) => {
    const now = (e.state as { idx?: number } | null)?.idx ?? 0;
    // Safari has already moved the page with the finger.
    set((e as PopStateEvent & { hasUAVisualTransition?: boolean }).hasUAVisualTransition ? "none" : now < at ? "back" : "forward");
    at = now;
  });
  const router = create();
  const navigate = router.navigate.bind(router) as (to: unknown, opts?: Record<string, unknown>) => Promise<void>;
  router.navigate = ((to: unknown, opts?: Record<string, unknown>) => {
    if (typeof to === "number" || to === null || opts?.replace) return navigate(to, opts);
    const { pathname, search } = router.state.location;
    const next = typeof to === "string" ? new URL(to, `${window.location.origin}${pathname}${search}`) : { pathname, search: "", ...(to as Partial<Place>) };
    const way = wayOf({ pathname, search }, next);
    if (way !== "none") set(way);
    return navigate(to, { ...opts, viewTransition: opts?.viewTransition ?? way !== "none" });
  }) as typeof router.navigate;
  router.subscribe(() => void (at = (window.history.state as { idx?: number } | null)?.idx ?? at));
  return router;
}

/** The same move for a screen that has no address of its own, such as an open message. */
export function moveTo(way: Way, change: () => void) {
  if (way === "none" || !document.startViewTransition || document.visibilityState !== "visible") return change();
  set(way);
  document.startViewTransition(() => flushSync(change));
}
