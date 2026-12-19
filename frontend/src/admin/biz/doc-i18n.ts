/**
 * Formatting of printed documents in French, Arabic and English (contracts, HR documents).
 * Amounts use a no-break space between digit groups so that numbers keep their order inside Arabic text.
 */
import { amountInWords } from "./calc";
import type { ContractLang } from "./types";

export type DocLang = ContractLang;
export const isRtl = (l: DocLang) => l === "ar";

const FR_MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const EN_MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** Month names used in Morocco. */
const AR_MONTHS = ["يناير", "فبراير", "مارس", "أبريل", "ماي", "يونيو", "يوليوز", "غشت", "شتنبر", "أكتوبر", "نونبر", "دجنبر"];

const parts = (iso: string) => iso.slice(0, 10).split("-").map(Number) as [number, number, number];

/** 18 décembre 2026 · 18 December 2026 · 18 دجنبر 2026 */
export function dateL(lang: DocLang, iso?: string | null): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return "";
  const [y, m, d] = parts(iso);
  if (lang === "ar") return `${d} ${AR_MONTHS[m - 1]} ${y}`;
  if (lang === "en") return `${d} ${EN_MONTHS[m - 1]} ${y}`;
  return `${d === 1 ? "1er" : d} ${FR_MONTHS[m - 1]} ${y}`;
}

/** 18/12/2026 (all languages) */
export const dateShort = (iso?: string | null) => (iso && /^\d{4}-\d{2}-\d{2}/.test(iso) ? iso.slice(0, 10).split("-").reverse().join("/") : "");

/** "2026-12" → Décembre 2026 · December 2026 · دجنبر 2026 */
export function monthL(lang: DocLang, period: string): string {
  if (!/^\d{4}-\d{2}$/.test(period)) return period;
  const [y, m] = period.split("-").map(Number);
  if (lang === "ar") return `${AR_MONTHS[m - 1]} ${y}`;
  if (lang === "en") return `${EN_MONTHS[m - 1]} ${y}`;
  const s = FR_MONTHS[m - 1];
  return `${s.charAt(0).toUpperCase()}${s.slice(1)} ${y}`;
}

const NBSP = "\u00a0";
const nfFr = new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const nfEn = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** 120 000,00 (fr, ar) · 120,000.00 (en) */
export const amountL = (lang: DocLang, v: number | null | undefined) => (lang === "en" ? nfEn.format(v || 0) : nfFr.format(v || 0).replace(/[\u202f\u00a0 ]/g, NBSP));

const AR_CUR: Record<string, string> = { MAD: "درهم", EUR: "يورو", USD: "دولار أمريكي", GBP: "جنيه إسترليني", DZD: "دينار جزائري" };
export const curL = (lang: DocLang, cur: string) => (lang === "ar" ? AR_CUR[cur] || cur : cur);

/** 120 000,00 MAD · MAD 120,000.00 · 120 000,00 درهم */
export const moneyL = (lang: DocLang, v: number | null | undefined, cur: string) => (lang === "en" ? `${cur}${NBSP}${amountL(lang, v)}` : `${amountL(lang, v)}${NBSP}${curL(lang, cur)}`);

export const pctL = (lang: DocLang, v: number) => {
  const n = String(Math.round(v * 100) / 100);
  return lang === "en" ? `${n}%` : `${n.replace(".", ",")}${NBSP}%`;
};

/* ------------------------------------------------------------------ amounts in words (French & English) */

const EN_UNITS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const EN_TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];

function en999(n: number): string {
  const h = Math.floor(n / 100);
  const r = n % 100;
  const out: string[] = [];
  if (h) out.push(`${EN_UNITS[h]} hundred`);
  if (r) out.push(r < 20 ? EN_UNITS[r] : `${EN_TENS[Math.floor(r / 10)]}${r % 10 ? `-${EN_UNITS[r % 10]}` : ""}`);
  return out.join(" and ");
}

export function englishWords(n: number): string {
  n = Math.floor(Math.abs(n));
  if (n === 0) return "zero";
  const scales: [number, string][] = [
    [1e9, "billion"],
    [1e6, "million"],
    [1e3, "thousand"],
  ];
  const out: string[] = [];
  for (const [v, w] of scales) {
    if (n >= v) {
      out.push(`${en999(Math.floor(n / v))} ${w}`);
      n %= v;
    }
  }
  if (n) out.push(en999(n));
  return out.join(" ");
}

const EN_CUR: Record<string, [string, string, string, string]> = {
  MAD: ["dirham", "dirhams", "centime", "centimes"],
  EUR: ["euro", "euros", "cent", "cents"],
  USD: ["US dollar", "US dollars", "cent", "cents"],
  GBP: ["pound sterling", "pounds sterling", "penny", "pence"],
  DZD: ["Algerian dinar", "Algerian dinars", "centime", "centimes"],
};

/** Amount in words, French or English (null in Arabic: the figures are used). */
export function wordsL(lang: DocLang, v: number, cur: string): string | null {
  if (lang === "fr") return amountInWords(v, cur);
  if (lang === "ar") return null;
  const [one, many, cOne, cMany] = EN_CUR[cur] || [cur, cur, "cent", "cents"];
  const total = Math.round(Math.abs(v) * 100);
  const int = Math.floor(total / 100);
  const cents = total % 100;
  let s = `${englishWords(int)} ${int === 1 ? one : many}`;
  if (cents) s += ` and ${englishWords(cents)} ${cents === 1 ? cOne : cMany}`;
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Unicode isolate around a value inserted into a sentence (keeps Latin names and numbers in place in Arabic). */
export const iso = (lang: DocLang, s: string) => (lang === "ar" && s ? `\u2068${s}\u2069` : s);

/**
 * Arabic "in/at <place>" without the kashida form "بـ" (html2canvas drops the tatweel and garbles the joined word in PDFs):
 * an Arabic word takes the attached preposition "ب", anything else (Latin, digits) gets "في" and an isolate.
 */
export const arAt = (s: string) => (/^[\u0600-\u06FF]/.test(s.trim()) ? `ب${s.trim()}` : `في ${iso("ar", s.trim())}`);
