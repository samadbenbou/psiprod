import { AnimatePresence, motion } from "motion/react";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Link, NavLink, Navigate, Route, Routes, useLocation, useNavigate } from "react-router";
import { Logo, LogoMark } from "../components/Logo";
import { api } from "../lib/api";
import { cn } from "../lib/utils";
import { BIZ_ROUTES } from "./biz/routes";
import { CAREERS_ROUTES } from "./careers/routes";
import { TextsPage, SettingsPage } from "./content";
import { AdminCtx, useAdmin, type AdminUser } from "./context";
import { MARKETING_ROUTES } from "./marketing/routes";
import { CHAT_ROUTES } from "./chat/routes";
import { NAV, QUICK_CREATE, type NavItem } from "./nav";
import { Dashboard } from "./DashboardPage";
import { AccountPage, MediaPage, MessagesPage, UsersPage } from "./pages";
import { RESOURCES, ResourceEditor, ResourceList } from "./resources";
import { can as roleCan, roleLabel, type Section } from "./roles";
import type { AdminRoute } from "./routes";
import { useStoredState, useTheme, type ThemePref } from "./theme";
import { Button, Field, FeedbackProvider, Icon, Input, Loading, PasswordInput, Spinner, errorMessage, useFeedback } from "./ui";

const MODULE_ROUTES: AdminRoute[] = [...BIZ_ROUTES, ...CAREERS_ROUTES, ...MARKETING_ROUTES, ...CHAT_ROUTES];

/** Section of each generic content resource (route guard). */
const RESOURCE_SECTION: Record<string, Section> = { posts: "blog", pages: "website", jobs: "careers", faqs: "website" };

/* ================================================================ login */

function Login({ onLogin }: { onLogin: (u: AdminUser, features: string[]) => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const r = await api<{ user: AdminUser; features?: string[] }>("auth/login", { method: "POST", json: { email, password } });
      onLogin(r.user, r.features ?? []);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid min-h-screen bg-surface lg:grid-cols-2">
      <div className="relative hidden overflow-hidden bg-[#0b0b0c] text-white lg:block">
        <div className="absolute -bottom-40 -start-40 h-[640px] w-[640px] rounded-full bg-brand/30 blur-[140px]" />
        <motion.div initial={{ opacity: 0, scale: 0.9, rotate: -8 }} animate={{ opacity: 1, scale: 1, rotate: 0 }} transition={{ duration: 1.2, ease: [0.16, 1, 0.3, 1] }} className="absolute -end-28 -top-28 opacity-90">
          <LogoMark className="h-[460px] w-[460px]" />
        </motion.div>
        <div className="relative flex h-full flex-col items-start justify-between p-12">
          <Logo className="h-10 w-auto" />
          <div>
            <p className="max-w-md text-4xl font-bold leading-tight tracking-tight">
              We craft visual stories that <span className="text-brand">grow brands.</span>
            </p>
            <p className="mt-4 text-sm text-white/50">PSIPROD — studio, business & content management</p>
          </div>
        </div>
      </div>
      <div className="flex flex-col items-center justify-center px-6 py-12">
        <motion.form initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }} onSubmit={submit} className="w-full max-w-sm">
          <div className="mb-10 lg:hidden">
            <span className="inline-flex rounded-xl bg-[#0b0b0c] px-4 py-3">
              <Logo className="h-8 w-auto" />
            </span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight">Sign in</h1>
          <p className="mt-1.5 text-sm text-fg/50">Manage psiprod.com, sales, recruitment and marketing.</p>
          <div className="mt-8 space-y-4">
            <Field label="E-mail" htmlFor="email">
              <Input id="email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus className="h-11" />
            </Field>
            <Field label="Password" htmlFor="password">
              <PasswordInput id="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required className="h-11" />
            </Field>
          </div>
          <AnimatePresence>
            {error && (
              <motion.p initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="mt-4 rounded-lg bg-brand/10 px-3 py-2.5 text-sm text-brand-600" role="alert">
                {error}
              </motion.p>
            )}
          </AnimatePresence>
          <Button type="submit" variant="primary" loading={busy} className="mt-6 h-11 w-full">
            Sign in
          </Button>
          <a href="/" className="mt-8 inline-flex items-center gap-1.5 text-sm text-fg/45 hover:text-fg">
            <Icon name="back" className="h-4 w-4" /> Back to the website
          </a>
        </motion.form>
      </div>
    </div>
  );
}

/* ============================================================== sidebar */

/** Nav groups filtered by role and by the modules the API implements. */
function useVisibleNav() {
  const { can, has } = useAdmin();
  return useMemo(
    () => NAV.map((g) => ({ ...g, items: g.items.filter((it) => can(it.section) && has(it.feature)) })).filter((g) => g.items.length > 0),
    [can, has],
  );
}

function NavRow({ it, collapsed, unread, onNavigate }: { it: NavItem; collapsed: boolean; unread: number; onNavigate?: () => void }) {
  return (
    <NavLink
      to={it.to}
      end={it.end}
      onClick={onNavigate}
      title={collapsed ? it.label : undefined}
      className={({ isActive }) =>
        cn(
          "group relative flex items-center rounded-lg text-sm transition-colors",
          collapsed ? "mx-auto h-10 w-10 justify-center" : "gap-3 px-3 py-[7px]",
          isActive ? "bg-white/10 font-medium text-white" : "text-white/55 hover:bg-white/5 hover:text-white",
        )
      }
    >
      {({ isActive }) => (
        <>
          {isActive && <motion.span layoutId="nav-dot" className={cn("absolute w-[3px] rounded-full bg-brand", collapsed ? "inset-y-2.5 -start-2" : "inset-y-2 start-0")} />}
          <Icon name={it.icon} className="h-[18px] w-[18px] shrink-0" />
          {!collapsed && <span className="flex-1 truncate">{it.label}</span>}
          {it.icon === "messages" && unread > 0 &&
            (collapsed ? (
              <span className="absolute end-1.5 top-1.5 h-2 w-2 rounded-full bg-brand" />
            ) : (
              <span className="grid h-5 min-w-5 place-items-center rounded-full bg-brand px-1.5 text-[11px] font-bold text-white">{unread}</span>
            ))}
          {collapsed && (
            <span className="pointer-events-none absolute start-full z-50 ms-3 whitespace-nowrap rounded-md bg-[#0b0b0c] px-2.5 py-1.5 text-xs font-medium text-white opacity-0 shadow-lg ring-1 ring-white/10 transition-opacity group-hover:opacity-100">
              {it.label}
            </span>
          )}
        </>
      )}
    </NavLink>
  );
}

function Sidebar({ unread, user, collapsed, onToggle, onLogout, onNavigate }: { unread: number; user: AdminUser; collapsed: boolean; onToggle?: () => void; onLogout: () => void; onNavigate?: () => void }) {
  const groups = useVisibleNav();
  const location = useLocation();
  const [closed, setClosed] = useStoredState<string[]>("psi_admin_nav_closed", []);
  const toggleGroup = (id: string) => setClosed((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]));

  return (
    <div className="flex h-full flex-col bg-[#0b0b0c] text-white">
      <div className={cn("flex h-16 shrink-0 items-center", collapsed ? "justify-center px-2" : "justify-between px-5")}>
        <Link to="/admin" onClick={onNavigate} aria-label="Dashboard">
          {collapsed ? <LogoMark className="h-9 w-9" /> : <Logo className="h-8 w-auto" tagline={false} />}
        </Link>
        {onToggle && !collapsed && (
          <button type="button" onClick={onToggle} className="grid h-8 w-8 place-items-center rounded-lg text-white/45 hover:bg-white/10 hover:text-white" title="Collapse menu" aria-label="Collapse menu">
            <Icon name="collapse" className="h-4 w-4" />
          </button>
        )}
      </div>
      <nav className={cn("min-h-0 flex-1 overflow-y-auto overflow-x-hidden py-3", collapsed ? "space-y-3 px-2" : "space-y-4 px-3")} aria-label="Admin">
        {groups.map((g) => {
          const containsActive = g.items.some((it) => (it.end ? location.pathname === it.to : location.pathname.startsWith(it.to)));
          const isClosed = !collapsed && !!g.title && closed.includes(g.id) && !containsActive;
          return (
            <div key={g.id}>
              {g.title &&
                (collapsed ? (
                  <div className="mx-auto mb-2 h-px w-6 bg-white/10" />
                ) : (
                  <button type="button" onClick={() => toggleGroup(g.id)} className="mb-1 flex w-full items-center justify-between rounded-md px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-white/30 hover:text-white/60" aria-expanded={!isClosed}>
                    {g.title}
                    <Icon name="down" className={cn("h-3.5 w-3.5 transition-transform", isClosed && "-rotate-90")} />
                  </button>
                ))}
              <AnimatePresence initial={false}>
                {!isClosed && (
                  <motion.ul initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.2 }} className={cn("space-y-0.5", !collapsed && "overflow-hidden")}>
                    {g.items.map((it) => (
                      <li key={it.to}>
                        <NavRow it={it} collapsed={collapsed} unread={unread} onNavigate={onNavigate} />
                      </li>
                    ))}
                  </motion.ul>
                )}
              </AnimatePresence>
            </div>
          );
        })}
      </nav>
      <div className={cn("shrink-0 border-t border-white/10", collapsed ? "space-y-1 p-2" : "p-3")}>
        {collapsed ? (
          <>
            {onToggle && (
              <button type="button" onClick={onToggle} className="mx-auto grid h-10 w-10 place-items-center rounded-lg text-white/55 hover:bg-white/10 hover:text-white" title="Expand menu" aria-label="Expand menu">
                <Icon name="expand" className="h-[18px] w-[18px]" />
              </button>
            )}
            <button type="button" onClick={onLogout} title="Sign out" aria-label="Sign out" className="mx-auto grid h-10 w-10 place-items-center rounded-lg text-white/55 hover:bg-white/10 hover:text-white">
              <Icon name="logout" className="h-4 w-4" />
            </button>
          </>
        ) : (
          <div className="flex items-center gap-3 rounded-lg px-2 py-2">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-brand text-sm font-semibold uppercase">{user.name.slice(0, 1)}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium">{user.name}</span>
              <span className="block truncate text-xs text-white/40">{roleLabel(user.role)}</span>
            </span>
            <button type="button" onClick={onLogout} title="Sign out" aria-label="Sign out" className="grid h-8 w-8 place-items-center rounded-lg text-white/45 hover:bg-white/10 hover:text-white">
              <Icon name="logout" className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

/* ====================================================== command palette */

function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const groups = useVisibleNav();
  const { can, has } = useAdmin();
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const [index, setIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const entries = useMemo(() => {
    const pages = groups.flatMap((g) => g.items.map((it) => ({ ...it, group: g.title || "Général" })));
    const actions = QUICK_CREATE.filter((a) => can(a.section) && has(a.feature)).map((a) => ({ ...a, group: "Créer" }));
    const all = [...actions, ...pages];
    const needle = q.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    if (!needle) return all;
    return all.filter((e) => `${e.label} ${e.group} ${e.keywords ?? ""}`.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").includes(needle));
  }, [groups, q, can, has]);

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
            aria-label="Search the admin"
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
                placeholder="Rechercher une page ou une action… (factures, SEO, candidatures)"
                className="h-14 w-full bg-transparent text-[15px] outline-none placeholder:text-fg/35"
              />
              <kbd className="rounded border border-fg/15 px-1.5 py-0.5 text-[10px] text-fg/45">ESC</kbd>
            </div>
            <ul className="max-h-[50vh] overflow-y-auto p-2">
              {entries.length === 0 && <li className="px-3 py-8 text-center text-sm text-fg/45">Aucun résultat.</li>}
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
                    <span className="flex-1 truncate font-medium">{e.label}</span>
                    <span className="text-xs text-fg/40">{e.group}</span>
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

const THEMES: { value: ThemePref; label: string; icon: string }[] = [
  { value: "light", label: "Clair", icon: "sun" },
  { value: "dark", label: "Sombre", icon: "moon" },
  { value: "system", label: "Système", icon: "monitor" },
];

function TopBar({ onSearch, theme }: { onSearch: () => void; theme: ReturnType<typeof useTheme> }) {
  const { user, can, has, logout } = useAdmin();
  const navigate = useNavigate();
  const creates = QUICK_CREATE.filter((a) => can(a.section) && has(a.feature));
  const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

  return (
    <div className="sticky top-0 z-20 hidden h-16 items-center gap-3 border-b border-fg/[0.06] bg-canvas/85 px-6 backdrop-blur-md lg:flex lg:px-10">
      <button type="button" onClick={onSearch} className="flex h-10 w-full max-w-md items-center gap-3 rounded-xl border border-fg/10 bg-surface px-3.5 text-sm text-fg/45 transition-colors hover:border-fg/20">
        <Icon name="search" className="h-4 w-4" />
        <span className="flex-1 text-start">Rechercher…</span>
        <kbd className="rounded border border-fg/15 px-1.5 py-0.5 text-[10px] font-medium">{isMac ? "⌘" : "Ctrl"} K</kbd>
      </button>
      <div className="ms-auto flex items-center gap-2">
        {creates.length > 0 && (
          <Dropdown
            button={(open, toggle) => (
              <Button variant="primary" icon="plus" onClick={toggle} aria-expanded={open}>
                Nouveau
              </Button>
            )}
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
                  className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-start text-sm text-fg/80 hover:bg-fg/[0.05] hover:text-fg"
                >
                  <Icon name={c.icon} className="h-4 w-4 text-fg/50" /> {c.label}
                </button>
              ))
            }
          </Dropdown>
        )}
        <Dropdown
          button={(_open, toggle) => (
            <button type="button" onClick={toggle} className="grid h-10 w-10 place-items-center rounded-xl border border-fg/10 bg-surface text-fg/65 hover:text-fg" title="Thème" aria-label="Thème">
              <Icon name={theme.dark ? "moon" : "sun"} className="h-[18px] w-[18px]" />
            </button>
          )}
        >
          {(close) => (
            <div className="p-1">
              <p className="px-2 pb-1.5 pt-1 text-[11px] font-semibold uppercase tracking-wider text-fg/40">Apparence</p>
              {THEMES.map((t) => (
                <button
                  key={t.value}
                  type="button"
                  onClick={() => {
                    theme.setPref(t.value);
                    close();
                  }}
                  className={cn("flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm", theme.pref === t.value ? "bg-brand/10 font-medium text-fg" : "text-fg/70 hover:bg-fg/[0.05]")}
                >
                  <Icon name={t.icon} className="h-4 w-4" /> <span className="flex-1 text-start">{t.label}</span>
                  {theme.pref === t.value && <Icon name="check" className="h-4 w-4 text-brand" />}
                </button>
              ))}
            </div>
          )}
        </Dropdown>
        <a href="/" target="_blank" rel="noreferrer" className="grid h-10 w-10 place-items-center rounded-xl border border-fg/10 bg-surface text-fg/65 hover:text-fg" title="Voir le site" aria-label="Voir le site">
          <Icon name="globe" className="h-[18px] w-[18px]" />
        </a>
        <Dropdown
          button={(_open, toggle) => (
            <button type="button" onClick={toggle} className="flex h-10 items-center gap-2 rounded-xl border border-fg/10 bg-surface pe-3 ps-1.5" aria-label="Compte">
              <span className="grid h-7 w-7 place-items-center rounded-lg bg-brand text-xs font-semibold uppercase text-white">{user?.name.slice(0, 1)}</span>
              <span className="max-w-[140px] truncate text-sm font-medium">{user?.name.split(" ")[0]}</span>
              <Icon name="down" className="h-3.5 w-3.5 text-fg/40" />
            </button>
          )}
        >
          {(close) => (
            <>
              <div className="border-b border-fg/[0.06] px-3 pb-2.5 pt-1.5">
                <p className="truncate text-sm font-semibold">{user?.name}</p>
                <p className="truncate text-xs text-fg/45">{user?.email}</p>
                <p className="mt-1.5 inline-flex rounded-full bg-fg/[0.06] px-2 py-0.5 text-[11px] font-semibold text-fg/60">{roleLabel(user?.role)}</p>
              </div>
              <div className="pt-1.5">
                <button type="button" onClick={() => (close(), navigate("/admin/account"))} className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-fg/75 hover:bg-fg/[0.05]">
                  <Icon name="account" className="h-4 w-4" /> Mon compte
                </button>
                <button type="button" onClick={() => (close(), void logout())} className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-fg/75 hover:bg-fg/[0.05]">
                  <Icon name="logout" className="h-4 w-4" /> Se déconnecter
                </button>
              </div>
            </>
          )}
        </Dropdown>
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
      <p className="mt-4 font-semibold">Accès restreint</p>
      <p className="mt-1 max-w-sm text-sm text-fg/50">Votre rôle ne donne pas accès à cette section. Demandez à un administrateur de modifier votre rôle dans Users & roles.</p>
      <Link to="/admin" className="mt-5 text-sm font-semibold text-brand">
        Retour au tableau de bord →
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

function Shell({ user, setUser, features }: { user: AdminUser; setUser: (u: AdminUser | null) => void; features: string[] }) {
  const fb = useFeedback();
  const location = useLocation();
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
    document.title = `${(key ? TITLES[key] : rest ? "Admin" : "Tableau de bord") ?? "Admin"} · PSIPROD Admin`;
    window.scrollTo(0, 0);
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

  const logout = useCallback(async () => {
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
      <div className="min-h-screen">
        <aside className={cn("fixed inset-y-0 start-0 z-30 hidden transition-[width] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] lg:block", collapsed ? "w-[76px]" : "w-64")}>
          <Sidebar unread={unread} user={user} collapsed={collapsed} onToggle={() => setCollapsed((c) => !c)} onLogout={() => void logout()} />
        </aside>

        <header className="sticky top-0 z-30 flex h-14 items-center justify-between bg-[#0b0b0c] px-4 text-white lg:hidden">
          <Link to="/admin">
            <Logo className="h-7 w-auto" tagline={false} />
          </Link>
          <div className="flex items-center gap-1">
            <button type="button" onClick={() => setPalette(true)} className="grid h-10 w-10 place-items-center rounded-lg hover:bg-white/10" aria-label="Rechercher">
              <Icon name="search" />
            </button>
            <button type="button" onClick={() => theme.setPref(theme.dark ? "light" : "dark")} className="grid h-10 w-10 place-items-center rounded-lg hover:bg-white/10" aria-label="Changer de thème">
              <Icon name={theme.dark ? "sun" : "moon"} />
            </button>
            <button type="button" onClick={() => setMenu(true)} className="relative grid h-10 w-10 place-items-center rounded-lg hover:bg-white/10" aria-label="Open menu">
              <Icon name="menu" />
              {unread > 0 && <span className="absolute end-1.5 top-1.5 h-2.5 w-2.5 rounded-full border-2 border-ink bg-brand" />}
            </button>
          </div>
        </header>
        <AnimatePresence>
          {menu && (
            <motion.div className="fixed inset-0 z-50 lg:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
              <div className="absolute inset-0 bg-ink/50" onClick={() => setMenu(false)} />
              <motion.div className="absolute inset-y-0 start-0 w-72 max-w-[85vw]" initial={{ x: "-100%" }} animate={{ x: 0 }} exit={{ x: "-100%" }} transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}>
                <Sidebar unread={unread} user={user} collapsed={false} onLogout={() => void logout()} onNavigate={() => setMenu(false)} />
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
        <CommandPalette open={palette} onClose={() => setPalette(false)} />

        <main className={cn("transition-[padding] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]", collapsed ? "lg:ps-[76px]" : "lg:ps-64")}>
          <TopBar onSearch={() => setPalette(true)} theme={theme} />
          <div className="mx-auto max-w-[1400px] px-4 py-8 sm:px-6 lg:px-10 lg:py-10">
            <Suspense fallback={<Loading />}>
              <Routes>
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
                <Route path="account" element={<AccountPage />} />
                <Route path="*" element={<Navigate to="/admin" replace />} />
              </Routes>
            </Suspense>
          </div>
        </main>
      </div>
    </AdminCtx.Provider>
  );
}

/* ================================================================= root */

export default function AdminApp() {
  const [user, setUser] = useState<AdminUser | null | undefined>(undefined);
  const [features, setFeatures] = useState<string[]>([]);
  useTheme(); // apply the saved theme to the login screen too

  useEffect(() => {
    const html = document.documentElement;
    html.classList.add("admin-mode");
    html.lang = "fr";
    html.dir = "ltr";
    document.title = "PSIPROD Admin";
    api<{ user: AdminUser; features?: string[] }>("auth/me")
      .then((r) => {
        setFeatures(r.features ?? []);
        setUser(r.user);
      })
      .catch(() => setUser(null));
    return () => html.classList.remove("admin-mode", "admin-dark");
  }, []);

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
        <Shell user={user} setUser={setUser} features={features} />
      ) : (
        <Login
          onLogin={(u, f) => {
            setFeatures(f);
            setUser(u);
          }}
        />
      )}
    </FeedbackProvider>
  );
}
