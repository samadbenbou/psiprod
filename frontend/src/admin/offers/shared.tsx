import { useEffect, useState, type ReactNode } from "react";
import defaultTexts from "../../content/texts.json";
import { api } from "../../lib/api";
import type { CopyByLang, Lang } from "../../lib/types";
import { money } from "../biz/calc";
import { Field, Input, LangTabs, Textarea, useFeedback, useLoad, useUnsavedWarning } from "../ui";
import { tr } from "../i18n";

export const offLabel = (type: string, value: number) => (type === "percent" ? `${value} %` : money(value));

/** The search field waits until typing stops before the list is loaded again. */
export function useDebounced(value: string) {
  const [out, setOut] = useState(value);
  useEffect(() => {
    const t = window.setTimeout(() => setOut(value.trim()), 250);
    return () => window.clearTimeout(t);
  }, [value]);
  return out;
}

/** Settings form of one admin route: loads { settings }, keeps the draft, saves with PUT. */
export function useSettings<T extends object>(path: string, savePath = path) {
  const fb = useFeedback();
  const { data, reload } = useLoad<{ settings: T }>(path);
  const [form, setForm] = useState<T | null>(null);
  const [saved, setSaved] = useState("");
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (!data) return;
    setForm(data.settings);
    setSaved(JSON.stringify(data.settings));
  }, [data]);
  const dirty = !!form && JSON.stringify(form) !== saved;
  useUnsavedWarning(dirty);
  const set = <K extends keyof T>(k: K, v: T[K]) => setForm((f) => (f ? { ...f, [k]: v } : f));
  /** `also` runs first: when it fails, nothing is marked as saved. */
  const save = async (also?: () => Promise<unknown>) => {
    if (!form) return;
    setSaving(true);
    try {
      await also?.();
      const r = await api<{ settings: T }>(savePath, { method: "PUT", json: { settings: form } });
      setForm(r.settings);
      setSaved(JSON.stringify(r.settings));
      fb.success("Saved — the website uses the new settings on the next page load");
    } catch (e) {
      fb.error(e);
    } finally {
      setSaving(false);
    }
  };
  return { form, set, dirty, saving, save, reset: () => setForm(JSON.parse(saved) as T), reload };
}

const TEXTS = new Map((defaultTexts as Array<{ key: string } & Record<Lang, string>>).map((t) => [t.key, t]));

/** Texts of a banner or popup in the three languages; an empty field keeps the text shown as placeholder. */
export function CopyFields({ copy, onChange, fields }: { copy: CopyByLang; onChange: (c: CopyByLang) => void; fields: { key: string; label: string; text: string; long?: boolean; max: number }[] }) {
  const [lang, setLang] = useState<Lang>("fr");
  const dir = lang === "ar" ? "rtl" : "ltr";
  return (
    <div className="space-y-4">
      <LangTabs value={lang} onChange={setLang} />
      {fields.map((f) => {
        const props = {
          value: copy[lang]?.[f.key] ?? "",
          placeholder: TEXTS.get(f.text)?.[lang] ?? "",
          maxLength: f.max,
          dir,
          onChange: (e: { target: { value: string } }) => onChange({ ...copy, [lang]: { ...copy[lang], [f.key]: e.target.value } }),
        };
        return (
          <Field key={f.key} label={tr(f.label)}>
            {f.long ? <Textarea {...props} rows={4} /> : <Input {...props} />}
          </Field>
        );
      })}
      <p className="text-xs text-fg/45">{tr("Leave a field empty to use the text shown in grey.")}</p>
    </div>
  );
}

export function Table({ head, children, min = 760 }: { head: string[]; children: ReactNode; min?: number }) {
  return (
    <div className="overflow-x-auto rounded-2xl border border-fg/[0.07] bg-surface">
      <table className="w-full text-sm" style={{ minWidth: min }}>
        <thead className="border-b border-fg/[0.07] text-xs text-fg/50">
          <tr>
            {head.map((h, i) => (
              <th key={i} className="px-4 py-3 text-start font-medium">
                {tr(h)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="[&>tr]:border-b [&>tr]:border-fg/[0.05] [&>tr:last-child]:border-b-0 [&_td]:px-4 [&_td]:py-2.5">{children}</tbody>
      </table>
    </div>
  );
}
