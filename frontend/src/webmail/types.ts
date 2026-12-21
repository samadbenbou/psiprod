export type WebmailUser = { id: number; email: string; display_name: string; role?: string };

export type MailFolder = "inbox" | "starred" | "sent" | "trash" | "spam" | "archive" | "drafts" | "scheduled";

export type EmailRow = {
  id: number;
  direction: "inbound" | "outbound";
  from_address: string;
  to_addresses: string;
  cc_addresses: string;
  subject: string | null;
  is_read: boolean;
  is_starred: boolean;
  is_archived: boolean;
  is_deleted: boolean;
  folder: string;
  created_at: string;
  preview: string;
  has_html: boolean;
};

export type MailAttachment = {
  id: number;
  filename: string;
  mime_type: string;
  size_bytes: number;
  storage_url: string | null;
};

export type EmailFull = {
  id: number;
  direction: "inbound" | "outbound";
  from_address: string;
  to_addresses: string;
  cc_addresses: string;
  subject: string | null;
  body_html: string | null;
  body_text: string | null;
  is_read: boolean;
  is_starred: boolean;
  is_archived: boolean;
  is_deleted: boolean;
  is_spam: boolean;
  folder: string;
  message_id: string | null;
  in_reply_to: string | null;
  created_at: string;
  attachments: MailAttachment[];
};

export type Signature = {
  id: number;
  name: string;
  html_content: string;
  is_default: boolean;
  created_at: string;
};

export type CalendarEvent = {
  id: number;
  title: string;
  description: string | null;
  start_time: string;
  end_time: string;
  timezone: string;
  all_day: boolean;
  created_at: string;
};

export type Settings = {
  id: number;
  layout: "row" | "column";
  language: "en" | "fr" | "ar";
  signature_id: number | null;
};
