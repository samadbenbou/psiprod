import { Children, createContext, lazy, Suspense, useContext, useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { useStoredState } from "../admin/theme";
import { inApp } from "../lib/app-mode";
import { useMyAdmin, useMyPhoto } from "../lib/my-admin";
import { keepPage, pageBefore } from "../lib/phone-settings";
import { useKeptScroll } from "../lib/kept-scroll";
import { OptionalPart } from "../components/PageError";
import { CreateButton } from "../components/CreateButton";
import { AssistantButton, PhoneBar, phoneBarCls } from "../components/PhoneBar";
import { useTeamUnread } from "../lib/team-unread";
import { useMove } from "../lib/motion";
import { cn, menuLine } from "../lib/utils";
import { Logo, LogoMark } from "../components/Logo";
import { Photo, initialsOf } from "../components/Photo";
import { I } from "./icons";
import { NoticeBell } from "./NoticeBell";
import { usePhotoOf } from "./photos";
import { useSuite, type SuiteApp } from "./session";
import { useSuiteT } from "./strings";
import { IconButton, Toggle, useDismiss } from "./ui";

const AppAssistant = lazy(() => import("../mobile/AppAssistant").then((m) => ({ default: m.AppAssistant })));

export type SuiteView = SuiteApp | "contacts";
const HREF: Record<SuiteView, string> = { mail: "/mail", calendar: "/calendar", contacts: "/mail/contacts" };
const APPS: { id: SuiteView; label: string; icon: string }[] = [
  { id: "mail", label: "Mail", icon: "mail" },
  { id: "calendar", label: "Calendar", icon: "calendar" },
];
const CHAT = "/chat";
const CONTACTS: (typeof APPS)[number] = { id: "contacts", label: "Contacts", icon: "users" };

/** Phones, in the settings: only the way back, in place of the top bar, as in "My account" of the admin. */
export function SettingsBar({ inSection }: { inSection: boolean }) {
  const t = useSuiteT();
  return (
    <header className="app-bar-space shrink-0">
      <div className="app-bar app-bar-plain flex h-16 items-center bg-canvas px-4">
        <Link to={inSection ? "/mail/settings" : pageBefore(HREF.mail)} aria-label={t("Back")} className="-ms-2 flex h-11 min-w-11 items-center gap-2 rounded-full px-2 text-base font-semibold active:bg-brand/10">
          <I n="back" className="h-6 w-6" /> {inSection && t("Settings")}
        </Link>
      </div>
    </header>
  );
}

const SidebarCtx = createContext<{ collapsed: boolean; toggle?: () => void; /** On phones: closes the menu. */ close?: () => void }>({ collapsed: false });

/**
 * Page frame of Mail and Calendar, the same as /admin: a sidebar that can be reduced to icons, and a top bar.
 * `sidebar` and `header` are usually <SuiteSidebar> and <SuiteHeader>; on phones the sidebar slides in.
 */
export function SuiteShell({ sidebar, header, children }: { sidebar: (close: () => void) => ReactNode; header: (openMenu: () => void) => ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useStoredState("psi_suite_sidebar_collapsed", false);
  const { settings: prefs } = useSuite();
  const assistant = !!useMyAdmin()?.features.includes("assistant");
  const location = useLocation();
  useEffect(() => keepPage(location), [location]);
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [open]);
  const frame = "flex h-full flex-col border-e border-fg/[0.07] bg-surface text-fg";
  return (
    <div className="flex h-dvh overflow-hidden bg-canvas text-fg">
      <aside className={cn("relative z-30 hidden shrink-0 transition-[width] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] lg:block", collapsed ? "w-[76px]" : "w-64")}>
        <SidebarCtx.Provider value={{ collapsed, toggle: () => setCollapsed((c) => !c) }}>
          <div className={frame}>{sidebar(() => {})}</div>
        </SidebarCtx.Provider>
      </aside>
      {open && (
        <Drawer onClose={() => setOpen(false)}>
          <SidebarCtx.Provider value={{ collapsed: false, close: () => setOpen(false) }}>
            <div className={frame}>{sidebar(() => setOpen(false))}</div>
          </SidebarCtx.Provider>
        </Drawer>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        {header(() => setOpen(true))}
        {children}
      </div>
      {/* The app has its own, on every tab (mobile/MobileShell.tsx). */}
      {!inApp && assistant && (
        <Suspense fallback={null}>
          <OptionalPart>
            <AppAssistant lang={prefs.language} />
          </OptionalPart>
        </Suspense>
      )}
    </div>
  );
}

/** Phones: the menu, over the page. */
function Drawer({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  const t = useSuiteT();
  return (
    <div ref={useMove<HTMLDivElement>()} className="fixed inset-0 z-50 lg:hidden">
      <button type="button" data-move="fade" aria-label={t("Close")} className="absolute inset-0 bg-ink/50" onClick={onClose} />
      <aside data-move="side" className="absolute inset-y-0 start-0 w-72 max-w-[85vw]">
        {children}
      </aside>
    </div>
  );
}

/** Small uppercase title of a group of the sidebar. `children` is an optional button at its end. */
export function SidebarTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  const { collapsed } = useContext(SidebarCtx);
  if (collapsed) return <div className="mx-auto mb-2 mt-3 h-px w-6 bg-fg/10" />;
  return (
    <div className="mb-1 mt-4 flex min-h-7 items-center justify-between gap-2 pe-1 ps-3">
      <span className="truncate text-[11px] font-semibold uppercase tracking-[0.14em] text-fg/50">{children}</span>
      {action}
    </div>
  );
}

/** True when the sidebar shows icons only: hide what has no icon. */
export const useSidebarCollapsed = () => useContext(SidebarCtx).collapsed;

/**
 * Logo, the Mail / Calendar switch, app content (`children`), an optional `footer`, Contacts, and on phones the account.
 * The main button belongs to the top bar (`cta` of SuiteHeader), as in the admin.
 */
export function SuiteSidebar({
  view,
  children,
  footer,
  onView,
}: {
  view: SuiteView;
  children?: ReactNode;
  footer?: ReactNode;
  /** Return true when the app shows this view itself, without loading another page. */
  onView?: (v: SuiteView) => boolean;
}) {
  const t = useSuiteT();
  const { user, logout } = useSuite();
  const navigate = useNavigate();
  const { collapsed, toggle, close } = useContext(SidebarCtx);
  const unread = useTeamUnread();
  const list = useKeptScroll<HTMLDivElement>(view === "calendar" ? "calendar" : "mail");
  const name = user.display_name || user.email.split("@")[0];
  // Mail and Calendar share one router (App.tsx), so the page stays in place when switching.
  const open = (e: MouseEvent, v: SuiteView) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    if (view !== v && !onView?.(v)) void navigate(HREF[v]);
  };
  const link = (v: (typeof APPS)[number]) => ({
    href: HREF[v.id],
    title: collapsed ? t(v.label) : undefined,
    "aria-label": t(v.label),
    "aria-current": view === v.id ? ("page" as const) : undefined,
    onClick: (e: MouseEvent) => open(e, v.id),
  });
  const settings = {
    href: "/mail/settings",
    onClick: (e: MouseEvent) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey) return;
      e.preventDefault();
      close?.();
      void navigate("/mail/settings");
    },
  };
  const small = "grid shrink-0 place-items-center rounded-full text-fg/55 hover:bg-brand/10 hover:text-fg";
  return (
    <>
      <div className={cn("flex h-16 shrink-0 items-center", collapsed ? "justify-center px-2" : "justify-between px-5")}>
        <a href={HREF.mail} aria-label="PSIPROD" onClick={(e) => open(e, "mail")}>
          {collapsed ? <LogoMark className="h-9 w-9" /> : <Logo className="h-9 w-auto text-fg" />}
        </a>
        {toggle && !collapsed && (
          <button type="button" onClick={toggle} title={t("Collapse menu")} aria-label={t("Collapse menu")} className={cn(small, "h-8 w-8")}>
            <I n="collapse" className="h-4 w-4" />
          </button>
        )}
      </div>
      <div ref={list} className={cn("min-h-0 flex-1 overflow-y-auto overflow-x-hidden pb-3", collapsed ? "px-2" : "px-3")}>
        <nav aria-label={t("Applications")} className={collapsed ? "space-y-0.5" : "mb-4 mt-1 grid grid-cols-2 gap-1 rounded-full bg-fg/[0.05] p-1"}>
          {APPS.map((v) => (
            <a
              key={v.id}
              {...link(v)}
              className={
                collapsed
                  ? rowCls(view === v.id, true)
                  : cn("flex h-8 items-center justify-center gap-2 text-[13px] font-medium", menuLine(view === v.id))
              }
            >
              <I n={v.icon} className={collapsed ? undefined : cn("h-4 w-4", view === v.id && "text-brand-600")} />
              {!collapsed && t(v.label)}
            </a>
          ))}
        </nav>
        {/* The calendar layers have no icons to show in the narrow sidebar. */}
        {collapsed && view === "calendar" ? null : children}
      </div>
      {footer && !collapsed && <div className="shrink-0 px-3 pb-3">{footer}</div>}
      <div className={cn("shrink-0 border-t border-fg/[0.07]", collapsed ? "p-2" : "p-3")}>
        <Link to={CHAT} onClick={close} title={collapsed ? t("Team chat") : undefined} aria-label={t("Team chat")} className={cn(rowCls(false, collapsed), !collapsed && "gap-3 px-3.5")}>
          <I n="chat" className="h-[18px] w-[18px]" />
          {!collapsed && <span className="flex-1 truncate">{t("Team chat")}</span>}
          {unread > 0 && <span className={cn("grid place-items-center rounded-full bg-brand font-bold text-white", collapsed ? "absolute end-1.5 top-1.5 h-2 w-2" : "h-5 min-w-5 px-1.5 text-[11px] tabular-nums")}>{!collapsed && (unread > 99 ? "99+" : unread)}</span>}
        </Link>
        <a {...link(CONTACTS)} className={cn(rowCls(view === "contacts", collapsed), !collapsed && "gap-3 px-3.5")}>
          <I n={CONTACTS.icon} className={cn("h-[18px] w-[18px]", view === "contacts" && "text-brand-600")} />
          {!collapsed && <span className="flex-1 truncate">{t(CONTACTS.label)}</span>}
        </a>
        {!toggle && (
          <a {...settings} className={cn(rowCls(false, false), "gap-3 px-3.5")}>
            <I n="settings" className="h-[18px] w-[18px]" />
            <span className="flex-1 truncate">{t("Settings")}</span>
          </a>
        )}
      </div>
      {toggle
        ? collapsed && (
            <div className="shrink-0 border-t border-fg/[0.07] p-2">
              <button type="button" onClick={toggle} title={t("Expand menu")} aria-label={t("Expand menu")} className={cn(small, "mx-auto h-10 w-10")}>
                <I n="expand" />
              </button>
            </div>
          )
        : /* Phones: the account menu of the top bar is not shown there. */ (
            <div className="flex shrink-0 items-center gap-1 border-t border-fg/[0.07] p-3">
              <a {...settings} title={t("All settings")} className="flex min-w-0 flex-1 items-center gap-3 rounded-full px-2 py-2 hover:bg-brand/10">
                <UserAvatar name={name} className="h-[34px] w-[34px] rounded-full text-[13px]" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{name}</span>
                  <span className="block truncate text-xs text-fg/55" dir="ltr">{user.email}</span>
                </span>
              </a>
              <button type="button" onClick={() => void logout()} title={t("Sign out")} aria-label={t("Sign out")} className={cn(small, "h-8 w-8")}>
                <I n="logout" className="h-4 w-4" />
              </button>
            </div>
          )}
    </>
  );
}

const rowCls = (active: boolean | undefined, collapsed: boolean) =>
  cn(
    "group relative flex items-center text-sm",
    collapsed ? "mx-auto h-10 w-10 justify-center" : "h-9",
    menuLine(active),
  );

/** One line of the sidebar (folder, calendar…). */
export function SidebarItem({ icon, color, label, active, count, highlight, onClick, children }: { icon: string; /** Text colour of the icon. */ color?: string; label: string; active?: boolean; count?: number; highlight?: boolean; onClick: () => void; children?: ReactNode }) {
  const { collapsed } = useContext(SidebarCtx);
  const iconCls = cn("h-[18px] w-[18px]", color ?? (active && "text-brand-600"));
  if (collapsed)
    return (
      <button type="button" onClick={onClick} title={label} aria-label={label} aria-current={active ? "page" : undefined} className={rowCls(active, true)}>
        <I n={icon} className={iconCls} />
        {!!count && highlight && <span className="absolute end-1.5 top-1.5 h-2 w-2 rounded-full bg-brand" />}
      </button>
    );
  return (
    <div className={rowCls(active, false)}>
      <button type="button" onClick={onClick} aria-current={active ? "page" : undefined} className="flex h-full min-w-0 flex-1 items-center gap-3 rounded-full ps-3.5">
        <I n={icon} className={iconCls} />
        <span className="flex-1 truncate text-start">{label}</span>
        {!!count && (
          <span className={cn("me-2 tabular-nums", highlight ? "grid h-5 min-w-5 place-items-center rounded-full bg-brand px-1.5 text-[11px] font-bold text-white" : "text-xs font-semibold text-fg/55")}>{count > 999 ? "999+" : count}</span>
        )}
      </button>
      {children}
    </div>
  );
}

const barBtn = "h-10 shrink-0 items-center rounded-xl border border-fg/10 bg-surface text-fg/65 transition-colors hover:text-fg";

/** Main button of the page: one action, or a menu of what can be created. */
export type Cta = { label: string; icon: string } & ({ onClick: () => void; menu?: undefined } | { menu: { label: string; hint?: string; icon: string; onClick: () => void }[]; onClick?: undefined });

/**
 * Top bar of the admin: search (`children`), notifications, assistant, settings and account.
 * Under it, the page title with its own buttons (`actions`).
 * On phones the bar is one long search, as in the admin (components/PhoneBar.tsx), that opens the field over it;
 * the views of the page (`tabs`) are under the title, and the settings are in the side menu.
 * The main button (`cta`) is at the bottom of the screen; language and theme are only in the settings.
 */
export function SuiteHeader({
  title,
  description,
  onMenu,
  cta,
  reading,
  children,
  onSearchClose,
  actions,
  tabs,
  settings,
}: {
  title: ReactNode;
  description?: ReactNode;
  onMenu: () => void;
  cta?: Cta;
  /** Something is open to be read: on phones, the main button does not cover it. */
  reading?: boolean;
  children?: ReactNode;
  /** The search was closed on a phone: clears what it was looking for. */
  onSearchClose?: () => void;
  actions?: ReactNode;
  /** <HeaderTabs>, shown on phones only. */
  tabs?: ReactNode;
  settings: QuickSettingsProps;
}) {
  const t = useSuiteT();
  const { user } = useSuite();
  const wide = useWide();
  // The assistant follows the admin account signed in on this device (mobile/AppAssistant.tsx).
  const assistant = !!useMyAdmin()?.features.includes("assistant");
  // The home page of the app opens the search of Mail this way.
  const [searching, setSearching] = useState(!!(useLocation().state as { search?: boolean } | null)?.search);
  const search = useRef<HTMLDivElement>(null);
  const canSearch = Children.toArray(children).length > 0;
  const searchOpen = searching && !wide && canSearch;
  // In the same tap: iPhones only open the keyboard then.
  useLayoutEffect(() => {
    if (searchOpen) search.current?.querySelector("input")?.focus();
  }, [searchOpen]);
  const closeSearch = () => {
    setSearching(false);
    onSearchClose?.();
  };
  return (
    <header className="app-bar-space shrink-0">
      <div className={wide ? "flex h-16 items-center gap-2 border-b border-fg/[0.07] bg-canvas px-10" : phoneBarCls}>
        {searchOpen ? (
          <div ref={search} role="search" onKeyDown={(e) => e.key === "Escape" && closeSearch()} className="flex min-w-0 flex-1 items-center gap-1">
            <IconButton icon="back" label={t("Close search")} onClick={closeSearch} className="-ms-2 h-10 w-10" />
            <div className="flex min-w-0 flex-1">{children}</div>
          </div>
        ) : !wide ? (
          <PhoneBar
            /* On the side the menu opens from: left, or right in Arabic. */
            start={<IconButton icon="menu" label={t("Menu")} onClick={onMenu} className="h-10 w-10" />}
            search={t("Search")}
            onSearch={canSearch ? () => setSearching(true) : undefined}
            account={
              <Link to="/mail/settings" aria-label={t("Account")} title={t("Account")} className="grid h-10 w-10 shrink-0 place-items-center rounded-full">
                <UserAvatar name={user.display_name || user.email.split("@")[0]} className="h-8 w-8 rounded-full text-xs" />
              </Link>
            }
            bell={<NoticeBell />}
            assistant={assistant && <AssistantButton />}
          />
        ) : (
          <>
            <div className="flex min-w-0 max-w-md flex-1">{children}</div>
            <div className="ms-auto flex items-center gap-2">
              <NoticeBell />
              {assistant && <AssistantButton bar />}
              <QuickSettings {...settings} />
              <ProfileMenu onSettings={settings.onAllSettings} />
            </div>
          </>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 pb-3 pt-4 lg:px-10 lg:pb-4 lg:pt-6">
        <div className="min-w-0 flex-1">
          <div className="truncate text-[32px] font-bold leading-10 tracking-tight lg:text-[28px] lg:leading-9">{title}</div>
          {description && <p className="mt-1 text-sm text-fg/60">{description}</p>}
        </div>
        <div className="flex shrink-0 items-center gap-2">{actions}</div>
        {!wide && tabs}
      </div>
      {cta && (wide || !reading) && <Create cta={cta} />}
    </header>
  );
}

/** Views or filters of a page, under its title on phones. */
export function HeaderTabs<T extends string>({ label, tabs, value, onChange, className }: { label: string; tabs: readonly (readonly [T, string])[]; value: T; onChange: (v: T) => void; className?: string }) {
  return (
    <div className={cn("-mx-4 flex w-screen max-w-none overflow-x-auto px-4", className)}>
      <div role="group" aria-label={label} className="flex shrink-0 gap-0.5 rounded-full bg-fg/[0.05] p-1">
        {tabs.map(([id, text]) => (
          <button key={id} type="button" aria-pressed={value === id} onClick={() => onChange(id)} className={cn("h-8 shrink-0 whitespace-nowrap px-3 text-[13px] font-medium", menuLine(value === id))}>
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}

function Create({ cta }: { cta: Cta }) {
  const t = useSuiteT();
  const { menu } = cta;
  return <CreateButton icon={<I n={cta.icon} className="h-5 w-5" />} label={t("Create")} title={cta.label} onClick={cta.onClick} menu={!cta.onClick && menu ? (close) => <CtaMenu menu={menu} close={close} /> : undefined} />;
}

function CtaMenu({ menu, close }: { menu: NonNullable<Cta["menu"]>; close: () => void }) {
  return menu.map((m) => (
    <button key={m.label} type="button" role="menuitem" onClick={() => (close(), m.onClick())} className="flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-start hover:bg-brand/10">
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-brand/10 text-brand-600">
        <I n={m.icon} />
      </span>
      <span className="min-w-0">
        <span className="block text-[17px] font-medium">{m.label}</span>
        {m.hint && <span className="block text-[13px] leading-snug text-fg/60">{m.hint}</span>}
      </span>
    </button>
  ));
}

/** Same limit as Tailwind's `lg`: the sidebar is visible and the search sits in the top bar. */
export function useWide() {
  const [wide, setWide] = useState(() => window.matchMedia("(min-width: 1024px)").matches);
  useEffect(() => {
    const media = window.matchMedia("(min-width: 1024px)");
    const on = () => setWide(media.matches);
    on();
    media.addEventListener("change", on);
    return () => media.removeEventListener("change", on);
  }, []);
  return wide;
}

const panelCls = "pop-in z-50 rounded-xl border border-fg/10 bg-surface p-1.5 shadow-xl";

/** Photo of the owner of the mailbox, else of the admin account signed in on this device. */
export function UserAvatar({ name, className }: { name: string; className: string }) {
  const mine = useMyPhoto();
  const photo = usePhotoOf(useSuite().user.email);
  return (
    <Photo
      src={photo || mine}
      className={cn("shrink-0 bg-fg/[0.06] object-cover", className)}
      fallback={
        <span aria-hidden="true" className={cn("grid shrink-0 place-items-center bg-brand font-semibold uppercase leading-none text-white", className)}>
          {initialsOf(name) || "?"}
        </span>
      }
    />
  );
}

export type QuickSettingsProps = {
  onAllSettings: () => void;
  onConnect: () => void;
  /** Settings of the app itself, shown first (mail layout, calendar week start…). */
  children?: ReactNode;
};

export function QuickSettings({ onAllSettings, onConnect, children }: QuickSettingsProps) {
  const t = useSuiteT();
  const [open, setOpen] = useState(false);
  const ref = useDismiss<HTMLDivElement>(open, () => setOpen(false));
  const go = (fn: () => void) => () => {
    setOpen(false);
    fn();
  };
  return (
    <div ref={ref} className="relative">
      <IconButton icon="settings" label={t("Quick settings")} aria-expanded={open} onClick={() => setOpen(!open)} className={cn("h-10 w-10 rounded-xl border border-fg/10 bg-surface", open && "text-fg")} />
      {open && (
        <div className={cn(panelCls, "absolute end-0 top-full mt-2 max-h-[calc(100dvh-15rem)] w-80 max-w-[calc(100vw-2rem)] overflow-y-auto lg:max-h-[calc(100dvh-5rem)]")}>
          <QuickLink icon="settings" label={t("All settings")} onClick={go(onAllSettings)} />
          <Divider />
          {children && (
            <>
              {children}
              <Divider />
            </>
          )}
          <QuickLink icon="devices" label={t("Connect apps & devices")} onClick={go(onConnect)} />
        </div>
      )}
    </div>
  );
}

const Divider = () => <div className="mx-3 my-1.5 border-t border-fg/[0.06]" />;

export function QuickRow({ icon, label, children }: { icon: string; label: string; children: ReactNode }) {
  return (
    <div className="flex h-11 items-center gap-3 px-3 text-sm">
      <I n={icon} className="h-[18px] w-[18px] shrink-0 text-fg/60" />
      <span className="flex-1">{label}</span>
      {children}
    </div>
  );
}

export function QuickToggle({ icon, label, checked, onChange }: { icon: string; label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <QuickRow icon={icon} label={label}>
      <Toggle checked={checked} onChange={onChange} label={label} />
    </QuickRow>
  );
}

export function QuickLink({ icon, label, onClick }: { icon: string; label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className={cn("flex h-10 w-full items-center gap-3 px-3 text-start text-sm", menuLine())}>
      <I n={icon} className="h-[18px] w-[18px] shrink-0 text-fg/60" />
      {label}
    </button>
  );
}

function ProfileMenu({ onSettings }: { onSettings: () => void }) {
  const t = useSuiteT();
  const { user, logout } = useSuite();
  const name = user.display_name || user.email.split("@")[0];
  const [open, setOpen] = useState(false);
  const ref = useDismiss<HTMLDivElement>(open, () => setOpen(false));
  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setOpen(!open)} aria-label={t("Account")} aria-expanded={open} className={cn(barBtn, "flex gap-2 pe-3 ps-1.5")}>
        <UserAvatar name={name} className="h-7 w-7 rounded-lg text-[11px]" />
        <span className="max-w-[140px] truncate text-sm font-medium text-fg">{name.split(/[\s,;]/)[0]}</span>
        <I n="chevronDown" className="h-3.5 w-3.5 text-fg/50" />
      </button>
      {open && (
        <div className={cn(panelCls, "absolute end-0 top-full mt-2 w-64")}>
          <div className="px-3 py-2">
            <p className="truncate text-sm font-semibold">{user.display_name || user.email}</p>
            <p className="truncate text-xs text-fg/60" dir="ltr">{user.email}</p>
          </div>
          <Divider />
          <QuickLink icon="settings" label={t("All settings")} onClick={() => (setOpen(false), onSettings())} />
          <QuickLink icon="logout" label={t("Sign out")} onClick={() => void logout()} />
        </div>
      )}
    </div>
  );
}
