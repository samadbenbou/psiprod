import { useState, type FormEvent } from "react";
import { api } from "../../lib/api";
import { money } from "../biz/calc";
import { Badge, Button, Card, Empty, Field, IconButton, Input, Loading, PageHeader, SaveBar, Toggle, formatDate, useFeedback, useLoad } from "../ui";
import { tr } from "../i18n";
import { Table, useSettings } from "./shared";

type Settings = { enabled: boolean; friend_percent: number; reward_percent: number; reward_valid_days: number; link_valid_days: number };
type Referrer = { id: number; email: string; name: string; active: boolean; expires_at: string | null; expired: boolean; url: string; friends: number; completed: number; revenue: number };
type Entry = {
  id: number;
  status: "pending" | "completed" | "cancelled";
  friend_name: string;
  friend_email: string;
  referrer_name: string;
  referrer_email: string;
  flagged: boolean;
  created_at: string;
  discount: number;
  order_id: number;
  service_title: string;
  reward_percent: number;
  reward_code: string | null;
  reward_used: boolean | null;
};

const STATUS = { pending: { label: "Booked", tone: "amber" }, completed: { label: "Completed", tone: "green" }, cancelled: { label: "Cancelled", tone: "neutral" } } as const;

export default function ReferralsPage() {
  const fb = useFeedback();
  const { form, set, dirty, saving, save, reset } = useSettings<Settings>("admin/referrals", "admin/referrals/settings");
  const { data, reload } = useLoad<{ board: Referrer[]; log: Entry[] }>("admin/referrals");
  const [person, setPerson] = useState({ email: "", name: "" });
  const [busy, setBusy] = useState(false);

  const copy = (url: string) => navigator.clipboard.writeText(url).then(() => fb.success("Link copied"), fb.error);
  const create = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await api<{ url: string }>("admin/referrals/links", { method: "POST", json: { ...person, lang: "fr" } });
      setPerson({ email: "", name: "" });
      await copy(r.url);
      void reload();
    } catch (err) {
      fb.error(err);
    } finally {
      setBusy(false);
    }
  };
  const switchLink = async (r: Referrer) => {
    try {
      await api(`admin/referrals/links/${r.id}`, { method: "PUT", json: { active: !r.active } });
      void reload();
    } catch (e) {
      fb.error(e);
    }
  };

  return (
    <>
      <PageHeader title="Refer a friend" description="A friend who books with a personal link gets a discount on their first booking. When it is completed, the person who shared the link receives a reward coupon." />
      {!form || !data ? (
        <Loading />
      ) : (
        <div className="space-y-6">
          <div className="grid gap-6 lg:grid-cols-2">
            <Card title="Programme">
              <div className="space-y-5">
                <Toggle checked={form.enabled} onChange={(v) => set("enabled", v)} label="Programme open" hint="Shows “Refer a friend” in the footer and after a booking. When it is off, existing links give no discount; rewards already earned stay valid." />
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Friend's discount (%)">
                    <Input type="number" min={1} max={100} value={form.friend_percent} onChange={(e) => set("friend_percent", Number(e.target.value))} />
                  </Field>
                  <Field label="Link valid (days)" hint="Shown to the friend as a countdown. Applies to new links, and to a link created again after it expired.">
                    <Input type="number" min={1} max={365} value={form.link_valid_days} onChange={(e) => set("link_valid_days", Number(e.target.value))} />
                  </Field>
                  <Field label="Reward (%)">
                    <Input type="number" min={0} max={100} value={form.reward_percent} onChange={(e) => set("reward_percent", Number(e.target.value))} />
                  </Field>
                  <Field label="Reward valid (days)">
                    <Input type="number" min={1} max={3650} value={form.reward_valid_days} onChange={(e) => set("reward_valid_days", Number(e.target.value))} />
                  </Field>
                </div>
              </div>
            </Card>
            <Card title="Create a link for someone" description="For a client or a lead. The same person always gets the same link; if it expired, it works again.">
              <form onSubmit={create} className="grid gap-4 sm:grid-cols-2">
                <Field label="E-mail" required>
                  <Input type="email" required value={person.email} onChange={(e) => setPerson({ ...person, email: e.target.value })} />
                </Field>
                <Field label="Name">
                  <Input value={person.name} onChange={(e) => setPerson({ ...person, name: e.target.value })} />
                </Field>
                <Button type="submit" icon="link" loading={busy} className="sm:col-span-2">
                  {tr("Create and copy the link")}
                </Button>
              </form>
            </Card>
          </div>
          <section>
            <h2 className="mb-3 font-semibold">{tr("Leaderboard")}</h2>
            {!data.board.length ? (
              <Empty icon="share" title="Nobody has a link yet" />
            ) : (
              <Table head={["", "Person", "Friends who booked", "Completed", "Revenue brought", "Valid until", "Link", ""]}>
                {data.board.map((r, i) => (
                  <tr key={r.id} className={r.active ? "" : "opacity-50"}>
                    <td className="font-semibold tabular-nums text-fg/40">{i + 1}</td>
                    <td>
                      <span className="font-medium">{r.name || r.email}</span>
                      {r.name && <span className="block text-xs text-fg/45">{r.email}</span>}
                    </td>
                    <td className="tabular-nums">{r.friends}</td>
                    <td className="tabular-nums">{r.completed}</td>
                    <td className="tabular-nums">{money(r.revenue)}</td>
                    <td className="whitespace-nowrap">{r.expired ? <Badge tone="neutral">Expired</Badge> : r.expires_at ? formatDate(r.expires_at, false) : "—"}</td>
                    <td className="max-w-[220px] truncate text-xs text-fg/50" dir="ltr">
                      {r.url}
                    </td>
                    <td>
                      <div className="flex justify-end">
                        <IconButton icon="copy" label="Copy link" onClick={() => void copy(r.url)} />
                        <IconButton icon={r.active ? "eyeOff" : "eye"} label={r.active ? "Turn this link off" : "Turn this link on"} onClick={() => void switchLink(r)} />
                      </div>
                    </td>
                  </tr>
                ))}
              </Table>
            )}
          </section>
          <section>
            <h2 className="mb-3 font-semibold">{tr("Referred friends")}</h2>
            {!data.log.length ? (
              <Empty icon="clients" title="No referred booking yet" />
            ) : (
              <Table head={["Friend", "Referred by", "Booking", "Discount", "Reward", "Status"]}>
                {data.log.map((f) => (
                  <tr key={f.id}>
                    <td>
                      <span className="font-medium">{f.friend_name}</span> {f.flagged && <Badge tone="amber">To check</Badge>}
                      <span className="block text-xs text-fg/45">{f.friend_email}</span>
                    </td>
                    <td>
                      {f.referrer_name || f.referrer_email}
                      {f.referrer_name && <span className="block text-xs text-fg/45">{f.referrer_email}</span>}
                    </td>
                    <td className="text-fg/70">
                      {f.service_title}
                      <span className="block text-xs text-fg/45">
                        <span dir="ltr">#{f.order_id}</span> · {formatDate(f.created_at, false)}
                      </span>
                    </td>
                    <td className="tabular-nums">{f.discount ? money(f.discount) : "—"}</td>
                    <td>
                      {f.reward_code ? <span className="font-mono text-xs">{f.reward_code}</span> : <span className="text-fg/45">{f.reward_percent} %</span>}
                      {f.reward_used && <span className="block text-xs text-emerald-700">{tr("Used")}</span>}
                    </td>
                    <td>
                      <Badge tone={STATUS[f.status].tone}>{STATUS[f.status].label}</Badge>
                    </td>
                  </tr>
                ))}
              </Table>
            )}
          </section>
        </div>
      )}
      <SaveBar dirty={dirty} saving={saving} onSave={() => void save()} onReset={reset} />
    </>
  );
}
