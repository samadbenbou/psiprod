import type { ReactNode } from "react";
import { Photo } from "../components/Photo";
import { useMyPhoto } from "../lib/my-admin";
import { cn } from "../lib/utils";
import { I } from "../suite/icons";
import { useSuite } from "../suite/session";
import { Avatar } from "../suite/ui";
import { useT } from "./strings";
import type { CalItem, Person } from "./types";

export const nameOf = (p: Person) => p.display_name || p.email;

/** Round photo of a colleague, or the first letter of the name. */
export function PersonPhoto({ person, className }: { person: Person; className?: string }) {
  const { user } = useSuite();
  const mine = useMyPhoto();
  return <Photo src={person.photo || (person.id === user.id ? mine : "")} className={cn("shrink-0 rounded-full bg-fg/[0.06] object-cover", className)} fallback={<Avatar email={person.email} name={nameOf(person)} className={className} />} />;
}

/** Who a task is for: small photos, one over the other, and the names. */
export function PeopleLine({ people, size = "h-5 w-5 text-[10px]" }: { people: Person[]; size?: string }) {
  const { user } = useSuite();
  const t = useT();
  const names = people.map((p) => (p.id === user.id ? t("You") : nameOf(p)));
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      <span className="flex shrink-0 -space-x-1.5 rtl:space-x-reverse">
        {people.slice(0, 4).map((p) => (
          <PersonPhoto key={p.id} person={p} className={cn("ring-2 ring-surface", size)} />
        ))}
      </span>
      <span className="truncate" title={names.join(", ")}>{names.length > 2 ? `${names[0]} +${names.length - 1}` : names.join(", ")}</span>
    </span>
  );
}

/** The colleagues of an event or a task: who it is for, else its organizer and the invited colleagues. */
export function whoOf(e: CalItem, people: Person[]): Person[] {
  if (e.kind === "task") return e.people?.length ? people.filter((p) => e.people!.includes(p.id)) : [];
  const invited = new Set((e.attendees ?? []).map((g) => g.email.toLowerCase()));
  const guests = people.filter((p) => invited.has(p.email.toLowerCase()) && p.id !== e.organizer?.id);
  const o = e.organizer;
  const host = o?.shared ? [{ id: 0, email: o.email, display_name: o.name, photo: "" }] : people.filter((p) => p.id === o?.id);
  return [...host, ...guests];
}

/** Small round photos, one over the other, for the bottom of a card. */
export function Faces({ people, className }: { people: Person[]; className?: string }) {
  const shown = people.slice(0, people.length > 5 ? 4 : 5);
  const names = people.map(nameOf).join(", ");
  return (
    <span className={cn("flex items-center", className)} role="img" aria-label={names} title={names}>
      <span className="flex -space-x-2 rtl:space-x-reverse">
        {shown.map((p) => (
          <PersonPhoto key={p.id} person={p} className="h-7 w-7 text-[11px] ring-2 ring-surface" />
        ))}
      </span>
      {people.length > shown.length && <span className="ms-2 text-xs font-semibold text-fg/65">{people.length - shown.length}+</span>}
    </span>
  );
}

/** Administrators: whose tasks are shown. One line that slides; `counts` is what each one has left to do. */
export function PersonFilter({ people, value, counts, total, onChange }: { people: Person[]; value: number | null; counts: Map<number, number>; total: number; onChange: (v: number | null) => void }) {
  const t = useT();
  const chip = (id: number | null, label: string, photo: ReactNode, n: number) => (
    <button key={id ?? 0} type="button" aria-pressed={value === id} onClick={() => onChange(id)} className={cn("flex h-10 shrink-0 items-center gap-2 rounded-full border pe-3.5 ps-1 text-[13px] font-medium", value === id ? "border-brand bg-brand/10 text-brand-600" : "border-fg/10 text-fg/75 hover:bg-fg/[0.04]")}>
      {photo}
      <span className="max-w-40 truncate">{label}</span>
      {n > 0 && <span className="text-xs tabular-nums text-fg/60">{n}</span>}
    </button>
  );
  return (
    <div role="group" aria-label={t("Whose tasks")} className="flex min-w-0 gap-2 overflow-x-auto">
      {chip(null, t("Everyone"), <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-fg/[0.08]"><I n="users" className="h-4 w-4" /></span>, total)}
      {people.map((p) => chip(p.id, nameOf(p), <PersonPhoto person={p} className="h-8 w-8 text-[13px]" />, counts.get(p.id) ?? 0))}
    </div>
  );
}

/** Choice of the colleagues who get the task; nobody chosen means everyone. */
export function PeoplePicker({ people, value, onChange }: { people: Person[]; value: number[]; onChange: (v: number[]) => void }) {
  const t = useT();
  const chip = (on: boolean) => cn("flex h-10 max-w-full items-center gap-2 rounded-full border pe-3.5 ps-1 text-[13px] font-medium", on ? "border-brand bg-brand/10 text-brand-600" : "border-fg/10 text-fg/75 hover:bg-fg/[0.04]");
  return (
    <div className="flex flex-wrap gap-2">
      <button type="button" aria-pressed={!value.length} onClick={() => onChange([])} className={chip(!value.length)}>
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-fg/[0.08]">
          <I n="users" className="h-4 w-4" />
        </span>
        {t("Everyone")}
      </button>
      {people.map((p) => {
        const on = value.includes(p.id);
        return (
          <button key={p.id} type="button" aria-pressed={on} onClick={() => onChange(on ? value.filter((id) => id !== p.id) : [...value, p.id])} className={chip(on)}>
            <span className="relative shrink-0">
              <PersonPhoto person={p} className="h-8 w-8 text-[13px]" />
              {on && (
                <span className="absolute -bottom-0.5 -end-0.5 grid h-4 w-4 place-items-center rounded-full bg-brand text-white ring-2 ring-surface">
                  <I n="check" className="h-2.5 w-2.5" />
                </span>
              )}
            </span>
            <span className="truncate">{nameOf(p)}</span>
          </button>
        );
      })}
    </div>
  );
}
