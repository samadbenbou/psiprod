export type WebmailUser = { id: number; email: string; display_name: string; role?: string };

export type MailFolder = "inbox" | "starred" | "sent" | "trash";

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
  folder: string;
  message_id: string | null;
  in_reply_to: string | null;
  created_at: string;
  attachments: MailAttachment[];
};
