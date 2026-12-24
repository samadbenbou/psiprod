import { useMemo, useState, type FormEvent } from "react";
import { api } from "../../lib/api";
import { money } from "../biz/calc";
import { Badge, Button, Empty, Field, IconButton, Input, Loading, Modal, PageHeader, Select, Toggle, formatDate, useFeedback, useLoad } from "../ui";
import { tr } from "../i18n";
import { Table, offLabel } from "./shared";
import { useRowSelect } from "../select";

export type Coupon = {
  id: number;
  code: string;
  description: string;
  discount_type: "percent" | "fixed";
  discount_value: number;
  min_order: number;
  max_uses: number | null;
  used_count: number;
  reserved: number;
  expires_on: string | null;
  expired: boolean | null;
  email: string;
  source: "admin" | "welcome" | "referral" | "retired";
  active: boolean;
};
type Draft = { id?: number; code: string; description: string; discount_type: string; discount_value: string; min_order: string; max_uses: string; expires_on: string; active: boolean };

const EMPTY: Draft = { code: "", description: "", discount_type: "percent", discount_value: "10", min_order: "", max_uses: "", expires_on: "", active: true };
const SOURCES: Record<string, string> = { admin: "Created here", welcome: "Welcome offer", referral: "Referral reward" };

export default function CouponsPage() {
  const fb = useFeedback();
  const { data, loading, reload } = useLoad<{ items: Coupon[] }>("admin/coupons");
  const [source, setSource] = useState("admin");
  const [q, setQ] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const items = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (data?.items ?? []).filter((c) => (!source || c.source === source) && (!needle || `${c.code} ${c.description} ${c.email}`.toLowerCase().includes(needle)));
  }, [data, source, q]);

  const edit = (c: Coupon) =>
    setDraft({ id: c.id, code: c.code, description: c.description, discount_type: c.discount_type, discount_value: String(c.discount_value), min_order: c.min_order ? String(c.min_order) : "", max_uses: c.max_uses === null ? "" : String(c.max_uses), expires_on: c.expires_on ?? "", active: c.active });
  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    setBusy(true);
    try {
      await api(draft.id ? `admin/coupons/${draft.id}` : "admin/coupons", { method: draft.id ? "PUT" : "POST", json: draft });
      setDraft(null);
      fb.success("Saved");
      void reload();
    } catch (err) {
      fb.error(err);
    } finally {
      setBusy(false);
    }
  };
  const remove = async (c: Coupon) => {
    if (!(await fb.confirm({ title: "Delete this coupon?", text: "People who have this code will not be able to use it any more.", confirmLabel: "Delete", danger: true }))) return;
    try {
      await api(`admin/coupons/${c.id}`, { method: "DELETE" });
      fb.success("Deleted");
      void reload();
    } catch (e) {
      fb.error(e);
    }
  };
  const copy = (code: string) => navigator.clipboard.writeText(code).then(() => fb.success("Copied"), fb.error);
  const state = (c: Coupon) =>
    !c.active ? <Badge>Off</Badge> : c.expired ? <Badge tone="amber">Expired</Badge> : c.max_uses !== null && c.used_count + c.reserved >= c.max_uses ? <Badge tone="amber">Used up</Badge> : <Badge tone="green">In use</Badge>;
  const set = (k: keyof Draft, v: string | boolean) => setDraft((d) => (d ? { ...d, [k]: v } : d));

  const sel = useRowSelect({ rows: items, path: (r) => `admin/coupons/${r.id}`, text: "People who have this code will not be able to use it any more.", onDeleted: () => void reload() });

  return (
    <>
      {sel.bar}
      <PageHeader
        title="Coupons"
        description="Promo codes for online bookings. Each person can use a code once."
        actions={
          <Button variant="primary" icon="plus" onClick={() => setDraft(EMPTY)}>
            {tr("New coupon")}
          </Button>
        }
      />
      <div className="mb-4 flex flex-wrap gap-3">
        <Input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={tr("Search by code or e-mail…")} className="min-w-[220px] flex-1" />
        <Select value={source} onChange={(e) => setSource(e.target.value)} className="w-auto min-w-[180px]" aria-label={tr("Origin")}>
          <option value="">{tr("All coupons")}</option>
          {Object.entries(SOURCES).map(([k, v]) => (
            <option key={k} value={k}>
              {tr(v)}
            </option>
          ))}
        </Select>
      </div>
      {loading && !data ? (
        <Loading />
      ) : !items.length ? (
        <Empty icon="percent" title="No coupon here yet" text="Create a promo code and share it with your clients." />
      ) : (
        <Table head={["Code", "Discount", "Minimum", "Used", "Valid until", "Status", ""]}>
          {items.map((c) => (
            <tr key={c.id} {...sel.row(c)}>
              <td>
                <button type="button" onClick={() => void copy(c.code)} title={tr("Copy")} className="font-mono font-semibold hover:text-brand" dir="ltr">
                  {c.code}
                </button>
                <span className="block text-xs text-fg/45">{c.email || c.description}</span>
              </td>
              <td className="font-medium">{offLabel(c.discount_type, c.discount_value)}</td>
              <td className="text-fg/60">{c.min_order ? money(c.min_order) : "—"}</td>
              <td className="tabular-nums text-fg/70">
                {c.used_count} / {c.max_uses ?? "∞"}
                {c.reserved > 0 && <span className="block text-xs text-fg/45">{tr("{n} in open bookings", { n: c.reserved })}</span>}
              </td>
              <td className="text-fg/60">{c.expires_on ? formatDate(c.expires_on, false) : "—"}</td>
              <td>{state(c)}</td>
              <td>
                <div className="flex justify-end">
                  <IconButton icon="edit" label="Edit" onClick={() => edit(c)} />
                  <IconButton icon="trash" label="Delete" onClick={() => void remove(c)} className="hover:text-brand" />
                </div>
              </td>
            </tr>
          ))}
        </Table>
      )}
      <Modal
        open={!!draft}
        onClose={() => setDraft(null)}
        title={draft?.id ? draft.code : tr("New coupon")}
        footer={
          <>
            <Button variant="ghost" onClick={() => setDraft(null)}>
              {tr("Cancel")}
            </Button>
            <Button variant="primary" type="submit" form="coupon-form" loading={busy}>
              {tr("Save")}
            </Button>
          </>
        }
      >
        {draft && (
          <form id="coupon-form" onSubmit={save} className="grid gap-4 sm:grid-cols-2">
            {!draft.id && (
              <Field label="Code" hint="Letters, digits and dashes. Leave empty for a random code." className="sm:col-span-2">
                <Input value={draft.code} onChange={(e) => set("code", e.target.value.toUpperCase())} placeholder="RAMADAN20" maxLength={40} dir="ltr" autoFocus className="font-mono" />
              </Field>
            )}
            <Field label="Type">
              <Select value={draft.discount_type} onChange={(e) => set("discount_type", e.target.value)}>
                <option value="percent">{tr("Percentage")}</option>
                <option value="fixed">{tr("Amount (MAD)")}</option>
              </Select>
            </Field>
            <Field label="Value" required>
              <Input type="number" min={0.01} step="any" max={draft.discount_type === "percent" ? 100 : undefined} required value={draft.discount_value} onChange={(e) => set("discount_value", e.target.value)} />
            </Field>
            <Field label="Minimum price (MAD)" hint="0 = no minimum">
              <Input type="number" min={0} step="any" value={draft.min_order} onChange={(e) => set("min_order", e.target.value)} />
            </Field>
            <Field label="Maximum uses" hint="Empty = unlimited">
              <Input type="number" min={1} value={draft.max_uses} onChange={(e) => set("max_uses", e.target.value)} />
            </Field>
            <Field label="Last valid day" hint="Empty = no end date">
              <Input type="date" value={draft.expires_on} onChange={(e) => set("expires_on", e.target.value)} />
            </Field>
            <Field label="Note for the team">
              <Input value={draft.description} onChange={(e) => set("description", e.target.value)} maxLength={190} />
            </Field>
            <div className="sm:col-span-2">
              <Toggle checked={draft.active} onChange={(v) => set("active", v)} label="Coupon is active" hint="Bookings already made keep their discount when you change or stop a coupon." />
            </div>
          </form>
        )}
      </Modal>
    </>
  );
}
