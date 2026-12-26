import type { Lang } from "../suite/lang";
/** What the rooms of PSIPROD Meet send (cloudflare/meet-worker.js). */
export type Kind = "audio" | "video" | "screen" | "screenAudio";
export type Role = "host" | "team" | "guest";
export type Person = {
  id: string;
  /** The team member behind it, "" for a client. */
  person: string;
  name: string;
  photo: string;
  role: Role;
  joined: number;
  on: { audio?: boolean; video?: boolean; screen?: boolean };
  /** When the hand went up, or 0. */
  hand: number;
  /** Names of what they send now: a new name means a new track. */
  tracks: Partial<Record<Kind, string>>;
};
export type RoomInfo = { title: string; kind: "meeting" | "call"; lobby: boolean; notes: boolean; session: number };
/** `sender`: the person in the room; older messages only have `from`. */
export type ChatMessage = { id: number; from: string; sender?: string; name: string; text: string; at: number };
export type ByeReason = "left" | "key" | "full" | "replaced" | "refused" | "removed" | "ended" | "lost";

/** GET /api/meet/<code> */
export type MeetInfo = { title: string; host: string; kind: "meeting" | "call"; me: { name: string; photo: string; holds: boolean } | null };
/** POST /api/meet/<code>/join */
export type Ticket = { url: string; voice: string; key: string };

export type Points = { summary: string; topics: { title: string; points: string[] }[]; decisions: string[]; actions: { who: string; what: string; when: string }[]; questions: string[] };
export type Said = { name: string; text: string; at: number };
export type ReportSummary = { code: string; session: number; title: string; host: string; people: { name: string; guest: boolean }[]; endedAt: number | null; said: number; langs: Lang[] };
export type Report = ReportSummary & { lang: string; points: Points | null; lines: Said[]; chat: Said[] };
