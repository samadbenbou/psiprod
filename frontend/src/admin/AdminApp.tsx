import { AnimatePresence, motion } from "motion/react";
import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, Navigate, Route, Routes, useLocation, useNavigate } from "react-router";
import { Logo, LogoMark } from "../components/Logo";
import { OptionalPart } from "../components/PageError";
import { api } from "../lib/api";
import { inApp } from "../lib/app-mode";
import { leavePush, syncPush } from "../lib/push";
import { useRefresh } from "../lib/refresh";
import { scrollToTop } from "../lib/scroll";
import { useSplash } from "../lib/splash";
import { useKeptScroll } from "../lib/kept-scroll";
import { cn, menuLine } from "../lib/utils";
import { BIZ_ROUTES } from "./biz/routes";
import { CALENDAR_ROUTES } from "./calendar/routes";
import { CAREERS_ROUTES } from "./careers/routes";
import { TextsPage, SettingsPage } from "./content";
import { AdminCtx, useAdmin, type AdminUser } from "./context";
import { MARKETING_ROUTES } from "./marketing/routes";
import { OFFERS_ROUTES } from "./offers/routes";
import { CHAT_ROUTES } from "./chat/routes";
import { QR_ROUTES } from "./qr/routes";
import { NAV, QUICK_CREATE, searchNav, URGENT_BADGES, type NavItem } from "./nav";
import { Dashboard } from "./DashboardPage";
import { LoginPage } from "./LoginPage";
import { Avatar } from "./security-ui";
import { MediaPage, MessagesPage } from "./pages";
import { MenuDot, NotificationBell, NotificationsProvider, useNavBadges } from "./notifications";
import { AccountPage } from "./AccountPage";
import { UsersPage } from "./UsersPage";
import { RESOURCES, ResourceEditor, ResourceList } from "./resources";
import { can as roleCan, roleLabel, type Section } from "./roles";
import type { AdminRoute } from "./routes";
import { THEMES, useStoredState, useTheme } from "./theme";
import { Button, FeedbackProvider, hasUnsavedChanges, Icon, Loading, Spinner, useFeedback } from "./ui";
import { applyUiLang, setUiLangGuard, tr, UI_LANGS, uiDir, uiLang, useUiLang } from "./i18n";
import { LangMenu } from "./LangSwitch";

const MODULE_ROUTES: AdminRoute[] = [...BIZ_ROUTES, ...CAREERS_ROUTES, ...MARKETING_ROUTES, ...OFFERS_ROUTES, ...CHAT_ROUTES, ...QR_ROUTES, ...CALENDAR_ROUTES];
const AssistantPanel = lazy(() => import("./assistant/AssistantPanel"));
const MailAccountsPage = lazy(() => import("./mail/MailAccountsPage"));

/** Section of each generic content resource (route guard). */
const RESOURCE_SECTION: Record<string, Section> = { posts: "blog", pages: "website", jobs: "careers", faqs: "website" };

/* ============================================================== sidebar */

/** Nav groups filtered by role and by the modules the API implements. */
function useVisibleNav() {
  const { can, has } = useAdmin();
  return useMemo(
    () => NAV.map((g) => ({ ...g, items: g.items.filter((it) => can(it.section) && has(it.feature)) })).filter((g) => g.items.length > 0),
    [can, has],
  );
}

/** Every page and "+ New" action the signed-in user can open, for the searches. `group` is a source string. */
function useSearchEntries() {
  const groups = useVisibleNav();
  const { can, has } = useAdmin();
  return useMemo(
    () => ({
      pages: groups.flatMap((g) => g.items.map((it) => ({ ...it, group: g.title || "Général" }))),
      actions: QUICK_CREATE.filter((a) => can(a.section) && has(a.feature)).map((a) => ({ ...a, group: "Créer" })),
    }),
    [groups, can, has],
  );
}

/** Whether a nav item is the page on screen. An item can be a part of a page ("/admin#statistics"). */
function isCurrent(it: NavItem, loc: { pathname: string; hash: string }) {
  const [path, hash] = it.to.split("#");
  if (hash) return loc.pathname === path && loc.hash === `#${hash}`;
  if (it.end) return loc.pathname === path && !NAV.some((g) => g.items.some((x) => x.to === `${path}${loc.hash}` && x !== it));
  return loc.pathname === path || loc.pathname.startsWith(`${path}/`);
}

function NavRow({ it, collapsed, picked, onNavigate }: { it: NavItem; collapsed: boolean; picked?: boolean; onNavigate?: () => void }) {
  const isActive = isCurrent(it, useLocation());
  const count = useNavBadges()(it.badge);
  const urgent = !!it.badge && URGENT_BADGES.includes(it.badge);
  const waiting = count > 0 ? tr("{n} à traiter", { n: count }) : undefined;
  return (
    <Link
      to={it.to}
      onClick={onNavigate}
      aria-current={isActive ? "page" : undefined}
      title={collapsed ? [tr(it.label), waiting].filter(Boolean).join(" · ") : waiting}
      className={cn(
        "group relative flex items-center text-sm",
        collapsed ? "mx-auto h-10 w-10 justify-center" : "gap-3 px-3.5 py-[7px]",
        menuLine(isActive || picked),
      )}
    >
      <Icon name={it.icon} className={cn("h-[18px] w-[18px] shrink-0", isActive && "text-brand-600")} />
      {!collapsed && <span className="flex-1 truncate">{tr(it.label)}</span>}
      {count > 0 &&
        (collapsed ? (
          <span className={cn("absolute end-1.5 top-1.5 h-2 w-2 rounded-full", urgent ? "bg-brand" : "bg-amber-500")} />
        ) : (
          <span className={cn("grid h-5 min-w-5 place-items-center rounded-full px-1.5 text-[11px] font-bold tabular-nums", urgent ? "bg-brand text-white" : "bg-amber-500/20 text-amber-800 dark:text-amber-300")}>
            {count > 99 ? "99+" : count}
          </span>
        ))}
      {collapsed && (
        <span className="pointer-events-none absolute start-full z-50 ms-3 whitespace-nowrap rounded-md bg-ink px-2.5 py-1.5 text-xs font-medium text-white opacity-0 shadow-lg ring-1 ring-white/10 transition-opacity group-hover:opacity-100">
          {tr(it.label)}
        </span>
      )}
    </Link>
  );
}

/** What the sidebar shows while something is typed in its search. */
function SidebarResults({ entries, index, onNavigate }: { entries: (NavItem & { group: string })[]; index: number; onNavigate: () => void }) {
  if (!entries.length) return <p className="px-3 py-6 text-center text-sm text-fg/45">{tr("Aucun résultat.")}</p>;
  return (
    <ul className="space-y-0.5">
      {entries.map((it, i) => (
        <li key={it.to}>
          <NavRow it={it} collapsed={false} picked={i === index} onNavigate={onNavigate} />
        </li>
      ))}
    </ul>
  );
}

function Sidebar({ collapsed, onToggle, onSearch, onNavigate }: { collapsed: boolean; onToggle?: () => void; onSearch?: () => void; onNavigate?: () => void }) {
  const nav = useVisibleNav();
  // The account is in the top bar's menu only (the searches still find it).
  const groups = nav.map((g) => ({ ...g, items: g.items.filter((it) => it.to !== "/admin/account") })).filter((g) => g.items.length);
  const location = useLocation();
  const [closed, setClosed] = useStoredState<string[]>("psi_admin_nav_closed", []);
  const count = useNavBadges();
  const navigate = useNavigate();
  const { pages, actions } = useSearchEntries();
  const [q, setQ] = useState("");
  const [index, setIndex] = useState(0);
  const searching = !collapsed && q.trim() !== "";
  const results = useMemo(() => (searching ? searchNav([...pages, ...actions], q) : []), [searching, pages, actions, q]);
  const search = (v: string) => {
    setQ(v);
    setIndex(0);
  };
  const leave = () => {
    search("");
    onNavigate?.();
  };
  const list = useKeptScroll<HTMLElement>("admin", !searching);
  const toggleGroup = (id: string) => setClosed((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]));

  return (
    <div className="flex h-full flex-col border-e border-fg/[0.07] bg-surface text-fg">
      <div className={cn("flex h-16 shrink-0 items-center", collapsed ? "justify-center px-2" : "justify-between px-5")}>
        <Link to="/admin" onClick={onNavigate} aria-label={tr("Dashboard")}>
          {collapsed ? <LogoMark className="h-9 w-9" /> : <Logo className="h-9 w-auto text-fg" />}
        </Link>
        {onToggle && !collapsed && (
          <button type="button" onClick={onToggle} className="grid h-8 w-8 place-items-center rounded-lg text-fg/45 hover:bg-fg/[0.06] hover:text-fg" title={tr("Réduire le menu")} aria-label={tr("Réduire le menu")}>
            <Icon name="collapse" className="h-4 w-4" />
          </button>
        )}
      </div>
      {collapsed ? (
        onSearch && (
          <button type="button" onClick={onSearch} className="mx-auto grid h-10 w-10 shrink-0 place-items-center rounded-lg text-fg/55 hover:bg-fg/[0.06] hover:text-fg" title={tr("Rechercher")} aria-label={tr("Rechercher")}>
            <Icon name="search" className="h-[18px] w-[18px]" />
          </button>
        )
      ) : (
        <div className="relative shrink-0 px-3 pb-1">
          <Icon name="search" className="pointer-events-none absolute start-6 top-[11px] h-4 w-4 text-fg/40" />
          <input
            type="search"
            value={q}
            onChange={(e) => search(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                e.preventDefault();
                setIndex((i) => Math.max(0, Math.min(results.length - 1, i + (e.key === "ArrowDown" ? 1 : -1))));
              } else if (e.key === "Enter" && results[index]) {
                navigate(results[index].to);
                leave();
              } else if (e.key === "Escape") search("");
            }}
            placeholder={tr("Rechercher…")}
            aria-label={tr("Rechercher dans le menu")}
            autoComplete="off"
            className="h-[38px] w-full rounded-lg border border-fg/10 bg-fg/[0.03] pe-9 ps-9 text-base outline-none placeholder:text-fg/40 focus:border-brand lg:text-sm [&::-webkit-search-cancel-button]:hidden"
          />
          {q && (
            <button type="button" onClick={() => search("")} className="absolute end-4 top-[5px] grid h-7 w-7 place-items-center rounded-md text-fg/45 hover:bg-fg/[0.06] hover:text-fg" aria-label={tr("Effacer")}>
              <Icon name="x" className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      )}
      <nav ref={list} className={cn("min-h-0 flex-1 overflow-y-auto overflow-x-hidden py-3", collapsed ? "space-y-3 px-2" : "space-y-4 px-3")} aria-label={tr("Admin")}>
        {searching && <SidebarResults entries={results} index={index} onNavigate={leave} />}
        {!searching && groups.map((g) => {
          const containsActive = g.items.some((it) => isCurrent(it, location));
          const isClosed = !collapsed && !!g.title && closed.includes(g.id) && !containsActive;
          const waiting = isClosed ? g.items.filter((it) => count(it.badge) > 0) : [];
          return (
            <div key={g.id}>
              {g.title &&
                (collapsed ? (
                  <div className="mx-auto mb-2 h-px w-6 bg-fg/10" />
                ) : (
                  <button type="button" onClick={() => toggleGroup(g.id)} className="mb-1 flex w-full items-center justify-between rounded-md px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-fg/35 hover:text-fg/65" aria-expanded={!isClosed}>
                    <span className="flex items-center gap-2">
                      {tr(g.title)}
                      {waiting.length > 0 && <span className={cn("h-2 w-2 rounded-full", waiting.some((it) => URGENT_BADGES.includes(it.badge!)) ? "bg-brand" : "bg-amber-500")} />}
                    </span>
                    <Icon name="down" className={cn("h-3.5 w-3.5 transition-transform", isClosed && "-rotate-90 rtl:rotate-90")} />
                  </button>
                ))}
              <AnimatePresence initial={false}>
                {!isClosed && (
                  <motion.ul initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.2 }} className={cn("space-y-0.5", !collapsed && "overflow-hidden")}>
                    {g.items.map((it) => (
                      <li key={it.to}>
                        <NavRow it={it} collapsed={collapsed} onNavigate={onNavigate} />
                      </li>
                    ))}
                  </motion.ul>
                )}
              </AnimatePresence>
            </div>
          );
        })}
      </nav>
      {onToggle && collapsed && (
        <div className="shrink-0 border-t border-fg/[0.07] p-2">
          <button type="button" onClick={onToggle} className="mx-auto grid h-10 w-10 place-items-center rounded-lg text-fg/55 hover:bg-fg/[0.06] hover:text-fg" title={tr("Agrandir le menu")} aria-label={tr("Agrandir le menu")}>
            <Icon name="expand" className="h-[18px] w-[18px]" />
          </button>
        </div>
      )}
    </div>
  );
}

/* ====================================================== command palette */

function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { pages, actions } = useSearchEntries();
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const [index, setIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const entries = useMemo(() => searchNav([...actions, ...pages], q), [actions, pages, q]);

  useEffect(() => {
    if (open) {
      setQ("");
      setIndex(0);
      window.setTimeout(() => inputRef.current?.focus(), 30);
    }
  }, [open]);
  useEffect(() => setIndex(0), [q]);

  const go = (to: string) => {
    onClose();
    navigate(to);
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-[150] flex items-start justify-center px-4 pt-[12vh]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <div className="absolute inset-0 bg-ink/50 backdrop-blur-[2px]" onClick={onClose} />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={tr("Search the admin")}
            initial={{ y: -12, scale: 0.98 }}
            animate={{ y: 0, scale: 1 }}
            exit={{ y: -12, scale: 0.98 }}
            className="relative w-full max-w-xl overflow-hidden rounded-2xl border border-fg/10 bg-surface shadow-2xl"
          >
            <div className="flex items-center gap-3 border-b border-fg/[0.08] px-4">
              <Icon name="search" className="h-4 w-4 text-fg/40" />
              <input
                ref={inputRef}
                value={q}
                onChange={(e) => setQ(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "ArrowDown") {
                    e.preventDefault();
                    setIndex((i) => Math.min(entries.length - 1, i + 1));
                  } else if (e.key === "ArrowUp") {
                    e.preventDefault();
                    setIndex((i) => Math.max(0, i - 1));
                  } else if (e.key === "Enter" && entries[index]) {
                    go(entries[index].to);
                  } else if (e.key === "Escape") onClose();
                }}
                placeholder={tr("Rechercher une page ou une action… (factures, SEO, candidatures)")}
                className="h-14 w-full bg-transparent text-[15px] outline-none placeholder:text-fg/35"
              />
              <kbd className="rounded border border-fg/15 px-1.5 py-0.5 text-[10px] text-fg/45">{tr("ESC")}</kbd>
            </div>
            <ul className="max-h-[50vh] overflow-y-auto p-2">
              {entries.length === 0 && <li className="px-3 py-8 text-center text-sm text-fg/45">{tr("Aucun résultat.")}</li>}
              {entries.map((e, i) => (
                <li key={`${e.group}-${e.to}`}>
                  <button
                    type="button"
                    onMouseEnter={() => setIndex(i)}
                    onClick={() => go(e.to)}
                    className={cn("flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-start text-sm", i === index ? "bg-brand/10 text-fg" : "text-fg/75")}
                  >
                    <span className={cn("grid h-8 w-8 shrink-0 place-items-center rounded-lg", i === index ? "bg-brand text-white" : "bg-fg/[0.05] text-fg/55")}>
                      <Icon name={e.icon} className="h-4 w-4" />
                    </span>
                    <span className="flex-1 truncate font-medium">{tr(e.label)}</span>
                    <span className="text-xs text-fg/40">{tr(e.group)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/* ================================================================ top bar */

function Dropdown({ button, children, align = "end" }: { button: (open: boolean, toggle: () => void) => ReactNode; children: (close: () => void) => ReactNode; align?: "start" | "end" }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const k = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", h);
    document.addEventListener("keydown", k);
    return () => {
      document.removeEventListener("mousedown", h);
      document.removeEventListener("keydown", k);
    };
  }, [open]);
  return (
    <div ref={ref} className="relative">
      {button(open, () => setOpen((o) => !o))}
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.15 }}
            className={cn("absolute top-full z-50 mt-2 min-w-[230px] overflow-hidden rounded-xl border border-fg/10 bg-surface p-1.5 shadow-xl", align === "end" ? "end-0" : "start-0")}
          >
            {children(() => setOpen(false))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** "+ Nouveau": what the signed-in user can create. `compact`: a round button, for the phone's top bar. */
function CreateMenu({ compact }: { compact?: boolean }) {
  const { can, has } = useAdmin();
  const navigate = useNavigate();
  const creates = QUICK_CREATE.filter((a) => can(a.section) && has(a.feature));
  if (!creates.length) return null;
  return (
    <Dropdown
      button={(open, toggle) =>
        compact ? (
          <button type="button" onClick={toggle} className="grid h-10 w-10 place-items-center" aria-label={tr("Nouveau")} aria-expanded={open}>
            <span className="grid h-8 w-8 place-items-center rounded-full bg-brand text-white">
              <Icon name="plus" className="h-[18px] w-[18px]" />
            </span>
          </button>
        ) : (
          <Button variant="primary" icon="plus" onClick={toggle} aria-expanded={open}>
            {tr("Nouveau")}
          </Button>
        )
      }
    >
      {(close) =>
        creates.map((c) => (
          <button
            key={c.to}
            type="button"
            onClick={() => {
              close();
              navigate(c.to);
            }}
            className={cn("flex w-full items-center gap-3 px-3 py-2 text-start text-sm", menuLine())}
          >
            <Icon name={c.icon} className="h-4 w-4 text-fg/50" /> {tr(c.label)}
          </button>
        ))
      }
    </Dropdown>
  );
}

/** The signed-in user. `phone`: only the picture. */
function AccountMenu({ phone }: { phone?: boolean }) {
  const { user, logout } = useAdmin();
  const navigate = useNavigate();
  return (
    <Dropdown
      button={(open, toggle) =>
        phone ? (
          <button type="button" onClick={toggle} className="-me-1 grid h-10 w-10 place-items-center rounded-full" aria-label={tr("Compte")} aria-expanded={open}>
            <Avatar name={user?.name ?? ""} src={user?.avatar} size={32} />
          </button>
        ) : (
          <button type="button" onClick={toggle} className="flex h-10 items-center gap-2 rounded-xl border border-fg/10 bg-surface pe-3 ps-1.5" aria-label={tr("Compte")} aria-expanded={open}>
            <Avatar name={user?.name ?? ""} src={user?.avatar} size={28} />
            <span className="max-w-[140px] truncate text-sm font-medium">{user?.name.split(" ")[0]}</span>
            <Icon name="down" className="h-3.5 w-3.5 text-fg/40" />
          </button>
        )
      }
    >
      {(close) => (
        <>
          <div className="flex items-center gap-3 border-b border-fg/[0.06] px-3 pb-2.5 pt-1.5">
            <Avatar name={user?.name ?? ""} src={user?.avatar} size={40} />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">{user?.name}</p>
              <p className="truncate text-xs text-fg/45">{user?.email}</p>
              <p className="mt-1.5 inline-flex rounded-full bg-fg/[0.06] px-2 py-0.5 text-[11px] font-semibold text-fg/60">{tr(roleLabel(user?.role))}</p>
            </div>
          </div>
          <div className="pt-1.5">
            <button type="button" onClick={() => (close(), navigate("/admin/account"))} className={cn("flex w-full items-center gap-3 px-3 py-2 text-sm", menuLine())}>
              <Icon name="account" className="h-4 w-4" /> {tr("Mon compte")}
            </button>
            <button type="button" onClick={() => (close(), void logout())} className={cn("flex w-full items-center gap-3 px-3 py-2 text-sm", menuLine())}>
              <Icon name="logout" className="h-4 w-4" /> {tr("Se déconnecter")}
            </button>
          </div>
        </>
      )}
    </Dropdown>
  );
}

function TopBar({ onSearch, theme }: { onSearch: () => void; theme: ReturnType<typeof useTheme> }) {
  const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

  return (
    <div className="sticky top-0 z-20 hidden h-16 items-center gap-3 border-b border-fg/[0.06] bg-canvas/85 px-6 backdrop-blur-md lg:flex lg:px-10">
      <button type="button" onClick={onSearch} className="flex h-10 w-full max-w-md items-center gap-3 rounded-xl border border-fg/10 bg-surface px-3.5 text-sm text-fg/45 transition-colors hover:border-fg/20">
        <Icon name="search" className="h-4 w-4" />
        <span className="flex-1 text-start">{tr("Rechercher…")}</span>
        <kbd className="rounded border border-fg/15 px-1.5 py-0.5 text-[10px] font-medium">{isMac ? "⌘" : tr("Ctrl")} K</kbd>
      </button>
      <div className="ms-auto flex items-center gap-2">
        <CreateMenu />
        <NotificationBell />
        {/* In the app: only in Mon compte. */}
        {!inApp && (
          <>
            <Dropdown
              button={(_open, toggle) => (
                <button type="button" onClick={toggle} className="flex h-10 items-center gap-1.5 rounded-xl border border-fg/10 bg-surface px-2.5 text-fg/65 hover:text-fg" title={tr("Langue de l'interface")} aria-label={tr("Langue de l'interface")}>
                  <Icon name="languages" className="h-[18px] w-[18px]" />
                  <span className="text-xs font-bold">{UI_LANGS.find((l) => l.code === uiLang())?.short}</span>
                </button>
              )}
            >
              {(close) => <LangMenu onPick={close} />}
            </Dropdown>
            <Dropdown
              button={(_open, toggle) => (
                <button type="button" onClick={toggle} className="grid h-10 w-10 place-items-center rounded-xl border border-fg/10 bg-surface text-fg/65 hover:text-fg" title={tr("Thème")} aria-label={tr("Thème")}>
                  <Icon name={theme.dark ? "moon" : "sun"} className="h-[18px] w-[18px]" />
                </button>
              )}
            >
              {(close) => (
                <div className="p-1">
                  <p className="px-2 pb-1.5 pt-1 text-[11px] font-semibold uppercase tracking-wider text-fg/40">{tr("Apparence")}</p>
                  {THEMES.map((t) => (
                    <button
                      key={t.value}
                      type="button"
                      onClick={() => {
                        theme.setPref(t.value);
                        close();
                      }}
                      className={cn("flex w-full items-center gap-3 px-3 py-2 text-sm", menuLine(theme.pref === t.value))}
                    >
                      <Icon name={t.icon} className="h-4 w-4" /> <span className="flex-1 text-start">{tr(t.label)}</span>
                      {theme.pref === t.value && <Icon name="check" className="h-4 w-4 text-brand" />}
                    </button>
                  ))}
                </div>
              )}
            </Dropdown>
          </>
        )}
        <a href="/" target="_blank" rel="noreferrer" className="grid h-10 w-10 place-items-center rounded-xl border border-fg/10 bg-surface text-fg/65 hover:text-fg" title={tr("Voir le site")} aria-label={tr("Voir le site")}>
          <Icon name="globe" className="h-[18px] w-[18px]" />
        </a>
        <AccountMenu />
      </div>
    </div>
  );
}

/* ================================================================ shell */

function Restricted() {
  return (
    <div className="grid place-items-center py-24 text-center">
      <span className="grid h-12 w-12 place-items-center rounded-full bg-fg/[0.05] text-fg/40">
        <Icon name="shield" className="h-6 w-6" />
      </span>
      <p className="mt-4 font-semibold">{tr("Accès restreint")}</p>
      <p className="mt-1 max-w-sm text-sm text-fg/50">{tr("Votre rôle ne donne pas accès à cette section. Demandez à un administrateur de modifier votre rôle dans Users & roles.")}</p>
      <Link to="/admin" className="mt-5 text-sm font-semibold text-brand">
        {tr("Retour au tableau de bord →")}
      </Link>
    </div>
  );
}

function Guard({ section, feature, children }: { section: Section; feature?: string; children: ReactNode }) {
  const { can, has } = useAdmin();
  if (!has(feature)) return <Navigate to="/admin" replace />;
  return can(section) ? <>{children}</> : <Restricted />;
}

const TITLES: Record<string, string> = Object.fromEntries(NAV.flatMap((g) => g.items.map((it) => [it.to.replace(/^\/admin\/?/, ""), it.label])));

/** The page to go back to from Mon compte. */
let beforeAccount = "/admin";

/** Phones, in Mon compte: only the way back, in place of the menu bar. */
function AccountBar() {
  const inSection = new URLSearchParams(useLocation().search).has("s");
  return (
    <header className="app-bar app-bar-plain sticky top-0 z-30 flex h-14 items-center bg-canvas px-4 text-fg lg:hidden">
      <Link to={inSection ? "/admin/account" : beforeAccount} aria-label={tr("Retour")} className="-ms-2 flex h-11 min-w-11 items-center gap-2 rounded-full px-2 text-base font-semibold active:bg-brand/10">
        <Icon name="back" className="h-6 w-6" /> {inSection && tr("Mon compte")}
      </Link>
    </header>
  );
}

function Shell({ user, setUser, features }: { user: AdminUser; setUser: (u: AdminUser | null) => void; features: string[] }) {
  const fb = useFeedback();
  const location = useLocation();
  const account = location.pathname.replace(/\/$/, "") === "/admin/account";
  useEffect(() => {
    if (!account) beforeAccount = location.pathname + location.search;
  }, [account, location]);
  const theme = useTheme();
  const [unread, setUnread] = useState(0);
  const [menu, setMenu] = useState(false);
  const [palette, setPalette] = useState(false);
  const [collapsed, setCollapsed] = useStoredState("psi_admin_sidebar_collapsed", false);

  const refreshStats = useCallback(() => {
    api<{ unread: number }>("admin/stats")
      .then((r) => setUnread(r.unread))
      .catch(() => {});
  }, []);

  useEffect(() => {
    refreshStats();
    setMenu(false);
    const rest = location.pathname.replace(/^\/admin\/?/, "");
    const key = Object.keys(TITLES)
      .filter((k) => k && (rest === k || rest.startsWith(`${k}/`)))
      .sort((a, b) => b.length - a.length)[0];
    document.title = `${tr((key ? TITLES[key] : rest ? "Admin" : "Tableau de bord") ?? "Admin")} · PSIPROD Admin`;
    scrollToTop();
  }, [location.pathname, refreshStats]);

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPalette((p) => !p);
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  // Pulled down in the mobile app: the page is opened again, so that it loads its data again.
  const [round, setRound] = useState(0);
  const typed = useRef(false);
  useEffect(() => {
    typed.current = false;
  }, [location.pathname, round]);
  useRefresh(() => {
    if ((typed.current || hasUnsavedChanges()) && !window.confirm(tr("Ce que vous avez écrit sans l'enregistrer sera perdu. Actualiser quand même ?"))) return;
    setRound((r) => r + 1);
    refreshStats();
  });

  const logout = useCallback(async () => {
    await leavePush("admin").catch(() => {});
    try {
      await api("auth/logout", { method: "POST" });
    } catch (e) {
      fb.error(e);
    }
    setUser(null);
  }, [fb, setUser]);

  const ctx = useMemo(
    () => ({
      user,
      setUser,
      unread,
      refreshStats,
      logout,
      features,
      can: (s: Section) => roleCan(user.role, s),
      has: (f?: string) => !f || features.includes(f),
    }),
    [user, setUser, unread, refreshStats, logout, features],
  );

  return (
    <AdminCtx.Provider value={ctx}>
      <NotificationsProvider>
      <div className="app-shell app-bar-space min-h-screen">
        <aside className={cn("fixed inset-y-0 start-0 z-30 hidden transition-[width] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] lg:block", collapsed ? "w-[76px]" : "w-64")}>
          <Sidebar collapsed={collapsed} onToggle={() => setCollapsed((c) => !c)} onSearch={() => setPalette(true)} />
        </aside>

        {account ? (
          <AccountBar />
        ) : (
          <header className="app-bar sticky top-0 z-30 flex h-14 items-center justify-between border-b border-fg/[0.07] bg-surface/95 px-4 text-fg backdrop-blur-md lg:hidden">
            {/* The menu button is on the side the menu opens from: left, or right in Arabic. */}
            <div className="flex items-center gap-1.5">
              <button type="button" onClick={() => setMenu(true)} className="relative -ms-2 grid h-10 w-10 place-items-center rounded-full hover:bg-brand/10" aria-label={tr("Ouvrir le menu")}>
                <Icon name="menu" />
                <MenuDot />
              </button>
              <Link to="/admin">
                <Logo className="h-8 w-auto text-fg max-[359px]:hidden" />
                <LogoMark className="h-8 w-8 min-[360px]:hidden" />
              </Link>
            </div>
            <div className="flex items-center gap-1">
              <CreateMenu compact />
              <NotificationBell compact />
              <AccountMenu phone />
            </div>
          </header>
        )}
        <AnimatePresence>
          {menu && (
            <motion.div className="fixed inset-0 z-50 lg:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
              <div className="absolute inset-0 bg-ink/50" onClick={() => setMenu(false)} />
              <motion.div className="absolute inset-y-0 start-0 w-72 max-w-[85vw]" initial={{ x: uiDir() === "rtl" ? "100%" : "-100%" }} animate={{ x: 0 }} exit={{ x: uiDir() === "rtl" ? "100%" : "-100%" }} transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}>
                <Sidebar collapsed={false} onNavigate={() => setMenu(false)} />
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
        <CommandPalette open={palette} onClose={() => setPalette(false)} />
        {features.includes("assistant") && (
          <Suspense fallback={null}>
            <OptionalPart>
              <AssistantPanel />
            </OptionalPart>
          </Suspense>
        )}

        <main className={cn("app-scroll transition-[padding] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]", collapsed ? "lg:ps-[76px]" : "lg:ps-64")}>
          <TopBar onSearch={() => setPalette(true)} theme={theme} />
          {/* In the app, the title is at the same height as in Mail, Calendar and Tasks. */}
          <div className={cn("mx-auto max-w-[1400px] px-4 py-8 sm:px-6 lg:px-10 lg:py-10", inApp && !account && "max-lg:pt-4")} onInput={(e) => (e.target as HTMLInputElement).type !== "search" && (typed.current = true)}>
            <Suspense fallback={<Loading />}>
              <Routes key={round}>
                <Route index element={<Dashboard />} />
                {Object.values(RESOURCES).map((def) => (
                  <Route
                    key={def.key}
                    path={def.key}
                    element={
                      <Guard section={RESOURCE_SECTION[def.key] ?? "content"} feature={def.feature}>
                        <ResourceList key={def.key} def={def} />
                      </Guard>
                    }
                  />
                ))}
                {Object.values(RESOURCES).map((def) => (
                  <Route
                    key={`${def.key}-edit`}
                    path={`${def.key}/:id`}
                    element={
                      <Guard section={RESOURCE_SECTION[def.key] ?? "content"} feature={def.feature}>
                        <ResourceEditor key={def.key} def={def} />
                      </Guard>
                    }
                  />
                ))}
                {MODULE_ROUTES.map((r) => (
                  <Route
                    key={r.path}
                    path={r.path}
                    element={
                      <Guard section={r.section} feature={r.feature}>
                        {r.element}
                      </Guard>
                    }
                  />
                ))}
                <Route path="texts" element={<Guard section="website"><TextsPage /></Guard>} />
                <Route path="settings" element={<Guard section="website"><SettingsPage /></Guard>} />
                <Route path="messages" element={<Guard section="inbox"><MessagesPage /></Guard>} />
                <Route path="media" element={<Guard section="media"><MediaPage /></Guard>} />
                <Route path="users" element={<Guard section="users"><UsersPage /></Guard>} />
                <Route
                  path="mail-accounts"
                  element={
                    <Guard section="users" feature="mail">
                      <MailAccountsPage />
                    </Guard>
                  }
                />
                <Route path="account" element={<AccountPage />} />
                <Route path="*" element={<Navigate to="/admin" replace />} />
              </Routes>
            </Suspense>
          </div>
        </main>
      </div>
      </NotificationsProvider>
    </AdminCtx.Provider>
  );
}

/* ================================================================= root */

export default function AdminApp() {
  const lang = useUiLang();
  const [user, setUser] = useState<AdminUser | null | undefined>(undefined);
  const [features, setFeatures] = useState<string[]>([]);
  useTheme(); // apply the saved theme to the login screen too

  useEffect(() => {
    setUiLangGuard(() => !hasUnsavedChanges() || window.confirm(tr("Vous avez des modifications non enregistrées. Changer de langue les annulera. Continuer ?")));
    return () => setUiLangGuard(null);
  }, []);

  useEffect(() => {
    const html = document.documentElement;
    html.classList.add("admin-mode");
    applyUiLang();
    document.title = "PSIPROD Admin";
    api<{ user: AdminUser; features?: string[] }>("auth/me")
      .then((r) => {
        setFeatures(r.features ?? []);
        setUser(r.user);
      })
      .catch(() => setUser(null));
    return () => html.classList.remove("admin-mode", "admin-dark");
  }, []);

  const signedIn = user?.id;
  useEffect(() => {
    if (signedIn && inApp) void syncPush().catch(() => {});
  }, [signedIn]);

  useSplash(user !== undefined);

  if (user === undefined) {
    return (
      <div className="grid min-h-screen place-items-center text-fg/40">
        <Spinner className="h-6 w-6" />
      </div>
    );
  }

  return (
    <FeedbackProvider onUnauthorized={() => setUser(null)}>
      {user ? (
        <Shell key={lang} user={user} setUser={setUser} features={features} />
      ) : (
        <LoginPage
          key={lang}
          onLogin={(u, f) => {
            setFeatures(f);
            setUser(u);
          }}
        />
      )}
    </FeedbackProvider>
  );
}
