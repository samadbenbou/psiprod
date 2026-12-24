import { useMemo, useState, type FormEvent } from "react";
import { api } from "../../lib/api";
import { StatTile } from "../charts";
import { Badge, Button, Empty, Field, IconButton, Input, PhoneField, Loading, Modal, PageHeader, Select, Textarea, Toggle, formatDate, useFeedback, useLoad } from "../ui";
import { tr } from "../i18n";
import type { Coupon } from "./CouponsPage";
import { Table, offLabel, useDebounced } from "./shared";
import { useRowSelect } from "../select";

type Lead = {
  id: number;
  email: string;
  name: string;
  phone: string;
  lang: string;
  source: string;
  status: string;
  marketing_consent: boolean;
  coupon_code: string | null;
  coupon_used: boolean | null;
  invite_code: string | null;
  sent: number;
  last_sent: string | null;
  created_at: string;
};
type Data = { items: Lead[]; counts: { total: number; consent: number; converted: number; last30: number }; sources: string[]; mail: { ready: boolean; from: string } };

const STATUS: Record<string, string> = { new: "New", contacted: "Contacted", converted: "Converted", lost: "Lost" };
const SOURCES: Record<string, string> = { popup: "Offer popup", footer: "Newsletter", booking: "Online booking", referral: "Referral", admin: "Added here", website: "Website" };
const BATCH = 50;

export default function LeadsPage() {
  const fb = useFeedback();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [source, setSource] = useState("");
  const search = useDebounced(q);
  const { data, setData, loading, reload } = useLoad<Data>(`admin/leads?q=${encodeURIComponent(search)}&status=${status}&source=${encodeURIComponent(source)}`);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [adding, setAdding] = useState(false);
  const [sending, setSending] = useState(false);
  const items = useMemo(() => data?.items ?? [], [data]);
  // Only what is on screen can be selected: a hidden lead never receives an e-mail by surprise.
  const selected = items.filter((l) => picked.has(l.id));
  const all = items.length > 0 && selected.length === items.length;
  const toggle = (id: number) => {
    const next = new Set(picked);
    if (!next.delete(id)) next.add(id);
    setPicked(next);
  };

  const update = async (l: Lead, json: Record<string, unknown>) => {
    try {
      const r = await api<{ item: Lead }>(`admin/leads/${l.id}`, { method: "PUT", json });
      if (data) setData({ ...data, items: data.items.map((x) => (x.id === l.id ? r.item : x)) });
      fb.success("Saved");
    } catch (e) {
      fb.error(e);
    }
  };
  const remove = async (l: Lead) => {
    if (!(await fb.confirm({ title: "Delete this lead?", text: "The address is also removed from the newsletter list. This person can then sign up for the welcome offer again.", confirmLabel: "Delete", danger: true }))) return;
    try {
      await api(`admin/leads/${l.id}`, { method: "DELETE" });
      fb.success("Deleted");
      void reload();
    } catch (e) {
      fb.error(e);
    }
  };
  const invite = async (l: Lead) => {
    try {
      const r = await api<{ url: string }>("admin/referrals/links", { method: "POST", json: { email: l.email, name: l.name, lang: l.lang } });
      await navigator.clipboard.writeText(r.url);
      fb.success("Referral link copied");
    } catch (e) {
      fb.error(e);
    }
  };

  const c = data?.counts;
  const sel = useRowSelect({ rows: items, path: (r) => `admin/leads/${r.id}`, text: "The address is also removed from the newsletter list. This person can then sign up for the welcome offer again.", onStart: () => setPicked(new Set()), onDeleted: () => void reload() });

  return (
    <>
      {sel.bar}
      <PageHeader
        title="Leads"
        description="Everybody who left an e-mail address on the website: offer popup, newsletter, bookings and referral links."
        actions={
          <>
            <a href="/api/admin/leads/export" className="inline-flex h-10 items-center gap-2 rounded-lg border border-fg/10 bg-surface px-4 text-sm font-medium hover:bg-fg/[0.03]" download>
              {tr("Export CSV")}
            </a>
            <Button icon="plus" onClick={() => setAdding(true)}>
              {tr("Add a lead")}
            </Button>
            <Button variant="primary" icon="mail" disabled={!selected.length} onClick={() => setSending(true)}>
              {selected.length ? tr("Send an e-mail ({n})", { n: selected.length }) : tr("Send an e-mail")}
            </Button>
          </>
        }
      />
      {c && (
        <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatTile label={tr("Leads")} value={String(c.total)} icon="userCheck" />
          <StatTile label={tr("New in the last 30 days")} value={String(c.last30)} icon="trendUp" />
          <StatTile label={tr("Accept promotions")} value={String(c.consent)} icon="mail" />
          <StatTile label={tr("Converted")} value={String(c.converted)} icon="check" tone="success" sub={c.total ? `${Math.round((c.converted / c.total) * 100)} %` : undefined} />
        </div>
      )}
      <div className="mb-4 flex flex-wrap gap-3">
        <Input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={tr("Search by e-mail, name or code…")} className="min-w-[220px] flex-1" />
        <Select value={status} onChange={(e) => setStatus(e.target.value)} className="w-auto min-w-[160px]" aria-label={tr("Status")}>
          <option value="">{tr("All statuses")}</option>
          {Object.entries(STATUS).map(([k, v]) => (
            <option key={k} value={k}>
              {tr(v)}
            </option>
          ))}
        </Select>
        <Select value={source} onChange={(e) => setSource(e.target.value)} className="w-auto min-w-[160px]" aria-label={tr("Source")}>
          <option value="">{tr("All sources")}</option>
          {(data?.sources ?? []).map((s) => (
            <option key={s} value={s}>
              {tr(SOURCES[s] ?? s)}
            </option>
          ))}
        </Select>
      </div>
      {loading && !data ? (
        <Loading />
      ) : !items.length ? (
        <Empty icon="userCheck" title={search || status || source ? "No lead matches" : "No leads yet"} text={search || status || source ? undefined : "Turn on the offer popup to start collecting addresses."} />
      ) : (
        <>
          <label className="mb-3 inline-flex cursor-pointer items-center gap-2 text-sm text-fg/60">
            <input type="checkbox" className="h-4 w-4 accent-brand" checked={all} onChange={() => setPicked(all ? new Set() : new Set(items.map((l) => l.id)))} />
            {tr("Select all ({n})", { n: items.length })}
          </label>
          <Table min={980} head={["", "E-mail", "Source", "Date", "Coupon", "Promotions", "E-mails sent", "Status", ""]}>
            {items.map((l) => (
              <tr key={l.id} {...sel.row(l)}>
                <td>
                  <input type="checkbox" className="h-4 w-4 accent-brand" checked={picked.has(l.id)} onChange={() => toggle(l.id)} aria-label={l.email} />
                </td>
                <td>
                  <a href={`mailto:${l.email}`} className="font-medium hover:text-brand">
                    {l.email}
                  </a>
                  <span className="block text-xs text-fg/45">{l.name && `${l.name} · `}{l.phone && <><bdi dir="ltr">{l.phone}</bdi> · </>}{l.lang.toUpperCase()}</span>
                </td>
                <td className="text-fg/60">{tr(SOURCES[l.source] ?? l.source) || "—"}</td>
                <td className="tabular-nums text-fg/60">{formatDate(l.created_at, false)}</td>
                <td>
                  {l.coupon_code ? <span className="font-mono text-xs">{l.coupon_code}</span> : <span className="text-fg/40">—</span>}
                  {l.coupon_used && <span className="block text-xs text-emerald-700">{tr("Used")}</span>}
                </td>
                <td>
                  {l.marketing_consent ? (
                    <button type="button" title={tr("Stop sending promotions")} onClick={() => void update(l, { marketing_consent: false })}>
                      <Badge tone="green">Accepted</Badge>
                    </button>
                  ) : (
                    <Badge>No</Badge>
                  )}
                </td>
                <td className="text-fg/60">
                  {l.sent || "—"}
                  {l.last_sent && <span className="block text-xs text-fg/45">{formatDate(l.last_sent, false)}</span>}
                </td>
                <td>
                  <Select value={l.status} onChange={(e) => void update(l, { status: e.target.value })} className="w-[130px]" aria-label={tr("Status")}>
                    {Object.entries(STATUS).map(([k, v]) => (
                      <option key={k} value={k}>
                        {tr(v)}
                      </option>
                    ))}
                  </Select>
                </td>
                <td>
                  <div className="flex justify-end">
                    <IconButton icon="share" label="Copy a referral link" onClick={() => void invite(l)} />
                    <IconButton icon="trash" label="Delete" onClick={() => void remove(l)} className="hover:text-brand" />
                  </div>
                </td>
              </tr>
            ))}
          </Table>
        </>
      )}
      <AddLead open={adding} onClose={() => setAdding(false)} onSaved={() => void reload()} />
      {data && (
        <SendModal
          open={sending}
          leads={selected}
          mail={data.mail}
          onClose={() => setSending(false)}
          onSent={() => {
            setPicked(new Set());
            void reload();
          }}
        />
      )}
    </>
  );
}

function AddLead({ open, onClose, onSaved }: { open: boolean; onClose: () => void; onSaved: () => void }) {
  const fb = useFeedback();
  const [form, setForm] = useState({ email: "", name: "", phone: "", lang: "fr", consent: false });
  const [busy, setBusy] = useState(false);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api("admin/leads", { method: "POST", json: form });
      setForm({ email: "", name: "", phone: "", lang: form.lang, consent: false });
      fb.success("Saved");
      onSaved();
      onClose();
    } catch (err) {
      fb.error(err);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={tr("Add a lead")}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {tr("Cancel")}
          </Button>
          <Button variant="primary" type="submit" form="lead-form" loading={busy}>
            {tr("Add")}
          </Button>
        </>
      }
    >
      <form id="lead-form" onSubmit={save} className="space-y-4">
        <Field label="E-mail" required>
          <Input type="email" required autoFocus value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
        </Field>
        <Field label="Name">
          <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </Field>
        <Field label="Phone" htmlFor="lead-phone">
          <PhoneField id="lead-phone" value={form.phone} onChange={(phone) => setForm({ ...form, phone })} />
        </Field>
        <Field label="Language">
          <Select value={form.lang} onChange={(e) => setForm({ ...form, lang: e.target.value })}>
            <option value="fr">Français</option>
            <option value="en">English</option>
            <option value="ar">العربية</option>
          </Select>
        </Field>
        <Toggle checked={form.consent} onChange={(consent) => setForm({ ...form, consent })} label="Agreed to receive promotions" hint="Only if this person told you so." />
      </form>
    </Modal>
  );
}

function SendModal({ open, leads, mail, onClose, onSent }: { open: boolean; leads: Lead[]; mail: Data["mail"]; onClose: () => void; onSent: () => void }) {
  const fb = useFeedback();
  const coupons = useLoad<{ items: Coupon[] }>(open ? "admin/coupons" : null);
  const [kind, setKind] = useState<"promo" | "welcome">("promo");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [coupon, setCoupon] = useState("");
  const [progress, setProgress] = useState(-1);
  // One campaign per message: pressing Send again after a failure only reaches the people who did not get it.
  const [campaign, setCampaign] = useState(() => crypto.randomUUID());
  const change = (fn: () => void) => {
    fn();
    setCampaign(crypto.randomUUID());
  };
  const to = leads.filter((l) => (kind === "welcome" ? l.coupon_code && !l.coupon_used : l.marketing_consent));
  const usable = (coupons.data?.items ?? []).filter((c) => c.source === "admin" && c.active && !c.expired && !c.email);

  const send = async (e: FormEvent) => {
    e.preventDefault();
    if (!(await fb.confirm({ title: "Send this e-mail?", text: tr("It goes to {n} people now and cannot be taken back.", { n: to.length }), confirmLabel: "Send" }))) return;
    let sent = 0;
    let failed = 0;
    try {
      for (let i = 0; i < to.length; i += BATCH) {
        setProgress(i);
        const r = await api<{ sent: number; failed: number }>("admin/leads/send", { method: "POST", json: { ids: to.slice(i, i + BATCH).map((l) => l.id), campaign, kind, subject, body, coupon_id: coupon ? Number(coupon) : null } });
        sent += r.sent;
        failed += r.failed;
      }
    } catch (err) {
      setProgress(-1);
      return fb.error(err);
    }
    setProgress(-1);
    if (failed) return fb.error(new Error(tr("{sent} sent, {failed} failed. Press Send again to retry the ones that failed.", { sent, failed })));
    fb.success(tr("{n} e-mails sent", { n: sent }));
    change(() => {
      setSubject("");
      setBody("");
      setCoupon("");
    });
    onSent();
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={() => progress < 0 && onClose()}
      title={tr("Send an e-mail")}
      size="lg"
      footer={
        <Button variant="primary" type="submit" form="send-form" icon="mail" loading={progress >= 0} disabled={!to.length || !mail.ready}>
          {progress >= 0 ? `${progress} / ${to.length}` : tr("Send to {n}", { n: to.length })}
        </Button>
      }
    >
      <form id="send-form" onSubmit={send} className="space-y-4">
        {!mail.ready && <p className="rounded-xl bg-amber-500/10 p-3 text-sm text-amber-800 dark:text-amber-300">{tr("E-mail sending is not set up yet: add RESEND_API_KEY in Vercel.")}</p>}
        <Field label="E-mail type">
          <Select value={kind} onChange={(e) => change(() => setKind(e.target.value as typeof kind))}>
            <option value="promo">{tr("Promotion")}</option>
            <option value="welcome">{tr("Welcome code (send again)")}</option>
          </Select>
        </Field>
        <p className="text-sm text-fg/60">
          {tr("From")} <span dir="ltr">{mail.from}</span>.{" "}
          {to.length < leads.length && tr(kind === "promo" ? "{n} selected people did not accept promotions and will not receive it." : "{n} selected people have no unused welcome code.", { n: leads.length - to.length })}
        </p>
        {kind === "promo" ? (
          <>
            <Field label="Subject" required>
              <Input required maxLength={200} value={subject} onChange={(e) => change(() => setSubject(e.target.value))} />
            </Field>
            <Field label="Message" required hint="{name} is replaced by the person's name. The greeting, your logo, a booking button and the unsubscribe link are added automatically.">
              <Textarea required rows={8} maxLength={10000} value={body} onChange={(e) => change(() => setBody(e.target.value))} />
            </Field>
            <Field label="Coupon in the message">
              <Select value={coupon} onChange={(e) => change(() => setCoupon(e.target.value))}>
                <option value="">{tr("None")}</option>
                {usable.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code} · {offLabel(c.discount_type, c.discount_value)}
                  </option>
                ))}
              </Select>
            </Field>
          </>
        ) : (
          <p className="text-sm text-fg/60">{tr("Each person receives their own welcome code again, in their language.")}</p>
        )}
      </form>
    </Modal>
  );
}
