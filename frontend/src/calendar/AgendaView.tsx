import { cn } from "../lib/utils";
import { LOCALES, useLang } from "../suite/lang";
import { I } from "../suite/icons";
import { isLong, touches, type Placed } from "./layout";
import { useT } from "./strings";
import { eventTitle } from "./TimeGrid";
import { DAY, fmt, hm, startOfDay } from "./time";

export const AGENDA_DAYS = 30;

export function AgendaView({ from, items, now, onOpen, onCreate }: { from: number; items: Placed[]; now: number; onOpen: (e: Placed) => void; onCreate: () => void }) {
  const t = useT();
  const locale = LOCALES[useLang()];
  const today = startOfDay(now);
  const days = Array.from({ length: AGENDA_DAYS }, (_, i) => from + i * DAY)
    .map((d) => ({ d, list: items.filter((e) => touches(e, d)) }))
    .filter((x) => x.list.length);
  if (!days.length) {
    return (
      <div className="grid flex-1 place-items-center p-8 text-center">
        <div>
          <I n="calendar" className="mx-auto h-8 w-8 text-fg/40" />
          <p className="mt-3 font-semibold">{t("Nothing planned in these 30 days")}</p>
          <button type="button" onClick={onCreate} className="mt-2 text-sm font-semibold text-brand-600 hover:underline">
            {t("Add event")}
          </button>
        </div>
      </div>
    );
  }
  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-24 md:px-6 lg:pb-8">
      {days.map(({ d, list }) => (
        <section key={d} className="flex gap-3 border-b border-fg/[0.08] py-3 sm:gap-6">
          <h2 className="w-14 shrink-0 text-center sm:w-20">
            <span className={cn("mx-auto grid h-9 w-9 place-items-center rounded-lg text-lg font-semibold tabular-nums", d === today && "bg-brand text-white")}>{new Date(d).getUTCDate()}</span>
            <span className="text-xs text-fg/60">{fmt(d, locale, { weekday: "short" })}, {fmt(d, locale, { month: "short" })}</span>
          </h2>
          <ul className="min-w-0 flex-1 space-y-0.5">
            {list.map((e) => (
              <li key={e.key}>
                <button type="button" onClick={() => onOpen(e)} className={cn("flex w-full items-center gap-3 rounded-lg px-2 py-2 text-start text-sm hover:bg-fg/[0.05]", e.done && "opacity-55")}>
                  <span className={cn("h-2.5 w-2.5 shrink-0 rounded-full", e.ghost && "ring-1 ring-inset")} style={{ background: e.ghost ? "transparent" : e.tint, color: e.tint, boxShadow: e.ghost ? `inset 0 0 0 2px ${e.tint}` : undefined }} />
                  <span className="w-24 shrink-0 tabular-nums text-fg/65">{isLong(e) ? t("All day") : `${hm(e.from)} – ${hm(e.to)}`}</span>
                  <span className="min-w-0 flex-1">
                    <span className={cn("block truncate font-medium", (e.done || e.my_status === "declined") && "line-through")}>{eventTitle(e, t)}</span>
                    {(e.location || e.client_name) && <span className="block truncate text-xs text-fg/60">{[e.client_name, e.location].filter(Boolean).join(" · ")}</span>}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
