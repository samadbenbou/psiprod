import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link, NavLink, Navigate, Route, Routes, useLocation } from "react-router";
import { Logo, LogoMark } from "../components/Logo";
import { api } from "../lib/api";
import { cn } from "../lib/utils";
import { TextsPage, SettingsPage } from "./content";
import { AdminCtx, type AdminUser } from "./context";
import { AccountPage, Dashboard, MediaPage, MessagesPage, UsersPage } from "./pages";
import { RESOURCES, ResourceEditor, ResourceList } from "./resources";
import { Button, Field, FeedbackProvider, Icon, Input, PasswordInput, Spinner, errorMessage, useFeedback } from "./ui";

const NAV: { title?: string; items: { to: string; label: string; icon: string; end?: boolean }[] }[] = [
  { items: [{ to: "/admin", label: "Dashboard", icon: "dashboard", end: true }] },
  {
    title: "Content",
    items: [
      { to: "/admin/projects", label: "Projects", icon: "projects" },
      { to: "/admin/services", label: "Services", icon: "services" },
      { to: "/admin/productions", label: "Productions", icon: "video" },
      { to: "/admin/artists", label: "Artists", icon: "star" },
      { to: "/admin/posts", label: "Blog", icon: "texts" },
      { to: "/admin/clients", label: "Clients", icon: "clients" },
      { to: "/admin/milestones", label: "Timeline", icon: "milestones" },
      { to: "/admin/team", label: "Team", icon: "team" },
      { to: "/admin/testimonials", label: "Testimonials", icon: "testimonials" },
    ],
  },
  {
    title: "Website",
    items: [
      { to: "/admin/pages", label: "Pages", icon: "file" },
      { to: "/admin/texts", label: "Website texts", icon: "texts" },
      { to: "/admin/media", label: "Media library", icon: "media" },
      { to: "/admin/settings", label: "Settings", icon: "settings" },
    ],
  },
  {
    title: "Inbox",
    items: [{ to: "/admin/messages", label: "Messages", icon: "messages" }],
  },
  {
    title: "Access",
    items: [
      { to: "/admin/users", label: "Users", icon: "users" },
      { to: "/admin/account", label: "My account", icon: "account" },
    ],
  },
];

/* ================================================================ login */

function Login({ onLogin }: { onLogin: (u: AdminUser) => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const r = await api<{ user: AdminUser }>("auth/login", { method: "POST", json: { email, password } });
      onLogin(r.user);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid min-h-screen bg-white lg:grid-cols-2">
      <div className="relative hidden overflow-hidden bg-ink text-white lg:block">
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
            <p className="mt-4 text-sm text-white/50">PSIPROD — content management</p>
          </div>
        </div>
      </div>
      <div className="flex flex-col items-center justify-center px-6 py-12">
        <motion.form initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }} onSubmit={submit} className="w-full max-w-sm">
          <div className="mb-10 lg:hidden">
            <span className="inline-flex rounded-xl bg-ink px-4 py-3">
              <Logo className="h-8 w-auto" />
            </span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight">Sign in</h1>
          <p className="mt-1.5 text-sm text-ink/50">Manage the content of psiprod.com.</p>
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
          <a href="/" className="mt-8 inline-flex items-center gap-1.5 text-sm text-ink/45 hover:text-ink">
            <Icon name="back" className="h-4 w-4" /> Back to the website
          </a>
        </motion.form>
      </div>
    </div>
  );
}

/* ================================================================ shell */

function Sidebar({ unread, user, onLogout, onNavigate }: { unread: number; user: AdminUser; onLogout: () => void; onNavigate?: () => void }) {
  return (
    <div className="flex h-full flex-col bg-ink text-white">
      <div className="flex h-16 shrink-0 items-center px-5">
        <Link to="/admin" onClick={onNavigate} aria-label="Dashboard">
          <Logo className="h-8 w-auto" tagline={false} />
        </Link>
      </div>
      <nav className="min-h-0 flex-1 space-y-6 overflow-y-auto px-3 py-4">
        {NAV.map((g, i) => (
          <div key={i}>
            {g.title && <p className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-white/30">{g.title}</p>}
            <ul className="space-y-0.5">
              {g.items.map((it) => (
                <li key={it.to}>
                  <NavLink
                    to={it.to}
                    end={it.end}
                    onClick={onNavigate}
                    className={({ isActive }) =>
                      cn(
                        "group relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors",
                        isActive ? "bg-white/10 font-medium text-white" : "text-white/55 hover:bg-white/5 hover:text-white",
                      )
                    }
                  >
                    {({ isActive }) => (
                      <>
                        {isActive && <motion.span layoutId="nav-dot" className="absolute inset-y-2 start-0 w-[3px] rounded-full bg-brand" />}
                        <Icon name={it.icon} className="h-[18px] w-[18px] shrink-0" />
                        <span className="flex-1">{it.label}</span>
                        {it.icon === "messages" && unread > 0 && <span className="grid h-5 min-w-5 place-items-center rounded-full bg-brand px-1.5 text-[11px] font-bold text-white">{unread}</span>}
                      </>
                    )}
                  </NavLink>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
      <div className="shrink-0 border-t border-white/10 p-3">
        <a href="/" target="_blank" rel="noreferrer" className="mb-1 flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-white/55 hover:bg-white/5 hover:text-white">
          <Icon name="globe" className="h-[18px] w-[18px]" /> View website
        </a>
        <div className="flex items-center gap-3 rounded-lg px-3 py-2">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-brand text-sm font-semibold uppercase">{user.name.slice(0, 1)}</span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium">{user.name}</span>
            <span className="block truncate text-xs text-white/40">{user.email}</span>
          </span>
          <button type="button" onClick={onLogout} title="Sign out" aria-label="Sign out" className="grid h-8 w-8 place-items-center rounded-lg text-white/45 hover:bg-white/10 hover:text-white">
            <Icon name="logout" className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

const TITLES: Record<string, string> = {
  "": "Dashboard",
  texts: "Website texts",
  media: "Media library",
  settings: "Settings",
  messages: "Messages",
  users: "Users",
  account: "My account",
  ...Object.fromEntries(Object.values(RESOURCES).map((r) => [r.key, r.label])),
};

function Shell({ user, setUser }: { user: AdminUser; setUser: (u: AdminUser | null) => void }) {
  const fb = useFeedback();
  const location = useLocation();
  const [unread, setUnread] = useState(0);
  const [menu, setMenu] = useState(false);

  const refreshStats = useCallback(() => {
    api<{ unread: number }>("admin/stats")
      .then((r) => setUnread(r.unread))
      .catch(() => {});
  }, []);

  useEffect(() => {
    refreshStats();
    setMenu(false);
    const section = location.pathname.replace(/^\/admin\/?/, "").split("/")[0];
    document.title = `${TITLES[section] ?? "Admin"} · PSIPROD Admin`;
    window.scrollTo(0, 0);
  }, [location.pathname, refreshStats]);

  const logout = useCallback(async () => {
    try {
      await api("auth/logout", { method: "POST" });
    } catch (e) {
      fb.error(e);
    }
    setUser(null);
  }, [fb, setUser]);

  return (
    <AdminCtx.Provider value={{ user, setUser, unread, refreshStats, logout }}>
      <div className="min-h-screen">
        <aside className="fixed inset-y-0 start-0 z-30 hidden w-64 lg:block">
          <Sidebar unread={unread} user={user} onLogout={() => void logout()} />
        </aside>

        <header className="sticky top-0 z-30 flex h-14 items-center justify-between bg-ink px-4 text-white lg:hidden">
          <Link to="/admin">
            <Logo className="h-7 w-auto" tagline={false} />
          </Link>
          <button type="button" onClick={() => setMenu(true)} className="relative grid h-10 w-10 place-items-center rounded-lg hover:bg-white/10" aria-label="Open menu">
            <Icon name="menu" />
            {unread > 0 && <span className="absolute end-1.5 top-1.5 h-2.5 w-2.5 rounded-full border-2 border-ink bg-brand" />}
          </button>
        </header>
        <AnimatePresence>
          {menu && (
            <motion.div className="fixed inset-0 z-50 lg:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
              <div className="absolute inset-0 bg-ink/50" onClick={() => setMenu(false)} />
              <motion.div className="absolute inset-y-0 start-0 w-72 max-w-[85vw]" initial={{ x: "-100%" }} animate={{ x: 0 }} exit={{ x: "-100%" }} transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}>
                <Sidebar unread={unread} user={user} onLogout={() => void logout()} onNavigate={() => setMenu(false)} />
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        <main className="lg:ps-64">
          <div className="mx-auto max-w-[1280px] px-4 py-8 sm:px-6 lg:px-10 lg:py-10">
            <Routes>
              <Route index element={<Dashboard />} />
              {Object.values(RESOURCES).map((def) => (
                <Route key={def.key} path={def.key} element={<ResourceList key={def.key} def={def} />} />
              ))}
              {Object.values(RESOURCES).map((def) => (
                <Route key={`${def.key}-edit`} path={`${def.key}/:id`} element={<ResourceEditor key={def.key} def={def} />} />
              ))}
              <Route path="texts" element={<TextsPage />} />
              <Route path="settings" element={<SettingsPage />} />
              <Route path="messages" element={<MessagesPage />} />
              <Route path="media" element={<MediaPage />} />
              <Route path="users" element={<UsersPage />} />
              <Route path="account" element={<AccountPage />} />
              <Route path="*" element={<Navigate to="/admin" replace />} />
            </Routes>
          </div>
        </main>
      </div>
    </AdminCtx.Provider>
  );
}

/* ================================================================= root */

export default function AdminApp() {
  const [user, setUser] = useState<AdminUser | null | undefined>(undefined);

  useEffect(() => {
    const html = document.documentElement;
    html.classList.add("admin-mode");
    html.lang = "en";
    html.dir = "ltr";
    document.title = "PSIPROD Admin";
    api<{ user: AdminUser }>("auth/me")
      .then((r) => setUser(r.user))
      .catch(() => setUser(null));
    return () => html.classList.remove("admin-mode");
  }, []);

  if (user === undefined) {
    return (
      <div className="grid min-h-screen place-items-center text-ink/40">
        <Spinner className="h-6 w-6" />
      </div>
    );
  }

  return <FeedbackProvider onUnauthorized={() => setUser(null)}>{user ? <Shell user={user} setUser={setUser} /> : <Login onLogin={setUser} />}</FeedbackProvider>;
}
