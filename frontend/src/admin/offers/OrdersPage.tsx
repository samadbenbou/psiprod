import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { api } from "../../lib/api";
import { money, round2 } from "../biz/calc";
import { StatTile } from "../charts";
import { Badge, Button, Empty, Field, Input, Loading, Modal, PageHeader, Select, Textarea, formatDate, useFeedback, useLoad } from "../ui";
import { tr } from "../i18n";
import { Table, offLabel, useDebounced } from "./shared";

type Status = "new" | "confirmed" | "completed" | "cancelled";
type Order = {
  id: number;
  service_title: string;
  name: string;
  email: string;
  phone: string;
  company: string;
  message: string | null;
  preferred_date: string | null;
  subtotal: number | null;
  discount: number;
  total: number | null;
  discount_source: "" | "coupon" | "referral";
  discount_type: string;
  discount_value: number;
  min_order: number;
  coupon_code: string;
  status: Status;
  notes: string | null;
  created_at: string;
  completed_at: string | null;
  referrer_name: string | null;
  referrer_email: string | null;
  flagged: boolean | null;
  quote_id: number | null;
  quote_number: string | null;
  quote_status: string | null;
  quote_total: number | null;
  quote_sent_at: string | null;
};
type Data = { items: Order[]; counts: Partial<Record<Status, number>>; revenue: number; discounts: number };

const STATUS: Record<Status, { label: string; tone: "red" | "amber" | "green" | "neutral" }> = {
  new: { label: "New", tone: "red" },
  confirmed: { label: "Confirmed", tone: "amber" },
  completed: { label: "Completed", tone: "green" },
  cancelled: { label: "Cancelled", tone: "neutral" },
};

const offerLabel = (o: Order) => (o.discount_source ? `${o.discount_source === "referral" ? tr("Referral") : o.coupon_code} · ${offLabel(o.discount_type, o.discount_value)}` : "—");
/** Same rule as api/_lib/promo.js, to show the total before saving. */
const discountOf = (o: Order, price: number) => (!o.discount_source || price < o.min_order ? 0 : round2(Math.min(price, o.discount_type === "percent" ? (price * o.discount_value) / 100 : o.discount_value)));

export default function OrdersPage() {
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const search = useDebounced(q);
  const { data, loading, reload } = useLoad<Data>(`admin/orders?q=${encodeURIComponent(search)}&status=${status}`);
  const open = data?.items.find((o) => o.id === Number(params.get("id"))) ?? null;
  const show = (id: number | null) => setParams(id ? { id: String(id) } : {}, { replace: true });

  return (
    <>
      <PageHeader title="Online bookings" description="Services booked on the website. Mark a booking completed when the service is done: this counts the coupon and rewards the friend who referred the client." />
      {data && (
        <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatTile label={tr("To confirm")} value={String(data.counts.new ?? 0)} icon="cart" tone={data.counts.new ? "brand" : "default"} />
          <StatTile label={tr("Confirmed")} value={String(data.counts.confirmed ?? 0)} icon="calendar" />
          <StatTile label={tr("Completed bookings")} value={money(data.revenue)} icon="coins" tone="success" sub={tr("{n} bookings", { n: data.counts.completed ?? 0 })} />
          <StatTile label={tr("Discounts given")} value={money(data.discounts)} icon="percent" />
        </div>
      )}
      <div className="mb-4 flex flex-wrap gap-3">
        <Input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={tr("Search by client, service or code…")} className="min-w-[220px] flex-1" />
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
        <Empty icon="cart" title={search || status ? "No booking matches" : "No bookings yet"} text={search || status ? undefined : "Visitors book from the page of each service. Set a price in Content → Services, or leave “On quote”."} />
      ) : (
        <Table head={["Booking", "Client", "Offer", "Total", "Status", ""]}>
          {data.items.map((o) => (
            <tr key={o.id}>
              <td>
                <span className="font-medium">{o.service_title}</span>
                <span className="block text-xs text-fg/45">
                  <span dir="ltr">#{o.id}</span> · {formatDate(o.created_at)}
                </span>
              </td>
              <td>
                {o.name}
                <span className="block text-xs text-fg/45">{o.company || o.email}</span>
              </td>
              <td className="text-fg/70">
                {offerLabel(o)} {o.flagged && <Badge tone="amber">To check</Badge>}
              </td>
              <td className="font-medium tabular-nums">{o.total === null ? <span className="font-normal text-fg/50">{tr("On quote")}</span> : money(o.total)}</td>
              <td>
                <Badge tone={STATUS[o.status].tone}>{STATUS[o.status].label}</Badge>
              </td>
              <td className="text-end">
                <Button size="sm" onClick={() => show(o.id)}>
                  {tr("View booking")}
                </Button>
              </td>
            </tr>
          ))}
        </Table>
      )}
      <OrderModal order={open} onClose={() => show(null)} onSaved={() => void reload()} />
    </>
  );
}

function OrderModal({ order: current, onClose, onSaved }: { order: Order | null; onClose: () => void; onSaved: () => void }) {
  const fb = useFeedback();
  // Kept while the window closes, so that its content does not disappear before the animation ends.
  const [o, setO] = useState<Order | null>(current);
  const [price, setPrice] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState("");
  useEffect(() => {
    if (!current) return;
    setO(current);
    setPrice(current.subtotal === null ? "" : String(current.subtotal));
    setNotes(current.notes ?? "");
  }, [current]);
  if (!o) return null;
  const closed = o.status === "completed" || o.status === "cancelled";
  const value = Number(price) || 0;
  const discount = closed ? o.discount : discountOf(o, value);

  const save = async (status: Status, sendQuote = false) => {
    if (status === "cancelled" && !(await fb.confirm({ title: "Cancel this booking?", text: "The coupon can be used again, and a referral reward that was not used yet is withdrawn. This cannot be undone.", confirmLabel: "Cancel the booking", danger: true }))) return;
    if (status === "completed" && !(await fb.confirm({ title: "Mark as completed?", text: "The price can no longer change. If a friend referred this client, their reward coupon is created and sent now.", confirmLabel: "Mark as completed" }))) return;
    setBusy(sendQuote ? "quote" : status);
    try {
      const r = await api<{ quote: string; reward: { code: string; email: string } | null }>(`admin/orders/${o.id}`, { method: "PUT", json: { status, notes, send_quote: sendQuote || undefined, ...(closed ? {} : { subtotal: price === "" ? null : Number(price) }) } });
      fb.success(r.quote ? tr("Quote {number} sent to {email}.", { number: r.quote, email: o.email }) : r.reward ? tr("Completed. Reward {code} created for {email}.", r.reward) : "Saved");
      onSaved();
      onClose();
    } catch (e) {
      fb.error(e);
      if (sendQuote) onSaved(); // the price is saved and the quote exists, even when the e-mail failed
    } finally {
      setBusy("");
    }
  };

  const facts: [string, string | null][] = [
    ["E-mail", o.email],
    ["Phone", o.phone],
    ["Company", o.company],
    ["Preferred date", o.preferred_date && formatDate(o.preferred_date, false)],
    ["Offer", o.discount_source ? offerLabel(o) : null],
    ["Referred by", o.referrer_email && `${o.referrer_name || ""} (${o.referrer_email})`],
    ["Message", o.message],
  ];
  return (
    <Modal
      open={!!current}
      onClose={onClose}
      title={`#${o.id} · ${o.service_title}`}
      footer={
        <>
          {o.status !== "cancelled" && (
            <Button variant="danger" loading={busy === "cancelled"} disabled={!!busy} onClick={() => void save("cancelled")}>
              {tr("Cancel the booking")}
            </Button>
          )}
          {!closed && (
            <Button loading={busy === "completed"} disabled={!!busy || !value} title={value ? undefined : tr("Set the price of the booking first.")} onClick={() => void save("completed")}>
              {tr("Mark as completed")}
            </Button>
          )}
          <Button variant="primary" loading={busy === "confirmed" || busy === o.status} disabled={!!busy} onClick={() => void save(o.status === "new" ? "confirmed" : o.status)}>
            {o.status === "new" ? tr("Confirm") : tr("Save")}
          </Button>
        </>
      }
    >
      <div className="mb-5 flex items-center gap-3">
        <p className="text-lg font-semibold">{o.name}</p>
        <Badge tone={STATUS[o.status].tone}>{STATUS[o.status].label}</Badge>
      </div>
      <dl className="space-y-2 text-sm">
        {facts
          .filter(([, v]) => v)
          .map(([k, v]) => (
            <div key={k} className="grid grid-cols-[130px_minmax(0,1fr)] gap-3">
              <dt className="text-fg/50">{tr(k)}</dt>
              <dd className="whitespace-pre-line break-words">{v}</dd>
            </div>
          ))}
      </dl>
      {o.flagged && <p className="mt-4 rounded-xl bg-amber-500/10 p-3 text-sm text-amber-800 dark:text-amber-300">{tr("This client booked from the same internet connection as the friend who referred them. Check that they are two different people before you complete the booking.")}</p>}
      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <Field label="Price before discount, VAT included (MAD)">
          <Input type="number" min={0} step="any" value={price} onChange={(e) => setPrice(e.target.value)} disabled={closed} placeholder={tr("On quote")} />
        </Field>
        <div className="rounded-xl bg-fg/[0.03] p-3 text-sm">
          <p className="flex justify-between gap-3 text-fg/60">
            {tr("Discount")} <span>{discount ? `− ${money(discount)}` : "—"}</span>
          </p>
          <p className="mt-1.5 flex justify-between gap-3 font-semibold">
            {tr("Total")} <span>{value ? money(round2(value - discount)) : tr("On quote")}</span>
          </p>
          {!!o.discount_source && value > 0 && !discount && <p className="mt-1.5 text-xs text-amber-700">{tr("This price is below the minimum of the coupon ({min}).", { min: money(o.min_order) })}</p>}
        </div>
        {o.status !== "cancelled" && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-fg/10 p-3 text-sm sm:col-span-2">
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{tr("Quote for the client")}</p>
              {o.quote_number ? (
                <p className="mt-0.5 text-fg/60">
                  <Link to={`/admin/sales/quotes/${o.quote_id}`} className="font-medium text-brand underline-offset-2 hover:underline" dir="ltr">
                    {o.quote_number}
                  </Link>{" "}
                  · {money(o.quote_total ?? 0)} · {o.quote_sent_at ? tr("sent on {date}", { date: formatDate(o.quote_sent_at) }) : tr("not sent yet")}
                </p>
              ) : (
                <p className="mt-0.5 text-fg/60">{tr(value ? "Creates the quote with the discount and e-mails it to the client." : "Set the price above, then send the quote in one click.")}</p>
              )}
            </div>
            <Button size="sm" loading={busy === "quote"} disabled={!!busy || !value} onClick={() => void save(o.status, true)}>
              {tr(o.quote_number ? "Send the quote again" : "Send the quote")}
            </Button>
          </div>
        )}
        <Field label="Notes for the team" className="sm:col-span-2">
          <Textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}
