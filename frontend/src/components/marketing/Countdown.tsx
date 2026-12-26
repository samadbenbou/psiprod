import { useEffect, useState } from "react";
import { useI18n } from "../../lib/i18n";
import { cn } from "../../lib/utils";

const HOUR = 3_600_000;

/** Milliseconds left until a moment, counted every second; 0 once it has passed. */
export function useTimeLeft(until: number) {
  const [now, setNow] = useState(Date.now);
  const over = now >= until;
  useEffect(() => {
    if (over) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [until, over]);
  return Math.max(0, until - now);
}

const parts = (ms: number) => {
  const s = Math.floor(ms / 1000);
  return { days: Math.floor(s / 86_400), hours: Math.floor(s / 3600) % 24, minutes: Math.floor(s / 60) % 60, seconds: s % 60 };
};
const two = (n: number) => String(n).padStart(2, "0");

/**
 * Time left on an offer, as four tiles and a bar that empties. `until` always comes from the server's own deadline.
 * `total`: whole length of the offer in ms, for the bar.
 */
export function Countdown({ until, total, light = false, className }: { until: number; total?: number; light?: boolean; className?: string }) {
  const { t } = useI18n();
  const left = useTimeLeft(until);
  const p = parts(left);
  const urgent = left < 24 * HOUR;
  if (!left) return <p className={cn("text-sm font-semibold text-brand-300", light && "text-brand", className)}>{t("countdown.over")}</p>;
  return (
    <div className={className} role="timer" aria-label={`${t("countdown.label")} ${p.days} ${t("countdown.days")}, ${p.hours} ${t("countdown.hours")}, ${p.minutes} ${t("countdown.minutes")}`}>
      <div aria-hidden="true">
        <p className={cn("mb-2 text-sm", light ? "text-ink/60" : "text-white/60")}>{t("countdown.label")}</p>
        <div className="grid max-w-[340px] grid-cols-4 gap-2">
          {(["days", "hours", "minutes", "seconds"] as const).map((k) => (
            <div key={k} className={cn("overflow-hidden rounded-[14px] px-1 py-2 text-center", urgent ? "bg-brand text-white" : light ? "bg-ink text-white" : "bg-white/10 text-white")}>
              <span key={p[k]} className="countdown-digit block text-2xl font-bold tabular-nums leading-tight">
                {two(p[k])}
              </span>
              <span className="block text-[11px] leading-normal">{t(`countdown.${k}`)}</span>
            </div>
          ))}
        </div>
        {!!total && (
          <div className={cn("mt-3 h-1.5 max-w-[340px] overflow-hidden rounded-full", light ? "bg-ink/10" : "bg-white/10")}>
            <div className="h-full rounded-full bg-brand" style={{ width: `${Math.min(100, (left / total) * 100)}%` }} />
          </div>
        )}
      </div>
    </div>
  );
}

/** The same time in one short line: 6 d 04:12:09. */
export function TimeLeft({ until }: { until: number }) {
  const { t } = useI18n();
  const p = parts(useTimeLeft(until));
  return (
    <span className="tabular-nums">
      {p.days > 0 && `${p.days} ${t("countdown.d")} `}
      <bdi dir="ltr">
        {two(p.hours)}:{two(p.minutes)}:{two(p.seconds)}
      </bdi>
    </span>
  );
}
