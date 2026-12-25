import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router";
import { Photo } from "../../components/Photo";
import { ApiError, api } from "../../lib/api";
import type { Lang } from "../../lib/types";
import { cn } from "../../lib/utils";
import { VoicePlayer, canRecord, useRecorder, voiceTime } from "../../lib/voice";
import { useAdmin } from "../context";
import { AiAssist } from "../ai";
import { Badge, Button, Card, Empty, Field, Icon, IconButton, Input, PhoneField, LangTabs, Loading, Modal, PageHeader, SaveBar, Select, Spinner, Textarea, Toggle, useFeedback, useLoad, useUnsavedWarning } from "../ui";
import { FaqLanguages } from "./FaqLanguages";
import { tr, trNode, uiLocale } from "../i18n";
import { timeAgo } from "../notifications";
import { ToLatest } from "../../components/ToLatest";
import { useRowSelect } from "../select";

/* ------------------------------------------------------------------ types */

type Status = "needs_reply" | "open" | "closed" | "all";

type Conv = {
  id: number;
  status: "open" | "closed";
  name: string | null;
  email: string | null;
  phone: string | null;
  lang: string;
  page: string | null;
  country: string | null;
  device: string | null;
  needs_reply: boolean;
  handoff: boolean;
  bot_paused: boolean;
  /** Admin user who accepted the chat. */
  agent_id: number | null;
  agent_name: string;
  unread_admin: number;
  last_message_at: string;
  last_visitor_at: string | null;
  created_at: string;
  online: boolean;
  last_body?: string | null;
  last_sender?: string | null;
  last_agent?: string | null;
  message_count?: number;
};

type Meta = { kind?: string; audio?: number; seconds?: number; /** Who transferred the chat. */ by?: string; suggestions?: { id: number; question: string }[]; link?: string; question?: string; need_contact?: boolean } | null;

type Msg = {
  id: number;
  sender: "visitor" | "bot" | "agent" | "system";
  agent_name: string;
  body: string;
  faq_id: number | null;
  meta: Meta;
  created_at: string;
  matched?: boolean | null;
  /** Visitor messages: the language the visitor was chatting in. */
  lang?: string;
};

type ListData = { items: Conv[]; counts: Record<Status, number> };
type Detail = { item: Conv; messages: Msg[] };
type FaqRow = { id: number; category: string; hits: number; active: boolean } & Record<`question_${ChatLang}` | `answer_${ChatLang}`, string>;

/** Languages the assistant answers in: those of the website and Moroccan Darija ("ary"). */
type ChatLang = Lang | "ary";
const LANGS: ChatLang[] = ["en", "fr", "ar", "ary"];
const LANG_NAMES: Record<string, string> = { en: "English", fr: "Français", ar: "العربية", ary: "الدارجة" };
const langName = (l: string) => LANG_NAMES[l] || l.toUpperCase();
const asLang = (l?: string | null): ChatLang => (l === "fr" || l === "ar" || l === "ary" ? l : "en");
/** Written from right to left. */
const isRtl = (l: string) => l === "ar" || l === "ary";

/* ---------------------------------------------------------------- helpers */

/** API timestamps are UTC without a zone ("2026-12-17 09:30:00"). */
function toDate(s?: string | null): Date | null {
  if (!s) return null;
  const d = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? s : `${s.replace(" ", "T")}Z`);
  return Number.isNaN(d.getTime()) ? null : d;
}

function clock(s?: string | null) {
  const d = toDate(s);
  return d ? d.toLocaleTimeString(uiLocale(), { hour: "2-digit", minute: "2-digit" }) : "";
}

function ago(s?: string | null) {
  const d = toDate(s);
  if (!d) return "—";
  const sec = Math.max(0, (Date.now() - d.getTime()) / 1000);
  if (sec < 60) return tr("now");
  if (sec < 3600) return tr("{n} min", { n: Math.floor(sec / 60) });
  if (sec < 86400) return tr("{n} h", { n: Math.floor(sec / 3600) });
  if (sec < 7 * 86400) return d.toLocaleDateString(uiLocale(), { weekday: "short" });
  return d.toLocaleDateString(uiLocale(), { day: "2-digit", month: "short" });
}

function fullDate(s?: string | null) {
  const d = toDate(s);
  return d ? d.toLocaleString(uiLocale(), { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—";
}

function dayLabel(s: string) {
  const d = toDate(s);
  if (!d) return "";
  const today = new Date();
  const y = new Date(today);
  y.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return tr("Today");
  if (d.toDateString() === y.toDateString()) return tr("Yesterday");
  return d.toLocaleDateString(uiLocale(), { weekday: "long", day: "numeric", month: "long" });
}

const flag = (cc?: string | null) =>
  cc && /^[A-Z]{2}$/i.test(cc) ? String.fromCodePoint(...[...cc.toUpperCase()].map((c) => 0x1f1a5 + c.charCodeAt(0))) : "";

const displayName = (c: Pick<Conv, "id" | "name">) => c.name?.trim() || tr("Visitor #{n}", { n: c.id });

function initials(c: Pick<Conv, "id" | "name">) {
  const n = c.name?.trim();
  if (!n) return "#";
  const p = n.split(/\s+/);
  return ((p[0]?.[0] || "") + (p.length > 1 ? p[p.length - 1][0] : "")).toUpperCase();
}

const waLink = (phone: string) => `https://wa.me/${phone.replace(/[^\d]/g, "")}`;

/** Clickable URLs, e-mails and phone numbers in message bodies. */
function linkify(text: string, linkClass: string): ReactNode[] {
  const re = /(https?:\/\/[^\s<]+[^\s<.,;:!?)\]'"]|[\w.+-]+@[\w-]+\.[\w.-]+[a-z]|\+?\d[\d\s().-]{7,}\d)/gi;
  const out: ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(re)) {
    const v = m[0];
    const i = m.index ?? 0;
    if (i > last) out.push(text.slice(last, i));
    const href = v.startsWith("http") ? v : v.includes("@") ? `mailto:${v}` : `tel:${v.replace(/[^\d+]/g, "")}`;
    out.push(
      <a key={i} href={href} target={v.startsWith("http") ? "_blank" : undefined} rel="noreferrer" className={linkClass} dir="ltr">
        {v}
      </a>,
    );
    last = i + v.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

/** New FAQ entry with the question prefilled in the language it was asked in (the editor opens on that language). */
const newFaqUrl = (text: string, lang?: string | null) => `/admin/faqs/new?question_${asLang(lang)}=${encodeURIComponent(text.trim().slice(0, 250))}&lang=${lang === "ary" ? "ar" : asLang(lang)}`;

/** setInterval that pauses while the tab is hidden and fires again when it becomes visible. */
function usePoll(fn: () => void, ms: number | null) {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    if (ms == null) return;
    const t = window.setInterval(() => {
      if (!document.hidden) ref.current();
    }, ms);
    const vis = () => {
      if (!document.hidden) ref.current();
    };
    document.addEventListener("visibilitychange", vis);
    return () => {
      window.clearInterval(t);
      document.removeEventListener("visibilitychange", vis);
    };
  }, [ms]);
}

/* ------------------------------------------------------------------- page */

const TABS = [
  { id: "inbox", label: "Conversations", icon: "messages" },
  { id: "unanswered", label: "Unanswered questions", icon: "alert" },
  { id: "languages", label: "FAQ languages", icon: "globe" },
  { id: "settings", label: "Assistant settings", icon: "settings" },
] as const;

export default function ChatPage() {
  const [params, setParams] = useSearchParams();
  const { can } = useAdmin();
  const tabs = TABS.filter((t) => t.id === "inbox" || can("chatbot"));
  const tab = (tabs.find((t) => t.id === params.get("tab"))?.id ?? "inbox") as (typeof TABS)[number]["id"];
  const [summary, setSummary] = useState<{ open: number; needs_reply: number; today: number; unanswered_7d: number } | null>(null);

  const loadSummary = useCallback(() => {
    api<typeof summary>("admin/chat/summary")
      .then(setSummary)
      .catch(() => undefined);
  }, []);
  useEffect(loadSummary, [loadSummary]);
  usePoll(loadSummary, 20_000);

  const go = (id: string) => {
    const next = new URLSearchParams(params);
    if (id === "inbox") next.delete("tab");
    else next.set("tab", id);
    if (id !== "inbox") next.delete("c");
    next.delete("missing");
    setParams(next, { replace: true });
  };

  return (
    <>
      <PageHeader
        title={tr("Live chat")}
        description={tr("Conversations from the chat button on the website. The assistant answers general questions from the FAQ; step in whenever a visitor needs a person.")}
        actions={
          <>
            <a href="/en?chat=open" target="_blank" rel="noreferrer" className="inline-flex h-10 items-center gap-2 rounded-lg border border-fg/10 bg-surface px-4 text-sm font-medium hover:bg-fg/[0.03]">
              <Icon name="external" className="h-4 w-4" /> {tr("Open on website")}
            </a>
            {can("website") && (
              <Link to="/admin/faqs" className="inline-flex h-10 items-center gap-2 rounded-lg bg-brand px-4 text-sm font-medium text-white hover:bg-brand-600">
                <Icon name="messages" className="h-4 w-4" /> {tr("Manage FAQ")}
              </Link>
            )}
          </>
        }
      />

      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex max-w-full gap-1 overflow-x-auto rounded-xl bg-fg/[0.05] p-1" role="tablist" aria-label={tr("Live chat")}>
          {tabs.map((t) => {
            const n = t.id === "inbox" ? summary?.needs_reply : t.id === "unanswered" ? summary?.unanswered_7d : 0;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                onClick={() => go(t.id)}
                className={cn("flex shrink-0 items-center gap-2 rounded-lg px-3.5 py-1.5 text-[13px] font-medium transition-colors", tab === t.id ? "bg-surface text-fg shadow-sm" : "text-fg/55 hover:text-fg")}
              >
                <Icon name={t.icon} className="h-4 w-4" />
                {trNode(t.label)}
                {!!n && (
                  <span className={cn("grid h-[18px] min-w-[18px] place-items-center rounded-full px-1 text-[10px] font-bold tabular-nums", t.id === "inbox" ? "bg-brand text-white" : "bg-amber-500/15 text-amber-700 dark:text-amber-300")}>{n}</span>
                )}
              </button>
            );
          })}
        </div>
        {summary && (
          <p className="text-[13px] text-fg/50">
            <span className="font-semibold tabular-nums text-fg">{summary.open}</span> {tr("open ·")} <span className="font-semibold tabular-nums text-fg">{summary.today}</span> {tr("started today")}
          </p>
        )}
      </div>

      {tab === "inbox" && <Inbox onChange={loadSummary} />}
      {tab === "unanswered" && <Unanswered onChange={loadSummary} />}
      {tab === "languages" && <FaqLanguages initialFilter={params.get("missing")} />}
      {tab === "settings" && <ChatSettings />}
    </>
  );
}

/* ------------------------------------------------------------------ inbox */

const FILTERS: { id: Status; label: string }[] = [
  { id: "needs_reply", label: "Needs reply" },
  { id: "open", label: "Open" },
  { id: "closed", label: "Archivées" },
  { id: "all", label: "All" },
];

function Inbox({ onChange }: { onChange: () => void }) {
  const fb = useFeedback();
  const { user } = useAdmin();
  const [params, setParams] = useSearchParams();
  const activeId = Number(params.get("c")) || null;
  const [status, setStatus] = useState<Status>(() => (params.get("c") ? "all" : "open"));
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  const [data, setData] = useState<ListData | null>(null);
  const [failed, setFailed] = useState<unknown>(null);
  const seq = useRef(0);

  useEffect(() => {
    const t = window.setTimeout(() => setQ(search.trim()), 300);
    return () => window.clearTimeout(t);
  }, [search]);

  const load = useCallback(
    async (quiet = false) => {
      const n = ++seq.current;
      try {
        const r = await api<ListData>(`admin/chat/conversations?status=${status}&q=${encodeURIComponent(q)}`);
        if (n === seq.current) {
          setData(r);
          setFailed(null);
        }
      } catch (e) {
        if (!quiet) {
          setFailed(e);
          fb.error(e);
        }
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [status, q],
  );

  useEffect(() => {
    void load();
  }, [load]);
  usePoll(() => void load(true), 10_000);

  const select = (id: number | null) => {
    const next = new URLSearchParams(params);
    if (id) next.set("c", String(id));
    else next.delete("c");
    setParams(next, { replace: !id });
  };

  /** Keep the list in step with the open conversation (unread dot, last message, status). */
  const patchItem = useCallback((c: Conv, last?: Msg) => {
    setData((d) =>
      d
        ? {
            ...d,
            items: d.items.map((x) => (x.id === c.id ? { ...x, ...c, ...(last ? { last_body: last.body, last_sender: last.sender, last_agent: last.agent_name } : {}), message_count: x.message_count } : x)),
          }
        : d,
    );
  }, []);

  const removed = (id: number) => {
    setData((d) => (d ? { ...d, items: d.items.filter((x) => x.id !== id) } : d));
    select(null);
    onChange();
    void load(true);
  };

  const sel = useRowSelect({
    rows: data?.items ?? [],
    path: (c) => `admin/chat/conversations/${c.id}`,
    text: "Les conversations choisies et leurs messages seront supprimés définitivement.",
    swipe: true,
    archive: {
      has: (c) => c.status === "closed",
      set: async (list, on) => {
        try {
          await Promise.all(list.map((c) => api(`admin/chat/conversations/${c.id}`, { method: "PATCH", json: { status: on ? "closed" : "open" } })));
        } finally {
          onChange();
          await load(true);
        }
      },
    },
    onDeleted: (ids) => {
      setData((d) => (d ? { ...d, items: d.items.filter((x) => !ids.has(x.id)) } : d));
      if (activeId && ids.has(activeId)) select(null);
      onChange();
      void load(true);
    },
  });

  if (!data && !failed) return <Loading />;
  if (!data) return <Empty icon="alert" title={tr("Live chat is not available")} text={tr("The chat module could not be loaded on this server. It needs the Node.js API (Vercel) and its database.")} />;

  const items = data.items;

  return (
    <div className="grid h-[calc(100dvh-250px)] min-h-[560px] grid-cols-[minmax(0,1fr)] overflow-hidden rounded-2xl border border-fg/[0.07] bg-surface shadow-[0_1px_2px_rgba(0,0,0,0.03)] lg:grid-cols-[340px_minmax(0,1fr)]">
      {sel.bar}
      {/* conversation list */}
      <div className={cn("flex min-h-0 flex-col border-fg/[0.07] lg:border-e", !!activeId && "hidden lg:flex")}>
        <div className="space-y-2 border-b border-fg/[0.06] p-3">
          <div className="relative">
            <Icon name="search" className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-fg/35" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={tr("Search name, e-mail, message…")} className="h-9 ps-9" aria-label={tr("Search conversations")} />
          </div>
          <div className="flex gap-1 overflow-x-auto">
            {FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setStatus(f.id)}
                aria-pressed={status === f.id}
                className={cn("inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[12.5px] font-medium", status === f.id ? "bg-ink text-white" : "text-fg/55 hover:bg-fg/5")}
              >
                {trNode(f.label)}
                <span className={cn("tabular-nums", status === f.id ? "text-white/60" : f.id === "needs_reply" && data.counts.needs_reply ? "font-bold text-brand" : "text-fg/35")}>{data.counts[f.id]}</span>
              </button>
            ))}
          </div>
        </div>
        <ul className="min-h-0 flex-1 overflow-y-auto" aria-label={tr("Conversations")}>
          {items.map((c) => (
            <li key={c.id} {...sel.row(c)}>
              <button
                type="button"
                onClick={() => select(c.id)}
                aria-current={activeId === c.id ? "true" : undefined}
                className={cn("flex w-full items-start gap-3 border-b border-fg/[0.05] px-3.5 py-3 text-start transition-colors", activeId === c.id ? "bg-brand/[0.06]" : "hover:bg-fg/[0.02]")}
              >
                <Avatar conv={c} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-2">
                    <span className={cn("truncate text-sm", c.unread_admin > 0 ? "font-semibold" : "font-medium")}>
                      {displayName(c)}
                      {c.country && <span className="ms-1.5 text-xs">{flag(c.country)}</span>}
                    </span>
                    <span className="shrink-0 text-[11px] tabular-nums text-fg/40">{ago(c.last_message_at)}</span>
                  </span>
                  <span className={cn("mt-0.5 line-clamp-2 text-[13px]", c.unread_admin > 0 ? "text-fg/80" : "text-fg/50")} dir="auto">
                    {c.last_sender === "agent" ? (c.agent_id && c.agent_id !== user?.id ? `${c.last_agent || c.agent_name} : ` : tr("You: ")) : c.last_sender === "bot" ? tr("Assistant: ") : ""}
                    {c.last_body || "—"}
                  </span>
                  <span className="mt-1.5 flex flex-wrap items-center gap-1">
                    {c.needs_reply && c.status === "open" && <Badge tone="red">{tr("Needs reply")}</Badge>}
                    {c.status === "closed" && <Badge>{tr("Archivée")}</Badge>}
                    {c.agent_id ? (
                      <Badge tone="green">{c.agent_id === user?.id ? tr("With you") : tr("With {name}", { name: c.agent_name })}</Badge>
                    ) : (
                      c.bot_paused && c.status === "open" && <Badge tone="green">{tr("With team")}</Badge>
                    )}
                    <span className="text-[11px] text-fg/35">{langName(c.lang)}</span>
                  </span>
                </span>
                {c.unread_admin > 0 && (
                  <span className="mt-1 grid h-5 min-w-5 shrink-0 place-items-center rounded-full bg-brand px-1.5 text-[11px] font-bold text-white" aria-label={tr("{n} unread", { n: c.unread_admin })}>
                    {c.unread_admin}
                  </span>
                )}
              </button>
            </li>
          ))}
          {items.length === 0 && (
            <li className="px-6 py-14 text-center">
              <Icon name="messages" className="mx-auto mb-3 h-7 w-7 text-fg/25" />
              <p className="text-sm font-medium">{q ? tr("No conversation matches your search") : status === "needs_reply" ? tr("Nobody is waiting for a reply") : tr("No conversations yet")}</p>
              <p className="mt-1 text-xs text-fg/45">{q || status === "needs_reply" ? "" : tr("Chats started from the website will appear here.")}</p>
            </li>
          )}
        </ul>
      </div>

      {/* thread */}
      <div className={cn("min-h-0 min-w-0", !activeId && "hidden lg:block")}>
        {activeId ? (
          <Thread key={activeId} id={activeId} onBack={() => select(null)} onPatch={patchItem} onRemoved={removed} onChange={onChange} />
        ) : (
          <div className="grid h-full place-items-center p-10 text-center">
            <div>
              <div className="mx-auto mb-4 grid h-12 w-12 place-items-center rounded-full bg-fg/[0.04] text-fg/40">
                <Icon name="messages" className="h-6 w-6" />
              </div>
              <p className="font-semibold">{tr("Select a conversation")}</p>
              <p className="mt-1 max-w-xs text-sm text-fg/50">{tr("Replies appear instantly in the visitor's chat window. If they have left, they also get your reply by e-mail.")}</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function Avatar({ conv, size = "md" }: { conv: Conv; size?: "md" | "lg" }) {
  return (
    <span className={cn("relative grid shrink-0 place-items-center rounded-full bg-fg/[0.07] font-semibold text-fg/70", size === "lg" ? "h-14 w-14 text-lg" : "h-9 w-9 text-[13px]")}>
      {initials(conv)}
      {conv.online && <span className={cn("absolute bottom-0 end-0 rounded-full border-2 border-surface bg-emerald-500", size === "lg" ? "h-3.5 w-3.5" : "h-2.5 w-2.5")} title={tr("Online now")} />}
    </span>
  );
}

/* ----------------------------------------------------------------- thread */

function Thread({ id, onBack, onPatch, onRemoved, onChange }: { id: number; onBack: () => void; onPatch: (c: Conv, last?: Msg) => void; onRemoved: (id: number) => void; onChange: () => void }) {
  const fb = useFeedback();
  const { user } = useAdmin();
  const [item, setItem] = useState<Conv | null>(null);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [showInfo, setShowInfo] = useState(false);
  const [transferring, setTransferring] = useState(false);
  const lastId = useRef(0);
  const scroller = useRef<HTMLDivElement>(null);
  const stick = useRef(true);

  const merge = useCallback((list: Msg[]) => {
    if (!list.length) return;
    setMsgs((prev) => {
      const seen = new Set(prev.map((m) => m.id));
      const add = list.filter((m) => !seen.has(m.id));
      return add.length ? [...prev, ...add] : prev;
    });
    lastId.current = Math.max(lastId.current, ...list.map((m) => m.id));
  }, []);

  const load = useCallback(
    async (initial = false) => {
      try {
        const r = await api<Detail>(`admin/chat/conversations/${id}?read=1&after=${initial ? 0 : lastId.current}`);
        setItem(r.item);
        merge(r.messages);
        const last = r.messages[r.messages.length - 1];
        onPatch(r.item, last);
        if (initial || r.messages.length) onChange();
      } catch (e) {
        if (initial) {
          setError(true);
          fb.error(e);
        }
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [id, merge],
  );

  useEffect(() => {
    void load(true);
  }, [load]);
  usePoll(() => void load(), 4_000);

  // Keep the view pinned to the newest message unless the user scrolled up.
  useLayoutEffect(() => {
    const el = scroller.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [msgs]);

  const patch = async (body: Partial<Pick<Conv, "status" | "needs_reply" | "bot_paused">>, label: string, done?: string) => {
    setBusy(label);
    try {
      const r = await api<{ item: Conv }>(`admin/chat/conversations/${id}`, { method: "PATCH", json: body });
      setItem(r.item);
      onPatch(r.item);
      onChange();
      if (done) fb.success(done);
    } catch (e) {
      fb.error(e);
    } finally {
      setBusy(null);
    }
  };

  /** Take the chat: the visitor sees who is with them. From a colleague, after a confirmation. */
  const accept = async () => {
    if (!item) return;
    const from = item.agent_id && item.agent_id !== user?.id ? item.agent_id : null;
    if (from) {
      const ok = await fb.confirm({ title: "Take over this chat?", text: tr("{name} has this chat. The visitor will see that you are with them now.", { name: item.agent_name }), confirmLabel: "Take over" });
      if (!ok) return;
    }
    setBusy("accept");
    try {
      const r = await api<{ messages: Msg[]; item: Conv }>(`admin/chat/conversations/${id}/accept`, { method: "POST", json: { from } });
      stick.current = true;
      merge(r.messages);
      setItem(r.item);
      onPatch(r.item, r.messages[r.messages.length - 1]);
      onChange();
    } catch (e) {
      fb.error(e);
      void load();
    } finally {
      setBusy(null);
    }
  };

  const remove = async () => {
    if (!item) return;
    const ok = await fb.confirm({ title: "Delete this conversation?", text: `The whole conversation with ${displayName(item)} will be permanently deleted.`, confirmLabel: "Delete", danger: true });
    if (!ok) return;
    try {
      await api(`admin/chat/conversations/${id}`, { method: "DELETE" });
      fb.success("Conversation deleted");
      onRemoved(id);
    } catch (e) {
      fb.error(e);
    }
  };

  const sent = (r: { messages: Msg[]; item: Conv; emailed: boolean }) => {
    stick.current = true;
    merge(r.messages);
    setItem(r.item);
    onPatch(r.item, r.messages[r.messages.length - 1]);
    onChange();
    if (r.emailed) fb.success(`Reply sent — also e-mailed to ${r.item.email}`);
  };

  if (error) return <div className="grid h-full place-items-center p-10 text-sm text-fg/45">{tr("This conversation could not be loaded.")}</div>;
  if (!item) return <Loading />;

  const lang = asLang(item.lang);

  return (
    <div className="flex h-full min-h-0">
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        {/* header */}
        <header className="flex items-center gap-3 border-b border-fg/[0.06] px-4 py-3 sm:px-5">
          <IconButton icon="back" label={tr("All conversations")} onClick={onBack} className="lg:hidden" />
          <Avatar conv={item} />
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold">{displayName(item)}</p>
            <p className="truncate text-xs text-fg/45">
              {item.online ? <span className="font-medium text-emerald-700 dark:text-emerald-400">{tr("Online now")}</span> : <>{item.last_visitor_at ? tr("Last seen {when}", { when: timeAgo(item.last_visitor_at) }) : tr("Last seen")}</>}
              {" · "}
              {item.agent_id ? (item.agent_id === user?.id ? tr("With you") : tr("With {name}", { name: item.agent_name })) : item.bot_paused ? tr("Assistant paused") : tr("Assistant answering")}
            </p>
          </div>
          <div className="flex items-center gap-1">
            {item.needs_reply && item.status === "open" && (
              <span className="hidden sm:block xl:hidden 2xl:block">
                <Button size="sm" variant="ghost" icon="check" loading={busy === "handled"} onClick={() => void patch({ needs_reply: false }, "handled", "Marked as handled")}>
                  {tr("Mark handled")}
                </Button>
              </span>
            )}
            {item.status === "open" ? (
              <Button size="sm" loading={busy === "close"} onClick={() => void patch({ status: "closed" }, "close", "Conversation archivée")}>
                {tr("Archiver")}
              </Button>
            ) : (
              <Button size="sm" icon="refresh" loading={busy === "reopen"} onClick={() => void patch({ status: "open" }, "reopen", "Conversation sortie des archives")}>
                {tr("Désarchiver")}
              </Button>
            )}
            {(!item.agent_id || item.agent_id === user?.id || user?.role === "admin") && <IconButton icon="convert" label={tr("Transfer to a colleague")} onClick={() => setTransferring(true)} />}
            <IconButton icon="idcard" label={tr("Visitor details")} onClick={() => setShowInfo((v) => !v)} className={cn("xl:hidden", showInfo && "bg-fg/5 text-fg")} />
            <IconButton icon="trash" label={tr("Delete conversation")} onClick={() => void remove()} className="hover:text-brand" />
          </div>
        </header>

        {showInfo && (
          <div className="max-h-[45%] overflow-y-auto border-b border-fg/[0.06] bg-raised xl:hidden">
            <VisitorInfo item={item} busy={busy} patch={patch} compact />
          </div>
        )}

        {/* messages */}
        <div className="relative flex min-h-0 flex-1 flex-col">
          <div
            ref={scroller}
            onScroll={(e) => {
              const el = e.currentTarget;
              stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
            }}
            data-no-pull=""
            className="min-h-0 flex-1 space-y-3 overflow-y-auto bg-canvas/50 px-4 py-5 sm:px-6"
            data-lenis-prevent
            aria-live="polite"
          >
            {msgs.map((m, i) => {
              const prev = msgs[i - 1];
              const newDay = !prev || dayLabel(prev.created_at) !== dayLabel(m.created_at);
              return (
                <div key={m.id}>
                  {newDay && (
                    <div className="my-2 text-center">
                      <span className="rounded-full bg-fg/[0.05] px-2.5 py-1 text-[11px] font-medium text-fg/45">{dayLabel(m.created_at)}</span>
                    </div>
                  )}
                  <Bubble m={m} lang={lang} conv={id} />
                </div>
              );
            })}
            {msgs.length === 0 && <p className="py-10 text-center text-sm text-fg/40">{tr("No messages.")}</p>}
          </div>
          <ToLatest list={scroller} label={tr("Derniers messages")} />
        </div>

        {item.agent_id !== user?.id && (
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-fg/[0.06] bg-raised px-4 py-2.5 text-[13px]">
            <span className="min-w-0 flex-1 text-fg/65">
              {item.agent_id ? tr("{name} has this chat.", { name: item.agent_name }) : tr("Nobody has this chat yet. Accept it and the visitor sees your name.")}
            </span>
            <Button size="sm" variant={item.agent_id ? "secondary" : "primary"} loading={busy === "accept"} onClick={() => void accept()}>
              {item.agent_id ? tr("Take over") : tr("Accept chat")}
            </Button>
          </div>
        )}
        {(!item.agent_id || item.agent_id === user?.id) && <Composer conv={item} msgs={msgs} onSent={sent} onRefused={() => void load()} />}
      </div>

      <aside className="hidden w-[280px] shrink-0 overflow-y-auto border-s border-fg/[0.07] xl:block">
        <VisitorInfo item={item} busy={busy} patch={patch} />
      </aside>
      {transferring && (
        <TransferModal
          conv={item}
          onClose={() => setTransferring(false)}
          onDone={(r) => {
            setTransferring(false);
            stick.current = true;
            merge(r.messages);
            setItem(r.item);
            onPatch(r.item, r.messages[r.messages.length - 1]);
            onChange();
            fb.success(tr("Chat transferred to {name}", { name: r.item.agent_name }));
          }}
          onRefused={() => void load()}
        />
      )}
    </div>
  );
}

type Colleague = { id: number; name: string; photo: string; title: Record<Lang, string> };

/** Hand the chat to the colleague whose speciality it is: they are notified and the visitor sees their name. */
function TransferModal({ conv, onClose, onDone, onRefused }: { conv: Conv; onClose: () => void; onDone: (r: { messages: Msg[]; item: Conv }) => void; onRefused: () => void }) {
  const fb = useFeedback();
  const { user } = useAdmin();
  const { data } = useLoad<{ items: Colleague[] }>("admin/chat/agents");
  const [busy, setBusy] = useState(0);
  const list = data?.items.filter((a) => a.id !== conv.agent_id && a.id !== user?.id) ?? [];
  const lang = asLang(uiLocale().slice(0, 2)) as Lang;

  const transfer = async (to: number) => {
    setBusy(to);
    try {
      onDone(await api(`admin/chat/conversations/${conv.id}/transfer`, { method: "POST", json: { to } }));
    } catch (e) {
      fb.error(e);
      setBusy(0);
      if (e instanceof ApiError && e.data?.error === "chat_taken") {
        onRefused();
        onClose();
      }
    }
  };

  return (
    <Modal open onClose={onClose} title={tr("Transfer this chat")} size="sm">
      {!data ? (
        <Loading />
      ) : (
        <>
          <p className="mb-3 text-sm text-fg/55">{tr("Your colleague gets a notification, and the visitor sees who continues with them.")}</p>
          <ul className="-mx-2">
            {list.map((a) => (
              <li key={a.id}>
                <button type="button" disabled={!!busy} onClick={() => void transfer(a.id)} className="flex w-full items-center gap-3 rounded-xl px-2 py-2.5 text-start hover:bg-fg/[0.04] disabled:opacity-50">
                  <Photo
                    src={a.photo}
                    className="h-10 w-10 shrink-0 rounded-full object-cover"
                    fallback={<span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-fg/[0.07] text-sm font-semibold text-fg/70">{initials(a)}</span>}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{a.name}</span>
                    <span className="block truncate text-xs text-fg/50">{a.title[lang] || a.title.fr || a.title.en}</span>
                  </span>
                  {busy === a.id ? <Spinner className="h-4 w-4" /> : <Icon name="chevronRight" className="h-4 w-4 text-fg/35 rtl:-scale-x-100" />}
                </button>
              </li>
            ))}
          </ul>
          <p className={cn("text-[13px] text-fg/50", list.length > 0 && "mt-3 border-t border-fg/[0.06] pt-3")}>
            {tr("Only colleagues with an account that opens the live chat are listed.")}{" "}
            {user?.role === "admin" && (
              <Link to="/admin/users" className="font-medium text-brand hover:underline">
                {tr("Add an account")}
              </Link>
            )}
          </p>
        </>
      )}
    </Modal>
  );
}

const KIND_NOTE: Record<string, string> = {
  answer: "Answered from the FAQ",
  suggest: "Suggested FAQ answers",
  fallback: "No FAQ answer — offered the team",
  handoff: "Asked for contact details",
  handoff_done: "Team notified",
  smalltalk: "Small talk",
  lang: "Visitor switched language",
};

/** Link to a FAQ answer; plain text for roles that cannot open the FAQ. */
function FaqLink({ id, className, children }: { id: number; className: string; children: ReactNode }) {
  const { can } = useAdmin();
  return can("website") ? (
    <Link to={`/admin/faqs/${id}`} className={className}>
      {children}
    </Link>
  ) : (
    <span className={className.replace(/ ?hover:\S+/g, "")}>{children}</span>
  );
}

function Bubble({ m, lang, conv }: { m: Msg; lang: ChatLang; conv: number }) {
  const { can } = useAdmin();
  if (m.sender === "system") {
    return (
      <div className="flex items-center gap-3 py-1 text-[11.5px] text-fg/40">
        <span className="h-px flex-1 bg-fg/[0.08]" />
        <span>
          {m.meta?.kind === "transferred" ? (
            <>
              {tr("{from} transferred the chat to {name}", { from: m.meta.by ?? "", name: m.agent_name })} · {clock(m.created_at)}
            </>
          ) : (
            <>
              <span className="font-semibold text-fg/60">{m.agent_name || m.body}</span> {tr("joined ·")} {clock(m.created_at)}
            </>
          )}
        </span>
        <span className="h-px flex-1 bg-fg/[0.08]" />
      </div>
    );
  }

  const mine = m.sender !== "visitor";
  const kind = m.meta?.kind || "";

  return (
    <div className={cn("flex flex-col", mine ? "items-end" : "items-start")}>
      <div
        className={cn(
          "max-w-[min(560px,85%)] whitespace-pre-wrap break-words rounded-2xl px-3.5 py-2.5 text-[14px] leading-relaxed",
          m.sender === "visitor" && "rounded-ss-md bg-surface text-fg shadow-[0_1px_2px_rgba(0,0,0,0.05)] ring-1 ring-fg/[0.07]",
          m.sender === "bot" && "rounded-se-md border border-dashed border-fg/[0.14] bg-raised text-fg/75",
          m.sender === "agent" && "rounded-se-md bg-brand text-white",
        )}
        dir="auto"
      >
        {m.meta?.audio ? (
          <VoicePlayer path={`admin/chat/conversations/${conv}/audio/${m.meta.audio}`} seconds={m.meta.seconds ?? 0} play={tr("Play")} pause={tr("Pause")} />
        ) : (
          linkify(m.body, m.sender === "agent" ? "underline underline-offset-2" : "text-brand underline-offset-2 hover:underline")
        )}
        {m.sender === "bot" && !!m.meta?.suggestions?.length && (
          <span className="mt-2 flex flex-wrap gap-1.5">
            {m.meta.suggestions.map((s) => (
              <FaqLink key={s.id} id={s.id} className="rounded-full border border-fg/10 bg-surface px-2.5 py-1 text-[12px] text-fg/70 hover:border-brand/40 hover:text-brand">
                {s.question}
              </FaqLink>
            ))}
          </span>
        )}
      </div>
      <div className={cn("mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 px-1 text-[11px] text-fg/40", mine && "justify-end")}>
        {m.sender === "bot" && (
          <span className="inline-flex items-center gap-1">
            <Icon name="bot" className="h-3 w-3" /> {tr("Assistant")}
            {kind && KIND_NOTE[kind] && <> · {tr(KIND_NOTE[kind])}</>}
            {m.faq_id && (
              <>
                {" · "}
                <FaqLink id={m.faq_id} className="text-fg/55 underline-offset-2 hover:text-brand hover:underline">
                  {m.meta?.question || `FAQ #${m.faq_id}`}
                </FaqLink>
              </>
            )}
          </span>
        )}
        {m.sender === "agent" && <span className="font-medium text-fg/55">{m.agent_name}</span>}
        <span className="tabular-nums" title={fullDate(m.created_at)}>
          {clock(m.created_at)}
        </span>
        {m.sender === "visitor" && m.lang && m.lang !== lang && (
          <span className="rounded bg-fg/[0.06] px-1.5 py-px text-[10px] font-semibold text-fg/55" title={`Written in ${langName(m.lang)}`}>
            {langName(m.lang)}
          </span>
        )}
        {m.sender === "visitor" && m.matched === false && (
          <>
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 font-semibold text-amber-700 dark:text-amber-300">
              <Icon name="alert" className="h-3 w-3" /> {tr("Not in the FAQ")}
            </span>
            {can("website") && (
              <Link to={newFaqUrl(m.body, m.lang || lang)} className="inline-flex items-center gap-1 font-medium text-brand hover:underline">
                <Icon name="plus" className="h-3 w-3" /> {tr("Create FAQ")}
              </Link>
            )}
          </>
        )}
      </div>
    </div>
  );
}

/* --------------------------------------------------------------- visitor */

function VisitorInfo({
  item,
  busy,
  patch,
  compact = false,
}: {
  item: Conv;
  busy: string | null;
  patch: (body: Partial<Pick<Conv, "status" | "needs_reply" | "bot_paused">>, label: string, done?: string) => Promise<void>;
  compact?: boolean;
}) {
  const rows: [string, ReactNode][] = [
    ["Language", LANG_NAMES[item.lang] || item.lang?.toUpperCase()],
    ["Country", item.country ? `${flag(item.country)} ${item.country.toUpperCase()}` : null],
    ["Device", item.device ? item.device[0].toUpperCase() + item.device.slice(1) : null],
    [
      "Page",
      item.page ? (
        <a href={item.page} target="_blank" rel="noreferrer" className="break-all text-brand hover:underline" dir="ltr">
          {item.page}
        </a>
      ) : null,
    ],
    ["Started", fullDate(item.created_at)],
    ["Last message", fullDate(item.last_message_at)],
  ];

  return (
    <div className={cn("space-y-5", compact ? "p-4" : "p-5")}>
      {!compact && (
        <div className="flex flex-col items-center text-center">
          <Avatar conv={item} size="lg" />
          <p className="mt-3 font-semibold">{displayName(item)}</p>
          <p className="text-xs text-fg/45">{item.online ? tr("Online now") : item.last_visitor_at ? tr("Last seen {when}", { when: fullDate(item.last_visitor_at) }) : tr("Visitor")}</p>
        </div>
      )}

      <div>
        <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-fg/40">{tr("Contact")}</p>
        {item.email || item.phone ? (
          <div className="space-y-1.5 text-sm">
            {item.email && (
              <a href={`mailto:${item.email}`} className="flex items-center gap-2 break-all hover:text-brand">
                <Icon name="mail" className="h-4 w-4 shrink-0 text-fg/40" /> {item.email}
              </a>
            )}
            {item.phone && (
              <>
                <a href={`tel:${item.phone.replace(/[^\d+]/g, "")}`} className="flex items-center gap-2 hover:text-brand" dir="ltr">
                  <Icon name="phone" className="h-4 w-4 shrink-0 text-fg/40" /> {item.phone}
                </a>
                <a href={waLink(item.phone)} target="_blank" rel="noreferrer" className="flex items-center gap-2 text-emerald-700 hover:underline dark:text-emerald-400">
                  <Icon name="whatsapp" className="h-4 w-4 shrink-0" /> {tr("WhatsApp")}
                </a>
              </>
            )}
          </div>
        ) : (
          <p className="text-[13px] text-fg/45">{tr("No contact details yet. The visitor is asked for them when they request the team.")}</p>
        )}
      </div>

      <dl className={cn("grid gap-x-4 gap-y-3 text-sm", compact ? "grid-cols-2 sm:grid-cols-3" : "")}>
        {rows.map(([k, v]) =>
          v ? (
            <div key={k} className="min-w-0">
              <dt className="text-xs text-fg/45">{tr(k)}</dt>
              <dd className="mt-0.5 font-medium">{v}</dd>
            </div>
          ) : null,
        )}
      </dl>

      <div className="space-y-4 border-t border-fg/[0.06] pt-4">
        <Toggle
          checked={!item.bot_paused}
          onChange={(v) => void patch({ bot_paused: !v }, "bot", v ? "The assistant answers again" : "Assistant paused")}
          label={tr("Assistant answers")}
          hint={item.bot_paused ? tr("Paused: the team is handling this chat.") : tr("Pauses automatically when you reply.")}
        />
        <Toggle checked={item.needs_reply} onChange={(v) => void patch({ needs_reply: v }, "flag", v ? "Flagged as needing a reply" : "Marked as handled")} label={tr("Needs a reply")} hint={tr("Shown in the Needs reply filter.")} />
        {busy && (
          <p className="flex items-center gap-2 text-xs text-fg/45">
            <Spinner className="h-3.5 w-3.5" /> {tr("Saving…")}
          </p>
        )}
      </div>
    </div>
  );
}

/* --------------------------------------------------------------- composer */

/** The end of a conversation as plain text, for the AI reply suggestion. */
function chatTranscript(msgs: Msg[]) {
  const who: Record<Msg["sender"], string> = { visitor: "Visitor", bot: "Assistant (FAQ bot)", agent: "PSIPROD team", system: "System" };
  const lines = msgs.filter((m) => m.sender !== "system" && m.body.trim()).map((m) => `${who[m.sender]}: ${m.body.replace(/\s+/g, " ").trim()}`);
  let out = "";
  for (let i = lines.length - 1; i >= 0 && out.length < 2800; i--) out = `${lines[i]}\n${out}`;
  return out.trim();
}

function Composer({ conv, msgs, onSent, onRefused }: { conv: Conv; msgs: Msg[]; onRefused: () => void; onSent: (r: { messages: Msg[]; item: Conv; emailed: boolean }) => void }) {
  const fb = useFeedback();
  const { user } = useAdmin();
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [picker, setPicker] = useState(false);
  const ref = useRef<HTMLTextAreaElement>(null);
  const draftKey = `psi_chat_draft_${conv.id}`;
  const recorder = useRecorder((denied) => fb.error(tr(denied ? "The microphone is blocked. Allow it in your browser, then try again." : "The microphone could not be used.")));

  useEffect(() => {
    setText(sessionStorage.getItem(draftKey) || "");
  }, [draftKey]);

  useEffect(() => {
    if (text) sessionStorage.setItem(draftKey, text);
    else sessionStorage.removeItem(draftKey);
    const el = ref.current;
    if (el) {
      el.style.height = "auto";
      el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
    }
  }, [text, draftKey]);

  const send = async () => {
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    try {
      const r = await api<{ messages: Msg[]; item: Conv; emailed: boolean }>(`admin/chat/conversations/${conv.id}/reply`, { method: "POST", json: { body } });
      setText("");
      onSent(r);
      ref.current?.focus();
    } catch (e) {
      fb.error(e);
      // A colleague accepted it meanwhile: show who has it.
      if (e instanceof ApiError && e.data?.error === "chat_taken") onRefused();
    } finally {
      setSending(false);
    }
  };

  /** Voice reply: the recording is kept until it is sent. */
  const sendVoice = async () => {
    if (sending) return;
    setSending(true);
    try {
      const audio = await recorder.finish();
      if (!audio) return;
      const r = await api<{ messages: Msg[]; item: Conv; emailed: boolean }>(`admin/chat/conversations/${conv.id}/reply`, { method: "POST", json: { audio } });
      recorder.cancel();
      onSent(r);
    } catch (e) {
      fb.error(e);
      if (e instanceof ApiError && e.data?.error === "chat_taken") onRefused();
    } finally {
      setSending(false);
    }
  };

  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void send();
    }
  };

  const insert = (s: string) => {
    const el = ref.current;
    setText((t) => {
      if (!el || !t) return s;
      const a = el.selectionStart ?? t.length;
      const b = el.selectionEnd ?? t.length;
      return t.slice(0, a) + s + t.slice(b);
    });
    setPicker(false);
    window.setTimeout(() => ref.current?.focus(), 0);
  };

  return (
    <div className="@container relative border-t border-fg/[0.06] bg-surface p-3 sm:p-4">
      {conv.status === "closed" && <p className="mb-2 text-xs text-fg/45">{tr("Cette conversation est archivée. Envoyer une réponse la remet dans les conversations ouvertes.")}</p>}
      {picker && <FaqPicker lang={asLang(conv.lang)} onPick={insert} onClose={() => setPicker(false)} />}
      {recorder.status !== "idle" && (
        <div className="flex items-center gap-2 rounded-xl border border-brand/50 bg-surface p-1.5">
          <IconButton icon="trash" label={tr("Delete the recording")} onClick={recorder.cancel} disabled={sending} className="h-9 w-9 shrink-0" />
          <span className="flex min-w-0 flex-1 items-center gap-2 text-sm" role="status">
            <span className={cn("h-2.5 w-2.5 shrink-0 rounded-full bg-brand", recorder.status === "recording" && "animate-pulse")} aria-hidden="true" />
            {tr(recorder.status === "recording" ? "Recording…" : "Ready to send")}
          </span>
          <span className="text-sm tabular-nums text-fg/60">{voiceTime(recorder.seconds)}</span>
          <Button variant="primary" size="sm" icon="reply" loading={sending} onClick={() => void sendVoice()} className="h-9 shrink-0">
            {tr("Send")}
          </Button>
        </div>
      )}
      <div className={cn(recorder.status !== "idle" && "hidden", "flex flex-wrap items-end gap-2 rounded-xl border border-fg/[0.12] bg-surface p-1.5 transition-[border-color,box-shadow] focus-within:border-brand focus-within:shadow-[0_0_0_3px_rgba(237,33,35,0.12)]")}>
        <IconButton icon="texts" label={tr("Insert an FAQ answer")} onClick={() => setPicker((v) => !v)} className={cn("h-9 w-9 shrink-0", picker && "bg-fg/5 text-fg")} aria-expanded={picker} />
        <AiAssist
          field="chat_reply"
          label={tr("Réponse au visiteur")}
          lang={conv.lang === "ary" ? "ar" : (asLang(conv.lang) as Lang)}
          value={text}
          resource="live_chat"
          personal
          up
          alignStart
          multiline
          className="self-center"
          context={() => ({ visitor: displayName(conv), page: conv.page || "", conversation: chatTranscript(msgs) })}
          onApply={(t) => {
            setText(t);
            requestAnimationFrame(() => ref.current?.focus());
          }}
        />
        <textarea
          ref={ref}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKey}
          rows={1}
          dir="auto"
          maxLength={4000}
          placeholder={tr("Reply to {visitor} as {name}…", { visitor: displayName(conv), name: user?.name || "PSIPROD" })}
          aria-label={tr("Reply")}
          // Narrow column: the text gets its own line above the buttons.
          className="max-h-[200px] min-h-9 min-w-0 flex-1 resize-none bg-transparent @max-lg:order-first @max-lg:basis-full px-1.5 py-2 text-sm leading-relaxed text-fg outline-none placeholder:text-fg/35"
        />
        {!text.trim() && canRecord() && <IconButton icon="mic" label={tr("Record a voice message")} onClick={() => void recorder.start()} disabled={sending} className="h-9 w-9 shrink-0 @max-lg:ms-auto" />}
        <Button variant="primary" size="sm" icon="reply" loading={sending} disabled={!text.trim()} onClick={() => void send()} className={cn("h-9 shrink-0", (text.trim() || !canRecord()) && "@max-lg:ms-auto")}>
          {tr("Send")}
        </Button>
      </div>
      <p className="mt-1.5 hidden px-1 text-[11px] text-fg/40 sm:block">
        <kbd className="font-sans font-semibold">{tr("Enter")}</kbd> {tr("to send ·")} <kbd className="font-sans font-semibold">{tr("Shift + Enter")}</kbd> {tr("for a new line")}
        {conv.email && !conv.online && <> {tr("· the visitor is away: your reply is also e-mailed to")} {conv.email}</>}
      </p>
    </div>
  );
}

function FaqPicker({ lang, onPick, onClose }: { lang: ChatLang; onPick: (s: string) => void; onClose: () => void }) {
  const { data, loading } = useLoad<{ items: FaqRow[] }>("admin/chat/faqs");
  const [q, setQ] = useState("");
  const [l, setL] = useState<ChatLang>(lang);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) onClose();
    };
    const onEsc = (e: globalThis.KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onEsc);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onEsc);
    };
  }, [onClose]);

  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (data?.items ?? []).filter((f) => !s || LANGS.some((x) => `${f[`question_${x}`]} ${f[`answer_${x}`]} ${f.category}`.toLowerCase().includes(s)));
  }, [data, q]);

  return (
    <div ref={box} className="absolute inset-x-3 bottom-full z-20 mb-2 flex max-h-[min(440px,60vh)] flex-col overflow-hidden rounded-2xl border border-fg/[0.08] bg-surface shadow-2xl sm:inset-x-4">
      <div className="flex items-center gap-2 border-b border-fg/[0.06] p-2.5">
        <div className="relative flex-1">
          <Icon name="search" className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-fg/35" />
          <Input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={tr("Search the FAQ…")} className="h-9 ps-9" aria-label={tr("Search the FAQ")} />
        </div>
        <div className="flex rounded-lg bg-fg/[0.05] p-0.5">
          {LANGS.map((x) => (
            <button key={x} type="button" onClick={() => setL(x)} aria-pressed={l === x} className={cn("rounded-md px-2 py-1 text-[11px] font-semibold", l === x ? "bg-surface text-fg shadow-sm" : "text-fg/45")}>
              {x === "ary" ? LANG_NAMES.ary : x.toUpperCase()}
            </button>
          ))}
        </div>
        <IconButton icon="x" label={tr("Close")} onClick={onClose} />
      </div>
      <ul className="min-h-0 flex-1 overflow-y-auto p-1.5" data-lenis-prevent>
        {loading && !data && (
          <li className="flex justify-center p-6">
            <Spinner />
          </li>
        )}
        {list.map((f) => {
          const answer = f[`answer_${l}`] || (l === "ary" && f.answer_ar) || f.answer_en;
          return (
            <li key={f.id}>
              <button type="button" onClick={() => onPick(answer)} className="w-full rounded-xl px-3 py-2.5 text-start hover:bg-fg/[0.04]" dir={isRtl(l) ? "rtl" : "ltr"}>
                <span className="flex items-center gap-2 text-[13px] font-semibold">
                  <span className={cn("truncate", l === "ar" && "font-arabic")}>{f[`question_${l}`] || f.question_en}</span>
                  {!f.active && <Badge>{tr("Inactive")}</Badge>}
                </span>
                <span className={cn("mt-0.5 line-clamp-2 text-xs text-fg/50", l === "ar" && "font-arabic")}>{answer}</span>
              </button>
            </li>
          );
        })}
        {data && list.length === 0 && <li className="p-6 text-center text-sm text-fg/45">{tr("No FAQ matches “")}{q}”.</li>}
      </ul>
    </div>
  );
}

/* ------------------------------------------------------------- unanswered */

type UnansweredRow = { text: string; count: number; last_at: string; lang: string; conversation_id: number; ids: number[] };

function Unanswered({ onChange }: { onChange: () => void }) {
  const fb = useFeedback();
  const [days, setDays] = useState(30);
  const { data, setData, loading } = useLoad<{ items: UnansweredRow[]; days: number }>(`admin/chat/unanswered?days=${days}`);
  const items = data?.items ?? [];

  const dismiss = async (row: UnansweredRow) => {
    try {
      await api("admin/chat/unanswered/dismiss", { method: "POST", json: { ids: row.ids } });
      setData((d) => (d ? { ...d, items: d.items.filter((x) => x !== row) } : d));
      onChange();
      fb.success("Question dismissed");
    } catch (e) {
      fb.error(e);
    }
  };

  return (
    <Card
      padded={false}
      title={tr("Questions the assistant could not answer")}
      description={tr("Turn the frequent ones into FAQ entries: the assistant will answer them automatically next time.")}
      actions={
        <Select value={days} onChange={(e) => setDays(Number(e.target.value))} className="h-9 w-auto" aria-label={tr("Period")}>
          <option value={7}>{tr("Last 7 days")}</option>
          <option value={30}>{tr("Last 30 days")}</option>
          <option value={90}>{tr("Last 90 days")}</option>
          <option value={365}>{tr("Last 12 months")}</option>
        </Select>
      }
    >
      {loading && !data ? (
        <Loading />
      ) : items.length === 0 ? (
        <div className="p-6">
          <Empty icon="check" title={tr("All questions were answered")} text={tr("When the assistant cannot find an answer in the FAQ, the visitor's question is listed here.")} />
        </div>
      ) : (
        <div className="relative overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead>
              <tr className="border-b border-fg/[0.06] bg-raised text-start text-xs text-fg/50">
                <th className="px-5 py-2.5 text-start font-medium">{tr("Question")}</th>
                <th className="px-3 py-2.5 text-end font-medium">{tr("Asked")}</th>
                <th className="px-3 py-2.5 text-start font-medium">{tr("Lang.")}</th>
                <th className="px-3 py-2.5 text-start font-medium">{tr("Last")}</th>
                <th className="px-5 py-2.5 text-end font-medium">
                  <span className="sr-only">{tr("Actions")}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {items.map((r) => (
                <tr key={r.ids[0]} className="border-b border-fg/[0.05] last:border-0 hover:bg-fg/[0.015]">
                  <td className="max-w-[460px] px-5 py-3">
                    <p className={cn("line-clamp-2", isRtl(r.lang) && "font-arabic")} dir="auto">
                      {r.text}
                    </p>
                  </td>
                  <td className="px-3 py-3 text-end font-semibold tabular-nums">{r.count}×</td>
                  <td className="px-3 py-3 text-xs text-fg/55">{langName(r.lang)}</td>
                  <td className="whitespace-nowrap px-3 py-3 text-xs text-fg/50">{ago(r.last_at)}</td>
                  <td className="px-5 py-3">
                    <div className="flex items-center justify-end gap-1">
                      <Link to={newFaqUrl(r.text, r.lang)} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-brand px-3 text-[13px] font-medium text-white hover:bg-brand-600">
                        <Icon name="plus" className="h-4 w-4" /> {tr("Create FAQ")}
                      </Link>
                      <Link to={`/admin/chat?c=${r.conversation_id}`} title={tr("View conversation")} aria-label={tr("View conversation")} className="grid h-8 w-8 place-items-center rounded-lg text-fg/55 hover:bg-fg/5 hover:text-fg">
                        <Icon name="eye" className="h-4 w-4" />
                      </Link>
                      <IconButton icon="x" label={tr("Dismiss")} onClick={() => void dismiss(r)} />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

/* --------------------------------------------------------------- settings */

type ChatSettingsData = Record<string, string | boolean>;
type SettingsRes = { settings: ChatSettingsData; defaults: ChatSettingsData; site_whatsapp: string; notify_to: string; mail: boolean };

const TEXT_FIELDS: { key: string; label: string; hint?: string; rows?: number }[] = [
  { key: "greeting", label: "Greeting", hint: "First message shown when the chat opens.", rows: 3 },
  { key: "hours", label: "Opening hours", hint: "Optional, e.g. “Mon–Fri, 9:00–18:00 (GMT+1)”.", rows: 1 },
  { key: "fallback", label: "No answer found", hint: "When no FAQ matches. The visitor then gets buttons to talk to the team, WhatsApp and the contact page.", rows: 2 },
  { key: "suggest", label: "Suggestions intro", hint: "Shown above up to three “Did you mean” questions.", rows: 2 },
  { key: "handoff", label: "Asking for contact details", hint: "When the visitor asks for a person and we don't know how to reach them yet.", rows: 2 },
  { key: "handoff_done", label: "Team notified", hint: "{name} is replaced by the visitor's first name.", rows: 2 },
  { key: "hello", label: "Reply to “hello”", rows: 2 },
  { key: "thanks", label: "Reply to “thank you”", rows: 2 },
];

function ChatSettings() {
  const fb = useFeedback();
  const { data, loading } = useLoad<SettingsRes>("admin/chat/settings");
  const [form, setForm] = useState<ChatSettingsData | null>(null);
  const [saved, setSaved] = useState("");
  const [saving, setSaving] = useState(false);
  const [lang, setLang] = useState<ChatLang>("en");

  useEffect(() => {
    if (data) {
      setForm(data.settings);
      setSaved(JSON.stringify(data.settings));
    }
  }, [data]);

  const dirty = !!form && JSON.stringify(form) !== saved;
  useUnsavedWarning(dirty);

  const missing = useMemo(() => {
    const out: Partial<Record<ChatLang, number>> = {};
    if (!form) return out;
    for (const l of LANGS) out[l] = TEXT_FIELDS.filter((f) => f.key !== "hours" && !String(form[`${f.key}_${l}`] || "").trim()).length;
    return out;
  }, [form]);

  if (loading && !data) return <Loading />;
  if (!data || !form) return <Empty icon="alert" title={tr("Settings unavailable")} text={tr("The chat settings could not be loaded.")} />;

  const set = (k: string, v: string | boolean) => setForm((f) => (f ? { ...f, [k]: v } : f));

  const save = async () => {
    setSaving(true);
    try {
      const r = await api<{ settings: ChatSettingsData }>("admin/chat/settings", { method: "PUT", json: { settings: form } });
      setForm(r.settings);
      setSaved(JSON.stringify(r.settings));
      fb.success("Chat settings saved");
    } catch (e) {
      fb.error(e);
    } finally {
      setSaving(false);
    }
  };

  const rtl = isRtl(lang);

  return (
    <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_400px]">
      <div className="space-y-6">
        <Card title={tr("Chat button")} description={tr("The floating chat button appears on every page of the website.")}>
          <div className="space-y-5">
            <Toggle checked={!!form.enabled} onChange={(v) => set("enabled", v)} label={tr("Show the chat on the website")} hint={tr("When off, the button is hidden; existing conversations stay here.")} />
            <div className="grid gap-5 sm:grid-cols-2">
              <Field label={tr("Name shown in the chat header")} hint={tr("Your own name is shown on the replies you send.")}>
                <Input value={String(form.agent_name || "")} onChange={(e) => set("agent_name", e.target.value)} maxLength={60} />
              </Field>
              <Field label={tr("WhatsApp number")} htmlFor="chat-whatsapp" hint={data.site_whatsapp ? `Leave empty to use the number from Settings (${data.site_whatsapp}).` : undefined}>
                <PhoneField id="chat-whatsapp" value={String(form.whatsapp || "")} onChange={(v) => set("whatsapp", v)} />
              </Field>
            </div>
          </div>
        </Card>

        <Card title={tr("Notifications")}>
          {!data.mail && (
            <div className="mb-5 flex gap-3 rounded-xl bg-amber-500/10 p-3.5 text-[13px] text-amber-800 dark:text-amber-300">
              <Icon name="alert" className="h-4 w-4 shrink-0" />
              <span>{tr("E-mail sending is not configured (SMTP_* variables on Vercel), so these e-mails are not sent yet. Conversations still arrive here.")}</span>
            </div>
          )}
          <div className="space-y-4">
            <Toggle
              checked={!!form.notify}
              onChange={(v) => set("notify", v)}
              label={tr("E-mail the team when a visitor asks for a person")}
              hint={data.notify_to ? `Sent to ${data.notify_to} (notification address in Settings).` : tr("Set a notification or contact e-mail in Settings.")}
            />
            <Toggle checked={!!form.email_replies} onChange={(v) => set("email_replies", v)} label={tr("E-mail your replies to visitors who left the website")} hint={tr("Only when the visitor gave an e-mail address. The e-mail links back to the conversation.")} />
          </div>
        </Card>

        <Card title={tr("Assistant messages")} description={tr("Texts of the automatic replies, in each language. Answers to questions come from the FAQ.")} actions={<LangTabs<ChatLang> value={lang} onChange={setLang} missing={missing} extra={[{ code: "ary", label: LANG_NAMES.ary }]} />}>
          <div className="space-y-5">
            {TEXT_FIELDS.map((f) => {
              const k = `${f.key}_${lang}`;
              const value = String(form[k] ?? "");
              const def = String(data.defaults[k] ?? "");
              return (
                <Field
                  key={k}
                  label={
                    <span className="flex items-center justify-between gap-3">
                      {trNode(f.label)}
                      {def && value !== def && (
                        <button type="button" onClick={() => set(k, def)} className="text-xs font-normal text-fg/45 hover:text-brand">
                          {tr("Restore default")}
                        </button>
                      )}
                    </span>
                  }
                  hint={trNode(f.hint)}
                >
                  {f.rows === 1 ? (
                    <Input value={value} onChange={(e) => set(k, e.target.value)} placeholder={def} dir={rtl ? "rtl" : "ltr"} maxLength={600} />
                  ) : (
                    <Textarea value={value} onChange={(e) => set(k, e.target.value)} placeholder={def} dir={rtl ? "rtl" : "ltr"} rows={f.rows} maxLength={600} />
                  )}
                </Field>
              );
            })}
          </div>
        </Card>
        <SaveBar
          dirty={dirty}
          saving={saving}
          onSave={() => void save()}
          onReset={() => {
            setForm(JSON.parse(saved) as ChatSettingsData);
          }}
        />
      </div>

      <div className="xl:sticky xl:top-24">
        <TestBox />
      </div>
    </div>
  );
}

type TestResult = {
  /** Language the question was recognised in: the assistant answers in it. */
  lang: string;
  intent: string;
  tokens: string[];
  result: string;
  faq_id: number | null;
  suggestions: number[];
  top: { id: number; question: string; score: number; coverage: number }[];
  thresholds: { confident: number; possible: number };
};

const RESULT_LABEL: Record<string, [string, "green" | "amber" | "red" | "neutral"]> = {
  answer: ["Answers directly", "green"],
  suggest: ["Suggests questions", "amber"],
  fallback: ["No answer — offers the team", "red"],
  hello: ["Greeting", "neutral"],
  thanks: ["Thanks", "neutral"],
  bye: ["Goodbye", "neutral"],
  human: ["Hands over to the team", "neutral"],
};

function TestBox() {
  const fb = useFeedback();
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<TestResult | null>(null);

  const run = async () => {
    if (!q.trim()) return;
    setBusy(true);
    try {
      setRes(await api<TestResult>(`admin/chat/test?q=${encodeURIComponent(q.trim())}`));
    } catch (e) {
      fb.error(e);
    } finally {
      setBusy(false);
    }
  };

  const max = res ? Math.max(res.thresholds.confident * 1.6, ...res.top.map((t) => t.score)) : 1;
  const label = res ? RESULT_LABEL[res.result] || [res.result, "neutral"] : null;

  return (
    <Card title={tr("Test the assistant")} description={tr("Type a question as a visitor would to see which FAQ answer the assistant picks (saved FAQ entries).")}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void run();
        }}
        className="space-y-3"
      >
        <Textarea value={q} onChange={(e) => setQ(e.target.value)} rows={2} placeholder={tr("e.g. How much does a logo cost?")} dir="auto" aria-label={tr("Visitor question")} onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            void run();
          }
        }} />
        <div className="flex gap-2">
          <Button type="submit" variant="dark" icon="search" loading={busy} disabled={!q.trim()} className="flex-1">
            {tr("Test")}
          </Button>
        </div>
      </form>

      {res && label && (
        <div className="mt-5 space-y-4 border-t border-fg/[0.06] pt-4">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={label[1]}>{label[0]}</Badge>
            <Badge>{langName(res.lang)}</Badge>
            {res.faq_id && (
              <Link to={`/admin/faqs/${res.faq_id}`} className="text-[13px] font-medium text-brand hover:underline">
                {tr("Edit this answer")}
              </Link>
            )}
            {res.result === "fallback" && (
              <Link to={newFaqUrl(q, res.lang)} className="text-[13px] font-medium text-brand hover:underline">
                {tr("Create an FAQ for it")}
              </Link>
            )}
          </div>
          {res.top.length > 0 && (
            <div>
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-fg/40">{tr("Closest FAQ entries")}</p>
              <ul className="space-y-2.5">
                {res.top.map((t) => {
                  const chosen = t.id === res.faq_id || res.suggestions.includes(t.id);
                  return (
                    <li key={t.id}>
                      <Link to={`/admin/faqs/${t.id}`} className="group block">
                        <span className={cn("flex items-baseline justify-between gap-3 text-[13px]", chosen ? "font-semibold" : "text-fg/65")} dir="auto">
                          <span className={cn("truncate group-hover:text-brand", isRtl(res.lang) && "font-arabic")}>{t.question}</span>
                          <span className="shrink-0 text-[11px] tabular-nums text-fg/45">{t.score.toFixed(1)}</span>
                        </span>
                        <span className="relative mt-1 block h-1.5 overflow-hidden rounded-full bg-fg/[0.06]">
                          <span className={cn("absolute inset-y-0 start-0 rounded-full", t.score >= res.thresholds.confident ? "bg-emerald-500" : t.score >= res.thresholds.possible ? "bg-amber-400" : "bg-fg/25")} style={{ width: `${Math.min(100, (t.score / max) * 100)}%` }} />
                          <span className="absolute inset-y-0 w-px bg-fg/40" style={{ insetInlineStart: `${(res.thresholds.confident / max) * 100}%` }} title={tr("Answer threshold")} />
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
              <p className="mt-2 text-[11px] text-fg/40">{tr("The line marks the score needed to answer directly. Add keywords to an entry to raise its score.")}</p>
            </div>
          )}
          {res.tokens.length > 0 && (
            <div>
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-fg/40">{tr("Understood as")}</p>
              <div className="flex flex-wrap gap-1">
                {res.tokens.map((t, i) => (
                  <span key={`${t}-${i}`} className={cn("rounded-md px-1.5 py-0.5 text-[11px]", t.startsWith("zz") ? "bg-brand/10 font-semibold text-brand-600 dark:text-brand-300" : "bg-fg/[0.06] text-fg/60")} dir="auto">
                    {t.startsWith("zz") ? `≈ ${t.slice(2)}` : t}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
