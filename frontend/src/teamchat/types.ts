/** Chat between colleagues; shapes of api/_lib/team-chat.js. */
export type Person = { key: string; /** Every key this person writes with. */ keys: string[]; name: string; photo: string; email: string; online: boolean };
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
  members: string[];
  last: { person: string; body: string; at: number; mime: string; file: string } | null;
};
export type Message = {
  id: number;
  rev: number;
  room: number;
  person: string;
  body: string;
  parent: number | null;
  at: number;
  edited: boolean;
  deleted: boolean;
  file: { id: number; name: string; mime: string; size: number; seconds: number } | null;
  reactions: [emoji: string, person: string][];
  /** Who answered, one entry per answer. */
  answers: string[];
};
export type Team = { me: string; admin: boolean; people: Person[]; rooms: Room[] };
export type Outgoing = { body: string; file?: { name: string; mime: string; data: string; seconds?: number } };
