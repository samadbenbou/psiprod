import { useEffect, useRef } from "react";
import { Outlet, useLocation, useNavigate } from "react-router";
import { Icon } from "../admin/icons";
import { tr, useUiLang } from "../admin/i18n";
import { CalIcon } from "../calendar/icons";
import { isNative } from "../lib/app-mode";
import { surfaceOf } from "../lib/surface";
import "./ionic";
import "./mobile.css";
import { PullToRefresh } from "./PullToRefresh";
import { UpdatePopup } from "./UpdatePopup";

const TABS = [
  { id: "app", root: "/app", label: "Accueil", icon: "home" },
  { id: "mail", root: "/mail", label: "Mail", icon: "mail" },
  { id: "calendar", root: "/calendar", label: "Calendrier", icon: "calendar" },
  { id: "tasks", root: "/calendar?view=tasks", label: "Tâches", icon: "tasks" },
  { id: "admin", root: "/admin", label: "Admin", icon: "dashboard" },
];

/** Tab bar of the mobile app, under the home page, Mail, Calendar and the admin. */
export default function MobileShell() {
  useUiLang();
  const location = useLocation();
  const navigate = useNavigate();
  const surface = surfaceOf(window.location.hostname, location.pathname);
  // The tasks are a view of the calendar, with their own tab.
  const current = surface === "calendar" && new URLSearchParams(location.search).get("view") === "tasks" ? "tasks" : surface;
  // A tab opens where it was left; touching the open tab goes back to its first page.
  const last = useRef<Record<string, string>>({});
  useEffect(() => {
    last.current[current] = location.pathname + location.search;
  }, [current, location]);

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
      <ion-tab-bar selectedTab={current} class="app-tabs" data-assistant-avoid="">
        {TABS.map((t) => (
          <ion-tab-button key={t.id} tab={t.id} onClick={() => void navigate(t.id === current ? t.root : (last.current[t.id] ?? t.root))}>
            {t.id === "tasks" ? <CalIcon n="tasks" className="h-[22px] w-[22px]" /> : <Icon name={t.icon} className="h-[22px] w-[22px]" />}
            <span className="mt-1 text-[11px] font-medium leading-none">{tr(t.label)}</span>
          </ion-tab-button>
        ))}
      </ion-tab-bar>
      {isNative && <UpdatePopup />}
    </>
  );
}
