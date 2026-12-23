import { useEffect, useState, type FormEvent } from "react";
import { api } from "../../lib/api";
import { cn } from "../../lib/utils";
import { StatTile } from "../charts";
import { Badge, Button, Empty, Field, IconButton, Input, Loading, Modal, PageHeader, Select, formatDate, useFeedback, useLoad } from "../ui";
import { tr } from "../i18n";
import { useRowSelect } from "../select";

type Subscriber = { id: number; email: string; name: string; lang: string; source: string; status: string; created_at: string };
type Data = {
  items: Subscriber[];
  counts: { total: number; subscribed: number; unsubscribed: number; last30: number };
  languages: { lang: string; count: number }[];
};

const LANG_NAMES: Record<string, string> = { en: "English", fr: "Français", ar: "العربية" };

export default function SubscribersPage() {
  const fb = useFeedback();
  const [q, setQ] = useState("");
  const [debounced, setDebounced] = useState("");
  const [status, setStatus] = useState("");
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ email: "", name: "", lang: "fr" });
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => setDebounced(q.trim()), 250);
    return () => window.clearTimeout(t);
  }, [q]);
  const { data, setData, loading, reload } = useLoad<Data>(`admin/subscribers?q=${encodeURIComponent(debounced)}&status=${status}`);

  const toggle = async (s: Subscriber) => {
    try {
      const next = s.status === "subscribed" ? "unsubscribed" : "subscribed";
      const r = await api<{ item: Subscriber }>(`admin/subscribers/${s.id}`, { method: "PUT", json: { status: next } });
      if (data) setData({ ...data, items: data.items.map((x) => (x.id === s.id ? r.item : x)) });
      fb.success(next === "subscribed" ? "Subscribed again" : "Unsubscribed");
    } catch (e) {
      fb.error(e);
    }
  };

  const remove = async (s: Subscriber) => {
    const ok = await fb.confirm({ title: "Delete this subscriber?", text: `${s.email} will be removed from the list. To stop sending e-mails but keep a trace, unsubscribe instead.`, confirmLabel: "Delete", danger: true });
    if (!ok) return;
    try {
      await api(`admin/subscribers/${s.id}`, { method: "DELETE" });
      if (data) setData({ ...data, items: data.items.filter((x) => x.id !== s.id) });
      fb.success("Deleted");
    } catch (e) {
      fb.error(e);
    }
  };

  const add = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api("admin/subscribers", { method: "POST", json: form });
      setAdding(false);
      setForm({ email: "", name: "", lang: form.lang });
      fb.success("Subscriber added");
      void reload();
    } catch (err) {
      fb.error(err);
    } finally {
      setBusy(false);
    }
  };

  const c = data?.counts;
  const sel = useRowSelect({ rows: data?.items ?? [], path: (r) => `admin/subscribers/${r.id}`, text: "Les abonnés choisis seront retirés de la liste.", onDeleted: () => void reload() });

  return (
    <>
      {sel.bar}
      <PageHeader
        title={tr("Newsletter")}
        description={tr("People who signed up from the website footer. Export the list to Brevo, Mailchimp or any e-mailing tool.")}
        actions={
          <>
            <a href="/api/admin/subscribers/export" className="inline-flex h-10 items-center gap-2 rounded-lg border border-fg/10 bg-surface px-4 text-sm font-medium hover:bg-fg/[0.03]" download>
              {tr("Export CSV")}
            </a>
            <Button variant="primary" icon="plus" onClick={() => setAdding(true)}>
              {tr("Add subscriber")}
            </Button>
          </>
        }
      />
      {c && (
        <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatTile label={tr("Subscribed")} value={String(c.subscribed)} icon="mail" tone="success" />
          <StatTile label={tr("New in the last 30 days")} value={String(c.last30)} icon="trendUp" />
          <StatTile label={tr("Unsubscribed")} value={String(c.unsubscribed)} icon="eyeOff" />
          <div className="rounded-2xl border border-fg/[0.07] bg-surface p-5">
            <p className="text-sm text-fg/50">{tr("Languages")}</p>
            <ul className="mt-3 space-y-1.5 text-sm">
              {(data?.languages ?? []).length === 0 && <li className="text-fg/40">—</li>}
              {(data?.languages ?? []).map((l) => (
                <li key={l.lang} className="flex justify-between gap-3">
                  <span className="text-fg/70">{LANG_NAMES[l.lang] || l.lang}</span>
                  <span className="font-semibold tabular-nums">{l.count}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
      <div className="mb-4 flex flex-wrap gap-3">
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={tr("Search by e-mail or name…")} className="min-w-[220px] flex-1" type="search" />
        <Select value={status} onChange={(e) => setStatus(e.target.value)} className="w-auto min-w-[180px]">
          <option value="">{tr("All statuses")}</option>
          <option value="subscribed">{tr("Subscribed")}</option>
          <option value="unsubscribed">{tr("Unsubscribed")}</option>
        </Select>
      </div>
      {loading && !data ? (
        <Loading />
      ) : !data?.items.length ? (
        <Empty icon="mail" title={debounced || status ? tr("No subscriber matches") : tr("No subscribers yet")} text={debounced || status ? undefined : tr("The sign-up form is in the website footer.")} />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-fg/[0.07] bg-surface">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="border-b border-fg/[0.07] text-xs text-fg/50">
              <tr>
                <th className="px-4 py-3 text-start font-medium">{tr("E-mail")}</th>
                <th className="px-4 py-3 text-start font-medium">{tr("Language")}</th>
                <th className="px-4 py-3 text-start font-medium">{tr("Source")}</th>
                <th className="px-4 py-3 text-start font-medium">{tr("Signed up")}</th>
                <th className="px-4 py-3 text-start font-medium">{tr("Status")}</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody>
              {data.items.map((s) => (
                <tr key={s.id} {...sel.row(s)} className="border-b border-fg/[0.05] last:border-b-0">
                  <td className="px-4 py-2.5">
                    <a href={`mailto:${s.email}`} className={cn("font-medium hover:text-brand", s.status !== "subscribed" && "text-fg/45")}>
                      {s.email}
                    </a>
                    {s.name && <span className="block text-xs text-fg/45">{s.name}</span>}
                  </td>
                  <td className="px-4 py-2.5 text-fg/70">{LANG_NAMES[s.lang] || s.lang}</td>
                  <td className="px-4 py-2.5 text-fg/55">{s.source || "—"}</td>
                  <td className="px-4 py-2.5 tabular-nums text-fg/55">{formatDate(s.created_at, false)}</td>
                  <td className="px-4 py-2.5">{s.status === "subscribed" ? <Badge tone="green">{tr("Subscribed")}</Badge> : <Badge>{tr("Unsubscribed")}</Badge>}</td>
                  <td className="px-4 py-2.5">
                    <div className="flex justify-end">
                      <Button size="sm" variant="ghost" onClick={() => void toggle(s)}>
                        {s.status === "subscribed" ? tr("Unsubscribe") : tr("Resubscribe")}
                      </Button>
                      <IconButton icon="trash" label={tr("Delete")} onClick={() => void remove(s)} className="hover:text-brand" />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {data && data.items.length > 0 && <p className="mt-3 text-xs text-fg/40">{data.items.length} {tr("shown ·")} {c?.total ?? 0} {tr("in total")}</p>}

      <Modal
        open={adding}
        onClose={() => setAdding(false)}
        title={tr("Add a subscriber")}
        footer={
          <>
            <Button variant="ghost" onClick={() => setAdding(false)}>
              {tr("Cancel")}
            </Button>
            <Button variant="primary" type="submit" form="add-subscriber" loading={busy}>
              {tr("Add")}
            </Button>
          </>
        }
      >
        <form id="add-subscriber" onSubmit={add} className="space-y-4">
          <p className="text-sm text-fg/55">{tr("Only add people who agreed to receive your e-mails.")}</p>
          <Field label={tr("E-mail")} required>
            <Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required autoFocus />
          </Field>
          <Field label={tr("Name")}>
            <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </Field>
          <Field label={tr("Language")}>
            <Select value={form.lang} onChange={(e) => setForm({ ...form, lang: e.target.value })}>
              <option value="fr">{tr("Français")}</option>
              <option value="en">{tr("English")}</option>
              <option value="ar">{tr("العربية")}</option>
            </Select>
          </Field>
        </form>
      </Modal>
    </>
  );
}
