import type { Lang } from "../suite/lang";

export type Reminder = { minutes: number; method: "popup" | "email" };
export type EventKind = "event" | "meeting" | "focus" | "task" | "holiday";
export type GuestStatus = "pending" | "accepted" | "declined" | "tentative";
export type Guest = { email: string; name: string; status: GuestStatus; comment?: string };
export type Resource = { id: number; name: string; kind: "room" | "equipment"; capacity: number; location: string };
export type Person = { id: number; email: string; display_name: string; photo?: string };

/** Step of a task. */
export type Step = { id: number; text: string; done: boolean; done_by: string; assignee_id: number | null; assignee: string | null };

/** One occurrence. `start` / `end` are UTC instants, or dates for all-day events (end excluded). */
export type CalItem = {
  key: string;
  /** null for holidays and events of external calendars (read-only). */
  id: number | null;
  calendar_id: number;
  title: string | null;
  start: string;
  end: string;
  /** Local time in the event's own time zone. */
  start_wall: string;
  end_wall: string;
  timezone: string;
  all_day: boolean;
  busy: boolean;
  recurring: boolean;
  original_start?: string;
  rrule?: string | null;
  private: boolean;
  is_private?: boolean;
  kind: EventKind;
  done: boolean;
  checklist?: Step[];
  /** Task of the team, given by an administrator: those it is for see it and tick its steps. */
  team?: boolean;
  /** Mailboxes a team task is for; empty: everyone. */
  people?: number[];
  can_check?: boolean;
  description?: string;
  location?: string;
  video_url?: string;
  color?: string;
  reminders: Reminder[];
  attendees: Guest[];
  resources: { id: number; name: string; kind: string }[];
  /** shared: `name` has no mailbox of their own, `email` is the shared one. */
  organizer?: { id: number; email: string; name: string; shared?: boolean } | null;
  client_name?: string | null;
  my_status: GuestStatus | null;
  can_edit: boolean;
  estimated?: boolean;
  /** Page of the event in Google Calendar. */
  link?: string;
  source?: string;
};

export type Calendar = {
  id: number;
  name: string;
  color: string;
  kind: "personal" | "team" | "holiday" | "ics" | "google";
  access: "owner" | "write" | "read" | "freebusy";
  is_default: boolean;
  visible: boolean;
  editable: boolean;
  blocks_time: boolean;
  holiday_country: string;
  owner: { email: string; name: string } | null;
  ics_url?: string;
  ics_synced_at?: string | null;
  ics_error?: string;
  feed_token?: string | null;
};

export type View = "day" | "week" | "month" | "agenda" | "tasks";
export type CalSettings = {
  timezone: string;
  week_start: 0 | 1 | 6;
  default_view: View;
  default_duration: number;
  reminders: Reminder[];
  work_start: string;
  work_end: string;
  video_link: string;
  language: Lang;
};
export type Me = {
  /** `boss`: gives tasks to the team and changes them. */
  user: { id: number; email: string; display_name: string; role: string; boss?: boolean };
  settings: CalSettings;
  calendars: Calendar[];
  resources: Resource[];
  people: Person[];
  /** Google account of the team; its address and state are only sent to administrators. */
  google: { configured: boolean; connected: boolean; email?: string; error?: string };
  mail: boolean;
};

/** Values for a new event; times are local ("YYYY-MM-DDTHH:mm") in `timezone`. */
export type Prefill = {
  /** Made from this e-mail. */
  source_message_id?: number;
  title?: string;
  start: string;
  end: string;
  all_day?: boolean;
  timezone?: string;
  description?: string;
  location?: string;
  attendees?: string[];
  rrule?: string;
  kind?: EventKind;
  /** Task for the team. */
  team?: boolean;
  video_url?: string;
  calendar_id?: number;
};
export type MailResult = { sent: number; failed: number; reason?: string } | null;
export type Conflict = { type: "person" | "resource"; who: string; title: string; start: string; end: string };

export type BookingPageConfig = {
  id: number;
  calendar_id: number | null;
  slug: string;
  title: string;
  description: string | null;
  duration: number;
  buffer_before: number;
  buffer_after: number;
  min_notice: number;
  max_days: number;
  daily_limit: number;
  timezone: string;
  availability: Record<string, [string, string][]>;
  skip_holidays: string;
  location_type: "video" | "phone" | "place";
  location: string;
  active: boolean;
};
