import { Link } from "react-router";
import { tr, uiLocale } from "../admin/i18n";
import { Icon } from "../admin/icons";
import { Avatar } from "../admin/security-ui";
import { DateTile, StepsRing } from "../calendar/TaskParts";
import { hm, parseWall, startOfDay, toWall } from "../calendar/time";
import type { CalItem, Person } from "../calendar/types";

/** Tasks of today on the home page: what to do, who does it and how far it is. */
export function TodayTasks({ tasks, people, tz }: { tasks: CalItem[]; people: Person[]; tz: string }) {
  const today = startOfDay(toWall(Date.now(), tz));
  return (
    <div className="space-y-3">
      {tasks.slice(0, 4).map((e) => {
        const steps = e.checklist ?? [];
        const who = people.filter((p) => e.people?.includes(p.id));
        const start = e.all_day ? parseWall(e.start) : toWall(Date.parse(e.start), tz);
        const day = startOfDay(start);
        return (
          <Link key={e.key} to={e.id ? `/calendar?event=${e.id}` : "/calendar?view=tasks"} className="flex items-center gap-3 rounded-2xl border border-fg/[0.07] bg-surface p-3 active:bg-fg/[0.03]">
            <DateTile day={day} at={e.all_day ? null : start} locale={uiLocale()} tone={day < today ? "late" : "today"} />
            <span className="min-w-0 flex-1">
              <bdi className="block break-words text-base font-semibold leading-6">{e.title || tr("Occupé")}</bdi>
              <span className="sr-only">{day < today ? tr("En retard") : e.all_day ? tr("Aujourd'hui") : hm(start)}</span>
              {e.description?.trim() && <span className="line-clamp-2 text-sm text-fg/60">{e.description.trim()}</span>}
              {who.length ? (
                <span className="mt-1.5 flex items-center">
                  <span className="flex -space-x-2 rtl:space-x-reverse">
                    {who.slice(0, 4).map((p) => (
                      <Avatar key={p.id} name={p.display_name || p.email} src={p.photo} size={26} className="ring-2 ring-surface" />
                    ))}
                  </span>
                  {who.length > 4 && <span className="ms-2 text-xs font-semibold text-fg/65">{who.length - 4}+</span>}
                </span>
              ) : (
                <span className="mt-1.5 flex items-center gap-1.5 text-[13px] text-fg/60">
                  <Icon name={e.team ? "clients" : "team"} className="h-4 w-4" /> {tr(e.team ? "Équipe" : "Personnel")}
                </span>
              )}
            </span>
            {steps.length > 0 && <StepsRing done={steps.filter((s) => s.done).length} total={steps.length} />}
          </Link>
        );
      })}
    </div>
  );
}
