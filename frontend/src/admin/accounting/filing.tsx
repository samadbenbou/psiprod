/** Files to send to the DGI and the CNSS, and payments to them (mirrors api/_lib/accounting-filing.js). */
import { useEffect, useState } from "react";
import { api } from "../../lib/api";
import { dateFr, money, today } from "../biz/calc";
import { downloadBlob } from "../biz/pdf";
import { tr } from "../i18n";
import { Button, Field, IconButton, Input, Modal, useFeedback } from "../ui";

export type FileData = { name: string; mime: string; data: string };
export type StatePayment = { id: number; kind: string; period: string; date: string; amount: number; penalty: number; reference: string };
export type ToPay = { kind: "cnss" | "ir" | "is" | "is_advance"; period: string; amount: number; title: string };

export function saveFile(f: FileData) {
  downloadBlob(new Blob([Uint8Array.from(atob(f.data), (c) => c.charCodeAt(0))], { type: f.mime }), f.name);
}

/** Record a payment made on the site of the DGI or the CNSS. */
export function PaymentModal({ target, onClose, onSaved }: { target: ToPay | null; onClose: () => void; onSaved: () => void }) {
  const fb = useFeedback();
  const [f, setF] = useState({ date: today(), amount: "", penalty: "", reference: "" });
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (target) setF({ date: today(), amount: target.amount > 0 ? String(target.amount) : "", penalty: "", reference: "" });
  }, [target]);
  const save = async () => {
    setSaving(true);
    try {
      await api("admin/accounting/payments", { method: "POST", json: { kind: target?.kind, period: target?.period, ...f } });
      fb.success(tr("Paiement enregistré."));
      onSaved();
    } catch (e) {
      fb.error(e);
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal
      open={!!target}
      onClose={onClose}
      title={target?.title || ""}
      footer={
        <Button variant="primary" icon="check" loading={saving} disabled={!(Number(f.amount.replace(",", ".")) > 0) || !f.date} onClick={save}>
          {tr("Enregistrer le paiement")}
        </Button>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={tr("Date du paiement")} required>
          <Input type="date" max={today()} value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} />
        </Field>
        <Field label={tr("Montant (MAD)")} required>
          <Input inputMode="decimal" dir="ltr" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} />
        </Field>
        <Field label={tr("Pénalités et majorations")}>
          <Input inputMode="decimal" dir="ltr" value={f.penalty} onChange={(e) => setF({ ...f, penalty: e.target.value })} />
        </Field>
        <Field label={tr("N° de quittance")}>
          <Input value={f.reference} onChange={(e) => setF({ ...f, reference: e.target.value })} />
        </Field>
      </div>
    </Modal>
  );
}

export function PaymentList({ items, label, onChange }: { items: StatePayment[]; label: (p: StatePayment) => string; onChange: () => void }) {
  const fb = useFeedback();
  const remove = async (p: StatePayment) => {
    if (!(await fb.confirm({ title: tr("Supprimer ce paiement ?"), text: tr("Son écriture de banque est supprimée aussi."), confirmLabel: tr("Supprimer"), danger: true }))) return;
    try {
      await api(`admin/accounting/payments/${p.id}`, { method: "DELETE" });
      onChange();
    } catch (e) {
      fb.error(e);
    }
  };
  return (
    <ul className="divide-y divide-fg/[0.06]">
      {items.map((p) => (
        <li key={p.id} className="flex items-center gap-3 py-2 text-sm">
          <span className="min-w-0 flex-1">
            <span className="block">{label(p)}</span>
            <span className="block text-xs text-fg/45">{[dateFr(p.date), p.reference].filter(Boolean).join(" · ")}</span>
          </span>
          <span className="whitespace-nowrap font-medium tabular-nums">{money(p.amount + p.penalty)}</span>
          <IconButton icon="trash" label={tr("Supprimer")} onClick={() => remove(p)} />
        </li>
      ))}
    </ul>
  );
}
