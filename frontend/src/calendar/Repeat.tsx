import { useLang } from "../suite/lang";
import { Input } from "../suite/ui";
import { cn } from "../lib/utils";
import { useState } from "react";
import { Select } from "./form";
import { WEEKDAYS, defaultRule, nthText, readRule, shiftRule, weekdayName, writeRule, type Freq, type Rule } from "./recurrence";
import { useT } from "./strings";
import { wallText } from "./time";

/** Repetition of an event or a task in its form. A rule this form cannot show (from another calendar) is kept as it is. */
export function useRepeat(given: string, start: number) {
  const [rule, setRule] = useState<Rule | null>(() => (given ? readRule(given, start) : null));
  const [keep, setKeep] = useState(() => !!given && !readRule(given, start));
  return {
    rule,
    keep,
    setRule,
    text: keep ? given : rule ? writeRule(rule, start) : "",
    /** The first day moved: the weekday or the day of the month follows. */
    shift: (to: number) => rule && setRule(shiftRule(rule, start, to)),
    pick: (v: string) => {
      setKeep(false);
      setRule(v ? { ...defaultRule(start, v as Freq), ...(rule ? { end: rule.end, until: rule.until, count: rule.count } : {}) } : null);
    },
  };
}
export type Repeat = ReturnType<typeof useRepeat>;

export function RepeatSelect({ repeat, ...p }: { repeat: Repeat; disabled?: boolean }) {
  const t = useT();
  return (
    <Select {...p} value={repeat.keep ? "keep" : repeat.rule?.freq ?? ""} onChange={(e) => repeat.pick(e.target.value)}>
      <option value="">{t("Does not repeat")}</option>
      {repeat.keep && <option value="keep">{t("Custom repetition")}</option>}
      <option value="DAILY">{t("Every day")}</option>
      <option value="WEEKLY">{t("Every week")}</option>
      <option value="MONTHLY">{t("Every month")}</option>
      <option value="YEARLY">{t("Every year")}</option>
    </Select>
  );
}

export function RepeatFields({ rule, start, onChange }: { rule: Rule; start: number; onChange: (r: Rule) => void }) {
  const t = useT();
  const lang = useLang();
  const unit = { DAILY: "day(s)", WEEKLY: "week(s)", MONTHLY: "month(s)", YEARLY: "year(s)" }[rule.freq];
  return (
    <div className="space-y-4 rounded-xl border border-fg/[0.07] p-4">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span>{t("Every")}</span>
        <Input type="number" min={1} max={99} aria-label={t("Interval")} value={rule.interval} onChange={(e) => onChange({ ...rule, interval: Math.min(99, Math.max(1, Number(e.target.value) || 1)) })} className="!h-9 !w-20" />
        <span>{t(unit)}</span>
      </div>
      {rule.freq === "WEEKLY" && (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label={t("Days")}>
          {WEEKDAYS.map((d) => {
            const on = rule.days.includes(d);
            return (
              <button key={d} type="button" aria-pressed={on} onClick={() => onChange({ ...rule, days: on ? (rule.days.length > 1 ? rule.days.filter((x) => x !== d) : rule.days) : [...rule.days, d] })} className={cn("h-9 min-w-11 rounded-lg px-2 text-sm", on ? "bg-brand font-semibold text-white" : "bg-fg/[0.07] text-fg/75")}>
                {weekdayName(d, lang)}
              </button>
            );
          })}
        </div>
      )}
      {rule.freq === "MONTHLY" && (
        <Select aria-label={t("Day of the month")} value={rule.monthly} onChange={(e) => onChange({ ...rule, monthly: e.target.value as Rule["monthly"] })} className="!h-10 sm:!w-72">
          <option value="date">{t("On day {n}", { n: new Date(start).getUTCDate() })}</option>
          <option value="weekday">{nthText(start, lang, t)}</option>
        </Select>
      )}
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Select aria-label={t("Ends")} value={rule.end} onChange={(e) => onChange({ ...rule, end: e.target.value as Rule["end"] })} className="!h-10 !w-auto">
          <option value="never">{t("Never ends")}</option>
          <option value="until">{t("Ends on a date")}</option>
          <option value="count">{t("Ends after a number of times")}</option>
        </Select>
        {rule.end === "until" && <Input type="date" aria-label={t("End date")} value={rule.until} min={wallText(start).slice(0, 10)} onChange={(e) => e.target.value && onChange({ ...rule, until: e.target.value })} className="!h-10 !w-44" />}
        {rule.end === "count" && <Input type="number" min={1} max={999} aria-label={t("Number of times")} value={rule.count} onChange={(e) => onChange({ ...rule, count: Math.min(999, Math.max(1, Number(e.target.value) || 1)) })} className="!h-10 !w-24" />}
      </div>
    </div>
  );
}
