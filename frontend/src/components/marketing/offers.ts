/** Shared by the offer popup, the invitations, the referral window and the booking page. */
import type { CopyByLang, Lang } from "../../lib/types";

const read = <T,>(key: string): T | null => {
  try {
    return JSON.parse(localStorage.getItem(key) || "null") as T | null;
  } catch {
    return null;
  }
};
const write = (key: string, value: unknown) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* private mode */
  }
};

/* ------------------------------------------------------------ popup */

const POPUP_KEY = "psi_popup_v2";
/** Languages in which the visitor closed the popup, or "done" once they signed up or booked ("done:CODE" when they got a code). */
const popupState = () => read<Lang[] | string>(POPUP_KEY) ?? [];
/** Signed up or booked: the popup never opens again in this browser. */
export const closePopupForGood = (code = "") => write(POPUP_KEY, code ? `done:${code}` : "done");
/** Code this browser received from the popup, if any. */
export function popupCode() {
  const state = popupState();
  return typeof state === "string" && state.startsWith("done:") ? state.slice(5) : "";
}
export function reopenPopup() {
  try {
    localStorage.removeItem(POPUP_KEY);
  } catch {
    /* private mode */
  }
}
/** Closed without signing up: it does not open again in this language. */
export function closePopupIn(lang: Lang) {
  const state = popupState();
  if (typeof state !== "string" && !state.includes(lang)) write(POPUP_KEY, [...state, lang]);
}
export function popupClosed(lang: Lang) {
  const state = popupState();
  return typeof state === "string" || state.includes(lang);
}

/* ------------------------------------------------------------ invitations */

/** until: when the link expires, in ms; days: whole length of the offer. Invitations saved before links expired have neither. */
export type Invite = { code: string; name: string; percent: number; t: number; until?: number; days?: number };
const INVITE_KEY = "psi_invite";
const INVITE_DAYS = 60;

/** The pages that show the invitation follow this event. */
export const INVITE_EVENT = "psi:invite";
export function saveInvite(i: Omit<Invite, "t">) {
  write(INVITE_KEY, { ...i, t: Date.now() });
  window.dispatchEvent(new Event(INVITE_EVENT));
}
export function readInvite(): Invite | null {
  const i = read<Invite>(INVITE_KEY);
  return i?.code && Date.now() < (i.until ?? i.t + INVITE_DAYS * 86_400_000) ? i : null;
}
export function forgetInvite() {
  try {
    localStorage.removeItem(INVITE_KEY);
  } catch {
    /* private mode */
  }
  window.dispatchEvent(new Event(INVITE_EVENT));
}

/* ------------------------------------------------------------ referral window */

/** Opens the "Refer a friend" window. */
export const openReferral = () => window.dispatchEvent(new Event("psi:referral-open"));

/* ------------------------------------------------------------ texts */

const LOCALES: Record<Lang, string> = { en: "en-GB", fr: "fr-FR", ar: "ar-MA-u-nu-latn" };
export const moneyMad = (n: number, lang: Lang) => `${new Intl.NumberFormat(LOCALES[lang], { maximumFractionDigits: 2 }).format(n)} MAD`;
export const offText = (type: string, value: number, lang: Lang) => (type === "percent" ? `${value}%` : moneyMad(value, lang));
export const fill = (s: string, vars: Record<string, string>) => s.replace(/\{(\w+)\}/g, (m, k: string) => vars[k] ?? m);
/** Text typed in the offer's own settings, or the website text when it was left empty. */
export const copyOf = (copy: CopyByLang | undefined, lang: Lang, key: string, fallback: string) => copy?.[lang]?.[key] || fallback;
export const isEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s.trim());
