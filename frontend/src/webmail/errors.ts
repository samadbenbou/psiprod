import { ApiError } from "../lib/api";
import type { Translate } from "../suite/lang";

const TEXT: Record<string, string> = {
  validation: "Please check the addresses, the subject and the message.",
  mail_not_configured: "Sending is not configured yet. An administrator must add RESEND_API_KEY.",
  needs_full_access: "The mail service refused. The Resend API key only allows sending: an administrator must replace it with a key that has full access.",
  too_many_requests: "Too many requests. Please try again later.",
  too_many_attempts: "Too many attempts. Please wait a few minutes and try again.",
  schedule_too_soon: "Choose a time at least one minute from now.",
  schedule_too_far: "Messages can be scheduled up to 30 days ahead.",
  files_too_large: "The files are too large: 25 MB at most for one message.",
  too_many_files: "Up to 10 files per message.",
  file_unreadable: "This file could not be read.",
  already_sent: "This message has already been sent.",
  unsubscribe_failed: "The sender did not accept the request. Try again later, or block it.",
  folder_exists: "A folder with this name already exists.",
  too_many_folders: "You cannot create more folders.",
  contact_exists: "This address is already in your contacts.",
  invalid_password: "The current password is not correct.",
  passkey_invalid: "Face ID or fingerprint was not recognised. Please try again.",
  passkey_exists: "This device is already added.",
  invalid_code: "This code is not valid.",
  two_factor_setup_expired: "The setup has expired. Please start again.",
  push_not_supported: "This browser cannot receive notifications.",
  ai_disabled: "Translation is not available right now.",
  ai_key_invalid: "Translation is not available right now.",
  ai_busy: "The AI is busy. Please try again in a moment.",
  ai_timeout: "The AI is busy. Please try again in a moment.",
  ai_quota_day: "The free AI has reached its limit for today. It works again tomorrow.",
  ai_too_long: "This message is too long to translate.",
};

/** Message for the user. Details given by the mail service are shown as they are. */
export function errorText(e: unknown, t: Translate) {
  if (!(e instanceof ApiError)) return t("Network error. Check your connection and try again.");
  const code = String(e.data?.error || "");
  if (code === "send_failed" && e.data.message) return `${t("The message was not sent.")} ${e.data.message}`;
  return t(TEXT[code] || "Something went wrong. Please try again.");
}
