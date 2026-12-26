import { useEffect, useLayoutEffect, useRef } from "react";
import { Outlet, useLocation, useNavigate } from "react-router";
import { useUiLang } from "../admin/i18n";
import { isNative } from "../lib/app-mode";
import { isPhoneSettings, keepPage } from "../lib/phone-settings";
import { surfaceOf } from "../lib/surface";
import "./ionic";
import "./mobile.css";
import { AppAssistant } from "./AppAssistant";
import { PullToRefresh } from "./PullToRefresh";
import { useScrollAway } from "./scroll-away";
import { TabBar } from "./TabBar";
import { useTabCounts } from "./tab-counts";
import { UpdatePopup } from "./UpdatePopup";

/** The mobile app: its tab bar over the home page, Mail, Calendar and the admin. */
export default function MobileShell() {
  useUiLang();
  const location = useLocation();
  const navigate = useNavigate();
  const surface = surfaceOf(window.location.hostname, location.pathname);
  // The tasks are a view of the calendar, with their own tab.
  const current = surface === "calendar" && new URLSearchParams(location.search).get("view") === "tasks" ? "tasks" : surface;
  useTabCounts(current);
  useScrollAway(location.pathname + location.search);
  // The introduction, the sign-in, the settings and an open conversation take the whole screen on phones (mobile.css).
  const full = surface === "app" || isPhoneSettings(location.pathname) || /^\/chat\/\d/.test(location.pathname);
  // A tab opens where it was left; touching the open tab goes back to its first page.
  const last = useRef<Record<string, string>>({});
  useEffect(() => {
    keepPage(location);
    // A conversation has no tab bar: its tab goes back to the list.
    if (!full) last.current[current] = location.pathname + location.search;
  }, [current, full, location]);
  useLayoutEffect(() => {
    document.documentElement.classList.toggle("app-full", full);
    return () => document.documentElement.classList.remove("app-full");
  }, [full]);

  useEffect(() => {
    document.documentElement.classList.add("in-app");
  }, []);
  useEffect(() => {
    // The number on the icon (public/mail-sw.js) goes away when the app is opened.
    const clear = () => {
      if (document.visibilityState === "visible") void navigator.clearAppBadge?.().catch(() => {});
    };
    clear();
    document.addEventListener("visibilitychange", clear);
    return () => document.removeEventListener("visibilitychange", clear);
  }, []);
  const go = useRef(navigate);
  go.current = navigate;
  useEffect(() => {
    if (isNative) void import("./native").then((m) => m.startNative((to) => void go.current(to)));
    // A notification was touched while the app is open (public/mail-sw.js).
    const open = (e: MessageEvent<{ open?: string }>) => {
      if (typeof e.data?.open !== "string" || !e.data.open.startsWith("/")) return;
      e.ports[0]?.postMessage(true);
      void go.current(e.data.open);
    };
    navigator.serviceWorker?.addEventListener("message", open);
    return () => navigator.serviceWorker?.removeEventListener("message", open);
  }, []);

  return (
    <>
      <div className="app-status" aria-hidden="true" />
      <Outlet />
      <PullToRefresh />
      <TabBar current={current} onOpen={(t) => void navigate(t.id === current ? t.root : (last.current[t.id] ?? t.root))} />
      <AppAssistant />
      {isNative && <UpdatePopup />}
    </>
  );
}
