import { Suspense, lazy, useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { ClearSearch } from "../components/ClearSearch";
import { ApiError } from "../lib/api";
import { uploadSignature, type SignaturePerson } from "../lib/signature-art";
import { setBadge } from "../lib/badges";
import { useRefresh } from "../lib/refresh";
import { phoneBarCls } from "../components/PhoneBar";
import { cn } from "../lib/utils";
import { I } from "../suite/icons";
import { LOCALES, useLang } from "../suite/lang";
import { useSuite } from "../suite/session";
import { FOLDER_COLOR, labelColor } from "./colors";
import { QuickRow, QuickToggle, SettingsBar, SidebarItem, SidebarTitle, SuiteHeader, SuiteShell, SuiteSidebar, useWide } from "../suite/SuiteShell";
import { Button, Field, IconButton, Input, Modal, Notice, Spinner, cardCls, useDismiss } from "../suite/ui";
import { Compose } from "./Compose";
import { ContactsPage } from "./ContactsPage";
import { errorText } from "./errors";
import { escapeHtml, formatFull, splitList, textToHtml, utcDate } from "./format";
import { MessageList } from "./MessageList";
import { MessageView } from "./MessageView";
import { PhoneSelection, ReaderTools } from "./Selection";
import { ScheduleModal } from "./ScheduleModal";
import { CAN_PRINT, printMessages } from "./print";
import { SettingsPage } from "./SettingsPage";
import { SubscriptionsPage } from "./SubscriptionsPage";
import { useT } from "./strings";
import { useDark } from "../suite/theme";
import { moveTo } from "../lib/page-move";
import { useSwipeBack } from "../lib/swipe-back";
import { EMPTY_SEARCH, type Category, type ComposeDraft, type ContactList, type EmailFull, type EmailRow, type Folder, type FolderState, type ListState, type MailAction, type MailFolder, type Place, type Search, type Signature } from "./types";

const MailTask = lazy(() => import("./MailTask"));

const FOLDERS: { id: Exclude<MailFolder, "custom">; label: string; icon: string }[] = [
  { id: "inbox", label: "Inbox", icon: "inbox" },
  { id: "starred", label: "Starred", icon: "star" },
  { id: "snoozed", label: "Snoozed", icon: "snooze" },
  { id: "drafts", label: "Drafts", icon: "file" },
  { id: "scheduled", label: "Scheduled", icon: "clock" },
  { id: "sent", label: "Sent", icon: "send" },
  { id: "archive", label: "Archive", icon: "archive" },
  { id: "spam", label: "Spam", icon: "spam" },
  { id: "trash", label: "Trash", icon: "trash" },
];
const DONE: Partial<Record<MailAction, string>> = {
  trash: "Moved to trash",
  delete: "Deleted",
  restore: "Restored",
  inbox: "Moved to inbox",
  archive: "Archived",
  spam: "Moved to spam. Next messages from this sender will go there too.",
  not_spam: "Moved to inbox. This sender is no longer treated as spam.",
  move: "Moved",
  snooze: "Snoozed. It comes back to the inbox at the chosen time.",
  mute: "Muted. The next answers skip the inbox.",
  unmute: "This conversation is no longer muted.",
  primary: "Moved to Primary. The next messages from this sender go there too.",
  promotions: "Moved to Promotions. The next messages from this sender go there too.",
  social: "Moved to Social. The next messages from this sender go there too.",
};
/** Asked before an action on every message of a list, and always before deleting for good: button, question. */
const CONFIRM: Partial<Record<MailAction, [string, string]>> = {
  trash: ["Move to trash", "All these messages, on every page, will be moved to the trash."],
  delete: ["Delete forever", "All these messages, on every page, will be deleted. This cannot be undone."],
  spam: ["Report spam", "All these messages will go to spam, and so will the next ones from their senders."],
};
const unauthorized = (e: unknown) => e instanceof ApiError && e.status === 401;

export function Mailbox() {
  const t = useT();
  const lang = useLang();
  const locale = LOCALES[lang];
  const { user, settings, saveSettings, call, toast } = useSuite();
  const navigate = useNavigate();
  // /mail, /mail/contacts and /mail/settings/<section>; on mail.psiprod.com the /mail prefix is optional.
  const path = useLocation().pathname.replace(/^\/(mail|webmail)(?=\/|$)/, "").split("/").filter(Boolean);
  const page = path[0] === "contacts" || path[0] === "settings" || path[0] === "subscriptions" ? path[0] : "mail";

  const wide = useWide();

  const [place, setPlace] = useState<Place>({ folder: "inbox" });
  const [tab, setTab] = useState<Category>("primary");
  const [pageNo, setPageNo] = useState(1);
  const [search, setSearch] = useState<Search>(EMPTY_SEARCH);
  const [words, setWords] = useState("");
  const [data, setData] = useState<ListState | null>(null);
  const [folders, setFolders] = useState<FolderState>({ counts: { inbox: 0, promotions: 0, social: 0, spam: 0, drafts: 0, scheduled: 0, snoozed: 0 }, folders: [] });
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [checked, setChecked] = useState<Set<number>>(new Set());
  /** Every message of the list, on all its pages. */
  const [everything, setEverything] = useState<{ ids: number[]; total: number } | null>(null);
  const [confirming, setConfirming] = useState<MailAction | null>(null);
  const [open, setOpen] = useState<{ row: EmailRow; email: EmailFull | null; thread: EmailFull[] } | null>(null);
  const [compose, setCompose] = useState<{ key: number; draft: ComposeDraft } | null>(null);
  const [contacts, setContacts] = useState<ContactList | null>(null);
  const [contactQuery, setContactQuery] = useState("");
  const [signatures, setSignatures] = useState<Signature[] | null>(null);
  const [aiEnabled, setAiEnabled] = useState(false);
  const [folderForm, setFolderForm] = useState<Folder | "new" | null>(null);
  const [emptying, setEmptying] = useState(false);
  const [rescheduling, setRescheduling] = useState(false);
  const [snoozing, setSnoozing] = useState<EmailRow | null>(null);
  const [task, setTask] = useState<EmailFull | null>(null);
  const [original, setOriginal] = useState(false);
  const dark = useDark();

  const threads = settings.conversation_view;
  const column = settings.layout === "column";
  const searching = Object.values(search).some(Boolean);
  /** A search looks in the three tabs of the inbox. */
  const category = place.folder === "inbox" && !searching ? tab : undefined;
  const seq = useRef(0);
  const openSeq = useRef(0);

  /* ------------------------------------------------------------ list */

  const listQuery = useCallback(() => {
    const qs = new URLSearchParams({ folder: place.folder, page: String(pageNo) });
    if (place.id) qs.set("folder_id", String(place.id));
    if (category) qs.set("category", category);
    if (threads) qs.set("threads", "1");
    for (const [k, v] of Object.entries(search)) if (v) qs.set(k, v);
    return qs;
  }, [place, category, pageNo, search, threads]);
  const load = useCallback(
    async (quiet = false) => {
      const n = ++seq.current;
      const qs = listQuery();
      if (!quiet) setData(null);
      try {
        const r = await call<ListState>(`mail/messages?${qs}`);
        if (n !== seq.current) return;
        setData(r);
        setFolders(r);
        setError("");
        setChecked((c) => new Set(r.messages.filter((m) => c.has(m.id)).map((m) => m.id)));
      } catch (e) {
        if (n === seq.current && !quiet && !unauthorized(e)) setError(errorText(e, t));
      }
    },
    [call, listQuery, t],
  );
  const loadRef = useRef(load);
  loadRef.current = load;
  useEffect(() => {
    setEverything(null);
    void loadRef.current();
  }, [place, category, pageNo, search, threads]);
  useEffect(() => {
    const tick = () => document.visibilityState === "visible" && void loadRef.current(true);
    const timer = window.setInterval(tick, 45_000);
    window.addEventListener("focus", tick);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", tick);
    };
  }, []);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (words.trim() !== search.q) (setSearch((s) => ({ ...s, q: words.trim() })), setPageNo(1));
    }, 350);
    return () => window.clearTimeout(timer);
  }, [words, search.q]);
  useEffect(() => {
    document.title = `${folders.counts.inbox ? `(${folders.counts.inbox}) ` : ""}PSIPROD Mail`;
    if (data) setBadge("mail", folders.counts.inbox);
  }, [folders.counts.inbox, data]);

  /* ------------------------------------------------------------ data used by several screens */

  const loadContacts = useCallback(() => void call<ContactList>("mail/contacts").then(setContacts).catch(() => {}), [call]);
  const loadSignatures = useCallback(() => call<{ items: Signature[] }>("mail/signatures").then((r) => setSignatures(r.items)).catch(() => {}), [call]);
  useEffect(() => {
    loadContacts();
    // The PSIPROD signature is made from the profile, without anything to press.
    void loadSignatures()
      .then(async () => {
        const s = await call<{ due: boolean; key: string; person: SignaturePerson }>("mail/signatures/team");
        if (!s.due) return;
        const pieces = await uploadSignature(s.person, "mail/uploads");
        await call("mail/signatures/team", { method: "POST", json: { key: s.key, pieces } });
        await loadSignatures();
      })
      .catch(() => {});
    call<{ enabled: boolean }>("mail/ai").then((r) => setAiEnabled(r.enabled)).catch(() => {});
  }, [call, loadContacts, loadSignatures]);

  /* ------------------------------------------------------------ navigation */

  const closeMessage = () => {
    openSeq.current++;
    setOpen(null);
  };
  // Beside the list, on computers, only the message changes.
  const moves = !(column && window.matchMedia("(min-width: 768px)").matches);
  const leaveMessage = () => moveTo(moves ? "back" : "none", closeMessage);
  const go = (p: Place) => {
    setPlace(p);
    setTab("primary");
    setPageNo(1);
    setChecked(new Set());
    setSearch(EMPTY_SEARCH);
    setWords("");
    closeMessage();
    if (page !== "mail") navigate("/mail");
  };
  const goTo = (to: string) => {
    closeMessage();
    navigate(to);
  };

  /* ------------------------------------------------------------ messages */

  const startCompose = (draft: Partial<ComposeDraft>) => {
    if (compose) return toast(t("Finish or close the message you are writing first."), "err");
    setCompose({ key: Date.now(), draft: { to: "", cc: "", bcc: "", subject: "", html: "", ...draft } });
  };

  // From somebody's profile in the team chat: /mail?write=name@psiprod.com
  const { pathname: here, search: asked } = useLocation();
  useEffect(() => {
    const to = new URLSearchParams(asked).get("write");
    if (!to) return;
    void navigate(here, { replace: true });
    if (/^[^\s@,;<>]+@[^\s@,;<>]+$/.test(to)) startCompose({ to });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asked]);

  const openRow = async (row: EmailRow) => {
    const n = ++openSeq.current;
    setOriginal(false);
    if (row.folder !== "drafts") moveTo(moves && !open ? "forward" : "none", () => n === openSeq.current && setOpen((o) => (o?.row.id === row.id && o.email ? o : { row, email: null, thread: [] })));
    try {
      const r = await call<{ email: EmailFull; thread: EmailFull[] }>(`mail/messages/${row.id}${threads ? "?thread=1" : ""}`);
      if (n !== openSeq.current) return;
      const m = r.email;
      if (m.folder === "drafts") return startCompose({ id: m.id, to: m.to_addresses, cc: m.cc_addresses, bcc: m.bcc_addresses, subject: m.subject || "", html: m.body_html || "", inReplyTo: m.in_reply_to || undefined, signed: true, files: m.attachments });
      setOpen({ row, email: m, thread: r.thread });
      const unread = [...new Set([...r.thread.filter((x) => !x.is_read).map((x) => x.id), ...(row.thread_unread ? row.thread_ids ?? [] : [])])];
      if (unread.length) {
        setData((d) => d && { ...d, messages: d.messages.map((x) => (x.id === row.id ? { ...x, is_read: true, thread_unread: x.thread_unread === undefined ? undefined : false } : x)) });
        await call<FolderState>("mail/messages/actions", { method: "POST", json: { ids: unread, action: "read" } }).then(setFolders).catch(() => {});
      }
    } catch (e) {
      if (n !== openSeq.current || unauthorized(e)) return;
      setOpen(null);
      toast(t("Could not open this message."), "err");
    }
  };

  /** The open conversation, with the answers received since. */
  const reopen = async () => {
    const n = openSeq.current;
    if (!open?.email) return;
    const r = await call<{ email: EmailFull; thread: EmailFull[] }>(`mail/messages/${open.row.id}${threads ? "?thread=1" : ""}`);
    if (n === openSeq.current) setOpen((o) => o && { ...o, email: r.email, thread: r.thread });
  };
  useRefresh(() => {
    if (page === "contacts") loadContacts();
    return Promise.all([loadRef.current(true), reopen()]);
  });

  const act = async (rows: EmailRow[], action: MailAction, folderId?: number, until?: Date) => {
    await actIds(rows.flatMap((r) => r.thread_ids ?? [r.id]), action, folderId, !!open && rows.some((r) => r.id === open.row.id), until);
  };
  const actIds = async (ids: number[], action: MailAction, folderId: number | undefined, isOpen: boolean, until?: Date) => {
    if (!ids.length) return;
    try {
      // The server takes 500 messages at a time.
      for (let i = 0; i < ids.length; i += 500) setFolders(await call<FolderState>("mail/messages/actions", { method: "POST", json: { ids: ids.slice(i, i + 500), action, folder_id: folderId, until: until?.toISOString() } }));
      if (DONE[action]) toast(t(DONE[action]));
      check(new Set());
      if (isOpen && action !== "star" && action !== "unstar") leaveMessage();
    } catch (e) {
      if (!unauthorized(e)) toast(errorText(e, t), "err");
    }
    await loadRef.current(true);
  };
  const check = (ids: Set<number>) => {
    setChecked(ids);
    setEverything(null);
  };
  const selectEverything = async () => {
    try {
      const { ids } = await call<{ ids: number[] }>(`mail/messages/ids?${listQuery()}`);
      setEverything({ ids, total: data?.total ?? ids.length });
    } catch (e) {
      if (!unauthorized(e)) toast(errorText(e, t), "err");
    }
  };
  const actSelected = (action: MailAction, folderId?: number) => {
    setConfirming(null);
    if (everything) void actIds(everything.ids, action, folderId, !!open);
    else void act((data?.messages ?? []).filter((m) => checked.has(m.id)), action, folderId);
  };
  const actChecked = (action: MailAction, folderId?: number) => {
    if (action === "delete" || (everything && CONFIRM[action])) setConfirming(action);
    else actSelected(action, folderId);
  };

  const star = async (m: { id: number; is_starred: boolean }) => {
    const paint = (v: boolean) => {
      setData((d) => d && { ...d, messages: d.messages.map((x) => (x.id === m.id ? { ...x, is_starred: v } : x)) });
      setOpen((o) => o && { ...o, email: o.email?.id === m.id ? { ...o.email, is_starred: v } : o.email, thread: o.thread.map((x) => (x.id === m.id ? { ...x, is_starred: v } : x)) });
    };
    paint(!m.is_starred);
    try {
      await call(`mail/messages/${m.id}`, { method: "PATCH", json: { is_starred: !m.is_starred } });
    } catch (e) {
      paint(m.is_starred);
      if (!unauthorized(e)) toast(errorText(e, t), "err");
    }
  };

  const reply = (m: EmailFull, all: boolean, text = "") => {
    const inbound = m.direction === "inbound";
    const to = inbound ? m.from_address : m.to_addresses;
    const others = all ? [...splitList(inbound ? m.to_addresses : ""), ...splitList(m.cc_addresses)].filter((a) => a.toLowerCase() !== user.email && !splitList(to).includes(a)) : [];
    const subject = m.subject || "";
    const intro = t("On {date}, {name} wrote:", { date: formatFull(m.created_at, locale), name: m.from_name || m.from_address });
    const quote = `<div data-quote="1"><br><div>${escapeHtml(intro)}</div><blockquote style="margin:0 0 0 8px;padding-left:12px;border-left:2px solid #ccc;color:#555">${textToHtml((m.body_text || "").slice(0, 50_000))}</blockquote></div>`;
    startCompose({ to, cc: [...new Set(others)].join(", "), subject: /^\s*re\s*:/i.test(subject) ? subject : `Re: ${subject}`, html: `${text ? textToHtml(text) : "<div><br></div>"}${quote}`, inReplyTo: m.message_id || undefined });
  };

  const cancelSchedule = async (m: EmailFull) => {
    try {
      await call(`mail/scheduled/${m.id}/cancel`, { method: "POST", json: {} });
      closeMessage();
      toast(t("Sending cancelled. The message is in your drafts."));
    } catch (e) {
      if (!unauthorized(e)) toast(errorText(e, t), "err");
    }
    void loadRef.current(true);
  };
  const reschedule = async (m: EmailFull, at: Date) => {
    setRescheduling(false);
    try {
      const r = await call<{ scheduled_at: string }>(`mail/scheduled/${m.id}/reschedule`, { method: "POST", json: { scheduled_at: at.toISOString() } });
      setOpen((o) => (o?.email ? { ...o, email: { ...o.email, scheduled_send_at: r.scheduled_at } } : o));
      toast(t("Message scheduled"));
    } catch (e) {
      if (!unauthorized(e)) toast(errorText(e, t), "err");
    }
    void loadRef.current(true);
  };

  const emptyTrash = async () => {
    setEmptying(false);
    try {
      // Page by page: the list holds up to 50 messages.
      for (let i = 0; i < 100; i++) {
        const r = await call<ListState>("mail/messages?folder=trash");
        if (!r.messages.length) break;
        await call("mail/messages/actions", { method: "POST", json: { ids: r.messages.map((m) => m.id), action: "delete" } });
      }
      toast(t("Trash emptied"));
    } catch (e) {
      if (!unauthorized(e)) toast(errorText(e, t), "err");
    }
    closeMessage();
    void loadRef.current(true);
  };

  /* ------------------------------------------------------------ screen */

  const unsubscribe = (m: EmailFull) => (setContactQuery(m.from_address), goTo("/mail/subscriptions"));
  const label = place.folder === "custom" ? folders.folders.find((f) => f.id === place.id)?.name ?? "" : t(FOLDERS.find((f) => f.id === place.folder)!.label);
  // An open message lies over the list, which stays where it was scrolled. On phones a swipe takes the message away.
  const list = useRef<HTMLElement>(null);
  const reader = useRef<HTMLElement>(null);
  const area = useRef<HTMLElement>(null);
  const reading = !!open && page === "mail";
  useSwipeBack({ area, page: reader, behind: list, below: column ? 768 : 1024, on: reading, onBack: closeMessage });
  const tools = open && {
    // Opening a message reads it.
    rows: [{ ...open.row, is_read: true, thread_unread: undefined }],
    place,
    category: place.folder === "inbox" && open.row.direction === "inbound" ? ((open.email?.category || (open.email ? "primary" : category)) as Category | undefined) : undefined,
    folders: folders.folders,
    onAction: (a: MailAction, id?: number) => void act([open.row], a, id),
    onBack: leaveMessage,
    email: open.email,
    onStar: () => open.email && void star(open.email),
    onSnooze: () => setSnoozing(open.row),
    onTask: () => setTask(open.email),
    onUnsubscribe: () => open.email && unsubscribe(open.email),
    onPrint: CAN_PRINT && open.email ? () => printMessages(open.email!.subject || t("(no subject)"), lang === "ar" ? "rtl" : "ltr", open.thread.map((m) => ({ from: m.from_name ? `${m.from_name} <${m.from_address}>` : m.from_address, to: t("To: {name}", { name: m.to_addresses }), date: formatFull(m.created_at, locale), html: m.body_html, text: m.body_text || "" }))) : undefined,
    original,
    onOriginal: dark && open.thread.some((m) => m.body_html) ? () => setOriginal(!original) : undefined,
  };

  return (
    <>
      <SuiteShell
        sidebar={(close) => (
          <SuiteSidebar
            view={page === "contacts" ? "contacts" : "mail"}
            onView={(v) => {
              if (v === "calendar") return false;
              close();
              setContactQuery("");
              goTo(v === "mail" ? "/mail" : "/mail/contacts");
              return true;
            }}
          >
            <SidebarTitle>{t("Mailbox")}</SidebarTitle>
            <nav aria-label={t("Folders")} className="space-y-0.5">
              {FOLDERS.map((f) => (
                <SidebarItem
                  key={f.id}
                  icon={f.icon}
                  color={FOLDER_COLOR[f.id]}
                  label={t(f.label)}
                  active={page === "mail" && place.folder === f.id}
                  count={folders.counts[f.id as keyof FolderState["counts"]]}
                  highlight={f.id === "inbox"}
                  onClick={() => (close(), go({ folder: f.id }))}
                >
                  {f.id === "inbox" && (
                    <button
                      type="button"
                      aria-label={t("Refresh")}
                      title={t("Refresh")}
                      onClick={async () => {
                        setRefreshing(true);
                        await loadRef.current(true);
                        setRefreshing(false);
                      }}
                      className="me-1.5 grid h-7 w-7 place-items-center rounded-full text-fg/60 hover:bg-brand/15 hover:text-fg"
                    >
                      <I n="refresh" className={cn("h-4 w-4", refreshing && "animate-spin")} />
                    </button>
                  )}
                </SidebarItem>
              ))}
              <SidebarItem icon="newsletter" color="text-teal-600 dark:text-teal-400" label={t("Subscriptions")} active={page === "subscriptions"} onClick={() => (close(), setContactQuery(""), goTo("/mail/subscriptions"))} />
              <SidebarTitle action={<IconButton icon="plus" label={t("New folder")} onClick={() => setFolderForm("new")} className="h-7 w-7" />}>{t("Folders")}</SidebarTitle>
              {folders.folders.map((f) => (
                <SidebarItem key={f.id} icon="folder" color={labelColor(f.id)} label={f.name} active={page === "mail" && place.id === f.id} count={f.unread} onClick={() => (close(), go({ folder: "custom", id: f.id }))}>
                  <button type="button" onClick={() => setFolderForm(f)} aria-label={t("Edit folder {name}", { name: f.name })} title={t("Edit folder {name}", { name: f.name })} className="me-1.5 grid h-7 w-7 place-items-center rounded-full text-fg/60 opacity-0 hover:bg-brand/15 hover:text-fg focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100">
                    <I n="pencil" className="h-3.5 w-3.5" />
                  </button>
                </SidebarItem>
              ))}
            </nav>
          </SuiteSidebar>
        )}
        header={(openMenu) => page === "settings" && !wide ? <SettingsBar inSection={!!path[1]} /> : page === "mail" && !wide && checked.size > 0 ? (
          <PhoneSelection
            count={everything?.total ?? checked.size}
            rows={(data?.messages ?? []).filter((m) => checked.has(m.id))} place={place} category={category} folders={folders.folders}
            all={checked.size === data?.messages.length}
            onAll={() => check(new Set(checked.size === data?.messages.length ? [] : data?.messages.map((m) => m.id)))}
            onClose={() => check(new Set())}
            onAction={actChecked}
          />
        ) : (
          <>
            {reading && !wide && tools && (
              <header data-swipe-back className="app-bar-space shrink-0">
                <div className={phoneBarCls}><ReaderTools {...tools} /></div>
              </header>
            )}
            {/* Kept while a message is open, with the search it was found by. */}
            <div className={reading && !wide ? "hidden" : "contents"}>
              <SuiteHeader
                title={page === "contacts" ? t("Contacts") : page === "subscriptions" ? t("Subscriptions") : page === "settings" ? t("Settings") : label}
                onMenu={openMenu}
                cta={{ label: t("New message"), icon: "pencil", onClick: () => startCompose({}) }}
                reading={page === "mail" && !!open}
                actions={
                  page === "mail" && (
                    <IconButton icon={column ? "rows" : "columns"} label={t(column ? "Switch to row view" : "Switch to column view")} onClick={() => void saveSettings({ layout: column ? "row" : "column" }).catch((e) => toast(errorText(e, t), "err"))} className="hidden h-10 w-10 rounded-xl border border-fg/10 bg-surface md:grid" />
                  )
                }
                settings={{
                  onAllSettings: () => goTo("/mail/settings"),
                  onConnect: () => goTo("/mail/settings/connect"),
                  children: (
                    <>
                      <p className="px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wider text-fg/50">{t("Layout")}</p>
                      {(["row", "column"] as const).map((l) => (
                        <label key={l} className="flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-sm hover:bg-fg/[0.05]">
                          <input type="radio" name="layout" checked={settings.layout === l} onChange={() => void saveSettings({ layout: l }).catch((e) => toast(errorText(e, t), "err"))} className="h-4 w-4 accent-brand" />
                          <span className="flex-1">{t(l === "row" ? "Row" : "Column")}</span>
                          <LayoutPreview column={l === "column"} active={settings.layout === l} />
                        </label>
                      ))}
                      <QuickToggle icon="threads" label={t("Conversation view")} checked={threads} onChange={(v) => (closeMessage(), setPageNo(1), void saveSettings({ conversation_view: v }).catch((e) => toast(errorText(e, t), "err")))} />
                      {place.folder === "trash" && data && data.total > 0 && <QuickRow icon="trash" label={t("Trash")}><Button variant="danger" className="h-8 px-2" onClick={() => setEmptying(true)}>{t("Empty trash")}</Button></QuickRow>}
                    </>
                  ),
                }}
                onSearchClose={() => {
                  setContactQuery("");
                  if (words || Object.values(search).some(Boolean)) {
                    closeMessage();
                    setSearch(EMPTY_SEARCH);
                    setWords("");
                    setPageNo(1);
                  }
                }}
              >
                {page === "mail" && <SearchBar words={words} search={search} onWords={setWords} onSearch={(s) => (closeMessage(), setSearch(s), setWords(s.q), setPageNo(1))} />}
                {(page === "contacts" || page === "subscriptions") && (
                  <div className="relative w-full">
                    <I n="search" className="pointer-events-none absolute start-3.5 top-3 h-4 w-4 text-fg/50" />
                    <input value={contactQuery} onChange={(e) => setContactQuery(e.target.value)} placeholder={t(page === "contacts" ? "Search contacts" : "Search subscriptions")} aria-label={t(page === "contacts" ? "Search contacts" : "Search subscriptions")} className={cn(searchCls, "pe-10")} />
                    <ClearSearch value={contactQuery} onClear={() => setContactQuery("")} lang={lang} className="absolute end-0 top-0 h-10 w-10" />
                  </div>
              )}
            </SuiteHeader>
            </div>
          </>
        )}
      >
        {page === "contacts" ? (
          <ContactsPage data={contacts} query={contactQuery} onReload={() => (loadContacts(), void loadRef.current(true))} onWrite={(email) => startCompose({ to: email })} />
        ) : page === "subscriptions" ? (
          <SubscriptionsPage query={contactQuery} onChanged={() => void loadRef.current(true)} />
        ) : page === "settings" ? (
          <SettingsPage section={path[1]} signatures={signatures} onSignatures={loadSignatures} />
        ) : (
          <main ref={area} data-swipe-back={open ? "" : undefined} className={cn("relative flex min-h-0 flex-1 gap-4 px-4 lg:px-10", !open && "under-tabs")}>
            <section ref={list} aria-label={t("Messages")} className={cn("flex min-w-0 flex-col", column ? "w-full md:w-[340px] md:shrink-0 xl:w-[380px]" : "flex-1", open && (column ? "max-md:invisible" : "invisible"), /* The title is not there now: the list keeps its place. */ open && !wide && "pt-[4.25rem]")}>
              <MessageList
                data={data} place={place} category={category} onCategory={(c) => (closeMessage(), check(new Set()), setTab(c), setPageNo(1))} error={error} compact={column} selectedId={open?.row.id ?? null} checked={checked} searching={searching}
                onPage={setPageNo}
                onCheck={check}
                everything={everything?.total ?? null}
                onEverything={() => void selectEverything()}
                onOpen={(m) => void openRow(m)}
                onStar={(m) => void star(m)}
                onAction={actChecked}
                onSwipe={async (m, action) => {
                  if (action !== "delete") return act([m], action);
                  check(new Set([m.id]));
                  setConfirming("delete");
                }}
                onRetry={() => void load()}
                onEmptyTrash={() => setEmptying(true)}
              />
            </section>
            {(open || column) && (
              <section ref={reader} aria-label={t("Message")} className={cn(cardCls, "mb-4 min-w-0 flex-1 flex-col overflow-hidden lg:mb-8", open ? cn("z-10 flex", column ? "max-md:absolute max-md:inset-x-2 max-md:inset-y-0" : "absolute inset-x-2 inset-y-0 lg:inset-x-10") : "hidden md:flex")}>
                {!open ? (
                  <p className="m-auto p-8 text-center text-sm text-fg/60">{t("Select a message to read")}</p>
                ) : !open.email ? (
                  <div className="m-auto"><Spinner /></div>
                ) : (
                  <MessageView
                    key={open.email.id}
                    email={open.email} thread={open.thread} original={original} tools={wide && tools ? <ReaderTools {...tools} onBack={column ? undefined : leaveMessage} /> : null}
                    onReply={reply}
                    onStar={(m) => void star(m)}
                    onUnsubscribe={unsubscribe}
                    onCancelSchedule={() => open.email && void cancelSchedule(open.email)}
                    onReschedule={() => setRescheduling(true)}
                  />
                )}
              </section>
            )}
          </main>
        )}
      </SuiteShell>

      {compose && signatures && <Compose key={compose.key} draft={compose.draft} contacts={contacts} signatures={signatures} aiEnabled={aiEnabled} onClose={() => setCompose(null)} onChanged={() => (void loadRef.current(true), loadContacts())} />}
      {folderForm && <FolderModal folder={folderForm} onClose={() => setFolderForm(null)} onSaved={(s, removed) => (setFolders(s), setFolderForm(null), removed ? place.id === removed ? go({ folder: "inbox" }) : void loadRef.current(true) : undefined)} />}
      {emptying && (
        <Modal center title={t("Empty trash")} onClose={() => setEmptying(false)} footer={<><Button variant="ghost" onClick={() => setEmptying(false)}>{t("Cancel")}</Button><Button variant="danger" onClick={() => void emptyTrash()}>{t("Delete forever")}</Button></>}>
          <p className="text-sm">{t("Every message in the trash will be deleted. This cannot be undone.")}</p>
        </Modal>
      )}
      {confirming && (everything || checked.size > 0) && (
        <Modal center title={t("{n} selected", { n: everything?.total ?? checked.size })} onClose={() => setConfirming(null)} footer={<><Button variant="ghost" onClick={() => setConfirming(null)}>{t("Cancel")}</Button><Button variant="danger" onClick={() => actSelected(confirming)}>{t(CONFIRM[confirming]![0])}</Button></>}>
          <p className="text-sm">{t(everything ? CONFIRM[confirming]![1] : "The selected messages will be deleted. This cannot be undone.")}</p>
        </Modal>
      )}
      {snoozing && <ScheduleModal snooze onPick={(d) => (setSnoozing(null), void act([snoozing], "snooze", undefined, d))} onClose={() => setSnoozing(null)} />}
      {task && <Suspense><MailTask email={task} onClose={() => setTask(null)} /></Suspense>}
      {rescheduling && open?.email && <ScheduleModal initial={open.email.scheduled_send_at ? utcDate(open.email.scheduled_send_at) : undefined} onPick={(d) => open.email && void reschedule(open.email, d)} onClose={() => setRescheduling(false)} />}
    </>
  );
}

function LayoutPreview({ column, active }: { column: boolean; active: boolean }) {
  return (
    <span aria-hidden="true" className={cn("flex h-9 w-14 gap-1 rounded-md border p-1", active ? "border-brand bg-brand/20" : "border-fg/20 bg-fg/[0.06]")}>
      <span className="w-1.5 rounded-sm bg-fg/25" />
      <span className="flex flex-1 flex-col justify-between py-0.5">{[0, 1, 2, 3].map((i) => <span key={i} className="h-0.5 rounded bg-fg/45" />)}</span>
      {column && <span className="w-4 rounded-sm bg-fg/35" />}
    </span>
  );
}

/** Search field of the top bar, as in the admin. */
const searchCls = "h-10 w-full rounded-xl border border-fg/10 bg-surface ps-10 text-sm outline-none transition-colors placeholder:text-fg/50 hover:border-fg/20 focus:border-brand";

function SearchBar({ words, search, onWords, onSearch }: { words: string; search: Search; onWords: (v: string) => void; onSearch: (s: Search) => void }) {
  const t = useT();
  const lang = useLang();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(search);
  const ref = useDismiss<HTMLDivElement>(open, () => setOpen(false));
  const advanced = Object.entries(search).some(([k, v]) => k !== "q" && v);
  const text = (k: "from" | "to" | "subject", label: string) => (
    <Field label={t(label)}>
      <Input value={form[k]} maxLength={120} onChange={(e) => setForm({ ...form, [k]: e.target.value })} />
    </Field>
  );
  return (
    <div ref={ref} className="relative w-full">
      <I n="search" className="pointer-events-none absolute start-3.5 top-3 h-4 w-4 text-fg/50" />
      <input value={words} onChange={(e) => onWords(e.target.value)} placeholder={t("Search mail")} aria-label={t("Search mail")} dir="auto" className={cn(searchCls, "pe-20")} />
      <span className="absolute end-0.5 top-0.5 flex">
        <ClearSearch value={words || (advanced ? "filters" : "")} onClear={() => onSearch(EMPTY_SEARCH)} lang={lang} className="h-9 w-9" />
        <IconButton icon="filter" label={t("Advanced search")} aria-expanded={open} active={advanced} onClick={() => (setForm({ ...search, q: words }), setOpen(!open))} className={cn(advanced && "bg-brand/20")} />
      </span>
      {open && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onSearch({ ...form, q: form.q.trim() });
            setOpen(false);
          }}
          className="absolute inset-x-0 top-12 z-30 grid gap-4 rounded-xl border border-fg/10 bg-surface p-4 shadow-xl sm:grid-cols-2"
        >
          {text("from", "From")}
          {text("to", "To")}
          {text("subject", "Subject")}
          <Field label={t("Contains the words")}>
            <Input value={form.q} maxLength={120} onChange={(e) => setForm({ ...form, q: e.target.value })} />
          </Field>
          <Field label={t("After")}>
            <Input type="date" value={form.after} onChange={(e) => setForm({ ...form, after: e.target.value })} />
          </Field>
          <Field label={t("Before")}>
            <Input type="date" value={form.before} onChange={(e) => setForm({ ...form, before: e.target.value })} />
          </Field>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={!!form.has_attachment} onChange={(e) => setForm({ ...form, has_attachment: e.target.checked ? "1" : "" })} className="h-4 w-4 accent-brand" />
            {t("Has attachments")}
          </label>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => (onSearch(EMPTY_SEARCH), setOpen(false))}>{t("Clear")}</Button>
            <Button type="submit" variant="primary">{t("Search")}</Button>
          </div>
        </form>
      )}
    </div>
  );
}

function FolderModal({ folder, onClose, onSaved }: { folder: Folder | "new"; onClose: () => void; onSaved: (s: FolderState, removed?: number) => void }) {
  const t = useT();
  const { call } = useSuite();
  const existing = folder === "new" ? null : folder;
  const [name, setName] = useState(existing?.name ?? "");
  const [error, setError] = useState("");
  const run = async (method: string) => {
    setError("");
    try {
      onSaved(await call<FolderState>(`mail/folders${existing ? `/${existing.id}` : ""}`, { method, ...(method === "DELETE" ? {} : { json: { name: name.trim() } }) }), method === "DELETE" ? existing?.id : undefined);
    } catch (e) {
      setError(errorText(e, t));
    }
  };
  const save = () => void run(existing ? "PATCH" : "POST");
  return (
    <Modal
      title={t(existing ? "Edit folder" : "New folder")}
      onClose={onClose}
      footer={
        <>
          {existing && <Button variant="danger" className="me-auto" onClick={() => void run("DELETE")}>{t("Delete folder")}</Button>}
          <Button variant="primary" disabled={!name.trim()} onClick={save}>{t(existing ? "Save" : "Create")}</Button>
        </>
      }
    >
      <form onSubmit={(e) => (e.preventDefault(), name.trim() && save())} className="space-y-4">
        <Field label={t("Name")} hint={existing ? t("If you delete the folder, its messages go back to the inbox.") : undefined}>
          <Input value={name} autoFocus maxLength={60} onChange={(e) => setName(e.target.value)} />
        </Field>
        {error && <Notice>{error}</Notice>}
      </form>
    </Modal>
  );
}
