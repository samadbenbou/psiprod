import { useRef, type PointerEvent, type ReactNode } from "react";
import { Reorder, useDragControls } from "motion/react";
import { TOUCH_APP } from "../lib/swipe";
import { cn } from "../lib/utils";
import { I } from "../suite/icons";
import { IconButton } from "../suite/ui";
import { PersonPhoto, nameOf } from "./People";
import { useT } from "./strings";
import type { Person, Step } from "./types";

/** A step in the form: `id` is 0 until it is saved, `key` keeps its row while it is typed. */
export type StepDraft = { key: number; id: number; text: string; done: boolean; assignee_id: number | null };

const MAX = 50;
let last = 0;
export const newStep = (s?: Partial<Step>): StepDraft => ({ key: ++last, id: s?.id ?? 0, text: s?.text ?? "", done: !!s?.done, assignee_id: s?.assignee_id ?? null });

/** A row of the form; with `grip`, its name, it has a handle that moves it up and down. */
function StepRow({ value, grip, children }: { value: number; grip: string; children: ReactNode }) {
  const controls = useDragControls();
  return (
    <Reorder.Item as="li" value={value} dragListener={false} dragControls={controls} whileDrag={{ boxShadow: "0 10px 26px rgba(0,0,0,0.22)", zIndex: 10 }} className={cn("relative flex items-start gap-1 bg-surface focus-within:bg-[color-mix(in_srgb,var(--color-fg)_3%,var(--color-surface))]", grip ? "ps-0.5" : "ps-3.5")}>
      {grip && (
        <button
          type="button"
          aria-label={grip}
          onPointerDown={(e: PointerEvent) => {
            // The field being typed would keep the keyboard over the list.
            (document.activeElement as HTMLElement | null)?.blur();
            controls.start(e);
          }}
          className="grid h-11 w-8 shrink-0 touch-none place-items-center text-fg/40 [-webkit-touch-callout:none]"
        >
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor" aria-hidden="true">
            <path d="M9 4.5a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3Zm6 0a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3Zm-6 6a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3Zm6 0a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3Zm-6 6a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3Zm6 0a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3Z" />
          </svg>
        </button>
      )}
      {children}
    </Reorder.Item>
  );
}

/** Steps of a task, one per line, each with the colleague who does it. In the app the steps are put in order by dragging them. Enter adds the next one; a pasted list gives one step per line. */
export function ChecklistInput({ value, onChange, people }: { value: StepDraft[]; onChange: (v: StepDraft[]) => void; people: Person[] | null }) {
  const t = useT();
  const box = useRef<HTMLOListElement>(null);
  const doer = (s: StepDraft) => people?.find((p) => p.id === s.assignee_id);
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
    <div className="overflow-hidden rounded-xl border border-fg/10">
      <Reorder.Group as="ol" axis="y" values={value.map((s) => s.key)} onReorder={(keys: number[]) => onChange(keys.map((k) => value.find((s) => s.key === k)!))} ref={box} className="divide-y divide-fg/[0.07]">
        {value.map((s, i) => (
          <StepRow key={s.key} value={s.key} grip={TOUCH_APP && value.length > 1 ? t("Move step {n}", { n: i + 1 }) : ""}>
            <span className="grid h-11 w-5 shrink-0 place-items-center" aria-hidden="true">
              <span className={cn("grid h-[18px] w-[18px] place-items-center rounded-full border-2", s.done ? "border-brand bg-brand text-white" : "border-fg/30")}>{s.done && <I n="check" className="h-3 w-3" />}</span>
            </span>
            <div className="flex min-w-0 flex-1 flex-col sm:flex-row sm:items-center">
              <input
                value={s.text}
                maxLength={300}
                placeholder={t("What needs to be done")}
                aria-label={t("Step {n}", { n: i + 1 })}
                onChange={(e) => set(s.key, { text: e.target.value })}
                onPaste={(e) => {
                  const lines = e.clipboardData.getData("text").split(/\r?\n/).map((x) => x.replace(/^\s*([-*•▪◦]|\d+[.)]|\[[ x]?\])\s+/i, "").trim()).filter(Boolean);
                  if (lines.length < 2) return;
                  e.preventDefault();
                  const next = [...value.slice(0, i), { ...s, text: (s.text + lines[0]).slice(0, 300) }, ...lines.slice(1).map((text) => newStep({ text: text.slice(0, 300) })), ...value.slice(i + 1)].slice(0, MAX);
                  onChange(next);
                  focus(Math.min(i + lines.length, next.length) - 1);
                }}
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
                className={cn("h-11 w-full min-w-0 shrink-0 bg-transparent sm:w-auto sm:flex-1 px-2 text-sm outline-none placeholder:text-fg/45", s.done && "text-fg/55 line-through")}
              />
              {people && (
                <span className="relative flex shrink-0 items-center max-sm:mb-2.5 max-sm:ms-2 max-sm:self-start">
                  {doer(s) ? <PersonPhoto person={doer(s)!} className="pointer-events-none absolute start-1 h-6 w-6 text-[11px]" /> : <I n="user" className="pointer-events-none absolute start-2 h-3.5 w-3.5 text-fg/50" />}
                  <select value={doer(s)?.id ?? ""} onChange={(e) => set(s.key, { assignee_id: Number(e.target.value) || null })} aria-label={t("Person for step {n}", { n: i + 1 })} className={cn("h-8 w-40 cursor-pointer truncate rounded-lg bg-surface pe-1 ps-8 text-[13px] outline-none ring-1 ring-fg/10 focus:ring-2 focus:ring-brand/40", doer(s) ? "font-medium" : "text-fg/65")}>
                    <option value="">{t("Everyone")}</option>
                    {people.map((p) => (
                      <option key={p.id} value={p.id}>
                        {nameOf(p)}
                      </option>
                    ))}
                  </select>
                </span>
              )}
            </div>
            <IconButton icon="x" label={t("Remove step {n}", { n: i + 1 })} onClick={() => remove(i)} className="h-11 w-10" />
          </StepRow>
        ))}
      </Reorder.Group>
      {value.length < MAX && (
        <button type="button" onClick={() => add(value.length)} className={cn("flex h-11 w-full items-center gap-2 px-3.5 text-sm font-semibold text-brand-600 hover:bg-fg/[0.03]", value.length > 0 && "border-t border-fg/[0.07]")}>
          <I n="plus" className="h-5 w-5 p-px" />
          {t("Add a step")}
        </button>
      )}
    </div>
  );
}

export const progress = (steps: Step[] | undefined) => (steps?.length ? `${steps.filter((s) => s.done).length}/${steps.length}` : "");

/** The steps of an open task: everyone of the team ticks what is done. */
export function ChecklistView({ steps, people, canCheck, busy, me, onCheck }: { steps: Step[]; people: Person[]; canCheck: boolean; busy: number | null; me: number; onCheck: (s: Step) => void }) {
  const t = useT();
  const done = steps.filter((s) => s.done).length;
  const doer = (s: Step) => people.find((p) => p.id === s.assignee_id);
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
              {doer(s) && <PersonPhoto person={doer(s)!} className="h-6 w-6 text-[11px]" />}
            </label>
          </li>
        ))}
      </ul>
    </div>
  );
}
