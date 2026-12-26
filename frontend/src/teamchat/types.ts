import type { Ring } from "../lib/ring";

/** Chat between colleagues; shapes of api/_lib/team-chat.js. */
export type Person = {
  key: string;
  /** Every key this person writes with. */
  keys: string[];
  name: string;
  photo: string;
  email: string;
  phone: string;
  /** Their work, by language. */
  title: Partial<Record<string, string>>;
  online: boolean;
  /** Last time their PSIPROD was open; 0: never. */
  seen: number;
};
export type Room = {
  id: number;
  kind: "public" | "private" | "direct";
  name: string;
  about: string;
  /** May rename it, delete it and take people out. */
  mine: boolean;
  unread: number;
  mentions: number;
  muted: boolean;
  archived: boolean;
  /** When it was put on top of the list; 0: it is not. */
  pinned: number;
  /** Deleted by this person, and nobody has written since. */
  gone: boolean;
  members: string[];
  last: { id: number; person: string; body: string; at: number; mime: string; file: string; call: Call | null; deleted: boolean } | null;
};
/** A call and what became of it (api/_lib/team-calls.js). `people`: who took part. */
export type Call = { id: number; video: boolean; status: "ringing" | "live" | "ended" | "missed" | "cancelled" | "declined"; people: string[]; seconds: number };
export type ChatFile = { id: number; name: string; mime: string; size: number; seconds: number };
export type Message = {
  id: number;
  rev: number;
  room: number;
  person: string;
  body: string;
  parent: number | null;
  /** The message it answers. */
  quote: { id: number; person: string; body: string; deleted: boolean; file: { id: number; name: string; mime: string } | null } | null;
  at: number;
  edited: boolean;
  deleted: boolean;
  forwarded: boolean;
  pinned: number;
  /** For the reader alone. */
  starred: boolean;
  file: ChatFile | null;
  call: Call | null;
  reactions: [emoji: string, person: string][];
  /** Who answered, one entry per answer. */
  answers: string[];
};
export type Team = { me: string; admin: boolean; people: Person[]; rooms: Room[]; ring: Ring | null };
/** A file is sent in the request (`data`), or before it when it is too large (`blob`). `url`: its picture on this device. */
export type OutFile = { name: string; mime: string; data?: string; blob?: Blob; seconds?: number; url?: string };
export type Outgoing = { body: string; file?: OutFile };
