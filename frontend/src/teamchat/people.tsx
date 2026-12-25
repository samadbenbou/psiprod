import type { ReactNode } from "react";
import { tr } from "../admin/i18n";
import { Icon } from "../admin/icons";
import { Avatar } from "../admin/security-ui";
import { cn } from "../lib/utils";
import type { Person, Room, Team } from "./types";

export const personOf = (team: Team, key: string) => team.people.find((p) => p.keys.includes(key));
export const nameOf = (team: Team, key: string) => personOf(team, key)?.name ?? tr("Ancien membre");
export const isMe = (team: Team, key: string) => key === team.me || !!personOf(team, team.me)?.keys.includes(key);
/** The other person of a private conversation. */
export const otherOf = (team: Team, room: Room) => room.members.find((k) => !isMe(team, k)) ?? "";
export const roomName = (team: Team, room: Room) => (room.kind === "direct" ? nameOf(team, otherOf(team, room)) : room.name === "general" ? tr("Général") : room.name);

/** Round photo of a colleague, with a green dot when their PSIPROD is open. */
export function Face({ name, photo, online, size = 36, className }: { name: string; photo?: string; online?: boolean; size?: number; className?: string }) {
  return (
    <span className={cn("relative inline-grid shrink-0", className)}>
      <Avatar name={name} src={photo} size={size} />
      {online && (
        <span className="absolute -bottom-0.5 -end-0.5 h-3 w-3 rounded-full border-2 border-surface bg-[#12a150]">
          <span className="sr-only">{tr("En ligne")}</span>
        </span>
      )}
    </span>
  );
}

/** Photo of the person, or # / lock for a channel. */
export function RoomIcon({ team, room, size = 36 }: { team: Team; room: Room; size?: number }) {
  if (room.kind === "direct") {
    const p = personOf(team, otherOf(team, room));
    return <Face name={p?.name ?? "?"} photo={p?.photo} online={p?.online} size={size} />;
  }
  return (
    <span className="grid shrink-0 place-items-center rounded-xl bg-brand/10 text-brand-600" style={{ width: size, height: size }}>
      <Icon name={room.kind === "private" ? "lock" : "hash"} className="h-1/2 w-1/2" />
    </span>
  );
}

const MENTION = /<@(\w+)>/g;
/** Message as plain text, for a preview or the field where it is changed. */
export const plainText = (team: Team, body: string) => body.replace(MENTION, (_, k: string) => `@${k === "all" ? tr("équipe") : nameOf(team, k)}`);

/** "@Hamza TOUAREB" back to the person; the longest names first, so that "@Hamza" does not take the place of "@Hamza TOUAREB". */
export function withMentions(team: Team, text: string) {
  const names = [...team.people.map((p) => [p.name, p.key]), [tr("équipe"), "all"]].sort((a, b) => b[0].length - a[0].length);
  let out = text;
  for (const [name, key] of names) out = out.replaceAll(`@${name}`, `<@${key}>`);
  return out;
}

const PART = /(<@\w+>|https?:\/\/[^\s<>"]+[^\s<>".,;:!?)\]])/g;
/** Message with its links and the names of the people it calls. */
export function Rich({ team, body }: { team: Team; body: string }): ReactNode {
  return body.split(PART).map((s, i) => {
    if (i % 2 === 0) return s;
    if (s.startsWith("http"))
      return (
        <a key={i} href={s} target="_blank" rel="noreferrer noopener" dir="ltr" className="break-all text-brand-600 underline underline-offset-2">
          {s}
        </a>
      );
    const key = s.slice(2, -1);
    return (
      <bdi key={i} className={cn("rounded-md px-1 font-semibold", key === "all" || isMe(team, key) ? "bg-brand text-white" : "bg-brand/10 text-brand-600")}>
        @{key === "all" ? tr("équipe") : nameOf(team, key)}
      </bdi>
    );
  });
}

/** The team on one line that slides; touching somebody writes to them. */
export function Crew({ people, onPerson, className }: { people: Person[]; onPerson: (key: string) => void; className?: string }) {
  return (
    <ul className={cn("-mx-4 flex gap-1 overflow-x-auto px-3 [scrollbar-width:none]", className)}>
      {people.map((p) => (
        <li key={p.key} className="shrink-0">
          <button type="button" onClick={() => onPerson(p.key)} aria-label={tr("Écrire à {name}", { name: p.name })} className="flex w-[70px] flex-col items-center gap-1.5 rounded-2xl p-1.5 active:bg-fg/[0.06]">
            <Face name={p.name} photo={p.photo} online={p.online} size={50} />
            <bdi className="w-full truncate text-center text-xs text-fg/75">{p.name.split(" ")[0]}</bdi>
          </button>
        </li>
      ))}
    </ul>
  );
}
