import { Link } from "react-router";
import { tr } from "../admin/i18n";
import { Icon } from "../admin/icons";
import { Avatar } from "../admin/security-ui";
import { hm, parseWall, startOfDay, toWall } from "../calendar/time";
import type { CalItem, Person } from "../calendar/types";

/** Tasks of today on the home page: what to do, who does it and how far it is. */
export function TodayTasks({ tasks, people, tz }: { tasks: CalItem[]; people: Person[]; tz: string }) {
  const today = startOfDay(toWall(Date.now(), tz));
  return (
    <div className="space-y-3">
      {tasks.slice(0, 4).map((e) => {
        const steps = e.checklist ?? [];
        const percent = steps.length ? Math.round((steps.filter((s) => s.done).length / steps.length) * 100) : 0;
        const who = people.filter((p) => e.people?.includes(p.id));
        const start = e.all_day ? parseWall(e.start) : toWall(Date.parse(e.start), tz);
        const late = startOfDay(start) < today;
        return (
          <Link key={e.key} to={e.id ? `/calendar?event=${e.id}` : "/calendar?view=tasks"} className="block rounded-2xl border border-fg/[0.07] bg-surface p-4 active:bg-fg/[0.03]">
            <span className="flex items-start justify-between gap-3">
              <span className="min-w-0">
                <bdi className="block break-words text-[17px] font-semibold leading-6">{e.title || tr("Occupé")}</bdi>
                {e.description?.trim() && <span className="mt-0.5 line-clamp-2 text-sm text-fg/60">{e.description.trim()}</span>}
              </span>
              <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold tabular-nums ${late ? "bg-brand/10 text-brand-600" : "bg-fg/[0.06] text-fg/70"}`}>{late ? tr("En retard") : e.all_day ? tr("Aujourd'hui") : hm(start)}</span>
            </span>
            <span className="mt-3 flex items-center justify-between gap-3">
              {who.length ? (
                <span className="flex items-center">
                  <span className="flex -space-x-2 rtl:space-x-reverse">
                    {who.slice(0, 4).map((p) => (
                      <Avatar key={p.id} name={p.display_name || p.email} src={p.photo} size={28} className="ring-2 ring-surface" />
                    ))}
                  </span>
                  {who.length > 4 && <span className="ms-2 text-xs font-semibold text-fg/65">{who.length - 4}+</span>}
                </span>
              ) : (
                <span className="flex items-center gap-1.5 text-[13px] text-fg/60">
                  <Icon name={e.team ? "clients" : "team"} className="h-4 w-4" /> {tr(e.team ? "Équipe" : "Personnel")}
                </span>
              )}
              {steps.length > 0 && <span className="text-xs font-medium tabular-nums text-fg/60" dir="ltr">{percent}%</span>}
            </span>
            {steps.length > 0 && (
              <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-fg/10" aria-hidden="true">
                <span className="block h-full rounded-full bg-brand" style={{ width: `${percent}%` }} />
              </span>
            )}
          </Link>
        );
      })}
    </div>
  );
}
