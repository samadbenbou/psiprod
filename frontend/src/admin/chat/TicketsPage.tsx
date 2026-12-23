import { useCallback, useState } from "react";
import { useSearchParams } from "react-router";
import { api } from "../../lib/api";
import { cn } from "../../lib/utils";
import { StatTile } from "../charts";
import { tr } from "../i18n";
import { timeAgo, useOnNotification } from "../notifications";
import { Table, useDebounced } from "../offers/shared";
import { Badge, Button, Empty, Field, IconButton, Input, Loading, Modal, PageHeader, Select, Textarea, formatDate, useFeedback, useLoad } from "../ui";
import { useRowSelect } from "../select";

type Status = "new" | "in_progress" | "resolved";
type Ticket = {
  id: number;
  ref: string;
  type: string;
  status: Status;
  name: string;
  email: string;
  phone: string;
  reference: string;
  subject: string;
  lang: string;
  needs_reply: boolean;
  assigned_to: number | null;
  assigned_name: string;
  last_message_at: string;
  created_at: string;
};
type Message = { id: number; sender: "client" | "agent"; agent_name: string; body: string; created_at: string };
type Detail = { item: Ticket; messages: Message[]; agents: { id: number; name: string }[]; emailed?: boolean };
type Data = { items: Ticket[]; counts: Record<Status | "needs_reply", number> };

const STATUS: Record<Status, { label: string; tone: "red" | "amber" | "green" }> = {
  new: { label: "Received", tone: "red" },
  in_progress: { label: "In progress", tone: "amber" },
  resolved: { label: "Resolved", tone: "green" },
};
const TYPE: Record<string, string> = { complaint: "Complaint", technical: "Technical problem", billing: "Invoice or payment", other: "Other" };

/** Complaints and support requests sent from /<lang>/support. */
export default function TicketsPage() {
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const search = useDebounced(q);
  const { data, loading, reload } = useLoad<Data>(`admin/tickets?q=${encodeURIComponent(search)}&status=${status}`);
  useOnNotification(["ticket"], () => void reload());
  const id = Number(params.get("id")) || null;
  const show = (n: number | null) => setParams(n ? { id: String(n) } : {}, { replace: true });

  const sel = useRowSelect({ rows: data?.items ?? [], path: (r) => `admin/tickets/${r.id}`, text: "Les tickets choisis et leurs messages seront supprimés définitivement.", onDeleted: () => void reload() });

  return (
    <>
      {sel.bar}
      <PageHeader title="Complaints & support" description="Tickets opened by clients on the website. The client gets every answer by e-mail, with a private link to follow the ticket." />
      {data && (
        <div className="mb-6 grid gap-4 sm:grid-cols-3">
          <StatTile label={tr("Waiting for an answer")} value={String(data.counts.needs_reply)} icon="alert" tone={data.counts.needs_reply ? "brand" : "default"} />
          <StatTile label={tr("In progress")} value={String(data.counts.in_progress)} icon="clock" />
          <StatTile label={tr("Resolved")} value={String(data.counts.resolved)} icon="check" tone="success" />
        </div>
      )}
      <div className="mb-4 flex flex-wrap gap-3">
        <Input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={tr("Search by number, client or subject…")} className="min-w-[220px] flex-1" />
        <Select value={status} onChange={(e) => setStatus(e.target.value)} className="w-auto min-w-[180px]" aria-label={tr("Status")}>
          <option value="">{tr("All statuses")}</option>
          {Object.entries(STATUS).map(([k, s]) => (
            <option key={k} value={k}>
              {tr(s.label)}
            </option>
          ))}
        </Select>
      </div>
      {loading && !data ? (
        <Loading />
      ) : !data?.items.length ? (
        <Empty icon="check" title={search || status ? "No ticket matches" : "No tickets yet"} text={search || status ? undefined : "Clients open them from “Complaints & support”, at the bottom of the website."} />
      ) : (
        <Table head={["Ticket", "Client", "Assigned to", "Status", ""]}>
          {data.items.map((x) => (
            <tr key={x.id} {...sel.row(x)}>
              <td>
                <span className={cn("block max-w-[340px] truncate", x.needs_reply ? "font-semibold" : "font-medium")} dir="auto">
                  {x.subject}
                </span>
                <span className="block text-xs text-fg/45">
                  <span dir="ltr">{x.ref}</span> · {tr(TYPE[x.type] ?? "Other")} · {timeAgo(x.last_message_at)}
                </span>
              </td>
              <td>
                {x.name}
                <span className="block text-xs text-fg/45">{x.email}</span>
              </td>
              <td>{x.assigned_name || <span className="text-fg/45">{tr("Nobody")}</span>}</td>
              <td>
                <span className="flex flex-wrap gap-1">
                  <Badge tone={STATUS[x.status].tone}>{STATUS[x.status].label}</Badge>
                  {x.needs_reply && x.status !== "new" && <Badge tone="red">Needs reply</Badge>}
                </span>
              </td>
              <td className="text-end">
                <Button size="sm" onClick={() => show(x.id)}>
                  {tr("Ouvrir")}
                </Button>
              </td>
            </tr>
          ))}
        </Table>
      )}
      {id && <TicketModal key={id} id={id} onClose={() => show(null)} onChange={() => void reload()} />}
    </>
  );
}

function TicketModal({ id, onClose, onChange }: { id: number; onClose: () => void; onChange: () => void }) {
  const fb = useFeedback();
  const { data: loaded, loading, reload } = useLoad<Detail>(`admin/tickets/${id}`);
  const [saved, setSaved] = useState<Detail | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState("");
  useOnNotification(["ticket"], () => {
    setSaved(null);
    void reload();
  });
  const data = saved ?? loaded;
  const close = useCallback(async () => {
    if (text.trim() && !(await fb.confirm({ title: "Discard this answer?", text: "It has not been sent.", confirmLabel: "Discard" }))) return;
    onClose();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, onClose]);

  const act = async (label: string, call: () => Promise<Detail>) => {
    setBusy(label);
    try {
      const r = await call();
      setSaved(r);
      onChange();
      return r;
    } catch (e) {
      fb.error(e);
      return null;
    } finally {
      setBusy("");
    }
  };
  const patch = (label: string, json: object) => act(label, () => api<Detail>(`admin/tickets/${id}`, { method: "PATCH", json }));
  const reply = async () => {
    const r = await act("reply", () => api<Detail>(`admin/tickets/${id}/reply`, { method: "POST", json: { body: text.trim() } }));
    if (!r) return;
    setText("");
    if (r.emailed) fb.success(tr("Answer sent by e-mail to {email}", { email: r.item.email }));
    else fb.error(tr("The answer is saved, but the e-mail could not be sent."));
  };
  const remove = async () => {
    if (!(await fb.confirm({ title: "Delete this ticket?", text: "The ticket and its messages will be permanently deleted.", confirmLabel: "Delete", danger: true }))) return;
    try {
      await api(`admin/tickets/${id}`, { method: "DELETE" });
      fb.success("Ticket deleted");
      onChange();
      onClose();
    } catch (e) {
      fb.error(e);
    }
  };

  const x = data?.item;
  return (
    <Modal
      open
      onClose={() => void close()}
      size="lg"
      title={x ? <span dir="auto">{`${x.ref} · ${x.subject}`}</span> : tr("Ticket")}
      footer={
        x && (
          <div className="flex w-full flex-wrap items-center justify-between gap-2">
            <IconButton icon="trash" label="Delete" onClick={() => void remove()} className="hover:text-brand" />
            <div className="flex flex-wrap gap-2">
              {x.status !== "resolved" && (
                <Button icon="check" loading={busy === "resolve"} disabled={!!busy} onClick={() => void patch("resolve", { status: "resolved" })}>
                  {tr("Mark as resolved")}
                </Button>
              )}
              <Button variant="primary" icon="reply" loading={busy === "reply"} disabled={!!busy || !text.trim()} onClick={() => void reply()}>
                {tr("Send")}
              </Button>
            </div>
          </div>
        )
      }
    >
      {!data || !x ? (
        loading ? <Loading /> : <p className="py-6 text-center text-sm text-fg/50">{tr("No ticket matches")}</p>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
            <span className="font-semibold">{x.name}</span>
            <a href={`mailto:${x.email}`} className="text-brand hover:underline">
              {x.email}
            </a>
            {x.phone && (
              <a href={`tel:${x.phone.replace(/[^\d+]/g, "")}`} dir="ltr" className="text-brand hover:underline">
                {x.phone}
              </a>
            )}
          </div>
          <p className="mt-1 text-[13px] text-fg/50">
            {tr(TYPE[x.type] ?? "Other")} · {formatDate(x.created_at)}
            {x.reference && (
              <>
                {" · "}
                {tr("Reference")} : <span dir="auto">{x.reference}</span>
              </>
            )}
          </p>
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <Field label="Status">
              <Select value={x.status} disabled={!!busy} onChange={(e) => void patch("status", { status: e.target.value })}>
                {Object.entries(STATUS).map(([k, s]) => (
                  <option key={k} value={k}>
                    {tr(s.label)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Assigned to">
              <Select value={String(x.assigned_to ?? "")} disabled={!!busy} onChange={(e) => void patch("assign", { assigned_to: Number(e.target.value) || 0 })}>
                <option value="">{tr("Nobody")}</option>
                {/* The colleague may have left, or lost access to the inbox. */}
                {x.assigned_to && !data.agents.some((a) => a.id === x.assigned_to) && <option value={x.assigned_to}>{x.assigned_name}</option>}
                {data.agents.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <ul className="mt-6 space-y-3">
            {data.messages.map((m) => (
              <li key={m.id} className={cn("rounded-xl p-4 text-sm", m.sender === "agent" ? "ms-6 bg-brand/[0.07]" : "me-6 bg-fg/[0.04]")}>
                <p className="flex flex-wrap justify-between gap-x-3 text-xs text-fg/50">
                  <span className="font-semibold text-fg/75">{m.sender === "agent" ? m.agent_name : x.name}</span>
                  {timeAgo(m.created_at)}
                </p>
                <p dir="auto" className="mt-1.5 leading-relaxed whitespace-pre-line break-words">
                  {m.body}
                </p>
              </li>
            ))}
          </ul>
          <Textarea rows={4} dir="auto" value={text} maxLength={5000} onChange={(e) => setText(e.target.value)} placeholder={tr("Answer to the client…")} aria-label={tr("Answer to the client…")} className="mt-4" />
        </>
      )}
    </Modal>
  );
}
