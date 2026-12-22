import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { ApiError, api } from "../lib/api";
import { cn } from "../lib/utils";
import { LogoMark } from "../components/Logo";
import { HtmlBody } from "./MessageBody";
import { I } from "../suite/icons";
import { formatFull, formatTime } from "./format";
import type { EmailFull, EmailRow, MailFolder, WebmailUser } from "./types";

const THEME_KEY = "psi_webmail_theme";

function useWebmailTheme() {
  const [dark, setDark] = useState(() => {
    try {
      const v = localStorage.getItem(THEME_KEY);
      if (v === "dark") return true;
      if (v === "light") return false;
    } catch {}
    return window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? false;
  });
  useEffect(() => {
    document.documentElement.classList.toggle("admin-dark", dark);
  }, [dark]);
  const toggle = () =>
    setDark((d) => {
      const next = !d;
      try {
        localStorage.setItem(THEME_KEY, next ? "dark" : "light");
      } catch {}
      return next;
    });
  return { dark, toggle };
}

export default function WebmailApp() {
  const { dark, toggle } = useWebmailTheme();
  const [user, setUser] = useState<WebmailUser | null | undefined>(undefined);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    const html = document.documentElement;
    html.classList.add("webmail-mode");
    html.lang = "en";
    html.dir = "ltr";
    return () => html.classList.remove("webmail-mode");
  }, []);

  useEffect(() => {
    let alive = true;
    api<{ user: WebmailUser }>("mail/me")
      .then((r) => alive && setUser(r.user))
      .catch(() => alive && setUser(null));
    return () => {
      alive = false;
    };
  }, []);

  if (user === undefined) {
    return (
      <div className="grid min-h-dvh place-items-center bg-canvas text-fg">
        <div className="flex flex-col items-center gap-3">
          <LogoMark className="h-12 w-12 animate-pulse" />
          <span className="text-sm text-fg/45">Loading your mailbox…</span>
        </div>
      </div>
    );
  }

  if (user === null) {
    return (
      <Login
        notice={notice}
        dark={dark}
        onToggleTheme={toggle}
        onLogin={(u) => {
          setNotice(null);
          setUser(u);
        }}
      />
    );
  }

  return (
    <Mailbox
      user={user}
      dark={dark}
      onToggleTheme={toggle}
      onExpired={() => {
        setNotice("Your session has ended. Please sign in again.");
        setUser(null);
      }}
      onLogout={async () => {
        try {
          await api("mail/logout", { method: "POST" });
        } catch {}
        setUser(null);
      }}
    />
  );
}

const AVATAR_COLORS = ["bg-brand", "bg-[#257de0]", "bg-[#0f9d8a]", "bg-[#d97706]", "bg-[#4a2c6b]", "bg-[#233c84]"];

function Avatar({ email, className }: { email: string; className?: string }) {
  const key = (email || "?").trim().toLowerCase();
  const ch = (key[0] || "?").toUpperCase();
  const idx = [...key].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % AVATAR_COLORS.length;
  return (
    <span className={cn("grid shrink-0 place-items-center rounded-full font-semibold text-white", AVATAR_COLORS[idx], className)} aria-hidden="true">
      {ch}
    </span>
  );
}

function firstAddress(list: string) {
  return (list || "").split(",")[0]?.trim() || "";
}

function formatBytes(n: number) {
  if (!Number.isFinite(n) || n <= 0) return "";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

const fieldCls =
  "h-11 w-full rounded-lg border border-fg/[0.12] bg-canvas/60 px-3.5 text-sm text-fg outline-none transition-[border-color,box-shadow] placeholder:text-fg/30 focus:border-brand focus:bg-surface focus:shadow-[0_0_0_3px_rgba(237,33,35,0.12)]";

function Login({
  notice,
  dark,
  onToggleTheme,
  onLogin,
}: {
  notice?: string | null;
  dark: boolean;
  onToggleTheme: () => void;
  onLogin: (u: WebmailUser) => void;
}) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || !email.trim() || !password) return;
    setBusy(true);
    setError("");
    try {
      const r = await api<{ user: WebmailUser }>("mail/login", {
        method: "POST",
        json: { email: email.trim(), password },
      });
      onLogin(r.user);
    } catch (err) {
      if (err instanceof ApiError) {
        const code = String(err.data?.error || "");
        if (code === "invalid_credentials") setError("Incorrect email address or password.");
        else if (code === "too_many_attempts") setError("Too many attempts. Please wait a few minutes and try again.");
        else setError("Sign-in failed. Please try again.");
      } else {
        setError("Network error. Check your connection and try again.");
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="relative flex min-h-dvh flex-col items-center justify-center bg-canvas px-4 py-10 text-fg">
      <button
        type="button"
        onClick={onToggleTheme}
        aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
        className="absolute end-4 top-4 grid h-9 w-9 place-items-center rounded-lg text-fg/50 transition-colors hover:bg-fg/[0.05] hover:text-fg"
      >
        <I n={dark ? "sun" : "moon"} className="h-4 w-4" />
      </button>

      <div className="w-full max-w-sm">
        <div className="mb-6 flex flex-col items-center gap-3 text-center">
          <LogoMark className="h-12 w-12" />
          <div>
            <h1 className="text-xl font-semibold tracking-tight">PSIPROD Mail</h1>
            <p className="mt-1 text-sm text-fg/50">Sign in with your @psiprod.com address</p>
          </div>
        </div>

        <form
          onSubmit={submit}
          className="space-y-4 rounded-2xl border border-fg/[0.08] bg-surface p-6 shadow-[0_20px_60px_-24px_rgba(0,0,0,0.35)]"
          noValidate
        >
          {notice && (
            <p className="rounded-lg bg-brand/[0.08] px-3 py-2 text-sm text-brand-600" role="status">
              {notice}
            </p>
          )}

          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-fg/60">Email address</span>
            <input
              type="email"
              autoComplete="username"
              autoFocus
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@psiprod.com"
              className={fieldCls}
              dir="ltr"
            />
          </label>

          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-fg/60">Password</span>
            <div className="relative">
              <input
                type={show ? "text" : "password"}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Your password"
                className={cn(fieldCls, "pe-11")}
                dir="ltr"
              />
              <button
                type="button"
                onClick={() => setShow((s) => !s)}
                aria-label={show ? "Hide password" : "Show password"}
                className="absolute end-2 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-md text-fg/40 hover:text-fg"
              >
                <I n={show ? "eyeOff" : "eye"} className="h-4 w-4" />
              </button>
            </div>
          </label>

          {error && (
            <p className="flex items-start gap-2 rounded-lg bg-brand/[0.08] px-3 py-2 text-sm text-brand-600" role="alert">
              <I n="alert" className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </p>
          )}

          <button
            type="submit"
            disabled={busy || !email.trim() || !password}
            className="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-brand text-sm font-semibold text-white transition-colors hover:bg-brand-600 disabled:opacity-50"
          >
            {busy ? "Signing in…" : "Sign in"}
          </button>
        </form>

        <p className="mt-5 text-center text-xs text-fg/40">
          Access is managed by the PSIPROD team. Forgot your password? Contact an administrator.
        </p>
      </div>
    </div>
  );
}

const EMAIL_RE = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[a-z0-9-]{2,}$/i;
const splitList = (s: string) =>
  s
    .split(/[,;]/)
    .map((x) => x.trim())
    .filter(Boolean);

function Compose({
  prefill,
  onClose,
  onSent,
}: {
  prefill: { to: string; subject: string; inReplyTo?: string };
  onClose: () => void;
  onSent: () => void;
}) {
  const [to, setTo] = useState(prefill.to);
  const [cc, setCc] = useState("");
  const [subject, setSubject] = useState(prefill.subject);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onClose]);

  const recipients = splitList(to);
  const copies = splitList(cc);
  const valid =
    recipients.length > 0 &&
    recipients.length <= 5 &&
    recipients.every((r) => EMAIL_RE.test(r)) &&
    copies.length <= 5 &&
    copies.every((r) => EMAIL_RE.test(r)) &&
    subject.trim().length > 0 &&
    text.trim().length > 0;

  const send = async () => {
    if (!valid || busy) return;
    setBusy(true);
    setError("");
    try {
      await api("mail/send", {
        method: "POST",
        json: {
          to: recipients.join(", "),
          ...(copies.length ? { cc: copies.join(", ") } : {}),
          subject: subject.trim(),
          text,
          ...(prefill.inReplyTo ? { in_reply_to: prefill.inReplyTo } : {}),
        },
      });
      onSent();
    } catch (e) {
      if (e instanceof ApiError) {
        const code = String(e.data?.error || "");
        if (code === "validation") setError("Please check the recipient addresses, the subject and the message.");
        else if (code === "mail_not_configured") setError("Sending is not configured yet. Ask an administrator to set RESEND_API_KEY.");
        else if (code === "too_many_requests") setError("You have sent many messages recently. Please try again later.");
        else if (code === "send_failed") setError(String((e.data as { message?: string })?.message || "The mail service refused the message."));
        else setError("Could not send the message. Please try again.");
      } else {
        setError("Network error. Check your connection and try again.");
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-label="New message">
      <div className="absolute inset-0 bg-black/45 backdrop-blur-[2px]" onClick={() => !busy && onClose()} />
      <div className="relative flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-2xl bg-surface text-fg shadow-2xl sm:max-w-2xl sm:rounded-2xl">
        <header className="flex items-center justify-between border-b border-fg/[0.07] px-5 py-3.5">
          <h2 className="text-sm font-semibold">New message</h2>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label="Close"
            className="grid h-8 w-8 place-items-center rounded-lg text-fg/50 hover:bg-fg/[0.05] hover:text-fg"
          >
            <I n="x" className="h-4 w-4" />
          </button>
        </header>

        <div className="flex items-center gap-2 border-b border-fg/[0.06] px-5">
          <label htmlFor="wm-to" className="w-16 shrink-0 text-xs text-fg/45">
            To
          </label>
          <input
            id="wm-to"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            placeholder="name@example.com"
            autoFocus
            className="h-11 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-fg/30"
            dir="ltr"
          />
        </div>

        <div className="flex items-center gap-2 border-b border-fg/[0.06] px-5">
          <label htmlFor="wm-cc" className="w-16 shrink-0 text-xs text-fg/45">
            Cc
          </label>
          <input
            id="wm-cc"
            value={cc}
            onChange={(e) => setCc(e.target.value)}
            placeholder="Optional"
            className="h-11 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-fg/30"
            dir="ltr"
          />
        </div>

        <div className="flex items-center gap-2 border-b border-fg/[0.06] px-5">
          <label htmlFor="wm-subject" className="w-16 shrink-0 text-xs text-fg/45">
            Subject
          </label>
          <input
            id="wm-subject"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="Subject"
            className="h-11 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-fg/30"
          />
        </div>

        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Write your message…"
          className="min-h-[220px] flex-1 resize-none bg-transparent px-5 py-4 text-sm leading-relaxed outline-none placeholder:text-fg/30"
        />

        {error && (
          <p className="mx-5 mb-3 flex items-start gap-2 rounded-lg bg-brand/[0.08] px-3 py-2 text-sm text-brand-600" role="alert">
            <I n="alert" className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </p>
        )}

        <footer className="flex items-center justify-between gap-3 border-t border-fg/[0.07] px-5 py-3.5">
          <span className="hidden text-xs text-fg/40 sm:block">Sent from your @psiprod.com address</span>
          <div className="ms-auto flex gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={busy}
              className="h-9 rounded-lg px-3.5 text-sm text-fg/70 hover:bg-fg/[0.05]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void send()}
              disabled={!valid || busy}
              className="inline-flex h-9 items-center gap-2 rounded-lg bg-brand px-4 text-sm font-semibold text-white transition-colors hover:bg-brand-600 disabled:opacity-50"
            >
              {busy ? "Sending…" : "Send"}
              <I n="send" className="h-4 w-4" />
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}

function Spinner() {
  return <span className="h-6 w-6 animate-spin rounded-full border-2 border-fg/15 border-t-brand" role="status" aria-label="Loading" />;
}

const FOLDER_TABS: { id: MailFolder; label: string; icon: string }[] = [
  { id: "inbox", label: "Inbox", icon: "inbox" },
  { id: "starred", label: "Starred", icon: "star" },
  { id: "sent", label: "Sent", icon: "send" },
  { id: "drafts", label: "Drafts", icon: "file" },
  { id: "archive", label: "Archive", icon: "archive" },
  { id: "scheduled", label: "Scheduled", icon: "clock" },
  { id: "spam", label: "Spam", icon: "shield" },
  { id: "trash", label: "Trash", icon: "trash" },
];

const EMPTY_COPY: Record<MailFolder, { title: string; hint: string }> = {
  inbox: { title: "Your inbox is empty", hint: "Messages sent to your address will appear here." },
  starred: { title: "No starred messages", hint: "Click the star on a message to find it here." },
  sent: { title: "No sent messages yet", hint: "Messages you send will be saved here." },
  drafts: { title: "No drafts", hint: "Messages you save as drafts will appear here." },
  archive: { title: "Archive is empty", hint: "Archived messages will appear here." },
  scheduled: { title: "No scheduled messages", hint: "Messages scheduled to send later will appear here." },
  spam: { title: "No spam", hint: "Spam messages will appear here." },
  trash: { title: "Trash is empty", hint: "Deleted messages will appear here." },
};

function Mailbox({
  user,
  dark,
  onToggleTheme,
  onLogout,
  onExpired,
}: {
  user: WebmailUser;
  dark: boolean;
  onToggleTheme: () => void;
  onLogout: () => Promise<void>;
  onExpired: () => void;
}) {
  const [folder, setFolder] = useState<MailFolder>("inbox");
  const [list, setList] = useState<EmailRow[] | null>(null);
  const [unread, setUnread] = useState(0);
  const [listError, setListError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [selected, setSelected] = useState<EmailFull | null>(null);
  const [loadingEmail, setLoadingEmail] = useState(false);
  const [q, setQ] = useState("");
  const [searchQ, setSearchQ] = useState("");
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [compose, setCompose] = useState<{ key: number; to: string; subject: string; inReplyTo?: string; scheduledFor?: string } | null>(null);
  const [toast, setToast] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [signaturesOpen, setSignaturesOpen] = useState(false);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [signatures, setSignatures] = useState<Signature[] | null>(null);
  const [events, setEvents] = useState<CalendarEvent[] | null>(null);
  const [notificationsEnabled, setNotificationsEnabled] = useState(false);
  const composeSeq = useRef(0);
  const openSeq = useRef(0);
  const toastTimer = useRef<number | null>(null);
  const lastUnread = useRef(0);

  const showToast = useCallback((tone: "ok" | "err", text: string) => {
    setToast({ tone, text });
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 3500);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimer.current) window.clearTimeout(toastTimer.current);
    };
  }, []);

  const call = useCallback(
    async <T,>(path: string, opts?: { method?: string; json?: unknown }): Promise<T> => {
      try {
        return await api<T>(path, opts);
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) onExpired();
        throw e;
      }
    },
    [onExpired],
  );

  const loadList = useCallback(
    async (f: MailFolder, term: string, quiet = false) => {
      if (!quiet) setListError(null);
      try {
        const qs = new URLSearchParams({ folder: f });
        if (term) qs.set("q", term);
        const r = await call<{ messages: EmailRow[]; unread: number }>(`mail/messages?${qs.toString()}`);
        setList(r.messages);
        setUnread(r.unread);
      } catch (e) {
        if (!(e instanceof ApiError && e.status === 401) && !quiet) {
          setListError("Could not load your messages. Please try again.");
        }
      }
    },
    [call],
  );

  useEffect(() => {
    const t = window.setTimeout(() => setSearchQ(q.trim()), 300);
    return () => window.clearTimeout(t);
  }, [q]);

  useEffect(() => {
    openSeq.current += 1;
    setSelectedId(null);
    setSelected(null);
    setConfirmDelete(false);
    setLoadingEmail(false);
    setList(null);
    setQ("");
    setSearchQ("");
  }, [folder]);

  useEffect(() => {
    void loadList(folder, searchQ, searchQ !== "");
  }, [folder, searchQ, loadList]);

  useEffect(() => {
    const tick = () => {
      if (document.visibilityState === "visible") void loadList(folder, searchQ, true);
    };
    const t = window.setInterval(tick, 45000);
    window.addEventListener("focus", tick);
    return () => {
      window.clearInterval(t);
      window.removeEventListener("focus", tick);
    };
  }, [folder, searchQ, loadList]);

  useEffect(() => {
    void call<{ settings: Settings }>("mail/settings").then((r) => setSettings(r.settings)).catch(() => {});
  }, [call]);

  useEffect(() => {
    if (signaturesOpen) {
      void call<{ signatures: Signature[] }>("mail/signatures").then((r) => setSignatures(r.signatures)).catch(() => {});
    }
  }, [signaturesOpen, call]);

  useEffect(() => {
    if (calendarOpen) {
      void call<{ events: CalendarEvent[] }>("mail/calendar").then((r) => setEvents(r.events)).catch(() => {});
    }
  }, [calendarOpen, call]);

  useEffect(() => {
    if (notificationsEnabled && "Notification" in window) {
      const poll = async () => {
        try {
          const r = await call<{ messages: EmailRow[]; unread: number }>("mail/messages?folder=inbox");
          const newCount = r.unread;
          if (newCount > lastUnread.current && lastUnread.current > 0) {
            new Notification("PSIPROD Mail", { body: `You have ${newCount} unread message${newCount > 1 ? "s" : ""}`, icon: "/favicon.ico" });
          }
          lastUnread.current = newCount;
        } catch {}
      };
      void poll();
      const t = window.setInterval(poll, 60000);
      return () => window.clearInterval(t);
    }
  }, [notificationsEnabled, call]);

  const refresh = async () => {
    setRefreshing(true);
    await loadList(folder, searchQ, true);
    setRefreshing(false);
  };

  const openEmail = useCallback(
    async (row: EmailRow) => {
      const seq = ++openSeq.current;
      setSelectedId(row.id);
      setSelected(null);
      setConfirmDelete(false);
      setLoadingEmail(true);
      try {
        const r = await call<{ email: EmailFull }>(`mail/messages/${row.id}`);
        if (seq !== openSeq.current) return;
        setSelected(r.email);
        if (row.direction === "inbound" && !r.email.is_read) {
          setList((l) => (l ? l.map((x) => (x.id === row.id ? { ...x, is_read: true } : x)) : l));
          setUnread((u) => Math.max(0, u - 1));
          void call(`mail/messages/${row.id}`, { method: "PATCH", json: { is_read: true } }).catch(() => {});
        }
      } catch (e) {
        if (seq !== openSeq.current) return;
        if (!(e instanceof ApiError && e.status === 401)) {
          setListError("Could not open this message.");
          setSelectedId(null);
        }
      } finally {
        if (seq === openSeq.current) setLoadingEmail(false);
      }
    },
    [call],
  );

  const closeEmail = () => {
    openSeq.current += 1;
    setSelectedId(null);
    setSelected(null);
    setConfirmDelete(false);
    setLoadingEmail(false);
  };

  const toggleStar = async (row: { id: number; is_starred: boolean }) => {
    const next = !row.is_starred;
    setList((l) => (l ? l.map((x) => (x.id === row.id ? { ...x, is_starred: next } : x)) : l));
    setSelected((s) => (s && s.id === row.id ? { ...s, is_starred: next } : s));
    try {
      await call(`mail/messages/${row.id}`, { method: "PATCH", json: { is_starred: next } });
      if (folder === "starred" && !next) setList((l) => (l ? l.filter((x) => x.id !== row.id) : l));
    } catch (e) {
      setList((l) => (l ? l.map((x) => (x.id === row.id ? { ...x, is_starred: !next } : x)) : l));
      setSelected((s) => (s && s.id === row.id ? { ...s, is_starred: !next } : s));
      if (!(e instanceof ApiError && e.status === 401)) showToast("err", "Could not update this message.");
    }
  };

  const markUnread = async () => {
    if (!selected) return;
    const id = selected.id;
    try {
      await call(`mail/messages/${id}`, { method: "PATCH", json: { is_read: false } });
      setList((l) => (l ? l.map((x) => (x.id === id ? { ...x, is_read: false } : x)) : l));
      if (selected.direction === "inbound") setUnread((u) => u + 1);
      closeEmail();
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 401)) showToast("err", "Could not update this message.");
    }
  };

  const trashSelected = async () => {
    if (!selected) return;
    const id = selected.id;
    try {
      await call(`mail/messages/${id}`, { method: "PATCH", json: { is_deleted: true } });
      setList((l) => (l ? l.filter((x) => x.id !== id) : l));
      closeEmail();
      showToast("ok", "Message moved to trash");
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 401)) showToast("err", "Could not move this message to trash.");
    }
  };

  const deleteForever = async () => {
    if (!selected) return;
    const id = selected.id;
    try {
      await call(`mail/messages/${id}`, { method: "DELETE" });
      setList((l) => (l ? l.filter((x) => x.id !== id) : l));
      closeEmail();
      showToast("ok", "Message deleted");
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 401)) showToast("err", "Could not delete this message.");
    }
  };

  const restoreSelected = async () => {
    if (!selected) return;
    const id = selected.id;
    try {
      await call(`mail/messages/${id}`, {
        method: "PATCH",
        json: { folder: selected.direction === "outbound" ? "sent" : "inbox" },
      });
      setList((l) => (l ? l.filter((x) => x.id !== id) : l));
      closeEmail();
      showToast("ok", "Message restored");
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 401)) showToast("err", "Could not restore this message.");
    }
  };

  const openCompose = (prefill?: { to?: string; subject?: string; inReplyTo?: string }) => {
    composeSeq.current += 1;
    setCompose({ key: composeSeq.current, to: prefill?.to ?? "", subject: prefill?.subject ?? "", inReplyTo: prefill?.inReplyTo });
  };

  const reply = () => {
    if (!selected) return;
    const s = selected.subject || "";
    openCompose({
      to: selected.from_address,
      subject: /^re\s*:/i.test(s) ? s : `Re: ${s}`,
      inReplyTo: selected.message_id || undefined,
    });
  };

  const onSent = () => {
    setCompose(null);
    showToast("ok", "Message sent");
    if (folder === "sent") void loadList("sent", searchQ, true);
  };

  const visible = useMemo(() => {
    const items = list ?? [];
    return unreadOnly ? items.filter((m) => !m.is_read) : items;
  }, [list, unreadOnly]);

  const inTrash = folder === "trash";

  return (
    <div className="flex h-dvh overflow-hidden bg-canvas text-fg">
      <aside className="hidden w-64 shrink-0 flex-col border-e border-fg/[0.07] bg-surface md:flex">
        <div className="flex items-center gap-2.5 px-5 pb-2 pt-5">
          <LogoMark className="h-8 w-8" />
          <div className="leading-tight">
            <p className="text-sm font-semibold tracking-tight">PSIPROD</p>
            <p className="text-[11px] uppercase tracking-[0.18em] text-fg/40">Mail</p>
          </div>
        </div>

        <div className="px-4 pt-4">
          <button
            type="button"
            onClick={() => openCompose()}
            className="flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-brand text-sm font-semibold text-white shadow-sm transition-colors hover:bg-brand-600"
          >
            <I n="pencil" className="h-4 w-4" />
            Compose
          </button>
        </div>

        <nav className="mt-4 flex-1 space-y-0.5 px-3" aria-label="Folders">
          {FOLDER_TABS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFolder(f.id)}
              aria-current={folder === f.id ? "page" : undefined}
              className={cn(
                "flex h-10 w-full items-center gap-2.5 rounded-lg px-3 text-sm transition-colors",
                folder === f.id ? "bg-brand/[0.08] font-semibold text-brand-600" : "text-fg/70 hover:bg-fg/[0.05] hover:text-fg",
              )}
            >
              <I n={f.icon} className="h-[18px] w-[18px]" />
              <span className="flex-1 text-start">{f.label}</span>
              {f.id === "inbox" && unread > 0 && (
                <span className="grid h-5 min-w-5 place-items-center rounded-full bg-brand px-1.5 text-[11px] font-semibold text-white">
                  {unread > 99 ? "99+" : unread}
                </span>
              )}
            </button>
          ))}
        </nav>

        <div className="border-t border-fg/[0.07] p-3">
          <div className="flex items-center gap-2.5 rounded-lg px-2 py-2">
            <Avatar email={user.email} className="h-8 w-8 text-xs" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{user.display_name || user.email}</p>
              <p className="truncate text-xs text-fg/45">{user.email}</p>
            </div>
            <button
              type="button"
              onClick={onToggleTheme}
              title={dark ? "Light mode" : "Dark mode"}
              aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
              className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-fg/50 hover:bg-fg/[0.05] hover:text-fg"
            >
              <I n={dark ? "sun" : "moon"} className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => void onLogout()}
              title="Sign out"
              aria-label="Sign out"
              className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-fg/50 hover:bg-fg/[0.05] hover:text-brand"
            >
              <I n="logout" className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center gap-1 border-b border-fg/[0.07] bg-surface px-2 md:hidden">
          <LogoMark className="h-7 w-7 shrink-0" />
          <div className="flex min-w-0 flex-1 items-center gap-0.5 ps-1">
            {FOLDER_TABS.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFolder(f.id)}
                aria-label={f.label}
                aria-current={folder === f.id ? "page" : undefined}
                className={cn(
                  "relative grid h-9 w-9 place-items-center rounded-lg transition-colors",
                  folder === f.id ? "bg-fg/[0.07] text-fg" : "text-fg/55",
                )}
              >
                <I n={f.icon} className="h-[18px] w-[18px]" />
                {f.id === "inbox" && unread > 0 && (
                  <span className="absolute end-1 top-1 h-2 w-2 rounded-full bg-brand" aria-hidden="true" />
                )}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => openCompose()}
            aria-label="Compose"
            className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-brand text-white"
          >
            <I n="pencil" className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
            className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-fg/55"
          >
            <I n={dark ? "sun" : "moon"} className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => void onLogout()}
            aria-label="Sign out"
            className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-fg/55"
          >
            <I n="logout" className="h-4 w-4" />
          </button>
        </header>

        <div className="flex min-h-0 flex-1">
          <section
            className={cn(
              "min-w-0 flex-col border-e border-fg/[0.07] bg-surface md:flex md:w-[380px] md:shrink-0",
              selectedId !== null ? "hidden" : "flex flex-1",
            )}
            aria-label="Messages"
          >
            <div className="flex h-14 shrink-0 items-center justify-between gap-2 px-4">
              <h1 className="text-base font-semibold">{FOLDER_TABS.find((f) => f.id === folder)?.label ?? "Inbox"}</h1>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setUnreadOnly((u) => !u)}
                  aria-pressed={unreadOnly}
                  title="Show unread only"
                  className={cn(
                    "h-8 rounded-lg px-2.5 text-xs font-medium transition-colors",
                    unreadOnly ? "bg-brand/[0.1] text-brand-600" : "text-fg/50 hover:bg-fg/[0.05] hover:text-fg",
                  )}
                >
                  Unread
                </button>
                <button
                  type="button"
                  onClick={() => void refresh()}
                  aria-label="Refresh"
                  title="Refresh"
                  className="grid h-8 w-8 place-items-center rounded-lg text-fg/50 hover:bg-fg/[0.05] hover:text-fg"
                >
                  <I n="refresh" className={cn("h-4 w-4", refreshing && "animate-spin")} />
                </button>
              </div>
            </div>

            <div className="px-4 pb-3">
              <div className="relative">
                <I n="search" className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-fg/35" />
                <input
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="Search…"
                  aria-label="Search messages"
                  className="h-9 w-full rounded-lg border border-fg/[0.1] bg-canvas/60 ps-9 pe-8 text-sm outline-none placeholder:text-fg/35 focus:border-brand focus:bg-surface"
                />
                {q && (
                  <button
                    type="button"
                    onClick={() => setQ("")}
                    aria-label="Clear search"
                    className="absolute end-2 top-1/2 grid h-6 w-6 -translate-y-1/2 place-items-center rounded text-fg/40 hover:text-fg"
                  >
                    <I n="x" className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto">
              {list === null ? (
                <div className="flex justify-center py-10">
                  <Spinner />
                </div>
              ) : listError ? (
                <div className="px-5 py-8 text-center text-sm text-fg/55">
                  <p>{listError}</p>
                  <button
                    type="button"
                    onClick={() => void loadList(folder, searchQ)}
                    className="mt-3 text-sm font-medium text-brand-600 hover:underline"
                  >
                    Try again
                  </button>
                </div>
              ) : visible.length === 0 ? (
                <div className="px-5 py-10 text-center">
                  <div className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-fg/[0.05] text-fg/40">
                    <I n={FOLDER_TABS.find((f) => f.id === folder)?.icon ?? "inbox"} className="h-5 w-5" />
                  </div>
                  <p className="mt-3 text-sm font-medium">
                    {searchQ || unreadOnly ? "No messages match your filter" : EMPTY_COPY[folder].title}
                  </p>
                  <p className="mt-1 text-xs text-fg/45">
                    {searchQ || unreadOnly
                      ? "Try a different word or turn off the filter."
                      : folder === "inbox"
                        ? `Messages sent to ${user.email} will appear here.`
                        : EMPTY_COPY[folder].hint}
                  </p>
                </div>
              ) : (
                <ul>
                  {visible.map((m) => (
                    <li key={m.id} className="relative">
                      <button
                        type="button"
                        onClick={() => void openEmail(m)}
                        className={cn(
                          "flex w-full gap-3 border-b border-fg/[0.05] px-4 py-3 pe-10 text-start transition-colors hover:bg-fg/[0.03]",
                          selectedId === m.id && "bg-fg/[0.05]",
                          !m.is_read && selectedId !== m.id && "bg-brand/[0.035]",
                        )}
                      >
                        <Avatar
                          email={m.direction === "inbound" ? m.from_address : firstAddress(m.to_addresses)}
                          className="mt-0.5 h-9 w-9 text-xs"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-baseline justify-between gap-2">
                            <p className={cn("truncate text-sm", !m.is_read ? "font-semibold text-fg" : "text-fg/80")}>
                              {m.direction === "inbound" ? m.from_address || "Unknown sender" : `To: ${m.to_addresses}`}
                            </p>
                            <span className="shrink-0 text-[11px] text-fg/40">{formatTime(m.created_at)}</span>
                          </div>
                          <p className={cn("mt-0.5 truncate text-[13px]", !m.is_read ? "font-medium text-fg/90" : "text-fg/65")}>
                            {m.subject || "(no subject)"}
                          </p>
                          <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-fg/45">{m.preview || " "}</p>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => void toggleStar(m)}
                        aria-label={m.is_starred ? "Remove star" : "Star message"}
                        aria-pressed={m.is_starred}
                        className={cn(
                          "absolute end-2 top-2.5 grid h-7 w-7 place-items-center rounded-md transition-colors hover:bg-fg/[0.06]",
                          m.is_starred ? "text-amber-500" : "text-fg/25 hover:text-fg/60",
                        )}
                      >
                        <I n="star" className="h-4 w-4" fill={m.is_starred ? "currentColor" : "none"} />
                      </button>
                      {!m.is_read && <span className="pointer-events-none absolute end-3.5 bottom-3.5 h-2 w-2 rounded-full bg-brand" aria-label="Unread" />}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>

          <section
            className={cn("min-w-0 flex-1 flex-col bg-canvas md:flex", selectedId !== null ? "flex" : "hidden")}
            aria-label="Message"
          >
            {selectedId === null ? (
              <div className="flex flex-1 items-center justify-center p-8 text-center">
                <div>
                  <div className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-fg/[0.05] text-fg/35">
                    <I n="mail" className="h-6 w-6" />
                  </div>
                  <p className="mt-4 text-sm font-medium text-fg/70">Select a message to read</p>
                  <p className="mt-1 text-xs text-fg/45">Messages sent to {user.email} arrive here.</p>
                </div>
              </div>
            ) : loadingEmail || !selected ? (
              <div className="flex flex-1 items-center justify-center">
                <Spinner />
              </div>
            ) : (
              <MessageView
                email={selected}
                inTrash={inTrash}
                confirmDelete={confirmDelete}
                onBack={closeEmail}
                onReply={reply}
                onStar={() => void toggleStar(selected)}
                onMarkUnread={() => void markUnread()}
                onAskDelete={() => setConfirmDelete(true)}
                onCancelDelete={() => setConfirmDelete(false)}
                onTrash={() => void trashSelected()}
                onDeleteForever={() => void deleteForever()}
                onRestore={() => void restoreSelected()}
              />
            )}
          </section>
        </div>
      </div>

      {compose && (
        <Compose
          key={compose.key}
          prefill={{ to: compose.to, subject: compose.subject, inReplyTo: compose.inReplyTo }}
          onClose={() => setCompose(null)}
          onSent={onSent}
        />
      )}

      {toast && (
        <div className="pointer-events-none fixed inset-x-0 bottom-5 z-[60] flex justify-center px-4">
          <div
            className={cn(
              "flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm text-white shadow-xl",
              toast.tone === "ok" ? "bg-ink" : "bg-brand",
            )}
            role="status"
          >
            <I n={toast.tone === "ok" ? "check" : "alert"} className="h-4 w-4 shrink-0" />
            {toast.text}
          </div>
        </div>
      )}

      {settingsOpen && <SettingsModal user={user} settings={settings} signatures={signatures} call={call} showToast={showToast} onClose={() => { setSettingsOpen(false); setSettings(null); }} onSettingsChange={(s) => setSettings(s)} />}
      {signaturesOpen && <SignaturesModal signatures={signatures} call={call} showToast={showToast} onClose={() => setSignaturesOpen(false)} onChange={() => { void call<{ signatures: Signature[] }>("mail/signatures").then((r) => setSignatures(r.signatures)).catch(() => {}); }} />}
      {calendarOpen && <CalendarModal events={events} call={call} showToast={showToast} onClose={() => setCalendarOpen(false)} onChange={() => { void call<{ events: CalendarEvent[] }>("mail/calendar").then((r) => setEvents(r.events)).catch(() => {}); }} />}
    </div>
  );
}

function MessageView({
  email,
  inTrash,
  confirmDelete,
  onBack,
  onReply,
  onStar,
  onMarkUnread,
  onAskDelete,
  onCancelDelete,
  onTrash,
  onDeleteForever,
  onRestore,
}: {
  email: EmailFull;
  inTrash: boolean;
  confirmDelete: boolean;
  onBack: () => void;
  onReply: () => void;
  onStar: () => void;
  onMarkUnread: () => void;
  onAskDelete: () => void;
  onCancelDelete: () => void;
  onTrash: () => void;
  onDeleteForever: () => void;
  onRestore: () => void;
}) {
  const inbound = email.direction === "inbound";
  const subject = email.subject || "(no subject)";

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex h-14 shrink-0 items-center gap-0.5 border-b border-fg/[0.07] bg-surface px-2 md:px-4">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back to messages"
          className="grid h-9 w-9 place-items-center rounded-lg text-fg/60 hover:bg-fg/[0.05] hover:text-fg md:hidden"
        >
          <I n="back" className="h-5 w-5" />
        </button>
        <h2 className="min-w-0 flex-1 truncate px-1 text-sm font-semibold md:px-2">{subject}</h2>

        {inTrash ? (
          <>
            <button
              type="button"
              onClick={onRestore}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-sm text-fg/65 transition-colors hover:bg-fg/[0.05] hover:text-fg"
            >
              <I n="restore" className="h-4 w-4" />
              <span className="hidden sm:inline">Restore</span>
            </button>
            <button
              type="button"
              onClick={onAskDelete}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-sm text-fg/65 transition-colors hover:bg-brand/[0.07] hover:text-brand"
            >
              <I n="trash" className="h-4 w-4" />
              <span className="hidden sm:inline">Delete forever</span>
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={onStar}
              aria-label={email.is_starred ? "Remove star" : "Star message"}
              aria-pressed={email.is_starred}
              className={cn(
                "grid h-9 w-9 place-items-center rounded-lg transition-colors hover:bg-fg/[0.05]",
                email.is_starred ? "text-amber-500" : "text-fg/50 hover:text-fg",
              )}
            >
              <I n="star" className="h-4 w-4" fill={email.is_starred ? "currentColor" : "none"} />
            </button>
            {inbound && (
              <button
                type="button"
                onClick={onReply}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-sm text-fg/65 transition-colors hover:bg-fg/[0.05] hover:text-fg"
              >
                <I n="reply" className="h-4 w-4" />
                <span className="hidden sm:inline">Reply</span>
              </button>
            )}
            {inbound && (
              <button
                type="button"
                onClick={onMarkUnread}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-sm text-fg/65 transition-colors hover:bg-fg/[0.05] hover:text-fg"
              >
                <I n="mail" className="h-4 w-4" />
                <span className="hidden lg:inline">Mark unread</span>
              </button>
            )}
            <button
              type="button"
              onClick={onAskDelete}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-sm text-fg/65 transition-colors hover:bg-brand/[0.07] hover:text-brand"
            >
              <I n="trash" className="h-4 w-4" />
              <span className="hidden sm:inline">Delete</span>
            </button>
          </>
        )}
      </div>

      {confirmDelete && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-brand/20 bg-brand/[0.06] px-4 py-2.5 text-sm">
          <span className="text-fg/75">{inTrash ? "Delete this message permanently?" : "Move this message to trash?"}</span>
          <div className="flex gap-2">
            <button type="button" onClick={onCancelDelete} className="h-8 rounded-lg px-3 text-sm text-fg/70 hover:bg-fg/[0.05]">
              Cancel
            </button>
            <button
              type="button"
              onClick={inTrash ? onDeleteForever : onTrash}
              className="h-8 rounded-lg bg-brand px-3 text-sm font-semibold text-white hover:bg-brand-600"
            >
              {inTrash ? "Delete forever" : "Delete"}
            </button>
          </div>
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto">
        <article className="mx-auto w-full max-w-3xl px-4 py-5 md:px-8 md:py-6">
          <header className="flex items-start gap-3">
            <Avatar email={inbound ? email.from_address : firstAddress(email.to_addresses)} className="h-10 w-10 text-sm" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold">
                {inbound ? "From: " : "To: "}
                <span className="font-medium text-fg/85">{inbound ? email.from_address : email.to_addresses}</span>
              </p>
              <p className="mt-0.5 text-xs text-fg/50">{formatFull(email.created_at)}</p>
              {inbound && <p className="mt-0.5 break-words text-xs text-fg/50">To: {email.to_addresses}</p>}
              {email.cc_addresses && <p className="mt-0.5 break-words text-xs text-fg/50">Cc: {email.cc_addresses}</p>}
            </div>
          </header>

          <div className="mt-5">
            {email.body_html ? (
              <div className="overflow-hidden rounded-xl border border-fg/[0.08] bg-white shadow-sm">
                <HtmlBody html={email.body_html} />
              </div>
            ) : (
              <div className="whitespace-pre-wrap break-words text-sm leading-relaxed text-fg/85">
                {email.body_text || "(empty message)"}
              </div>
            )}
          </div>

          {email.attachments && email.attachments.length > 0 && (
            <div className="mt-5 border-t border-fg/[0.07] pt-4">
              <p className="mb-2 text-xs font-medium text-fg/50">
                {email.attachments.length} attachment{email.attachments.length > 1 ? "s" : ""}
              </p>
              <ul className="flex flex-wrap gap-2">
                {email.attachments.map((a) => (
                  <li
                    key={a.id}
                    className="inline-flex max-w-full items-center gap-2 rounded-lg border border-fg/[0.1] bg-surface px-3 py-1.5 text-xs text-fg/75"
                  >
                    <I n="paperclip" className="h-3.5 w-3.5 shrink-0 text-fg/45" />
                    <span className="truncate">{a.filename}</span>
                    {a.size_bytes > 0 && <span className="shrink-0 text-fg/40">{formatBytes(a.size_bytes)}</span>}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </article>
      </div>
    </div>
  );
}
