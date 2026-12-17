import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router";
import { api } from "../lib/api";
import { cn } from "../lib/utils";
import { MediaLibrary } from "./media";
import { useAdmin } from "./context";
import { ROLES, roleLabel } from "./roles";
import { Badge, Button, Card, Empty, Field, Icon, IconButton, Input, Loading, Modal, PageHeader, PasswordInput, Select, formatDate, useFeedback, useLoad } from "./ui";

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
  created_at: string;
};

type Stats = { projects: number; services: number; clients: number; messages: number; unread: number; media: number; recent: Message[] };

/* ============================================================ dashboard */

export function Dashboard() {
  const { user } = useAdmin();
  const { data } = useLoad<Stats>("admin/stats");
  const hour = new Date().getHours();
  const hello = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";

  const cards = [
    { label: "Projects", value: data?.projects, to: "/admin/projects", icon: "projects" },
    { label: "Services", value: data?.services, to: "/admin/services", icon: "services" },
    { label: "Clients", value: data?.clients, to: "/admin/clients", icon: "clients" },
    { label: "Unread messages", value: data?.unread, to: "/admin/messages", icon: "messages", accent: !!data?.unread },
  ];

  const actions = [
    { label: "Add a project", text: "Publish a new case study", to: "/admin/projects/new", icon: "plus" },
    { label: "Edit website texts", text: "Headings, paragraphs & SEO", to: "/admin/texts", icon: "texts" },
    { label: "Upload media", text: "Images and videos", to: "/admin/media", icon: "upload" },
    { label: "Contact details", text: "Phones, address, socials", to: "/admin/settings", icon: "settings" },
  ];

  return (
    <>
      <PageHeader
        title={`${hello}, ${user?.name?.split(" ")[0] || ""}`}
        description="Here is what's happening on psiprod.com."
        actions={
          <a href="/" target="_blank" rel="noreferrer" className="inline-flex h-10 items-center gap-2 rounded-lg border border-fg/10 bg-surface px-4 text-sm font-medium hover:bg-fg/[0.03]">
            <Icon name="external" className="h-4 w-4" /> View website
          </a>
        }
      />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {cards.map((c) => (
          <Link key={c.label} to={c.to} className={cn("group rounded-2xl border p-5 transition-shadow hover:shadow-lg", c.accent ? "border-brand bg-brand text-white" : "border-fg/[0.07] bg-surface")}>
            <div className="flex items-center justify-between">
              <span className={cn("grid h-10 w-10 place-items-center rounded-xl", c.accent ? "bg-white/15" : "bg-fg/[0.04] text-fg/60")}>
                <Icon name={c.icon} />
              </span>
              <Icon name="external" className={cn("h-4 w-4 opacity-0 transition-opacity group-hover:opacity-60")} />
            </div>
            <p className="mt-5 text-3xl font-bold tabular-nums">{data ? c.value : "–"}</p>
            <p className={cn("mt-1 text-sm", c.accent ? "text-white/80" : "text-fg/50")}>{c.label}</p>
          </Link>
        ))}
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <Card title="Latest messages" actions={<Link to="/admin/messages" className="text-sm font-medium text-brand hover:underline">Open inbox</Link>} padded={false}>
          {!data ? (
            <Loading />
          ) : data.recent.length === 0 ? (
            <div className="p-6">
              <Empty icon="messages" title="No messages yet" text="Messages sent through the contact form will appear here." />
            </div>
          ) : (
            <ul>
              {data.recent.map((m) => (
                <li key={m.id} className="border-b border-fg/[0.06] last:border-0">
                  <Link to={`/admin/messages?id=${m.id}`} className="flex items-start gap-4 px-5 py-4 hover:bg-fg/[0.02] sm:px-6">
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-ink text-sm font-semibold uppercase text-white">{m.name.slice(0, 1)}</span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2">
                        <span className={cn("truncate", !m.is_read && "font-semibold")}>{m.name}</span>
                        {!m.is_read && <Badge tone="red">New</Badge>}
                        <span className="ms-auto shrink-0 text-xs text-fg/40">{formatDate(m.created_at)}</span>
                      </span>
                      <span className="mt-0.5 block truncate text-sm text-fg/50">{m.message}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title="Quick actions" padded={false}>
          <ul>
            {actions.map((a) => (
              <li key={a.label} className="border-b border-fg/[0.06] last:border-0">
                <Link to={a.to} className="flex items-center gap-4 px-5 py-4 hover:bg-fg/[0.02]">
                  <span className="grid h-9 w-9 place-items-center rounded-lg bg-brand/10 text-brand">
                    <Icon name={a.icon} className="h-4 w-4" />
                  </span>
                  <span>
                    <span className="block text-sm font-medium">{a.label}</span>
                    <span className="block text-xs text-fg/45">{a.text}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </>
  );
}

/* ============================================================= messages */

export function MessagesPage() {
  const fb = useFeedback();
  const { refreshStats } = useAdmin();
  const { data, setData, loading } = useLoad<{ items: Message[] }>("admin/messages");
  const [filter, setFilter] = useState<"all" | "unread">("all");
  const [activeId, setActiveId] = useState<number | null>(() => {
    const p = new URLSearchParams(window.location.search).get("id");
    return p ? Number(p) : null;
  });
  const items = data?.items ?? [];
  const list = useMemo(() => (filter === "unread" ? items.filter((m) => !m.is_read) : items), [items, filter]);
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

  if (loading && !data) return <Loading />;

  const unread = items.filter((m) => !m.is_read).length;

  return (
    <>
      <PageHeader title="Messages" description="Requests sent through the website contact form." />
      {items.length === 0 ? (
        <Empty icon="messages" title="Your inbox is empty" text="When someone fills in the contact form, the message appears here and is also e-mailed to the notification address set in Settings." />
      ) : (
        <div className="grid min-h-[60vh] overflow-hidden rounded-2xl border border-fg/[0.07] bg-surface lg:grid-cols-[380px_minmax(0,1fr)]">
          <div className={cn("border-fg/[0.07] lg:border-e", active && "hidden lg:block")}>
            <div className="flex gap-1 border-b border-fg/[0.06] p-2">
              {(["all", "unread"] as const).map((f) => (
                <button key={f} type="button" onClick={() => setFilter(f)} className={cn("rounded-lg px-3 py-1.5 text-[13px] font-medium", filter === f ? "bg-ink text-white" : "text-fg/55 hover:bg-fg/5")}>
                  {f === "all" ? `All (${items.length})` : `Unread (${unread})`}
                </button>
              ))}
            </div>
            <ul className="max-h-[70vh] overflow-y-auto">
              {list.map((m) => (
                <li key={m.id}>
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
              {list.length === 0 && <li className="px-4 py-10 text-center text-sm text-fg/45">No unread messages.</li>}
            </ul>
          </div>
          <div className={cn("min-w-0", !active && "hidden lg:block")}>
            {!active ? (
              <div className="grid h-full place-items-center p-10 text-sm text-fg/40">Select a message to read it.</div>
            ) : (
              <article className="p-5 sm:p-8">
                <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
                  <button type="button" onClick={() => setActiveId(null)} className="inline-flex items-center gap-1.5 text-sm text-fg/50 hover:text-fg lg:hidden">
                    <Icon name="back" className="h-4 w-4" /> All messages
                  </button>
                  <div className="ms-auto flex gap-1">
                    <IconButton icon="eyeOff" label="Mark as unread" onClick={() => void setRead(active, false)} />
                    <IconButton icon="trash" label="Delete" onClick={() => void remove(active)} className="hover:text-brand" />
                  </div>
                </div>
                <h2 className="text-xl font-bold">{active.name}</h2>
                <p className="mt-1 text-sm text-fg/45">{formatDate(active.created_at)}</p>
                <dl className="mt-6 grid gap-x-6 gap-y-4 rounded-xl bg-fg/[0.025] p-5 text-sm sm:grid-cols-2">
                  {(
                    [
                      ["E-mail", <a href={`mailto:${active.email}`} className="text-brand hover:underline">{active.email}</a>],
                      ["Phone", active.phone ? <a href={`tel:${active.phone}`} className="hover:underline">{active.phone}</a> : null],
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
                    <Icon name="reply" className="h-4 w-4" /> Reply by e-mail
                  </a>
                  {active.phone && (
                    <a href={`https://wa.me/${active.phone.replace(/[^\d]/g, "")}`} target="_blank" rel="noreferrer" className="inline-flex h-10 items-center gap-2 rounded-lg border border-fg/10 px-4 text-sm font-medium hover:bg-fg/[0.03]">
                      WhatsApp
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
  return (
    <>
      <PageHeader title="Media library" description="Images and videos used on the website. JPG and PNG uploads are resized and converted to WEBP automatically. Site assets are the images that ship with the website (read-only)." />
      <Card>
        <MediaLibrary />
      </Card>
    </>
  );
}

/* ================================================================ users */

type AdminUser = { id: number; name: string; email: string; role: string; last_login_at: string | null; created_at: string };

export function UsersPage() {
  const fb = useFeedback();
  const { user } = useAdmin();
  const { data, loading, reload } = useLoad<{ items: AdminUser[] }>("admin/users");
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: "", email: "", password: "", role: "editor" });
  const [saving, setSaving] = useState(false);

  const create = async () => {
    setSaving(true);
    try {
      await api("admin/users", { method: "POST", json: form });
      fb.success("User created");
      setOpen(false);
      setForm({ name: "", email: "", password: "", role: "editor" });
      void reload();
    } catch (e) {
      fb.error(e);
    } finally {
      setSaving(false);
    }
  };

  const changeRole = async (u: AdminUser, role: string) => {
    try {
      await api(`admin/users/${u.id}`, { method: "PUT", json: { role } });
      fb.success(`${u.name} is now ${roleLabel(role)}`);
      void reload();
    } catch (e) {
      fb.error(e);
    }
  };

  const remove = async (u: AdminUser) => {
    const ok = await fb.confirm({ title: "Remove this user?", text: `${u.name} (${u.email}) will no longer be able to sign in.`, confirmLabel: "Remove", danger: true });
    if (!ok) return;
    try {
      await api(`admin/users/${u.id}`, { method: "DELETE" });
      fb.success("User removed");
      void reload();
    } catch (e) {
      fb.error(e);
    }
  };

  return (
    <>
      <PageHeader
        title="Users & roles"
        description="People who can sign in to this admin panel. The role decides which sections each person sees: commercial module, recruitment, content or marketing."
        actions={
          <Button variant="primary" icon="plus" onClick={() => setOpen(true)}>
            Add user
          </Button>
        }
      />
      {loading && !data ? (
        <Loading />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-fg/[0.07] bg-surface">
          <table className="w-full min-w-[760px] text-sm">
            <thead>
              <tr className="border-b border-fg/[0.06] text-start text-xs text-fg/45">
                <th className="px-5 py-3 text-start font-medium">Name</th>
                <th className="px-5 py-3 text-start font-medium">E-mail</th>
                <th className="px-5 py-3 text-start font-medium">Role</th>
                <th className="px-5 py-3 text-start font-medium">Last sign-in</th>
                <th className="w-12" />
              </tr>
            </thead>
            <tbody>
              {(data?.items ?? []).map((u) => (
                <tr key={u.id} className="border-b border-fg/[0.05] last:border-0">
                  <td className="px-5 py-3.5 font-medium">
                    {u.name} {u.id === user?.id && <Badge>You</Badge>}
                  </td>
                  <td className="px-5 py-3.5 text-fg/60">{u.email}</td>
                  <td className="px-5 py-2.5">
                    {u.id === user?.id ? (
                      <Badge>{roleLabel(u.role)}</Badge>
                    ) : (
                      <Select value={u.role || "admin"} onChange={(e) => void changeRole(u, e.target.value)} className="h-9 w-auto min-w-[190px] text-[13px]" aria-label={`Role of ${u.name}`}>
                        {ROLES.map((r) => (
                          <option key={r.value} value={r.value}>
                            {r.label}
                          </option>
                        ))}
                      </Select>
                    )}
                  </td>
                  <td className="px-5 py-3.5 text-fg/60">{formatDate(u.last_login_at)}</td>
                  <td className="px-3">{u.id !== user?.id && <IconButton icon="trash" label="Remove user" onClick={() => void remove(u)} className="hover:text-brand" />}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Add a user"
        size="sm"
        footer={
          <>
            <Button onClick={() => setOpen(false)}>Cancel</Button>
            <Button variant="primary" loading={saving} onClick={() => void create()} disabled={!form.name || !form.email || form.password.length < 8}>
              Create user
            </Button>
          </>
        }
      >
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            void create();
          }}
        >
          <Field label="Name" required>
            <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoFocus />
          </Field>
          <Field label="E-mail" required>
            <Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} autoComplete="off" />
          </Field>
          <Field label="Role" hint={ROLES.find((r) => r.value === form.role)?.text}>
            <Select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
              {ROLES.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Password" required hint="At least 8 characters. Share it with the person privately; they can change it in My account.">
            <PasswordInput value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} autoComplete="new-password" />
          </Field>
          <button type="submit" className="hidden" />
        </form>
      </Modal>
    </>
  );
}

/* ============================================================== account */

export function AccountPage() {
  const fb = useFeedback();
  const { user, setUser } = useAdmin();
  const [form, setForm] = useState({ name: user?.name ?? "", email: user?.email ?? "", current_password: "", new_password: "", confirm: "" });
  const [saving, setSaving] = useState(false);
  const mismatch = !!form.new_password && form.new_password !== form.confirm;

  const save = async () => {
    if (mismatch) return;
    setSaving(true);
    try {
      const r = await api<{ user: typeof user }>("admin/account", {
        method: "PUT",
        json: { name: form.name, email: form.email, current_password: form.current_password, new_password: form.new_password },
      });
      if (r.user) setUser(r.user);
      setForm((f) => ({ ...f, current_password: "", new_password: "", confirm: "" }));
      fb.success(form.new_password ? "Account and password updated" : "Account updated");
    } catch (e) {
      fb.error(e);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <PageHeader title="My account" description="Your name, sign-in e-mail and password." />
      <form
        className="max-w-xl"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <Card>
          <div className="space-y-5">
            <Field label="Name">
              <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </Field>
            <Field label="E-mail">
              <Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </Field>
            <hr className="border-fg/[0.06]" />
            <Field label="New password" hint="Leave empty to keep your current password. At least 8 characters.">
              <PasswordInput value={form.new_password} onChange={(e) => setForm({ ...form, new_password: e.target.value })} autoComplete="new-password" />
            </Field>
            {form.new_password && (
              <Field label="Repeat new password">
                <PasswordInput value={form.confirm} onChange={(e) => setForm({ ...form, confirm: e.target.value })} autoComplete="new-password" />
                {mismatch && form.confirm && <p className="mt-1 text-xs text-brand-600">The passwords do not match.</p>}
              </Field>
            )}
            <hr className="border-fg/[0.06]" />
            <Field label="Current password" required hint="Required to confirm any change.">
              <PasswordInput value={form.current_password} onChange={(e) => setForm({ ...form, current_password: e.target.value })} autoComplete="current-password" />
            </Field>
          </div>
          <div className="mt-6 flex justify-end">
            <Button type="submit" variant="primary" icon="check" loading={saving} disabled={!form.current_password || mismatch}>
              Save changes
            </Button>
          </div>
        </Card>
      </form>
    </>
  );
}
