export type MailFolder = "inbox" | "starred" | "sent" | "trash" | "spam" | "archive" | "drafts" | "scheduled" | "snoozed" | "custom";
/** What the list shows: a built-in folder, or a custom one with its id. */
export type Place = { folder: MailFolder; id?: number };

export type EmailRow = {
  id: number;
  direction: "inbound" | "outbound";
  from_address: string;
  from_name: string;
  to_addresses: string;
  cc_addresses: string;
  subject: string | null;
  is_read: boolean;
  is_starred: boolean;
  folder: MailFolder;
  created_at: string;
  scheduled_send_at: string | null;
  /** Put aside until then (UTC). */
  snoozed_until: string | null;
  send_error: string;
  preview: string;
  has_attachments: boolean;
  /** First file, and how many there are. */
  file?: { name: string; type: string; count: number } | null;
  /** Sign-in or confirmation code written in the message. */
  code?: string | null;
  thread_count?: number;
  thread_unread?: boolean;
  thread_ids?: number[];
};

export type MailAttachment = { id: number; filename: string; mime_type: string; size_bytes: number; available: boolean };

export type EmailFull = Omit<EmailRow, "preview" | "has_attachments" | "file" | "code"> & {
  bcc_addresses: string;
  /** The next answers of the conversation skip the inbox. */
  muted: boolean;
  category: string;
  /** The sender announced a way to unsubscribe. */
  can_unsubscribe: boolean;
  body_html: string | null;
  body_text: string | null;
  message_id: string | null;
  in_reply_to: string | null;
  attachments: MailAttachment[];
};

export type Folder = { id: number; name: string; unread: number };
export type FolderState = { counts: { inbox: number; promotions: number; social: number; spam: number; drafts: number; scheduled: number; snoozed: number }; folders: Folder[] };
export type ListState = FolderState & { messages: EmailRow[]; total: number; page: number; pages: number; /** Newest message of the other tabs of the inbox. */ latest?: { category: Category; from_address: string; from_name: string; subject: string | null }[] };

/** Tabs of the inbox. */
export type Category = "primary" | "promotions" | "social";
export type Search = { q: string; from: string; to: string; subject: string; after: string; before: string; has_attachment: string };
export const EMPTY_SEARCH: Search = { q: "", from: "", to: "", subject: "", after: "", before: "", has_attachment: "" };

export type MailAction = "read" | "unread" | "star" | "unstar" | "trash" | "delete" | "restore" | "inbox" | "archive" | "spam" | "not_spam" | "move" | "snooze" | "mute" | "unmute" | Category;

export type Signature = { id: number; name: string; html_content: string; is_default: boolean };
export type Contact = { id: number; name: string; email: string; phone: string; company: string; notes: string };
export type ContactList = { items: Contact[]; suggestions: { email: string; messages: number }[] };

export type ComposeDraft = { id?: number; to: string; cc: string; bcc: string; subject: string; html: string; inReplyTo?: string; signed?: boolean; files?: MailAttachment[] };
