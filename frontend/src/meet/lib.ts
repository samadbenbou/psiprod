import { ApiError } from "../lib/api";
import { inApp } from "../lib/app-mode";
import type { Lang, Translate } from "../suite/lang";
import { visitorLang } from "../calendar/PublicFrame";
import type { Spoken } from "./notes";

const SPOKEN = "psi_meet_spoken";
/** Darija in Morocco, otherwise the language of the page. */
export function spokenLang(): Spoken {
  try {
    const v = localStorage.getItem(SPOKEN);
    if (v === "ar" || v === "fr" || v === "en") return v;
  } catch {
    /* private browsing */
  }
  return Intl.DateTimeFormat().resolvedOptions().timeZone === "Africa/Casablanca" ? "ar" : visitorLang();
}
export function keepSpoken(v: Spoken) {
  try {
    localStorage.setItem(SPOKEN, v);
  } catch {
    /* private browsing */
  }
}

export const meetLink = (code: string) => `https://psiprod.com/meet/${code}`;

/** "/chat/12" of ?back=: only a page of this site. */
export function backPage(): string {
  const back = new URLSearchParams(window.location.search).get("back") || "";
  try {
    const url = new URL(back, window.location.origin);
    return back.startsWith("/") && url.origin === window.location.origin ? url.pathname + url.search : "";
  } catch {
    return "";
  }
}
/** Where a member of the team goes from the meeting page. */
export const teamHome = () => (inApp ? "/app" : "/calendar");

export async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export const clockOf = (at: number, lang: Lang) => new Date(at).toLocaleTimeString(lang === "ar" ? "ar-MA" : lang === "fr" ? "fr-FR" : "en-GB", { hour: "2-digit", minute: "2-digit" });

const TEXT: Record<string, string> = {
  meet_not_found: "This meeting does not exist, or it was cancelled.",
  meet_ended: "This call has ended.",
  meet_unavailable: "The meetings cannot be reached right now. Please try again in a moment.",
  too_many_requests: "Too many requests. Please try again later.",
  unauthorized: "Sign in to PSIPROD to join this call.",
  ai_quota_day: "The free AI has reached its limit for today. What was said is kept: ask for the points again tomorrow.",
  ai_busy: "The AI is busy. Please try again in a moment.",
  ai_timeout: "The AI is busy. Please try again in a moment.",
};
export function meetError(e: unknown, t: Translate) {
  if (!(e instanceof ApiError)) return t("Network error. Check your connection and try again.");
  return t(TEXT[String(e.data?.error)] || "Something went wrong. Please try again.");
}
