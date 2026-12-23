import { useEffect, useMemo, useState } from "react";
import { useLocation } from "react-router";
import { api } from "../lib/api";
import { cn } from "../lib/utils";
import { MediaLibrary, StorageCheck } from "./media";
import { useAdmin } from "./context";
import { useOnNotification } from "./notifications";
import { Card, Empty, Icon, IconButton, Loading, PageHeader, formatDate, useFeedback, useLoad } from "./ui";
import { tr } from "./i18n";
import { useRowSelect } from "./select";

export type Message = {
  id: number;
  name: string;
  email: string;
  phone: string | null;
  company: string | null;
  service: string | null;
  budget: string | null;
  message: string;
  lang: string | null;
  ip: string | null;
  is_read: boolean;
  is_archived: boolean;
  created_at: string;
};

/* ============================================================= messages */

export function MessagesPage() {
  const fb = useFeedback();
  const { refreshStats } = useAdmin();
  const { data, setData, loading } = useLoad<{ items: Message[] }>("admin/messages");
  // A new message arrived while this page is open: refresh the list quietly.
  useOnNotification(["message"], () => {
    api<{ items: Message[] }>("admin/messages").then(setData, () => {});
  });
  const [filter, setFilter] = useState<"all" | "unread" | "archived">("all");
  const [activeId, setActiveId] = useState<number | null>(() => {
    const p = new URLSearchParams(window.location.search).get("id");
    return p ? Number(p) : null;
  });
  // Opening a notification while this page is already shown only changes ?id=.
  const location = useLocation();
  useEffect(() => {
    const p = Number(new URLSearchParams(location.search).get("id"));
    if (p) setActiveId(p);
  }, [location.search]);
  const items = data?.items ?? [];
  const list = useMemo(() => items.filter((m) => (filter === "archived" ? m.is_archived : !m.is_archived && (filter === "all" || !m.is_read))), [items, filter]);
  const active = items.find((m) => m.id === activeId) || null;

  const setRead = async (m: Message, is_read: boolean) => {
    try {
      await api(`admin/messages/${m.id}`, { method: "PUT", json: { is_read } });
      setData({ items: items.map((x) => (x.id === m.id ? { ...x, is_read } : x)) });
      refreshStats();
    } catch (e) {
      fb.error(e);
    }
  };

  useEffect(() => {
    if (active && !active.is_read) void setRead(active, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId, data === null]);

  const remove = async (m: Message) => {
    const ok = await fb.confirm({ title: "Delete this message?", text: `The message from ${m.name} will be permanently deleted.`, confirmLabel: "Delete", danger: true });
    if (!ok) return;
    try {
      await api(`admin/messages/${m.id}`, { method: "DELETE" });
      setData({ items: items.filter((x) => x.id !== m.id) });
      setActiveId(null);
      refreshStats();
      fb.success("Message deleted");
    } catch (e) {
      fb.error(e);
    }
  };

  const archive = async (rows: Message[], is_archived: boolean) => {
    const done = new Set<number>();
    try {
      await Promise.all(rows.map((m) => api(`admin/messages/${m.id}`, { method: "PUT", json: { is_archived } }).then(() => done.add(m.id))));
    } finally {
      setData({ items: items.map((x) => (done.has(x.id) ? { ...x, is_archived } : x)) });
      refreshStats();
    }
  };
  const sel = useRowSelect({
    rows: list,
    path: (m) => `admin/messages/${m.id}`,
    text: "Les messages choisis seront supprimés définitivement.",
    swipe: true,
    archive: { has: (m) => m.is_archived, set: archive },
    onDeleted: (ids) => {
      setData({ items: items.filter((m) => !ids.has(m.id)) });
      if (activeId && ids.has(activeId)) setActiveId(null);
      refreshStats();
    },
  });

  if (loading && !data) return <Loading />;

  const inbox = items.filter((m) => !m.is_archived);
  const unread = inbox.filter((m) => !m.is_read).length;

  return (
    <>
      {sel.bar}
      <PageHeader title={tr("Messages")} description={tr("Requests sent through the website contact form.")} />
      {items.length === 0 ? (
        <Empty icon="messages" title={tr("Your inbox is empty")} text={tr("When someone fills in the contact form, the message appears here and is also e-mailed to the notification address set in Settings.")} />
      ) : (
        <div className="grid min-h-[60vh] overflow-hidden rounded-2xl border border-fg/[0.07] bg-surface lg:grid-cols-[380px_minmax(0,1fr)]">
          <div className={cn("border-fg/[0.07] lg:border-e", active && "hidden lg:block")}>
            <div className="flex gap-1 border-b border-fg/[0.06] p-2">
              {(["all", "unread", "archived"] as const).map((f) => (
                <button key={f} type="button" onClick={() => setFilter(f)} className={cn("rounded-lg px-3 py-1.5 text-[13px] font-medium", filter === f ? "bg-ink text-white" : "text-fg/55 hover:bg-fg/5")}>
                  {f === "all" ? tr("Tous ({n})", { n: inbox.length }) : f === "unread" ? tr("Non lus ({n})", { n: unread }) : tr("Archivés ({n})", { n: items.length - inbox.length })}
                </button>
              ))}
            </div>
            <ul className="max-h-[70vh] overflow-y-auto">
              {list.map((m) => (
                <li key={m.id} {...sel.row(m)}>
                  <button
                    type="button"
                    onClick={() => setActiveId(m.id)}
                    className={cn("flex w-full items-start gap-3 border-b border-fg/[0.05] px-4 py-3.5 text-start transition-colors", activeId === m.id ? "bg-brand/[0.06]" : "hover:bg-fg/[0.02]")}
                  >
                    <span className={cn("mt-1.5 h-2 w-2 shrink-0 rounded-full", m.is_read ? "bg-transparent" : "bg-brand")} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline justify-between gap-2">
                        <span className={cn("truncate text-sm", !m.is_read && "font-semibold")}>{m.name}</span>
                        <span className="shrink-0 text-[11px] text-fg/40">{formatDate(m.created_at, false)}</span>
                      </span>
                      <span className="block truncate text-xs text-fg/50">{[m.company, m.service].filter(Boolean).join(" · ") || m.email}</span>
                      <span className="mt-1 line-clamp-2 block text-[13px] text-fg/60">{m.message}</span>
                    </span>
                  </button>
                </li>
              ))}
              {list.length === 0 && <li className="px-4 py-10 text-center text-sm text-fg/45">{filter === "unread" ? tr("No unread messages.") : tr("Aucun message ici.")}</li>}
            </ul>
          </div>
          <div className={cn("min-w-0", !active && "hidden lg:block")}>
            {!active ? (
              <div className="grid h-full place-items-center p-10 text-sm text-fg/40">{tr("Select a message to read it.")}</div>
            ) : (
              <article className="p-5 sm:p-8">
                <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
                  <button type="button" onClick={() => setActiveId(null)} className="inline-flex items-center gap-1.5 text-sm text-fg/50 hover:text-fg lg:hidden">
                    <Icon name="back" className="h-4 w-4" /> {tr("All messages")}
                  </button>
                  <div className="ms-auto flex gap-1">
                    <IconButton icon="eyeOff" label={tr("Mark as unread")} onClick={() => void setRead(active, false)} />
                    <IconButton icon="trash" label={tr("Delete")} onClick={() => void remove(active)} className="hover:text-brand" />
                  </div>
                </div>
                <h2 className="text-xl font-bold">{active.name}</h2>
                <p className="mt-1 text-sm text-fg/45">{formatDate(active.created_at)}</p>
                <dl className="mt-6 grid gap-x-6 gap-y-4 rounded-xl bg-fg/[0.025] p-5 text-sm sm:grid-cols-2">
                  {(
                    [
                      ["E-mail", <a href={`mailto:${active.email}`} className="text-brand hover:underline">{active.email}</a>],
                      ["Phone", active.phone ? <a href={`tel:${active.phone.replace(/[^\d+]/g, "")}`} dir="ltr" className="hover:underline">{active.phone}</a> : null],
                      ["Company", active.company],
                      ["Service", active.service],
                      ["Budget", active.budget],
                      ["Language", active.lang?.toUpperCase()],
                    ] as const
                  ).map(([k, v]) =>
                    v ? (
                      <div key={k}>
                        <dt className="text-xs text-fg/45">{k}</dt>
                        <dd className="mt-0.5 font-medium">{v}</dd>
                      </div>
                    ) : null,
                  )}
                </dl>
                <p className="mt-6 whitespace-pre-wrap text-[15px] leading-relaxed" dir="auto">
                  {active.message}
                </p>
                <div className="mt-8 flex flex-wrap gap-2">
                  <a
                    href={`mailto:${active.email}?subject=${encodeURIComponent("Re: your message to PSIPROD")}&body=${encodeURIComponent(`\n\n---\n${active.name} wrote:\n${active.message}`)}`}
                    className="inline-flex h-10 items-center gap-2 rounded-lg bg-brand px-4 text-sm font-medium text-white hover:bg-brand-600"
                  >
                    <Icon name="reply" className="h-4 w-4" /> {tr("Reply by e-mail")}
                  </a>
                  {active.phone && (
                    <a href={`https://wa.me/${active.phone.replace(/[^\d]/g, "")}`} target="_blank" rel="noreferrer" className="inline-flex h-10 items-center gap-2 rounded-lg border border-fg/10 px-4 text-sm font-medium hover:bg-fg/[0.03]">
                      {tr("WhatsApp")}
                    </a>
                  )}
                </div>
              </article>
            )}
          </div>
        </div>
      )}
    </>
  );
}

/* ================================================================ media */

export function MediaPage() {
  const { can } = useAdmin();
  return (
    <>
      <PageHeader title={tr("Media library")} description={tr("Images and videos used on the website. JPG and PNG uploads are resized and converted to WEBP automatically. Site assets are the images that ship with the website (read-only).")} actions={can("users") ? <StorageCheck /> : undefined} />
      <Card>
        <MediaLibrary />
      </Card>
    </>
  );
}

