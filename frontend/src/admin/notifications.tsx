/**
 * Admin notifications: a bell in the top bar, toasts and a sound when a contact message,
 * a live-chat message, a job application or an online booking arrives while someone is working in the admin.
 *
 * Polls GET /api/admin/notifications (every 20 s, 60 s while the tab is hidden). Items carry a
 * stable key that changes whenever something new happens, so "new" is decided in the browser:
 * the first load is silent, later unknown keys ring. Several open tabs ring only once (keys
 * already announced by another tab are kept in localStorage).
 */
import { AnimatePresence, motion } from "motion/react";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router";
import { api, ApiError } from "../lib/api";
import { setBadge } from "../lib/badges";
import { swipeAway } from "../lib/swipe-away";
import { cn } from "../lib/utils";
import { useAdmin } from "./context";
import { URGENT_BADGES, waiting, type NavBadge } from "./nav";
import { useStoredState } from "./theme";
import { Icon } from "./ui";
import { tr, trNode } from "./i18n";

export type NotificationKind = "message" | "chat" | "application" | "order" | "ticket" | "client_form" | "followup";

export type AdminNotification = {
  key: string;
  kind: NotificationKind;
  id: number;
  title: string;
  text: string;
  at: string;
  unread: boolean;
  urgent?: boolean;
  lang?: string;
  to: string;
};

type Feed = { now: string; items: AdminNotification[]; counts: Partial<Record<NavBadge, number>> };

/** Fired on window when new items arrive, so open pages (inbox, applications) can refresh quietly. */
export const NOTIFY_EVENT = "psi-admin:notifications";
export type NotifyEventDetail = { kinds: NotificationKind[] };

const KIND: Record<NotificationKind, { icon: string; label: string; tone: string }> = {
  message: { icon: "mail", label: "Nouveau message", tone: "bg-sky-500/12 text-sky-600 dark:text-sky-400" },
  chat: { icon: "chat", label: "Live chat", tone: "bg-emerald-500/12 text-emerald-600" },
  application: { icon: "userCheck", label: "Nouvelle candidature", tone: "bg-amber-500/15 text-amber-600" },
  order: { icon: "cart", label: "Nouvelle réservation", tone: "bg-brand/10 text-brand" },
  ticket: { icon: "alert", label: "Support request", tone: "bg-orange-500/15 text-orange-600" },
  client_form: { icon: "clients", label: "Fiche client reçue", tone: "bg-violet-500/12 text-violet-700" },
  followup: { icon: "bell", label: "Relance à faire", tone: "bg-amber-500/15 text-amber-600" },
};

const FAST = 20_000;
const SLOW = 60_000;
const ANNOUNCED = "psi_admin_notif_announced";

/* ------------------------------------------------------------------ sound */

let audio: AudioContext | null = null;

function audioContext() {
  if (typeof window === "undefined") return null;
  const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!audio) {
    try {
      audio = new Ctor();
    } catch {
      return null;
    }
  }
  return audio;
}

/** Browsers only allow sound after a user gesture: unlock the audio context on the first one. */
function unlockAudioOnGesture() {
  const unlock = () => {
    const ctx = audioContext();
    if (ctx && ctx.state === "suspended") void ctx.resume();
  };
  window.addEventListener("pointerdown", unlock, { passive: true });
  window.addEventListener("keydown", unlock);
  return () => {
    window.removeEventListener("pointerdown", unlock);
    window.removeEventListener("keydown", unlock);
  };
}

/** A short two-note chime, generated (no audio file to load). Live chat rings a little brighter. */
export function playChime(kind: NotificationKind = "message") {
  const ctx = audioContext();
  if (!ctx) return;
  if (ctx.state === "suspended") void ctx.resume();
  const notes = kind === "chat" ? [988, 1319, 1568] : kind === "application" ? [659, 880] : [784, 1175];
  const start = ctx.currentTime + 0.02;
  notes.forEach((freq, i) => {
    const t = start + i * 0.13;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, t);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.18, t + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.5);
  });
}

/* ------------------------------------------------------------------ helpers */

/** Anonymous live-chat visitors have no name yet. */
const displayTitle = (n: AdminNotification) => n.title || tr(n.kind === "chat" ? "Visiteur" : KIND[n.kind].label);

const parseTs = (s?: string) => (s ? Date.parse(s.replace(" ", "T") + "Z") : NaN);

/** "il y a 3 min", measured against the server clock so time zones and skew don't matter. */
export function timeAgo(at: string, now?: string) {
  const diff = Math.max(0, (parseTs(now) || Date.now()) - parseTs(at)) / 1000;
  if (!Number.isFinite(diff)) return "";
  if (diff < 60) return tr("à l'instant");
  if (diff < 3600) return tr("il y a {n} min", { n: Math.floor(diff / 60) });
  if (diff < 86400) return tr("il y a {n} h", { n: Math.floor(diff / 3600) });
  const d = Math.floor(diff / 86400);
  return d === 1 ? tr("hier") : tr("il y a {n} j", { n: d });
}

function readAnnounced(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(ANNOUNCED) || "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

/** Returns the keys this tab should announce, marking them as announced for the other tabs. */
function claim(keys: string[]) {
  const done = readAnnounced();
  const fresh = keys.filter((k) => !done.includes(k));
  if (fresh.length) {
    try {
      localStorage.setItem(ANNOUNCED, JSON.stringify([...fresh, ...done].slice(0, 200)));
    } catch {
      /* storage full or blocked: every tab rings, acceptable */
    }
  }
  return fresh;
}

/* ------------------------------------------------------------------ context */

type Prefs = { sound: boolean; desktop: boolean; chat: "all" | "urgent" };

type Ctx = {
  feed: Feed | null;
  unseen: number;
  markSeen: () => void;
  seenAt: string;
  prefs: Prefs;
  setPrefs: (p: Prefs) => void;
  desktopState: NotificationPermission | "unsupported";
  enableDesktop: () => Promise<void>;
  refresh: () => void;
  clearToasts: () => void;
};

const NotificationsCtx = createContext<Ctx | null>(null);

export function useNotifications() {
  return useContext(NotificationsCtx);
}

/** Number of things waiting behind a sidebar item, 0 when there is nothing (or no notifications on this API). */
export function useNavBadges() {
  const ctx = useNotifications();
  const { unread } = useAdmin();
  const counts = ctx?.feed?.counts;
  return useCallback((b?: NavBadge) => (b ? (counts?.[b] ?? (b === "messages" ? unread : 0)) : 0), [counts, unread]);
}

/** Dot on the phone's menu button while someone is waiting behind one of the menu's items. */
export function MenuDot() {
  const count = useNavBadges();
  if (!URGENT_BADGES.some((b) => count(b) > 0)) return null;
  return <span className="absolute end-1.5 top-1.5 h-2.5 w-2.5 rounded-full border-2 border-surface bg-brand" />;
}

type Toast = AdminNotification & { tid: number };

export function NotificationsProvider({ children }: { children: ReactNode }) {
  const { user, unread, can, has, refreshStats } = useAdmin();
  const navigate = useNavigate();
  const location = useLocation();
  const enabled = can("inbox") || (can("careers") && has("careers")) || (can("biz") && has("biz")) || (can("orders") && has("offers"));
  const [feed, setFeed] = useState<Feed | null>(null);
  const [prefs, setPrefs] = useStoredState<Prefs>("psi_admin_notif_prefs", { sound: true, desktop: false, chat: "all" });
  const [seenAt, setSeenAt] = useStoredState<string>(`psi_admin_notif_seen_${user?.id ?? 0}`, "");
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [desktopState, setDesktopState] = useState<NotificationPermission | "unsupported">(() =>
    typeof Notification === "undefined" ? "unsupported" : Notification.permission,
  );
  const known = useRef<Set<string> | null>(null);
  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;
  const pathRef = useRef(location.pathname);
  pathRef.current = location.pathname;
  const tick = useRef<() => void>(() => {});
  const seq = useRef(0);
  const stopped = useRef(false);

  useEffect(() => unlockAudioOnGesture(), []);

  const dismiss = useCallback((tid: number) => setToasts((t) => t.filter((x) => x.tid !== tid)), []);

  const announce = useCallback(
    (items: AdminNotification[]) => {
      const p = prefsRef.current;
      const wanted = items.filter((n) => n.kind !== "chat" || p.chat === "all" || n.urgent);
      const mine = claim(wanted.map((n) => n.key));
      const list = wanted.filter((n) => mine.includes(n.key));
      if (!list.length) return;

      if (p.sound) playChime(list.some((n) => n.kind === "chat") ? "chat" : list[0].kind);

      // In-app toasts, except for what the page already shows (e.g. the live-chat inbox).
      const visible = list.filter((n) => !pathRef.current.startsWith(n.to.split("?")[0]));
      if (visible.length) {
        setToasts((t) => [...t, ...visible.slice(0, 3).map((n) => ({ ...n, tid: ++seq.current }))].slice(-3));
      }

      if (p.desktop && typeof Notification !== "undefined" && Notification.permission === "granted" && document.hidden) {
        for (const n of list.slice(0, 3)) {
          try {
            const sys = new Notification(`${tr(KIND[n.kind].label)} · ${displayTitle(n)}`, { body: n.text, tag: n.key, icon: "/favicon.svg" });
            sys.onclick = () => {
              window.focus();
              navigate(n.to);
              sys.close();
            };
          } catch {
            /* some browsers only allow notifications from a service worker */
          }
        }
      }
    },
    [navigate],
  );

  const load = useCallback(async () => {
    if (stopped.current) return;
    try {
      const f = await api<Feed>("admin/notifications");
      setFeed(f);
      setBadge("admin", waiting(f.counts));
      const keys = f.items.map((n) => n.key);
      if (known.current === null) {
        known.current = new Set(keys);
        claim(keys); // what was there before this tab opened is not news
        return;
      }
      const fresh = f.items.filter((n) => !known.current!.has(n.key) && n.unread);
      keys.forEach((k) => known.current!.add(k));
      if (fresh.length) {
        announce(fresh);
        if (fresh.some((n) => n.kind === "message")) refreshStats();
        window.dispatchEvent(new CustomEvent<NotifyEventDetail>(NOTIFY_EVENT, { detail: { kinds: [...new Set(fresh.map((n) => n.kind))] } }));
      }
    } catch (e) {
      // Signed out, no access, or an API without this module (PHP back end): stop asking.
      if (e instanceof ApiError && [401, 403, 404].includes(e.status)) stopped.current = true;
    }
  }, [announce, refreshStats]);

  tick.current = () => void load();

  useEffect(() => {
    if (!enabled) return;
    stopped.current = false;
    let timer = 0;
    const loop = () => {
      timer = window.setTimeout(
        () => {
          tick.current();
          loop();
        },
        document.hidden ? SLOW : FAST,
      );
    };
    tick.current();
    loop();
    const onVisible = () => {
      if (!document.hidden) {
        window.clearTimeout(timer);
        tick.current();
        loop();
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [enabled]);

  // The sidebar counts follow what was just dealt with: a message read, or the page that was left.
  const first = useRef(true);
  useEffect(() => {
    if (first.current) first.current = false;
    else if (enabled) tick.current();
  }, [enabled, unread, location.pathname]);

  const unseen = useMemo(() => (feed ? feed.items.filter((n) => n.unread && (!seenAt || n.at > seenAt)).length : 0), [feed, seenAt]);

  // "(3) Messages · PSIPROD Admin" in the tab title while there is something new.
  useEffect(() => {
    const t = window.setTimeout(() => {
      const base = document.title.replace(/^\(\d+\+?\)\s+/, "");
      document.title = unseen > 0 ? `(${unseen > 9 ? "9+" : unseen}) ${base}` : base;
    }, 0);
    return () => window.clearTimeout(t);
  }, [unseen, location.pathname]);

  const markSeen = useCallback(() => {
    if (feed?.now) setSeenAt(feed.now);
  }, [feed, setSeenAt]);

  const enableDesktop = useCallback(async () => {
    if (typeof Notification === "undefined") return;
    let perm = Notification.permission;
    if (perm === "default") perm = await Notification.requestPermission();
    setDesktopState(perm);
    setPrefs({ ...prefsRef.current, desktop: perm === "granted" });
  }, [setPrefs]);

  const value = useMemo<Ctx>(
    () => ({ feed, unseen, markSeen, seenAt, prefs, setPrefs, desktopState, enableDesktop, refresh: () => tick.current(), clearToasts: () => setToasts([]) }),
    [feed, unseen, markSeen, seenAt, prefs, setPrefs, desktopState, enableDesktop],
  );

  return (
    <NotificationsCtx.Provider value={enabled ? value : null}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 top-3 z-[190] flex flex-col items-center gap-2 px-3 sm:inset-x-auto sm:end-5 sm:top-20 sm:items-end">
        <AnimatePresence>
          {toasts.map((n) => (
            <NotificationToast
              key={n.tid}
              n={n}
              onOpen={() => {
                dismiss(n.tid);
                navigate(n.to);
              }}
              onClose={() => dismiss(n.tid)}
            />
          ))}
        </AnimatePresence>
      </div>
    </NotificationsCtx.Provider>
  );
}

function NotificationToast({ n, onOpen, onClose }: { n: Toast; onOpen: () => void; onClose: () => void }) {
  const [hover, setHover] = useState(false);
  useEffect(() => {
    if (hover) return;
    const t = window.setTimeout(onClose, 9000);
    return () => window.clearTimeout(t);
  }, [hover, onClose]);
  const k = KIND[n.kind];
  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: -12, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, x: 24, transition: { duration: 0.18 } }}
      transition={{ type: "spring", stiffness: 420, damping: 32 }}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      className="pointer-events-auto relative w-full max-w-sm overflow-hidden rounded-2xl border border-fg/10 bg-surface text-fg shadow-2xl shadow-ink/15"
      role="alert"
      {...swipeAway(onClose)}
    >
      <button type="button" onClick={onOpen} className="flex w-full items-start gap-3 p-3.5 pe-10 text-start">
        <span className={cn("grid h-9 w-9 shrink-0 place-items-center rounded-xl", k.tone)}>
          <Icon name={k.icon} className="h-[18px] w-[18px]" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-fg/45">
            {trNode(k.label)}
            {n.urgent && <span className="rounded-full bg-brand px-1.5 py-px text-[10px] font-bold normal-case tracking-normal text-white">{tr("Réponse demandée")}</span>}
          </span>
          <span className="mt-0.5 block truncate text-sm font-semibold">{displayTitle(n)}</span>
          <span className="mt-0.5 line-clamp-2 block text-[13px] leading-snug text-fg/65" dir="auto">
            {n.text}
          </span>
        </span>
      </button>
      <button type="button" onClick={onClose} className="absolute end-2 top-2 grid h-7 w-7 place-items-center rounded-lg text-fg/40 hover:bg-fg/[0.06] hover:text-fg" aria-label={tr("Fermer")}>
        <Icon name="x" className="h-3.5 w-3.5" />
      </button>
    </motion.div>
  );
}

/* ------------------------------------------------------------------ bell */

export function NotificationBell({ compact = false }: { compact?: boolean }) {
  const ctx = useNotifications();
  const { can } = useAdmin();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [showPrefs, setShowPrefs] = useState(false);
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

  if (!ctx) return null;
  const { feed, unseen, markSeen, seenAt, prefs, setPrefs, desktopState, enableDesktop } = ctx;
  const items = feed?.items ?? [];

  const toggle = () => {
    if (!open) {
      ctx.refresh();
      // Unlock audio with this click so the next chime can play, then clear the badge.
      const a = audioContext();
      if (a && a.state === "suspended") void a.resume();
      markSeen();
      ctx.clearToasts();
      setShowPrefs(false);
    }
    setOpen((o) => !o);
  };

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={toggle}
        className={cn(
          "relative grid place-items-center text-fg/65 hover:text-fg",
          compact ? "h-10 w-10 rounded-lg hover:bg-fg/[0.06]" : "h-10 w-10 rounded-xl border border-fg/10 bg-surface",
        )}
        aria-label={unseen ? tr("Notifications ({n} nouvelles)", { n: unseen }) : tr("Notifications")}
        aria-expanded={open}
        title={tr("Notifications")}
      >
        <motion.span key={unseen} initial={unseen ? { rotate: -18 } : false} animate={{ rotate: [-18, 14, -8, 4, 0] }} transition={{ duration: 0.6 }} className="grid">
          <Icon name="bell" className="h-[18px] w-[18px]" />
        </motion.span>
        {unseen > 0 && (
          <span className={cn("absolute grid h-[18px] min-w-[18px] place-items-center rounded-full border-2 border-canvas bg-brand px-1 text-[10px] font-bold leading-none text-white", compact ? "end-0.5 top-0.5" : "-end-1 -top-1")}>
            {unseen > 9 ? "9+" : unseen}
          </span>
        )}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.15 }}
            className={cn(
              "z-50 overflow-hidden rounded-2xl border border-fg/10 bg-surface text-fg shadow-xl",
              compact ? "fixed inset-x-3 top-16" : "absolute end-0 top-full mt-2 w-[380px]",
            )}
          >
            <div className="flex items-center gap-2 border-b border-fg/[0.06] px-4 py-3">
              <p className="flex-1 text-sm font-semibold">{tr("Notifications")}</p>
              <button
                type="button"
                onClick={() => setPrefs({ ...prefs, sound: !prefs.sound })}
                className="grid h-8 w-8 place-items-center rounded-lg text-fg/55 hover:bg-fg/[0.06] hover:text-fg"
                title={prefs.sound ? tr("Couper le son") : tr("Activer le son")}
                aria-label={prefs.sound ? tr("Couper le son") : tr("Activer le son")}
                aria-pressed={prefs.sound}
              >
                <Icon name={prefs.sound ? "volume" : "volumeOff"} className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setShowPrefs((s) => !s)}
                className={cn("grid h-8 w-8 place-items-center rounded-lg hover:bg-fg/[0.06] hover:text-fg", showPrefs ? "bg-fg/[0.06] text-fg" : "text-fg/55")}
                title={tr("Préférences")}
                aria-label={tr("Préférences de notification")}
                aria-expanded={showPrefs}
              >
                <Icon name="settings" className="h-4 w-4" />
              </button>
            </div>

            {showPrefs ? (
              <div className="space-y-1 p-2">
                <PrefRow
                  title={tr("Son d'alerte")}
                  text={tr("Un carillon à chaque nouveau message, chat ou candidature.")}
                  on={prefs.sound}
                  onChange={(v) => {
                    setPrefs({ ...prefs, sound: v });
                    if (v) playChime("message");
                  }}
                  extra={
                    <button type="button" onClick={() => playChime("chat")} className="mt-1 text-xs font-semibold text-brand">
                      {tr("Tester le son")}
                    </button>
                  }
                />
                <PrefRow
                  title={tr("Notifications du navigateur")}
                  text={
                    desktopState === "unsupported"
                      ? tr("Ce navigateur ne les prend pas en charge.")
                      : desktopState === "denied"
                        ? tr("Bloquées par le navigateur : autorisez-les dans les réglages du site.")
                        : tr("Affichées même quand l'onglet de l'admin est en arrière-plan.")
                  }
                  on={prefs.desktop && desktopState === "granted"}
                  disabled={desktopState === "unsupported" || desktopState === "denied"}
                  onChange={(v) => (v ? void enableDesktop() : setPrefs({ ...prefs, desktop: false }))}
                />
                <PrefRow
                  title={tr("Live chat : seulement si une réponse est demandée")}
                  text={tr("Sinon, chaque message de visiteur sonne, même ceux auxquels l'assistant FAQ a répondu.")}
                  on={prefs.chat === "urgent"}
                  onChange={(v) => setPrefs({ ...prefs, chat: v ? "urgent" : "all" })}
                />
              </div>
            ) : items.length === 0 ? (
              <div className="grid place-items-center px-6 py-10 text-center">
                <span className="grid h-11 w-11 place-items-center rounded-full bg-fg/[0.05] text-fg/40">
                  <Icon name="bell" className="h-5 w-5" />
                </span>
                <p className="mt-3 text-sm font-medium">{feed ? tr("Rien de nouveau") : tr("Chargement…")}</p>
                <p className="mt-1 text-xs text-fg/45">{tr("Les messages, chats et candidatures des 14 derniers jours apparaissent ici.")}</p>
              </div>
            ) : (
              <ul className="max-h-[min(70vh,460px)] divide-y divide-fg/[0.05] overflow-y-auto">
                {items.map((n) => {
                  const k = KIND[n.kind];
                  const fresh = n.unread && seenAt && n.at > seenAt;
                  return (
                    <li key={n.key}>
                      <button
                        type="button"
                        onClick={() => {
                          setOpen(false);
                          navigate(n.to);
                        }}
                        className={cn("flex w-full items-start gap-3 px-4 py-3 text-start hover:bg-fg/[0.04]", fresh && "bg-brand/[0.04]")}
                      >
                        <span className={cn("mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg", k.tone)}>
                          <Icon name={k.icon} className="h-4 w-4" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-baseline gap-2">
                            <span className={cn("min-w-0 flex-1 truncate text-sm", n.unread ? "font-semibold" : "font-medium text-fg/75")}>
                              {displayTitle(n)}
                            </span>
                            <span className="shrink-0 text-[11px] text-fg/40">{timeAgo(n.at, feed?.now)}</span>
                          </span>
                          <span className="mt-0.5 line-clamp-2 block text-xs leading-snug text-fg/55" dir="auto">
                            {n.text}
                          </span>
                          <span className="mt-1 flex items-center gap-1.5 text-[11px] text-fg/40">
                            {trNode(k.label)}
                            {n.urgent && <span className="font-semibold text-brand">{tr("· réponse demandée")}</span>}
                          </span>
                        </span>
                        {n.unread && <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-brand" aria-label={tr("Non lu")} />}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}

            {!showPrefs && feed && (
              <div className="grid grid-cols-2 gap-px border-t border-fg/[0.06] bg-fg/[0.06] text-center text-[11px]">
                {can("inbox") && <Counter label={tr("Messages non lus")} value={feed.counts.messages ?? 0} />}
                {can("inbox") && <Counter label={tr("Chats à répondre")} value={feed.counts.chat ?? 0} />}
                {can("careers") && <Counter label={tr("Candidatures")} value={feed.counts.applications ?? 0} />}
                {can("orders") && <Counter label={tr("Réservations")} value={feed.counts.orders ?? 0} />}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function Counter({ label, value }: { label: string; value: number }) {
  return (
    <div className="bg-surface px-2 py-2.5">
      <p className={cn("text-base font-semibold tabular-nums", value ? "text-fg" : "text-fg/35")}>{value}</p>
      <p className="text-fg/45">{label}</p>
    </div>
  );
}

function PrefRow({ title, text, on, onChange, disabled, extra }: { title: string; text: string; on: boolean; onChange: (v: boolean) => void; disabled?: boolean; extra?: ReactNode }) {
  return (
    <div className="flex items-start gap-3 rounded-xl px-3 py-2.5 hover:bg-fg/[0.03]">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium">{title}</p>
        <p className="mt-0.5 text-xs leading-snug text-fg/50">{text}</p>
        {extra}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label={title}
        disabled={disabled}
        onClick={() => onChange(!on)}
        className={cn("relative mt-0.5 h-6 w-10 shrink-0 rounded-full transition-colors disabled:opacity-40", on ? "bg-brand" : "bg-fg/15")}
      >
        <span className={cn("absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-[inset-inline-start]", on ? "start-[18px]" : "start-0.5")} />
      </button>
    </div>
  );
}

/** Refresh a page's data quietly when new items of these kinds arrive. */
export function useOnNotification(kinds: NotificationKind[], fn: () => void) {
  const ref = useRef(fn);
  ref.current = fn;
  const key = kinds.join(",");
  useEffect(() => {
    const wanted = key.split(",");
    const h = (e: Event) => {
      const d = (e as CustomEvent<NotifyEventDetail>).detail;
      if (d?.kinds?.some((k) => wanted.includes(k))) ref.current();
    };
    window.addEventListener(NOTIFY_EVENT, h);
    return () => window.removeEventListener(NOTIFY_EVENT, h);
  }, [key]);
}
