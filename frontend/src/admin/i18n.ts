import { useSyncExternalStore } from "react";
import core from "./i18n/core.json";
import content from "./i18n/content.json";
import modules from "./i18n/modules.json";
import biz from "./i18n/biz.json";
import qr from "./i18n/qr.json";
import verify from "./i18n/verify.json";
import assistant from "./i18n/assistant.json";
import storage from "./i18n/storage.json";
import calendar from "./i18n/calendar.json";
import mobile from "./i18n/mobile.json";
import offers from "./i18n/offers.json";
import mail from "./i18n/mail.json";
import clients from "./i18n/clients.json";
import crm from "./i18n/crm.json";
import accounting from "./i18n/accounting.json";
import social from "./i18n/social.json";
import teamchat from "./i18n/teamchat.json";

/**
 * Admin interface language (French, English or Arabic), chosen by each staff member and kept in this browser.
 *
 * Strings stay written in the code in their source language (French or English) and are looked up in the
 * dictionaries of ./i18n/*.json, keyed by that exact source text: `tr("Enregistrer")` gives "Save" in English
 * and "حفظ" in Arabic. A string missing from the dictionaries is shown as written. `{name}` placeholders are
 * filled from `vars`.
 *
 * The admin shell is re-mounted when the language changes (see AdminApp), so `tr()` can be called anywhere
 * during render without a hook. Website content languages (the EN/FR/AR tabs of the editors) are separate.
 */

export type UiLang = "fr" | "en" | "ar";
type Entry = Partial<Record<UiLang, string>>;

export const UI_LANGS: { code: UiLang; label: string; short: string; locale: string; dir: "ltr" | "rtl" }[] = [
  { code: "fr", label: "Français", short: "FR", locale: "fr-FR", dir: "ltr" },
  { code: "en", label: "English", short: "EN", locale: "en-GB", dir: "ltr" },
  { code: "ar", label: "العربية", short: "ع", locale: "ar-MA", dir: "rtl" },
];

const KEY = "psi_admin_lang";
const DICT: Record<string, Entry> = Object.assign({}, core, content, modules, biz, qr, verify, assistant, storage, calendar, mobile, offers, mail, clients, accounting, crm, social, teamchat) as Record<string, Entry>;

function initial(): UiLang {
  try {
    const v = localStorage.getItem(KEY);
    if (v === "fr" || v === "en" || v === "ar") return v;
  } catch {
    /* storage blocked */
  }
  return "fr";
}

let current: UiLang = initial();
const listeners = new Set<() => void>();

export const uiLang = () => current;
export const uiLocale = () => UI_LANGS.find((l) => l.code === current)!.locale;
export const uiDir = () => (current === "ar" ? "rtl" : "ltr");

/** Translate a source string of the admin interface into the current interface language. */
export function tr(s: string, vars?: Record<string, string | number>): string {
  if (!s) return s;
  const e = DICT[s] ?? DICT[s.trim()];
  let out = e?.[current] ?? s;
  if (vars) out = out.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
  return out;
}

/** The string in every interface language, so a search finds it whichever language is typed. */
export const trAll = (s: string) => [s, ...Object.values(DICT[s] ?? DICT[s.trim()] ?? {})].join(" ");

/** Translate only when given a string (component props typed as ReactNode). */
export function trNode<T>(v: T): T | string {
  return typeof v === "string" ? tr(v) : v;
}

/** Apply the language to <html> (lang + direction) while the admin is open. */
export function applyUiLang() {
  const html = document.documentElement;
  html.lang = current;
  html.dir = uiDir();
}

let guard: (() => boolean) | null = null;
/** Let the admin veto a language change (unsaved form changes would be lost when the shell re-mounts). */
export function setUiLangGuard(fn: (() => boolean) | null) {
  guard = fn;
}

export function setUiLang(l: UiLang) {
  if (l === current) return;
  if (guard && !guard()) return;
  current = l;
  try {
    localStorage.setItem(KEY, l);
  } catch {
    /* ignore */
  }
  applyUiLang();
  listeners.forEach((fn) => fn());
}

/** Texts of the admin shown inside Mail and Calendar: in the language of that page, without changing the choice kept for the admin. */
export function borrowUiLang(l: UiLang) {
  if (l === current) return;
  current = l;
  listeners.forEach((fn) => fn());
}

const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
};

/** Current interface language; re-renders when it changes. */
export function useUiLang(): UiLang {
  return useSyncExternalStore(subscribe, uiLang, uiLang);
}

/** Singular / plural pair: `trn(n, "{n} facture", "{n} factures")` (French and English plural rule: n > 1). */
export function trn(n: number, one: string, many: string, vars?: Record<string, string | number>): string {
  return tr(n > 1 ? many : one, { n, ...vars });
}
