/** Types and small parts shared by the accounting pages (mirrors api/_lib/accounting.js). */
import { useEffect, useState, type ReactNode } from "react";
import { api } from "../../lib/api";
import { useMedia } from "../../lib/media";
import { cn } from "../../lib/utils";
import { PeriodSelect, periodOf, type Period } from "../biz/components";
import { today } from "../biz/calc";
import { tr, uiLocale } from "../i18n";
import { Button, Field, Input, Modal, Select, useFeedback } from "../ui";

export type AccLine = { account: string; debit: number; credit: number; party?: string; party_name?: string };
export type Entry = {
  key: string;
  id?: number;
  journal: string;
  date: string;
  number?: string;
  ref: string;
  label: string;
  lines: AccLine[];
  link?: string;
  status: "auto" | "draft" | "posted";
  correction?: boolean;
  late?: boolean;
  pending?: boolean;
  editable?: boolean;
  by_hand?: boolean;
};
export type Account = { code: string; name: string; custom?: boolean };
export type Names = Record<string, string>;
export type VatPeriod = { period: string; from: string; to: string; deadline: string; declared: boolean; declared_at: string | null; paid: boolean; collected: number; deductible: number; credit_before: number; due: number; credit: number; count: number };

export const JOURNALS: Record<string, string> = { VTE: "Ventes", ACH: "Achats", BQ: "Banque", CS: "Caisse", OD: "Opérations diverses", AN: "À-nouveaux" };

/** 2026-11 → "novembre 2026", 2026-Q4 → "T4 2026", in the interface language. */
export function periodLabel(p: string) {
  const q = p.match(/^(\d{4})-Q(\d)$/);
  if (q) return tr("T{n} {year}", { n: q[2], year: q[1] });
  const s = new Date(`${p}-01T00:00:00`).toLocaleDateString(uiLocale(), { month: "long", year: "numeric" });
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Phones get cards, never a table to push sideways. */
export const usePhone = () => useMedia("(max-width: 767px)");

/** Period from the list, or any two dates. */
export function DateRange({ value, onChange }: { value: Period; onChange: (p: Period) => void }) {
  const set = (k: "from" | "to", v: string) => onChange({ ...value, [k]: v, key: "custom" });
  return (
    <>
      <PeriodSelect value={value.key === "custom" ? "" : value.key} onChange={onChange} className="max-sm:w-full" />
      <Input type="date" value={value.from} max={value.to || undefined} onChange={(e) => set("from", e.target.value)} aria-label={tr("Du")} className="w-auto max-sm:flex-1" />
      <Input type="date" value={value.to} min={value.from || undefined} onChange={(e) => set("to", e.target.value)} aria-label={tr("Au")} className="w-auto max-sm:flex-1" />
    </>
  );
}
export const yearSoFar = (): Period => periodOf("year");

export function AccountSelect({ accounts, value, onChange, empty, className, label }: { accounts: Account[]; value: string; onChange: (v: string) => void; empty?: string; className?: string; label?: string }) {
  return (
    <Select value={value} onChange={(e) => onChange(e.target.value)} className={className} aria-label={label || tr("Compte")}>
      {(empty !== undefined || !value) && <option value="">{empty ?? tr("Choisir un compte…")}</option>}
      {value && !accounts.some((a) => a.code === value) && <option value={value}>{value}</option>}
      {accounts.map((a) => (
        <option key={a.code} value={a.code}>
          {a.code} · {a.name}
        </option>
      ))}
    </Select>
  );
}

/** Label on one side, amount on the other. */
export function Row({ label, value, strong, sub, tone, onClick }: { label: ReactNode; value: ReactNode; strong?: boolean; sub?: ReactNode; tone?: "red" | "green"; onClick?: () => void }) {
  const body = (
    <>
      <span className="min-w-0">
        <span className={cn("block", strong ? "font-semibold" : "text-fg/75")}>{label}</span>
        {sub && <span className="block text-xs text-fg/45">{sub}</span>}
      </span>
      <span className={cn("shrink-0 whitespace-nowrap tabular-nums", strong && "font-semibold", tone === "red" && "text-brand-600", tone === "green" && "text-emerald-700")}>{value}</span>
    </>
  );
  const cls = cn("flex w-full items-baseline justify-between gap-4 py-2 text-start text-sm", strong && "border-t border-fg/10 pt-3");
  return onClick ? (
    <button type="button" onClick={onClick} className={cn(cls, "hover:text-brand-600")}>
      {body}
    </button>
  ) : (
    <div className={cls}>{body}</div>
  );
}

/** Account and VAT of one expense or invoice, chosen by the accountant instead of the category's defaults. */
export function ClassifyModal({ target, accounts, onClose, onSaved }: { target: { key: string; label: string; account: string } | null; accounts: Account[]; onClose: () => void; onSaved: () => void }) {
  const fb = useFeedback();
  const [account, setAccount] = useState("");
  const [vat, setVat] = useState("");
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (target) {
      setAccount(target.account);
      setVat("");
    }
  }, [target]);
  const expense = target?.key.startsWith("exp:");
  const save = async (json: Record<string, unknown>) => {
    setSaving(true);
    try {
      await api("admin/accounting/override", { method: "PUT", json: { key: target?.key, ...json } });
      fb.success(tr("Écriture reclassée."));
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
      title={tr("Changer le compte")}
      footer={
        <>
          <Button variant="ghost" onClick={() => save({ account: "", vat: null })} disabled={saving}>
            {tr("Revenir au compte par défaut")}
          </Button>
          <Button variant="primary" icon="check" loading={saving} onClick={() => save({ account, ...(expense && vat ? { vat: vat === "auto" ? null : vat === "yes" } : {}) })}>
            {tr("Enregistrer")}
          </Button>
        </>
      }
    >
      <p className="mb-4 text-sm font-semibold">{target?.label}</p>
      <div className="grid gap-4">
        <Field label={tr("Compte")}>
          <AccountSelect accounts={accounts.filter((a) => (expense ? /^[23456]/ : /^[4567]/).test(a.code))} value={account} onChange={setAccount} />
        </Field>
        {expense && (
          <Field label={tr("TVA de cette dépense")} hint={tr("Automatique : déduite si elle est payée, sauf en espèces à partir de 5 000 MAD.")}>
            <Select value={vat} onChange={(e) => setVat(e.target.value)}>
              <option value="">{tr("Ne pas changer")}</option>
              <option value="auto">{tr("Automatique")}</option>
              <option value="yes">{tr("Déductible")}</option>
              <option value="no">{tr("Non déductible")}</option>
            </Select>
          </Field>
        )}
      </div>
    </Modal>
  );
}

export const csvDate = () => today();
