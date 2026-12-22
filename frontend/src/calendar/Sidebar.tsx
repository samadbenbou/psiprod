import { cn } from "../lib/utils";
import { I } from "../suite/icons";
import { useSuite } from "../suite/session";
import type { Dialog } from "./CalendarApp";
import { errorText } from "./form";
import { CalIcon } from "./icons";
import { inkOn } from "./layout";
import { useT } from "./strings";
import type { Calendar, Me } from "./types";

export function calendarName(c: Calendar, t: (s: string) => string) {
  return c.kind === "team" || c.kind === "holiday" || c.is_default ? t(c.name) : c.name;
}

/** Account, layers (one tick each), and what can be added. */
export function SidebarContent({ me, email, setCalendars, open }: { me: Me; email: string; setCalendars: (c: Calendar[]) => void; open: (d: Dialog) => void }) {
  const t = useT();
  const { call, toast } = useSuite();
  const toggle = async (c: Calendar) => {
    setCalendars(me.calendars.map((x) => (x.id === c.id ? { ...x, visible: !c.visible } : x)));
    try {
      await call(`calendar/calendars/${c.id}/prefs`, { method: "PUT", json: { visible: !c.visible } });
    } catch (e) {
      setCalendars(me.calendars);
      toast(errorText(e, t), "err");
    }
  };
  const mine = me.calendars.filter((c) => c.access === "owner" && c.kind === "personal");
  const other = me.calendars.filter((c) => !mine.includes(c));
  const layer = (c: Calendar) => (
    <li key={c.id} className="group flex h-9 items-center rounded-lg hover:bg-fg/[0.04]">
      <label className="flex h-full min-w-0 flex-1 cursor-pointer items-center gap-3 ps-3 text-sm">
        <input type="checkbox" checked={c.visible} onChange={() => void toggle(c)} className="peer sr-only" />
        <span className="grid h-[18px] w-[18px] shrink-0 place-items-center rounded-[5px] border-2 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand" style={{ borderColor: c.color, background: c.visible ? c.color : "transparent", color: inkOn(c.color) }}>
          {c.visible && <I n="check" className="h-3 w-3" />}
        </span>
        <span className={cn("truncate", !c.visible && "text-fg/60")}>{calendarName(c, t)}</span>
        {c.owner && <span className="truncate text-xs text-fg/55">{c.owner.name || c.owner.email.split("@")[0]}</span>}
        {c.ics_error && <I n="alert" className="h-[18px] w-[18px] shrink-0 text-danger" />}
      </label>
      <button type="button" onClick={() => open({ type: "layer", calendar: c })} aria-label={t("Options of {name}", { name: calendarName(c, t) })} className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-fg/60 opacity-100 hover:text-fg focus-visible:opacity-100 md:opacity-0 md:group-hover:opacity-100">
        <CalIcon n="more" className="h-4 w-4" />
      </button>
    </li>
  );
  const action = (icon: React.ReactNode, label: string, d: Dialog) => (
    <button type="button" onClick={() => open(d)} className="flex h-9 w-full items-center gap-3 rounded-lg px-3 text-start text-sm text-fg/60 transition-colors hover:bg-fg/[0.04] hover:text-fg">
      {icon}
      <span className="truncate">{label}</span>
    </button>
  );
  const plus = <I n="plus" className="h-[18px] w-[18px] shrink-0" />;
  return (
    <div className="space-y-4 pb-3">
      <section>
        <h2 className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-fg/55" title={email}>{t("My calendars")}</h2>
        <ul>{mine.map(layer)}</ul>
        {action(plus, t("Add calendar"), { type: "layer" })}
      </section>
      <section>
        <h2 className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-fg/55">{t("Other calendars")}</h2>
        <ul>{other.map(layer)}</ul>
        {action(plus, t("Add holiday calendars"), { type: "holidays" })}
      </section>
      <section className="border-t border-fg/[0.07] pt-3">
        {action(<I n="link" className="h-[18px] w-[18px] shrink-0" />, t("Booking links"), { type: "booking" })}
        {me.user.role === "admin" && action(<CalIcon n="door" className="h-[18px] w-[18px] shrink-0" />, t("Rooms and equipment"), { type: "rooms" })}
      </section>
    </div>
  );
}

export function SyncCard({ onClick }: { onClick: () => void }) {
  const t = useT();
  return (
    <button type="button" onClick={onClick} className="flex w-full items-center gap-3 rounded-lg border border-fg/10 bg-surface p-3 text-start hover:bg-fg/[0.04]">
      <CalIcon n="sync" className="h-6 w-6 shrink-0 text-brand-600" />
      <span className="min-w-0">
        <span className="block text-sm font-medium">{t("Sync your calendar")}</span>
        <span className="block truncate text-xs text-fg/60">{t("Google, Apple, Outlook")}</span>
      </span>
    </button>
  );
}
