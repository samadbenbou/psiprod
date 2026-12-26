import { Fragment, type ReactNode } from "react";
import { tr, uiLang, uiLocale } from "../admin/i18n";
import { Icon } from "../admin/icons";
import { Avatar } from "../admin/security-ui";
import { cn } from "../lib/utils";
import type { Call, Person, Room, Team } from "./types";

export const personOf = (team: Team, key: string) => team.people.find((p) => p.keys.includes(key));
export const nameOf = (team: Team, key: string) => personOf(team, key)?.name ?? tr("Ancien membre");
export const isMe = (team: Team, key: string) => key === team.me || !!personOf(team, team.me)?.keys.includes(key);
/** The other person of a private conversation. */
export const otherOf = (team: Team, room: Room) => room.members.find((k) => !isMe(team, k)) ?? "";
export const roomName = (team: Team, room: Room) => (room.kind === "direct" ? nameOf(team, otherOf(team, room)) : room.name === "general" ? tr("Général") : room.name);

export const titleOf = (p: Person) => p.title[uiLang()] || p.title.fr || "";

/** "Online", or when their PSIPROD was open for the last time. */
export function presence(p: Person) {
  if (p.online) return tr("En ligne");
  if (!p.seen) return "";
  const at = new Date(p.seen);
  const day = (d: Date) => new Date(d).setHours(0, 0, 0, 0);
  const ago = Math.round((day(new Date()) - day(at)) / 86_400_000);
  const time = at.toLocaleTimeString(uiLocale(), { hour: "2-digit", minute: "2-digit" });
  if (ago === 0) return tr("Vu aujourd'hui à {time}", { time });
  if (ago === 1) return tr("Vu hier à {time}", { time });
  return tr("Vu le {date}", { date: at.toLocaleDateString(uiLocale(), { day: "numeric", month: "long" }) });
}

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
    <span className="grid shrink-0 place-items-center rounded-full bg-brand/10 text-brand-600" style={{ width: size, height: size }}>
      <Icon name={room.kind === "private" ? "lock" : "hash"} className="h-[45%] w-[45%]" />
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

const PART = /(<@\w+>|https?:\/\/[^\s<>"]+[^\s<>".,;:!?)\]*_~])/g;
const STYLE = /`([^`\n]+)`|([*_~])(\S(?:[^\n]*?\S)?)\2/g;
const LETTER = /[\p{L}\p{N}]/u;

/** *bold*, _italic_, ~crossed out~ and `code`, as in WhatsApp. A sign inside a word ("a_b_c") is only a sign. */
function styled(text: string): ReactNode {
  const out: ReactNode[] = [];
  let from = 0;
  STYLE.lastIndex = 0;
  for (let m = STYLE.exec(text); m; m = STYLE.exec(text)) {
    const end = m.index + m[0].length;
    if (LETTER.test(text[m.index - 1] ?? "") || LETTER.test(text[end] ?? "")) {
      STYLE.lastIndex = m.index + 1;
      continue;
    }
    out.push(text.slice(from, m.index));
    const key = m.index;
    if (m[1]) out.push(<code key={key} className="rounded bg-fg/[0.08] px-1 font-mono text-[0.92em]">{m[1]}</code>);
    else {
      const Tag = ({ "*": "strong", _: "em", "~": "s" } as const)[m[2] as "*" | "_" | "~"];
      out.push(<Tag key={key}>{styled(m[3])}</Tag>);
    }
    from = end;
    // The words inside were read with the same expression.
    STYLE.lastIndex = end;
  }
  return out.length ? [...out, text.slice(from)] : text;
}

/** A message on one line, without the signs of its bold words: in the list, in an answer, in what was found. */
export const glance = (team: Team, body: string) =>
  plainText(team, body)
    .replace(STYLE, (all, code: string | undefined, _: string, words: string, at: number, text: string) => (LETTER.test(text[at - 1] ?? "") || LETTER.test(text[at + all.length] ?? "") ? all : code ?? words))
    .replace(/\s+/g, " ");

/** Message with its links and the names of the people it calls. */
export function Rich({ team, body }: { team: Team; body: string }): ReactNode {
  return body.split(PART).map((s, i) => {
    if (i % 2 === 0) return <Fragment key={i}>{styled(s)}</Fragment>;
    if (s.startsWith("http"))
      return (
        <a key={i} href={s} target="_blank" rel="noreferrer noopener" dir="ltr" className="break-all text-brand-600 underline underline-offset-2">
          {s}
        </a>
      );
    const key = s.slice(2, -1);
    return (
      <bdi key={i} className={cn("rounded-md px-1 font-semibold", key === "all" || isMe(team, key) ? "bg-brand text-white" : "bg-fg/[0.09] text-fg")}>
        @{key === "all" ? tr("équipe") : nameOf(team, key)}
      </bdi>
    );
  });
}

/** What a call became, as the person who reads sees it. `lost`: they did not answer. */
export function callWord(c: Call, mine: boolean) {
  const lost = !mine && ["missed", "cancelled"].includes(c.status);
  const two = (n: number) => String(Math.floor(n)).padStart(2, "0");
  const time = `${c.seconds >= 3600 ? `${Math.floor(c.seconds / 3600)}:${two((c.seconds / 60) % 60)}` : Math.floor(c.seconds / 60)}:${two(c.seconds % 60)}`;
  return {
    lost,
    title: tr(lost ? (c.video ? "Appel vidéo manqué" : "Appel audio manqué") : c.video ? "Appel vidéo" : "Appel audio"),
    note:
      c.status === "ringing" ? tr(mine ? "Ça sonne…" : "Appel entrant…")
      : c.status === "live" ? tr("Appel en cours")
      : c.status === "ended" ? time
      : mine ? tr(c.status === "missed" ? "Pas de réponse" : c.status === "declined" ? "Refusé" : "Annulé")
      : tr("Touchez pour rappeler"),
    /** It goes on: the way in. */
    join: c.status === "live" || (c.status === "ringing" && !mine),
  };
}

/** What a file is, in a word, with its sign: under a name in the list, in an answer. */
export function fileWord(f: { name: string; mime: string }) {
  const kind = f.mime.split("/")[0];
  return kind === "image" ? `📷 ${tr("Photo")}` : kind === "video" ? `🎥 ${tr("Vidéo")}` : kind === "audio" && f.name === "voice" ? `🎤 ${tr("Message vocal")}` : `📎 ${f.name}`;
}
