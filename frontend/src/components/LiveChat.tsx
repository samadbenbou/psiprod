import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Fragment, useCallback, useEffect, useId, useMemo, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import { Link, useLocation } from "react-router";
import defaultTexts from "../content/texts.json";
import { ApiError, api } from "../lib/api";
import { isLang, useI18n } from "../lib/i18n";
import { isPhone } from "../lib/phone";
import { useSiteData } from "../lib/site";
import { LANGS, LANG_LABELS, LANG_NAMES, type Lang } from "../lib/types";
import { cn } from "../lib/utils";
import { VoicePlayer, canRecord, useRecorder, voiceTime } from "../lib/voice";
import { SocialIcon } from "./Icons";
import { LogoMark } from "./Logo";
import { PhoneInput } from "./PhoneInput";
import { useIntroDone } from "./SiteLayout";
import { useLenis } from "./SmoothScroll";

/**
 * Website live chat: sticky button + panel. The assistant answers from the FAQ managed in /admin/faqs
 * (matching runs on the server, see api/_lib/chat.js); visitors can hand over to the team, who reply from
 * /admin/chat. The conversation token is kept in localStorage; new messages are polled (4 s while the panel
 * is open, 20 s when closed, paused while the tab is hidden).
 * The chat has its own language switch (EN / FR / AR): it starts in the page language; a language the visitor
 * picks is kept for the conversation (localStorage) and sent with each message, so the assistant answers in it.
 */

type Suggestion = { id: number; question: string };
type Meta = { kind?: "answer" | "suggest" | "fallback" | "smalltalk" | "handoff" | "handoff_done" | "joined" | "transferred" | "audio" | "lang"; audio?: number; seconds?: number; link?: string; question?: string; suggestions?: Suggestion[] };
type Msg = { id: number; sender: "visitor" | "bot" | "agent" | "system"; agent_name: string; body: string; faq_id: number | null; meta: Meta | null; created_at: string; pending?: boolean; failed?: boolean };
/** The person of the team who accepted the conversation. */
type Agent = { name: string; photo: string; title: Record<Lang, string>; sales: boolean };
type ChatState = { agent?: Agent | null; status: string; bot_paused: boolean; handoff: boolean; needs_reply: boolean; has_contact: boolean; name: string; lang?: string };
type Config = { enabled: boolean; agent_name?: string; greeting?: string; reply_time?: string; hours?: string; whatsapp?: string; suggestions?: Suggestion[] };

const K_TOKEN = "psi_chat_token";
const K_MSGS = "psi_chat_messages";
const K_SEEN = "psi_chat_seen";
const K_TEASER = "psi_chat_teaser";
/** Language the visitor picked in the chat (cleared with the conversation). */
const K_LANG = "psi_chat_lang";
const TOKEN_RE = /^[A-Za-z0-9_-]{24,64}$/;
const EMPTY_STATE: ChatState = { status: "open", bot_paused: false, handoff: false, needs_reply: false, has_contact: false, name: "" };

const store = {
  get: (k: string) => {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set: (k: string, v: string | null) => {
    try {
      if (v === null) localStorage.removeItem(k);
      else localStorage.setItem(k, v);
    } catch {
      /* private mode */
    }
  },
};

/** Built-in chat texts (content/texts.json), so the panel can speak another language than the page. */
const CHAT_TEXTS: Record<string, Record<Lang, string>> = Object.fromEntries(
  (defaultTexts as Array<{ key: string } & Record<Lang, string>>).filter((x) => x.key.startsWith("chat.")).map((x) => [x.key, { en: x.en, fr: x.fr, ar: x.ar }]),
);
const LANG_GROUP: Record<Lang, string> = { en: "Chat language", fr: "Langue du chat", ar: "لغة المحادثة" };

function cachedMessages(): Msg[] {
  try {
    const list = JSON.parse(store.get(K_MSGS) || "[]");
    return Array.isArray(list) ? list.filter((m) => m && typeof m.id === "number" && m.id > 0) : [];
  } catch {
    return [];
  }
}

/** DB timestamps are UTC without a zone ("2026-12-17 10:20:00"). */
const toDate = (s: string) => new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? s : `${s.replace(" ", "T")}Z`);

/** Turn URLs, e-mails and phone numbers into links. */
function linkify(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /(https?:\/\/[^\s<>()]+[^\s<>().,!?;:]|[\w.+-]+@[\w-]+\.[\w.-]*\w|\+?\d[\d\s().-]{7,}\d)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const v = m[0];
    const href = v.includes("@") ? `mailto:${v}` : /^https?:/.test(v) ? v : `tel:${v.replace(/[^\d+]/g, "")}`;
    out.push(
      <a key={m.index} href={href} target={/^https?:/.test(v) ? "_blank" : undefined} rel="noopener noreferrer" className="underline decoration-current/40 underline-offset-2 hover:decoration-current" dir="ltr">
        {v}
      </a>,
    );
    last = m.index + v.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

function ChatIcon({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8a2.5 2.5 0 0 1-2.5 2.5H10l-4.2 3.6c-.5.4-1.3.1-1.3-.6V16A2.5 2.5 0 0 1 4 13.5v-8Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M8.5 8.5h7M8.5 11.5h4.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function SvgIcon({ d, className = "h-[18px] w-[18px]" }: { d: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path d={d} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
const ICON = {
  x: "M6 6l12 12M18 6 6 18",
  send: "M4.5 12h13M12.5 6l6 6-6 6",
  refresh: "M20 11a8 8 0 1 0-2.3 5.7M20 5v6h-6",
  arrow: "M7 17 17 7M8 7h9v9",
  user: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 8a7 7 0 0 1 14 0",
  mic: "M12 15a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3Zm-6.5-3.5a6.5 6.5 0 0 0 13 0M12 18v3",
  trash: "M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13",
  spark: "M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M18 6l-2.5 2.5M8.5 15.5 6 18",
};

/** Bottom UI of other modules that may cover the launcher's corner: the cookie banner (components/marketing/Tracking.tsx). */
const BOTTOM_UI = '[role="dialog"][aria-live="polite"]';

/**
 * Pixels to raise the launcher and teaser by so that they sit above the cookie banner when it covers their
 * corner (phones: the banner spans the whole width). 0 when nothing is in the way.
 */
function useLift(launcher: RefObject<HTMLElement | null>, active: boolean) {
  const [lift, setLift] = useState(0);
  useEffect(() => {
    if (!active) return;
    let raf = 0;
    let watched: Element | null = null;
    const ro = new ResizeObserver(() => measure());
    const measure = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const el = launcher.current;
        const ui = Array.from(document.querySelectorAll(BOTTOM_UI)).find((x) => !x.closest(".psi-chat")) ?? null;
        if (ui !== watched) {
          if (watched) ro.unobserve(watched);
          if (ui) ro.observe(ui);
          watched = ui;
        }
        if (!el || !ui) return setLift(0);
        const me = el.getBoundingClientRect();
        const box = ui.getBoundingClientRect();
        const h = window.innerHeight;
        const covers = box.left < me.right && me.left < box.right && box.bottom > h - 120 && box.height < h * 0.6;
        const base = parseFloat(getComputedStyle(el).bottom) || 0;
        setLift(covers ? Math.max(0, Math.round(h - box.top + 12 - base)) : 0);
      });
    };
    // The banner slides in and out: measure again once it has settled.
    let late = 0;
    const onChange = () => {
      measure();
      window.clearTimeout(late);
      late = window.setTimeout(measure, 700);
    };
    const mo = new MutationObserver(onChange);
    mo.observe(document.body, { childList: true, subtree: true });
    window.addEventListener("resize", onChange);
    onChange();
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(late);
      mo.disconnect();
      ro.disconnect();
      window.removeEventListener("resize", onChange);
    };
  }, [launcher, active]);
  return lift;
}

export default function LiveChat() {
  const { t, lang, dir } = useI18n();
  const { texts } = useSiteData();
  const location = useLocation();
  const reduce = useReducedMotion();
  const introDone = useIntroDone();
  const titleId = useId();

  const [config, setConfig] = useState<Config | null>(null);
  const [open, setOpen] = useState(false);
  const [token, setToken] = useState<string | null>(() => {
    const tk = store.get(K_TOKEN);
    return tk && TOKEN_RE.test(tk) ? tk : null;
  });
  const [messages, setMessages] = useState<Msg[]>(() => (store.get(K_TOKEN) ? cachedMessages() : []));
  const [state, setState] = useState<ChatState>(EMPTY_STATE);
  const [seen, setSeen] = useState<number>(() => Number(store.get(K_SEEN) || 0));
  const [text, setText] = useState("");
  const [typing, setTyping] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [teaser, setTeaser] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  /** Id of the "leave your details" message whose form the visitor closed with "Not now". */
  const [formDismissed, setFormDismissed] = useState(0);
  /** Language picked in the chat's switch; null = follow the page. */
  const [picked, setPicked] = useState<Lang | null>(() => {
    const v = store.get(K_LANG) ?? undefined;
    return isLang(v) ? v : null;
  });
  const chatLang: Lang = picked ?? lang;
  const chatDir = chatLang === "ar" ? "rtl" : "ltr";
  /** Texts of the panel, in the chat language (edited texts first, like t()). */
  const tc = useCallback(
    (key: string) => texts[key]?.[chatLang] || CHAT_TEXTS[key]?.[chatLang] || texts[key]?.en || CHAT_TEXTS[key]?.en || "",
    [texts, chatLang],
  );
  const chatPath = (p: string) => `/${chatLang}/${p.replace(/^\/+/, "")}`;

  const panelRef = useRef<HTMLDivElement>(null);
  const launcherRef = useRef<HTMLButtonElement>(null);
  const lift = useLift(launcherRef, !!config?.enabled && introDone);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const openRef = useRef(open);
  openRef.current = open;
  const lastId = useRef(0);
  lastId.current = messages.reduce((a, m) => (m.id > a ? m.id : a), 0);
  const tokenRef = useRef(token);
  tokenRef.current = token;
  const pollNow = useRef<() => void>(() => {});
  const recorder = useRecorder((denied) => setError(tc(denied ? "chat.voice.denied" : "chat.voice.failed")));

  // ---- config (per language). No widget when the API has no chat (PHP host) or it is disabled.
  useEffect(() => {
    let alive = true;
    api<Config>(`chat/config?lang=${chatLang}`)
      .then((c) => alive && setConfig(c))
      .catch(() => alive && setConfig({ enabled: false }));
    return () => {
      alive = false;
    };
  }, [chatLang]);

  // ---- open from a link: ?chat=open or ?chat=<token> (e-mailed replies)
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const v = params.get("chat");
    if (!v) return;
    if (TOKEN_RE.test(v) && v !== tokenRef.current) {
      store.set(K_TOKEN, v);
      store.set(K_MSGS, null);
      store.set(K_LANG, null);
      setMessages([]);
      setPicked(null);
      setToken(v);
    }
    setOpen(true);
    params.delete("chat");
    const qs = params.toString();
    window.history.replaceState(window.history.state, "", `${location.pathname}${qs ? `?${qs}` : ""}${location.hash}`);
  }, [location.search, location.pathname, location.hash]);

  // ---- on phones the panel is a full-screen sheet: freeze the page behind it
  const lenis = useLenis();
  useEffect(() => {
    if (!open) return;
    const mq = window.matchMedia("(max-width: 639px)");
    const root = document.documentElement;
    const prev = root.style.overflow;
    let locked = false;
    const apply = () => {
      if (mq.matches && !locked) {
        locked = true;
        lenis.current?.stop();
        root.style.overflow = "hidden";
      } else if (!mq.matches && locked) {
        locked = false;
        lenis.current?.start();
        root.style.overflow = prev;
      }
    };
    apply();
    mq.addEventListener("change", apply);
    return () => {
      mq.removeEventListener("change", apply);
      if (locked) {
        lenis.current?.start();
        root.style.overflow = prev;
      }
    };
  }, [open, lenis]);

  // ---- persist
  useEffect(() => {
    store.set(K_TOKEN, token);
    if (!token) store.set(K_MSGS, null);
  }, [token]);
  useEffect(() => {
    if (token) store.set(K_MSGS, JSON.stringify(messages.filter((m) => m.id > 0).slice(-120)));
  }, [messages, token]);
  useEffect(() => {
    if (open && lastId.current > seen) {
      setSeen(lastId.current);
      store.set(K_SEEN, String(lastId.current));
    }
  }, [open, messages, seen]);

  const merge = useCallback((incoming: Msg[]) => {
    if (!incoming.length) return;
    setMessages((cur) => {
      const ids = new Set(cur.map((m) => m.id));
      const add = incoming.filter((m) => !ids.has(m.id));
      return add.length ? [...cur, ...add].sort((a, b) => (a.id < 0 ? 1 : b.id < 0 ? -1 : a.id - b.id)) : cur;
    });
  }, []);

  const reset = useCallback(() => {
    setToken(null);
    setMessages([]);
    setState(EMPTY_STATE);
    setFormOpen(false);
    setError("");
    setPicked(null);
    store.set(K_LANG, null);
  }, []);

  // ---- polling for team replies
  useEffect(() => {
    if (!token) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    let inflight = false;
    const tick = async () => {
      clearTimeout(timer);
      if (stopped) return;
      if (!document.hidden && !inflight) {
        inflight = true;
        try {
          const r = await api<{ messages: Msg[]; state: ChatState }>(`chat/messages?after=${Math.max(0, lastId.current)}`, { headers: { "X-Chat-Token": token } });
          merge(r.messages);
          setState(r.state);
        } catch (e) {
          if (e instanceof ApiError && e.status === 404) {
            reset();
            return;
          }
        } finally {
          inflight = false;
        }
      }
      if (!stopped) timer = setTimeout(tick, openRef.current ? 4000 : 20000);
    };
    pollNow.current = () => void tick();
    void tick();
    const onVis = () => !document.hidden && void tick();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVis);
      pollNow.current = () => {};
    };
  }, [token, merge, reset]);

  useEffect(() => {
    if (open) pollNow.current();
  }, [open]);

  // ---- teaser bubble, once per browser session
  useEffect(() => {
    if (!config?.enabled || !introDone || open || token) return;
    try {
      if (sessionStorage.getItem(K_TEASER)) return;
    } catch {
      return;
    }
    const id = setTimeout(() => setTeaser(true), 14000);
    return () => clearTimeout(id);
  }, [config, introDone, open, token]);
  const hideTeaser = () => {
    setTeaser(false);
    try {
      sessionStorage.setItem(K_TEASER, "1");
    } catch {
      /* ignore */
    }
  };

  // ---- scroll to the latest message
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: reduce ? "auto" : "smooth" });
  }, [messages.length, typing, open, formOpen, reduce]);

  // ---- open / close, focus
  const cancelVoice = recorder.cancel;
  const close = useCallback(() => {
    setOpen(false);
    cancelVoice();
    requestAnimationFrame(() => launcherRef.current?.focus());
  }, [cancelVoice]);
  useEffect(() => {
    if (!open) return;
    hideTeaser();
    const id = setTimeout(() => inputRef.current?.focus({ preventScroll: true }), reduce ? 0 : 220);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Escape also works when focus was lost to the page body (e.g. the contact form that had it was removed).
  useEffect(() => {
    if (!open) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape" && (document.activeElement === document.body || document.activeElement === null)) close();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, close]);
  const focusInput = () => requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true }));

  const onPanelKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      close();
      return;
    }
    if (e.key !== "Tab" || !panelRef.current) return;
    const items = Array.from(panelRef.current.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), textarea, input, [tabindex]:not([tabindex="-1"])')).filter((el) => el.offsetParent !== null);
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  // ---- actions
  const withDelay = async <T,>(p: Promise<T>) => {
    const started = performance.now();
    const r = await p;
    const wait = reduce ? 0 : Math.max(0, 650 - (performance.now() - started));
    if (wait) await new Promise((res) => setTimeout(res, wait));
    return r;
  };

  const send = async (raw: string, faqId?: number) => {
    const body = raw.trim().slice(0, 1000);
    if ((!body && !faqId) || busy) return;
    setError("");
    setBusy(true);
    const temp: Msg = { id: -Date.now(), sender: "visitor", agent_name: "", body, faq_id: faqId ?? null, meta: null, created_at: new Date().toISOString(), pending: true };
    setMessages((m) => [...m, temp]);
    setText("");
    setTyping(!state.bot_paused);
    try {
      const r = await withDelay(
        api<{ token: string; messages: Msg[]; state: ChatState }>("chat/message", {
          method: "POST",
          json: { text: body, faq_id: faqId, lang: chatLang, page: location.pathname, token: token ?? undefined },
          headers: token ? { "X-Chat-Token": token } : {},
        }),
      );
      setMessages((m) => m.filter((x) => x.id !== temp.id));
      merge(r.messages);
      if (r.state) setState(r.state);
      if (r.token && r.token !== token) setToken(r.token);
      setFormOpen(r.messages.some((m) => m.meta?.kind === "handoff") && !r.state?.has_contact);
    } catch {
      setMessages((m) => m.map((x) => (x.id === temp.id ? { ...x, pending: false, failed: true } : x)));
      setError(tc("chat.error"));
    } finally {
      setTyping(false);
      setBusy(false);
    }
  };

  /** Voice message: the recording is kept until it is sent. */
  const sendVoice = async () => {
    if (busy) return;
    setError("");
    setBusy(true);
    try {
      const voice = await recorder.finish();
      if (!voice) return;
      const r = await api<{ token: string; messages: Msg[]; state: ChatState }>("chat/audio", {
        method: "POST",
        json: { ...voice, lang: chatLang, page: location.pathname, token: token ?? undefined },
        headers: token ? { "X-Chat-Token": token } : {},
      });
      recorder.cancel();
      merge(r.messages);
      setState(r.state);
      if (r.token !== token) setToken(r.token);
      setFormOpen(r.messages.some((m) => m.meta?.kind === "handoff") && !r.state.has_contact);
    } catch {
      setError(tc("chat.error"));
    } finally {
      setBusy(false);
    }
  };

  const retry = (m: Msg) => {
    setMessages((list) => list.filter((x) => x.id !== m.id));
    void send(m.body, m.faq_id ?? undefined);
  };

  const talkToTeam = async () => {
    if (busy) return;
    if (!token) {
      // No conversation yet: the request itself opens it.
      void send(tc("chat.talk_team"));
      return;
    }
    setBusy(true);
    setTyping(true);
    try {
      const r = await withDelay(api<{ messages: Msg[]; state: ChatState; need_contact: boolean }>("chat/handoff", { method: "POST", json: { lang: chatLang }, headers: { "X-Chat-Token": token } }));
      merge(r.messages);
      setState(r.state);
      setFormOpen(r.need_contact);
    } catch {
      setError(tc("chat.error"));
    } finally {
      setTyping(false);
      setBusy(false);
    }
  };

  const backToAssistant = async () => {
    if (!token || busy) return;
    setBusy(true);
    try {
      const r = await api<{ messages: Msg[]; state: ChatState }>("chat/assistant", { method: "POST", json: { lang: chatLang }, headers: { "X-Chat-Token": token } });
      merge(r.messages);
      setState(r.state);
    } catch {
      setError(tc("chat.error"));
    } finally {
      setBusy(false);
    }
  };

  /** The visitor picked another chat language: texts, greeting and suggestions follow; in a conversation the assistant greets them in it. */
  const pickLang = async (l: Lang) => {
    if (l === chatLang) return;
    setPicked(l);
    store.set(K_LANG, l);
    setError("");
    if (!token) return;
    const bot = !state.bot_paused;
    if (bot) setTyping(true);
    try {
      const r = await withDelay(api<{ messages: Msg[]; state: ChatState }>("chat/lang", { method: "POST", json: { lang: l }, headers: { "X-Chat-Token": token } }));
      merge(r.messages);
      setState(r.state);
    } catch {
      /* the next message carries the language anyway */
    } finally {
      if (bot) setTyping(false);
    }
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    void send(text);
  };
  const onInputKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void send(text);
    }
  };

  // ---- derived
  const unread = useMemo(() => messages.filter((m) => m.id > seen && (m.sender === "agent" || m.sender === "system")).length, [messages, seen]);
  const agent = state.agent ?? null;
  const agentTitle = agent ? agent.title[chatLang] || agent.title.fr || agent.title.en : "";
  const lastAgent = useMemo(() => [...messages].reverse().find((m) => m.sender === "agent")?.agent_name || "", [messages]);
  const lastHandoffIndex = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) if (messages[i].meta?.kind === "handoff") return i;
    return -1;
  }, [messages]);
  const showForm =
    !state.has_contact &&
    (formOpen || (lastHandoffIndex >= 0 && lastHandoffIndex === messages.length - 1 && !messages[lastHandoffIndex].pending && messages[lastHandoffIndex].id !== formDismissed));
  const whatsappHref = config?.whatsapp ? `https://wa.me/${config.whatsapp.replace(/[^\d]/g, "")}` : "";
  const fmtTime = useMemo(() => new Intl.DateTimeFormat(chatLang === "ar" ? "ar-MA" : chatLang, { hour: "2-digit", minute: "2-digit" }), [chatLang]);

  if (!config?.enabled) return null;

  const motionPanel = reduce
    ? { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 } }
    : { initial: { opacity: 0, y: 16, scale: 0.97 }, animate: { opacity: 1, y: 0, scale: 1 }, exit: { opacity: 0, y: 12, scale: 0.98 } };

  return (
    <div className="psi-chat" dir={dir}>
      {/* ---------------------------------------------------------------- panel */}
      <AnimatePresence>
        {open && (
          <motion.div
            ref={panelRef}
            id="psi-chat-panel"
            role="dialog"
            aria-modal="false"
            aria-labelledby={titleId}
            onKeyDown={onPanelKey}
            {...motionPanel}
            transition={{ duration: reduce ? 0.15 : 0.32, ease: [0.16, 1, 0.3, 1] }}
            dir={chatDir}
            lang={chatLang}
            // The panel speaks the chat language but stays in the launcher's corner (the page side).
            style={{ transformOrigin: dir === "rtl" ? "bottom left" : "bottom right" }}
            className={cn(
              "fixed z-[85] flex flex-col overflow-hidden bg-[#121214] text-white shadow-[0_30px_80px_rgba(0,0,0,0.55)]",
              "inset-0 sm:inset-auto sm:bottom-[calc(env(safe-area-inset-bottom)+96px)] sm:h-[min(640px,calc(100dvh-128px))] sm:w-[390px] sm:rounded-[24px] sm:border sm:border-white/10",
              dir === "rtl" ? "sm:left-6" : "sm:right-6",
              chatLang === "ar" ? "font-arabic" : "font-sans",
            )}
          >
            {/* header */}
            <header className="relative border-b border-white/[0.08] px-4 pb-3 pt-[calc(env(safe-area-inset-top)+14px)] sm:px-5 sm:pt-4">
              <div className="flex items-center gap-3">
                <div className="relative shrink-0">
                  {agent ? <AgentPhoto key={agent.photo} agent={agent} /> : <LogoMark className="h-10 w-10" />}
                  <span className="absolute -bottom-0.5 -end-0.5 h-3 w-3 rounded-full border-2 border-[#121214] bg-emerald-400" aria-hidden="true" />
                </div>
                <div className="min-w-0 flex-1">
                  <p id={titleId} className="truncate text-[15px] font-semibold leading-tight">
                    {agent?.name || config.agent_name || "PSIPROD"}
                  </p>
                  <p className="mt-0.5 line-clamp-2 text-xs leading-snug text-emerald-400">{agentTitle || tc("chat.online")}</p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <div role="group" aria-label={LANG_GROUP[chatLang]} dir="ltr" className="me-1 flex items-center gap-0.5 rounded-full border border-white/15 p-0.5">
                    {LANGS.map((l) => (
                      <button
                        key={l}
                        type="button"
                        lang={l}
                        onClick={() => void pickLang(l)}
                        aria-pressed={l === chatLang}
                        aria-label={LANG_NAMES[l]}
                        title={LANG_NAMES[l]}
                        className={cn(
                          "grid h-7 min-w-7 place-items-center rounded-full px-1.5 text-[11px] font-semibold transition-colors",
                          l === chatLang ? "bg-white text-ink" : "text-white/65 hover:bg-white/10 hover:text-white",
                        )}
                      >
                        {LANG_LABELS[l]}
                      </button>
                    ))}
                  </div>
                  {token && (
                    <button type="button" onClick={reset} title={tc("chat.restart")} aria-label={tc("chat.restart")} className="grid h-9 w-9 place-items-center rounded-full text-white/55 transition-colors hover:bg-white/10 hover:text-white">
                      <SvgIcon d={ICON.refresh} className="h-[17px] w-[17px]" />
                    </button>
                  )}
                  <button type="button" onClick={close} title={tc("chat.close")} aria-label={tc("chat.close")} className="grid h-9 w-9 place-items-center rounded-full text-white/70 transition-colors hover:bg-white/10 hover:text-white">
                    <SvgIcon d={ICON.x} />
                  </button>
                </div>
              </div>
              {(config.reply_time || config.hours) && (
                <p className="mt-2 line-clamp-2 text-[11.5px] leading-snug text-white/50">
                  {config.reply_time}
                  {config.reply_time && config.hours ? " · " : ""}
                  {config.hours && <span className="text-white/40">{config.hours}</span>}
                </p>
              )}
            </header>

            {/* messages */}
            <div ref={listRef} data-lenis-prevent className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-5" aria-live="polite" aria-relevant="additions">
              <Bubble side="start" tone="bot" label={tc("chat.assistant")}>
                {config.greeting}
              </Bubble>
              {!messages.length && !!config.suggestions?.length && (
                <div className="mb-4 mt-1">
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-white/35">{tc("chat.popular")}</p>
                  <Chips items={config.suggestions} onPick={(s) => void send(s.question, s.id)} disabled={busy} />
                </div>
              )}

              {messages.map((m, i) => {
                const prev = messages[i - 1];
                const showLabel = !prev || prev.sender !== m.sender || (m.sender === "agent" && prev.agent_name !== m.agent_name);
                if (m.sender === "system") {
                  return (
                    <p key={m.id} className="my-4 flex items-center gap-3 text-[11px] text-white/40 before:h-px before:flex-1 before:bg-white/10 after:h-px after:flex-1 after:bg-white/10">
                      {tc(m.meta?.kind === "transferred" ? "chat.transferred" : "chat.joined").replace("{name}", m.agent_name || m.body)}
                    </p>
                  );
                }
                const isLast = i === messages.length - 1;
                const kind = m.meta?.kind;
                return (
                  <Fragment key={m.id}>
                    <Bubble
                      side={m.sender === "visitor" ? "end" : "start"}
                      tone={m.sender === "visitor" ? "visitor" : m.sender === "agent" ? "agent" : "bot"}
                      label={showLabel ? (m.sender === "visitor" ? "" : m.sender === "agent" ? m.agent_name || config.agent_name || "PSIPROD" : tc("chat.assistant")) : ""}
                      time={m.pending ? "" : fmtTime.format(toDate(m.created_at))}
                      faded={m.pending}
                    >
                      {m.meta?.audio ? (
                        <VoicePlayer path={`chat/audio/${m.meta.audio}`} headers={token ? { "X-Chat-Token": token } : undefined} seconds={m.meta.seconds ?? 0} play={tc("chat.voice.play")} pause={tc("chat.voice.pause")} />
                      ) : (
                        linkify(m.body)
                      )}
                    </Bubble>
                    {m.failed && (
                      <p className="-mt-1 mb-3 text-end text-[11px] text-brand-300">
                        {tc("chat.error")}{" "}
                        <button type="button" className="underline" onClick={() => retry(m)}>
                          ↻
                        </button>
                      </p>
                    )}
                    {m.sender === "bot" && kind === "answer" && (
                      <div className="-mt-1.5 mb-4 flex flex-wrap items-center gap-x-4 gap-y-1 ps-1 text-[12px]">
                        {m.meta?.link && (
                          <Link to={/^https?:/.test(m.meta.link) ? m.meta.link : chatPath(m.meta.link)} className="inline-flex items-center gap-1 font-medium text-white hover:text-brand-300" onClick={() => window.innerWidth < 640 && close()}>
                            {tc("chat.learn_more")} <SvgIcon d={ICON.arrow} className={cn("h-3.5 w-3.5", chatDir === "rtl" && "-scale-x-100")} />
                          </Link>
                        )}
                        {isLast && !state.handoff && (
                          <button type="button" onClick={talkToTeam} className="text-white/45 underline-offset-2 hover:text-white hover:underline">
                            {tc("chat.helpful")} {tc("chat.talk_team")}
                          </button>
                        )}
                      </div>
                    )}
                    {m.sender === "bot" && !!m.meta?.suggestions?.length && (
                      <div className="-mt-1 mb-4">
                        <Chips items={m.meta.suggestions} onPick={(s) => void send(s.question, s.id)} disabled={busy || !isLast} />
                      </div>
                    )}
                    {m.sender === "bot" && kind === "suggest" && isLast && !state.handoff && (
                      <button type="button" onClick={talkToTeam} className="-mt-2 mb-4 ps-1 text-[12px] text-white/45 underline-offset-2 hover:text-white hover:underline">
                        {tc("chat.talk_team")}
                      </button>
                    )}
                    {m.sender === "bot" && kind === "fallback" && isLast && (
                      <div className="-mt-1 mb-4 flex flex-wrap gap-2">
                        {!state.handoff && (
                          <ActionButton primary onClick={talkToTeam} icon={ICON.user}>
                            {tc("chat.talk_team")}
                          </ActionButton>
                        )}
                        {whatsappHref && (
                          <a href={whatsappHref} target="_blank" rel="noopener noreferrer" className="inline-flex h-9 items-center gap-2 rounded-full border border-white/15 px-3.5 text-[13px] font-medium text-white/85 transition-colors hover:border-white/35 hover:text-white">
                            <SocialIcon name="whatsapp" className="h-4 w-4" /> {tc("chat.whatsapp")}
                          </a>
                        )}
                        <Link to={chatPath("contact")} onClick={close} className="inline-flex h-9 items-center gap-2 rounded-full border border-white/15 px-3.5 text-[13px] font-medium text-white/85 transition-colors hover:border-white/35 hover:text-white">
                          {tc("chat.contact_page")}
                        </Link>
                      </div>
                    )}
                  </Fragment>
                );
              })}

              {typing && (
                <div className="mb-3 flex items-center gap-2" aria-label={tc("chat.typing")} role="status">
                  <span className="inline-flex items-center gap-1 rounded-2xl rounded-es-md bg-white/[0.07] px-3.5 py-3">
                    {[0, 1, 2].map((d) => (
                      <span key={d} className={cn("h-1.5 w-1.5 rounded-full bg-white/60", !reduce && "animate-bounce")} style={{ animationDelay: `${d * 140}ms`, animationDuration: "1s" }} />
                    ))}
                  </span>
                </div>
              )}

              {showForm && (
                <ContactForm
                  token={token}
                  lang={chatLang}
                  t={tc}
                  onDone={(msgs, st) => {
                    merge(msgs);
                    setState(st);
                    setFormOpen(false);
                    focusInput();
                  }}
                  onCancel={() => {
                    setFormOpen(false);
                    setFormDismissed(messages[lastHandoffIndex]?.id ?? 0);
                    focusInput();
                  }}
                />
              )}
            </div>

            {/* status banners */}
            {state.bot_paused ? (
              <div className="flex items-center justify-between gap-3 border-t border-white/[0.08] bg-white/[0.03] px-4 py-2 text-[12px] text-white/65 sm:px-5">
                <span>{tc(agent?.sales ? "chat.agent_mode_sales" : "chat.agent_mode").replace("{name}", agent?.name || lastAgent || config.agent_name || "PSIPROD")}</span>
                <button type="button" onClick={backToAssistant} className="inline-flex shrink-0 items-center gap-1 font-medium text-white hover:text-brand-300">
                  <SvgIcon d={ICON.spark} className="h-3.5 w-3.5" /> {tc("chat.ask_assistant")}
                </button>
              </div>
            ) : state.handoff && state.needs_reply ? (
              <div className="border-t border-white/[0.08] bg-white/[0.03] px-4 py-2 text-[12px] text-white/60 sm:px-5">{tc("chat.waiting")}</div>
            ) : null}

            {/* composer */}
            <form onSubmit={onSubmit} className="border-t border-white/[0.08] px-3 pb-[calc(env(safe-area-inset-bottom)+10px)] pt-3 sm:px-4">
              {error && (
                <p className="mb-2 px-1 text-[12px] text-brand-300" role="alert">
                  {error}
                </p>
              )}
              {recorder.status !== "idle" ? (
                <div className="flex items-center gap-2 rounded-[18px] border border-brand/50 bg-white/[0.05] p-1.5">
                  <button type="button" onClick={recorder.cancel} disabled={busy} aria-label={tc("chat.voice.cancel")} title={tc("chat.voice.cancel")} className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-white/70 transition-colors hover:bg-white/10 hover:text-white disabled:opacity-35">
                    <SvgIcon d={ICON.trash} />
                  </button>
                  <span className="flex min-w-0 flex-1 items-center gap-2 text-sm" role="status">
                    <span className={cn("h-2.5 w-2.5 shrink-0 rounded-full bg-brand", recorder.status === "recording" && !reduce && "animate-pulse")} aria-hidden="true" />
                    {tc(recorder.status === "recording" ? "chat.voice.recording" : "chat.voice.ready")}
                  </span>
                  <span className="text-sm tabular-nums text-white/70">{voiceTime(recorder.seconds)}</span>
                  <button type="button" onClick={() => void sendVoice()} disabled={busy} aria-label={tc("chat.send")} title={tc("chat.send")} className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-brand text-white transition-[background-color,opacity] hover:bg-brand-600 disabled:opacity-35">
                    <SvgIcon d={ICON.send} className={cn("h-[17px] w-[17px]", chatDir === "rtl" && "-scale-x-100")} />
                  </button>
                </div>
              ) : (
                <div className="flex items-end gap-2 rounded-[18px] border border-white/10 bg-white/[0.05] p-1.5 ps-3.5 transition-colors focus-within:border-white/30">
                  <label className="sr-only" htmlFor="psi-chat-input">
                    {tc("chat.placeholder")}
                  </label>
                  <textarea
                    id="psi-chat-input"
                    ref={inputRef}
                    value={text}
                    onChange={(e) => setText(e.target.value.slice(0, 1000))}
                    onKeyDown={onInputKey}
                    rows={1}
                    // empty: the chat direction (placeholder on the right in Arabic); typed text: its own direction
                    dir={text ? "auto" : chatDir}
                    maxLength={1000}
                    placeholder={tc("chat.placeholder")}
                    className="max-h-28 min-h-[36px] flex-1 resize-none bg-transparent py-2 text-[15px] leading-snug text-white outline-none placeholder:text-white/35 [field-sizing:content] sm:text-sm"
                  />
                  {!text.trim() && canRecord() && (
                    <button
                      type="button"
                      onClick={() => {
                        setError("");
                        void recorder.start();
                      }}
                      disabled={busy}
                      aria-label={tc("chat.voice.record")}
                      title={tc("chat.voice.record")}
                      className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-white/70 transition-colors hover:bg-white/10 hover:text-white disabled:opacity-35"
                    >
                      <SvgIcon d={ICON.mic} />
                    </button>
                  )}
                  <button
                    type="submit"
                    disabled={!text.trim() || busy}
                    aria-label={tc("chat.send")}
                    title={tc("chat.send")}
                    className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-brand text-white transition-[background-color,opacity] hover:bg-brand-600 disabled:opacity-35"
                  >
                    <SvgIcon d={ICON.send} className={cn("h-[17px] w-[17px]", chatDir === "rtl" && "-scale-x-100")} />
                  </button>
                </div>
              )}
              <p className="mt-2 px-1 text-center text-[10.5px] text-white/35">
                <Link to={chatPath("privacy-policy")} onClick={close} className="hover:text-white/70">
                  {tc("chat.privacy")}
                </Link>
              </p>
            </form>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ---------------------------------------------------------------- teaser */}
      <AnimatePresence>
        {teaser && !open && (
          <motion.div
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: 8 }}
            animate={reduce ? { opacity: 1 } : { opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            style={{ marginBottom: lift || undefined }}
            className="fixed bottom-[calc(env(safe-area-inset-bottom)+92px)] end-5 z-[70] flex max-w-[260px] items-start gap-2 rounded-2xl rounded-ee-md bg-white py-3 pe-2 ps-4 text-[13px] leading-snug text-ink shadow-[0_18px_40px_rgba(0,0,0,0.35)] sm:end-6"
          >
            <button type="button" className="text-start" onClick={() => setOpen(true)}>
              {t("chat.teaser")}
            </button>
            <button type="button" onClick={hideTeaser} aria-label={t("chat.close")} className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-ink/45 hover:bg-ink/5 hover:text-ink">
              <SvgIcon d={ICON.x} className="h-3.5 w-3.5" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ---------------------------------------------------------------- launcher */}
      <AnimatePresence>
        {introDone && (
          <motion.button
            ref={launcherRef}
            type="button"
            initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.6 }}
            animate={reduce ? { opacity: 1 } : { opacity: 1, scale: 1 }}
            transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
            onClick={() => (open ? close() : setOpen(true))}
            aria-expanded={open}
            aria-controls="psi-chat-panel"
            style={{ marginBottom: lift || undefined }}
            aria-label={open ? t("chat.close") : unread ? `${t("chat.launcher")} — ${unread} ${t("chat.new_message")}` : t("chat.launcher")}
            className={cn(
              "fixed bottom-[calc(env(safe-area-inset-bottom)+20px)] end-5 z-[70] grid h-14 w-14 place-items-center rounded-full bg-brand text-white shadow-[0_14px_34px_rgba(237,33,35,0.38)] transition-[background-color,transform,margin] duration-300 hover:bg-brand-600 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white active:scale-95 sm:bottom-[calc(env(safe-area-inset-bottom)+24px)] sm:end-6",
              open && "max-sm:hidden",
            )}
          >
            <AnimatePresence initial={false} mode="wait">
              <motion.span key={open ? "x" : "chat"} initial={reduce ? false : { rotate: -45, opacity: 0 }} animate={{ rotate: 0, opacity: 1 }} exit={reduce ? undefined : { rotate: 45, opacity: 0 }} transition={{ duration: 0.18 }} className="grid place-items-center">
                {open ? <SvgIcon d={ICON.x} className="h-6 w-6" /> : <ChatIcon className="h-6 w-6" />}
              </motion.span>
            </AnimatePresence>
            {!open && unread > 0 && (
              <span className="absolute -end-0.5 -top-0.5 grid h-5 min-w-5 place-items-center rounded-full border-2 border-ink bg-white px-1 text-[11px] font-bold leading-none text-brand" aria-hidden="true">
                {unread > 9 ? "9+" : unread}
              </span>
            )}
          </motion.button>
        )}
      </AnimatePresence>
    </div>
  );
}

/** Photo of the agent (Team page or account picture), else their initials. */
function AgentPhoto({ agent }: { agent: Agent }) {
  const [broken, setBroken] = useState(false);
  if (agent.photo && !broken) return <img src={agent.photo} alt="" onError={() => setBroken(true)} className="h-10 w-10 rounded-full object-cover" />;
  const initials = agent.name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
  return (
    <span aria-hidden="true" className="grid h-10 w-10 place-items-center rounded-full bg-brand text-sm font-semibold text-white">
      {initials}
    </span>
  );
}

function Bubble({ side, tone, label, time, faded, children }: { side: "start" | "end"; tone: "bot" | "agent" | "visitor"; label?: string; time?: string; faded?: boolean; children: ReactNode }) {
  return (
    <div className={cn("mb-3 flex flex-col", side === "end" ? "items-end" : "items-start")}>
      {label && <span className="mb-1 px-1 text-[11px] font-medium text-white/40">{label}</span>}
      <div
        dir="auto"
        className={cn(
          "max-w-[86%] whitespace-pre-line break-words px-3.5 py-2.5 text-[14px] leading-relaxed",
          tone === "visitor" && "rounded-2xl rounded-ee-md bg-brand text-white",
          tone === "bot" && "rounded-2xl rounded-es-md bg-white/[0.07] text-white/90",
          tone === "agent" && "rounded-2xl rounded-es-md bg-white text-ink",
          faded && "opacity-60",
        )}
      >
        {children}
      </div>
      {time && <span className="mt-1 px-1 text-[10px] tabular-nums text-white/30">{time}</span>}
    </div>
  );
}

function Chips({ items, onPick, disabled }: { items: Suggestion[]; onPick: (s: Suggestion) => void; disabled?: boolean }) {
  return (
    <div className="flex flex-col items-start gap-1.5">
      {items.map((s) => (
        <button
          key={s.id}
          type="button"
          disabled={disabled}
          onClick={() => onPick(s)}
          dir="auto"
          className="max-w-full rounded-2xl border border-white/15 px-3.5 py-2 text-start text-[13px] leading-snug text-white/85 transition-colors hover:border-brand hover:bg-brand/10 hover:text-white disabled:pointer-events-none disabled:opacity-40"
        >
          {s.question}
        </button>
      ))}
    </div>
  );
}

function ActionButton({ primary, onClick, icon, children }: { primary?: boolean; onClick: () => void; icon?: string; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "inline-flex h-9 items-center gap-2 rounded-full px-3.5 text-[13px] font-medium transition-colors",
        primary ? "bg-brand text-white hover:bg-brand-600" : "border border-white/15 text-white/85 hover:border-white/35 hover:text-white",
      )}
    >
      {icon && <SvgIcon d={icon} className="h-4 w-4" />}
      {children}
    </button>
  );
}

function ContactForm({ token, lang, t, onDone, onCancel }: { token: string | null; lang: Lang; t: (key: string) => string; onDone: (m: Msg[], s: ChatState) => void; onCancel: () => void }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [hp, setHp] = useState("");
  const [sending, setSending] = useState(false);
  const [err, setErr] = useState("");
  const nameRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    nameRef.current?.focus({ preventScroll: true });
  }, []);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const okEmail = !email.trim() || /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[a-z0-9-]{2,}$/i.test(email.trim());
    const okPhone = !phone || isPhone(phone);
    if (name.trim().length < 2 || (!email.trim() && !phone.trim()) || !okEmail || !okPhone || !token) {
      setErr(t("chat.form.invalid"));
      return;
    }
    setSending(true);
    setErr("");
    try {
      const r = await api<{ messages: Msg[]; state: ChatState }>("chat/contact", {
        method: "POST",
        json: { name: name.trim(), email: email.trim(), phone: phone.trim(), website: hp, lang },
        headers: { "X-Chat-Token": token },
      });
      onDone(r.messages, r.state);
    } catch (e2) {
      setErr(e2 instanceof ApiError && e2.status === 422 ? t("chat.form.invalid") : t("chat.error"));
    } finally {
      setSending(false);
    }
  };

  const field = "h-10 w-full rounded-xl border border-white/10 bg-white/[0.06] px-3 text-sm text-white outline-none transition-colors placeholder:text-white/35 focus:border-white/35";
  return (
    <form onSubmit={submit} className="mb-3 rounded-2xl border border-white/10 bg-white/[0.04] p-3.5" noValidate>
      <p className="mb-3 text-[13px] font-semibold">{t("chat.form.title")}</p>
      <div className="space-y-2">
        <input ref={nameRef} className={field} value={name} onChange={(e) => setName(e.target.value)} placeholder={t("chat.form.name")} aria-label={t("chat.form.name")} autoComplete="name" maxLength={120} required />
        <input className={field} type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder={t("chat.form.email")} aria-label={t("chat.form.email")} autoComplete="email" maxLength={190} dir={email ? "ltr" : undefined} />
        <PhoneInput country="auto" lang={lang} value={phone} onChange={setPhone} placeholder={t("chat.form.phone")} aria-label={t("chat.form.phone")} className={cn(field, "focus-within:border-white/35")} inputClassName="placeholder:text-white/35" />
        <input className="hidden" tabIndex={-1} autoComplete="off" value={hp} onChange={(e) => setHp(e.target.value)} name="website" aria-hidden="true" />
      </div>
      <p className="mt-2 text-[11px] text-white/40">{t("chat.form.hint")}</p>
      {err && (
        <p className="mt-2 text-[12px] text-brand-300" role="alert">
          {err}
        </p>
      )}
      <div className="mt-3 flex items-center gap-2">
        <button type="submit" disabled={sending} className="inline-flex h-9 items-center rounded-full bg-brand px-4 text-[13px] font-medium text-white transition-colors hover:bg-brand-600 disabled:opacity-50">
          {t("chat.form.submit")}
        </button>
        <button type="button" onClick={onCancel} className="h-9 rounded-full px-3 text-[13px] text-white/55 hover:text-white">
          {t("chat.form.cancel")}
        </button>
      </div>
    </form>
  );
}
