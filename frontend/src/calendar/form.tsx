import { useState, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { ApiError } from "../lib/api";
import { cn } from "../lib/utils";
import { I } from "../suite/icons";
import { fieldCls } from "../suite/ui";
import { useT } from "./strings";
import type { Person, Reminder } from "./types";

export const PALETTE = ["#6d4aff", "#257de0", "#0c8574", "#16803c", "#b45309", "#d1352b", "#c2418d", "#64748b"];
export const EMAIL = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[a-z0-9-]{2,}$/i;

export function Select({ className, ...p }: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...p} className={cn(fieldCls, "cursor-pointer bg-surface px-3", className)} />;
}
export function Textarea({ className, ...p }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...p} className={cn(fieldCls, "h-auto min-h-20 py-2.5 leading-relaxed", className)} />;
}

/** Label for a group of controls (a <label> can only wrap one). */
export function Group({ label, children, hint }: { label: string; children: ReactNode; hint?: ReactNode }) {
  return (
    <fieldset className="min-w-0">
      <legend className="mb-1.5 text-sm font-semibold">{label}</legend>
      {children}
      {hint && <p className="mt-1.5 text-xs text-fg/60">{hint}</p>}
    </fieldset>
  );
}

export function Check({ checked, onChange, children, disabled }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode; disabled?: boolean }) {
  return (
    <label className={cn("flex min-h-8 cursor-pointer items-center gap-2.5 text-sm", disabled && "cursor-default opacity-60")}>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} className="h-4 w-4 shrink-0 accent-[var(--color-brand)]" />
      <span className="min-w-0">{children}</span>
    </label>
  );
}

export function Swatches({ value, onChange, allowNone }: { value: string; onChange: (v: string) => void; allowNone?: boolean }) {
  const t = useT();
  return (
    <div className="flex flex-wrap gap-2">
      {allowNone && (
        <button type="button" aria-pressed={!value} onClick={() => onChange("")} className={cn("h-7 rounded-full border px-3 text-xs", !value ? "border-brand font-semibold" : "border-fg/20 text-fg/65")}>
          {t("Calendar colour")}
        </button>
      )}
      {PALETTE.map((c) => (
        <button key={c} type="button" aria-label={t("Colour {c}", { c })} aria-pressed={value === c} onClick={() => onChange(c)} className="grid h-7 w-7 place-items-center rounded-full text-white" style={{ background: c }}>
          {value === c && <I n="check" className="h-4 w-4" />}
        </button>
      ))}
    </div>
  );
}

/** E-mail addresses as chips, with the colleagues of the team as suggestions. */
export function GuestInput({ value, onChange, people }: { value: string[]; onChange: (v: string[]) => void; people: Person[] }) {
  const t = useT();
  const [text, setText] = useState("");
  const [bad, setBad] = useState(false);
  const add = (raw: string) => {
    const parts = raw.split(/[\s,;]+/).map((x) => x.replace(/[<>]/g, "").trim().toLowerCase()).filter(Boolean);
    const good = parts.filter((x) => EMAIL.test(x));
    if (good.length) onChange([...new Set([...value, ...good])]);
    const rest = parts.filter((x) => !EMAIL.test(x)).join(" ");
    setText(rest);
    setBad(!!rest);
  };
  const q = text.trim().toLowerCase();
  const hints = q ? people.filter((p) => !value.includes(p.email) && `${p.email} ${p.display_name}`.toLowerCase().includes(q)).slice(0, 5) : [];
  return (
    <div className="relative">
      <div className={cn("flex min-h-11 flex-wrap items-center gap-1.5 rounded-xl border border-fg/[0.14] p-1.5 focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/25", bad && "border-danger")}>
        {value.map((v) => (
          <span key={v} className="flex h-7 max-w-full items-center gap-1 rounded-lg bg-fg/[0.09] ps-2.5 text-sm" dir="ltr">
            <span className="truncate">{v}</span>
            <button type="button" onClick={() => onChange(value.filter((x) => x !== v))} aria-label={t("Remove {name}", { name: v })} className="grid h-7 w-7 place-items-center text-fg/60 hover:text-fg">
              <I n="x" className="h-3.5 w-3.5" />
            </button>
          </span>
        ))}
        <input
          value={text}
          dir="ltr"
          inputMode="email"
          aria-label={t("Add guests by email")}
          aria-invalid={bad}
          placeholder={value.length ? "" : t("Add guests by email")}
          onChange={(e) => {
            setBad(false);
            if (/[,;\s]$/.test(e.target.value) && e.target.value.trim()) add(e.target.value);
            else setText(e.target.value);
          }}
          onBlur={() => window.setTimeout(() => text.trim() && add(text), 150)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && text.trim()) {
              e.preventDefault();
              add(hints.length && !EMAIL.test(text.trim()) ? hints[0].email : text);
            }
            if (e.key === "Backspace" && !text) onChange(value.slice(0, -1));
          }}
          className="h-7 min-w-40 flex-1 bg-transparent px-1.5 text-sm outline-none placeholder:text-fg/45"
        />
      </div>
      {hints.length > 0 && (
        <ul className="absolute inset-x-0 top-full z-20 mt-1 rounded-xl border border-fg/[0.12] bg-raised p-1 shadow-xl">
          {hints.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  onChange([...value, p.email]);
                  setText("");
                }}
                className="flex w-full items-baseline gap-2 rounded-lg px-3 py-2 text-start text-sm hover:bg-fg/[0.06]"
              >
                <span className="font-medium">{p.display_name || p.email}</span>
                <span className="truncate text-xs text-fg/60" dir="ltr">{p.email}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const LEADS = [0, 5, 10, 15, 30, 60, 120, 1440, 2880, 10080];
export function leadText(minutes: number, t: (s: string, v?: Record<string, string | number>) => string) {
  if (!minutes) return t("At the start");
  if (minutes % 10080 === 0) return t("{n} week(s) before", { n: minutes / 10080 });
  if (minutes % 1440 === 0) return t("{n} day(s) before", { n: minutes / 1440 });
  if (minutes % 60 === 0) return t("{n} h before", { n: minutes / 60 });
  return t("{n} min before", { n: minutes });
}

export function ReminderList({ value, onChange }: { value: Reminder[]; onChange: (v: Reminder[]) => void }) {
  const t = useT();
  const set = (i: number, patch: Partial<Reminder>) => onChange(value.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  return (
    <div className="space-y-2">
      {value.map((r, i) => (
        <div key={i} className="flex gap-2">
          <Select aria-label={t("When")} value={r.minutes} onChange={(e) => set(i, { minutes: Number(e.target.value) })} className="h-10 min-w-0 flex-1">
            {[...new Set([...LEADS, r.minutes])].sort((a, b) => a - b).map((m) => (
              <option key={m} value={m}>
                {leadText(m, t)}
              </option>
            ))}
          </Select>
          <Select aria-label={t("How")} value={r.method} onChange={(e) => set(i, { method: e.target.value as Reminder["method"] })} className="h-10 w-32 sm:w-40">
            <option value="popup">{t("Notification")}</option>
            <option value="email">{t("Email")}</option>
          </Select>
          <button type="button" onClick={() => onChange(value.filter((_, j) => j !== i))} aria-label={t("Remove reminder")} className="grid h-10 w-9 shrink-0 place-items-center rounded-lg text-fg/60 hover:bg-fg/[0.07] hover:text-fg">
            <I n="x" className="h-4 w-4" />
          </button>
        </div>
      ))}
      {value.length < 5 && (
        <button type="button" onClick={() => onChange([...value, { minutes: value.length ? 60 : 10, method: "popup" }])} className="flex h-8 items-center gap-1.5 text-sm font-semibold text-brand-600">
          <I n="plus" className="h-4 w-4" />
          {t("Add reminder")}
        </button>
      )}
    </div>
  );
}

export function errorText(e: unknown, t: (s: string, v?: Record<string, string | number>) => string): string {
  if (!(e instanceof ApiError)) return t("Network error. Check your connection and try again.");
  const code = String(e.data.error || "");
  const fields = (e.data.fields || {}) as Record<string, string>;
  if (code === "resource_conflict") return t("This room or equipment is already reserved at that time.");
  if (code === "calendar_read_only" || code === "forbidden") return t("You cannot change this calendar.");
  if (code === "too_many_requests") return t("Too many requests. Please try again later.");
  if (code === "slug_taken") return t("This link is already used. Choose another one.");
  if (code === "sync_failed") return t("This calendar could not be read. Check the link and that it is shared.");
  if (code === "invalid_ics") return t("This file is not a calendar (.ics) file.");
  if (code === "ai_no_date") return t("No date was found in this text.");
  if (code.startsWith("ai_")) return t("The assistant is not available right now. Please try again.");
  if (code === "validation") {
    if (fields.end_time) return t("The end must be after the start.");
    if (fields.attendees) return t("One of the guest addresses is not valid.");
    if (fields.video_url || fields.location) return t("The video link must start with https://");
    if (fields.url) return t("Enter a calendar link that starts with https:// or webcal://");
    if (fields.title || fields.name) return t("Add a title.");
  }
  return t("Something went wrong. Please try again.");
}
