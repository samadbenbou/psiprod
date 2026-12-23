import { useRef } from "react";
import { cn } from "../lib/utils";
import { I } from "../suite/icons";
import { IconButton, Input } from "../suite/ui";
import { Select } from "./form";
import { useT } from "./strings";
import type { Person, Step } from "./types";

/** A step in the form: `id` is 0 until it is saved, `key` keeps its row while it is typed. */
export type StepDraft = { key: number; id: number; text: string; assignee_id: number | null };

const MAX = 50;
let last = 0;
export const newStep = (s?: Step): StepDraft => ({ key: ++last, id: s?.id ?? 0, text: s?.text ?? "", assignee_id: s?.assignee_id ?? null });

/** Steps of a task, one per line, each with the colleague who does it. Enter adds the next one. */
export function ChecklistInput({ value, onChange, people }: { value: StepDraft[]; onChange: (v: StepDraft[]) => void; people: Person[] | null }) {
  const t = useT();
  const box = useRef<HTMLOListElement>(null);
  const focus = (i: number) => window.setTimeout(() => box.current?.querySelectorAll<HTMLInputElement>("input")[i]?.focus());
  const set = (key: number, patch: Partial<StepDraft>) => onChange(value.map((s) => (s.key === key ? { ...s, ...patch } : s)));
  const add = (at: number) => {
    if (value.length >= MAX) return;
    onChange([...value.slice(0, at), newStep(), ...value.slice(at)]);
    focus(at);
  };
  const remove = (i: number) => {
    onChange(value.filter((_, j) => j !== i));
    focus(Math.max(0, i - 1));
  };
  return (
    <div>
      <ol ref={box} className="space-y-2">
        {value.map((s, i) => (
          <li key={s.key} className="flex items-start gap-2">
            <span className="grid h-10 w-5 shrink-0 place-items-center text-sm tabular-nums text-fg/50">{i + 1}</span>
            <div className={cn("grid min-w-0 flex-1 gap-2", people && "sm:grid-cols-[1fr_11rem]")}>
              <Input
                value={s.text}
                maxLength={300}
                placeholder={t("What needs to be done")}
                aria-label={t("Step {n}", { n: i + 1 })}
                onChange={(e) => set(s.key, { text: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    if (s.text.trim()) add(i + 1);
                  }
                  if (e.key === "Backspace" && !s.text && value.length > 1) {
                    e.preventDefault();
                    remove(i);
                  }
                }}
              />
              {people && (
                <Select value={s.assignee_id ?? ""} onChange={(e) => set(s.key, { assignee_id: Number(e.target.value) || null })} aria-label={t("Person for step {n}", { n: i + 1 })}>
                  <option value="">{t("Everyone")}</option>
                  {people.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.display_name || p.email}
                    </option>
                  ))}
                </Select>
              )}
            </div>
            <IconButton icon="x" label={t("Remove step {n}", { n: i + 1 })} onClick={() => remove(i)} className="h-10" />
          </li>
        ))}
      </ol>
      {value.length < MAX && (
        <button type="button" onClick={() => add(value.length)} className="mt-1 flex h-9 items-center gap-1.5 text-sm font-semibold text-brand-600">
          <I n="plus" className="h-4 w-4" />
          {t("Add a step")}
        </button>
      )}
    </div>
  );
}

export const progress = (steps: Step[] | undefined) => (steps?.length ? `${steps.filter((s) => s.done).length}/${steps.length}` : "");

/** The steps of an open task: everyone of the team ticks what is done. */
export function ChecklistView({ steps, canCheck, busy, me, onCheck }: { steps: Step[]; canCheck: boolean; busy: number | null; me: number; onCheck: (s: Step) => void }) {
  const t = useT();
  const done = steps.filter((s) => s.done).length;
  return (
    <div>
      <div className="mb-2 flex items-center gap-3">
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-fg/[0.09]" role="progressbar" aria-label={t("Checklist")} aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={done}>
          <div className="h-full rounded-full bg-brand transition-[width]" style={{ width: `${(done / steps.length) * 100}%` }} />
        </div>
        <span className="text-xs font-semibold tabular-nums text-fg/65">{progress(steps)}</span>
      </div>
      <ul>
        {steps.map((s) => (
          <li key={s.id}>
            <label className={cn("flex items-start gap-3 rounded-lg px-1 py-2", canCheck && "cursor-pointer hover:bg-fg/[0.04]")}>
              <input type="checkbox" checked={s.done} disabled={!canCheck || busy === s.id} onChange={() => onCheck(s)} className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--color-brand)]" />
              <span className="min-w-0 flex-1">
                <span className={cn("block break-words", s.done && "text-fg/55 line-through")}>{s.text}</span>
                {(s.assignee || (s.done && s.done_by)) && (
                  <span className={cn("block text-xs", s.assignee_id === me && !s.done ? "font-semibold text-brand-600" : "text-fg/60")}>
                    {s.done && s.done_by ? t("Done by {name}", { name: s.done_by }) : s.assignee_id === me ? t("For you") : s.assignee}
                  </span>
                )}
              </span>
            </label>
          </li>
        ))}
      </ul>
    </div>
  );
}
